import {
  assertMinimalAuditEvent,
  isControlledSyntheticId,
  isIsoInstant,
  type MinimalAuditEvent,
} from "@yangwa/contracts";

export const OUTBOX_EVENT_TYPES = [
  "CONSENT_REVOKED",
  "CONTENT_PUBLISHED",
  "CONTENT_WITHDRAWN",
  "SYNTHETIC_HEALTH_CHECK",
] as const;
export type OutboxEventType = (typeof OUTBOX_EVENT_TYPES)[number];

export const OUTBOX_CONSUMERS = [
  "consumer_synthetic_notification",
  "consumer_synthetic_test_probe",
] as const;
export type OutboxConsumer = (typeof OUTBOX_CONSUMERS)[number];
export type OutboxStatus = "pending" | "processed" | "dead_letter";
export const WORKER_ERROR_CODES = [
  "SYNTHETIC_HANDLER_FAILURE",
  "SYNTHETIC_PROPAGATION_FAILURE",
  "TEMPORARY_SYNTHETIC_UNAVAILABLE",
  "UNCLASSIFIED_SYNTHETIC_ERROR",
] as const;
export type WorkerErrorCode = (typeof WORKER_ERROR_CODES)[number];

export interface OutboxEvent {
  readonly id: string;
  readonly eventType: OutboxEventType;
  readonly aggregateId: string;
  readonly eventVersion: number;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly idempotencyKey: string;
  readonly targetConsumer: OutboxConsumer;
  readonly maxAttempts: number;
  attempts: number;
  status: OutboxStatus;
  lastErrorCode?: string;
}

export interface NewOutboxEvent {
  readonly id: string;
  readonly eventType: OutboxEventType;
  readonly aggregateId: string;
  readonly eventVersion: number;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly idempotencyKey: string;
  readonly targetConsumer: OutboxConsumer;
  readonly maxAttempts?: number;
}

export interface TransactionContextPort {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T): void;
  delete(key: string): void;
  emit(event: NewOutboxEvent): void;
  appendAudit(event: MinimalAuditEvent): void;
}

export interface TransactionalStatePort {
  transaction<T>(work: (context: TransactionContextPort) => T): T;
  readState<T>(key: string): T | undefined;
  allEvents(): readonly OutboxEvent[];
  allAudits(): readonly MinimalAuditEvent[];
}

export interface WorkerStatePort {
  pendingEvents(consumer: OutboxConsumer): readonly OutboxEvent[];
  isProcessed(consumer: OutboxConsumer, idempotencyKey: string): boolean;
  markProcessed(eventId: string, consumer: OutboxConsumer): void;
  markDuplicateProcessed(eventId: string): void;
  markFailure(eventId: string, errorCode: string): void;
}

type PayloadValidator = (payload: Readonly<Record<string, unknown>>) => boolean;

const exactKeys = (payload: Readonly<Record<string, unknown>>, expected: readonly string[]) =>
  Object.keys(payload).length === expected.length &&
  expected.every((key) => Object.prototype.hasOwnProperty.call(payload, key));

const safeVersion = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 1 && Number(value) <= 1_000_000_000;

const payloadValidators: Readonly<Record<OutboxEventType, PayloadValidator>> = {
  CONSENT_REVOKED: (payload) =>
    exactKeys(payload, ["grantId", "consentVersion", "active", "occurredAt"]) &&
    isControlledSyntheticId(payload.grantId) &&
    safeVersion(payload.consentVersion) &&
    payload.active === false &&
    isIsoInstant(payload.occurredAt),
  CONTENT_PUBLISHED: (payload) =>
    exactKeys(payload, ["contentId", "contentVersion", "status", "approvalCount", "occurredAt"]) &&
    isControlledSyntheticId(payload.contentId) &&
    safeVersion(payload.contentVersion) &&
    payload.status === "published" &&
    safeVersion(payload.approvalCount) &&
    Number(payload.approvalCount) === 2 &&
    isIsoInstant(payload.occurredAt),
  CONTENT_WITHDRAWN: (payload) =>
    exactKeys(payload, ["contentId", "contentVersion", "status", "occurredAt"]) &&
    isControlledSyntheticId(payload.contentId) &&
    safeVersion(payload.contentVersion) &&
    payload.status === "withdrawn" &&
    isIsoInstant(payload.occurredAt),
  SYNTHETIC_HEALTH_CHECK: (payload) =>
    exactKeys(payload, ["healthCheckStatusCode", "occurredAt"]) &&
    payload.healthCheckStatusCode === "READY" &&
    isIsoInstant(payload.occurredAt),
};

export function assertAllowedOutboxEvent(event: NewOutboxEvent): void {
  if (
    !OUTBOX_EVENT_TYPES.includes(event.eventType) ||
    !isControlledSyntheticId(event.id) ||
    !isControlledSyntheticId(event.aggregateId) ||
    !isControlledSyntheticId(event.idempotencyKey) ||
    !OUTBOX_CONSUMERS.includes(event.targetConsumer) ||
    !safeVersion(event.eventVersion) ||
    (event.maxAttempts !== undefined &&
      (!Number.isSafeInteger(event.maxAttempts) ||
        event.maxAttempts < 1 ||
        event.maxAttempts > 10)) ||
    !payloadValidators[event.eventType](event.payload)
  ) {
    throw new Error("OUTBOX_EVENT_SCHEMA_REJECTED");
  }
}

export class TransactionReentryError extends Error {
  public constructor() {
    super("IN_MEMORY_TRANSACTION_REENTRY_REJECTED");
    this.name = "TransactionReentryError";
  }
}

export class InMemoryTransactionalStateAdapter implements TransactionalStatePort, WorkerStatePort {
  private state = new Map<string, unknown>();
  private events: OutboxEvent[] = [];
  private audits: MinimalAuditEvent[] = [];
  private readonly processedLedger = new Set<string>();
  private transactionActive = false;

  public transaction<T>(work: (context: TransactionContextPort) => T): T {
    if (this.transactionActive) throw new TransactionReentryError();
    this.transactionActive = true;
    const pendingState = structuredClone(this.state);
    const pendingEvents = structuredClone(this.events);
    const pendingAudits = structuredClone(this.audits);
    const context: TransactionContextPort = {
      get: <V>(key: string): V | undefined =>
        structuredClone(pendingState.get(key)) as V | undefined,
      set: <V>(key: string, value: V): void => {
        pendingState.set(key, structuredClone(value));
      },
      delete: (key: string): void => {
        pendingState.delete(key);
      },
      emit: (event: NewOutboxEvent): void => {
        assertAllowedOutboxEvent(event);
        if (pendingEvents.some((candidate) => candidate.id === event.id)) {
          throw new Error("OUTBOX_EVENT_ID_CONFLICT");
        }
        pendingEvents.push({
          ...structuredClone(event),
          attempts: 0,
          maxAttempts: event.maxAttempts ?? 3,
          status: "pending",
        });
      },
      appendAudit: (event: MinimalAuditEvent): void => {
        assertMinimalAuditEvent(event);
        pendingAudits.push(structuredClone(event));
      },
    };

    try {
      const result = work(context);
      this.state = pendingState;
      this.events = pendingEvents;
      this.audits = pendingAudits;
      return structuredClone(result);
    } finally {
      this.transactionActive = false;
    }
  }

  public readState<T>(key: string): T | undefined {
    return structuredClone(this.state.get(key)) as T | undefined;
  }

  public allEvents(): readonly OutboxEvent[] {
    return structuredClone(this.events);
  }

  public allAudits(): readonly MinimalAuditEvent[] {
    return structuredClone(this.audits);
  }

  public pendingEvents(consumer: OutboxConsumer): readonly OutboxEvent[] {
    return structuredClone(
      this.events.filter(
        (event) => event.status === "pending" && event.targetConsumer === consumer,
      ),
    );
  }

  public isProcessed(consumer: OutboxConsumer, idempotencyKey: string): boolean {
    return this.processedLedger.has(this.ledgerKey(consumer, idempotencyKey));
  }

  public markProcessed(eventId: string, consumer: OutboxConsumer): void {
    const event = this.requireEvent(eventId);
    if (event.targetConsumer !== consumer) throw new Error("OUTBOX_CONSUMER_MISMATCH");
    event.status = "processed";
    this.processedLedger.add(this.ledgerKey(consumer, event.idempotencyKey));
  }

  public markDuplicateProcessed(eventId: string): void {
    this.requireEvent(eventId).status = "processed";
  }

  public markFailure(eventId: string, errorCode: string): void {
    const event = this.requireEvent(eventId);
    event.attempts += 1;
    event.lastErrorCode = controlledErrorCode(errorCode);
    if (event.attempts >= event.maxAttempts) event.status = "dead_letter";
  }

  private ledgerKey(consumer: OutboxConsumer, idempotencyKey: string): string {
    return `${consumer}::${idempotencyKey}`;
  }

  private requireEvent(eventId: string): OutboxEvent {
    const event = this.events.find((candidate) => candidate.id === eventId);
    if (event === undefined) throw new Error("UNKNOWN_SYNTHETIC_OUTBOX_EVENT");
    return event;
  }
}

export class SimulatedWorkerCrashError extends Error {
  public constructor() {
    super("SIMULATED_WORKER_CRASH_AFTER_HANDLER");
    this.name = "SimulatedWorkerCrashError";
  }
}

export class ClassifiedWorkerError extends Error {
  public constructor(
    public readonly code: Exclude<WorkerErrorCode, "UNCLASSIFIED_SYNTHETIC_ERROR">,
  ) {
    super(code);
    this.name = "ClassifiedWorkerError";
  }
}

export class OutboxWorker {
  public constructor(
    private readonly store: WorkerStatePort,
    private readonly consumer: OutboxConsumer,
  ) {}

  public async pollOnce(
    handler: (event: OutboxEvent) => Promise<void>,
    afterHandlerBeforeMark?: (event: OutboxEvent) => void,
  ): Promise<void> {
    for (const snapshot of this.store.pendingEvents(this.consumer)) {
      if (this.store.isProcessed(this.consumer, snapshot.idempotencyKey)) {
        this.store.markDuplicateProcessed(snapshot.id);
        continue;
      }
      try {
        await handler(snapshot);
        afterHandlerBeforeMark?.(snapshot);
        this.store.markProcessed(snapshot.id, this.consumer);
      } catch (error: unknown) {
        if (error instanceof SimulatedWorkerCrashError) throw error;
        this.store.markFailure(snapshot.id, errorCodeOf(error));
      }
    }
  }
}

function controlledErrorCode(value: string): WorkerErrorCode {
  return WORKER_ERROR_CODES.includes(value as WorkerErrorCode)
    ? (value as WorkerErrorCode)
    : "UNCLASSIFIED_SYNTHETIC_ERROR";
}

function errorCodeOf(error: unknown): string {
  if (error instanceof ClassifiedWorkerError) return error.code;
  return "UNCLASSIFIED_SYNTHETIC_ERROR";
}
