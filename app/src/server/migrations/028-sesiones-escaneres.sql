-- Los celulares (escáneres) de cada puesto, con su ficha de sesión anotada en la base: la ficha firmada
-- no se guarda en ningún lado, así que para sacar a un celular sin cambiar el código a todo el puesto
-- hace falta recordar quiénes están y a quién se sacó (src/server/sesion-escaner.ts). Cada fila es un
-- celular en un puesto, con la primera y la última vez que habló con el servidor, y la hora en que
-- quien organizó lo sacó (revoked_at): su ficha contesta 401 session_revoked y los demás celulares del
-- puesto siguen. Volver a abrir el puesto con el código vuelve a dejarlo dentro (el upsert borra la baja).
CREATE TABLE IF NOT EXISTS scanner_sessions (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  scanner_id TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  revoked_at TEXT,
  PRIMARY KEY (event_id, code, scanner_id)
);
CREATE INDEX IF NOT EXISTS scanner_sessions_ultimo ON scanner_sessions(event_id, last_seen_at);
