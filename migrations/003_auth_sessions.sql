ALTER TABLE users
  ADD COLUMN email_verified_at TIMESTAMPTZ,
  ADD COLUMN mobile_verified_at TIMESTAMPTZ,
  ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0
    CHECK (token_version >= 0);

ALTER TABLE user_profiles
  ADD COLUMN active_role TEXT
    CHECK (active_role IS NULL OR active_role IN ('job_poster', 'employee'));

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM users
    GROUP BY lower(email)
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add normalized email uniqueness: duplicate normalized email values exist';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM users
    GROUP BY regexp_replace(
      regexp_replace(mobile_number, '[^0-9]', '', 'g'),
      '^00',
      ''
    )
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add normalized mobile uniqueness: duplicate normalized mobile values exist';
  END IF;
END
$$;

CREATE UNIQUE INDEX users_normalized_email_unique_idx
  ON users (lower(email));

CREATE UNIQUE INDEX users_normalized_mobile_unique_idx
  ON users ((regexp_replace(regexp_replace(mobile_number, '[^0-9]', '', 'g'), '^00', '')));

CREATE INDEX verification_tokens_active_lookup_idx
  ON verification_tokens (user_id, purpose, expires_at)
  WHERE consumed_at IS NULL;

CREATE TABLE auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT
    CHECK (revocation_reason IN (
      'rotated', 'logout', 'logout_all', 'password_reset',
      'token_reuse', 'email_changed', 'account_disabled', 'expired',
      'invalidated'
    )),
  replaced_by_session_id UUID REFERENCES auth_sessions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (expires_at > created_at),
  CHECK ((revoked_at IS NULL) = (revocation_reason IS NULL))
);

CREATE INDEX auth_sessions_user_active_idx
  ON auth_sessions (user_id, expires_at)
  WHERE revoked_at IS NULL;
CREATE INDEX auth_sessions_family_idx
  ON auth_sessions (session_id, user_id);

CREATE TABLE auth_rate_limits (
  bucket_hash TEXT PRIMARY KEY CHECK (bucket_hash ~ '^[a-f0-9]{64}$'),
  attempts INTEGER NOT NULL CHECK (attempts > 0),
  window_started_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  CHECK (expires_at > window_started_at)
);

CREATE INDEX auth_rate_limits_expiry_idx ON auth_rate_limits (expires_at);

ALTER TABLE auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_rate_limits ENABLE ROW LEVEL SECURITY;
