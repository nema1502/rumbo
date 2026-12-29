-- Los vales (src/server/vales.ts). Una fila por premio y credencial: hacer otro QR pisa al que nadie confirmó. No guarda ningún lugar:
-- el tope se mira al confirmar.
CREATE TABLE IF NOT EXISTS vouchers (
  token_hash text PRIMARY KEY,
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pass_id text NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  benefit_id text NOT NULL REFERENCES benefits(id) ON DELETE CASCADE,
  -- Sin referencia: si se borra el stand, su vale deja de servir, y no pasa a ser uno de quien organiza.
  stand_id text,
  ticket_type_id text NOT NULL,
  contract_id text NOT NULL,
  chain_index integer NOT NULL,
  claimed_at timestamptz,
  UNIQUE (benefit_id, pass_id)
);
ALTER TABLE vouchers ENABLE ROW LEVEL SECURITY;
