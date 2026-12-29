-- En despliegues anteriores un tipo desconocido abre la puerta. En cambio, un
-- beneficio sin benefit_id no abre nada. Así también compartimos la PK de códigos.
ALTER TABLE station_codes ADD COLUMN mesa_key TEXT
  CHECK (mesa_key IS NULL OR (kind = 'benefit' AND benefit_id IS NULL AND stand_id IS NULL));
CREATE UNIQUE INDEX station_codes_mesa ON station_codes(event_id, mesa_key) WHERE mesa_key IS NOT NULL;
