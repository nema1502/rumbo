-- Solo en Postgres. La 011 cerró las tablas por la API de Supabase (la llave anon es pública); esta cierra las
-- funciones y las secuencias, las de hoy y las que agregue una migración futura: Supabase le da a anon y a
-- authenticated permiso sobre todo lo que se cree en public de ahora en más, y una función SECURITY DEFINER o
-- una secuencia nuevas quedarían abiertas sin que nadie lo decida. La app entra como dueña de todo y no la
-- alcanza; service_role (la llave de servicio, que nunca sale del servidor) conserva lo suyo.
--
-- Las funciones nacen ejecutables por PUBLIC (cualquier rol), y ese permiso viene de los privilegios por omisión
-- globales del rol que las crea: los que se fijan "IN SCHEMA public" se suman a los globales, no los reemplazan,
-- así que el de PUBLIC se quita sin IN SCHEMA. Desde acá, una función que cree este rol en cualquier esquema
-- solo la ejecuta quien reciba el permiso expresamente.
-- Vale para el esquema en el que corre la migración (ver la 011).
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
DO $$
DECLARE
  s text := current_schema();
  rol text;
BEGIN
  EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA %I FROM PUBLIC', s);
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC', s);
  -- Los roles de la API existen solo en Supabase (PGlite y un Postgres cualquiera no los tienen).
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol) THEN
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA %I FROM %I', s, rol);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA %I FROM %I', s, rol);
      EXECUTE format('ALTER DEFAULT PRIVILEGES REVOKE ALL ON FUNCTIONS FROM %I', rol);
      EXECUTE format('ALTER DEFAULT PRIVILEGES REVOKE ALL ON SEQUENCES FROM %I', rol);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON FUNCTIONS FROM %I', s, rol);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON SEQUENCES FROM %I', s, rol);
    END IF;
  END LOOP;
END $$;
