-- Nunca guardamos el destinatario ni los datos originales en el registro de avisos.
CREATE TABLE IF NOT EXISTS retention_notices (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  phase TEXT NOT NULL CHECK (phase IN ('dieta', 'datos', 'solicitud')),
  due_at TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  claimed_at TEXT NOT NULL,
  sent_at TEXT,
  PRIMARY KEY (event_id, phase, due_at, owner_id)
);

-- Solo para deduplicar listas del mismo evento, sin enlazar al pase ni a la persona.
CREATE TABLE IF NOT EXISTS retention_list_tags (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY (event_id, tag)
);
ALTER TABLE retention_list_tags ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS retention_pass (
  pass_id TEXT PRIMARY KEY REFERENCES passes(id) ON DELETE CASCADE,
  requested_at TEXT,
  keep_name BOOLEAN NOT NULL DEFAULT FALSE,
  certificate_name TEXT,
  erased_at TEXT,
  diet_at TEXT,
  CHECK (keep_name OR certificate_name IS NULL)
);

ALTER TABLE retention_pass ENABLE ROW LEVEL SECURITY;
ALTER TABLE retention_notices ENABLE ROW LEVEL SECURITY;
