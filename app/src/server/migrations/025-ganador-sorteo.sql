-- Quién ganó el sorteo (src/server/sorteo.ts): quien organiza anota desde el panel el código de la credencial que
-- salió y el enlace al comprobante del sorteo. El premio queda en pass_benefits con origen 'raffle'; acá se guarda
-- el enlace, que el informe muestra. Una fila por premio y credencial.
CREATE TABLE IF NOT EXISTS raffle_winners (
  benefit_id TEXT NOT NULL REFERENCES benefits(id) ON DELETE CASCADE,
  pass_id TEXT NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  -- El comprobante del sorteo: siempre https.
  proof_url TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (benefit_id, pass_id)
);
CREATE INDEX IF NOT EXISTS raffle_winners_event ON raffle_winners(event_id, created_at);
