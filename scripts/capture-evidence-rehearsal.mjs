import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, realpath, writeFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const LABEL = "NON_EVIDENCE_REHEARSAL";

function parseArgs(argv) {
  const separator = argv.indexOf("--");
  const options = separator >= 0 ? argv.slice(0, separator) : argv;
  const command = separator >= 0 ? argv.slice(separator + 1) : [];
  let outputRoot = "";
  let runName = "";
  for (let index = 0; index < options.length; index += 1) {
    if (options[index] === "--output-root") outputRoot = options[++index] ?? "";
    else if (options[index] === "--run-name") runName = options[++index] ?? "";
    else throw new Error(`unknown argument: ${options[index]}`);
  }
  if (!path.isAbsolute(outputRoot)) throw new Error("--output-root must be an absolute path");
  if (command.length === 0) throw new Error("a command is required after --");
  if (runName && !/^[A-Za-z0-9._-]+$/.test(runName))
    throw new Error("--run-name contains unsafe characters");
  if (/^pnpm(?:\.cmd|\.exe)?$/i.test(path.basename(command[0] ?? "")) && command[1] === "verify") {
    throw new Error(
      "pnpm verify is forbidden here because it recursively invokes M1 readiness checks",
    );
  }
  if (/\.(?:cmd|bat)$/i.test(command[0] ?? "")) {
    throw new Error(
      ".cmd/.bat requires a shell and is not accepted; pass a native executable with arguments",
    );
  }
  return { outputRoot, runName, command: command[0], commandArgs: command.slice(1) };
}

function execute(command, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, shell: false, windowsHide: true, env: process.env });
    const stdout = [];
    const stderr = [];
    child.stdout?.on("data", (chunk) => stdout.push(chunk));
    child.stderr?.on("data", (chunk) => stderr.push(chunk));
    child.on("error", (error) =>
      resolve({ exitCode: null, signal: null, error: error.message, stdout, stderr }),
    );
    child.on("close", (exitCode, signal) =>
      resolve({ exitCode, signal, error: null, stdout, stderr }),
    );
  });
}

async function gitCapture(repoRoot, args) {
  const result = await execute("git", args, repoRoot);
  return {
    command: ["git", ...args],
    exitCode: result.exitCode,
    signal: result.signal,
    error: result.error,
    stdout: Buffer.concat(result.stdout).toString("utf8"),
    stderr: Buffer.concat(result.stderr).toString("utf8"),
  };
}

async function resolveWorktreeRoot(startingDirectory) {
  let canonicalStartingDirectory;
  try {
    canonicalStartingDirectory = await realpath(startingDirectory);
  } catch (error) {
    throw new Error(
      `cannot resolve Git worktree starting directory: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const result = await gitCapture(canonicalStartingDirectory, ["rev-parse", "--show-toplevel"]);
  const reportedRoot = result.stdout.trim();
  if (result.exitCode !== 0 || result.signal || result.error || !reportedRoot) {
    const detail = result.error || result.stderr.trim() || "Git returned no worktree root";
    throw new Error(`cannot resolve Git worktree root: ${detail}`);
  }
  try {
    return await realpath(reportedRoot);
  } catch (error) {
    throw new Error(
      `cannot canonicalize Git worktree root: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function hashFile(file) {
  const source = await readFile(file);
  return createHash("sha256").update(source).digest("hex");
}

async function hashInputs(repoRoot) {
  const candidates = [
    "package.json",
    "pnpm-lock.yaml",
    "vitest.config.ts",
    "tsconfig.json",
    ".prettierrc.json",
  ];
  const hashes = {};
  for (const candidate of candidates) {
    try {
      hashes[candidate] = await hashFile(path.join(repoRoot, candidate));
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
  return hashes;
}

function timezoneOffset(date) {
  const minutes = -date.getTimezoneOffset();
  const sign = minutes >= 0 ? "+" : "-";
  const absolute = Math.abs(minutes);
  return `${sign}${String(Math.floor(absolute / 60)).padStart(2, "0")}:${String(absolute % 60).padStart(2, "0")}`;
}

async function resolvePnpmVersion(repoRoot, execution) {
  const executed = Buffer.concat(execution.stdout).toString("utf8").trim();
  if (executed) return { value: executed, source: "pnpm --version" };
  const userAgent = process.env.npm_config_user_agent?.match(/\bpnpm\/([^\s]+)/)?.[1];
  if (userAgent) return { value: userAgent, source: "npm_config_user_agent" };
  try {
    const packageManager = JSON.parse(
      await readFile(path.join(repoRoot, "package.json"), "utf8"),
    ).packageManager;
    const configured = /^pnpm@(.+)$/.exec(packageManager ?? "")?.[1];
    if (configured)
      return { value: configured, source: "package.json packageManager (configured)" };
  } catch {
    // The missing/invalid package file is represented by a null value in provenance.
  }
  return { value: null, source: "unavailable" };
}

async function listFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(absolute)));
    else files.push(absolute);
  }
  return files.sort();
}

export async function captureEvidenceRehearsal(argv, { repoRoot = process.cwd() } = {}) {
  const parsed = parseArgs(argv);
  const canonicalRepo = await resolveWorktreeRoot(repoRoot);
  const canonicalOutputRoot = await realpath(parsed.outputRoot);
  const relative = path.relative(canonicalRepo, canonicalOutputRoot);
  if (!relative.startsWith("..") && !path.isAbsolute(relative)) {
    throw new Error("--output-root must resolve outside the git worktree");
  }

  const start = new Date();
  const runName =
    parsed.runName ||
    `${LABEL}_${start.toISOString().replace(/[:.]/g, "-")}_${randomBytes(4).toString("hex")}`;
  const runDirectory = path.join(canonicalOutputRoot, runName);
  await mkdir(runDirectory, { recursive: false });

  const pre = {
    status: await gitCapture(canonicalRepo, ["status", "--porcelain=v1", "--untracked-files=all"]),
    diff: await gitCapture(canonicalRepo, ["diff", "--no-ext-diff", "--binary"]),
    cachedDiff: await gitCapture(canonicalRepo, ["diff", "--cached", "--no-ext-diff", "--binary"]),
  };
  const head = await gitCapture(canonicalRepo, ["rev-parse", "HEAD"]);
  const pnpmVersion = await execute("pnpm", ["--version"], canonicalRepo);
  const pnpmProvenance = await resolvePnpmVersion(canonicalRepo, pnpmVersion);
  const commandResult = await execute(parsed.command, parsed.commandArgs, canonicalRepo);
  const end = new Date();
  const post = {
    status: await gitCapture(canonicalRepo, ["status", "--porcelain=v1", "--untracked-files=all"]),
    diff: await gitCapture(canonicalRepo, ["diff", "--no-ext-diff", "--binary"]),
    cachedDiff: await gitCapture(canonicalRepo, ["diff", "--cached", "--no-ext-diff", "--binary"]),
  };
  const dirty = pre.status.stdout.length > 0 || post.status.stdout.length > 0;
  const provenanceFailed = [head, ...Object.values(pre), ...Object.values(post)].some(
    (capture) => capture.exitCode !== 0 || capture.signal || capture.error,
  );

  await writeFile(
    path.join(runDirectory, "command.stdout.log"),
    Buffer.concat(commandResult.stdout),
    { flag: "wx" },
  );
  await writeFile(
    path.join(runDirectory, "command.stderr.log"),
    Buffer.concat(commandResult.stderr),
    { flag: "wx" },
  );
  await writeFile(path.join(runDirectory, "git-pre.json"), JSON.stringify(pre, null, 2) + "\n", {
    flag: "wx",
  });
  await writeFile(path.join(runDirectory, "git-post.json"), JSON.stringify(post, null, 2) + "\n", {
    flag: "wx",
  });

  const manifest = {
    classification: LABEL,
    formalEvidence: false,
    warning:
      "This disposable rehearsal output is not an Evidence ID and cannot change Gate status.",
    startedAt: start.toISOString(),
    endedAt: end.toISOString(),
    timezoneOffset: timezoneOffset(start),
    durationMs: end.getTime() - start.getTime(),
    repository: canonicalRepo,
    outputDirectory: runDirectory,
    command: { executable: parsed.command, args: parsed.commandArgs, shell: false },
    result: {
      exitCode: commandResult.exitCode,
      signal: commandResult.signal,
      spawnError: commandResult.error,
      dirtyWorktree: dirty,
      provenanceFailed,
    },
    environment: {
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release(),
      node: process.version,
      pnpm: pnpmProvenance,
      head: head.stdout.trim() || null,
      inputSha256: await hashInputs(canonicalRepo),
    },
  };
  await writeFile(
    path.join(runDirectory, "run-manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    { flag: "wx" },
  );

  const hashLines = [];
  for (const file of await listFiles(runDirectory)) {
    if (path.basename(file) === "sha256.txt") continue;
    hashLines.push(
      `${await hashFile(file)}  ${path.relative(runDirectory, file).replaceAll("\\", "/")}`,
    );
  }
  await writeFile(path.join(runDirectory, "sha256.txt"), hashLines.join("\n") + "\n", {
    flag: "wx",
  });

  const success =
    commandResult.exitCode === 0 &&
    !commandResult.signal &&
    !commandResult.error &&
    !dirty &&
    !provenanceFailed;
  return { runDirectory, exitCode: success ? 0 : 1, manifest };
}

async function main() {
  console.error(
    "NON_EVIDENCE_REHEARSAL: output is disposable preflight material, never formal Evidence.",
  );
  try {
    const result = await captureEvidenceRehearsal(process.argv.slice(2));
    console.log(`Rehearsal material retained at: ${result.runDirectory}`);
    process.exitCode = result.exitCode;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main();
