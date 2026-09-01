export const AUTHORIZATION_PURPOSES = ["SYNTHETIC_COLLABORATION"] as const;
export type AuthorizationPurpose = (typeof AUTHORIZATION_PURPOSES)[number];

export const AUTHORIZATION_SCOPES = ["SYNTHETIC_PUBLISHED_CONTENT"] as const;
export type AuthorizationScope = (typeof AUTHORIZATION_SCOPES)[number];

export const AUTHORIZATION_ACTIONS = ["read"] as const;
export type AuthorizationAction = (typeof AUTHORIZATION_ACTIONS)[number];

export const ASSURANCE_LEVELS = ["SYNTHETIC_AAL2"] as const;
export type AssuranceLevel = (typeof ASSURANCE_LEVELS)[number];

export const PRINCIPAL_ROLES = ["OWNER", "ADMIN", "REVIEWER", "COLLABORATOR"] as const;
export type PrincipalRole = (typeof PRINCIPAL_ROLES)[number];

export interface AuthenticatedPrincipal {
  readonly principalReference: string;
  readonly accountId: string;
  readonly roles: readonly PrincipalRole[];
  readonly assurance: AssuranceLevel;
  readonly traceId: string;
  readonly ownedSubjectIds: readonly string[];
}

export interface PrincipalAuthorizationPort {
  resolve(principalReference: string): AuthenticatedPrincipal | undefined;
}

export interface SyntheticConsentRevocationCommand {
  readonly grantId: string;
  readonly principal: AuthenticatedPrincipal;
  readonly traceId: string;
}

export interface SyntheticConsentRevocationResult {
  readonly grantId: string;
  readonly consentVersion: number;
  readonly active: false;
  readonly idempotent: boolean;
}

export interface SyntheticAuthorizedResourceQuery {
  readonly subjectId: string;
  readonly contentId: string;
  readonly consentVersion: number;
  readonly principal: AuthenticatedPrincipal;
  readonly traceId: string;
}

export interface SyntheticAuthorizedResourceResult {
  readonly subjectId: string;
  readonly contentId: string;
  readonly consentVersion: number;
  readonly resourceCode: "SYNTHETIC_RESOURCE_AVAILABLE";
}

export interface SyntheticRelationalApplicationPort {
  revokeConsent(
    command: SyntheticConsentRevocationCommand,
  ): Promise<SyntheticConsentRevocationResult>;
  readAuthorizedResource(
    query: SyntheticAuthorizedResourceQuery,
  ): Promise<SyntheticAuthorizedResourceResult>;
}

export const AUDIT_EVENT_TYPES = [
  "AUTHZ_DECISION",
  "CONSENT_GRANT_DECISION",
  "CONSENT_REVOKE_DECISION",
  "CONTENT_DRAFT_DECISION",
  "CONTENT_APPROVAL_DECISION",
  "CONTENT_PUBLISH_DECISION",
  "CONTENT_WITHDRAW_DECISION",
  "SNAPSHOT_CREATE_DECISION",
  "SNAPSHOT_READ_DECISION",
] as const;
export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];

export const AUDIT_ACTIONS = [
  "read",
  "grant",
  "revoke",
  "create",
  "approve",
  "publish",
  "withdraw",
  "snapshot",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const RESOURCE_TYPES = ["CONSENT_GRANT", "CONTENT", "SNAPSHOT"] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export type AuthorizationReason =
  | "EXPLICIT_GRANT"
  | "NO_ACTIVE_GRANT"
  | "PURPOSE_MISMATCH"
  | "SCOPE_MISMATCH"
  | "ACTION_MISMATCH"
  | "POLICY_VERSION_MISMATCH"
  | "CONSENT_VERSION_MISMATCH"
  | "GRANT_NOT_YET_VALID"
  | "GRANT_EXPIRED"
  | "INVALID_CONTEXT";

export type AuditReason =
  | AuthorizationReason
  | "CONSENT_REVOKE_COMMITTED"
  | "AUTHOR_SELF_REVIEW_DENIED"
  | "DISTINCT_APPROVER_REQUIRED"
  | "TWO_APPROVALS_REQUIRED"
  | "CONTENT_PUBLISH_COMMITTED"
  | "CONTENT_WITHDRAW_COMMITTED"
  | "ASSURANCE_REQUIRED"
  | "ROLE_NOT_PERMITTED"
  | "RESOURCE_OWNER_REQUIRED"
  | "CONTENT_STATE_NOT_PERMITTED"
  | "CONTENT_NOT_FOUND"
  | "CONTENT_VERSION_CONFLICT"
  | "CONSENT_GRANT_COMMITTED"
  | "CONSENT_GRANT_CONFLICT"
  | "CONSENT_GRANT_NOT_FOUND"
  | "SNAPSHOT_CREATE_COMMITTED"
  | "SNAPSHOT_ID_CONFLICT"
  | "NO_PUBLISHED_CONTENT"
  | "SNAPSHOT_NOT_FOUND";

export const AUDIT_REASONS: readonly AuditReason[] = [
  "EXPLICIT_GRANT",
  "NO_ACTIVE_GRANT",
  "PURPOSE_MISMATCH",
  "SCOPE_MISMATCH",
  "ACTION_MISMATCH",
  "POLICY_VERSION_MISMATCH",
  "CONSENT_VERSION_MISMATCH",
  "GRANT_NOT_YET_VALID",
  "GRANT_EXPIRED",
  "INVALID_CONTEXT",
  "CONSENT_REVOKE_COMMITTED",
  "AUTHOR_SELF_REVIEW_DENIED",
  "DISTINCT_APPROVER_REQUIRED",
  "TWO_APPROVALS_REQUIRED",
  "CONTENT_PUBLISH_COMMITTED",
  "CONTENT_WITHDRAW_COMMITTED",
  "ASSURANCE_REQUIRED",
  "ROLE_NOT_PERMITTED",
  "RESOURCE_OWNER_REQUIRED",
  "CONTENT_STATE_NOT_PERMITTED",
  "CONTENT_NOT_FOUND",
  "CONTENT_VERSION_CONFLICT",
  "CONSENT_GRANT_COMMITTED",
  "CONSENT_GRANT_CONFLICT",
  "CONSENT_GRANT_NOT_FOUND",
  "SNAPSHOT_CREATE_COMMITTED",
  "SNAPSHOT_ID_CONFLICT",
  "NO_PUBLISHED_CONTENT",
  "SNAPSHOT_NOT_FOUND",
];

export interface Clock {
  now(): Date;
}

export interface AuthorizationContext {
  readonly actorAccountId: string;
  readonly subjectId: string;
  readonly purpose: AuthorizationPurpose;
  readonly scope: AuthorizationScope;
  readonly action: AuthorizationAction;
  readonly policyVersion: number;
  readonly consentVersion: number;
  readonly traceId: string;
  readonly resourceType: "CONTENT";
  readonly resourceId: string;
}

export interface ConsentGrant {
  readonly grantId: string;
  readonly recipientAccountId: string;
  readonly subjectId: string;
  readonly purpose: AuthorizationPurpose;
  readonly scopes: readonly AuthorizationScope[];
  readonly actions: readonly AuthorizationAction[];
  readonly policyVersion: number;
  readonly consentVersion: number;
  readonly active: boolean;
  readonly validFrom: string;
  readonly expiresAt: string;
}

export interface AuthorizationDecision {
  readonly allowed: boolean;
  readonly reason: AuthorizationReason;
  readonly policyVersion: number;
  readonly consentVersion: number;
}

export interface MinimalAuditEvent {
  readonly eventType: AuditEventType;
  readonly actorAccountId: string;
  readonly subjectId?: string;
  readonly purpose?: AuthorizationPurpose;
  readonly scope?: AuthorizationScope;
  readonly action: AuditAction;
  readonly assurance?: AssuranceLevel;
  readonly approvalCount?: number;
  readonly decision: "ALLOW" | "DENY";
  readonly reason: AuditReason;
  readonly policyVersion?: number;
  readonly consentVersion?: number;
  readonly occurredAt: string;
  readonly traceId: string;
  readonly resourceType: ResourceType;
  readonly resourceId: string;
}

export interface ActorCommandContext {
  readonly actorAccountId: string;
  readonly assurance: AssuranceLevel;
  readonly traceId: string;
}

export interface ExternalIdentityPort {
  resolveSyntheticIdentity(externalReference: string): Promise<string | null>;
}

export interface NotificationPort {
  sendSyntheticNeutralNotice(accountId: string, templateRef: string): Promise<void>;
}

export interface ResearchExportPort {
  exportSyntheticDeidentifiedResult(researchSubjectId: string, resultCode: string): Promise<void>;
}

export const SYNTHETIC_MARKERS = {
  dataClassification: "SYNTHETIC_ONLY",
  clinicalUse: "NOT_FOR_CLINICAL_USE",
} as const;

const CONTROLLED_ID =
  /^(?:acct|subject|grant|content|snapshot|trace|event|approval|research|external|template|locked|consumer|principal)_synthetic_[a-z0-9_:-]+$/;

export function isControlledSyntheticId(value: unknown): value is string {
  return typeof value === "string" && CONTROLLED_ID.test(value);
}

export function isIsoInstant(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value;
}

export function assertAuthorizationContext(value: AuthorizationContext): void {
  if (
    !isControlledSyntheticId(value.actorAccountId) ||
    !isControlledSyntheticId(value.subjectId) ||
    !isControlledSyntheticId(value.traceId) ||
    !isControlledSyntheticId(value.resourceId) ||
    value.resourceType !== "CONTENT" ||
    !AUTHORIZATION_PURPOSES.includes(value.purpose) ||
    !AUTHORIZATION_SCOPES.includes(value.scope) ||
    !AUTHORIZATION_ACTIONS.includes(value.action) ||
    !Number.isSafeInteger(value.policyVersion) ||
    value.policyVersion < 1 ||
    !Number.isSafeInteger(value.consentVersion) ||
    value.consentVersion < 1
  ) {
    throw new Error("INVALID_AUTHORIZATION_CONTEXT");
  }
}

export function assertActorCommandContext(value: ActorCommandContext): void {
  if (
    !isControlledSyntheticId(value.actorAccountId) ||
    !isControlledSyntheticId(value.traceId) ||
    !ASSURANCE_LEVELS.includes(value.assurance)
  ) {
    throw new Error("INVALID_ACTOR_COMMAND_CONTEXT");
  }
}

export function assertAuthenticatedPrincipal(value: AuthenticatedPrincipal): void {
  if (
    !isControlledSyntheticId(value.principalReference) ||
    !isControlledSyntheticId(value.accountId) ||
    !isControlledSyntheticId(value.traceId) ||
    value.roles.length === 0 ||
    value.roles.some((role) => !PRINCIPAL_ROLES.includes(role)) ||
    !ASSURANCE_LEVELS.includes(value.assurance) ||
    value.ownedSubjectIds.some((subjectId) => !isControlledSyntheticId(subjectId))
  ) {
    throw new Error("INVALID_AUTHENTICATED_PRINCIPAL");
  }
}

export function assertMinimalAuditEvent(value: MinimalAuditEvent): void {
  if (
    !AUDIT_EVENT_TYPES.includes(value.eventType) ||
    !AUDIT_ACTIONS.includes(value.action) ||
    !AUDIT_REASONS.includes(value.reason) ||
    !["ALLOW", "DENY"].includes(value.decision) ||
    !isControlledSyntheticId(value.actorAccountId) ||
    (value.subjectId !== undefined && !isControlledSyntheticId(value.subjectId)) ||
    (value.purpose !== undefined && !AUTHORIZATION_PURPOSES.includes(value.purpose)) ||
    (value.scope !== undefined && !AUTHORIZATION_SCOPES.includes(value.scope)) ||
    (value.policyVersion !== undefined &&
      (!Number.isSafeInteger(value.policyVersion) || value.policyVersion < 1)) ||
    (value.consentVersion !== undefined &&
      (!Number.isSafeInteger(value.consentVersion) || value.consentVersion < 0)) ||
    (value.assurance !== undefined && !ASSURANCE_LEVELS.includes(value.assurance)) ||
    (value.approvalCount !== undefined &&
      (!Number.isSafeInteger(value.approvalCount) ||
        value.approvalCount < 0 ||
        value.approvalCount > 2)) ||
    !isControlledSyntheticId(value.traceId) ||
    !isControlledSyntheticId(value.resourceId) ||
    !isIsoInstant(value.occurredAt) ||
    !RESOURCE_TYPES.includes(value.resourceType)
  ) {
    throw new Error("INVALID_MINIMAL_AUDIT_EVENT");
  }
}
