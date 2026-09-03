import type {
  SubjectAccessContext,
  SubjectScopedRecord,
  SubjectScopedRepository,
} from "@yangwa/m2-preflight-contracts";
import { SubjectScopeDeniedError } from "@yangwa/m2-preflight-contracts";
import { describe, expect, it } from "vitest";

const writeContext = (overrides: Partial<SubjectAccessContext> = {}): SubjectAccessContext => ({
  subjectId: "subject_synthetic_alpha",
  purpose: "SYNTHETIC_CARE",
  action: "WRITE",
  policyVersion: 1,
  consentVersion: 1,
  ...overrides,
});

const record = (overrides: Partial<SubjectScopedRecord> = {}): SubjectScopedRecord => ({
  recordId: "record_synthetic_alpha",
  subjectId: "subject_synthetic_alpha",
  payloadCode: "SYNTHETIC_PAYLOAD_ALPHA",
  ...overrides,
});

export function subjectScopedRepositoryConformance(
  name: string,
  createRepository: () => SubjectScopedRepository,
): void {
  describe(`${name} SubjectScopedRepository conformance`, () => {
    it("writes and reads only with the complete current access context", () => {
      const repository = createRepository();
      repository.write({
        commandId: "command_synthetic_write_alpha",
        context: writeContext(),
        record: record(),
      });
      expect(
        repository.read({ ...writeContext(), action: "READ" }, "record_synthetic_alpha"),
      ).toEqual(record());
      expect(repository.audits()).toEqual([
        expect.objectContaining({
          subjectId: "subject_synthetic_alpha",
          purpose: "SYNTHETIC_CARE",
          action: "WRITE",
          policyVersion: 1,
          consentVersion: 1,
          decision: "ALLOW",
          reason: "COMMITTED",
        }),
      ]);
    });

    it("denies cross-subject writes and cannot read another subject's record", () => {
      const repository = createRepository();
      expect(() =>
        repository.write({
          commandId: "command_synthetic_cross_subject",
          context: writeContext(),
          record: record({ subjectId: "subject_synthetic_beta" }),
        }),
      ).toThrow(SubjectScopeDeniedError);

      repository.write({
        commandId: "command_synthetic_write_beta",
        context: writeContext({ subjectId: "subject_synthetic_beta" }),
        record: record({ subjectId: "subject_synthetic_beta" }),
      });
      expect(
        repository.read({ ...writeContext(), action: "READ" }, "record_synthetic_alpha"),
      ).toBeUndefined();
      expect(repository.audits()[0]).toMatchObject({
        decision: "DENY",
        reason: "SUBJECT_MISMATCH",
      });
    });

    it.each([
      { policyVersion: 0, consentVersion: 1 },
      { policyVersion: 1, consentVersion: 0 },
    ])("fails closed for stale or invalid version context %o", (versions) => {
      const repository = createRepository();
      expect(() =>
        repository.write({
          commandId: "command_synthetic_stale_version",
          context: writeContext(versions),
          record: record(),
        }),
      ).toThrow(SubjectScopeDeniedError);
      expect(repository.audits()[0]).toMatchObject({
        decision: "DENY",
        reason: "VERSION_MISMATCH",
      });
    });

    it("makes repeated commands idempotent without duplicate audit entries", () => {
      const repository = createRepository();
      const command = {
        commandId: "command_synthetic_idempotent",
        context: writeContext(),
        record: record(),
      } as const;
      repository.write(command);
      repository.write(command);
      expect(repository.audits()).toHaveLength(1);
    });

    it("rejects action misuse and conflicting reuse of an idempotency key", () => {
      const repository = createRepository();
      expect(() =>
        repository.write({
          commandId: "command_synthetic_wrong_action",
          context: { ...writeContext(), action: "READ" },
          record: record(),
        }),
      ).toThrow(SubjectScopeDeniedError);

      const command = {
        commandId: "command_synthetic_reused",
        context: writeContext(),
        record: record(),
      } as const;
      repository.write(command);
      expect(() =>
        repository.write({
          ...command,
          record: record({ payloadCode: "SYNTHETIC_PAYLOAD_CHANGED" }),
        }),
      ).toThrow(SubjectScopeDeniedError);
      expect(
        repository.read({ ...writeContext(), action: "READ" }, command.record.recordId),
      ).toEqual(command.record);
    });

    it("rolls back data, idempotency and audit state on injected failure", () => {
      const repository = createRepository();
      const command = {
        commandId: "command_synthetic_failure",
        context: writeContext(),
        record: record(),
      } as const;
      expect(() => repository.write(command, { failBeforeCommit: true })).toThrow(
        "SYNTHETIC_SUBJECT_WRITE_FAILURE",
      );
      expect(
        repository.read({ ...writeContext(), action: "READ" }, "record_synthetic_alpha"),
      ).toBeUndefined();
      expect(repository.audits()).toHaveLength(0);
      expect(() => repository.write(command)).not.toThrow();
      expect(repository.audits()).toHaveLength(1);
    });

    it("redacts invalid context instead of copying untrusted values into audit", () => {
      const repository = createRepository();
      const untrustedSubject = "untrusted-subject-value";
      const untrustedCommand = "untrusted-command-value";
      expect(() =>
        repository.write({
          commandId: untrustedCommand,
          context: writeContext({ subjectId: untrustedSubject }),
          record: record({ subjectId: untrustedSubject }),
        }),
      ).toThrow(SubjectScopeDeniedError);
      const serializedAudit = JSON.stringify(repository.audits());
      expect(serializedAudit).not.toContain(untrustedSubject);
      expect(serializedAudit).not.toContain(untrustedCommand);
      expect(repository.audits()[0]).toMatchObject({
        subjectId: "subject_synthetic_redacted",
        commandId: "command_synthetic_redacted",
        decision: "DENY",
        reason: "INVALID_CONTEXT",
      });
    });
  });
}
