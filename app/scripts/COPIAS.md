# Copia y prueba de recuperación / Backup and recovery drill

## Castellano

Desde `app/`, hacé una copia **antes de cada migración** (usá la versión que tiene la base ahora) y **al cerrar cada evento**. Anotá aparte la revisión de Git para repetir la prueba con esas mismas migraciones. Probá que se pueda restaurar.

1. En una máquina privada generá una sola vez `RUMBO_BACKUP_KEY`: 32 bytes aleatorios en base64 estándar, por ejemplo con `openssl rand -base64 32` en una terminal sin registro. Guardala en un gestor de secretos, separada del archivo y de `RUMBO_DATA_KEY`. No reutilices la llave de la app. Para usar los secretos exportalos desde el gestor, no los escribas en comandos, en el repo ni en archivos `.env`. Los dos scripts de copia solo leen el entorno.
2. Exportá `RUMBO_BACKUP_KEY` y `DATABASE_URL` del origen (Postgres con lectura completa de las tablas y la secuencia, sin parámetros en la URL; TLS verificado para servidores remotos). No hace falta `RUMBO_DATA_KEY`: las llaves que la app cifró quedan cifradas. Para volver a usarlas con la app, conservá la llave original por separado.
3. Elegí una carpeta privada local, de tu usuario, fuera de repos, unidades compartidas y sincronización en la nube. El programa comprueba los permisos de la carpeta, no puede detectar si se sincroniza. Usá un nombre nuevo, sin datos personales. No pegues ni adjuntes el archivo o las llaves en ningún lado.

```sh
mkdir -m 700 "$HOME/copias-rumbo"   # solo la primera vez / first time only
pnpm db:copia "$HOME/copias-rumbo/cierre-01.rumbo"
unset DATABASE_URL
```

4. Para comprobarla sin escribir datos descifrados en disco, usá una máquina privada, sin otros usuarios conectados, con memoria suficiente y sin intercambio a disco ni registro de consultas. En otra terminal desde `app/` de la revisión guardada:

```sh
pnpm db:local -- --datos memoria
```

5. En la primera terminal, con `RUMBO_BACKUP_KEY` exportada, usá **solo la URL local recién impresa**. Nunca uses un túnel, un proxy ni un puerto reenviado. Verificá que el proceso sea el Postgres nuevo, sin otras conexiones. No arranques la app ni envíes correos. Al terminar, cerrá el servidor con Ctrl+C para descartar los datos.

```sh
read -r RUMBO_RESTORE_URL    # ingresá la URL local / enter the local URL
export RUMBO_RESTORE_URL
DATABASE_URL="$RUMBO_RESTORE_URL" pnpm db:migrate && \
  pnpm db:restaurar "$HOME/copias-rumbo/cierre-01.rumbo"
unset RUMBO_BACKUP_KEY RUMBO_RESTORE_URL
```

La copia es de datos, no de SQL ni de configuración. Usa una lectura consistente, AES-256-GCM y un archivo nuevo con permisos 600. Si falla, no uses el archivo; repetí con otro nombre. La restauración exige `127.0.0.1` o `localhost` (se conecta a `127.0.0.1`), sin parámetros, y nunca usa `DATABASE_URL`. Verifica la autenticidad, las migraciones, las columnas y que las tablas de Rumbo estén vacías. Carga todo en una transacción con claves foráneas activas y reajusta la secuencia. Ambos scripts procesan la copia entera en memoria. Al agregar tablas o secuencias, actualizá `scripts/lib/copia.mjs` y `tests/copia.test.mjs`.

La lista de tablas es explícita. Solo incluye `mail_recipients` y `mail_daily` si la revisión local contiene `src/server/migrations-pg/037-correo.sql`. La lista de migraciones aplicadas debe coincidir exactamente con los archivos de esa revisión.

## English

From `app/`, back up **before each migration** (use the version currently deployed) and **at the end of each event**. Record the Git revision separately and test recovery with that revision. Use the command blocks above in order.

1. On a private machine, generate `RUMBO_BACKUP_KEY` once: 32 random bytes in standard base64, e.g. `openssl rand -base64 32` in an unlogged terminal. Store it in a secret manager separately from the file and `RUMBO_DATA_KEY`. Never reuse the app key. Export secrets from the manager; keep them out of commands, the repo and `.env` files. Both backup tools read only the environment.
2. Export `RUMBO_BACKUP_KEY` and the source `DATABASE_URL` (full read access to the tables and sequence, no URL parameters; verified TLS for remote servers). App secrets stay encrypted. The tools do not need `RUMBO_DATA_KEY`; keep the original separately for future app use.
3. Use a new filename without personal data in a private local directory you own, outside repos, shared drives and cloud sync. The script checks permissions but cannot detect sync. Never paste or attach files or keys anywhere.
4. For recovery without plaintext on disk, use a private machine with no other users, ample memory, no swap or query logging. Start the in-memory database in a second terminal at the recorded revision.
5. In the first terminal with `RUMBO_BACKUP_KEY` exported, enter **only the freshly printed local URL**. No tunnels, proxies or forwarded ports. Check that this is your new Postgres with no other connections. Do not start the app or send mail. Stop the server with Ctrl+C afterwards to discard the data.

The explicit table list includes `mail_recipients` and `mail_daily` only when the local revision contains `src/server/migrations-pg/037-correo.sql`. Applied migrations must match that revision’s files exactly.

The backup contains data, not SQL or configuration. It uses a consistent snapshot, AES-256-GCM and a new mode-600 file. On failure discard the file and retry under another name. Restore requires `127.0.0.1` or `localhost` (pinned to `127.0.0.1`), no URL parameters, and never falls back to `DATABASE_URL`. It checks authenticity, migrations, columns and empty Rumbo tables. A single transaction loads the data with foreign keys enabled and resets the sequence. Both tools hold the whole backup in memory. Update `scripts/lib/copia.mjs` and `tests/copia.test.mjs` when adding tables or sequences.
