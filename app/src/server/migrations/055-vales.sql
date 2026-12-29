-- Los vales (src/server/vales.ts). Una fila por premio y credencial: hacer otro QR pisa al que nadie confirmó. No guarda ningún lugar:
-- el tope se mira al confirmar.
CREATE TABLE IF NOT EXISTS vouchers (
  token_hash TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pass_id TEXT NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  benefit_id TEXT NOT NULL REFERENCES benefits(id) ON DELETE CASCADE,
  -- Sin referencia: si se borra el stand, su vale deja de servir, y no pasa a ser uno de quien organiza.
  stand_id TEXT,
  ticket_type_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  chain_index INTEGER NOT NULL,
  claimed_at TEXT,
  UNIQUE (benefit_id, pass_id)
);
