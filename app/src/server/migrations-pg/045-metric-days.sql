-- Solo totales globales. La marca no enlaza los pases separados por el borrado.
CREATE TABLE metric_days (
  day text NOT NULL,
  metric text NOT NULL CHECK (metric = 'people'),
  amount bigint NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (day, metric)
);
ALTER TABLE metric_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE passes ADD COLUMN metric_returning boolean NOT NULL DEFAULT false;
