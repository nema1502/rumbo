-- La isla de cada evento (src/server/world): cómo se ve, y lo que se elige al armarla y el borrador no guarda. Un evento
-- sin fila se ve como propone su plantilla. Qué mundos, colores y dibujos hay lo dice src/world/types.ts y lo cuida el
-- servidor: sumar uno no pide otra migración.
CREATE TABLE IF NOT EXISTS event_worlds (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  theme TEXT NOT NULL,
  accent TEXT NOT NULL,
  emblem TEXT NOT NULL,
  -- Lo que se hace recién con el evento publicado: cuántos stands, qué se vota y cuánto paga el auspicio por persona, en
  -- centavos. En NULL, ese lugar no está en la isla.
  booths INTEGER,
  vote_topic TEXT,
  per_person_cents INTEGER,
  -- Cuándo se crearon los stands. Pasa una sola vez: el que se saque después no vuelve.
  booths_created_at TEXT,
  updated_at TEXT NOT NULL
);

-- El logo de la bandera va aparte: quien lista eventos lee cómo se ve cada uno sin traerse las imágenes. El id sale de los
-- bytes y es el final de su dirección (/api/logo/<id>.png): un logo nuevo tiene otra, y el navegador puede guardar la suya.
CREATE TABLE IF NOT EXISTS event_logos (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  id TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('png', 'jpg', 'webp')),
  bytes BLOB NOT NULL,
  created_at TEXT NOT NULL
);
