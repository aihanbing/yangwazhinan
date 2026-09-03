import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
// @ts-expect-error JavaScript CLI module intentionally has no declaration surface.
import { captureEvidenceRehearsal } from "../scripts/capture-evidence-rehearsal.mjs";
// @ts-expect-error JavaScript CLI module intentionally has no declaration surface.
import { runDlpCanaries } from "../scripts/lib/dlp-rules.mjs";
// @ts-expect-error JavaScript CLI module intentionally has no declaration surface.
import { scanDeliverablesCandidate } from "../scripts/verify-deliverables-dlp.mjs";
// @ts-expect-error JavaScript CLI module intentionally has no declaration surface.
import { validateEvidenceIndex } from "../scripts/verify-evidence-index.mjs";

const execFileAsync = promisify(execFile);
const commit = "1234567890abcdef1234567890abcdef12345678";

interface EvidenceFixtureOptions {
  id?: string;
  status?: string;
  metaStatus?: string;
  duplicate?: boolean;
  broken?: boolean;
  orphan?: boolean;
  passedTbd?: boolean;
  boldId?: boolean;
  omitRawAttachments?: boolean;
  samePerson?: boolean;
}

async function makeEvidenceFixture(options: EvidenceFixtureOptions = {}) {
  const {
    id = "EV-20260903-SPIKE02-001",
    status = "已执行-阻塞",
    duplicate = false,
    broken = false,
    orphan = false,
    passedTbd = false,
    boldId = true,
    omitRawAttachments = false,
    samePerson = false,
  } = options;
  const metaStatus = options.metaStatus ?? status;
  const root = await mkdtemp(path.join(os.tmpdir(), "evidence-index-"));
  const evidenceRoot = path.join(root, "evidence");
  const metaDirectory = path.join(evidenceRoot, "tests", "SPIKE-02");
  await mkdir(metaDirectory, { recursive: true });
  const metaRelative = broken ? "./tests/SPIKE-02/missing.meta.md" : "./tests/SPIKE-02/run.meta.md";
  const displayedId = boldId ? `**${id}**` : id;
  const row = `| ${displayedId} | [meta](${metaRelative}) | test | synthetic | ${commit} | **${status}** | Gate A | — | none |`;
  await writeFile(
    path.join(evidenceRoot, "INDEX.md"),
    `# Index\n\n| Evidence ID | 元数据 | 类型 | 环境 | Tested commit | 状态 | 关联 | Supersedes | 限制 |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n${row}\n${duplicate ? row : ""}\n`,
  );
  if (!broken) {
    for (const attachment of [
      "git-pre.json",
      "stdout.log",
      "stderr.log",
      "results.json",
      "redaction.json",
    ]) {
      await writeFile(path.join(metaDirectory, attachment), "{}\n");
    }
    const passedFields =
      status === "已通过"
        ? `
| 关联对象 | Gate A / TEST-001 |
| 类型 | test |
| 版本 | schema-v1 |
| Evidence commit | ${commit} |
| 环境 | isolated synthetic-local |
| 输入数据分类 | L4 synthetic-only |
| 步骤/命令 | node fixture.mjs |
| 期望与原始结果 | expected pass / actual pass |
| 脱敏与访问 | no redaction required / restricted / 30 days |
| 结论与限制 | proves synthetic test only; not production |
| 完整性 | ${"a".repeat(64)} |
| 工作树状态或 patch hash | [pre status](./git-pre.json) |
| lockfile/config hash | ${"b".repeat(64)} |
${omitRawAttachments ? "" : "| 原始 stdout/stderr | [stdout](./stdout.log) / [stderr](./stderr.log) |"}
| exit code | 0 |
| 机器可读结果 | [results](./results.json) |
| redaction manifest | [redaction](./redaction.json) |
| Supersedes/Superseded by | 无 |
| 签名覆盖范围 | Evidence ID, Tested commit, manifest hash |
`
        : "";
    await writeFile(
      path.join(metaDirectory, "run.meta.md"),
      `# Meta\n\n> 当前状态：**${metaStatus}**\n\n| 字段 | 记录 |\n| --- | --- |\n| Evidence ID | ${id} |\n| 实际开始/结束时间与时区 | ${passedTbd ? "TBD-GATE-A" : "2026-09-03T01:00:00+08:00 / 2026-09-03T01:01:00+08:00"} |\n| 执行者 | Example Executor |\n| 复核者 | ${samePerson ? "Example Executor" : "Example Reviewer"} |\n| Tested commit | ${commit} |\n| 访问与保留 | Restricted / 30 days |${passedFields}\n`,
    );
  }
  if (orphan) await writeFile(path.join(metaDirectory, "orphan.meta.md"), "# Orphan\n");
  return { root, evidenceRoot, indexPath: path.join(evidenceRoot, "INDEX.md") };
}

function makeStoredZip(fileName: string, contents: string) {
  const name = Buffer.from(fileName);
  const data = Buffer.from(contents);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(local.length + name.length + data.length, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}

async function makeGitFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "evidence-runner-repo-"));
  await writeFile(path.join(root, "package.json"), '{"name":"fixture","private":true}\n');
  await writeFile(path.join(root, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
  await execFileAsync("git", ["init"], { cwd: root });
  await execFileAsync("git", ["config", "user.email", ["synthetic", "example.invalid"].join("@")], {
    cwd: root,
  });
  await execFileAsync("git", ["config", "user.name", "Synthetic Fixture"], { cwd: root });
  await execFileAsync("git", ["add", "."], { cwd: root });
  await execFileAsync("git", ["commit", "-m", "fixture"], { cwd: root });
  const outputRoot = await mkdtemp(path.join(os.tmpdir(), "evidence-runner-output-"));
  return { root, outputRoot };
}

describe("Evidence Index verifier", () => {
  it("accepts the repository's historical blocked record", async () => {
    const evidenceRoot = path.join(process.cwd(), "deliverables", "项目文档_V2.0", "evidence");
    const result = await validateEvidenceIndex({
      indexPath: path.join(evidenceRoot, "INDEX.md"),
      evidenceRoot,
    });
    expect(result).toEqual({ recordCount: 1, errors: [] });
  });

  it("rejects duplicate Evidence IDs", async () => {
    const fixture = await makeEvidenceFixture({ duplicate: true });
    const result = await validateEvidenceIndex(fixture);
    expect(result.errors).toContain("duplicate Evidence ID: EV-20260903-SPIKE02-001");
  });

  it("rejects broken metadata links", async () => {
    const fixture = await makeEvidenceFixture({ broken: true });
    const result = await validateEvidenceIndex(fixture);
    expect(result.errors.some((error: string) => error.includes("missing metadata file"))).toBe(
      true,
    );
  });

  it("rejects status mismatches", async () => {
    const fixture = await makeEvidenceFixture({ metaStatus: "已执行-失败" });
    const result = await validateEvidenceIndex(fixture);
    expect(result.errors.some((error: string) => error.includes("status mismatch"))).toBe(true);
  });

  it("rejects orphan metadata", async () => {
    const fixture = await makeEvidenceFixture({ orphan: true });
    const result = await validateEvidenceIndex(fixture);
    expect(result.errors.some((error: string) => error.includes("orphan metadata file"))).toBe(
      true,
    );
  });

  it("rejects TBD fields in passed evidence", async () => {
    const fixture = await makeEvidenceFixture({ status: "已通过", passedTbd: true });
    const result = await validateEvidenceIndex(fixture);
    expect(result.errors.some((error: string) => error.includes("contains TBD-GATE-A"))).toBe(true);
  });

  it("accepts an unbolded valid Evidence row instead of silently skipping it", async () => {
    const fixture = await makeEvidenceFixture({ boldId: false });
    await expect(validateEvidenceIndex(fixture)).resolves.toEqual({ recordCount: 1, errors: [] });
  });

  it("rejects malformed Evidence candidate rows", async () => {
    const fixture = await makeEvidenceFixture({ id: "EV-2026093-SPIKE02-001", boldId: false });
    const result = await validateEvidenceIndex(fixture);
    expect(result.errors.some((error: string) => error.includes("invalid Evidence ID"))).toBe(true);
  });

  it("accepts passed evidence only when all mandatory metadata is complete", async () => {
    const fixture = await makeEvidenceFixture({ status: "已通过" });
    await expect(validateEvidenceIndex(fixture)).resolves.toEqual({ recordCount: 1, errors: [] });
  });

  it("rejects passed evidence without raw attachments", async () => {
    const fixture = await makeEvidenceFixture({
      status: "已通过",
      omitRawAttachments: true,
    });
    const result = await validateEvidenceIndex(fixture);
    expect(result.errors.some((error: string) => error.includes("原始 stdout/stderr"))).toBe(true);
  });

  it("rejects passed evidence reviewed by its executor", async () => {
    const fixture = await makeEvidenceFixture({ status: "已通过", samePerson: true });
    const result = await validateEvidenceIndex(fixture);
    expect(result.errors.some((error: string) => error.includes("different executor"))).toBe(true);
  });
});

describe("candidate DLP tooling", () => {
  it("fails closed when a canary is missed", () => {
    expect(() => runDlpCanaries(() => [])).toThrow("DLP_SELF_TEST_FAILED");
  });

  it("recursively scans deliverables without silent subdirectory exclusions", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "deliverables-dlp-"));
    await mkdir(path.join(root, "deliverables", "nested"), { recursive: true });
    await writeFile(path.join(root, "deliverables", "root.md"), "synthetic only\n");
    await writeFile(path.join(root, "deliverables", "nested", "nested.md"), "synthetic only\n");
    const result = await scanDeliverablesCandidate({ root });
    expect(result.totalFileCount).toBe(2);
    expect(result.scannedFileCount).toBe(2);
    expect(result.unsupportedFiles).toEqual([]);
    expect(result.canaryCount).toBe(3);
    expect(result.categories).toEqual({});
  });

  it("scans TXT and DOCX XML content instead of silently claiming clean", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "deliverables-dlp-"));
    await mkdir(path.join(root, "deliverables"));
    await writeFile(path.join(root, "deliverables", "sample.txt"), ["138", "00000000"].join(""));
    await writeFile(
      path.join(root, "deliverables", "sample.docx"),
      makeStoredZip(
        "word/document.xml",
        `<w:document><w:t>${["sk", "A".repeat(24)].join("-")}</w:t></w:document>`,
      ),
    );
    const result = await scanDeliverablesCandidate({ root });
    expect(result.totalFileCount).toBe(2);
    expect(result.scannedFileCount).toBe(2);
    expect(result.unsupportedFiles).toEqual([]);
    expect(result.categories).toMatchObject({
      "mainland mobile number": 1,
      "provider secret": 1,
    });
  });

  it("reports unsupported files so the CLI can fail closed", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "deliverables-dlp-"));
    await mkdir(path.join(root, "deliverables"));
    await writeFile(path.join(root, "deliverables", "unknown.bin"), Buffer.from([0, 1, 2]));
    const result = await scanDeliverablesCandidate({ root });
    expect(result).toMatchObject({
      totalFileCount: 1,
      scannedFileCount: 0,
      unsupportedFiles: ["unknown.bin"],
    });
    const script = path.join(process.cwd(), "scripts", "verify-deliverables-dlp.mjs");
    await expect(execFileAsync(process.execPath, [script], { cwd: root })).rejects.toMatchObject({
      code: 1,
    });
  });
});

describe("NON_EVIDENCE rehearsal runner", () => {
  it("captures stdout, stderr, provenance, and verifiable hashes", async () => {
    const fixture = await makeGitFixture();
    const result = await captureEvidenceRehearsal(
      [
        "--output-root",
        fixture.outputRoot,
        "--run-name",
        "success",
        "--",
        process.execPath,
        "-e",
        "process.stdout.write('ok'); process.stderr.write('notice')",
      ],
      { repoRoot: fixture.root },
    );
    expect(result.exitCode).toBe(0);
    expect(await readFile(path.join(result.runDirectory, "command.stdout.log"), "utf8")).toBe("ok");
    expect(await readFile(path.join(result.runDirectory, "command.stderr.log"), "utf8")).toBe(
      "notice",
    );
    expect(result.manifest.formalEvidence).toBe(false);
    expect(result.manifest.environment.pnpm.value).toBeTruthy();
    const hashLines = (await readFile(path.join(result.runDirectory, "sha256.txt"), "utf8"))
      .trim()
      .split(/\r?\n/);
    expect(hashLines.some((line) => line.endsWith("  run-manifest.json"))).toBe(true);
    expect(hashLines.some((line) => line.endsWith("  sha256.txt"))).toBe(false);
    for (const line of hashLines) {
      const [, expected, relative] = line.match(/^([0-9a-f]{64})  (.+)$/) ?? [];
      const actual = createHash("sha256")
        .update(await readFile(path.join(result.runDirectory, relative ?? "")))
        .digest("hex");
      expect(actual).toBe(expected);
    }
  });

  it("retains failed command material and returns non-zero", async () => {
    const fixture = await makeGitFixture();
    const result = await captureEvidenceRehearsal(
      [
        "--output-root",
        fixture.outputRoot,
        "--run-name",
        "failure",
        "--",
        process.execPath,
        "-e",
        "process.exit(7)",
      ],
      { repoRoot: fixture.root },
    );
    expect(result.exitCode).toBe(1);
    expect(result.manifest.result.exitCode).toBe(7);
    expect(await readFile(path.join(result.runDirectory, "run-manifest.json"), "utf8")).toContain(
      "NON_EVIDENCE_REHEARSAL",
    );
  });

  it("retains dirty-worktree material and returns non-zero", async () => {
    const fixture = await makeGitFixture();
    await writeFile(path.join(fixture.root, "dirty.txt"), "dirty\n");
    const result = await captureEvidenceRehearsal(
      [
        "--output-root",
        fixture.outputRoot,
        "--run-name",
        "dirty",
        "--",
        process.execPath,
        "-e",
        "process.exit(0)",
      ],
      { repoRoot: fixture.root },
    );
    expect(result.exitCode).toBe(1);
    expect(result.manifest.result.dirtyWorktree).toBe(true);
  });

  it("rejects an output root inside the worktree", async () => {
    const fixture = await makeGitFixture();
    const inside = path.join(fixture.root, "output");
    await mkdir(inside);
    await expect(
      captureEvidenceRehearsal(["--output-root", inside, "--", process.execPath, "-e", ""], {
        repoRoot: fixture.root,
      }),
    ).rejects.toThrow("outside the git worktree");
  });

  it("resolves the real worktree root when invoked from a subdirectory", async () => {
    const fixture = await makeGitFixture();
    const startingDirectory = path.join(fixture.root, "nested", "command-cwd");
    const inside = path.join(fixture.root, "other-output");
    await mkdir(startingDirectory, { recursive: true });
    await mkdir(inside);
    await expect(
      captureEvidenceRehearsal(["--output-root", inside, "--", process.execPath, "-e", ""], {
        repoRoot: startingDirectory,
      }),
    ).rejects.toThrow("outside the git worktree");
  });

  it("fails closed outside a Git worktree before executing the command", async () => {
    const nonGitDirectory = await mkdtemp(path.join(os.tmpdir(), "evidence-runner-non-git-"));
    const outputRoot = await mkdtemp(path.join(os.tmpdir(), "evidence-runner-output-"));
    const marker = path.join(outputRoot, "command-ran.txt");
    await expect(
      captureEvidenceRehearsal(
        [
          "--output-root",
          outputRoot,
          "--",
          process.execPath,
          "-e",
          `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran')`,
        ],
        { repoRoot: nonGitDirectory },
      ),
    ).rejects.toThrow("cannot resolve Git worktree root");
    await expect(readFile(marker, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("never overwrites an existing run directory", async () => {
    const fixture = await makeGitFixture();
    const args = [
      "--output-root",
      fixture.outputRoot,
      "--run-name",
      "exclusive",
      "--",
      process.execPath,
      "-e",
      "",
    ];
    await captureEvidenceRehearsal(args, { repoRoot: fixture.root });
    await expect(captureEvidenceRehearsal(args, { repoRoot: fixture.root })).rejects.toMatchObject({
      code: "EEXIST",
    });
  });
});
