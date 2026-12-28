-- Las cuentas de prueba ya creadas en la red que esperan a la próxima persona (src/server/cuentas-listas.ts). Cada una
-- está acá hasta que alguien se inscribe: ahí pasa a dev_accounts en la misma transacción. Solo red de prueba.
CREATE TABLE IF NOT EXISTS spare_accounts (
  public_key TEXT PRIMARY KEY,
  secret_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);
