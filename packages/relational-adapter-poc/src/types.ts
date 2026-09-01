import type {
  SyntheticConsentRevocationCommand,
  SyntheticConsentRevocationResult,
} from "@yangwa/contracts";

export type RelationalFailurePoint =
  | "after_state"
  | "after_audit"
  | "after_outbox"
  | "before_commit";

export type RelationalErrorCode =
  | "SYNTHETIC_INPUT_INVALID"
  | "SYNTHETIC_AUTHORIZATION_DENIED"
  | "SYNTHETIC_RESOURCE_NOT_AVAILABLE"
  | "SYNTHETIC_COMMAND_CONFLICT"
  | "SYNTHETIC_SERVICE_UNAVAILABLE";

export class RelationalSpikeError extends Error {
  public constructor(public readonly code: RelationalErrorCode) {
    super(code);
    this.name = "RelationalSpikeError";
  }
}

export interface RelationalAdapterOptions {
  readonly databasePath: string;
  readonly migrationsDirectory?: string;
}

export interface SyntheticConsentSeed {
  readonly grantId: string;
  readonly subjectId: string;
  readonly recipientAccountId: string;
  readonly purpose?: "SYNTHETIC_COLLABORATION";
  readonly resourceScope?: "SYNTHETIC_PUBLISHED_CONTENT";
  readonly allowedAction?: "read";
  readonly policyVersion?: number;
  readonly active?: boolean;
  readonly consentVersion?: number;
  readonly validFrom?: string;
  readonly expiresAt?: string;
}

export interface RelationalSnapshot {
  readonly consent?: {
    readonly active: boolean;
    readonly consentVersion: number;
  };
  readonly auditCount: number;
  readonly outboxCount: number;
  readonly deliveryCount: number;
  readonly projectionCount: number;
}

export interface RelationalAdapterTestDriver {
  revokeWithFailure(
    command: SyntheticConsentRevocationCommand,
    failurePoint: RelationalFailurePoint,
  ): Promise<SyntheticConsentRevocationResult>;
  snapshot(grantId: string): RelationalSnapshot;
  seedConsent(seed: SyntheticConsentSeed): void;
  seedOutbox(input: {
    eventId: string;
    eventType: "SYNTHETIC_PROJECTION" | "SYNTHETIC_POISON";
    aggregateId: string;
    eventVersion: number;
    maxAttempts?: number;
  }): void;
  forceLeaseExpired(consumerId: string, eventId: string): void;
  delivery(consumerId: string, eventId: string): Readonly<Record<string, unknown>> | undefined;
}
