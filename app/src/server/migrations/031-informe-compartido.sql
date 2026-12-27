-- El enlace del informe para quien auspicia (src/server/informe/compartido.ts): uno por evento, que quien organiza
-- pide cuando quiere y puede cortar. Abre solo números, sin clave y sin cuenta. Sin fila, el informe no se comparte.
CREATE TABLE IF NOT EXISTS report_links (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
