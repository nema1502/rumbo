ALTER TABLE events ADD COLUMN counts_in_metrics INTEGER NOT NULL DEFAULT 1 CHECK (counts_in_metrics IN (0, 1));
