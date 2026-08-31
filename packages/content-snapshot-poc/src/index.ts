import {
  assertAuthenticatedPrincipal,
  isControlledSyntheticId,
  type AuditReason,
  type AuthenticatedPrincipal,
  type Clock,
  type MinimalAuditEvent,
} from "@yangwa/contracts";
import type {
  NewOutboxEvent,
  TransactionContextPort,
  TransactionalStatePort,
} from "@yangwa/outbox-poc";

export type ContentStatus = "draft" | "approved" | "published" | "withdrawn";
export type ContentFailurePoint = "after_state" | "after_audit" | "after_outbox";

export interface ContentRecord {
  readonly contentId: string;
  readonly version: number;
  readonly authorAccountId: string;
  readonly contentRef: string;
  readonly approvals: readonly string[];
  readonly status: ContentStatus;
  readonly marker: "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE";
}

export interface TaskSnapshot {
  readonly snapshotId: string;
  readonly contentId: string;
  readonly contentVersion: number;
  readonly contentRef: string;
  readonly marker: "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE";
}

export interface TaskSnapshotView {
  readonly snapshot: TaskSnapshot;
  readonly lifecycleStatus: "ACTIVE" | "INVALIDATED";
  readonly lifecycleReason: "CONTENT_ACTIVE" | "CONTENT_WITHDRAWN";
}

export class ContentCommandDeniedError extends Error {
  public constructor(public readonly reason: AuditReason) {
    super(`CONTENT_COMMAND_DENIED_${reason}`);
    this.name = "ContentCommandDeniedError";
  }
}

export class SnapshotConflictError extends ContentCommandDeniedError {
  public constructor() {
    super("SNAPSHOT_ID_CONFLICT");
    this.name = "SnapshotConflictError";
  }
}

const contentKey = (contentId: string, version: number): string =>
  `content:${contentId}:${version}`;
const latestKey = (contentId: string): string => `content-latest:${contentId}`;
const snapshotKey = (snapshotId: string): string => `snapshot:${snapshotId}`;

type CommandOutcome<T> =
  | { readonly allowed: true; readonly value: T }
  | { readonly allowed: false; readonly reason: AuditReason };

export class ContentSnapshotService {
  public constructor(
    private readonly state: TransactionalStatePort,
    private readonly clock: Clock,
  ) {}

  public createDraft(
    principal: AuthenticatedPrincipal,
    input: {
      contentId: string;
      version: number;
      authorAccountId: string;
      contentRef: string;
    },
  ): ContentRecord {
    this.assertPrincipal(principal);
    assertContentIdentity(input.contentId, input.authorAccountId, input.version);
    if (!/^content_ref_synthetic_[a-z0-9_:-]+$/.test(input.contentRef)) {
      throw new Error("INVALID_SYNTHETIC_CONTENT_REFERENCE");
    }
    const outcome = this.state.transaction<CommandOutcome<ContentRecord>>((transaction) => {
      const policyReason = this.ownerOrAdminReason(principal, input.authorAccountId);
      const stub = contentStub(input);
      if (policyReason !== undefined) {
        transaction.appendAudit(
          this.contentAudit(
            stub,
            principal,
            "CONTENT_DRAFT_DECISION",
            "create",
            "DENY",
            policyReason,
          ),
        );
        return { allowed: false, reason: policyReason };
      }
      const key = contentKey(input.contentId, input.version);
      if (transaction.get(key) !== undefined) {
        transaction.appendAudit(
          this.contentAudit(
            stub,
            principal,
            "CONTENT_DRAFT_DECISION",
            "create",
            "DENY",
            "CONTENT_VERSION_CONFLICT",
          ),
        );
        return { allowed: false, reason: "CONTENT_VERSION_CONFLICT" };
      }
      const record: ContentRecord = {
        ...input,
        approvals: [],
        status: "draft",
        marker: "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE",
      };
      transaction.set(key, record);
      transaction.appendAudit(
        this.contentAudit(
          record,
          principal,
          "CONTENT_DRAFT_DECISION",
          "create",
          "ALLOW",
          "EXPLICIT_GRANT",
        ),
      );
      return { allowed: true, value: record };
    });
    return unwrap(outcome);
  }

  public approve(
    contentId: string,
    version: number,
    principal: AuthenticatedPrincipal,
  ): ContentRecord {
    this.assertPrincipal(principal);
    assertContentIdentity(contentId, principal.accountId, version);
    const outcome = this.state.transaction<CommandOutcome<ContentRecord>>((transaction) => {
      const current = transaction.get<ContentRecord>(contentKey(contentId, version));
      if (current === undefined) {
        return this.auditContentDenial(
          transaction,
          contentStub({
            contentId,
            version,
            authorAccountId: principal.accountId,
            contentRef: "content_ref_synthetic_missing",
          }),
          principal,
          "CONTENT_APPROVAL_DECISION",
          "approve",
          "CONTENT_NOT_FOUND",
        );
      }
      if (current.authorAccountId === principal.accountId) {
        return this.auditContentDenial(
          transaction,
          current,
          principal,
          "CONTENT_APPROVAL_DECISION",
          "approve",
          "AUTHOR_SELF_REVIEW_DENIED",
        );
      }
      if (!principal.roles.includes("REVIEWER")) {
        return this.auditContentDenial(
          transaction,
          current,
          principal,
          "CONTENT_APPROVAL_DECISION",
          "approve",
          "ROLE_NOT_PERMITTED",
        );
      }
      if (current.approvals.includes(principal.accountId)) {
        return this.auditContentDenial(
          transaction,
          current,
          principal,
          "CONTENT_APPROVAL_DECISION",
          "approve",
          "DISTINCT_APPROVER_REQUIRED",
        );
      }
      if (current.status !== "draft") {
        return this.auditContentDenial(
          transaction,
          current,
          principal,
          "CONTENT_APPROVAL_DECISION",
          "approve",
          "CONTENT_STATE_NOT_PERMITTED",
        );
      }
      const approvals = [...current.approvals, principal.accountId];
      const next: ContentRecord = {
        ...current,
        approvals,
        status: approvals.length >= 2 ? "approved" : "draft",
      };
      transaction.set(contentKey(contentId, version), next);
      transaction.appendAudit(
        this.contentAudit(
          next,
          principal,
          "CONTENT_APPROVAL_DECISION",
          "approve",
          "ALLOW",
          "EXPLICIT_GRANT",
        ),
      );
      return { allowed: true, value: next };
    });
    return unwrap(outcome);
  }

  public publish(
    contentId: string,
    version: number,
    principal: AuthenticatedPrincipal,
    failurePoint?: ContentFailurePoint,
  ): ContentRecord {
    this.assertPrincipal(principal);
    assertContentIdentity(contentId, principal.accountId, version);
    const outcome = this.state.transaction<CommandOutcome<ContentRecord>>((transaction) => {
      const current = transaction.get<ContentRecord>(contentKey(contentId, version));
      if (current === undefined) {
        return this.auditContentDenial(
          transaction,
          contentStub({
            contentId,
            version,
            authorAccountId: principal.accountId,
            contentRef: "content_ref_synthetic_missing",
          }),
          principal,
          "CONTENT_PUBLISH_DECISION",
          "publish",
          "CONTENT_NOT_FOUND",
        );
      }
      if (!principal.roles.includes("ADMIN")) {
        return this.auditContentDenial(
          transaction,
          current,
          principal,
          "CONTENT_PUBLISH_DECISION",
          "publish",
          "ROLE_NOT_PERMITTED",
        );
      }
      if (current.status === "draft" && new Set(current.approvals).size < 2) {
        return this.auditContentDenial(
          transaction,
          current,
          principal,
          "CONTENT_PUBLISH_DECISION",
          "publish",
          "TWO_APPROVALS_REQUIRED",
        );
      }
      if (current.status !== "approved") {
        return this.auditContentDenial(
          transaction,
          current,
          principal,
          "CONTENT_PUBLISH_DECISION",
          "publish",
          "CONTENT_STATE_NOT_PERMITTED",
        );
      }
      const occurredAt = this.clock.now().toISOString();
      const next: ContentRecord = { ...current, status: "published" };
      transaction.set(contentKey(contentId, version), next);
      transaction.set(latestKey(contentId), { version });
      failAt(failurePoint, "after_state");
      transaction.appendAudit(
        this.contentAudit(
          next,
          principal,
          "CONTENT_PUBLISH_DECISION",
          "publish",
          "ALLOW",
          "CONTENT_PUBLISH_COMMITTED",
          occurredAt,
        ),
      );
      failAt(failurePoint, "after_audit");
      transaction.emit(this.lifecycleEvent(next, "CONTENT_PUBLISHED", occurredAt));
      failAt(failurePoint, "after_outbox");
      return { allowed: true, value: next };
    });
    return unwrap(outcome);
  }

  public withdraw(
    contentId: string,
    version: number,
    principal: AuthenticatedPrincipal,
    failurePoint?: ContentFailurePoint,
  ): ContentRecord {
    this.assertPrincipal(principal);
    assertContentIdentity(contentId, principal.accountId, version);
    const outcome = this.state.transaction<CommandOutcome<ContentRecord>>((transaction) => {
      const current = transaction.get<ContentRecord>(contentKey(contentId, version));
      if (current === undefined) {
        return this.auditContentDenial(
          transaction,
          contentStub({
            contentId,
            version,
            authorAccountId: principal.accountId,
            contentRef: "content_ref_synthetic_missing",
          }),
          principal,
          "CONTENT_WITHDRAW_DECISION",
          "withdraw",
          "CONTENT_NOT_FOUND",
        );
      }
      if (!principal.roles.includes("ADMIN")) {
        return this.auditContentDenial(
          transaction,
          current,
          principal,
          "CONTENT_WITHDRAW_DECISION",
          "withdraw",
          "ROLE_NOT_PERMITTED",
        );
      }
      if (current.status !== "published") {
        return this.auditContentDenial(
          transaction,
          current,
          principal,
          "CONTENT_WITHDRAW_DECISION",
          "withdraw",
          "CONTENT_STATE_NOT_PERMITTED",
        );
      }
      const occurredAt = this.clock.now().toISOString();
      const next: ContentRecord = { ...current, status: "withdrawn" };
      transaction.set(contentKey(contentId, version), next);
      const latest = transaction.get<{ version: number }>(latestKey(contentId));
      if (latest?.version === version) transaction.delete(latestKey(contentId));
      failAt(failurePoint, "after_state");
      transaction.appendAudit(
        this.contentAudit(
          next,
          principal,
          "CONTENT_WITHDRAW_DECISION",
          "withdraw",
          "ALLOW",
          "CONTENT_WITHDRAW_COMMITTED",
          occurredAt,
        ),
      );
      failAt(failurePoint, "after_audit");
      transaction.emit(this.lifecycleEvent(next, "CONTENT_WITHDRAWN", occurredAt));
      failAt(failurePoint, "after_outbox");
      return { allowed: true, value: next };
    });
    return unwrap(outcome);
  }

  public getPublished(contentId: string): ContentRecord | undefined {
    const latest = this.state.readState<{ version: number }>(latestKey(contentId));
    if (latest === undefined) return undefined;
    const record = this.state.readState<ContentRecord>(contentKey(contentId, latest.version));
    return record?.status === "published" ? record : undefined;
  }

  public createTaskSnapshot(
    snapshotId: string,
    contentId: string,
    principal: AuthenticatedPrincipal,
  ): TaskSnapshot {
    this.assertPrincipal(principal);
    if (!isControlledSyntheticId(snapshotId) || !isControlledSyntheticId(contentId)) {
      throw new Error("INVALID_SNAPSHOT_COMMAND");
    }
    const outcome = this.state.transaction<CommandOutcome<TaskSnapshot>>((transaction) => {
      const latest = transaction.get<{ version: number }>(latestKey(contentId));
      const current =
        latest === undefined
          ? undefined
          : transaction.get<ContentRecord>(contentKey(contentId, latest.version));
      const policyReason =
        current === undefined
          ? undefined
          : this.ownerOrAdminReason(principal, current.authorAccountId);
      if (policyReason !== undefined) {
        return this.auditSnapshotDenial(
          transaction,
          snapshotId,
          contentId,
          principal,
          policyReason,
        );
      }
      if (current === undefined || current.status !== "published") {
        return this.auditSnapshotDenial(
          transaction,
          snapshotId,
          contentId,
          principal,
          "NO_PUBLISHED_CONTENT",
        );
      }
      const intended: TaskSnapshot = {
        snapshotId,
        contentId,
        contentVersion: current.version,
        contentRef: current.contentRef,
        marker: "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE",
      };
      const existing = transaction.get<TaskSnapshot>(snapshotKey(snapshotId));
      if (existing !== undefined) {
        if (sameSnapshot(existing, intended)) {
          return { allowed: true, value: existing };
        }
        return this.auditSnapshotDenial(
          transaction,
          snapshotId,
          contentId,
          principal,
          "SNAPSHOT_ID_CONFLICT",
        );
      }
      transaction.set(snapshotKey(snapshotId), intended);
      transaction.appendAudit(
        snapshotAudit(
          snapshotId,
          principal,
          "ALLOW",
          "SNAPSHOT_CREATE_COMMITTED",
          this.clock.now().toISOString(),
        ),
      );
      return { allowed: true, value: intended };
    });
    if (!outcome.allowed && outcome.reason === "SNAPSHOT_ID_CONFLICT") {
      throw new SnapshotConflictError();
    }
    return unwrap(outcome);
  }

  public getTaskSnapshot(snapshotId: string): TaskSnapshotView | undefined {
    const snapshot = this.state.readState<TaskSnapshot>(snapshotKey(snapshotId));
    if (snapshot === undefined) return undefined;
    const source = this.state.readState<ContentRecord>(
      contentKey(snapshot.contentId, snapshot.contentVersion),
    );
    return snapshotView(snapshot, source);
  }

  public readTaskSnapshot(snapshotId: string, principal: AuthenticatedPrincipal): TaskSnapshotView {
    this.assertPrincipal(principal);
    if (!isControlledSyntheticId(snapshotId)) {
      throw new Error("INVALID_SNAPSHOT_COMMAND");
    }
    const outcome = this.state.transaction<CommandOutcome<TaskSnapshotView>>((transaction) => {
      const snapshot = transaction.get<TaskSnapshot>(snapshotKey(snapshotId));
      if (snapshot === undefined) {
        transaction.appendAudit(
          snapshotReadAudit(
            snapshotId,
            principal,
            "DENY",
            "SNAPSHOT_NOT_FOUND",
            this.clock.now().toISOString(),
          ),
        );
        return { allowed: false, reason: "SNAPSHOT_NOT_FOUND" };
      }
      const source = transaction.get<ContentRecord>(
        contentKey(snapshot.contentId, snapshot.contentVersion),
      );
      const reason = principal.roles.includes("ADMIN")
        ? undefined
        : !principal.roles.includes("OWNER")
          ? "ROLE_NOT_PERMITTED"
          : source?.authorAccountId !== principal.accountId
            ? "RESOURCE_OWNER_REQUIRED"
            : undefined;
      if (reason !== undefined) {
        transaction.appendAudit(
          snapshotReadAudit(snapshotId, principal, "DENY", reason, this.clock.now().toISOString()),
        );
        return { allowed: false, reason };
      }
      transaction.appendAudit(
        snapshotReadAudit(
          snapshotId,
          principal,
          "ALLOW",
          "EXPLICIT_GRANT",
          this.clock.now().toISOString(),
        ),
      );
      return { allowed: true, value: snapshotView(snapshot, source) };
    });
    return unwrap(outcome);
  }

  private assertPrincipal(principal: AuthenticatedPrincipal): void {
    assertAuthenticatedPrincipal(principal);
  }

  private ownerOrAdminReason(
    principal: AuthenticatedPrincipal,
    ownerAccountId: string,
  ): "ROLE_NOT_PERMITTED" | "RESOURCE_OWNER_REQUIRED" | undefined {
    if (principal.roles.includes("ADMIN")) return undefined;
    if (!principal.roles.includes("OWNER")) return "ROLE_NOT_PERMITTED";
    return principal.accountId === ownerAccountId ? undefined : "RESOURCE_OWNER_REQUIRED";
  }

  private auditContentDenial(
    transaction: TransactionContextPort,
    record: ContentRecord,
    principal: AuthenticatedPrincipal,
    eventType: MinimalAuditEvent["eventType"],
    action: MinimalAuditEvent["action"],
    reason: AuditReason,
  ): CommandOutcome<never> {
    transaction.appendAudit(
      this.contentAudit(record, principal, eventType, action, "DENY", reason),
    );
    return { allowed: false, reason };
  }

  private auditSnapshotDenial(
    transaction: TransactionContextPort,
    snapshotId: string,
    _contentId: string,
    principal: AuthenticatedPrincipal,
    reason: AuditReason,
  ): CommandOutcome<never> {
    transaction.appendAudit(
      snapshotAudit(snapshotId, principal, "DENY", reason, this.clock.now().toISOString()),
    );
    return { allowed: false, reason };
  }

  private contentAudit(
    record: ContentRecord,
    principal: AuthenticatedPrincipal,
    eventType: MinimalAuditEvent["eventType"],
    action: MinimalAuditEvent["action"],
    decision: MinimalAuditEvent["decision"],
    reason: AuditReason,
    occurredAt = this.clock.now().toISOString(),
  ): MinimalAuditEvent {
    return {
      eventType,
      actorAccountId: principal.accountId,
      action,
      assurance: principal.assurance,
      approvalCount: new Set(record.approvals).size,
      decision,
      reason,
      occurredAt,
      traceId: principal.traceId,
      resourceType: "CONTENT",
      resourceId: record.contentId,
    };
  }

  private lifecycleEvent(
    record: ContentRecord,
    eventType: "CONTENT_PUBLISHED" | "CONTENT_WITHDRAWN",
    occurredAt: string,
  ): NewOutboxEvent {
    const action = eventType === "CONTENT_PUBLISHED" ? "publish" : "withdraw";
    const suffix = `${record.contentId.replace("content_synthetic_", "")}_v${record.version}`;
    const payload =
      eventType === "CONTENT_PUBLISHED"
        ? {
            contentId: record.contentId,
            contentVersion: record.version,
            status: "published",
            approvalCount: new Set(record.approvals).size,
            occurredAt,
          }
        : {
            contentId: record.contentId,
            contentVersion: record.version,
            status: "withdrawn",
            occurredAt,
          };
    return {
      id: `event_synthetic_content_${action}_${suffix}`,
      eventType,
      aggregateId: record.contentId,
      eventVersion: record.version,
      idempotencyKey: `event_synthetic_content_${action}_${suffix}`,
      targetConsumer: "consumer_synthetic_notification",
      payload,
    };
  }
}

function contentStub(input: {
  contentId: string;
  version: number;
  authorAccountId: string;
  contentRef: string;
}): ContentRecord {
  return {
    ...input,
    approvals: [],
    status: "draft",
    marker: "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE",
  };
}

function snapshotAudit(
  snapshotId: string,
  principal: AuthenticatedPrincipal,
  decision: "ALLOW" | "DENY",
  reason: AuditReason,
  occurredAt: string,
): MinimalAuditEvent {
  return {
    eventType: "SNAPSHOT_CREATE_DECISION",
    actorAccountId: principal.accountId,
    action: "snapshot",
    assurance: principal.assurance,
    decision,
    reason,
    occurredAt,
    traceId: principal.traceId,
    resourceType: "SNAPSHOT",
    resourceId: snapshotId,
  };
}

function snapshotReadAudit(
  snapshotId: string,
  principal: AuthenticatedPrincipal,
  decision: "ALLOW" | "DENY",
  reason: AuditReason,
  occurredAt: string,
): MinimalAuditEvent {
  return {
    eventType: "SNAPSHOT_READ_DECISION",
    actorAccountId: principal.accountId,
    action: "read",
    assurance: principal.assurance,
    decision,
    reason,
    occurredAt,
    traceId: principal.traceId,
    resourceType: "SNAPSHOT",
    resourceId: snapshotId,
  };
}

function snapshotView(snapshot: TaskSnapshot, source: ContentRecord | undefined): TaskSnapshotView {
  const invalidated = source?.status === "withdrawn";
  return {
    snapshot,
    lifecycleStatus: invalidated ? "INVALIDATED" : "ACTIVE",
    lifecycleReason: invalidated ? "CONTENT_WITHDRAWN" : "CONTENT_ACTIVE",
  };
}

function unwrap<T>(outcome: CommandOutcome<T>): T {
  if (!outcome.allowed) throw new ContentCommandDeniedError(outcome.reason);
  return outcome.value;
}

function assertContentIdentity(contentId: string, authorAccountId: string, version: number): void {
  if (
    !isControlledSyntheticId(contentId) ||
    !isControlledSyntheticId(authorAccountId) ||
    !Number.isSafeInteger(version) ||
    version < 1
  ) {
    throw new Error("INVALID_SYNTHETIC_CONTENT_IDENTITY");
  }
}

function sameSnapshot(left: TaskSnapshot, right: TaskSnapshot): boolean {
  return (
    left.snapshotId === right.snapshotId &&
    left.contentId === right.contentId &&
    left.contentVersion === right.contentVersion &&
    left.contentRef === right.contentRef &&
    left.marker === right.marker
  );
}

function failAt(configured: ContentFailurePoint | undefined, current: ContentFailurePoint): void {
  if (configured === current) {
    throw new Error(`INJECTED_FAILURE_${current.toUpperCase()}`);
  }
}
