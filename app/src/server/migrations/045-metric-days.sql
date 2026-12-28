-- Solo totales globales. La marca no enlaza los pases separados por el borrado.
CREATE TABLE metric_days (
  day TEXT NOT NULL,
  metric TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (day, metric)
);
-- Índice de presencia para contar eventos distintos entre días, sin ganadores ni cantidades.
CREATE TABLE metric_raffle_days (
  day text NOT NULL,
  event_id text NOT NULL,
  PRIMARY KEY (day, event_id)
);
ALTER TABLE passes ADD COLUMN metric_returning INTEGER NOT NULL DEFAULT 0 CHECK (metric_returning IN (0, 1));
