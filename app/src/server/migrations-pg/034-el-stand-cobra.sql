-- El stand cobra (migrations/034-el-stand-cobra.sql dice qué es cada tabla). La llave de la cuenta de cada stand va
-- cifrada, como la de dev_accounts.
CREATE TABLE IF NOT EXISTS stand_accounts (
  stand_id text PRIMARY KEY REFERENCES stands(id) ON DELETE CASCADE,
  public_key text NOT NULL UNIQUE,
  secret_key bytea NOT NULL,
  ready boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS stand_products (
  id text PRIMARY KEY,
  stand_id text NOT NULL REFERENCES stands(id) ON DELETE CASCADE,
  name text NOT NULL,
  cents integer NOT NULL CHECK (cents > 0),
  tone integer NOT NULL DEFAULT 0,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS stand_products_stand ON stand_products(stand_id, sort_order);

CREATE TABLE IF NOT EXISTS stand_charges (
  code text PRIMARY KEY,
  client_id text NOT NULL UNIQUE,
  stand_id text NOT NULL REFERENCES stands(id) ON DELETE CASCADE,
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  items_json jsonb NOT NULL,
  cents integer NOT NULL CHECK (cents > 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paying', 'paid', 'cancelled')),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  seen_at timestamptz,
  payer_pass_id text REFERENCES passes(id) ON DELETE SET NULL,
  tx_hash text UNIQUE,
  tx_xdr text,
  tx_built_at timestamptz,
  tx_expires_at timestamptz,
  paid_at timestamptz,
  CHECK (status NOT IN ('paying', 'paid') OR tx_hash IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS stand_charges_stand ON stand_charges(stand_id, status, paid_at);
CREATE INDEX IF NOT EXISTS stand_charges_event ON stand_charges(event_id, status);

-- Como todas las tablas (011-acceso-por-fila.sql): por la API de Supabase no se lee nada.
ALTER TABLE stand_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE stand_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE stand_charges ENABLE ROW LEVEL SECURITY;
