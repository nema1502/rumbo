# El panel de quien organiza y el informe para quien auspicia

`/admin/<evento>` es el panel; `/admin/<evento>/informe`, el informe para imprimir. Lo que corre en el servidor está en `src/server/panel.ts` (los números, la clave, los códigos de puesto, el contraste con la cadena, el CSV) y `src/server/panel-sesion.ts` (la cookie); lo que se ve, en `src/components/panel/`; los textos, en `src/i18n/panel.ts`; las tablas propias, en `src/server/migrations/003-panel.sql`.

## Entrar

Cada evento tiene una clave de organizador, al azar, guardada en la base. Se entra con el enlace `/admin/<evento>?k=<clave>`: la ruta `/api/admin/<evento>/entrar` la comprueba, la deja en una cookie (`rumbo.panel.<evento>`, treinta días) y vuelve al panel con la dirección limpia. Sin cookie, el panel muestra la puerta con llave, donde se pega la clave. "Salir del panel" borra la cookie.

El enlace con la clave lo imprime `node scripts/panel-clave.mjs [slug]`, junto con los códigos de puesto.

Con Pollar prendido hay además la cuenta de organizador: en `/admin` se entra con Google o con el correo, y el panel de cada evento creado con esa cuenta entra con la sesión (`src/server/organizador.ts`; `panelAccess` en `panel-sesion.ts` acepta la clave o la sesión). La clave del evento sigue valiendo, para quien coorganiza (quien entró con la cuenta la pide en "Compartir el panel", que la arma recién ahí) y para el servidor MCP. Con Pollar, la puerta con llave ofrece primero "Entrar con mi cuenta", que después de entrar vuelve al panel, y la clave queda detrás de un toque. Está contado en [la guía de la app](../../../README.md), "La cuenta de organizador".

## Qué muestra

- **Cuatro contadores con su barra:** credenciales emitidas (sobre el cupo), quiénes entraron (sobre las emitidas), almuerzos canjeados y premios entregados (sobre los otorgados). Salen del espejo en la base y se vuelven a pedir cada cinco segundos (`GET /api/admin/<evento>`, JSON) mientras la pestaña está a la vista.
- **Verificar el registro del evento** (`POST /api/admin/<evento>/cadena`; en pantalla no se habla de la cadena, se dice el registro del evento): lee `info()` y `attendees()` de cada contrato del evento y `status()` de cada pase con cuenta, y compara. Lo que la cadena dice que pasó y acá faltaba se agrega (entradas, canjes, el número de pase, el estado); lo que acá figura y en la cadena no queda como "por sincronizar" si la cola del escáner todavía no lo mandó, o como diferencia para revisar si ya debería estar. Cada contraste queda guardado con lo que encontró.
- **Credenciales que Pollar no aceptó:** al publicar, a Pollar se le avisa del contrato de cada tipo de credencial (`src/server/pollar-politica.ts`), y cómo salió queda en `ticket_types.pollar_notice` (`migrations/023-aviso-pollar.sql`). Si no lo aceptó, publicar sigue igual, pero quien entra con Google o con su correo no puede inscribirse en ese tipo: el panel lo dice con sus nombres (sin hablar de contratos ni de Pollar) y "Reintentar" (`POST /api/admin/<evento>/pollar`, con el mismo acceso que el panel) vuelve a avisar.
- **Códigos de puesto:** uno para la puerta y uno por beneficio, de doce letras y números (`ABCD-EFGH-JKLM`). Con el suyo, cada voluntario abre el escáner (`/scan`), que lo resuelve con `resolveStationCode` y recibe la llave del evento. El botón copia las instrucciones listas para mandar. En cada puesto, el panel lista los celulares que se anotaron con su ficha (el id que el escáner se da solo y su última vista) y con "Sacar" deja fuera a uno solo: su ficha deja de valer en el acto (`POST /api/admin/<evento>/escaneres`) y los demás siguen, sin cambiar el código a todo el puesto. Si ese celular vuelve a abrir el puesto con el código, vuelve a estar dentro.
- **Pases:** nombre, entrada, estado (pendiente, con credencial, entró) y los canjes de cada uno, con buscador. La casilla de cada fila elige cuáles imprimir (`GET /api/admin/<evento>/credenciales?ids=`); la hoja sin `ids` las trae todas.
- **Dar un premio** (`POST /api/admin/<evento>/vales`, `src/server/vales.ts`): sale en la fila de quien puede recibir uno. Hace falta un premio sumado desde "Sumar un canje", tildando que es un premio, y que quede alguno. Se toca cuál y aparece un QR de un solo uso; la persona lo lee, lo confirma en `/vale` y lo retira en la mesa con su credencial. Si se cierra el QR se hace otro, y el de antes deja de servir. A un equipo entero se le da desde "Equipos", si alcanza para todas sus personas (`src/server/evento/equipo.ts`). La tarjeta del premio cuenta los que faltan dar: los dos la hacen bajar (`src/server/evento/premios.ts`).
- **Dobles, revisar:** las entradas y canjes que un escáner registró y ya estaban hechos.
- **Sorteo, anotar ganador** (`POST /api/admin/<evento>/sorteo`, `src/server/sorteo.ts`): si el evento tiene premio del sorteo, después de sortear sobre la lista que congeló la pantalla en vivo se anota el código de la credencial que salió y el enlace (https) al comprobante. Si el código está en la lista congelada, esa credencial recibe el premio con origen `raffle` (toma un lugar libre en el contrato de su tipo, como un premio sumado desde el panel) y la mesa de premios lo entrega una sola vez, como cualquier canje. El enlace queda en `raffle_winners` (migración 025) con la huella de esa lista (migración 042), y el informe lleva los dos. Con un ganador anotado, la lista ya no se abre ni se cambia: contesta 409. No se anotan más ganadores que el stock del premio (uno, si no tiene).
- **Lo que se hizo:** las últimas treinta acciones del panel (pedir un código de puesto nuevo, importar la lista, sumar, cambiar o borrar un stand, cambiar la clave del panel), con quién (la cuenta de organizador, o "con la clave", que es también como entra el servidor MCP) y cuándo. Las anota el servidor después de que la acción sale bien (`recordPanelAction` en `src/server/panel.ts`, tabla `event_actions` de `024-registro-evento.sql`), sin nombres ni correos de quienes asisten. Llega con el estado del panel, así que pide la misma entrada.
- **Exportar CSV** (`GET /api/admin/<evento>/csv`): pase, nombre, correo, entrada, estado y canjes, en el idioma de la cookie o de `?lang=`.
- **Exportar canjes** (`GET /api/admin/<evento>/canjes-csv`): una fila por canje que no sea doble, con canje, credencial, nombre, correo, hora en la zona del evento, mesa, cómo se leyó y transacción.

## El informe

`/admin/<evento>/informe` es para quien auspicia y no trae nombres ni correos: el beneficio principal ("Almuerzo: 38 de 50 canjeados"), credenciales emitidas, quiénes entraron, las entradas por tipo, los canjes por beneficio, los intentos repetidos rechazados y la hora de corte. "Imprimir" usa la hoja de impresión de `panel.css`: sin cabecera ni botones, en claro aunque el tema sea noche.

## Probarlo

```bash
pnpm seed && pnpm seed -- --demo        # el evento de muestra y una persona con cuenta en la red de prueba
node scripts/panel-pases-prueba.mjs     # doce personas de prueba: entradas, canjes, un premio y dos dobles
node scripts/panel-clave.mjs            # el enlace del panel y los códigos de puesto
node scripts/panel-pases-prueba.mjs --cadena   # hace entrar y canjear en el contrato a la persona de ejemplo, sin tocar el espejo
```

Con lo último, "Verificar el registro del evento" trae esa entrada y ese canje; la segunda vez dice que el panel coincide con el registro del evento.
