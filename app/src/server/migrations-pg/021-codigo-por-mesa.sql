-- Un código por mesa: los canjes que en el panel tienen la misma mesa (migrations/021-codigo-por-mesa.sql)
-- abren juntos el escáner, y este elige qué se entrega ahora. Los códigos por beneficio ya emitidos quedan
-- intactos. En Postgres la restricción se cambia en el lugar (SQLite tuvo que rehacer la tabla).
ALTER TABLE station_codes ADD COLUMN IF NOT EXISTS mesa text;
ALTER TABLE station_codes DROP CONSTRAINT IF EXISTS station_codes_kind_check;
ALTER TABLE station_codes ADD CONSTRAINT station_codes_kind_check CHECK (kind IN ('gate', 'benefit', 'stand', 'mesa'));
-- Todo código de mesa lleva su mesa, y ningún otro la lleva (los dos dialectos la exigen igual vía CHECK).
ALTER TABLE station_codes ADD CONSTRAINT station_codes_mesa_check CHECK ((kind = 'mesa') = (mesa IS NOT NULL));
CREATE UNIQUE INDEX IF NOT EXISTS station_codes_mesa ON station_codes(event_id, mesa) WHERE kind = 'mesa';
