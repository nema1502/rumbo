-- Solo en Postgres. Supabase publica el esquema public por su API con las llaves anon y authenticated, y la
-- llave anon es pública. Rumbo no usa esa API: el servidor entra por el pooler como dueño de las tablas, y al
-- dueño no lo alcanzan estas reglas. Con el acceso por fila prendido y ninguna política, por la API nadie lee ni
-- escribe nada: ni nombres, ni correos, ni llaves. Una tabla nueva tiene que prenderlo en su propia migración.
-- Vale para el esquema en el que corre la migración (public en una base propia, u otro si la app vive en un
-- esquema aparte dentro del mismo Supabase): nunca toca tablas de otro esquema.
DO $$
DECLARE
  t text;
  s text := current_schema();
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = s LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', s, t);
  END LOOP;
  -- Los roles de la API existen solo en Supabase (PGlite y un Postgres cualquiera no los tienen).
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM anon', s);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON TABLES FROM anon', s);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM authenticated', s);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON TABLES FROM authenticated', s);
  END IF;
END $$;
