# A rehearsal Rumbo

A second Rumbo to rehearse an event, with its own database, that cannot touch the real one. [En castellano](#un-rumbo-de-ensayo).

Use a separate Vercel project and a separate, empty Postgres database. Do not copy settings, keys, data or backups from production, and use only made-up people, without real email. The permissions of the database are the real barrier. The app also checks where it is connecting, and stops if it is not the rehearsal.

## The database

1. Create roles and passwords only for the rehearsal, also for migrations and backups. They must have no access to production: not even to read, by an inherited grant, by switching roles or through a shared administrator. Check it in the permissions of the provider before you deploy.
2. Write down the destination from the provider's own page, not from `DATABASE_URL`, with the whole user name, including the project if the pooler adds it. Set these four together, in the rehearsal project and in every job that touches its database:

```text
RUMBO_ENSAYO=1
RUMBO_REPO=postgres
RUMBO_ENSAYO_DESTINO=role.project@example.invalid:6543/rehearsal
DATABASE_URL=postgres://role.project:PASSWORD@example.invalid:6543/rehearsal
```

This is only an example. Encode the password for a URL, write the port, and leave out parameters. The app needs its own `RUMBO_DATA_KEY`: 32 random bytes in base64.

3. From `app/`, run `pnpm db:migrate` with those variables. When one of the two rehearsal variables is set, the migration does not read the local env file.

If the settings are incomplete, or the destination is another one, nothing connects. `pnpm db:copia` checks it too, and `pnpm db:restaurar` does not run in a rehearsal. **Without the two rehearsal variables everything works as usual**, so never share settings with production.

## Before you open it

- **Vercel.** Connect `app/` to `main`. Set `NEXT_PUBLIC_BASE_URL` to the new address before you build. Previews must not have access to production either.
- **Testnet.** `STELLAR_NETWORK=testnet`, with accounts of its own for the sponsor, the gate, the issuer, the organizer and the treasury (`STELLAR_*_SECRET`), and its own channels and contracts. `RUMBO_DEPLOY_JSON` has to point to that deployment. A new `RUMBO_CREATE_KEY`, and `RUMBO_MAILER=dev`, without a Resend key.
- **Pollar.** Allow only the rehearsal address, with testnet keys of its own, and check its signing policy for the rehearsal contracts. See [the manual](../app/MANUAL.md).
- **Two separate databases.** From `app/`, `node --test tests/ensayo.test.mjs` creates a made-up event in each of two local databases, and checks that neither shows up in the other. Never test against production.

## Un Rumbo de ensayo

Un segundo Rumbo para ensayar un evento, con su propia base, que no puede tocar el de verdad.

Va en otro proyecto de Vercel y con otra base Postgres vacía. No copies configuración, claves, datos ni copias de producción, y usá solo personas inventadas, sin correo real. La barrera de verdad son los permisos de la base. La app además comprueba adónde se conecta, y se detiene si no es el ensayo.

1. Creá roles y claves solo para el ensayo, también para migrar y para las copias. No tienen que tener ningún acceso a producción: ni de lectura, ni heredado, ni cambiando de rol, ni con un administrador compartido. Comprobalo en los permisos del proveedor antes de desplegar.
2. Anotá el destino desde la página del proveedor, no desde `DATABASE_URL`, con el usuario entero, incluido el proyecto si el pooler lo agrega. Las cuatro variables de arriba van juntas, en el proyecto de ensayo y en cada trabajo que toque su base.
3. Desde `app/`, corré `pnpm db:migrate` con esas variables. Si está puesta una de las dos del ensayo, la migración no lee el archivo de entorno local.

Si falta algo o el destino es otro, no se conecta nada. `pnpm db:copia` también lo comprueba, y `pnpm db:restaurar` no corre en un ensayo. **Sin las dos variables del ensayo todo anda como siempre**: por eso nunca se comparte configuración con producción.
