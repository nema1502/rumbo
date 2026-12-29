CREATE TABLE IF NOT EXISTS vouchers (
  token_hash text PRIMARY KEY,
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pass_id text NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  benefit_id text NOT NULL REFERENCES benefits(id) ON DELETE CASCADE,
  -- Borrar el stand no convierte su vale en uno del organizador ni libera el cupo para reemitirlo.
  stand_id text,
  ticket_type_id text NOT NULL,
  contract_id text NOT NULL,
  chain_index integer NOT NULL,
  claimed_at timestamptz,
  UNIQUE (benefit_id, pass_id)
);
ALTER TABLE vouchers ENABLE ROW LEVEL SECURITY;
