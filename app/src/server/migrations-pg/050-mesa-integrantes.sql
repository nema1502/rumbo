-- IDs originales ordenados en JSON. mesa_key (048) sigue identificando y verificando el grupo.
ALTER TABLE station_codes ADD COLUMN mesa_ids TEXT;

-- Últimos permisos entregados a cada ficha, sin nombres, dietas ni la ficha misma.
CREATE TABLE mesa_snapshots (
  session_hash TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  grants_by_benefit TEXT NOT NULL
);
CREATE INDEX mesa_snapshots_expiry ON mesa_snapshots(expires_at);
ALTER TABLE mesa_snapshots ENABLE ROW LEVEL SECURITY;
