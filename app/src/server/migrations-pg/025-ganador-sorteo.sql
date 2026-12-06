-- Quién ganó el sorteo (migrations/025-ganador-sorteo.sql): el premio queda en pass_benefits con origen 'raffle';
-- acá se guarda el enlace al comprobante, que el informe muestra. Una fila por premio y credencial.
CREATE TABLE IF NOT EXISTS raffle_winners (
  benefit_id text NOT NULL REFERENCES benefits(id) ON DELETE CASCADE,
  pass_id text NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  proof_url text NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (benefit_id, pass_id)
);
CREATE INDEX IF NOT EXISTS raffle_winners_event ON raffle_winners(event_id, created_at);
-- Como todas las tablas (011-acceso-por-fila.sql): por la API de Supabase no se lee nada.
ALTER TABLE raffle_winners ENABLE ROW LEVEL SECURITY;
