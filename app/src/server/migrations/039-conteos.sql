CREATE TABLE metric_counts (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  page TEXT NOT NULL,
  event_id TEXT NOT NULL,
  total INTEGER NOT NULL,
  PRIMARY KEY (day, kind, page, event_id)
);

CREATE TABLE metric_budget (
  day TEXT PRIMARY KEY NOT NULL,
  used INTEGER NOT NULL
);
