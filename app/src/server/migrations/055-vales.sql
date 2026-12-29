CREATE TABLE IF NOT EXISTS vouchers (
  token_hash TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pass_id TEXT NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  benefit_id TEXT NOT NULL REFERENCES benefits(id) ON DELETE CASCADE,
  -- Borrar el stand no convierte su vale en uno del organizador ni libera el cupo para reemitirlo.
  stand_id TEXT,
  ticket_type_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  chain_index INTEGER NOT NULL,
  claimed_at TEXT,
  UNIQUE (benefit_id, pass_id)
);
