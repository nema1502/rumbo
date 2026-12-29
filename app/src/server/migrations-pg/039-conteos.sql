CREATE TABLE metric_counts (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  page TEXT NOT NULL,
  event_id TEXT NOT NULL,
  total INTEGER NOT NULL,
  PRIMARY KEY (day, kind, page, event_id)
);
ALTER TABLE metric_counts ENABLE ROW LEVEL SECURITY;

CREATE TABLE metric_budget (
  day TEXT PRIMARY KEY NOT NULL,
  used INTEGER NOT NULL
);
ALTER TABLE metric_budget ENABLE ROW LEVEL SECURITY;
