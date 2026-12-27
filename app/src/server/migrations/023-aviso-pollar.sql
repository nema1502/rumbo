-- Cómo salió el aviso a Pollar del contrato de cada tipo de credencial (src/server/pollar-politica.ts, al publicar):
-- 'ok', 'failed' (Pollar no lo aceptó o no contestó) o 'not_configured' (sin la clave de Pollar, o en Solana). Con
-- 'failed', quien se inscribe con Google ve "Tu cuenta no autorizó la inscripción": el panel lo lista y lo reintenta.
-- Null: sin contrato, o de antes de esta columna. Cambiar el contrato del tipo la vuelve a null (repo.ts).
ALTER TABLE ticket_types ADD COLUMN pollar_notice TEXT;
