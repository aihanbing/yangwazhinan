import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { inflateRawSync } from "node:zlib";
import {
  DLP_RULE_VERSION,
  detections,
  isControlledTextFile,
  runDlpCanaries,
} from "./lib/dlp-rules.mjs";

function findEndOfCentralDirectory(source) {
  const minimum = Math.max(0, source.length - 65_557);
  for (let offset = source.length - 22; offset >= minimum; offset -= 1) {
    if (source.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  throw new Error("DOCX ZIP end-of-central-directory record is missing");
}

function decodeXml(source) {
  return source
    .replace(/<[^>]*>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, value) => String.fromCodePoint(Number.parseInt(value, 16)))
    .replace(/&#(\d+);/g, (_, value) => String.fromCodePoint(Number.parseInt(value, 10)))
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

export function extractDocxText(source) {
  const endOffset = findEndOfCentralDirectory(source);
  const entryCount = source.readUInt16LE(endOffset + 10);
  let centralOffset = source.readUInt32LE(endOffset + 16);
  const textParts = [];
  let totalInflatedBytes = 0;

  for (let index = 0; index < entryCount; index += 1) {
    if (source.readUInt32LE(centralOffset) !== 0x02014b50) {
      throw new Error("DOCX ZIP central directory is malformed");
    }
    const compression = source.readUInt16LE(centralOffset + 10);
    const compressedSize = source.readUInt32LE(centralOffset + 20);
    const uncompressedSize = source.readUInt32LE(centralOffset + 24);
    const fileNameLength = source.readUInt16LE(centralOffset + 28);
    const extraLength = source.readUInt16LE(centralOffset + 30);
    const commentLength = source.readUInt16LE(centralOffset + 32);
    const localOffset = source.readUInt32LE(centralOffset + 42);
    const fileName = source
      .subarray(centralOffset + 46, centralOffset + 46 + fileNameLength)
      .toString("utf8");
    centralOffset += 46 + fileNameLength + extraLength + commentLength;

    if (!/\.(?:xml|rels)$/i.test(fileName)) continue;
    if (uncompressedSize > 50 * 1024 * 1024) throw new Error("DOCX XML entry exceeds size limit");
    if (source.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error("DOCX ZIP local header is malformed");
    }
    const localNameLength = source.readUInt16LE(localOffset + 26);
    const localExtraLength = source.readUInt16LE(localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = source.subarray(dataOffset, dataOffset + compressedSize);
    let inflated;
    if (compression === 0) inflated = compressed;
    else if (compression === 8) inflated = inflateRawSync(compressed);
    else throw new Error(`DOCX XML uses unsupported compression method ${compression}`);
    totalInflatedBytes += inflated.length;
    if (totalInflatedBytes > 100 * 1024 * 1024) {
      throw new Error("DOCX expanded XML exceeds total size limit");
    }
    textParts.push(inflated.toString("utf8"));
    textParts.push(decodeXml(inflated.toString("utf8")));
  }
  if (textParts.length === 0) throw new Error("DOCX contains no scannable XML");
  return textParts.join("\n");
}

export async function scanDeliverablesCandidate({
  root = process.cwd(),
  detect = detections,
} = {}) {
  const target = path.join(root, "deliverables");
  const allFiles = [];

  async function collect(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) await collect(absolute);
      else if (entry.isFile()) allFiles.push(absolute);
    }
  }

  const canaryCount = runDlpCanaries(detect);
  await collect(target);
  const categories = new Map();
  const scannedFiles = [];
  const unsupportedFiles = [];
  for (const file of allFiles.sort()) {
    let source;
    if (isControlledTextFile(file)) {
      source = await readFile(file, "utf8");
    } else if (path.extname(file).toLowerCase() === ".docx") {
      source = extractDocxText(await readFile(file));
    } else {
      unsupportedFiles.push(path.relative(target, file).replaceAll("\\", "/"));
      continue;
    }
    scannedFiles.push(file);
    for (const category of detect(source)) {
      categories.set(category, (categories.get(category) ?? 0) + 1);
    }
  }
  return {
    ruleVersion: DLP_RULE_VERSION,
    canaryCount,
    totalFileCount: allFiles.length,
    scannedFileCount: scannedFiles.length,
    unsupportedFiles,
    categories: Object.fromEntries([...categories].sort(([a], [b]) => a.localeCompare(b))),
  };
}

async function main() {
  console.log(
    "NON_EVIDENCE / CANDIDATE ONLY: this scan is not an approved DLP method or Gate evidence.",
  );
  try {
    const result = await scanDeliverablesCandidate();
    console.log(`Rule version: ${result.ruleVersion}`);
    console.log(`Canaries passed: ${result.canaryCount}`);
    console.log(`All regular files enumerated recursively: ${result.totalFileCount}`);
    console.log(`Files scanned (controlled text or DOCX XML): ${result.scannedFileCount}`);
    if (result.unsupportedFiles.length > 0) {
      console.error("Unsupported files (candidate scan fails closed):");
      for (const file of result.unsupportedFiles) console.error(`- ${file}`);
      process.exitCode = 1;
    }
    if (Object.keys(result.categories).length > 0) {
      console.error(
        "Candidate DLP scan found categories (sensitive values are intentionally omitted):",
      );
      for (const [category, count] of Object.entries(result.categories)) {
        console.error(`- ${category}: ${count} file(s)`);
      }
      process.exitCode = 1;
    } else if (result.unsupportedFiles.length === 0) {
      console.log("Candidate DLP scan found no forbidden categories.");
    }
  } catch (error) {
    console.error(
      `Candidate DLP scan failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const modulePath = path.resolve(new URL(import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/, ""));
if (invokedPath === modulePath) await main();
