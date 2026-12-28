-- La insignia de haber estado (migrations/049-insignias.sql dice qué es cada tabla). Se puede desplegar antes de aplicarla: hasta entonces
-- no hay insignias, y lo demás anda igual.
CREATE TABLE IF NOT EXISTS badge_contracts (
  contract_id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pass_contract text NOT NULL,
  wasm text NOT NULL,
  created_at timestamptz NOT NULL,
  UNIQUE (pass_contract, wasm)
);

CREATE TABLE IF NOT EXISTS badges (
  pass_id text PRIMARY KEY REFERENCES passes(id) ON DELETE CASCADE,
  contract_id text NOT NULL REFERENCES badge_contracts(contract_id) ON DELETE CASCADE,
  number integer NOT NULL,
  tx_hash text,
  wallet text,
  wallet_tx text,
  moved_at timestamptz,
  created_at timestamptz NOT NULL,
  UNIQUE (contract_id, number)
);

-- Como todas las tablas (011-acceso-por-fila.sql): por la API de Supabase no se lee nada.
ALTER TABLE badge_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE badges ENABLE ROW LEVEL SECURITY;
