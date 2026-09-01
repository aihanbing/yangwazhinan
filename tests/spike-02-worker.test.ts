import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { SqliteSyntheticRelationalAdapter } from "@yangwa/relational-adapter-poc";
import {
  SyntheticProjectionWorkerRuntime,
  createWorkerRuntimeTestDriver,
} from "@yangwa/worker-runtime-poc";
import { afterEach, describe, expect, it } from "vitest";

const directories: string[] = [];
const adapters: SqliteSyntheticRelationalAdapter[] = [];
const runtimes: SyntheticProjectionWorkerRuntime[] = [];

async function harness() {
  const directory = await mkdtemp(path.join(tmpdir(), "yangwa-worker-"));
  directories.push(directory);
  const databasePath = path.join(directory, "worker-poc.sqlite");
  const adapter = await SqliteSyntheticRelationalAdapter.open({ databasePath });
  adapters.push(adapter);
  const runtime = (workerId: string) => {
    const value = new SyntheticProjectionWorkerRuntime({
      databasePath,
      workerId,
      leaseMilliseconds: 500,
    });
    runtimes.push(value);
    return value;
  };
  return { adapter, runtime };
}

afterEach(async () => {
  for (const runtime of runtimes.splice(0)) await runtime.stop();
  for (const adapter of adapters.splice(0)) adapter.close();
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

describe("multi-process lease worker", () => {
  it("lets two OS processes compete while projecting the event once", async () => {
    const { adapter, runtime } = await harness();
    adapter.testDriver().seedOutbox({
      eventId: "event_synthetic_compete",
      eventType: "SYNTHETIC_PROJECTION",
      aggregateId: "grant_synthetic_compete",
      eventVersion: 1,
    });
    const first = runtime("worker_synthetic_one");
    const second = runtime("worker_synthetic_two");
    const results = await Promise.all([first.drainOnce(), second.drainOnce()]);
    expect(results.map((result) => result.status).sort()).toEqual(["idle", "processed"]);
    expect(adapter.testDriver().snapshot("grant_synthetic_missing").projectionCount).toBe(1);
  });

  it("rejects stale ack/fail and reclaims an expired lease using database time", async () => {
    const { adapter, runtime } = await harness();
    const eventId = "event_synthetic_lease";
    adapter.testDriver().seedOutbox({
      eventId,
      eventType: "SYNTHETIC_PROJECTION",
      aggregateId: "grant_synthetic_lease",
      eventVersion: 1,
    });
    const first = runtime("worker_synthetic_lease_one");
    const firstDriver = createWorkerRuntimeTestDriver(first);
    const stale = firstDriver.claimLease();
    expect(stale).toBeDefined();
    adapter.testDriver().forceLeaseExpired("consumer_synthetic_projection", eventId);
    const second = runtime("worker_synthetic_lease_two");
    await expect(second.drainOnce()).resolves.toMatchObject({
      status: "processed",
      eventId,
    });
    expect(firstDriver.acknowledgeLease(eventId, stale!.leaseOwner, stale!.leaseToken)).toBe(false);
    expect(firstDriver.failLease(eventId, stale!.leaseOwner, stale!.leaseToken)).toBe(false);
  });

  it("rejects an expired token before another worker claims the lease", async () => {
    const { adapter, runtime } = await harness();
    const eventId = "event_synthetic_expired_unclaimed";
    adapter.testDriver().seedOutbox({
      eventId,
      eventType: "SYNTHETIC_PROJECTION",
      aggregateId: "grant_synthetic_expired_unclaimed",
      eventVersion: 1,
    });
    const firstDriver = createWorkerRuntimeTestDriver(runtime("worker_synthetic_expired_owner"));
    const expired = firstDriver.claimLease();
    expect(expired).toBeDefined();
    adapter.testDriver().forceLeaseExpired("consumer_synthetic_projection", eventId);

    expect(firstDriver.acknowledgeLease(eventId, expired!.leaseOwner, expired!.leaseToken)).toBe(
      false,
    );
    expect(firstDriver.failLease(eventId, expired!.leaseOwner, expired!.leaseToken)).toBe(false);
    expect(adapter.testDriver().delivery("consumer_synthetic_projection", eventId)).toMatchObject({
      status: "leased",
    });
  });

  it("redelivers after sink success/process crash but keeps projection once", async () => {
    const { adapter, runtime } = await harness();
    const eventId = "event_synthetic_crash_window";
    adapter.testDriver().seedOutbox({
      eventId,
      eventType: "SYNTHETIC_PROJECTION",
      aggregateId: "grant_synthetic_crash_window",
      eventVersion: 1,
    });
    const first = runtime("worker_synthetic_crash_one");
    await expect(createWorkerRuntimeTestDriver(first).drainOnceCrashAfterSink()).resolves.toBe(86);
    expect(adapter.testDriver().snapshot("grant_synthetic_missing").projectionCount).toBe(1);
    adapter.testDriver().forceLeaseExpired("consumer_synthetic_projection", eventId);
    const second = runtime("worker_synthetic_crash_two");
    await expect(second.drainOnce()).resolves.toMatchObject({
      status: "processed",
      eventId,
    });
    expect(adapter.testDriver().snapshot("grant_synthetic_missing").projectionCount).toBe(1);
    expect(adapter.testDriver().delivery("consumer_synthetic_projection", eventId)).toMatchObject({
      status: "processed",
      attempt: 2,
    });
  });

  it("dead-letters poison without blocking the following event", async () => {
    const { adapter, runtime } = await harness();
    const poisonId = "event_synthetic_00_poison";
    const goodId = "event_synthetic_01_good";
    adapter.testDriver().seedOutbox({
      eventId: poisonId,
      eventType: "SYNTHETIC_POISON",
      aggregateId: "grant_synthetic_poison",
      eventVersion: 1,
      maxAttempts: 2,
    });
    adapter.testDriver().seedOutbox({
      eventId: goodId,
      eventType: "SYNTHETIC_PROJECTION",
      aggregateId: "grant_synthetic_good",
      eventVersion: 1,
    });
    const worker = runtime("worker_synthetic_poison");
    await worker.drainOnce();
    await worker.drainOnce();
    await expect(worker.drainOnce()).resolves.toMatchObject({
      status: "processed",
      eventId: goodId,
    });
    expect(adapter.testDriver().delivery("consumer_synthetic_projection", poisonId)).toMatchObject({
      status: "dead_letter",
      attempt: 2,
      last_error_code: "SYNTHETIC_POISON_EVENT",
    });
    expect(adapter.testDriver().delivery("consumer_synthetic_projection", goodId)).toMatchObject({
      status: "processed",
    });
  });

  it("starts and stops a bound-sink worker without accepting a handler", async () => {
    const { runtime } = await harness();
    const worker = runtime("worker_synthetic_loop");
    expect(Object.getOwnPropertyNames(Object.getPrototypeOf(worker)).sort()).toEqual([
      "constructor",
      "drainOnce",
      "start",
      "stop",
    ]);
    await worker.start();
    await worker.stop();
  });
});
