-- Solo para deduplicar listas del mismo evento, sin enlazar al pase ni a la persona.
CREATE TABLE IF NOT EXISTS retention_list_tags (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY (event_id, tag)
);
ALTER TABLE retention_list_tags ENABLE ROW LEVEL SECURITY;
