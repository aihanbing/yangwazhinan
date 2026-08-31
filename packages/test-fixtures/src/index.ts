import type {
  ActorCommandContext,
  AuthenticatedPrincipal,
  AuthorizationContext,
  Clock,
  ConsentGrant,
  ExternalIdentityPort,
  NotificationPort,
  ResearchExportPort,
} from "@yangwa/contracts";

export const FIXTURE_CLASSIFICATION = "SYNTHETIC_ONLY" as const;
export const FIXTURE_CLINICAL_USE = "NOT_FOR_CLINICAL_USE" as const;
export const SYNTHETIC_NOW = "2030-01-15T12:00:00.000Z";

export const SYNTHETIC_IDS = {
  ownerAccountId: "acct_synthetic_owner",
  collaboratorAccountId: "acct_synthetic_collaborator",
  approverOneAccountId: "acct_synthetic_approver_one",
  approverTwoAccountId: "acct_synthetic_approver_two",
  subjectId: "subject_synthetic_adult_01",
  grantId: "grant_synthetic_01",
  contentId: "content_synthetic_01",
  snapshotId: "snapshot_synthetic_01",
  traceId: "trace_synthetic_01",
  ownerPrincipalRef: "principal_synthetic_owner",
  adminPrincipalRef: "principal_synthetic_admin",
  reviewerOnePrincipalRef: "principal_synthetic_reviewer_one",
  reviewerTwoPrincipalRef: "principal_synthetic_reviewer_two",
  collaboratorPrincipalRef: "principal_synthetic_collaborator",
  otherOwnerPrincipalRef: "principal_synthetic_other_owner",
} as const;

export const SYNTHETIC_PRINCIPALS: readonly AuthenticatedPrincipal[] = [
  {
    principalReference: SYNTHETIC_IDS.ownerPrincipalRef,
    accountId: SYNTHETIC_IDS.ownerAccountId,
    roles: ["OWNER"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_owner",
    ownedSubjectIds: [SYNTHETIC_IDS.subjectId],
  },
  {
    principalReference: SYNTHETIC_IDS.adminPrincipalRef,
    accountId: "acct_synthetic_admin",
    roles: ["ADMIN"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_admin",
    ownedSubjectIds: [],
  },
  {
    principalReference: SYNTHETIC_IDS.reviewerOnePrincipalRef,
    accountId: SYNTHETIC_IDS.approverOneAccountId,
    roles: ["REVIEWER"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_reviewer_one",
    ownedSubjectIds: [],
  },
  {
    principalReference: SYNTHETIC_IDS.reviewerTwoPrincipalRef,
    accountId: SYNTHETIC_IDS.approverTwoAccountId,
    roles: ["REVIEWER"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_reviewer_two",
    ownedSubjectIds: [],
  },
  {
    principalReference: SYNTHETIC_IDS.collaboratorPrincipalRef,
    accountId: SYNTHETIC_IDS.collaboratorAccountId,
    roles: ["COLLABORATOR"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_collaborator",
    ownedSubjectIds: [],
  },
  {
    principalReference: SYNTHETIC_IDS.otherOwnerPrincipalRef,
    accountId: "acct_synthetic_other_owner",
    roles: ["OWNER"],
    assurance: "SYNTHETIC_AAL2",
    traceId: "trace_synthetic_other_owner",
    ownedSubjectIds: ["subject_synthetic_other"],
  },
];

export function syntheticPrincipal(principalReference: string): AuthenticatedPrincipal {
  const principal = SYNTHETIC_PRINCIPALS.find(
    (candidate) => candidate.principalReference === principalReference,
  );
  if (principal === undefined) throw new Error("UNKNOWN_SYNTHETIC_PRINCIPAL");
  return structuredClone(principal);
}

export class FixedClock implements Clock {
  public constructor(private instant = SYNTHETIC_NOW) {}

  public now(): Date {
    return new Date(this.instant);
  }

  public set(instant: string): void {
    this.instant = instant;
  }
}

export function syntheticConsent(overrides: Partial<ConsentGrant> = {}): ConsentGrant {
  return {
    grantId: SYNTHETIC_IDS.grantId,
    recipientAccountId: SYNTHETIC_IDS.collaboratorAccountId,
    subjectId: SYNTHETIC_IDS.subjectId,
    purpose: "SYNTHETIC_COLLABORATION",
    scopes: ["SYNTHETIC_PUBLISHED_CONTENT"],
    actions: ["read"],
    policyVersion: 1,
    consentVersion: 1,
    active: true,
    validFrom: "2030-01-01T00:00:00.000Z",
    expiresAt: "2030-02-01T00:00:00.000Z",
    ...overrides,
  };
}

export function syntheticAuthorizationContext(
  overrides: Partial<AuthorizationContext> = {},
): AuthorizationContext {
  return {
    actorAccountId: SYNTHETIC_IDS.collaboratorAccountId,
    subjectId: SYNTHETIC_IDS.subjectId,
    purpose: "SYNTHETIC_COLLABORATION",
    scope: "SYNTHETIC_PUBLISHED_CONTENT",
    action: "read",
    policyVersion: 1,
    consentVersion: 1,
    traceId: SYNTHETIC_IDS.traceId,
    resourceType: "CONTENT",
    resourceId: SYNTHETIC_IDS.contentId,
    ...overrides,
  };
}

export function syntheticActorCommand(
  actorAccountId: string = SYNTHETIC_IDS.ownerAccountId,
  traceId: string = SYNTHETIC_IDS.traceId,
): ActorCommandContext {
  return {
    actorAccountId,
    assurance: "SYNTHETIC_AAL2",
    traceId,
  };
}

export class MockExternalIdentityPort implements ExternalIdentityPort {
  public readonly marker = "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE";

  public async resolveSyntheticIdentity(externalReference: string): Promise<string | null> {
    return externalReference === "external_synthetic_01" ? SYNTHETIC_IDS.ownerAccountId : null;
  }
}

export class MockNotificationPort implements NotificationPort {
  public readonly marker = "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE";
  public readonly deliveries: Array<{ accountId: string; templateRef: string }> = [];

  public async sendSyntheticNeutralNotice(accountId: string, templateRef: string): Promise<void> {
    this.deliveries.push({ accountId, templateRef });
  }
}

export class MockResearchExportPort implements ResearchExportPort {
  public readonly marker = "SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE";
  public readonly exports: Array<{ researchSubjectId: string; resultCode: string }> = [];

  public async exportSyntheticDeidentifiedResult(
    researchSubjectId: string,
    resultCode: string,
  ): Promise<void> {
    this.exports.push({ researchSubjectId, resultCode });
  }
}
