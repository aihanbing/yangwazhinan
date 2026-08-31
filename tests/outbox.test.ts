import {
  InMemoryTransactionalStateAdapter,
  OutboxWorker,
  SimulatedWorkerCrashError,
  assertAllowedOutboxEvent,
  type NewOutboxEvent,
  type OutboxConsumer,
} from "@yangwa/outbox-poc";
import { SYNTHETIC_NOW } from "@yangwa/test-fixtures";
import { describe, expect, it, vi } from "vitest";

function healthEvent(
  id: string,
  targetConsumer: OutboxConsumer = "consumer_synthetic_notification",
  idempotencyKey = "event_synthetic_health_shared",
): NewOutboxEvent {
  return {
    id,
    eventType: "SYNTHETIC_HEALTH_CHECK",
    aggregateId: "content_synthetic_health",
    eventVersion: 1,
    idempotencyKey,
    targetConsumer,
    payload: {
      healthCheckStatusCode: "READY",
      occurredAt: SYNTHETIC_NOW,
    },
  };
}

describe("transactional outbox", () => {
  it("commits state and event together and rolls both back on exception", () => {
    const state = new InMemoryTransactionalStateAdapter();
    expect(() =>
      state.transaction((transaction) => {
        transaction.set("synthetic:state", { version: 1 });
        transaction.emit(healthEvent("event_synthetic_health_rollback"));
        throw new Error("SYNTHETIC_ROLLBACK");
      }),
    ).toThrow("SYNTHETIC_ROLLBACK");
    expect(state.readState("synthetic:state")).toBeUndefined();
    expect(state.allEvents()).toHaveLength(0);
  });

  it("uses explicit per-event allowlists and value checks", () => {
    expect(() =>
      assertAllowedOutboxEvent(healthEvent("event_synthetic_health_ready")),
    ).not.toThrow();
    expect(() =>
      assertAllowedOutboxEvent({
        ...healthEvent("event_synthetic_health_free_text"),
        payload: {
          healthCheckStatusCode: "READY",
          occurredAt: SYNTHETIC_NOW,
          freeText: "arbitrary",
        },
      }),
    ).toThrow("OUTBOX_EVENT_SCHEMA_REJECTED");
    expect(() =>
      assertAllowedOutboxEvent({
        ...healthEvent("event_synthetic_health_phone"),
        payload: {
          healthCheckStatusCode: "READY",
          occurredAt: SYNTHETIC_NOW,
          phone: ["138", "00000000"].join(""),
        },
      }),
    ).toThrow("OUTBOX_EVENT_SCHEMA_REJECTED");
    expect(() =>
      assertAllowedOutboxEvent({
        ...healthEvent("event_synthetic_health_token"),
        payload: {
          healthCheckStatusCode: "READY",
          occurredAt: SYNTHETIC_NOW,
          token: "token-value",
        },
      }),
    ).toThrow("OUTBOX_EVENT_SCHEMA_REJECTED");
  });

  it("retries failures and moves an exhausted event to dead-letter", async () => {
    const state = new InMemoryTransactionalStateAdapter();
    state.transaction((transaction) => {
      transaction.emit({
        ...healthEvent("event_synthetic_health_dead"),
        maxAttempts: 2,
      });
    });
    const worker = new OutboxWorker(state, "consumer_synthetic_notification");
    await worker.pollOnce(async () => {
      throw new Error("SYNTHETIC_HANDLER_FAILURE");
    });
    await worker.pollOnce(async () => {
      throw new Error("SYNTHETIC_HANDLER_FAILURE");
    });
    expect(state.allEvents()[0]).toMatchObject({
      attempts: 2,
      status: "dead_letter",
      lastErrorCode: "UNCLASSIFIED_SYNTHETIC_ERROR",
    });
  });

  it("redelivers after handler success followed by a crash before ledger mark", async () => {
    const state = new InMemoryTransactionalStateAdapter();
    state.transaction((transaction) => {
      transaction.emit(healthEvent("event_synthetic_health_crash"));
    });
    const handler = vi.fn(async () => undefined);
    const worker = new OutboxWorker(state, "consumer_synthetic_notification");

    await expect(
      worker.pollOnce(handler, () => {
        throw new SimulatedWorkerCrashError();
      }),
    ).rejects.toThrow(SimulatedWorkerCrashError);
    expect(state.allEvents()[0]?.status).toBe("pending");
    await worker.pollOnce(handler);
    expect(handler).toHaveBeenCalledTimes(2);
    expect(state.allEvents()[0]?.status).toBe("processed");
  });

  it("scopes idempotency to consumer plus idempotency key", async () => {
    const state = new InMemoryTransactionalStateAdapter();
    state.transaction((transaction) => {
      transaction.emit(
        healthEvent("event_synthetic_health_consumer_one", "consumer_synthetic_notification"),
      );
      transaction.emit(
        healthEvent("event_synthetic_health_consumer_two", "consumer_synthetic_test_probe"),
      );
    });
    const handled: string[] = [];
    await new OutboxWorker(state, "consumer_synthetic_notification").pollOnce(async (event) => {
      handled.push(event.id);
    });
    await new OutboxWorker(state, "consumer_synthetic_test_probe").pollOnce(async (event) => {
      handled.push(event.id);
    });
    expect(handled).toEqual([
      "event_synthetic_health_consumer_one",
      "event_synthetic_health_consumer_two",
    ]);
  });
});
