import { copyFile, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  MigrationChecksumMismatchError,
  SqliteSyntheticRelationalAdapter,
  applySyntheticMigrations,
  createSyntheticRelationalApplication,
  defaultMigrationsDirectory,
  openSyntheticDatabase,
  seedSyntheticDatabase,
  type RelationalFailurePoint,
} from "@yangwa/relational-adapter-poc";
import { SYNTHETIC_IDS, syntheticPrincipal } from "@yangwa/test-fixtures";
import { afterEach, describe, expect, it } from "vitest";

const temporaryDirectories: string[] = [];
const openAdapters: SqliteSyntheticRelationalAdapter[] = [];

async function databasePath(): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), "yangwa-spike02-"));
  temporaryDirectories.push(directory);
  return path.join(directory, "synthetic-poc.sqlite");
}

async function adapterWithConsent() {
  const file = await databasePath();
  const adapter = await SqliteSyntheticRelationalAdapter.open({
    databasePath: file,
  });
  openAdapters.push(adapter);
  adapter.testDriver().seedConsent({
    grantId: SYNTHETIC_IDS.grantId,
    subjectId: SYNTHETIC_IDS.subjectId,
    recipientAccountId: SYNTHETIC_IDS.collaboratorAccountId,
  });
  return { file, adapter, application: createSyntheticRelationalApplication(adapter) };
}

const revokeCommand = () => ({
  grantId: SYNTHETIC_IDS.grantId,
  principal: syntheticPrincipal(SYNTHETIC_IDS.ownerPrincipalRef),
  traceId: "trace_synthetic_relational_revoke",
});

afterEach(async () => {
  for (const adapter of openAdapters.splice(0)) {
    try {
      adapter.close();
    } catch {
      // Already closed by a persistence restart test.
    }
  }
  for (const directory of temporaryDirectories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

describe("Spike 02 migrations", () => {
  it("upgrades an empty database and is idempotent", async () => {
    const file = await databasePath();
    await applySyntheticMigrations(file);
    await expect(applySyntheticMigrations(file)).resolves.toBeUndefined();
  });

  it("applies the complete synthetic seed after upgrading an empty database", async () => {
    const file = await databasePath();
    await applySyntheticMigrations(file);
    await expect(seedSyntheticDatabase(file)).resolves.toBeUndefined();

    const database = openSyntheticDatabase(file);
    try {
      const consent = database
        .prepare(
          `SELECT grant_id, subject_id, recipient_account_id, purpose_code,
                  resource_scope, allowed_action, policy_version, active,
                  consent_version, valid_from, expires_at
           FROM synthetic_consent
           WHERE grant_id = ?`,
        )
        .get(SYNTHETIC_IDS.grantId) as
        | {
            grant_id: string;
            subject_id: string;
            recipient_account_id: string;
            purpose_code: string;
            resource_scope: string;
            allowed_action: string;
            policy_version: number;
            active: number;
            consent_version: number;
            valid_from: string;
            expires_at: string;
          }
        | undefined;

      expect(consent).toEqual({
        grant_id: SYNTHETIC_IDS.grantId,
        subject_id: SYNTHETIC_IDS.subjectId,
        recipient_account_id: SYNTHETIC_IDS.collaboratorAccountId,
        purpose_code: "SYNTHETIC_COLLABORATION",
        resource_scope: "SYNTHETIC_PUBLISHED_CONTENT",
        allowed_action: "read",
        policy_version: 1,
        active: 1,
        consent_version: 1,
        valid_from: "2020-01-01T00:00:00.000Z",
        expires_at: "2099-01-01T00:00:00.000Z",
      });
    } finally {
      database.close();
    }
  });

  it("rejects a checksum change to an already applied migration", async () => {
    const file = await databasePath();
    const copiedMigrations = path.join(path.dirname(file), "migrations");
    await mkdir(copiedMigrations);
    const source = path.join(defaultMigrationsDirectory, "001_synthetic_core.sql");
    const target = path.join(copiedMigrations, "001_synthetic_core.sql");
    await copyFile(source, target);
    await applySyntheticMigrations(file, copiedMigrations);
    const original = await readFile(target, "utf8");
    await writeFile(target, original + "\n-- SYNTHETIC_CHECKSUM_CHANGE\n", "utf8");
    await expect(applySyntheticMigrations(file, copiedMigrations)).rejects.toBeInstanceOf(
      MigrationChecksumMismatchError,
    );
  });
});

describe("relational consent unit of work", () => {
  const failurePoints: readonly RelationalFailurePoint[] = [
    "after_state",
    "after_audit",
    "after_outbox",
    "before_commit",
  ];

  it.each(failurePoints)("rolls all records back on %s", async (failurePoint) => {
    const { adapter } = await adapterWithConsent();
    await expect(
      adapter.testDriver().revokeWithFailure(revokeCommand(), failurePoint),
    ).rejects.toThrow(`INJECTED_RELATIONAL_FAILURE_${failurePoint.toUpperCase()}`);
    expect(adapter.testDriver().snapshot(SYNTHETIC_IDS.grantId)).toEqual({
      consent: { active: true, consentVersion: 1 },
      auditCount: 0,
      outboxCount: 0,
      deliveryCount: 0,
      projectionCount: 0,
    });
  });

  it("does not reveal grant existence to an unauthorized principal", async () => {
    const { adapter } = await adapterWithConsent();
    const unauthorized = syntheticPrincipal(SYNTHETIC_IDS.collaboratorPrincipalRef);
    const existing = {
      grantId: SYNTHETIC_IDS.grantId,
      principal: unauthorized,
      traceId: "trace_synthetic_existing_probe",
    };
    const missing = {
      ...existing,
      grantId: "grant_synthetic_missing",
      traceId: "trace_synthetic_missing_probe",
    };
    await expect(adapter.revokeConsent(existing)).rejects.toThrow("SYNTHETIC_AUTHORIZATION_DENIED");
    await expect(adapter.revokeConsent(missing)).rejects.toThrow("SYNTHETIC_AUTHORIZATION_DENIED");

    await expect(
      adapter.revokeConsent({
        ...missing,
        principal: syntheticPrincipal(SYNTHETIC_IDS.adminPrincipalRef),
      }),
    ).rejects.toThrow("SYNTHETIC_RESOURCE_NOT_AVAILABLE");
    expect(adapter.testDriver().snapshot(SYNTHETIC_IDS.grantId)).toMatchObject({
      consent: { active: true, consentVersion: 1 },
      auditCount: 3,
      outboxCount: 0,
    });
  });

  it("commits once, denies the old version, persists restart, and retries idempotently", async () => {
    const { file, adapter, application } = await adapterWithConsent();
    await expect(
      application.readAuthorizedResource({
        subjectId: SYNTHETIC_IDS.subjectId,
        contentId: SYNTHETIC_IDS.contentId,
        consentVersion: 1,
        principal: syntheticPrincipal(SYNTHETIC_IDS.collaboratorPrincipalRef),
        traceId: "trace_synthetic_relational_read_allow",
      }),
    ).resolves.toMatchObject({
      resourceCode: "SYNTHETIC_RESOURCE_AVAILABLE",
    });
    await expect(application.revokeConsent(revokeCommand())).resolves.toEqual({
      grantId: SYNTHETIC_IDS.grantId,
      consentVersion: 2,
      active: false,
      idempotent: false,
    });
    await expect(
      application.readAuthorizedResource({
        subjectId: SYNTHETIC_IDS.subjectId,
        contentId: SYNTHETIC_IDS.contentId,
        consentVersion: 1,
        principal: syntheticPrincipal(SYNTHETIC_IDS.collaboratorPrincipalRef),
        traceId: "trace_synthetic_relational_read_deny",
      }),
    ).rejects.toThrow("SYNTHETIC_AUTHORIZATION_DENIED");
    expect(adapter.testDriver().snapshot(SYNTHETIC_IDS.grantId)).toMatchObject({
      consent: { active: false, consentVersion: 2 },
      auditCount: 3,
      outboxCount: 1,
      deliveryCount: 1,
    });

    adapter.close();
    const restarted = await SqliteSyntheticRelationalAdapter.open({
      databasePath: file,
    });
    openAdapters.push(restarted);
    const restartedApplication = createSyntheticRelationalApplication(restarted);
    await expect(restartedApplication.revokeConsent(revokeCommand())).resolves.toEqual({
      grantId: SYNTHETIC_IDS.grantId,
      consentVersion: 2,
      active: false,
      idempotent: true,
    });
    expect(restarted.testDriver().snapshot(SYNTHETIC_IDS.grantId)).toMatchObject({
      auditCount: 3,
      outboxCount: 1,
      deliveryCount: 1,
    });
  });
});
