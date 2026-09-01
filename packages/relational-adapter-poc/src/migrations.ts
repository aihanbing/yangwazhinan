import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

export const defaultMigrationsDirectory = fileURLToPath(
  new URL("../../../migrations/gate-a-poc", import.meta.url),
);

export class MigrationChecksumMismatchError extends Error {
  public constructor() {
    super("SYNTHETIC_MIGRATION_CHECKSUM_MISMATCH");
    this.name = "MigrationChecksumMismatchError";
  }
}

export function openSyntheticDatabase(databasePath: string): DatabaseSync {
  const database = new DatabaseSync(databasePath);
  database.exec("PRAGMA foreign_keys = ON");
  database.exec("PRAGMA journal_mode = WAL");
  database.exec("PRAGMA busy_timeout = 1000");
  return database;
}

export async function applySyntheticMigrations(
  databasePath: string,
  migrationsDirectory = defaultMigrationsDirectory,
): Promise<void> {
  const database = openSyntheticDatabase(databasePath);
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS schema_migration (
        version TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TEXT NOT NULL
      ) STRICT
    `);
    const files = (await readdir(migrationsDirectory))
      .filter((file) => /^\d+_.+\.sql$/.test(file))
      .sort();
    for (const file of files) {
      const sql = await readFile(path.join(migrationsDirectory, file), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const existing = database
        .prepare("SELECT checksum FROM schema_migration WHERE version = ?")
        .get(file) as { checksum?: string } | undefined;
      if (existing !== undefined) {
        if (existing.checksum !== checksum) {
          throw new MigrationChecksumMismatchError();
        }
        continue;
      }
      database.exec("BEGIN IMMEDIATE");
      try {
        database.exec(sql);
        database
          .prepare("INSERT INTO schema_migration(version, checksum, applied_at) VALUES (?, ?, ?)")
          .run(file, checksum, new Date().toISOString());
        database.exec("COMMIT");
      } catch (error: unknown) {
        rollback(database);
        throw error;
      }
    }
  } finally {
    database.close();
  }
}

export async function seedSyntheticDatabase(
  databasePath: string,
  seedFile = fileURLToPath(
    new URL("../../../migrations/gate-a-poc/seed-synthetic.sql", import.meta.url),
  ),
): Promise<void> {
  const database = openSyntheticDatabase(databasePath);
  try {
    const sql = await readFile(seedFile, "utf8");
    database.exec("BEGIN IMMEDIATE");
    try {
      database.exec(sql);
      database.exec("COMMIT");
    } catch (error: unknown) {
      rollback(database);
      throw error;
    }
  } finally {
    database.close();
  }
}

export function rollback(database: DatabaseSync): void {
  try {
    database.exec("ROLLBACK");
  } catch {
    // There is no active transaction after a successful commit.
  }
}
