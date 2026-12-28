CREATE TABLE IF NOT EXISTS stellar_receipts (
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  tx_hash text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('issue', 'check_in', 'redeem')),
  ledger bigint NOT NULL CHECK (ledger > 0),
  created_at text NOT NULL,
  result text NOT NULL CHECK (result IN ('success', 'failed')),
  reset_at text,
  PRIMARY KEY (event_id, tx_hash, kind)
);
ALTER TABLE stellar_receipts ENABLE ROW LEVEL SECURITY;
