# La inscripción y la credencial

Lo que pasa entre la página pública del evento y la credencial con QR. Las pantallas viven en `src/app/e/[slug]` (el evento y la inscripción) y `src/app/p/[passId]` (la credencial); los componentes en `src/components/entry` (el evento, la inscripción y la espera), `src/components/pass` (la credencial, la llegada y el final) y `src/components/evento`; los textos en `src/i18n/escena.ts`, `src/i18n/pase.ts` y `src/i18n/evento.ts`.

## El recorrido

1. `/e/<evento>` es la isla del evento de borde a borde, con la gente que ya se inscribió y la luz de la hora, y un solo botón: el de la entrada gratis, si hay. Al deslizar: hasta cuándo es, lo que incluye, en dibujos, y las otras entradas, cada una con lo que trae solo ella.
2. `/e/<evento>/inscripcion?entrada=<id>` hace una pregunta por pantalla (`components/entry/questions.ts` dice cuáles): quién va, su correo y, si el evento da de comer, qué no come. Mientras la red confirma, la aguja busca y dice "Preparando tu lugar".
3. La acción del formulario (`inscripcion/actions.ts`) llama a `publicRegistration` (`inscripcion.ts`), la puerta pública: mira si el evento entra solo por lista (abajo) y, si no, sigue con `registerForEvent`, que crea o busca a la persona, le pide su cuenta al `AccountProvider`, llama a `register` (gratis) o a `buy` (paga: la plata sale de la cuenta de la persona y el servidor paga la comisión de red), guarda el pase, le da los beneficios de su entrada, crea la clave de acceso y prepara el correo con el enlace personal. El envío real está apagado por defecto. Si la dirección es nueva, el primer correo solo pide confirmarla. El nombre del evento aparece en `/confirmar` tras confirmar la dirección, si el pase todavía le corresponde.
4. De ahí se va derecho a la credencial. Con la clave correcta y sin baja, la hoja de la credencial permite "Copiar el enlace". `/e/<evento>/listo`, que antes era una pantalla en el medio, queda para quien guardó ese enlace.
5. `/p/<id>?k=<clave>` es la credencial: de noche, el QR adentro de la brújula y el nombre. El QR se renueva solo cada 20 segundos (lo arma el celular, sin red, con lo que la credencial recibe al abrirse: `QrRotante.tsx`). Cuando la puerta lo lee, amanece ([abajo](#la-llegada)). Al deslizar está lo demás, también de noche: su camino por los lugares del evento, lo que le toca, en dibujos y con su sello cuando lo retiró, los stands, el equipo, la insignia, guardarla en el celular y comprobarla. "Imprimir" baja un SVG (100 por 150 milímetros) con un QR fijo marcado como "Credencial impresa".

## La clave de acceso

El enlace personal lleva `k=<clave>`: un secreto al azar por pase (dieciséis bytes en base64url) guardado en la tabla `pass_access` (migración `002-acceso-credencial.sql`). No es la llave del QR y no sirve para entrar ni para canjear: solo abre la página (y con ella el servidor entrega lo que el celular necesita para armar el QR de ese pase y de ningún otro). Sin la clave correcta la credencial responde 404 sin decir si el pase existe. Si alguien vuelve a inscribirse con un correo que ya tiene credencial, puede pedir el reenvío, pero la pantalla no le muestra el enlace: así nadie abre la credencial de otra persona escribiendo su correo.

## El estado en la credencial

`credencial.ts` arma la vista desde el espejo de la base (pases, check-ins, canjes). Cuando la base dice que algo todavía no pasó, lo confirma con `status()` en la cadena, con un tope de cuatro segundos: si la red no contesta, vale el espejo. Los estados de cada beneficio: pendiente, canjeado, pagada (para retirar), para retirar, en el sorteo, ganado y entregado.

## La llegada

La credencial está de noche hasta que el servidor dice que la puerta la leyó. Entonces sale el día desde la brújula, el QR cae y es el puente por el que cruza la persona, y el número dice cuántas son con ella. A los cuatro segundos el QR vuelve solo a su lugar, porque adentro sirve en las mesas; un toque lo levanta o lo baja antes. En el evento de muestra se queda de puente, y se sigue con el botón.

- **El número** es cuántas credenciales del evento habían entrado hasta la suya, por la hora de `checked_in_at` (`llegada.ts`, `tests/credencial-llegada.test.mjs`). Sale de la lista de pases que la vista ya leía. Entre que la puerta la leyó y que la red lo confirma pasan unos segundos: ahí sale de la hora de la lectura, que es la que queda. Si una puerta sin señal sube tarde una lectura anterior, el de quien entró después sube uno.
- **Pasa una sola vez.** Al volver a abrir ya es de día. Si la puerta la leyó con la página cerrada, amanece igual al abrirla: con qué luz quedó lo guarda una cookie de esa credencial (`src/lib/luz-credencial.ts`), así la página sale del servidor con la luz que corresponde. En el evento de muestra guarda también qué luces del aro ya se vieron: en un navegador de una sola pestaña cada vuelta es abrirla de nuevo, y lo que pasó mientras tanto se prende a la vista.
- **Sin conexión no se adelanta:** la noche se queda hasta que el servidor lo confirme.
- **Las luces del aro** son lo que ya pasó: los cinco pasos en el evento de muestra, y los lugares que le tocan a esa entrada en los demás. Qué luz va prendida y cuál es el único botón lo decide `src/components/pass/day.ts`, sin dibujar nada (`tests/credencial-escena.test.mjs`); el orden de la llegada está en `useArrival.ts`, y el movimiento, en `pass.css`.
- **El final** (`src/components/pass/glow`) es la credencial encendida. Espera a que la persona la mire: el último paso se hace en otra página. La historia para compartir se arma en el celular, sin el QR ni nada que sirva para entrar: primero una imagen y, si el navegador sabe hacerlo, un video de seis segundos (`film.ts` hace los cuadros, `moments.ts` dice qué pasa en cada uno y `mp4.ts` los guarda). Lo que usa la placa de video se baja recién ahí. Si el celular no puede, sale la misma credencial, quieta y completa.

## El camino y las tapas

Al deslizar van los lugares del evento que le tocan a esa credencial, unidos por un sendero (`src/components/world/path`). Una parada se pinta cuando la mesa leyó el QR, no cuando la persona la toca. `stops.ts` decide qué paradas van, en qué orden y cuál sigue, sin dibujar nada (`tests/mundo-camino.test.mjs`). El camino no le pregunta nada nuevo al servidor: los canjes vienen con la consulta que la credencial ya hacía, con el lugar de cada uno (`place`), y las tarjetas de los stands, el equipo y la votación le cuentan lo suyo en la misma pantalla (`card-news.ts`). El voto es secreto: que esa persona votó lo sabe solo su navegador.

La isla de cada evento es también su tapa: en la lista, en su página y en la imagen que sale al compartir el enlace (`src/components/world/cover`, con los datos de `tapa.ts`). Muestra cuánta gente hay, nunca quién es. Es un dibujo, sin motor ni JavaScript, y si no se puede leer, todo lo demás sale igual.

## La API

| Ruta | Qué hace |
|---|---|
| `GET /api/evento/<slug>` | Lo público del evento, sus entradas con lo que incluye cada una y el catálogo de beneficios |
| `POST /api/evento/<slug>/inscripcion` | Inscribe o cobra, igual que el formulario. Cuerpo `{ ticketTypeId, name, email, lang? }`. Devuelve `201 { status: "created", passId, url, paid }` o `200 { status: "existing" }`; `400` campos, `402` sin pago, `404` evento o entrada, `403` el evento entra solo por lista, `409` sin lugares, `429` demasiados pedidos seguidos, `502` red |
| `GET /api/pase/<id>?k=<clave>` | La credencial como datos, con el QR fijo de la impresa (`qr`), lo que el celular necesita para armar el que rota (`live`), cuántas personas entraron y qué número fue la suya (`arrival`), y en qué lugar de la isla se busca cada canje (`place`) |
| `GET /api/pase/<id>/svg?k=<clave>[&lang=es\|en][&ver=1]` | La credencial para imprimir. Por defecto se descarga; con `ver=1` se muestra |

## Los eventos que entran solo por lista

Hay eventos cuya inscripción corre por fuera (otra plataforma, un formulario propio) y acá solo se importa la lista aprobada. En el panel del evento publicado, marcá **Editar el evento → Solo por lista** y guardá. La casilla se guarda en `events.list_only`. Si todavía falta la migración 043 en Postgres, se pueden crear y editar eventos normalmente, pero al intentar activar la casilla el panel responde `503 { error: "unavailable" }` sin guardar ningún cambio. Después de migrar se puede activar sin reiniciar. `por-lista.ts` también respeta `RUMBO_LIST_ONLY_EVENTS` para los eventos de antes: basta con una de las dos condiciones. Para esos eventos:

- No salen en el inicio, y su página muestra el afiche con una línea en lugar de las entradas: "La inscripción a este evento la lleva quien organiza". Se abre con su enlace y no se ofrece a los buscadores. `/e/<evento>/inscripcion` y `/e/<evento>/equipo` vuelven a esa página.
- Ninguna puerta pública inscribe: el formulario, el formulario con la cuenta propia y su paso de firma, el de equipos y la API (`403 { error: "list_only" }`, también en `.../inscripcion/firma`) contestan que no, sin guardar nada. Vale igual si se entra por una dirección vieja del evento: primero se resuelve el evento y después se mira su dirección de ahora.
- Lo que pide quien organiza sigue andando: importar la lista, "Agregar en la puerta", el panel, el escáner y las herramientas del asistente. Por eso el freno no vive en `registerForEvent`, que también usa la puerta, sino en `publicRegistration`, `publicCompletion` y `registerTeam`. Una ruta nueva que inscriba a pedido de la persona tiene que pasar por ahí (`tests/inscripcion-por-lista.test.mjs` lo comprueba).
- `GET /api/evento/<slug>` lo dice con `event.registration: "list_only"`.

Quien está en la lista y ya tiene su cuenta propia con ese correo no recibe la credencial por la importación (el servidor no firma por ella) y en estos eventos tampoco puede inscribirse sola: hay que importarla con otro correo.

## Correo y recordatorios

**Sin Resend, usá «Copiar el enlace» o descargá los enlaces del panel.** En desarrollo, `DevMailer` guarda archivos locales; en producción no manda nada.

Para activar el envío, primero se verifica el dominio propio en Resend (SPF y DKIM). En el servidor, configurá `RESEND_FROM` con una dirección simple de ese dominio, sin nombre de presentación, y `RESEND_API_KEY` con una clave de envío de Resend (`re_…`). Recién entonces elegí `RUMBO_MAILER=resend`. Sin los tres valores válidos no se intenta enviar. La validación local es de formato: no comprueba permisos ni dominio. El ensayo habitual queda en `RUMBO_MAILER=dev`, sin clave. Para verificar la confirmación y el enlace con tres direcciones nuevas de dos proveedores, seguí la [prueba de correo aislada](../../../../docs/rehearsal.md#prueba-de-correo-aislada).

Solo con Resend configurado aparece **Credenciales → Reenviar enlaces a quienes no entraron**. Cada clic intenta hasta diez envíos. Quienes ya recibieron su enlace para este evento hoy (UTC) pasan al final de la lista. El panel separa los enlaces enviados de los que quedan en espera (confirmación, tope o dirección excluida). Resend saltea `@example.com` sin gastar cupo ni detener la tanda. La aceptación del proveedor no garantiza que el correo llegue. Si hay error o pasan cinco segundos, se cuenta como fallo, sin reintento automático.

Los límites por día UTC son **3 intentos por dirección y 100 por evento**, incluidas las confirmaciones y los intentos fallidos. Una dirección nueva requiere dos envíos (confirmación y enlace): alcanzan para unas **50 personas nuevas por día** si no hay otros envíos. Los cupos se renuevan a las 00:00 UTC.

## Los frenos

Cada inscripción nueva crea una cuenta, la fondea, le abre la línea de confianza, le da saldo y manda una transacción, todo pagado por el servidor; con correos inventados, además, se llenaría el cupo. Por eso (`src/server/limites.ts`):

- **Por quién pide:** sesenta pedidos por IP en diez minutos (generoso para una fila que se inscribe en la puerta con el wifi del evento), y seiscientos en total. La IP es la que pone la plataforma, no la que dice el pedido (ver `RUMBO_TRUSTED_IP_HEADER` en `.env.example`). Se cuentan todos los pedidos, con correo nuevo o conocido, y el freno responde igual para los dos: `429 { error: "too_many" }`.
- **Por correo:** a quien ya tenía su credencial se le permite como máximo un intento de reenvío cada diez minutos por evento, se pida desde donde se pida. El enlace requiere una dirección confirmada y está sujeto además a los topes diarios de correo. La respuesta es la misma, se mande o no.

## Probarlo

```bash
node scripts/inscribir-prueba.mjs           # inscripción gratis contra la red de prueba, con todas las comprobaciones
node scripts/inscribir-prueba.mjs --pago    # entrada paga: buy con el USDC de prueba de la cuenta de la persona
node scripts/inscribir-prueba.mjs --api http://localhost:3000   # lo mismo por la API de un servidor levantado
```

El script inscribe a una persona de prueba, lee `status()` en la cadena, verifica la firma de los dos QR (el impreso, y el del celular con su ventana de tiempo) y la clave de acceso, arma el SVG (queda en `data/`) y comprueba que inscribirse otra vez con el mismo correo no crea otro pase.

## Freno contra bots (opcional)

Para activarlo, creá un widget de Turnstile en Cloudflare para los dominios del evento y configurá **las dos** variables del servidor: `TURNSTILE_SITE_KEY` (pública) y `TURNSTILE_SECRET_KEY` (secreta, nunca con prefijo `NEXT_PUBLIC_`). Reiniciá el despliegue. Si falta cualquiera, no se carga el cuadro ni se pide la prueba. Antes de activarlo, hacé una inscripción completa en un navegador con las claves de prueba de Cloudflare. Comprobá que el script y el marco de `https://challenges.cloudflare.com` carguen desde la primera pregunta y que al tocar «Voy» se envíe el comprobante.

Se verifica una vez por inscripción pública (una por equipo). En los POST de inscripción, incluido `/pollar`, mandá `turnstileToken` en el JSON. Dura cinco minutos y se usa una sola vez: cada reintento necesita otro, también al aceptar USDC. La firma final no lo pide. Si enviás un comprobante inválido (incluso vacío), devuelve 403 `turnstile` sin crear cuenta. No afecta la importación ni el alta en la puerta.

Si no carga el cuadro, omití `turnstileToken`. Con Turnstile activo se admiten **15 intentos sin comprobante por conexión en diez minutos**. Es un cuarto de los 60 habituales: frena las altas automáticas sin dejar afuera a todo un grupo que comparte wifi. Cada integrante cuenta antes de guardar el equipo. Al superar el tope se rechaza el pedido entero con 429 `turnstile_limit`. Los topes normales siguen vigentes para todos.

Para ajustarlo, configurá `TURNSTILE_UNVERIFIED_LIMIT` y reiniciá el despliegue. Acepta enteros del 1 al 59; si falta o no vale, se usan 15.

**Si Cloudflare se cae, la fila sigue.** Cuando llega un comprobante y Siteverify no contesta en cuatro segundos, o devuelve 5xx, la inscripción pasa con los topes normales. Mientras dura la caída, un bot podría pasar con un comprobante inventado, y lo frenan esos mismos topes.

## Lo que falta

- El SVG se descarga; la versión en PDF (con `resvg`) todavía no está.
- Que la respuesta no diga si el correo ya estaba inscripto: hoy una inscripción nueva muestra el enlace en pantalla y una conocida no (y tarda distinto, porque la nueva pasa por la red). Igualarlas pide decidir el recorrido, por ejemplo confirmar siempre por correo antes de mostrar la credencial.
