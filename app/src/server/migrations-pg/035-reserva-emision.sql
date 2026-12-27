-- La reserva comparte fila (y en Postgres la misma RLS) con el pase.
-- El destino fija contrato y cuenta; el identificador distingue reintentos tardíos.
-- La hora es la del último envío: pasados unos minutos, el que no entró ya no puede entrar y se manda de nuevo.
ALTER TABLE passes ADD COLUMN issue_target TEXT;
ALTER TABLE passes ADD COLUMN issue_id TEXT;
ALTER TABLE passes ADD COLUMN issue_reserved_at timestamptz;
