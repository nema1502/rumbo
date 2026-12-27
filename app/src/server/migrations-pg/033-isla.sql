-- La isla de cada evento: cómo se ve, lo que se elige al armarla y el borrador no guarda, y el logo de su bandera
-- (migrations/033-isla.sql dice qué es cada columna).
CREATE TABLE IF NOT EXISTS event_worlds (
  event_id text PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  theme text NOT NULL,
  accent text NOT NULL,
  emblem text NOT NULL,
  booths integer,
  vote_topic text,
  per_person_cents integer,
  booths_created_at timestamptz,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS event_logos (
  event_id text PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  id text NOT NULL UNIQUE,
  type text NOT NULL CHECK (type IN ('png', 'jpg', 'webp')),
  bytes bytea NOT NULL,
  created_at timestamptz NOT NULL
);

-- Como todas las tablas (011-acceso-por-fila.sql): por la API de Supabase no se lee nada.
ALTER TABLE event_worlds ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_logos ENABLE ROW LEVEL SECURITY;
