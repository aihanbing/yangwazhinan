import {
  ContentCommandDeniedError,
  ContentSnapshotService,
  SnapshotConflictError,
  type ContentFailurePoint,
} from "@yangwa/content-snapshot-poc";
import { InMemoryTransactionalStateAdapter } from "@yangwa/outbox-poc";
import { FixedClock, SYNTHETIC_IDS, syntheticPrincipal } from "@yangwa/test-fixtures";
import { describe, expect, it } from "vitest";

function contentHarness() {
  const state = new InMemoryTransactionalStateAdapter();
  const service = new ContentSnapshotService(state, new FixedClock());
  return {
    state,
    service,
    owner: syntheticPrincipal(SYNTHETIC_IDS.ownerPrincipalRef),
    admin: syntheticPrincipal(SYNTHETIC_IDS.adminPrincipalRef),
    reviewerOne: syntheticPrincipal(SYNTHETIC_IDS.reviewerOnePrincipalRef),
    reviewerTwo: syntheticPrincipal(SYNTHETIC_IDS.reviewerTwoPrincipalRef),
    collaborator: syntheticPrincipal(SYNTHETIC_IDS.collaboratorPrincipalRef),
  };
}

function createDraft(harness: ReturnType<typeof contentHarness>, version = 1): void {
  harness.service.createDraft(harness.owner, {
    contentId: SYNTHETIC_IDS.contentId,
    version,
    authorAccountId: SYNTHETIC_IDS.ownerAccountId,
    contentRef: `content_ref_synthetic_v${version}`,
  });
}

function prepareApproved(version = 1) {
  const harness = contentHarness();
  createDraft(harness, version);
  harness.service.approve(SYNTHETIC_IDS.contentId, version, harness.reviewerOne);
  harness.service.approve(SYNTHETIC_IDS.contentId, version, harness.reviewerTwo);
  return harness;
}

describe("principal-based content policy", () => {
  it("keeps author self-review and collaborator rejection audits free of content refs", () => {
    const harness = contentHarness();
    createDraft(harness);
    expect(() => harness.service.approve(SYNTHETIC_IDS.contentId, 1, harness.owner)).toThrow(
      ContentCommandDeniedError,
    );
    expect(() => harness.service.approve(SYNTHETIC_IDS.contentId, 1, harness.collaborator)).toThrow(
      ContentCommandDeniedError,
    );
    const denials = harness.state.allAudits().filter((event) => event.decision === "DENY");
    expect(denials).toHaveLength(2);
    expect(denials.map((event) => event.reason)).toEqual([
      "AUTHOR_SELF_REVIEW_DENIED",
      "ROLE_NOT_PERMITTED",
    ]);
    expect(JSON.stringify(denials)).not.toContain("content_ref_synthetic_v1");
  });

  it("audits a legal state rejection once without state or outbox mutation", () => {
    const harness = contentHarness();
    createDraft(harness);
    const before = harness.state.allAudits().length;
    expect(() => harness.service.publish(SYNTHETIC_IDS.contentId, 1, harness.admin)).toThrow(
      "CONTENT_COMMAND_DENIED_TWO_APPROVALS_REQUIRED",
    );
    expect(harness.state.allAudits()).toHaveLength(before + 1);
    expect(harness.state.allEvents()).toHaveLength(0);
    expect(harness.service.getPublished(SYNTHETIC_IDS.contentId)).toBeUndefined();
  });
});

describe("atomic content publication and withdrawal", () => {
  const failurePoints: readonly ContentFailurePoint[] = [
    "after_state",
    "after_audit",
    "after_outbox",
  ];

  it.each(failurePoints)("rolls publish back on %s", (failurePoint) => {
    const harness = prepareApproved();
    const beforeAudit = harness.state.allAudits().length;
    expect(() =>
      harness.service.publish(SYNTHETIC_IDS.contentId, 1, harness.admin, failurePoint),
    ).toThrow(`INJECTED_FAILURE_${failurePoint.toUpperCase()}`);
    expect(harness.service.getPublished(SYNTHETIC_IDS.contentId)).toBeUndefined();
    expect(harness.state.allAudits()).toHaveLength(beforeAudit);
    expect(harness.state.allEvents()).toHaveLength(0);
  });

  it.each(failurePoints)("rolls withdrawal back on %s", (failurePoint) => {
    const harness = prepareApproved();
    harness.service.publish(SYNTHETIC_IDS.contentId, 1, harness.admin);
    const beforeAudit = harness.state.allAudits().length;
    const beforeEvents = harness.state.allEvents().length;
    expect(() =>
      harness.service.withdraw(SYNTHETIC_IDS.contentId, 1, harness.admin, failurePoint),
    ).toThrow(`INJECTED_FAILURE_${failurePoint.toUpperCase()}`);
    expect(harness.service.getPublished(SYNTHETIC_IDS.contentId)?.status).toBe("published");
    expect(harness.state.allAudits()).toHaveLength(beforeAudit);
    expect(harness.state.allEvents()).toHaveLength(beforeEvents);
  });
});

describe("immutable snapshot lifecycle", () => {
  it("is ACTIVE before withdrawal and INVALIDATED afterward without changing v1 data", () => {
    const harness = prepareApproved();
    harness.service.publish(SYNTHETIC_IDS.contentId, 1, harness.admin);
    const snapshot = harness.service.createTaskSnapshot(
      SYNTHETIC_IDS.snapshotId,
      SYNTHETIC_IDS.contentId,
      harness.owner,
    );
    expect(harness.service.getTaskSnapshot(SYNTHETIC_IDS.snapshotId)).toEqual({
      snapshot,
      lifecycleStatus: "ACTIVE",
      lifecycleReason: "CONTENT_ACTIVE",
    });
    harness.service.withdraw(SYNTHETIC_IDS.contentId, 1, harness.admin);
    const after = harness.service.getTaskSnapshot(SYNTHETIC_IDS.snapshotId);
    expect(after).toEqual({
      snapshot,
      lifecycleStatus: "INVALIDATED",
      lifecycleReason: "CONTENT_WITHDRAWN",
    });
    expect(after?.snapshot).toEqual(snapshot);
    expect(after?.snapshot.contentVersion).toBe(1);
  });

  it("idempotently returns identical data but audits and rejects a conflicting v2 reuse", () => {
    const harness = prepareApproved();
    harness.service.publish(SYNTHETIC_IDS.contentId, 1, harness.admin);
    const first = harness.service.createTaskSnapshot(
      SYNTHETIC_IDS.snapshotId,
      SYNTHETIC_IDS.contentId,
      harness.owner,
    );
    expect(
      harness.service.createTaskSnapshot(
        SYNTHETIC_IDS.snapshotId,
        SYNTHETIC_IDS.contentId,
        harness.owner,
      ),
    ).toEqual(first);

    createDraft(harness, 2);
    harness.service.approve(SYNTHETIC_IDS.contentId, 2, harness.reviewerOne);
    harness.service.approve(SYNTHETIC_IDS.contentId, 2, harness.reviewerTwo);
    harness.service.publish(SYNTHETIC_IDS.contentId, 2, harness.admin);
    const before = harness.state.allAudits().length;
    expect(() =>
      harness.service.createTaskSnapshot(
        SYNTHETIC_IDS.snapshotId,
        SYNTHETIC_IDS.contentId,
        harness.owner,
      ),
    ).toThrow(SnapshotConflictError);
    expect(harness.state.allAudits()).toHaveLength(before + 1);
    expect(harness.service.getTaskSnapshot(SYNTHETIC_IDS.snapshotId)?.snapshot).toEqual(first);
  });

  it("rejects transaction reentry in the single-adapter uniqueness model", () => {
    const state = new InMemoryTransactionalStateAdapter();
    expect(() => state.transaction(() => state.transaction(() => undefined))).toThrow(
      "IN_MEMORY_TRANSACTION_REENTRY_REJECTED",
    );
  });
});
