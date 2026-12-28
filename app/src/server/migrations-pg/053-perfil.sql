-- Al apagar solo queda una generación aleatoria por cuenta. Descarta altas
-- pendientes sin conservar el enlace, el texto ni las selecciones.
CREATE TABLE IF NOT EXISTS profiles (
  organizer_id TEXT PRIMARY KEY NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
  generation TEXT NOT NULL,
  public_id TEXT UNIQUE,
  content TEXT,
  CHECK ((public_id IS NULL) = (content IS NULL))
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
