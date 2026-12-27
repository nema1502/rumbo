-- La reserva comparte fila (y en Postgres la misma RLS) con el pase.
-- El destino fija contrato y cuenta; el identificador distingue reintentos tardíos.
ALTER TABLE passes ADD COLUMN issue_target TEXT;
ALTER TABLE passes ADD COLUMN issue_id TEXT;
