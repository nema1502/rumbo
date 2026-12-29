# Attendee data after an event

Rumbo can erase who came to an event, once some time has passed or when they ask for it. **It is off: today nothing erases itself, and there is no button to ask.** Erasing cannot be undone. [En castellano](#los-datos-de-quien-asistió).

## What it erases

| When | What goes |
|---|---|
| 7 days after the event | What the person does not eat |
| 90 days after | Their name and email, their character, their team, the name they chose for the screen, what the booths wrote about them, and the mark that says which pass paid each purchase at a booth |
| When the person asks, even before the event ends | All of that. If they registered with their account and do not use it for anything else, also its name, its character and its public profile |

The days count from the end of the event. If it has no end, from the moment its station codes expire (`stationCodesExpireAt`).

- **The community.** If the person let it write to them, it keeps their name and email until they ask to leave. The rest goes on time.
- **The certificate** stays valid without a name, unless the person chose to keep it there.
- **The team** goes with its last member. While somebody is left, it keeps its name.
- **The account** belongs to the person, and not to the event. After 90 days it is still there, with their name, and the pass still has its public key: whoever has the database can put them together. That is why a request also empties the account, unless it has another pass, or organizes or co-organizes an event.
- **An account that came later.** If the organizer added the person from a list, or they registered without an account, and they signed in afterwards, the database does not say that the account is theirs. A request empties it only if its public profile shows that event. If not, `--request` says so. Ask them to open My account, turn off their profile and go back to the character from their name. Their name stays, and somebody with the database has to erase it, with the account that they copy from `/admin`: `UPDATE organizers SET name = '' WHERE public_key = 'G…'`.
- **The public profile** stops showing an event that was erased because the person asked. After 90 days it still shows a badge that they picked, and they can take it out.

What stays: the totals of the panel and the report, what each booth sold, the pass without a name, its account, and what was done with it. Also the public record on Stellar, that nobody can erase, the files that somebody already downloaded, and the backups until they expire.

[A test](../app/tests/retencion-rastros.test.mjs) fills the database with a person who used everything, erases them, and looks for them in every table. It also fails if a new table points to people and nobody decided what to do with it.

## Nobody is erased without a notice

Before anything is erased, Rumbo writes to the organizer, so that they can download the spreadsheet. It waits at least 24 hours from the moment the mail service confirms that the notice went out. No confirmed notice, nothing is erased.

If the event has no owner, their address is not confirmed or the notice fails, that event waits. `--run` counts it once in `errores` and ends with code 1. Check who owns the event and their address before you try again.

## When a person asks

They can ask the organizer at any time. First make sure that it is them: the code of a pass says which one it is, and not who is asking. Then, from `app/`:

```bash
node scripts/retencion.mjs --request SLUG PASS_ID    # erase their data
node scripts/retencion.mjs --keep-name SLUG PASS_ID  # keep the name on their certificate
node scripts/retencion.mjs --hide-name SLUG PASS_ID  # take it off
```

If they ask before the event, their pass still opens the door, but it no longer collects the stamps of the booths, and it cannot buy at them.

## The same list, twice

If the organizer uploads the same list again, whoever was erased does not come back. For that the event keeps a mark of each address, made with a key of its own. It is a pseudonym and not anonymous: whoever has the key and an address can check if it was there. Do not export the marks, and do not compare them between events. If you restore a backup, bring back the keys and the marks together. Do not remove a mark while the event can still take a list.

## See what it would do

`node scripts/retencion.mjs --dry-run` counts what it would erase. It works while this is off, and it does not send, create or change anything. It needs migrations 046 and 047, and it does not open a PGlite folder, because opening it may write to it.

## Turn it on

1. Apply all the migrations. If one is missing, erasing fails whole and nothing changes. What was erased before 047 cannot be recognized in a list.
2. Take the samples and the rehearsals out of [the numbers](metrics.md#open-it). The first time something is erased, the number of people of each past day stays fixed.
3. Turn on Resend and Pollar's secret key, and see a real notice arrive ([#60](https://github.com/nema1502/rumbo/issues/60)).
4. Write down when each backup expires. [The manual](../app/MANUAL.md#borrado-y-copias-de-seguridad) says why, and what to do when you restore one.
5. Change `/privacidad` in the same deploy. Today it says that there is no limit. It has to tell the two dates, how to ask, the backups, the stamps of the booths and the purchases at them, and what stays of the account.
6. Look at `--dry-run`, and then set `RUMBO_RETENTION=enabled`. A server that stays on runs it every hour. On Vercel it never starts by itself: something outside has to run `node scripts/retencion.mjs --run` every hour, from `app/`.

Once somebody was erased, do not go back to a version from before this: it would show an internal mark as if it were their email.

## Los datos de quien asistió

Rumbo puede borrar quién fue a un evento, cuando pasa un tiempo o cuando la persona lo pide. **Está apagado: hoy nada se borra solo, y no hay ningún botón para pedirlo.** Lo que se borra no vuelve.

| Cuándo | Qué se va |
|---|---|
| A los 7 días del evento | Lo que la persona no come |
| A los 90 días | Su nombre y su correo, su personaje, su equipo, el nombre que eligió para la pantalla, lo que anotaron de ella los stands y la marca que dice qué credencial pagó cada compra en un stand |
| Cuando la persona lo pide, también antes de que termine el evento | Todo eso. Si se inscribió con su cuenta y no la usa para nada más, también el nombre de la cuenta, su personaje y su perfil público |

Los días cuentan desde que termina el evento. Si no tiene hora de final, desde que vencen los códigos de sus puestos.

- **La comunidad.** Si la persona la dejó escribirle, conserva su nombre y su correo hasta que pida salir. Lo demás se va a tiempo.
- **El certificado** sigue valiendo sin el nombre, salvo que la persona haya elegido dejarlo.
- **El equipo** se va con su último integrante. Mientras quede alguien, conserva su nombre.
- **La cuenta** es de la persona, y no del evento. A los 90 días sigue ahí, con su nombre, y la credencial conserva su clave pública: quien tenga la base las puede juntar. Por eso un pedido también vacía la cuenta, salvo que tenga otra credencial, o que organice o coorganice un evento.
- **Una cuenta que llegó después.** Si a la persona la sumó quien organiza con una lista, o se inscribió sin cuenta, y después entró con la suya, la base no dice que esa cuenta es de ella. Un pedido la vacía solo si su perfil público muestra ese evento. Si no, `--request` lo avisa. Pedile que en Mi cuenta apague su perfil y vuelva al personaje de su nombre. Queda el nombre, y lo tiene que borrar alguien con la base, con la cuenta que esa persona copia de `/admin`: `UPDATE organizers SET name = '' WHERE public_key = 'G…'`.
- **El perfil público** deja de mostrar un evento que se borró porque la persona lo pidió. A los 90 días todavía muestra la insignia que ella eligió, y la puede sacar.

Quedan los totales del panel y del informe, lo que vendió cada stand, la credencial sin nombre, su cuenta y lo que se hizo con ella. También el registro público de Stellar, que nadie puede borrar, los archivos que alguien ya bajó y las copias de seguridad hasta que vencen.

**Nadie se borra sin un aviso.** Antes, Rumbo le escribe a quien organiza para que baje la planilla, y espera al menos 24 horas desde que el servicio de correo confirma que el aviso salió. Sin esa confirmación no se borra nada. Si el evento no tiene dueña, su correo no está confirmado o el aviso falla, ese evento espera y `--run` termina con código 1.

**Cuando una persona lo pide.** Se lo puede pedir a quien organiza en cualquier momento. Primero comprobá que es ella: el código de la credencial dice cuál es, y no quién pregunta. Después, los comandos de arriba. Si lo pide antes del evento, su credencial abre la puerta igual, pero ya no junta los sellos de los stands ni compra en ellos.

**La misma lista, dos veces.** Si quien organiza sube otra vez la lista, a quien se borró no lo trae de vuelta. Para eso el evento guarda una marca de cada correo, hecha con una clave suya. No es anónima: quien tenga la clave y un correo puede comprobar si estaba. Si restaurás una copia, traé juntas las claves y las marcas.

**Para prenderlo:** los seis pasos de arriba, en orden. Antes de cargar `RUMBO_RETENTION=enabled`, mirá qué haría con `node scripts/retencion.mjs --dry-run`, que no manda, no crea ni cambia nada. Cuando ya se borró a alguien, no vuelvas a una versión de antes de esto.
