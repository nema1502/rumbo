CREATE TABLE IF NOT EXISTS stellar_receipts (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  tx_hash TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('issue', 'check_in', 'redeem')),
  ledger INTEGER NOT NULL CHECK (ledger > 0),
  created_at TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('success', 'failed')),
  reset_at TEXT,
  PRIMARY KEY (event_id, tx_hash, kind)
);
