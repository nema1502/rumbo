-- Una sola llave por cuenta. La ficha de desafío y las de acceso nunca se guardan en claro.
CREATE TABLE IF NOT EXISTS passkey_credentials (
  id TEXT PRIMARY KEY,
  organizer_id TEXT NOT NULL UNIQUE REFERENCES organizers(id) ON DELETE CASCADE,
  user_handle TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  sign_count BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS passkey_sessions (
  session_id TEXT PRIMARY KEY REFERENCES organizer_sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS passkey_challenges (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  origin TEXT NOT NULL,
  purpose TEXT NOT NULL,
  organizer_id TEXT,
  binding TEXT,
  user_handle TEXT,
  expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS passkey_challenges_expiry ON passkey_challenges(expires_at);

ALTER TABLE passkey_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE passkey_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE passkey_challenges ENABLE ROW LEVEL SECURITY;
