import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const packageRoot = path.join(root, "packages");
const sourceExtensions = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs"]);
const allowedEdges = new Map([
  [
    "@yangwa/api-composition-root",
    new Set([
      "@yangwa/authz",
      "@yangwa/content-snapshot-poc",
      "@yangwa/contracts",
      "@yangwa/outbox-poc",
      "@yangwa/safety-rules-poc",
    ]),
  ],
  ["@yangwa/authz", new Set(["@yangwa/contracts", "@yangwa/outbox-poc"])],
  ["@yangwa/content-snapshot-poc", new Set(["@yangwa/contracts", "@yangwa/outbox-poc"])],
  ["@yangwa/contracts", new Set()],
  ["@yangwa/outbox-poc", new Set(["@yangwa/contracts"])],
  ["@yangwa/safety-rules-poc", new Set()],
  ["@yangwa/test-fixtures", new Set(["@yangwa/contracts"])],
  ["@yangwa/relational-adapter-poc", new Set(["@yangwa/authz", "@yangwa/contracts"])],
  ["@yangwa/http-adapter-poc", new Set(["@yangwa/contracts"])],
  ["@yangwa/worker-runtime-poc", new Set()],
  ["@yangwa/m2-preflight-contracts", new Set()],
]);

async function collectSourceFiles(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...(await collectSourceFiles(absolute)));
    else if (sourceExtensions.has(path.extname(entry.name))) result.push(absolute);
  }
  return result;
}

function extractWorkspaceSpecifiers(source) {
  const patterns = [
    /(?:from\s+|import\s*\(\s*|import\s+)["'](@yangwa\/[^"']+)["']/g,
    /\brequire\s*\(\s*["'](@yangwa\/[^"']+)["']\s*\)/g,
  ];
  const result = new Set();
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) result.add(match[1]);
  }
  return [...result];
}

function extractNodeBuiltins(source) {
  const pattern =
    /(?:\bfrom\s+|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["']node:(sqlite|http|child_process)["']/g;
  return [...source.matchAll(pattern)].map((match) => match[1]);
}

function specifierViolations(specifier, declared, policy) {
  const dependency = specifier.split("/").slice(0, 2).join("/");
  const result = [];
  if (specifier !== dependency) result.push(`deep import ${specifier}`);
  if (!declared.has(dependency)) result.push(`undeclared dependency ${dependency}`);
  if (!policy.has(dependency)) result.push(`forbidden dependency ${dependency}`);
  return result;
}

const cjsSelfTest = extractWorkspaceSpecifiers(
  'const probe = require("@yangwa/contracts/src/private");',
);
if (
  cjsSelfTest.length !== 1 ||
  specifierViolations(cjsSelfTest[0], new Set(), new Set()).length !== 3
) {
  throw new Error("BOUNDARY_CJS_SELF_TEST_FAILED");
}

const builtinSelfTest = extractNodeBuiltins(`
  import "node:sqlite";
  import http from "node:http";
  import { spawn } from "node:child_process";
  await import("node:sqlite");
  require("node:http");
`);
if (builtinSelfTest.join(",") !== "sqlite,http,child_process,sqlite,http") {
  throw new Error("BOUNDARY_NODE_BUILTIN_SELF_TEST_FAILED");
}

const packageDirectories = (await readdir(packageRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => path.join(packageRoot, entry.name))
  .sort();
const failures = [];
let scannedSourceCount = 0;

for (const packageDirectory of packageDirectories) {
  const manifestPath = path.join(packageDirectory, "package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const packageName = manifest.name;
  const policy = allowedEdges.get(packageName);
  if (policy === undefined) {
    failures.push(`${packageName}: workspace package has no reviewed boundary policy`);
    continue;
  }

  const declared = new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
  ]);
  const declaredWorkspace = [...declared].filter((name) => name.startsWith("@yangwa/"));
  for (const dependency of declaredWorkspace) {
    if (!policy.has(dependency)) {
      failures.push(`${packageName}: manifest dependency ${dependency} is not allowed`);
    }
  }
  for (const allowed of policy) {
    if (!declared.has(allowed)) {
      failures.push(`${packageName}: allowed dependency ${allowed} is not declared`);
    }
  }

  const sourceRoot = path.join(packageDirectory, "src");
  const sourceFiles = await collectSourceFiles(sourceRoot);
  scannedSourceCount += sourceFiles.length;
  for (const sourceFile of sourceFiles) {
    const source = await readFile(sourceFile, "utf8");
    for (const specifier of extractWorkspaceSpecifiers(source)) {
      for (const violation of specifierViolations(specifier, declared, policy)) {
        failures.push(`${path.relative(root, sourceFile)}: ${violation}`);
      }
    }
    const builtins = extractNodeBuiltins(source);
    const allowedBuiltins =
      {
        "@yangwa/relational-adapter-poc": new Set(["sqlite"]),
        "@yangwa/http-adapter-poc": new Set(["http"]),
        "@yangwa/worker-runtime-poc": new Set(["sqlite", "child_process"]),
      }[packageName] ?? new Set();
    for (const builtin of builtins) {
      if (!allowedBuiltins.has(builtin)) {
        failures.push(
          `${path.relative(root, sourceFile)}: forbidden node:${builtin} import in ${packageName}`,
        );
      }
    }
  }
}

for (const policyPackage of allowedEdges.keys()) {
  if (
    !packageDirectories.some(
      (directory) => path.basename(directory) === policyPackage.replace("@yangwa/", ""),
    )
  ) {
    failures.push(`${policyPackage}: boundary policy points to a missing package`);
  }
}

const safetyDirectory = path.join(packageRoot, "safety-rules-poc", "src");
const safetyFiles = await collectSourceFiles(safetyDirectory);
const safetyForbidden = [
  { label: "network module", pattern: /(?:node:)?(?:http|https|net|dns|tls|undici)/i },
  { label: "network call", pattern: /\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/i },
  { label: "HTTP client", pattern: /\b(?:axios|got|superagent)\b/i },
  { label: "model provider", pattern: /\b(?:openai|anthropic|gemini|llm)\b/i },
  { label: "model invocation", pattern: /\b(?:chatCompletion|generateText|invokeModel)\b/i },
  { label: "search invocation", pattern: /\b(?:webSearch|searchClient|search)\s*\(/i },
];
for (const sourceFile of safetyFiles) {
  const source = await readFile(sourceFile, "utf8");
  for (const forbidden of safetyForbidden) {
    if (forbidden.pattern.test(source)) {
      failures.push(
        `${path.relative(root, sourceFile)}: SafetyRules contains forbidden ${forbidden.label}`,
      );
    }
  }
}

for (const directory of packageDirectories) {
  const packageName = path.basename(directory);
  if (/client|web|mini|ui/i.test(packageName)) {
    failures.push(`client/UI package is outside Spike 01 scope: ${packageName}`);
  }
}

if (failures.length > 0) {
  console.error("Dependency boundary verification failed:\n" + failures.join("\n"));
  process.exit(1);
}
console.log(
  `Dependency boundaries and the CJS require self-test passed across ${packageDirectories.length} workspace packages and ${scannedSourceCount} source files; recursively scanned ${safetyFiles.length} SafetyRules source files for network/model/search calls.`,
);
