-- No se borra la fila: aun después del burn, el contrato reserva ese número para siempre.
-- NULL: no se pidió. Si se pierde la respuesta, se consulta la red antes de mostrarla otra vez.
ALTER TABLE badges ADD COLUMN burn_state TEXT CHECK (burn_state IN ('pending', 'burned'));
