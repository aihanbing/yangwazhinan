import { ManagementCommandDeniedError } from "@yangwa/authz";
import {
  GateASpikeCompositionRoot,
  type GateAApplicationFacade,
  type GateATestDriver,
} from "@yangwa/api-composition-root";
import { ContentCommandDeniedError } from "@yangwa/content-snapshot-poc";
import { FixedClock, SYNTHETIC_IDS, syntheticConsent } from "@yangwa/test-fixtures";
import { describe, expect, it, vi } from "vitest";

const draftInput = {
  contentId: SYNTHETIC_IDS.contentId,
  version: 1,
  authorAccountId: SYNTHETIC_IDS.ownerAccountId,
  contentRef: "content_ref_synthetic_v1",
} as const;

function harness() {
  const root = new GateASpikeCompositionRoot(new FixedClock());
  return {
    root,
    app: root.applicationFacade(),
    driver: root.testDriver(),
  };
}

function expectOneDenial(driver: GateATestDriver, command: () => unknown): void {
  const before = driver.inspectSyntheticDiagnostics();
  expect(command).toThrow();
  const after = driver.inspectSyntheticDiagnostics();
  expect(after.audits).toHaveLength(before.audits.length + 1);
  expect(after.audits.at(-1)?.decision).toBe("DENY");
  expect(after.outbox).toHaveLength(before.outbox.length);
}

function prepareApproved(app: GateAApplicationFacade): void {
  app.createSyntheticDraft(SYNTHETIC_IDS.ownerPrincipalRef, draftInput);
  app.approveSyntheticContent(SYNTHETIC_IDS.reviewerOnePrincipalRef, SYNTHETIC_IDS.contentId, 1);
  app.approveSyntheticContent(SYNTHETIC_IDS.reviewerTwoPrincipalRef, SYNTHETIC_IDS.contentId, 1);
}

describe("trusted principal application facade", () => {
  it("exposes only command closures and leaks no internal implementation object", () => {
    const { root, app } = harness();
    const expected = [
      "approveSyntheticContent",
      "createSyntheticDraft",
      "createSyntheticTaskSnapshot",
      "grantSyntheticConsent",
      "publishSyntheticContent",
      "readPublishedForCollaborator",
      "readSyntheticSnapshot",
      "revokeSyntheticConsent",
      "routeSyntheticSafetySignal",
      "withdrawSyntheticContent",
    ];
    expect(Object.keys(app).sort()).toEqual(expected);
    expect(Reflect.ownKeys(app).map(String).sort()).toEqual(expected);
    for (const key of ["state", "store", "worker", "router", "service", "contentService"]) {
      expect((app as unknown as Record<string, unknown>)[key]).toBeUndefined();
      expect(
        (root.workerCompositionRoot() as unknown as Record<string, unknown>)[key],
      ).toBeUndefined();
    }
    const workerFacade = root.workerCompositionRoot();
    expect(Object.keys(workerFacade)).toEqual(["drainSyntheticNotifications"]);
    expect(Reflect.ownKeys(workerFacade).map(String)).toEqual(["drainSyntheticNotifications"]);
    expect(workerFacade.drainSyntheticNotifications.length).toBe(1);
  });

  it("ignores a JavaScript-forced second Worker facade argument", async () => {
    const { root, app } = harness();
    prepareApproved(app);
    app.publishSyntheticContent(SYNTHETIC_IDS.adminPrincipalRef, SYNTHETIC_IDS.contentId, 1);
    const handler = vi.fn(async () => undefined);
    const forbiddenHook = vi.fn(() => {
      throw new Error("PUBLIC_WORKER_HOOK_MUST_NOT_RUN");
    });
    const forcedCall = root.workerCompositionRoot().drainSyntheticNotifications as unknown as (
      valueHandler: (event: unknown) => Promise<void>,
      forbiddenSecondArgument: () => void,
    ) => Promise<void>;
    await forcedCall(handler, forbiddenHook);
    expect(handler).toHaveBeenCalled();
    expect(forbiddenHook).not.toHaveBeenCalled();
  });

  it("does not audit malformed or unauthenticated principal references", () => {
    const { app, driver } = harness();
    expect(() =>
      app.grantSyntheticConsent("principal_synthetic_unknown", syntheticConsent()),
    ).toThrow("UNAUTHENTICATED_PRINCIPAL");
    expect(() => app.createSyntheticDraft("raw principal", draftInput)).toThrow(
      "UNAUTHENTICATED_PRINCIPAL",
    );
    expect(driver.inspectSyntheticDiagnostics()).toEqual({
      audits: [],
      outbox: [],
    });
  });

  it("enforces owner/admin grant and revoke policies without denied side effects", () => {
    const { app, driver } = harness();
    expectOneDenial(driver, () =>
      app.grantSyntheticConsent(SYNTHETIC_IDS.collaboratorPrincipalRef, syntheticConsent()),
    );
    expectOneDenial(driver, () =>
      app.grantSyntheticConsent(SYNTHETIC_IDS.otherOwnerPrincipalRef, syntheticConsent()),
    );
    app.grantSyntheticConsent(SYNTHETIC_IDS.ownerPrincipalRef, syntheticConsent());
    expectOneDenial(driver, () =>
      app.revokeSyntheticConsent(SYNTHETIC_IDS.reviewerOnePrincipalRef, SYNTHETIC_IDS.grantId),
    );
    expectOneDenial(driver, () =>
      app.revokeSyntheticConsent(SYNTHETIC_IDS.otherOwnerPrincipalRef, SYNTHETIC_IDS.grantId),
    );
    expect(
      app.revokeSyntheticConsent(SYNTHETIC_IDS.adminPrincipalRef, SYNTHETIC_IDS.grantId),
    ).toMatchObject({ active: false, consentVersion: 2 });
  });

  it("enforces owner/admin draft, reviewer-only approval, and admin-only publication", () => {
    const { app, driver } = harness();
    expectOneDenial(driver, () =>
      app.createSyntheticDraft(SYNTHETIC_IDS.collaboratorPrincipalRef, draftInput),
    );
    app.createSyntheticDraft(SYNTHETIC_IDS.ownerPrincipalRef, draftInput);
    expectOneDenial(driver, () =>
      app.approveSyntheticContent(SYNTHETIC_IDS.ownerPrincipalRef, SYNTHETIC_IDS.contentId, 1),
    );
    expect(driver.inspectSyntheticDiagnostics().audits.at(-1)?.reason).toBe(
      "AUTHOR_SELF_REVIEW_DENIED",
    );
    expectOneDenial(driver, () =>
      app.approveSyntheticContent(
        SYNTHETIC_IDS.collaboratorPrincipalRef,
        SYNTHETIC_IDS.contentId,
        1,
      ),
    );
    app.approveSyntheticContent(SYNTHETIC_IDS.reviewerOnePrincipalRef, SYNTHETIC_IDS.contentId, 1);
    app.approveSyntheticContent(SYNTHETIC_IDS.reviewerTwoPrincipalRef, SYNTHETIC_IDS.contentId, 1);
    expectOneDenial(driver, () =>
      app.publishSyntheticContent(SYNTHETIC_IDS.ownerPrincipalRef, SYNTHETIC_IDS.contentId, 1),
    );
    expect(
      app.publishSyntheticContent(SYNTHETIC_IDS.adminPrincipalRef, SYNTHETIC_IDS.contentId, 1)
        .status,
    ).toBe("published");
  });

  it("audits role/state denials exactly once for publish, withdraw, and snapshot", () => {
    const { app, driver } = harness();
    app.createSyntheticDraft(SYNTHETIC_IDS.ownerPrincipalRef, draftInput);
    expectOneDenial(driver, () =>
      app.publishSyntheticContent(SYNTHETIC_IDS.adminPrincipalRef, SYNTHETIC_IDS.contentId, 1),
    );
    expect(driver.inspectSyntheticDiagnostics().audits.at(-1)?.reason).toBe(
      "TWO_APPROVALS_REQUIRED",
    );
    expectOneDenial(driver, () =>
      app.withdrawSyntheticContent(SYNTHETIC_IDS.adminPrincipalRef, SYNTHETIC_IDS.contentId, 1),
    );
    expectOneDenial(driver, () =>
      app.createSyntheticTaskSnapshot(
        SYNTHETIC_IDS.collaboratorPrincipalRef,
        SYNTHETIC_IDS.snapshotId,
        SYNTHETIC_IDS.contentId,
      ),
    );
  });

  it("keeps failure injection off the facade and only on the test driver", () => {
    const { app, driver } = harness();
    expect(app.publishSyntheticContent.length).toBe(3);
    expect(app.withdrawSyntheticContent.length).toBe(3);
    expect(app.revokeSyntheticConsent.length).toBe(2);
    expect(Object.keys(driver).sort()).toEqual([
      "inspectSyntheticDiagnostics",
      "publishWithFailure",
      "revokeWithFailure",
      "withdrawWithFailure",
    ]);
  });

  it("runs the collaborator slice through server-resolved identity and worker facade", async () => {
    const { root, app } = harness();
    app.grantSyntheticConsent(SYNTHETIC_IDS.ownerPrincipalRef, syntheticConsent());
    prepareApproved(app);
    app.publishSyntheticContent(SYNTHETIC_IDS.adminPrincipalRef, SYNTHETIC_IDS.contentId, 1);
    expect(
      app.readPublishedForCollaborator(
        SYNTHETIC_IDS.collaboratorPrincipalRef,
        SYNTHETIC_IDS.subjectId,
        1,
        SYNTHETIC_IDS.contentId,
      )?.status,
    ).toBe("published");
    app.createSyntheticTaskSnapshot(
      SYNTHETIC_IDS.ownerPrincipalRef,
      SYNTHETIC_IDS.snapshotId,
      SYNTHETIC_IDS.contentId,
    );
    const beforeReadDenial = root.testDriver().inspectSyntheticDiagnostics();
    expect(() =>
      app.readSyntheticSnapshot(SYNTHETIC_IDS.collaboratorPrincipalRef, SYNTHETIC_IDS.snapshotId),
    ).toThrow("CONTENT_COMMAND_DENIED_ROLE_NOT_PERMITTED");
    const afterReadDenial = root.testDriver().inspectSyntheticDiagnostics();
    expect(afterReadDenial.audits).toHaveLength(beforeReadDenial.audits.length + 1);
    expect(afterReadDenial.audits.at(-1)).toMatchObject({
      eventType: "SNAPSHOT_READ_DECISION",
      decision: "DENY",
      reason: "ROLE_NOT_PERMITTED",
    });
    expect(afterReadDenial.outbox).toHaveLength(beforeReadDenial.outbox.length);
    const handler = vi.fn(async () => undefined);
    await root.workerCompositionRoot().drainSyntheticNotifications(handler);
    expect(handler).toHaveBeenCalled();
  });
});
