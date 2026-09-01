import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const [mode, databasePath, workerId, consumerId, leaseMsText] = process.argv.slice(2);
const leaseMs = Number(leaseMsText);
const dbNow = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)";

function openDatabase() {
  const database = new DatabaseSync(databasePath);
  database.exec("PRAGMA foreign_keys = ON");
  database.exec("PRAGMA journal_mode = WAL");
  database.exec("PRAGMA busy_timeout = 1000");
  return database;
}

function rollback(database) {
  try {
    database.exec("ROLLBACK");
  } catch {
    // No transaction is active.
  }
}

function claim(database) {
  database.exec("BEGIN IMMEDIATE");
  try {
    const candidate = database
      .prepare(
        `SELECT d.event_id, d.attempt, d.max_attempts,
                o.event_type, o.aggregate_id, o.event_version
         FROM consumer_delivery d
         JOIN synthetic_outbox o ON o.event_id = d.event_id
         WHERE d.consumer_id = ?
           AND (
             (d.status = 'pending' AND d.available_at <= ${dbNow})
             OR (d.status = 'leased' AND d.lease_until <= ${dbNow})
           )
         ORDER BY d.event_id
         LIMIT 1`,
      )
      .get(consumerId);
    if (candidate === undefined) {
      database.exec("COMMIT");
      return undefined;
    }
    const leaseToken = `lease_synthetic_${randomUUID().replaceAll("-", "")}`;
    const result = database
      .prepare(
        `UPDATE consumer_delivery
         SET status = 'leased', attempt = attempt + 1,
             lease_owner = ?, lease_token = ?,
             lease_until = ${dbNow} + ?
         WHERE consumer_id = ? AND event_id = ?
           AND (
             (status = 'pending' AND available_at <= ${dbNow})
             OR (status = 'leased' AND lease_until <= ${dbNow})
           )`,
      )
      .run(workerId, leaseToken, leaseMs, consumerId, candidate.event_id);
    if (result.changes !== 1) {
      database.exec("COMMIT");
      return undefined;
    }
    database.exec("COMMIT");
    return {
      ...candidate,
      leaseToken,
      attempt: Number(candidate.attempt) + 1,
    };
  } catch (error) {
    rollback(database);
    throw error;
  }
}

function applySyntheticSink(database, event) {
  if (event.event_type === "SYNTHETIC_POISON") {
    throw new Error("SYNTHETIC_POISON_EVENT");
  }
  database
    .prepare(
      `INSERT OR IGNORE INTO synthetic_projection (
         consumer_id, event_id, aggregate_id, event_version,
         projection_code, processed_at
       ) VALUES (?, ?, ?, ?, 'SYNTHETIC_PROJECTED', ?)`,
    )
    .run(
      consumerId,
      event.event_id,
      event.aggregate_id,
      event.event_version,
      new Date().toISOString(),
    );
}

function acknowledge(database, event) {
  const result = database
    .prepare(
      `UPDATE consumer_delivery
       SET status = 'processed', lease_owner = NULL, lease_token = NULL,
           lease_until = NULL, last_error_code = NULL
       WHERE consumer_id = ? AND event_id = ? AND status = 'leased'
         AND lease_owner = ? AND lease_token = ?
         AND lease_until > ${dbNow}`,
    )
    .run(consumerId, event.event_id, workerId, event.leaseToken);
  return result.changes === 1;
}

function fail(database, event, errorCode) {
  const result = database
    .prepare(
      `UPDATE consumer_delivery
       SET status = CASE WHEN attempt >= max_attempts
                         THEN 'dead_letter' ELSE 'pending' END,
           available_at = ${dbNow}, lease_owner = NULL,
           lease_token = NULL, lease_until = NULL,
           last_error_code = ?
       WHERE consumer_id = ? AND event_id = ? AND status = 'leased'
         AND lease_owner = ? AND lease_token = ?
         AND lease_until > ${dbNow}`,
    )
    .run(errorCode, consumerId, event.event_id, workerId, event.leaseToken);
  return result.changes === 1;
}

function drainOnce(crashAfterSink = false) {
  const database = openDatabase();
  try {
    const event = claim(database);
    if (event === undefined) return { status: "idle" };
    try {
      applySyntheticSink(database, event);
      if (crashAfterSink) process.exit(86);
      if (!acknowledge(database, event)) {
        return { status: "stale_ack", eventId: event.event_id };
      }
      return { status: "processed", eventId: event.event_id };
    } catch (error) {
      const code =
        error instanceof Error && error.message === "SYNTHETIC_POISON_EVENT"
          ? "SYNTHETIC_POISON_EVENT"
          : "UNCLASSIFIED_SYNTHETIC_ERROR";
      fail(database, event, code);
      return { status: "failed", eventId: event.event_id, errorCode: code };
    }
  } finally {
    database.close();
  }
}

if (mode === "once" || mode === "crash-after-sink") {
  const result = drainOnce(mode === "crash-after-sink");
  process.stdout.write(JSON.stringify(result));
} else if (mode === "loop") {
  process.send?.({ type: "ready" });
  const timer = setInterval(() => {
    try {
      drainOnce(false);
    } catch {
      // The next deterministic poll retries; no raw error leaves the process.
    }
  }, 10);
  process.on("SIGTERM", () => {
    clearInterval(timer);
    process.exit(0);
  });
} else {
  process.exitCode = 2;
}
