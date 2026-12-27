-- Las cuentas de prueba ya creadas que esperan a la próxima persona (migrations/036-cuentas-de-repuesto.sql). La llave va
-- cifrada, como la de dev_accounts. Sin esta tabla la app anda igual: la cuenta de cada persona la crea friendbot.
CREATE TABLE IF NOT EXISTS spare_accounts (
  public_key text PRIMARY KEY,
  secret_key bytea NOT NULL,
  created_at timestamptz NOT NULL
);

-- Como todas las tablas (011-acceso-por-fila.sql): por la API de Supabase no se lee nada.
ALTER TABLE spare_accounts ENABLE ROW LEVEL SECURITY;
