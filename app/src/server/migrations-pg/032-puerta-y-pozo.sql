-- La puerta de dos firmas de un evento y el pozo de quien auspicia (migrations/032-puerta-y-pozo.sql dice qué es cada
-- tabla). La llave de la cuenta de quien auspicia va cifrada, como la de dev_accounts.
CREATE TABLE IF NOT EXISTS pool_contracts (
  operator text NOT NULL,
  asset text NOT NULL,
  pool_wasm text NOT NULL,
  gate_wasm text NOT NULL,
  contract_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (operator, asset, pool_wasm, gate_wasm)
);

CREATE TABLE IF NOT EXISTS event_gates (
  event_id text PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  contract_id text UNIQUE,
  pool_contract text,
  closes_at timestamptz,
  auto_authorize boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS gate_passes (
  contract_id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS gate_passes_event ON gate_passes(event_id);

CREATE TABLE IF NOT EXISTS event_pools (
  event_id text PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  sponsor_account text NOT NULL,
  sponsor_secret bytea NOT NULL,
  per_person bigint NOT NULL,
  max_people integer NOT NULL,
  advance bigint NOT NULL,
  station bigint,
  open_tx text,
  pool_id bigint,
  paid_tx text,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS scanner_keys (
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  public_key text NOT NULL,
  scanner_id text NOT NULL,
  first_seen_at timestamptz NOT NULL,
  valid_from timestamptz,
  valid_until timestamptz,
  tx_hash text,
  PRIMARY KEY (event_id, public_key)
);

CREATE TABLE IF NOT EXISTS phone_keys (
  pass_id text NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  public_key text NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (pass_id, public_key)
);

CREATE TABLE IF NOT EXISTS presences (
  client_id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pass_id text NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  scanner_key text NOT NULL,
  reading_json jsonb NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'counted', 'invalid')),
  code integer,
  tx_hash text,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS presences_event ON presences(event_id, status, created_at);

-- Como todas las tablas (011-acceso-por-fila.sql): por la API de Supabase no se lee nada.
ALTER TABLE pool_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_gates ENABLE ROW LEVEL SECURITY;
ALTER TABLE gate_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE scanner_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE phone_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE presences ENABLE ROW LEVEL SECURITY;
