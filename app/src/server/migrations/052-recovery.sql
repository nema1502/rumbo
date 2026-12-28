-- Independiente de mail_recipients: confirmar un pase nunca asocia una cuenta.
CREATE TABLE IF NOT EXISTS recovery_confirmations (
  organizer_id TEXT PRIMARY KEY REFERENCES organizers(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES organizer_sessions(id) ON DELETE CASCADE,
  recipient TEXT NOT NULL,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at BIGINT NOT NULL
);

-- Una dirección por cuenta y una cuenta por dirección. Solo cambia el pedido en curso.
CREATE TABLE IF NOT EXISTS recovery_accounts (
  organizer_id TEXT PRIMARY KEY REFERENCES organizers(id) ON DELETE CASCADE,
  recipient TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  link_hash TEXT UNIQUE,
  recovery_hash TEXT UNIQUE,
  ready_at BIGINT,
  expires_at BIGINT
);
