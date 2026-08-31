import {
  AuthorizationDeniedError,
  ConsentRevocationService,
  InMemoryConsentRepositoryAdapter,
  PolicyDecisionPoint,
  PolicyEnforcementPoint,
  TransactionalAuditAdapter,
  type ConsentRepository,
  type RevocationFailurePoint,
} from "@yangwa/authz";
import type { AuthorizationContext, ConsentGrant } from "@yangwa/contracts";
import { InMemoryTransactionalStateAdapter, OutboxWorker } from "@yangwa/outbox-poc";
import {
  FixedClock,
  SYNTHETIC_IDS,
  syntheticAuthorizationContext,
  syntheticConsent,
  syntheticPrincipal,
} from "@yangwa/test-fixtures";
import { describe, expect, it } from "vitest";

function authorizationHarness(clock = new FixedClock()) {
  const state = new InMemoryTransactionalStateAdapter();
  const repository = new InMemoryConsentRepositoryAdapter(state);
  const decisionPoint = new PolicyDecisionPoint(repository, 1, clock);
  const enforcementPoint = new PolicyEnforcementPoint(
    decisionPoint,
    new TransactionalAuditAdapter(state),
    clock,
  );
  return { state, repository, decisionPoint, enforcementPoint, clock };
}

describe("deny-by-default authorization and controlled validity", () => {
  it("allows within the interval but denies at the expiry boundary and afterward", () => {
    const harness = authorizationHarness();
    harness.repository.save(syntheticConsent());
    expect(harness.decisionPoint.evaluate(syntheticAuthorizationContext()).allowed).toBe(true);

    harness.clock.set("2030-02-01T00:00:00.000Z");
    expect(harness.decisionPoint.evaluate(syntheticAuthorizationContext())).toMatchObject({
      allowed: false,
      reason: "GRANT_EXPIRED",
    });
    harness.clock.set("2030-02-01T00:00:00.001Z");
    expect(harness.decisionPoint.evaluate(syntheticAuthorizationContext()).reason).toBe(
      "GRANT_EXPIRED",
    );
  });

  it("denies before validFrom and rejects missing or malformed validity", () => {
    const early = authorizationHarness(new FixedClock("2029-12-31T23:59:59.999Z"));
    early.repository.save(syntheticConsent());
    expect(early.decisionPoint.evaluate(syntheticAuthorizationContext()).reason).toBe(
      "GRANT_NOT_YET_VALID",
    );

    expect(() =>
      early.repository.save(
        syntheticConsent({ expiresAt: undefined } as unknown as Partial<ConsentGrant>),
      ),
    ).toThrow("INVALID_CONSENT_GRANT");
    expect(() => early.repository.save(syntheticConsent({ validFrom: "not-an-instant" }))).toThrow(
      "INVALID_CONSENT_GRANT",
    );
  });

  it("finds a later valid grant instead of trusting the first actor/subject match", () => {
    const harness = authorizationHarness();
    harness.repository.save(
      syntheticConsent({
        grantId: "grant_synthetic_00",
        expiresAt: "2030-01-10T00:00:00.000Z",
      }),
    );
    harness.repository.save(syntheticConsent({ grantId: "grant_synthetic_01" }));
    expect(harness.decisionPoint.evaluate(syntheticAuthorizationContext())).toMatchObject({
      allowed: true,
      reason: "EXPLICIT_GRANT",
    });
  });

  it("fails closed on an invalid runtime context and emits only controlled audit values", () => {
    const harness = authorizationHarness();
    harness.repository.save(syntheticConsent());
    const invalid = {
      ...syntheticAuthorizationContext(),
      purpose: "free form purpose",
      traceId: "raw trace",
    } as unknown as AuthorizationContext;
    expect(() => harness.enforcementPoint.enforce(invalid)).toThrow(AuthorizationDeniedError);
    expect(harness.state.allAudits()[0]).toMatchObject({
      reason: "INVALID_CONTEXT",
      purpose: "SYNTHETIC_COLLABORATION",
      traceId: "trace_synthetic_invalid",
    });
  });
});

describe("atomic consent revocation", () => {
  const failurePoints: readonly RevocationFailurePoint[] = [
    "after_state",
    "after_audit",
    "after_outbox",
  ];

  it.each(failurePoints)("rolls back state, audit and outbox on %s", (failurePoint) => {
    const { state, repository, clock } = authorizationHarness();
    repository.save(syntheticConsent());
    const service = new ConsentRevocationService(state, repository, clock);

    expect(() =>
      service.revoke({
        grantId: SYNTHETIC_IDS.grantId,
        principal: syntheticPrincipal(SYNTHETIC_IDS.ownerPrincipalRef),
        failurePoint,
      }),
    ).toThrow(`INJECTED_FAILURE_${failurePoint.toUpperCase()}`);

    expect(repository.listFor(syntheticAuthorizationContext())[0]).toMatchObject({
      active: true,
      consentVersion: 1,
    });
    expect(state.allAudits()).toHaveLength(0);
    expect(state.allEvents()).toHaveLength(0);
  });

  it("commits once, denies the old version synchronously, and is idempotent", () => {
    const harness = authorizationHarness();
    harness.repository.save(syntheticConsent());
    const service = new ConsentRevocationService(harness.state, harness.repository, harness.clock);
    const command = {
      grantId: SYNTHETIC_IDS.grantId,
      principal: syntheticPrincipal(SYNTHETIC_IDS.ownerPrincipalRef),
    };
    expect(service.revoke(command)).toMatchObject({ active: false, consentVersion: 2 });
    expect(() => harness.enforcementPoint.enforce(syntheticAuthorizationContext())).toThrow(
      AuthorizationDeniedError,
    );

    const counts = {
      events: harness.state.allEvents().length,
      revokeAudits: harness.state
        .allAudits()
        .filter((event) => event.eventType === "CONSENT_REVOKE_DECISION").length,
    };
    expect(service.revoke(command)).toMatchObject({ active: false, consentVersion: 2 });
    expect(harness.state.allEvents()).toHaveLength(counts.events);
    expect(
      harness.state.allAudits().filter((event) => event.eventType === "CONSENT_REVOKE_DECISION"),
    ).toHaveLength(counts.revokeAudits);
  });

  it("keeps authorization revoked when propagation exhausts retries", async () => {
    const harness = authorizationHarness();
    harness.repository.save(syntheticConsent());
    new ConsentRevocationService(harness.state, harness.repository, harness.clock).revoke({
      grantId: SYNTHETIC_IDS.grantId,
      principal: syntheticPrincipal(SYNTHETIC_IDS.ownerPrincipalRef),
    });
    const worker = new OutboxWorker(harness.state, "consumer_synthetic_notification");
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await worker.pollOnce(async () => {
        throw new Error("SYNTHETIC_PROPAGATION_FAILURE");
      });
    }
    expect(harness.state.allEvents()[0]?.status).toBe("dead_letter");
    expect(harness.repository.listFor(syntheticAuthorizationContext())[0]?.active).toBe(false);
  });
});

describe("authorization application ports", () => {
  it("allows a PDP to use a repository port without an in-memory concrete type", () => {
    const grant = syntheticConsent();
    const repository: ConsentRepository = {
      save: () => undefined,
      listFor: () => [grant],
      findByIdInTransaction: () => grant,
      saveInTransaction: () => undefined,
    };
    const decision = new PolicyDecisionPoint(repository, 1, new FixedClock()).evaluate(
      syntheticAuthorizationContext(),
    );
    expect(decision.allowed).toBe(true);
  });

  it("rejects free-form grant and audit fields at runtime", () => {
    const harness = authorizationHarness();
    expect(() =>
      harness.repository.save(
        syntheticConsent({
          purpose: "free form" as unknown as ConsentGrant["purpose"],
        }),
      ),
    ).toThrow("INVALID_CONSENT_GRANT");
    expect(() =>
      harness.state.transaction((transaction) =>
        transaction.appendAudit({
          eventType: "AUTHZ_DECISION",
          actorAccountId: SYNTHETIC_IDS.ownerAccountId,
          action: "read",
          decision: "DENY",
          reason: "free form" as unknown as "INVALID_CONTEXT",
          occurredAt: "2030-01-15T12:00:00.000Z",
          traceId: SYNTHETIC_IDS.traceId,
          resourceType: "CONTENT",
          resourceId: SYNTHETIC_IDS.contentId,
        }),
      ),
    ).toThrow("INVALID_MINIMAL_AUDIT_EVENT");
  });
});
