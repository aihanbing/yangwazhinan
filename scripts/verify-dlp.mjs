import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const excludedDirectories = new Set([
  ".git",
  "node_modules",
  "dist",
  "deliverables",
  "coverage",
  ".pnpm-store",
]);
const includedExtensions = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".json",
  ".yaml",
  ".yml",
  ".md",
  ".env",
  ".toml",
  ".ps1",
  ".sh",
  ".sql",
]);
const specialTextFiles = new Set([".env", ".gitignore", ".npmrc"]);

const forbiddenPatterns = [
  {
    name: "private key",
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  },
  { name: "AWS access key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "GitHub token", pattern: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  { name: "provider secret", pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { name: "mainland mobile number", pattern: /\b1[3-9]\d{9}\b/ },
  {
    name: "email address",
    pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  },
  { name: "identity card number", pattern: /\b\d{17}[\dXx]\b/ },
  {
    name: "assigned secret",
    pattern:
      /\b(?:api[_-]?key|client[_-]?secret|access[_-]?token|password)\b\s*[:=]\s*["']?(?!SYNTHETIC[_-])[^\s"'#]{12,}/i,
  },
];

function detections(source) {
  return forbiddenPatterns.filter(({ pattern }) => pattern.test(source)).map(({ name }) => name);
}

function runSelfTests() {
  const probes = [
    {
      label: "mobile",
      source: ["138", "00000000"].join(""),
      expected: "mainland mobile number",
    },
    {
      label: "provider token",
      source: ["sk", "A".repeat(24)].join("-"),
      expected: "provider secret",
    },
    {
      label: "CJS/config assignment",
      source: ["client_secret", "realisticvalue123456"].join("="),
      expected: "assigned secret",
    },
  ];
  for (const probe of probes) {
    if (!detections(probe.source).includes(probe.expected)) {
      throw new Error(`DLP_SELF_TEST_FAILED_${probe.label}`);
    }
  }
  if (detections("password=SYNTHETIC_PLACEHOLDER_ONLY").length !== 0) {
    throw new Error("DLP_SELF_TEST_REJECTED_SYNTHETIC_PLACEHOLDER");
  }
}

const files = [];
async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && excludedDirectories.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await collect(absolute);
    } else if (
      includedExtensions.has(path.extname(entry.name).toLowerCase()) ||
      specialTextFiles.has(entry.name)
    ) {
      files.push(absolute);
    }
  }
}

runSelfTests();
await collect(root);

const failures = [];
for (const file of files.sort()) {
  const source = await readFile(file, "utf8");
  for (const detection of detections(source)) {
    failures.push(`${path.relative(root, file)}: ${detection}`);
  }
}

const fixtureSource = await readFile(
  path.join(root, "packages", "test-fixtures", "src", "index.ts"),
  "utf8",
);
for (const marker of ["SYNTHETIC_ONLY", "NOT_FOR_CLINICAL_USE"]) {
  if (!fixtureSource.includes(marker)) {
    failures.push(`test-fixtures missing marker ${marker}`);
  }
}

if (failures.length > 0) {
  console.error("DLP verification failed:\n" + failures.join("\n"));
  process.exit(1);
}
console.log(
  `DLP verification passed its built-in probes and recursively scanned ${files.length} controlled repository files; excluded only: ${[...excludedDirectories].join(", ")}.`,
);
