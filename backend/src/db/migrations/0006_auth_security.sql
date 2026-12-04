CREATE TABLE IF NOT EXISTS email_verifications (
  email text PRIMARY KEY,
  code_digest text NOT NULL,
  expires_at timestamp NOT NULL,
  resend_after timestamp NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at timestamp NOT NULL
);

CREATE INDEX IF NOT EXISTS auth_sessions_expires_at_idx ON auth_sessions (expires_at);
