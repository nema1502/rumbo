-- Las votaciones del evento (migrations/030-votacion.sql): la pregunta, las opciones y el contrato donde se cuentan
-- los votos. Quién se anotó y los votos no se guardan acá: viven en el contrato.
CREATE TABLE IF NOT EXISTS ballots (
  id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  contract_id text NOT NULL UNIQUE,
  question text NOT NULL,
  options_json jsonb NOT NULL,
  min_enrolled integer NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at timestamptz NOT NULL,
  closed_at timestamptz,
  deploy_tx text
);
CREATE INDEX IF NOT EXISTS ballots_event ON ballots(event_id, created_at);
-- Como todas las tablas (011-acceso-por-fila.sql): por la API de Supabase no se lee nada.
ALTER TABLE ballots ENABLE ROW LEVEL SECURITY;
