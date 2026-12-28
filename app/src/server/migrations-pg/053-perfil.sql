-- Solo existe una fila si la persona publicó. Al apagar se borran también
-- el enlace y las selecciones. El contenido es JSON, sin copias de eventos.
CREATE TABLE IF NOT EXISTS profiles (
  organizer_id TEXT PRIMARY KEY NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
  public_id TEXT NOT NULL UNIQUE,
  content TEXT NOT NULL
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
