import {
  assertAuthenticatedPrincipal,
  isControlledSyntheticId,
  type Clock,
  type SyntheticAuthorizedResourceQuery,
  type SyntheticAuthorizedResourceResult,
  type SyntheticConsentRevocationCommand,
  type SyntheticConsentRevocationResult,
  type SyntheticRelationalApplicationPort,
} from "@yangwa/contracts";
import {
  AuthorizationDeniedError,
  PolicyDecisionPoint,
  PolicyEnforcementPoint,
  type AuditPort,
  type ConsentReadRepository,
} from "@yangwa/authz";
import { SqliteSyntheticRelationalAdapter } from "./adapter.js";
import { RelationalSpikeError } from "./types.js";

class SystemClock implements Clock {
  public now(): Date {
    return new Date();
  }
}

export class SyntheticRelationalApplicationService implements SyntheticRelationalApplicationPort {
  readonly #enforcementPoint: PolicyEnforcementPoint;

  public constructor(
    private readonly revocationPort: Pick<SqliteSyntheticRelationalAdapter, "revokeConsent">,
    authorizationPorts: ConsentReadRepository & AuditPort,
    clock: Clock = new SystemClock(),
    private readonly policyVersion = 1,
  ) {
    this.#enforcementPoint = new PolicyEnforcementPoint(
      new PolicyDecisionPoint(authorizationPorts, policyVersion, clock),
      authorizationPorts,
      clock,
    );
  }

  public revokeConsent(
    command: SyntheticConsentRevocationCommand,
  ): Promise<SyntheticConsentRevocationResult> {
    return this.revocationPort.revokeConsent(command);
  }

  public async readAuthorizedResource(
    query: SyntheticAuthorizedResourceQuery,
  ): Promise<SyntheticAuthorizedResourceResult> {
    assertQuery(query);
    try {
      const decision = this.#enforcementPoint.enforce({
        actorAccountId: query.principal.accountId,
        subjectId: query.subjectId,
        purpose: "SYNTHETIC_COLLABORATION",
        scope: "SYNTHETIC_PUBLISHED_CONTENT",
        action: "read",
        policyVersion: this.policyVersion,
        consentVersion: query.consentVersion,
        traceId: query.traceId,
        resourceType: "CONTENT",
        resourceId: query.contentId,
      });
      return {
        subjectId: query.subjectId,
        contentId: query.contentId,
        consentVersion: decision.consentVersion,
        resourceCode: "SYNTHETIC_RESOURCE_AVAILABLE",
      };
    } catch (error: unknown) {
      if (error instanceof AuthorizationDeniedError) {
        throw new RelationalSpikeError("SYNTHETIC_AUTHORIZATION_DENIED");
      }
      throw error;
    }
  }
}

export function createSyntheticRelationalApplication(
  adapter: SqliteSyntheticRelationalAdapter,
  clock?: Clock,
): SyntheticRelationalApplicationPort {
  return new SyntheticRelationalApplicationService(adapter, adapter, clock);
}

function assertQuery(query: SyntheticAuthorizedResourceQuery): void {
  assertAuthenticatedPrincipal(query.principal);
  if (
    !isControlledSyntheticId(query.subjectId) ||
    !isControlledSyntheticId(query.contentId) ||
    !isControlledSyntheticId(query.traceId) ||
    !Number.isSafeInteger(query.consentVersion) ||
    query.consentVersion < 1
  ) {
    throw new RelationalSpikeError("SYNTHETIC_INPUT_INVALID");
  }
}
