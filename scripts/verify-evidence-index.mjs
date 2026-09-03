import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export const EVIDENCE_STATUSES = new Set([
  "未执行/无证据",
  "已执行-失败",
  "已执行-阻塞",
  "已执行-待复核",
  "已通过",
  "已豁免",
]);

const evidenceIdPattern = /^EV-\d{8}-[A-Z0-9]+(?:-[A-Z0-9]+)*-\d{3}$/;

function stripMarkup(value) {
  return value.replaceAll("**", "").replaceAll("`", "").trim();
}

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function markdownLinks(source) {
  return [...source.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)].map((match) => match[1]);
}

async function collectMetaFiles(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...(await collectMetaFiles(absolute)));
    else if (entry.name.endsWith(".meta.md")) result.push(absolute);
  }
  return result.sort();
}

function parseIndex(source) {
  const records = [];
  for (const line of source.split(/\r?\n/)) {
    if (!/^\|/.test(line)) continue;
    const cells = splitTableRow(line);
    const candidateId = stripMarkup(cells[0] ?? "");
    if (!/^EV(?:-|_|\b)/i.test(candidateId)) continue;
    const link = cells[1]?.match(/\[[^\]]+\]\(([^)]+)\)/)?.[1];
    records.push({
      id: candidateId,
      metaLink: link ?? "",
      testedCommit: (cells[4] ?? "").match(/\b[0-9a-f]{40}\b/i)?.[0] ?? "",
      status: stripMarkup(cells[5] ?? ""),
    });
  }
  return records;
}

function parseMeta(source) {
  const fields = new Map();
  for (const line of source.split(/\r?\n/)) {
    if (!/^\|/.test(line)) continue;
    const cells = splitTableRow(line);
    if (cells.length >= 2 && !/^[-: ]+$/.test(cells[0] ?? "")) {
      fields.set(stripMarkup(cells[0] ?? ""), stripMarkup(cells[1] ?? ""));
    }
  }
  const status =
    source.match(/^>\s*当前状态：\s*\*\*([^*]+)\*\*/m)?.[1]?.trim() ?? fields.get("状态") ?? "";
  const testedField = [...fields.entries()].find(([key]) => key.startsWith("Tested commit"));
  return {
    id: fields.get("Evidence ID") ?? "",
    status,
    testedCommit: testedField?.[1].match(/\b[0-9a-f]{40}\b/i)?.[0] ?? "",
    fields,
  };
}

async function validateLocalLinks(source, sourceFile, errors) {
  for (const rawLink of markdownLinks(source)) {
    if (/^(?:https?:|mailto:|#)/i.test(rawLink)) continue;
    const decoded = decodeURIComponent(rawLink.split("#", 1)[0] ?? "");
    if (!decoded) continue;
    const target = path.resolve(path.dirname(sourceFile), decoded);
    try {
      if (!(await stat(target)).isFile() && !(await stat(target)).isDirectory()) {
        errors.push(`broken local link in ${path.basename(sourceFile)}: ${rawLink}`);
      }
    } catch {
      errors.push(`broken local link in ${path.basename(sourceFile)}: ${rawLink}`);
    }
  }
}

export async function validateEvidenceIndex({
  indexPath,
  evidenceRoot = path.dirname(indexPath),
} = {}) {
  if (!indexPath) throw new Error("indexPath is required");
  const errors = [];
  const indexSource = await readFile(indexPath, "utf8");
  const records = parseIndex(indexSource);
  const idCounts = new Map();
  const linkedMeta = new Map();

  for (const record of records) {
    idCounts.set(record.id, (idCounts.get(record.id) ?? 0) + 1);
    if (!evidenceIdPattern.test(record.id)) errors.push(`invalid Evidence ID: ${record.id}`);
    if (!/^[0-9a-f]{40}$/i.test(record.testedCommit)) {
      errors.push(`invalid tested commit for ${record.id}: expected a full 40-character SHA`);
    }
    if (!EVIDENCE_STATUSES.has(record.status)) {
      errors.push(`invalid status for ${record.id}: ${record.status || "<empty>"}`);
    }
    if (!record.metaLink) {
      errors.push(`missing metadata link for ${record.id}`);
      continue;
    }
    const metaPath = path.resolve(path.dirname(indexPath), decodeURIComponent(record.metaLink));
    const relative = path.relative(evidenceRoot, metaPath);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      errors.push(`metadata link escapes evidence root for ${record.id}`);
      continue;
    }
    const normalizedMetaPath = path.normalize(metaPath);
    const existingId = linkedMeta.get(normalizedMetaPath);
    if (existingId && existingId !== record.id) {
      errors.push(`metadata file linked by multiple Evidence IDs: ${existingId}, ${record.id}`);
    }
    linkedMeta.set(normalizedMetaPath, record.id);
    let metaSource;
    try {
      metaSource = await readFile(metaPath, "utf8");
    } catch {
      errors.push(`missing metadata file for ${record.id}: ${record.metaLink}`);
      continue;
    }
    const meta = parseMeta(metaSource);
    if (meta.id !== record.id)
      errors.push(`Evidence ID mismatch for ${record.id}: ${meta.id || "<empty>"}`);
    if (meta.status !== record.status) {
      errors.push(
        `status mismatch for ${record.id}: index=${record.status}, meta=${meta.status || "<empty>"}`,
      );
    }
    if (meta.testedCommit !== record.testedCommit) {
      errors.push(
        `tested commit mismatch for ${record.id}: index=${record.testedCommit || "<empty>"}, meta=${meta.testedCommit || "<empty>"}`,
      );
    }
    if (record.status === "已通过") {
      const requiredFields = [
        ["Evidence ID"],
        ["关联对象"],
        ["类型"],
        ["实际开始/结束时间", "执行时间与时区"],
        ["执行者"],
        ["复核者"],
        ["版本"],
        ["Tested commit"],
        ["Evidence commit"],
        ["环境"],
        ["输入数据分类"],
        ["步骤/命令"],
        ["期望与原始结果"],
        ["脱敏与访问", "访问与保留"],
        ["结论与限制"],
        ["完整性"],
        ["工作树状态或 patch hash", "工作树"],
        ["lockfile/config hash"],
        ["原始 stdout/stderr"],
        ["exit code"],
        ["机器可读结果"],
        ["redaction manifest"],
        ["Supersedes/Superseded by", "Supersedes"],
        ["签名覆盖范围"],
      ];
      const findField = (prefixes) =>
        [...meta.fields.entries()].find(([key]) =>
          prefixes.some((prefix) => key.startsWith(prefix)),
        )?.[1] ?? "";
      for (const prefixes of requiredFields) {
        const value = findField(prefixes);
        if (!value || /TBD|待定|缺失|unknown|not available/i.test(value)) {
          errors.push(`passed evidence ${record.id} lacks completed field: ${prefixes[0]}`);
        }
      }
      const executor = findField(["执行者"]);
      const reviewer = findField(["复核者"]);
      if (
        !executor ||
        !reviewer ||
        executor.localeCompare(reviewer, undefined, { sensitivity: "base" }) === 0
      ) {
        errors.push(`passed evidence ${record.id} must use different executor and reviewer`);
      }
      const timing = findField(["实际开始/结束时间", "执行时间与时区"]);
      const timestamps = timing.match(
        /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})/g,
      );
      if (!timestamps || timestamps.length < 2) {
        errors.push(
          `passed evidence ${record.id} must include actual start/end timestamps with timezone`,
        );
      }
      const fullTestedCommit = findField(["Tested commit"]).match(/\b[0-9a-f]{40}\b/i)?.[0];
      if (!fullTestedCommit) {
        errors.push(`passed evidence ${record.id} must include a full Tested commit SHA`);
      }
      const configHash = findField(["lockfile/config hash"]);
      if (!/[0-9a-f]{64}/i.test(configHash)) {
        errors.push(`passed evidence ${record.id} must include a lockfile/config SHA-256`);
      }
      const integrity = findField(["完整性"]);
      if (!/[0-9a-f]{64}/i.test(integrity) && markdownLinks(integrity).length === 0) {
        errors.push(
          `passed evidence ${record.id} must include an integrity hash or controlled link`,
        );
      }
      for (const attachmentField of [
        "工作树状态或 patch hash",
        "原始 stdout/stderr",
        "机器可读结果",
        "redaction manifest",
      ]) {
        if (markdownLinks(findField([attachmentField])).length === 0) {
          errors.push(`passed evidence ${record.id} must link attachment: ${attachmentField}`);
        }
      }
      if (/TBD-GATE-A/.test(metaSource))
        errors.push(`passed evidence ${record.id} contains TBD-GATE-A`);
    }
    await validateLocalLinks(metaSource, metaPath, errors);
  }

  for (const [id, count] of idCounts) {
    if (count !== 1) errors.push(`duplicate Evidence ID: ${id}`);
  }
  for (const metaPath of await collectMetaFiles(evidenceRoot)) {
    if (!linkedMeta.has(path.normalize(metaPath))) {
      errors.push(`orphan metadata file: ${path.relative(evidenceRoot, metaPath)}`);
    }
  }
  await validateLocalLinks(indexSource, indexPath, errors);
  return { recordCount: records.length, errors: [...new Set(errors)] };
}

async function main() {
  const root = process.cwd();
  const evidenceRoot = path.join(root, "deliverables", "项目文档_V2.0", "evidence");
  const result = await validateEvidenceIndex({
    indexPath: path.join(evidenceRoot, "INDEX.md"),
    evidenceRoot,
  });
  if (result.errors.length > 0) {
    console.error("Evidence Index verification failed:\n" + result.errors.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(
      `Evidence Index verification passed for ${result.recordCount} record(s); no files were modified.`,
    );
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main();
