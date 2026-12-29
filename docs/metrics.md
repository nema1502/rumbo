# Rumbo in numbers

`/metricas` is one page with the totals of all of Rumbo, day by day: how many people opened an event, signed up and came in. It is for the people who make Rumbo, and it has no names, no emails and nothing about one person. [En castellano](#rumbo-en-números).

## Open it

1. Apply migrations 038 and 039: from `app/`, `pnpm db:migrate`.
2. Take out the events that are not real. The samples that were there before the migration count until you do:

```bash
node scripts/metricas-muestras.mjs             # lists the events that count, and changes nothing
node scripts/metricas-muestras.mjs --aplicar   # takes out the ones that nobody made with an account, with the pages that were counted for them
```

   It uses the database in `DATABASE_URL`, like `pnpm db:migrate`, and its first line says which one. If one of those events is real, keep it with `--menos=its-address`. A rehearsal that the team made with its own account, or an event that never happened, is listed apart and counts until you name it: `--tambien=its-address`. The samples you make from now on never count.

3. Set `RUMBO_TEAM_ACCOUNTS` on the server: the public Stellar accounts of the team, separated by commas. Pollar has to be on, because you open the page signed in with one of those accounts.

Everybody else gets a 404. So does the team if the list is empty or has an entry that is not an account, and the server log says why. To take someone out, remove their account. This does not open anybody's event panel or guest list.

## What each number counts

| Number | It counts |
|---|---|
| Pages opened | Each time somebody opens the front page, an event, its sign-up, a pass, a panel, a certificate, the scanner or the live screen |
| Distinct browsers | The browsers that came that day. The same person with a phone and a computer is two, and days cannot be added up |
| Sign-ins with an account | Each time somebody signs in with Google or with their email, to attend or to organize |
| New accounts | Whoever signed in for the first time, also the ones who only attend |
| Created their first event | The accounts that made their first event on those days, even as a draft |
| Events created | Published or not |
| Registrations | The passes that were issued: on the web or at the door, or from a list |
| Door check-ins | The people who came in |
| Events that raffled a prize | The ones with at least one winner written down |

A pass that is revoked before its owner comes in does not count. If it is revoked after, it does: that person was there.

`?dias=7`, `30` or `90` compares those days, today included, with the same number of days before. Days change at midnight in Bolivia. When a number is not known it says "no data", never zero: the pages are not known for a period that starts before they were first counted.

`GET /api/metricas` has the numbers of today, and `/api/metricas?formato=csv&dias=7` the attendance of the events that ended in those days. A draft goes without its name.

## Counting pages without knowing who came

`POST /api/contar` takes the kind of page, the event, and if that browser had come before. It does not take the address, the code of a pass or who is asking, and what stays is one total per day.

- The browser keeps the date of its last visit and does not send it. The scanner and the live screen count once per tab.
- Whoever asks not to be tracked is not counted (Do Not Track and Global Privacy Control), and neither are the robots that say so.
- Only the front page that comes with the app counts, not the separate site.
- **It is a hint, not proof.** Anybody can send made-up counts. Each server takes up to 60 a minute from one connection, and all together up to 250,000 a day.
- **Nobody waits for it.** Each server counts two at a time and skips the rest, so a full room that opens the event at once does not slow down anybody's pass. If the database does not answer, the page is the same.

What people are told about this is in [`/privacidad`](https://rumbo-eventos.vercel.app/privacidad?lang=en).

## Rumbo en números

`/metricas` es una página con los totales de todo Rumbo, día por día: cuánta gente abrió un evento, se inscribió y entró. Es para quienes hacen Rumbo, y no tiene nombres, ni correos, ni nada de una persona.

**Para abrirla:**

1. Aplicá las migraciones 038 y 039: desde `app/`, `pnpm db:migrate`.
2. Sacá los eventos que no son de verdad. Las muestras que ya estaban antes de la migración cuentan hasta que lo hagas. `node scripts/metricas-muestras.mjs` muestra los eventos que cuentan, y no cambia nada. Con `--aplicar` saca los que nadie creó con una cuenta, con las páginas que se les habían contado. Usa la base de `DATABASE_URL`, como `pnpm db:migrate`, y lo primero que dice es cuál. Si uno de esos es de verdad, dejalo con `--menos=su-direccion`. Un ensayo que el equipo hizo con su cuenta, o un evento que no se hizo, sale aparte en la lista y cuenta hasta que lo nombres: `--tambien=su-direccion`. Las muestras que hagas desde ahora nunca cuentan.
3. Cargá `RUMBO_TEAM_ACCOUNTS` en el servidor: las cuentas públicas de Stellar del equipo, separadas por coma. Hace falta Pollar, porque la página se abre con la sesión de una de esas cuentas.

A los demás les da 404. También al equipo, si la lista está vacía o tiene algo que no es una cuenta, y el registro del servidor dice por qué. Para sacar a alguien, sacá su cuenta. Esto no abre el panel ni la lista de ningún evento.

**Qué cuenta cada número:**

| Número | Qué cuenta |
|---|---|
| Páginas abiertas | Cada vez que alguien abre la portada, un evento, su inscripción, una credencial, un panel, un certificado, el escáner o la pantalla en vivo |
| Navegadores distintos | Los que vinieron ese día. La misma persona con un celular y una computadora son dos, y los días no se pueden sumar |
| Ingresos con cuenta | Cada vez que alguien entra con Google o con su correo, para asistir o para organizar |
| Cuentas nuevas | Quienes entraron por primera vez, también quienes solo asisten |
| Crearon su primer evento | Las cuentas que hicieron su primer evento en esos días, aunque sea un borrador |
| Eventos creados | Publicados o no |
| Inscripciones | Las credenciales que se emitieron: en la web o en la puerta, o con una lista |
| Entradas por la puerta | Las personas que entraron |
| Eventos que sortearon un premio | Los que tienen al menos un ganador anotado |

Una credencial que se da de baja antes de que su dueña entre no cuenta. Si se da de baja después, sí: esa persona estuvo.

`?dias=7`, `30` o `90` compara esos días, con hoy incluido, contra la misma cantidad de días anteriores. El día cambia a la medianoche de Bolivia. Lo que no se sabe dice «sin dato», nunca cero. `GET /api/metricas` tiene los números de hoy, y `/api/metricas?formato=csv&dias=7`, la asistencia de los eventos que terminaron en esos días. Un borrador va sin su nombre.

**Contar páginas sin saber quién vino.** `POST /api/contar` recibe el tipo de página, el evento y si ese navegador ya había venido. No recibe la dirección, ni el código de una credencial, ni quién pregunta, y lo que queda es un total por día. El navegador guarda la fecha de su última visita, y no la manda. No se cuenta a quien pide que no lo sigan (Do Not Track y Global Privacy Control) ni a los robots que lo dicen. Solo cuenta la portada que viene con la app, no el sitio aparte.

Es una pista, no una prueba: cualquiera puede mandar cuentas inventadas, hasta 60 por minuto desde una conexión en cada servidor y 250.000 por día entre todos. Y nadie espera por esto: cada servidor cuenta de a dos y deja pasar el resto, así una sala entera que abre el evento a la vez no demora la credencial de nadie.
