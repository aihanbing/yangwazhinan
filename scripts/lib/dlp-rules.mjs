import path from "node:path";

export const DLP_RULE_VERSION = "m1-ready-01-v1";

export const includedExtensions = new Set([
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
  ".txt",
]);

export const specialTextFiles = new Set([".env", ".gitignore", ".npmrc"]);

export const forbiddenPatterns = [
  { name: "private key", pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "AWS access key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "GitHub token", pattern: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  { name: "provider secret", pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { name: "mainland mobile number", pattern: /\b1[3-9]\d{9}\b/ },
  { name: "email address", pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i },
  { name: "identity card number", pattern: /\b\d{17}[\dXx]\b/ },
  {
    name: "assigned secret",
    pattern:
      /\b(?:api[_-]?key|client[_-]?secret|access[_-]?token|password)\b\s*[:=]\s*["']?(?!SYNTHETIC[_-])[^\s"'#]{12,}/i,
  },
];

export function detections(source, patterns = forbiddenPatterns) {
  return patterns.filter(({ pattern }) => pattern.test(source)).map(({ name }) => name);
}

export function isControlledTextFile(file) {
  return (
    includedExtensions.has(path.extname(file).toLowerCase()) ||
    specialTextFiles.has(path.basename(file))
  );
}

export function runDlpCanaries(detect = detections) {
  const probes = [
    { label: "mobile", source: ["138", "00000000"].join(""), expected: "mainland mobile number" },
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
    if (!detect(probe.source).includes(probe.expected)) {
      throw new Error(`DLP_SELF_TEST_FAILED_${probe.label}`);
    }
  }
  if (detect("password=SYNTHETIC_PLACEHOLDER_ONLY").length !== 0) {
    throw new Error("DLP_SELF_TEST_REJECTED_SYNTHETIC_PLACEHOLDER");
  }
  return probes.length;
}
