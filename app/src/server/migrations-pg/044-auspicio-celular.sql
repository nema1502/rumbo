-- Quien auspicia con la llave en su celular (migrations/044-auspicio-celular.sql dice qué es cada tabla). Se puede desplegar antes de
-- aplicarla: hasta entonces no hay evento de práctica ni enlace para quien auspicia, y lo demás anda igual.
CREATE TABLE IF NOT EXISTS phone_sponsors (
  id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('game', 'event')),
  token text UNIQUE,
  account text,
  reader_key text,
  per_person bigint NOT NULL,
  max_people integer NOT NULL,
  advance bigint NOT NULL,
  station bigint,
  pool_id bigint,
  paid bigint NOT NULL DEFAULT 0,
  refunded bigint,
  created_at timestamptz NOT NULL,
  opened_at timestamptz,
  closed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS phone_sponsors_playing ON phone_sponsors(event_id, account) WHERE kind = 'game' AND closed_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS phone_sponsors_event ON phone_sponsors(event_id) WHERE kind = 'event';
CREATE INDEX IF NOT EXISTS phone_sponsors_since ON phone_sponsors(kind, created_at);

CREATE TABLE IF NOT EXISTS phone_sponsor_steps (
  sponsor_id text NOT NULL REFERENCES phone_sponsors(id) ON DELETE CASCADE,
  step text NOT NULL,
  request_json jsonb,
  tx_hash text,
  sent_at timestamptz,
  done_at timestamptz,
  PRIMARY KEY (sponsor_id, step)
);

CREATE TABLE IF NOT EXISTS phone_sponsor_visits (
  sponsor_id text NOT NULL REFERENCES phone_sponsors(id) ON DELETE CASCADE,
  person integer NOT NULL,
  reading_json jsonb NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'counted', 'invalid')),
  code integer,
  tx_hash text,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (sponsor_id, person)
);

ALTER TABLE event_gates ADD COLUMN IF NOT EXISTS practice boolean NOT NULL DEFAULT false;
-- Sin sponsor_secret, el pozo es de quien auspicia con su celular: el servidor no tiene esa llave.
ALTER TABLE event_pools ALTER COLUMN sponsor_secret DROP NOT NULL;

-- Como todas las tablas (011-acceso-por-fila.sql): por la API de Supabase no se lee nada.
ALTER TABLE phone_sponsors ENABLE ROW LEVEL SECURITY;
ALTER TABLE phone_sponsor_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE phone_sponsor_visits ENABLE ROW LEVEL SECURITY;
