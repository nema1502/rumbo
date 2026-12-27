-- El enlace del informe para quien auspicia (migrations/031-informe-compartido.sql): uno por evento, que quien
-- organiza pide cuando quiere y puede cortar. Abre solo números, sin clave y sin cuenta.
CREATE TABLE IF NOT EXISTS report_links (
  event_id text PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL
);
-- Como todas las tablas (011-acceso-por-fila.sql): por la API de Supabase no se lee nada.
ALTER TABLE report_links ENABLE ROW LEVEL SECURITY;
