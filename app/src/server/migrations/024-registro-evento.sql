-- Lo que se hizo en cada evento (#63): pedir un código de puesto nuevo, importar la lista, cambiar un stand o la
-- clave del panel. Una fila por acción que salió bien, con qué pasó (action), cómo se entró al panel (via: 'organizer'
-- con la cuenta, 'key' con la clave) y, con la cuenta, cuál. Nada más: ni nombres ni correos de quienes asisten, ni
-- un texto libre donde pudieran ir. El id sube con cada fila, para ordenar las que caen en el mismo instante.
CREATE TABLE IF NOT EXISTS event_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  via TEXT NOT NULL,
  organizer_id TEXT REFERENCES organizers(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS event_actions_event ON event_actions(event_id, id);
