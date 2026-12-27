-- Los celulares (escáneres) de cada puesto, con su ficha de sesión anotada en la base. Ver migrations/021.
CREATE TABLE IF NOT EXISTS scanner_sessions (
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  code text NOT NULL,
  scanner_id text NOT NULL,
  first_seen_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  revoked_at timestamptz,
  PRIMARY KEY (event_id, code, scanner_id)
);
CREATE INDEX IF NOT EXISTS scanner_sessions_ultimo ON scanner_sessions(event_id, last_seen_at);

-- Como toda tabla nueva, con el acceso por fila prendido (011-acceso-por-fila.sql): por la API de Supabase nadie las lee ni las escribe.
ALTER TABLE scanner_sessions ENABLE ROW LEVEL SECURITY;
