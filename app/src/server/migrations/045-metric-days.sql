-- Solo totales globales. La marca no enlaza los pases separados por el borrado.
CREATE TABLE metric_days (
  day TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric = 'people'),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (day, metric)
);
ALTER TABLE passes ADD COLUMN metric_returning INTEGER NOT NULL DEFAULT 0 CHECK (metric_returning IN (0, 1));
