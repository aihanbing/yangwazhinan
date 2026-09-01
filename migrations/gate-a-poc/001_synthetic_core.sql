-- SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE
CREATE TABLE synthetic_consent (
  grant_id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL,
  recipient_account_id TEXT NOT NULL,
  purpose_code TEXT NOT NULL CHECK (purpose_code = 'SYNTHETIC_COLLABORATION'),
  resource_scope TEXT NOT NULL CHECK (resource_scope = 'SYNTHETIC_PUBLISHED_CONTENT'),
  allowed_action TEXT NOT NULL CHECK (allowed_action = 'read'),
  policy_version INTEGER NOT NULL CHECK (policy_version >= 1),
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  consent_version INTEGER NOT NULL CHECK (consent_version >= 1),
  valid_from TEXT NOT NULL,
  expires_at TEXT NOT NULL
) STRICT;

CREATE TABLE synthetic_audit (
  audit_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  assurance_level TEXT,
  decision TEXT NOT NULL CHECK (decision IN ('ALLOW', 'DENY')),
  reason_code TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  purpose_code TEXT,
  resource_scope TEXT,
  action_code TEXT NOT NULL,
  policy_version INTEGER,
  consent_version INTEGER,
  occurred_at TEXT NOT NULL,
  trace_id TEXT NOT NULL
) STRICT;

CREATE TRIGGER synthetic_audit_no_update
BEFORE UPDATE ON synthetic_audit BEGIN
  SELECT RAISE(ABORT, 'SYNTHETIC_AUDIT_IMMUTABLE');
END;

CREATE TRIGGER synthetic_audit_no_delete
BEFORE DELETE ON synthetic_audit BEGIN
  SELECT RAISE(ABORT, 'SYNTHETIC_AUDIT_IMMUTABLE');
END;

CREATE TABLE synthetic_outbox (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  event_version INTEGER NOT NULL CHECK (event_version >= 1),
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE TRIGGER synthetic_outbox_no_update
BEFORE UPDATE ON synthetic_outbox BEGIN
  SELECT RAISE(ABORT, 'SYNTHETIC_OUTBOX_IMMUTABLE');
END;

CREATE TRIGGER synthetic_outbox_no_delete
BEFORE DELETE ON synthetic_outbox BEGIN
  SELECT RAISE(ABORT, 'SYNTHETIC_OUTBOX_IMMUTABLE');
END;

CREATE TABLE consumer_delivery (
  consumer_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'leased', 'processed', 'dead_letter')),
  attempt INTEGER NOT NULL DEFAULT 0 CHECK (attempt >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
  available_at INTEGER NOT NULL,
  lease_owner TEXT,
  lease_token TEXT,
  lease_until INTEGER,
  last_error_code TEXT,
  PRIMARY KEY (consumer_id, event_id),
  FOREIGN KEY (event_id) REFERENCES synthetic_outbox(event_id)
) STRICT;

CREATE INDEX consumer_delivery_claim_idx
ON consumer_delivery (consumer_id, status, available_at, lease_until, event_id);

CREATE TABLE synthetic_projection (
  consumer_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  event_version INTEGER NOT NULL,
  projection_code TEXT NOT NULL,
  processed_at TEXT NOT NULL,
  PRIMARY KEY (consumer_id, event_id)
) STRICT;
