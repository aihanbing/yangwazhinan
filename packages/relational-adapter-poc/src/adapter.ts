import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  assertAuthenticatedPrincipal,
  assertMinimalAuditEvent,
  isControlledSyntheticId,
  type AuthorizationContext,
  type AuthenticatedPrincipal,
  type ConsentGrant,
  type MinimalAuditEvent,
  type SyntheticConsentRevocationCommand,
  type SyntheticConsentRevocationResult,
} from "@yangwa/contracts";
import type { AuditPort, ConsentReadRepository } from "@yangwa/authz";
import { applySyntheticMigrations, openSyntheticDatabase, rollback } from "./migrations.js";
import {
  RelationalSpikeError,
  type RelationalAdapterOptions,
  type RelationalAdapterTestDriver,
  type RelationalFailurePoint,
  type RelationalSnapshot,
  type SyntheticConsentSeed,
} from "./types.js";

const dbNowMilliseconds = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)";

export class SqliteSyntheticRelationalAdapter implements ConsentReadRepository, AuditPort {
  readonly #database: DatabaseSync;

  private constructor(database: DatabaseSync) {
    this.#database = database;
  }

  public static async open(
    options: RelationalAdapterOptions,
  ): Promise<SqliteSyntheticRelationalAdapter> {
    await applySyntheticMigrations(options.databasePath, options.migrationsDirectory);
    return new SqliteSyntheticRelationalAdapter(openSyntheticDatabase(options.databasePath));
  }

  public async revokeConsent(
    command: SyntheticConsentRevocationCommand,
  ): Promise<SyntheticConsentRevocationResult> {
    return this.#revoke(command);
  }

  public listFor(context: AuthorizationContext): readonly ConsentGrant[] {
    return (
      this.#database
        .prepare(
          `SELECT grant_id, subject_id, recipient_account_id, purpose_code,
                resource_scope, allowed_action, policy_version, active,
                consent_version, valid_from, expires_at
         FROM synthetic_consent
         WHERE subject_id = ? AND recipient_account_id = ?
         ORDER BY grant_id`,
        )
        .all(context.subjectId, context.actorAccountId) as Array<{
        grant_id: string;
        subject_id: string;
        recipient_account_id: string;
        purpose_code: "SYNTHETIC_COLLABORATION";
        resource_scope: "SYNTHETIC_PUBLISHED_CONTENT";
        allowed_action: "read";
        policy_version: number;
        active: number;
        consent_version: number;
        valid_from: string;
        expires_at: string;
      }>
    ).map((row) => ({
      grantId: row.grant_id,
      recipientAccountId: row.recipient_account_id,
      subjectId: row.subject_id,
      purpose: row.purpose_code,
      scopes: [row.resource_scope],
      actions: [row.allowed_action],
      policyVersion: row.policy_version,
      consentVersion: row.consent_version,
      active: row.active === 1,
      validFrom: row.valid_from,
      expiresAt: row.expires_at,
    }));
  }

  public append(event: MinimalAuditEvent): void {
    assertMinimalAuditEvent(event);
    this.#database
      .prepare(
        `INSERT INTO synthetic_audit (
           audit_id, event_type, actor_id, assurance_level, decision,
           reason_code, resource_type, resource_id, subject_id,
           purpose_code, resource_scope, action_code, policy_version,
           consent_version, occurred_at, trace_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        `audit_synthetic_authz_${randomUUID().replaceAll("-", "")}`,
        event.eventType,
        event.actorAccountId,
        event.assurance ?? null,
        event.decision,
        event.reason,
        event.resourceType,
        event.resourceId,
        event.subjectId ?? "subject_synthetic_unknown",
        event.purpose ?? null,
        event.scope ?? null,
        event.action,
        event.policyVersion ?? null,
        event.consentVersion ?? null,
        event.occurredAt,
        event.traceId,
      );
  }

  public close(): void {
    this.#database.close();
  }

  public testDriver(): RelationalAdapterTestDriver {
    return Object.freeze({
      revokeWithFailure: (
        command: SyntheticConsentRevocationCommand,
        failurePoint: RelationalFailurePoint,
      ) => this.#revoke(command, failurePoint),
      snapshot: (grantId: string) => this.#snapshot(grantId),
      seedConsent: (seed: SyntheticConsentSeed) => this.#seedConsent(seed),
      seedOutbox: (input: {
        eventId: string;
        eventType: "SYNTHETIC_PROJECTION" | "SYNTHETIC_POISON";
        aggregateId: string;
        eventVersion: number;
        maxAttempts?: number;
      }) => this.#seedOutbox(input),
      forceLeaseExpired: (consumerId: string, eventId: string) => {
        this.#database
          .prepare(
            `UPDATE consumer_delivery SET lease_until = 0
             WHERE consumer_id = ? AND event_id = ? AND status = 'leased'`,
          )
          .run(consumerId, eventId);
      },
      delivery: (consumerId: string, eventId: string) =>
        this.#database
          .prepare("SELECT * FROM consumer_delivery WHERE consumer_id = ? AND event_id = ?")
          .get(consumerId, eventId) as Readonly<Record<string, unknown>> | undefined,
    });
  }

  async #revoke(
    command: SyntheticConsentRevocationCommand,
    failurePoint?: RelationalFailurePoint,
  ): Promise<SyntheticConsentRevocationResult> {
    assertCommand(command);
    this.#database.exec("BEGIN IMMEDIATE");
    try {
      const current = this.#database
        .prepare(
          `SELECT grant_id, subject_id, active, consent_version
           FROM synthetic_consent WHERE grant_id = ?`,
        )
        .get(command.grantId) as
        | {
            grant_id: string;
            subject_id: string;
            active: number;
            consent_version: number;
          }
        | undefined;
      if (current === undefined) {
        const isAdmin = command.principal.roles.includes("ADMIN");
        appendRevokeAudit(
          this.#database,
          command,
          "subject_synthetic_unknown",
          "DENY",
          isAdmin
            ? "CONSENT_GRANT_NOT_FOUND"
            : command.principal.roles.includes("OWNER")
              ? "RESOURCE_OWNER_REQUIRED"
              : "ROLE_NOT_PERMITTED",
          0,
        );
        this.#database.exec("COMMIT");
        throw new RelationalSpikeError(
          isAdmin ? "SYNTHETIC_RESOURCE_NOT_AVAILABLE" : "SYNTHETIC_AUTHORIZATION_DENIED",
        );
      }
      if (!canMutate(command.principal, current.subject_id)) {
        appendRevokeAudit(
          this.#database,
          command,
          current.subject_id,
          "DENY",
          command.principal.roles.includes("OWNER")
            ? "RESOURCE_OWNER_REQUIRED"
            : "ROLE_NOT_PERMITTED",
          current.consent_version,
        );
        this.#database.exec("COMMIT");
        throw new RelationalSpikeError("SYNTHETIC_AUTHORIZATION_DENIED");
      }
      if (current.active === 0) {
        this.#database.exec("COMMIT");
        return {
          grantId: current.grant_id,
          consentVersion: current.consent_version,
          active: false,
          idempotent: true,
        };
      }

      const nextVersion = current.consent_version + 1;
      const occurredAt = new Date().toISOString();
      this.#database
        .prepare("UPDATE synthetic_consent SET active = 0, consent_version = ? WHERE grant_id = ?")
        .run(nextVersion, command.grantId);
      failAt(failurePoint, "after_state");

      const suffix = `${command.grantId.replace("grant_synthetic_", "")}_v${nextVersion}`;
      appendRevokeAudit(
        this.#database,
        command,
        current.subject_id,
        "ALLOW",
        "CONSENT_REVOKE_COMMITTED",
        nextVersion,
        occurredAt,
        `audit_synthetic_revoke_${suffix}`,
      );
      failAt(failurePoint, "after_audit");

      const eventId = `event_synthetic_revoke_${suffix}`;
      this.#database
        .prepare(
          `INSERT INTO synthetic_outbox (
             event_id, event_type, aggregate_id, event_version,
             idempotency_key, payload_json, created_at
           ) VALUES (?, 'CONSENT_REVOKED', ?, ?, ?, ?, ?)`,
        )
        .run(
          eventId,
          command.grantId,
          nextVersion,
          eventId,
          JSON.stringify({
            grantId: command.grantId,
            consentVersion: nextVersion,
            active: false,
          }),
          occurredAt,
        );
      this.#database
        .prepare(
          `INSERT INTO consumer_delivery (
             consumer_id, event_id, idempotency_key, status, attempt,
             max_attempts, available_at
           ) VALUES ('consumer_synthetic_projection', ?, ?, 'pending', 0, 3,
             ${dbNowMilliseconds})`,
        )
        .run(eventId, eventId);
      failAt(failurePoint, "after_outbox");
      failAt(failurePoint, "before_commit");
      this.#database.exec("COMMIT");
      return {
        grantId: command.grantId,
        consentVersion: nextVersion,
        active: false,
        idempotent: false,
      };
    } catch (error: unknown) {
      rollback(this.#database);
      if (isBusy(error)) {
        throw new RelationalSpikeError("SYNTHETIC_SERVICE_UNAVAILABLE");
      }
      throw error;
    }
  }

  #seedConsent(seed: SyntheticConsentSeed): void {
    assertSeed(seed);
    this.#database
      .prepare(
        `INSERT INTO synthetic_consent (
           grant_id, subject_id, recipient_account_id, purpose_code,
           resource_scope, allowed_action, policy_version, active,
           consent_version, valid_from, expires_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        seed.grantId,
        seed.subjectId,
        seed.recipientAccountId,
        seed.purpose ?? "SYNTHETIC_COLLABORATION",
        seed.resourceScope ?? "SYNTHETIC_PUBLISHED_CONTENT",
        seed.allowedAction ?? "read",
        seed.policyVersion ?? 1,
        seed.active === false ? 0 : 1,
        seed.consentVersion ?? 1,
        seed.validFrom ?? "2020-01-01T00:00:00.000Z",
        seed.expiresAt ?? "2099-01-01T00:00:00.000Z",
      );
  }

  #seedOutbox(input: {
    eventId: string;
    eventType: "SYNTHETIC_PROJECTION" | "SYNTHETIC_POISON";
    aggregateId: string;
    eventVersion: number;
    maxAttempts?: number;
  }): void {
    if (
      !isControlledSyntheticId(input.eventId) ||
      !isControlledSyntheticId(input.aggregateId) ||
      !Number.isSafeInteger(input.eventVersion) ||
      input.eventVersion < 1
    ) {
      throw new RelationalSpikeError("SYNTHETIC_INPUT_INVALID");
    }
    const occurredAt = new Date().toISOString();
    this.#database.exec("BEGIN IMMEDIATE");
    try {
      this.#database
        .prepare(
          `INSERT INTO synthetic_outbox (
             event_id, event_type, aggregate_id, event_version,
             idempotency_key, payload_json, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.eventId,
          input.eventType,
          input.aggregateId,
          input.eventVersion,
          input.eventId,
          JSON.stringify({
            aggregateId: input.aggregateId,
            eventVersion: input.eventVersion,
          }),
          occurredAt,
        );
      this.#database
        .prepare(
          `INSERT INTO consumer_delivery (
             consumer_id, event_id, idempotency_key, status, attempt,
             max_attempts, available_at
           ) VALUES ('consumer_synthetic_projection', ?, ?, 'pending', 0, ?,
             ${dbNowMilliseconds})`,
        )
        .run(input.eventId, input.eventId, input.maxAttempts ?? 3);
      this.#database.exec("COMMIT");
    } catch (error: unknown) {
      rollback(this.#database);
      throw error;
    }
  }

  #snapshot(grantId: string): RelationalSnapshot {
    const consent = this.#database
      .prepare("SELECT active, consent_version FROM synthetic_consent WHERE grant_id = ?")
      .get(grantId) as { active: number; consent_version: number } | undefined;
    const count = (table: string): number =>
      Number(
        (
          this.#database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as {
            count: number;
          }
        ).count,
      );
    return {
      ...(consent === undefined
        ? {}
        : {
            consent: {
              active: consent.active === 1,
              consentVersion: consent.consent_version,
            },
          }),
      auditCount: count("synthetic_audit"),
      outboxCount: count("synthetic_outbox"),
      deliveryCount: count("consumer_delivery"),
      projectionCount: count("synthetic_projection"),
    };
  }
}

function assertCommand(command: SyntheticConsentRevocationCommand): void {
  assertAuthenticatedPrincipal(command.principal);
  if (!isControlledSyntheticId(command.grantId) || !isControlledSyntheticId(command.traceId)) {
    throw new RelationalSpikeError("SYNTHETIC_INPUT_INVALID");
  }
}

function assertSeed(seed: SyntheticConsentSeed): void {
  if (
    !isControlledSyntheticId(seed.grantId) ||
    !isControlledSyntheticId(seed.subjectId) ||
    !isControlledSyntheticId(seed.recipientAccountId) ||
    (seed.policyVersion !== undefined &&
      (!Number.isSafeInteger(seed.policyVersion) || seed.policyVersion < 1))
  ) {
    throw new RelationalSpikeError("SYNTHETIC_INPUT_INVALID");
  }
}

function appendRevokeAudit(
  database: DatabaseSync,
  command: SyntheticConsentRevocationCommand,
  subjectId: string,
  decision: "ALLOW" | "DENY",
  reasonCode:
    | "CONSENT_REVOKE_COMMITTED"
    | "CONSENT_GRANT_NOT_FOUND"
    | "RESOURCE_OWNER_REQUIRED"
    | "ROLE_NOT_PERMITTED",
  consentVersion: number,
  occurredAt = new Date().toISOString(),
  auditId = `audit_synthetic_revoke_${randomUUID().replaceAll("-", "")}`,
): void {
  database
    .prepare(
      `INSERT INTO synthetic_audit (
         audit_id, event_type, actor_id, assurance_level, decision,
         reason_code, resource_type, resource_id, subject_id,
         action_code, policy_version, consent_version, occurred_at, trace_id
       ) VALUES (?, 'CONSENT_REVOKE_DECISION', ?, ?, ?, ?,
         'CONSENT_GRANT', ?, ?, 'revoke', 1, ?, ?, ?)`,
    )
    .run(
      auditId,
      command.principal.accountId,
      command.principal.assurance,
      decision,
      reasonCode,
      command.grantId,
      subjectId,
      consentVersion,
      occurredAt,
      command.traceId,
    );
}

function canMutate(principal: AuthenticatedPrincipal, subjectId: string): boolean {
  return (
    principal.roles.includes("ADMIN") ||
    (principal.roles.includes("OWNER") && principal.ownedSubjectIds.includes(subjectId))
  );
}

function failAt(
  configured: RelationalFailurePoint | undefined,
  current: RelationalFailurePoint,
): void {
  if (configured === current) {
    throw new Error(`INJECTED_RELATIONAL_FAILURE_${current.toUpperCase()}`);
  }
}

function isBusy(error: unknown): boolean {
  return error instanceof Error && /SQLITE_BUSY|database is locked/i.test(error.message);
}

export function syntheticTraceId(): string {
  return `trace_synthetic_${randomUUID().replaceAll("-", "")}`;
}
