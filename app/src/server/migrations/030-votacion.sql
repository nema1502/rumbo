-- Las votaciones del evento (src/server/voto): la pregunta, las opciones y el contrato donde se cuentan los votos.
-- Quién se anotó y los votos no se guardan acá, ni siquiera cuántos van: viven en el contrato, y de ahí se leen.
CREATE TABLE IF NOT EXISTS ballots (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  contract_id TEXT NOT NULL UNIQUE,
  question TEXT NOT NULL,
  -- Los nombres de las opciones, en el orden de sus números en el contrato (desde 0).
  options_json TEXT NOT NULL,
  min_enrolled INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at TEXT NOT NULL,
  closed_at TEXT,
  deploy_tx TEXT
);
CREATE INDEX IF NOT EXISTS ballots_event ON ballots(event_id, created_at);
