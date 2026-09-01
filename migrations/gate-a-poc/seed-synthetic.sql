-- SYNTHETIC_ONLY / NOT_FOR_CLINICAL_USE
INSERT INTO synthetic_consent (
  grant_id,
  subject_id,
  recipient_account_id,
  purpose_code,
  resource_scope,
  allowed_action,
  policy_version,
  active,
  consent_version,
  valid_from,
  expires_at
) VALUES (
  'grant_synthetic_01',
  'subject_synthetic_adult_01',
  'acct_synthetic_collaborator',
  'SYNTHETIC_COLLABORATION',
  'SYNTHETIC_PUBLISHED_CONTENT',
  'read',
  1,
  1,
  1,
  '2020-01-01T00:00:00.000Z',
  '2099-01-01T00:00:00.000Z'
);
