ALTER TABLE events ADD COLUMN IF NOT EXISTS counts_in_metrics boolean NOT NULL DEFAULT true;
