-- Solo totales globales. La marca no enlaza los pases separados por el borrado.
CREATE TABLE metric_days (
  day text NOT NULL,
  metric text NOT NULL,
  amount bigint NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (day, metric)
);
ALTER TABLE metric_days ENABLE ROW LEVEL SECURITY;
-- Índice de presencia para contar eventos distintos entre días, sin ganadores ni cantidades.
CREATE TABLE metric_raffle_days (
  day text NOT NULL,
  event_id text NOT NULL,
  PRIMARY KEY (day, event_id)
);
ALTER TABLE metric_raffle_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE passes ADD COLUMN metric_returning boolean NOT NULL DEFAULT false;
