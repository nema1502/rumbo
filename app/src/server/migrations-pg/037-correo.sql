-- Solo huellas: ni correo, ni ficha de confirmación, ni clave del pase.
CREATE TABLE IF NOT EXISTS mail_recipients (
  recipient text PRIMARY KEY,
  token_hash text UNIQUE,
  expires_at text,
  pass_id text,
  lang text
);

CREATE TABLE IF NOT EXISTS mail_daily (
  bucket text NOT NULL,
  day_utc text NOT NULL,
  attempts integer NOT NULL,
  PRIMARY KEY (bucket, day_utc)
);

ALTER TABLE mail_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE mail_daily ENABLE ROW LEVEL SECURITY;
