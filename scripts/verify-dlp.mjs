import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { detections, isControlledTextFile, runDlpCanaries } from "./lib/dlp-rules.mjs";

const root = process.cwd();
const excludedDirectories = new Set([
  ".git",
  "node_modules",
  "dist",
  "deliverables",
  "coverage",
  ".pnpm-store",
]);
const files = [];
async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && excludedDirectories.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await collect(absolute);
    } else if (isControlledTextFile(absolute)) {
      files.push(absolute);
    }
  }
}

runDlpCanaries();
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
