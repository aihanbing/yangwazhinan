import { randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

export interface WorkerRuntimeOptions {
  readonly databasePath: string;
  readonly workerId: string;
  readonly consumerId?: "consumer_synthetic_projection";
  readonly leaseMilliseconds?: number;
}

interface NormalizedWorkerOptions {
  readonly databasePath: string;
  readonly workerId: string;
  readonly consumerId: "consumer_synthetic_projection";
  readonly leaseMilliseconds: number;
}

export interface WorkerDrainResult {
  readonly status: "idle" | "processed" | "failed" | "stale_ack";
  readonly eventId?: string;
  readonly errorCode?: string;
}

export interface WorkerRuntime {
  start(): Promise<void>;
  stop(): Promise<void>;
  drainOnce(): Promise<WorkerDrainResult>;
}

export interface WorkerRuntimeTestDriver {
  drainOnceCrashAfterSink(): Promise<number>;
  claimLease():
    | {
        readonly eventId: string;
        readonly leaseOwner: string;
        readonly leaseToken: string;
      }
    | undefined;
  acknowledgeLease(eventId: string, leaseOwner: string, leaseToken: string): boolean;
  failLease(eventId: string, leaseOwner: string, leaseToken: string): boolean;
}

const entryPath = fileURLToPath(new URL("./worker-entry.mjs", import.meta.url));
const databaseNow = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)";
const runtimeOptions = new WeakMap<SyntheticProjectionWorkerRuntime, NormalizedWorkerOptions>();

export class SyntheticProjectionWorkerRuntime implements WorkerRuntime {
  readonly #options: NormalizedWorkerOptions;
  #child: ChildProcess | undefined;

  public constructor(options: WorkerRuntimeOptions) {
    if (
      !/^worker_synthetic_[a-z0-9_:-]+$/.test(options.workerId) ||
      !Number.isSafeInteger(options.leaseMilliseconds ?? 250) ||
      (options.leaseMilliseconds ?? 250) < 1
    ) {
      throw new Error("SYNTHETIC_WORKER_CONFIG_INVALID");
    }
    this.#options = {
      databasePath: options.databasePath,
      workerId: options.workerId,
      consumerId: options.consumerId ?? "consumer_synthetic_projection",
      leaseMilliseconds: options.leaseMilliseconds ?? 250,
    };
    runtimeOptions.set(this, this.#options);
  }

  public async start(): Promise<void> {
    if (this.#child !== undefined) return;
    const child = spawnWorker("loop", this.#options, true);
    this.#child = child;
    await new Promise<void>((resolve, reject) => {
      const onMessage = (message: unknown) => {
        if (
          typeof message === "object" &&
          message !== null &&
          "type" in message &&
          message.type === "ready"
        ) {
          child.off("error", reject);
          resolve();
        }
      };
      child.once("error", reject);
      child.on("message", onMessage);
    });
  }

  public async stop(): Promise<void> {
    const child = this.#child;
    if (child === undefined) return;
    this.#child = undefined;
    await new Promise<void>((resolve) => {
      child.once("exit", () => resolve());
      child.kill();
    });
  }

  public async drainOnce(): Promise<WorkerDrainResult> {
    const result = await runWorkerOnce("once", this.#options);
    if (result.exitCode !== 0) {
      throw new Error("SYNTHETIC_WORKER_PROCESS_FAILED");
    }
    return JSON.parse(result.stdout) as WorkerDrainResult;
  }
}

export function createWorkerRuntimeTestDriver(
  runtime: SyntheticProjectionWorkerRuntime,
): WorkerRuntimeTestDriver {
  const options = runtimeOptions.get(runtime);
  if (options === undefined) throw new Error("SYNTHETIC_WORKER_TEST_DRIVER_INVALID");
  return Object.freeze({
    drainOnceCrashAfterSink: async (): Promise<number> =>
      (await runWorkerOnce("crash-after-sink", options)).exitCode,
    claimLease: () => claimLeaseForTest(options),
    acknowledgeLease: (eventId: string, leaseOwner: string, leaseToken: string) =>
      updateLeaseForTest(options, "processed", eventId, leaseOwner, leaseToken),
    failLease: (eventId: string, leaseOwner: string, leaseToken: string) =>
      updateLeaseForTest(options, "pending", eventId, leaseOwner, leaseToken),
  });
}

function spawnWorker(
  mode: "once" | "loop" | "crash-after-sink",
  options: NormalizedWorkerOptions,
  ipc: boolean,
): ChildProcess {
  return spawn(
    process.execPath,
    [
      "--no-warnings=ExperimentalWarning",
      entryPath,
      mode,
      options.databasePath,
      options.workerId,
      options.consumerId,
      String(options.leaseMilliseconds),
    ],
    {
      stdio: ipc ? ["ignore", "ignore", "ignore", "ipc"] : ["ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );
}

async function runWorkerOnce(
  mode: "once" | "crash-after-sink",
  options: NormalizedWorkerOptions,
): Promise<{ readonly exitCode: number; readonly stdout: string }> {
  const child = spawnWorker(mode, options, false);
  let stdout = "";
  child.stdout?.setEncoding("utf8");
  child.stdout?.on("data", (chunk: string) => {
    stdout += chunk;
  });
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve({ exitCode: code ?? 1, stdout }));
  });
}

function claimLeaseForTest(options: NormalizedWorkerOptions):
  | {
      readonly eventId: string;
      readonly leaseOwner: string;
      readonly leaseToken: string;
    }
  | undefined {
  const database = new DatabaseSync(options.databasePath);
  database.exec("PRAGMA busy_timeout = 1000");
  database.exec("BEGIN IMMEDIATE");
  try {
    const row = database
      .prepare(
        `SELECT event_id FROM consumer_delivery
         WHERE consumer_id = ? AND status = 'pending'
         ORDER BY event_id LIMIT 1`,
      )
      .get(options.consumerId) as { event_id: string } | undefined;
    if (row === undefined) {
      database.exec("COMMIT");
      return undefined;
    }
    const leaseToken = `lease_synthetic_${randomUUID().replaceAll("-", "")}`;
    database
      .prepare(
        `UPDATE consumer_delivery
         SET status = 'leased', attempt = attempt + 1, lease_owner = ?,
             lease_token = ?, lease_until = ${databaseNow} + ?
         WHERE consumer_id = ? AND event_id = ? AND status = 'pending'`,
      )
      .run(
        options.workerId,
        leaseToken,
        options.leaseMilliseconds,
        options.consumerId,
        row.event_id,
      );
    database.exec("COMMIT");
    return {
      eventId: row.event_id,
      leaseOwner: options.workerId,
      leaseToken,
    };
  } catch (error: unknown) {
    try {
      database.exec("ROLLBACK");
    } finally {
      database.close();
    }
    throw error;
  } finally {
    try {
      database.close();
    } catch {
      // Already closed by the error path.
    }
  }
}

function updateLeaseForTest(
  options: NormalizedWorkerOptions,
  status: "processed" | "pending",
  eventId: string,
  leaseOwner: string,
  leaseToken: string,
): boolean {
  const database = new DatabaseSync(options.databasePath);
  try {
    const result = database
      .prepare(
        `UPDATE consumer_delivery
         SET status = ?, lease_owner = NULL, lease_token = NULL,
             lease_until = NULL
         WHERE consumer_id = ? AND event_id = ? AND status = 'leased'
           AND lease_owner = ? AND lease_token = ?
           AND lease_until > ${databaseNow}`,
      )
      .run(status, options.consumerId, eventId, leaseOwner, leaseToken);
    return result.changes === 1;
  } finally {
    database.close();
  }
}
