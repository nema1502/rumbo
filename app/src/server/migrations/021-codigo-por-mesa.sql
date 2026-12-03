-- Un código por mesa: los canjes que en el panel tienen la misma mesa (src/server/panel.ts) abren juntos el
-- escáner, y este elige qué se entrega ahora. Los códigos por beneficio ya emitidos quedan igual y siguen
-- valiendo solo para su canje. SQLite no cambia una restricción CHECK: se rehace la tabla con los mismos
-- datos (el patrón de 008-stands.sql).
CREATE TABLE station_codes_nueva (
  code TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('gate', 'benefit', 'stand', 'mesa') AND (kind = 'mesa') = (mesa IS NOT NULL)),
  benefit_id TEXT REFERENCES benefits(id) ON DELETE CASCADE,
  stand_id TEXT REFERENCES stands(id) ON DELETE CASCADE,
  mesa TEXT,
  created_at TEXT NOT NULL
);
INSERT INTO station_codes_nueva (code, event_id, kind, benefit_id, stand_id, mesa, created_at)
  SELECT code, event_id, kind, benefit_id, stand_id, NULL, created_at FROM station_codes;
DROP TABLE station_codes;
ALTER TABLE station_codes_nueva RENAME TO station_codes;
CREATE UNIQUE INDEX station_codes_gate ON station_codes(event_id) WHERE kind = 'gate';
CREATE UNIQUE INDEX station_codes_benefit ON station_codes(event_id, benefit_id) WHERE kind = 'benefit';
CREATE UNIQUE INDEX station_codes_stand ON station_codes(stand_id) WHERE kind = 'stand';
CREATE UNIQUE INDEX station_codes_mesa ON station_codes(event_id, mesa) WHERE kind = 'mesa';
