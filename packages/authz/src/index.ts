import {
  AUTHORIZATION_ACTIONS,
  AUTHORIZATION_PURPOSES,
  AUTHORIZATION_SCOPES,
  assertAuthenticatedPrincipal,
  assertAuthorizationContext,
  isControlledSyntheticId,
  isIsoInstant,
  type AuthorizationContext,
  type AuthorizationDecision,
  type AuthorizationReason,
  type AuthenticatedPrincipal,
  type Clock,
  type ConsentGrant,
  type MinimalAuditEvent,
  type PrincipalAuthorizationPort,
} from "@yangwa/contracts";
import type {
  NewOutboxEvent,
  TransactionContextPort,
  TransactionalStatePort,
} from "@yangwa/outbox-poc";

const CONSENT_INDEX_KEY = "consent:index";
const consentKey = (grantId: string): string => `consent:${grantId}`;

export interface ConsentReadRepository {
  listFor(context: AuthorizationContext): readonly ConsentGrant[];
}

export interface ConsentRepository extends ConsentReadRepository {
  save(grant: ConsentGrant): void;
  findByIdInTransaction(
    transaction: TransactionContextPort,
    grantId: string,
  ): ConsentGrant | undefined;
  saveInTransaction(transaction: TransactionContextPort, grant: ConsentGrant): void;
}

export interface AuditPort {
  append(event: MinimalAuditEvent): void;
}

export class AuthorizationDeniedError extends Error {
  public constructor(public readonly decision: AuthorizationDecision) {
    super(`Authorization denied: ${decision.reason}`);
    this.name = "AuthorizationDeniedError";
  }
}

export class ManagementCommandDeniedError extends Error {
  public constructor(public readonly reason: MinimalAuditEvent["reason"]) {
    super(`MANAGEMENT_COMMAND_DENIED_${reason}`);
    this.name = "ManagementCommandDeniedError";
  }
}

export class InMemorySyntheticPrincipalAuthorizationAdapter implements PrincipalAuthorizationPort {
  readonly #principals: ReadonlyMap<string, AuthenticatedPrincipal>;

  public constructor(principals: readonly AuthenticatedPrincipal[]) {
    this.#principals = new Map(
      principals.map((principal) => {
        assertAuthenticatedPrincipal(principal);
        return [principal.principalReference, structuredClone(principal)];
      }),
    );
  }

  public resolve(principalReference: string): AuthenticatedPrincipal | undefined {
    if (!isControlledSyntheticId(principalReference)) return undefined;
    const principal = this.#principals.get(principalReference);
    return principal === undefined ? undefined : structuredClone(principal);
  }
}

export class InMemoryConsentRepositoryAdapter implements ConsentRepository {
  public constructor(private readonly state: TransactionalStatePort) {}

  public save(grant: ConsentGrant): void {
    assertGrantShape(grant);
    this.state.transaction((transaction) => {
      const index = transaction.get<string[]>(CONSENT_INDEX_KEY) ?? [];
      if (!index.includes(grant.grantId))
        transaction.set(CONSENT_INDEX_KEY, [...index, grant.grantId]);
      transaction.set(consentKey(grant.grantId), grant);
    });
  }

  public listFor(context: AuthorizationContext): readonly ConsentGrant[] {
    const ids = this.state.readState<string[]>(CONSENT_INDEX_KEY) ?? [];
    return ids
      .map((id) => this.state.readState<ConsentGrant>(consentKey(id)))
      .filter((grant): grant is ConsentGrant => grant !== undefined)
      .filter(
        (grant) =>
          grant.recipientAccountId === context.actorAccountId &&
          grant.subjectId === context.subjectId,
      )
      .sort((left, right) => left.grantId.localeCompare(right.grantId));
  }

  public findByIdInTransaction(
    transaction: TransactionContextPort,
    grantId: string,
  ): ConsentGrant | undefined {
    return transaction.get<ConsentGrant>(consentKey(grantId));
  }

  public saveInTransaction(transaction: TransactionContextPort, grant: ConsentGrant): void {
    assertGrantShape(grant);
    const index = transaction.get<string[]>(CONSENT_INDEX_KEY) ?? [];
    if (!index.includes(grant.grantId)) {
      transaction.set(CONSENT_INDEX_KEY, [...index, grant.grantId]);
    }
    transaction.set(consentKey(grant.grantId), grant);
  }
}

export class TransactionalAuditAdapter implements AuditPort {
  public constructor(private readonly state: TransactionalStatePort) {}

  public append(event: MinimalAuditEvent): void {
    this.state.transaction((transaction) => transaction.appendAudit(event));
  }
}

export class PolicyDecisionPoint {
  public constructor(
    private readonly consentRepository: ConsentReadRepository,
    private readonly policyVersion: number,
    private readonly clock: Clock,
  ) {}

  public evaluate(context: AuthorizationContext): AuthorizationDecision {
    try {
      assertAuthorizationContext(context);
    } catch {
      return {
        allowed: false,
        reason: "INVALID_CONTEXT",
        policyVersion: this.policyVersion,
        consentVersion: 0,
      };
    }

    const grants = this.consentRepository.listFor(context);
    for (const grant of grants) {
      const reason = this.reasonFor(context, grant);
      if (reason === "EXPLICIT_GRANT") {
        return {
          allowed: true,
          reason,
          policyVersion: this.policyVersion,
          consentVersion: grant.consentVersion,
        };
      }
    }

    const reason = grants[0] === undefined ? "NO_ACTIVE_GRANT" : this.reasonFor(context, grants[0]);
    return {
      allowed: false,
      reason,
      policyVersion: this.policyVersion,
      consentVersion: grants[0]?.consentVersion ?? 0,
    };
  }

  private reasonFor(context: AuthorizationContext, grant: ConsentGrant): AuthorizationReason {
    if (!grant.active) return "NO_ACTIVE_GRANT";
    if (
      context.policyVersion !== this.policyVersion ||
      grant.policyVersion !== this.policyVersion
    ) {
      return "POLICY_VERSION_MISMATCH";
    }
    if (context.consentVersion !== grant.consentVersion) return "CONSENT_VERSION_MISMATCH";
    if (context.purpose !== grant.purpose) return "PURPOSE_MISMATCH";
    if (!grant.scopes.includes(context.scope)) return "SCOPE_MISMATCH";
    if (!grant.actions.includes(context.action)) return "ACTION_MISMATCH";

    const validFrom = parseInstant(grant.validFrom);
    const expiresAt = parseInstant(grant.expiresAt);
    if (validFrom === undefined || expiresAt === undefined || validFrom >= expiresAt) {
      return "INVALID_CONTEXT";
    }
    const now = this.clock.now().getTime();
    if (!Number.isFinite(now)) return "INVALID_CONTEXT";
    if (now < validFrom) return "GRANT_NOT_YET_VALID";
    if (now >= expiresAt) return "GRANT_EXPIRED";
    return "EXPLICIT_GRANT";
  }
}

export class PolicyEnforcementPoint {
  public constructor(
    private readonly decisionPoint: PolicyDecisionPoint,
    private readonly auditPort: AuditPort,
    private readonly clock: Clock,
  ) {}

  public enforce(context: AuthorizationContext): AuthorizationDecision {
    const decision = this.decisionPoint.evaluate(context);
    const safe = safeAuditContext(context);
    this.auditPort.append({
      eventType: "AUTHZ_DECISION",
      actorAccountId: safe.actorAccountId,
      subjectId: safe.subjectId,
      purpose: safe.purpose,
      scope: safe.scope,
      action: "read",
      decision: decision.allowed ? "ALLOW" : "DENY",
      reason: decision.reason,
      policyVersion: decision.policyVersion,
      consentVersion: decision.consentVersion,
      occurredAt: this.clock.now().toISOString(),
      traceId: safe.traceId,
      resourceType: "CONTENT",
      resourceId: safe.resourceId,
    });
    if (!decision.allowed) throw new AuthorizationDeniedError(decision);
    return decision;
  }
}

export type RevocationFailurePoint = "after_state" | "after_audit" | "after_outbox";

export class ConsentGrantService {
  public constructor(
    private readonly state: TransactionalStatePort,
    private readonly consentRepository: ConsentRepository,
    private readonly clock: Clock,
  ) {}

  public grant(principal: AuthenticatedPrincipal, grant: ConsentGrant): ConsentGrant {
    assertAuthenticatedPrincipal(principal);
    assertGrantShape(grant);
    const outcome = this.state.transaction<
      | { readonly allowed: true; readonly grant: ConsentGrant }
      | { readonly allowed: false; readonly reason: MinimalAuditEvent["reason"] }
    >((transaction) => {
      const policyReason = grantMutationDenialReason(principal, grant);
      const existing = this.consentRepository.findByIdInTransaction(transaction, grant.grantId);
      const reason =
        policyReason ?? (existing === undefined ? undefined : "CONSENT_GRANT_CONFLICT");
      const occurredAt = this.clock.now().toISOString();
      if (reason !== undefined) {
        transaction.appendAudit(
          consentAudit(
            principal,
            grant,
            "CONSENT_GRANT_DECISION",
            "grant",
            "DENY",
            reason,
            occurredAt,
          ),
        );
        return { allowed: false, reason };
      }
      this.consentRepository.saveInTransaction(transaction, grant);
      transaction.appendAudit(
        consentAudit(
          principal,
          grant,
          "CONSENT_GRANT_DECISION",
          "grant",
          "ALLOW",
          "CONSENT_GRANT_COMMITTED",
          occurredAt,
        ),
      );
      return { allowed: true, grant };
    });
    if (!outcome.allowed) throw new ManagementCommandDeniedError(outcome.reason);
    return outcome.grant;
  }
}

export class ConsentRevocationService {
  public constructor(
    private readonly state: TransactionalStatePort,
    private readonly consentRepository: ConsentRepository,
    private readonly clock: Clock,
  ) {}

  public revoke(input: {
    principal: AuthenticatedPrincipal;
    grantId: string;
    failurePoint?: RevocationFailurePoint;
  }): ConsentGrant {
    if (!isControlledSyntheticId(input.grantId)) {
      throw new Error("INVALID_REVOCATION_COMMAND");
    }
    assertAuthenticatedPrincipal(input.principal);

    const outcome = this.state.transaction<
      | { readonly allowed: true; readonly grant: ConsentGrant }
      | { readonly allowed: false; readonly reason: MinimalAuditEvent["reason"] }
    >((transaction) => {
      const current = this.consentRepository.findByIdInTransaction(transaction, input.grantId);
      const occurredAt = this.clock.now().toISOString();
      if (current === undefined) {
        const missingGrant: ConsentGrant = {
          grantId: input.grantId,
          recipientAccountId: input.principal.accountId,
          subjectId: input.principal.ownedSubjectIds[0] ?? "subject_synthetic_unknown",
          purpose: "SYNTHETIC_COLLABORATION",
          scopes: ["SYNTHETIC_PUBLISHED_CONTENT"],
          actions: ["read"],
          policyVersion: 1,
          consentVersion: 1,
          active: false,
          validFrom: occurredAt,
          expiresAt: new Date(this.clock.now().getTime() + 1).toISOString(),
        };
        transaction.appendAudit(
          consentAudit(
            input.principal,
            missingGrant,
            "CONSENT_REVOKE_DECISION",
            "revoke",
            "DENY",
            "CONSENT_GRANT_NOT_FOUND",
            occurredAt,
          ),
        );
        return { allowed: false, reason: "CONSENT_GRANT_NOT_FOUND" };
      }
      const policyReason = grantMutationDenialReason(input.principal, current);
      if (policyReason !== undefined) {
        transaction.appendAudit(
          consentAudit(
            input.principal,
            current,
            "CONSENT_REVOKE_DECISION",
            "revoke",
            "DENY",
            policyReason,
            occurredAt,
          ),
        );
        return { allowed: false, reason: policyReason };
      }
      if (!current.active) return { allowed: true, grant: current };

      const revoked: ConsentGrant = {
        ...current,
        active: false,
        consentVersion: current.consentVersion + 1,
      };
      this.consentRepository.saveInTransaction(transaction, revoked);
      failAt(input.failurePoint, "after_state");

      transaction.appendAudit({
        eventType: "CONSENT_REVOKE_DECISION",
        actorAccountId: input.principal.accountId,
        assurance: input.principal.assurance,
        subjectId: current.subjectId,
        action: "revoke",
        decision: "ALLOW",
        reason: "CONSENT_REVOKE_COMMITTED",
        policyVersion: current.policyVersion,
        consentVersion: revoked.consentVersion,
        occurredAt,
        traceId: input.principal.traceId,
        resourceType: "CONSENT_GRANT",
        resourceId: current.grantId,
      });
      failAt(input.failurePoint, "after_audit");

      transaction.emit(revocationEvent(revoked, occurredAt));
      failAt(input.failurePoint, "after_outbox");
      return { allowed: true, grant: revoked };
    });
    if (!outcome.allowed) throw new ManagementCommandDeniedError(outcome.reason);
    return outcome.grant;
  }
}

function grantMutationDenialReason(
  principal: AuthenticatedPrincipal,
  grant: ConsentGrant,
): "ROLE_NOT_PERMITTED" | "RESOURCE_OWNER_REQUIRED" | undefined {
  if (principal.roles.includes("ADMIN")) return undefined;
  if (!principal.roles.includes("OWNER")) return "ROLE_NOT_PERMITTED";
  if (!principal.ownedSubjectIds.includes(grant.subjectId)) {
    return "RESOURCE_OWNER_REQUIRED";
  }
  return undefined;
}

function consentAudit(
  principal: AuthenticatedPrincipal,
  grant: ConsentGrant,
  eventType: "CONSENT_GRANT_DECISION" | "CONSENT_REVOKE_DECISION",
  action: "grant" | "revoke",
  decision: "ALLOW" | "DENY",
  reason: MinimalAuditEvent["reason"],
  occurredAt: string,
): MinimalAuditEvent {
  return {
    eventType,
    actorAccountId: principal.accountId,
    assurance: principal.assurance,
    subjectId: grant.subjectId,
    action,
    decision,
    reason,
    policyVersion: grant.policyVersion,
    consentVersion: grant.consentVersion,
    occurredAt,
    traceId: principal.traceId,
    resourceType: "CONSENT_GRANT",
    resourceId: grant.grantId,
  };
}

function revocationEvent(grant: ConsentGrant, occurredAt: string): NewOutboxEvent {
  const suffix = `${grant.grantId.replace("grant_synthetic_", "")}_v${grant.consentVersion}`;
  return {
    id: `event_synthetic_consent_revoke_${suffix}`,
    eventType: "CONSENT_REVOKED",
    aggregateId: grant.grantId,
    eventVersion: grant.consentVersion,
    idempotencyKey: `event_synthetic_consent_revoke_${suffix}`,
    targetConsumer: "consumer_synthetic_notification",
    payload: {
      grantId: grant.grantId,
      consentVersion: grant.consentVersion,
      active: false,
      occurredAt,
    },
  };
}

function assertGrantShape(grant: ConsentGrant): void {
  if (
    !isControlledSyntheticId(grant.grantId) ||
    !isControlledSyntheticId(grant.recipientAccountId) ||
    !isControlledSyntheticId(grant.subjectId) ||
    !AUTHORIZATION_PURPOSES.includes(grant.purpose) ||
    grant.scopes.length === 0 ||
    grant.scopes.some((scope) => !AUTHORIZATION_SCOPES.includes(scope)) ||
    grant.actions.length === 0 ||
    grant.actions.some((action) => !AUTHORIZATION_ACTIONS.includes(action)) ||
    !isIsoInstant(grant.validFrom) ||
    !isIsoInstant(grant.expiresAt) ||
    !Number.isSafeInteger(grant.policyVersion) ||
    grant.policyVersion < 1 ||
    !Number.isSafeInteger(grant.consentVersion) ||
    grant.consentVersion < 1 ||
    Date.parse(grant.validFrom) >= Date.parse(grant.expiresAt)
  ) {
    throw new Error("INVALID_CONSENT_GRANT");
  }
}

function parseInstant(value: unknown): number | undefined {
  return isIsoInstant(value) ? Date.parse(value) : undefined;
}

function safeAuditContext(context: AuthorizationContext): AuthorizationContext {
  try {
    assertAuthorizationContext(context);
    return context;
  } catch {
    return {
      actorAccountId: "acct_synthetic_invalid",
      subjectId: "subject_synthetic_invalid",
      purpose: "SYNTHETIC_COLLABORATION",
      scope: "SYNTHETIC_PUBLISHED_CONTENT",
      action: "read",
      policyVersion: 1,
      consentVersion: 1,
      traceId: "trace_synthetic_invalid",
      resourceType: "CONTENT",
      resourceId: "content_synthetic_invalid",
    };
  }
}

function failAt(
  configured: RevocationFailurePoint | undefined,
  current: RevocationFailurePoint,
): void {
  if (configured === current) throw new Error(`INJECTED_FAILURE_${current.toUpperCase()}`);
}
