import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const ALLOWED_STATUSES = new Set([
  "REQUIRED",
  "PLATFORM_ADAPTER",
  "EXPLICIT_DEGRADE",
  "OUT_OF_SCOPE",
]);
const REQUIRED_PLATFORMS = ["web-mobile", "web-desktop", "weapp"];
const REQUIRED_NON_DEGRADABLE = [
  "authentication-contract",
  "controlled-errors",
  "idempotency",
  "subject-scope",
  "weak-network-retry",
  "sensitive-field-protection",
];

const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value : undefined;

export function validatePlatformCapabilities(input) {
  const failures = [];
  const root = object(input);
  if (root === undefined) return ["matrix root must be an object"];
  if (root.classification !== "SYNTHETIC_ONLY")
    failures.push("classification must be SYNTHETIC_ONLY");
  if (root.mode !== "NON_EVIDENCE") failures.push("mode must be NON_EVIDENCE");
  if (!Number.isSafeInteger(root.contractVersion) || root.contractVersion < 1) {
    failures.push("contractVersion must be a positive integer");
  }
  if (JSON.stringify(root).toUpperCase().includes("TBD")) failures.push("TBD is not permitted");

  const configuredPlatforms = Array.isArray(root.requiredPlatforms) ? root.requiredPlatforms : [];
  for (const platform of REQUIRED_PLATFORMS) {
    if (!configuredPlatforms.includes(platform))
      failures.push(`requiredPlatforms missing ${platform}`);
  }
  for (const platform of configuredPlatforms) {
    if (!REQUIRED_PLATFORMS.includes(platform)) failures.push(`unexpected platform ${platform}`);
  }

  const nonDegradable = Array.isArray(root.nonDegradableCapabilities)
    ? root.nonDegradableCapabilities
    : [];
  for (const capability of REQUIRED_NON_DEGRADABLE) {
    if (!nonDegradable.includes(capability)) {
      failures.push(`nonDegradableCapabilities missing ${capability}`);
    }
  }

  const platforms = object(root.platforms) ?? {};
  for (const platform of REQUIRED_PLATFORMS) {
    const capabilities = object(platforms[platform]);
    if (capabilities === undefined) {
      failures.push(`platform missing ${platform}`);
      continue;
    }
    for (const capability of nonDegradable) {
      const declaration = object(capabilities[capability]);
      if (declaration === undefined) {
        failures.push(`${platform} missing capability ${capability}`);
        continue;
      }
      if (!["REQUIRED", "PLATFORM_ADAPTER"].includes(declaration.status)) {
        failures.push(`${platform}/${capability} cannot degrade (${String(declaration.status)})`);
      }
    }
    for (const [capability, rawDeclaration] of Object.entries(capabilities)) {
      const declaration = object(rawDeclaration);
      if (declaration === undefined || !ALLOWED_STATUSES.has(declaration.status)) {
        failures.push(`${platform}/${capability} has invalid or implicit status`);
        continue;
      }
      if (
        declaration.status === "EXPLICIT_DEGRADE" &&
        (typeof declaration.reasonCode !== "string" ||
          declaration.reasonCode.trim().length === 0 ||
          typeof declaration.fallbackCode !== "string" ||
          declaration.fallbackCode.trim().length === 0)
      ) {
        failures.push(
          `${platform}/${capability} explicit degrade requires reasonCode and fallbackCode`,
        );
      }
      if (
        declaration.status === "OUT_OF_SCOPE" &&
        (typeof declaration.reasonCode !== "string" || declaration.reasonCode.trim().length === 0)
      ) {
        failures.push(`${platform}/${capability} out of scope requires reasonCode`);
      }
    }
  }
  for (const platform of Object.keys(platforms)) {
    if (!REQUIRED_PLATFORMS.includes(platform))
      failures.push(`platforms contains unexpected ${platform}`);
  }
  return failures;
}

function assertCanaries(matrix) {
  const cases = [
    ["missing platform", (copy) => delete copy.platforms.weapp],
    ["missing capability", (copy) => delete copy.platforms["web-mobile"].idempotency],
    ["illegal status", (copy) => (copy.platforms["web-mobile"].idempotency.status = "OPTIONAL")],
    ["TBD", (copy) => (copy.platforms["web-mobile"].idempotency.note = "TBD")],
    [
      "implicit degrade",
      (copy) => (copy.platforms["web-desktop"]["provider-identity-bridge"] = {}),
    ],
    [
      "empty degrade reason",
      (copy) => (copy.platforms["web-desktop"]["provider-identity-bridge"].reasonCode = ""),
    ],
  ];
  for (const [label, mutate] of cases) {
    const copy = structuredClone(matrix);
    mutate(copy);
    if (validatePlatformCapabilities(copy).length === 0) {
      throw new Error(`PLATFORM_MATRIX_SELF_TEST_FAILED_${label.replaceAll(" ", "_")}`);
    }
  }
}

async function main() {
  const root = process.cwd();
  const matrixPath = path.join(root, "config", "gate-a", "platform-capabilities.synthetic.json");
  const matrix = JSON.parse(await readFile(matrixPath, "utf8"));
  assertCanaries(matrix);
  const failures = validatePlatformCapabilities(matrix);
  if (failures.length > 0) {
    console.error(`Synthetic platform capability verification failed:\n${failures.join("\n")}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    "NON_EVIDENCE/SYNTHETIC_ONLY platform capability matrix passed for web-mobile, web-desktop and weapp; this is not Gate evidence.",
  );
}

const isDirect =
  process.argv[1] !== undefined &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isDirect) await main();
