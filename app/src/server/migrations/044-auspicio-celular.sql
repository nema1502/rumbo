-- Quien auspicia con la llave en su celular (src/server/presencia/celular). El servidor guarda qué se le dio a firmar y qué se mandó,
-- para seguir donde quedó, y nunca su llave. Sin estas tablas no hay nada de eso, y lo demás anda igual.

-- game: alguien que juega en /auspiciar, en el evento de práctica. event: quien auspicia un evento de verdad, con el enlace que le
-- mandó quien organiza. Los montos, en la unidad mínima del activo.
CREATE TABLE IF NOT EXISTS phone_sponsors (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('game', 'event')),
  -- El secreto del enlace. Solo en 'event'.
  token TEXT UNIQUE,
  -- La cuenta que nació en su celular. Nulo hasta que un celular toma el enlace.
  account TEXT,
  -- La llave con la que ese celular lee a la gente. Solo en 'game'.
  reader_key TEXT,
  per_person INTEGER NOT NULL,
  max_people INTEGER NOT NULL,
  advance INTEGER NOT NULL,
  -- Lo que fue contestando la red. Con pool_id, la plata está en el contrato.
  station INTEGER,
  pool_id INTEGER,
  -- Lo que ya cobró quien organiza y lo que volvió al terminar. Solo en 'game': en un evento de verdad se lee de la red.
  paid INTEGER NOT NULL DEFAULT 0,
  refunded INTEGER,
  created_at TEXT NOT NULL,
  opened_at TEXT,
  closed_at TEXT
);
-- Un juego a la vez por cuenta, y quien auspicia de verdad, uno por evento.
CREATE UNIQUE INDEX IF NOT EXISTS phone_sponsors_playing ON phone_sponsors(event_id, account) WHERE kind = 'game' AND closed_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS phone_sponsors_event ON phone_sponsors(event_id) WHERE kind = 'event';
CREATE INDEX IF NOT EXISTS phone_sponsors_since ON phone_sponsors(kind, created_at);

-- Cada paso: lo que se le dio a firmar y la transacción que se mandó, anotada antes de mandarla.
CREATE TABLE IF NOT EXISTS phone_sponsor_steps (
  sponsor_id TEXT NOT NULL REFERENCES phone_sponsors(id) ON DELETE CASCADE,
  step TEXT NOT NULL,
  request_json TEXT,
  tx_hash TEXT,
  sent_at TEXT,
  done_at TEXT,
  PRIMARY KEY (sponsor_id, step)
);

-- La gente que leyó quien juega. Es inventada, y por eso va aparte de presences.
CREATE TABLE IF NOT EXISTS phone_sponsor_visits (
  sponsor_id TEXT NOT NULL REFERENCES phone_sponsors(id) ON DELETE CASCADE,
  person INTEGER NOT NULL,
  reading_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'counted', 'invalid')),
  code INTEGER,
  tx_hash TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (sponsor_id, person)
);

-- El evento de práctica: el que usan los juegos.
ALTER TABLE event_gates ADD COLUMN practice INTEGER NOT NULL DEFAULT 0;

-- El pozo de un evento puede ser de quien auspicia con su celular: sin sponsor_secret, el servidor no tiene esa llave. SQLite no deja
-- quitar un NOT NULL, así que la tabla se arma de nuevo con lo que tenía.
CREATE TABLE event_pools_044 (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  sponsor_account TEXT NOT NULL,
  sponsor_secret TEXT,
  per_person INTEGER NOT NULL,
  max_people INTEGER NOT NULL,
  advance INTEGER NOT NULL,
  station INTEGER,
  open_tx TEXT,
  pool_id INTEGER,
  paid_tx TEXT,
  created_at TEXT NOT NULL
);
INSERT INTO event_pools_044 SELECT event_id, sponsor_account, sponsor_secret, per_person, max_people, advance, station, open_tx, pool_id, paid_tx, created_at FROM event_pools;
DROP TABLE event_pools;
ALTER TABLE event_pools_044 RENAME TO event_pools;
