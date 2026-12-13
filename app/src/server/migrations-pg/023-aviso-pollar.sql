-- Cómo salió el aviso a Pollar del contrato de cada tipo de credencial (migrations/023-aviso-pollar.sql): 'ok',
-- 'failed' o 'not_configured'. El panel lista los 'failed' y los reintenta.
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS pollar_notice text;
