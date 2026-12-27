# El escáner del voluntario

La página `/scan`: el voluntario escribe el código de su puesto (la puerta, la mesa del almuerzo, el stand de la polera; quien organiza se lo manda desde el panel) y desde ahí lee credenciales con la cámara del celular. Cada lectura da uno de tres veredictos a pantalla entera: verde (entró, canjeado), amarillo (ya entró, ya canjeado, con la hora) y neutro (no corresponde, con el motivo). Funciona sin red una vez que el puesto se abrió con conexión, y se puede instalar en la pantalla de inicio.

Después de un veredicto verde o amarillo, la cámara ignora el mismo pase durante 15 segundos, aunque el QR haya rotado. «No corresponde» y la lectura escrita no activan ese filtro; tras «Entregar igual», el filtro corre desde el verde confirmado.

## Cómo decide sin red

Al abrir el puesto, con red, el escáner baja la foto del evento (`POST /api/scan/open`): su puesto, la clave pública del evento (la privada no sale del servidor) y cada pase activo con lo que ese puesto necesita para decidir: el nombre, quién es (jurado, mentoría...), si ya entró y, en una mesa, si trae el beneficio de esa mesa y si ya lo canjeó. La puerta no recibe beneficios ni canjes (ni quién ganó un sorteo), una mesa no recibe los canjes de las otras, y la dieta baja solo a una mesa de comida y solo de quien come ahí. Con eso decide solo:

1. Verifica la firma del QR (Ed25519, con WebCrypto o, si el navegador no lo sabe, `@noble/ed25519`; `src/lib/qr-verify.ts`). Si no cierra, no corresponde: la credencial no es de este evento. El QR del celular rota cada 20 segundos: se acepta la ventana de tiempo actual, la anterior y la siguiente, con la hora corregida por la del servidor si este celular la tiene desfasada; uno más viejo (una captura de pantalla) da "este QR venció", con el nombre de quien es. La credencial impresa lleva un QR fijo, que se acepta pero se muestra con la etiqueta "Credencial impresa".
2. Mira el pase en la foto y en su propia cola (lo que este mismo escáner registró y todavía no subió).
3. En la puerta: si ya entró, amarillo; si no, verde y a la cola. Una credencial auténtica de un pase que no estaba en la foto entra igual: la firma (con el certificado del pase) prueba que es del evento y el servidor la revisa al sincronizar.
4. En una mesa de canje: si la entrada no incluye el beneficio, o la persona todavía no pasó por la puerta, no corresponde; si ya lo canjeó, amarillo; si no, verde y a la cola. Un pase que no está en la foto no se canjea sin red (no se sabe qué trae); con red, el escáner pide la foto fresca y vuelve a decidir.

   Si falta la entrada y hay conexión, el escáner pide una lista fresca una vez. Si sigue faltando y el beneficio no tiene cupo, «Entregar igual» anota el canje con la credencial leída y lo deja pendiente hasta que se marque la entrada en Puerta. Con cupo no aparece esa opción.

La regla está en `decideVerdict`, en `src/lib/escaner-api.ts`, sin dependencias, para poder probarla sola.

## La cámara y la pantalla del celular

Mientras hay un puesto abierto y la página está visible se pide `navigator.wakeLock` para mantener la pantalla encendida. Se libera al ocultar la página o cerrar el puesto y se vuelve a pedir al regresar; si el celular no lo admite, lo rechaza o lo libera por batería baja, el puesto sigue funcionando (puede ser necesario tocar la pantalla). La cámara también se libera al salir de la página y se vuelve a pedir al regresar, sin cambiar la sesión ni el veredicto. Los pedidos de permiso que llegan tarde se cierran sin dejar la cámara encendida.

Si falla, **Probar la cámara de nuevo** vuelve a pedirla. Permití la cámara en los ajustes del sitio, cerrá otras apps que la usen y abrí la página con HTTPS en el navegador del celular (no dentro de otra app). Mientras tanto sigue disponible pegar el código de la credencial; abrir el respaldo manual o elegir escribir no fuerza la cámara al regresar.

## El respaldo manual de la puerta

Solo en el puesto Puerta (con el código de un puesto de mesa, el botón no aparece y el servidor contesta 403). El botón "Buscar o agregar a alguien" abre dos cosas, en `src/components/escaner/Manual.tsx`:

- **Buscar** por nombre (tres letras como mínimo) o por el correo entero (`POST /api/scan/buscar`): muestra hasta ocho personas con el correo tapado, dominio incluido (`a***@e***.com`), y "Marcar la entrada" para quien todavía no entró (o "Entró a las 09:12" para quien sí). Marcar la entrada no pide red: entra a la misma cola que una lectura, sin QR y marcada como manual, y se ve en verde con la etiqueta "Marcada a mano". En el espejo queda como entrada manual (`via = 'manual'`, con el id de escáner `manual:puerta:<celular>` que pone el servidor), con su puesto y su hora. Sin red, el buscador sigue, pero solo por nombre y con la lista que ya bajó el celular.
- **Agregar en la puerta** (`POST /api/scan/agregar`): nombre y correo, e inscripción gratis en el momento, con la misma inscripción de siempre (la credencial le llega al correo), y la entrada queda marcada. Pide red y tarda unos segundos, porque crea la cuenta y la inscribe en el contrato. Quien ya estaba inscripto con ese correo vuelve igual, para marcarle la entrada.

Lo que hace el servidor está en `src/server/puerta.ts`.

## La cola y la sincronización

Cada entrada, canje o visita va a IndexedDB (`src/lib/cola.ts`) con un `clientId` propio, el código del puesto en que se registró, la hora de la lectura (el reloj del celular corregido con el del servidor) y el texto del QR que se leyó, para que el servidor vuelva a comprobar la firma antes de registrarla (sin la ventana de tiempo, que la cola puede subir tarde) y anote cómo se leyó: el QR del celular o el impreso. La entrada marcada a mano en la puerta es la única sin QR: viaja con `via: "manual"` y el servidor le pone el id de escáner `manual:puerta:<celular>`. Cuando hay red, cada cinco segundos la página manda de a cinco a `POST /api/scan/sync`, cada registro con el código de su puesto (`agruparParaSincronizar`): primero lo del puesto abierto, después lo que haya quedado de otros. Así, si el voluntario cierra la puerta con entradas pendientes y abre la mesa del almuerzo, esas entradas llegan con el código de la puerta y no se rechazan. Al cerrar un puesto con pendientes, la página intenta mandarlos antes; lo que quede se guarda en el celular y sale solo la próxima vez que haya un puesto abierto ahí. Si el código de ese otro puesto ya no existe, lo suyo queda como "sin registrar, revisar". El servidor (`src/server/escaner.ts`) lleva cada uno al contrato con la cuenta de puerta (`check_in` o `redeem`, la comisión la paga la patrocinadora) y guarda el espejo en la base con el mismo `clientId`, así reintentar no duplica. Cada registro vuelve con su estado:

| Estado | Qué pasó | Qué hace la página |
|---|---|---|
| `synced` | Llegó al contrato | Lo da por hecho |
| `duplicate` | El contrato dijo que ya estaba hecho (otro puesto lo registró sin red) | Lo cuenta como "doble, revisar"; el panel lo ve en el espejo con `duplicate = 1` |
| `retry` | Sin red, o un canje antes de que llegue la entrada de otro puesto (`NotCheckedIn`) | Lo deja pendiente y espera 10 s, 20 s, 40 s, hasta 2 minutos |
| `rejected` | No va a entrar nunca: una lectura sin su QR, con un QR que no cierra o que es de otro pase (la respuesta no distingue cuál), un pase desconocido o sin activar (tampoco distingue), un beneficio que la entrada no trae, un registro que no es de este puesto, una hora de lectura imposible, o un `clientId` que ya es de otro registro | Lo cuenta como "sin registrar, revisar" |

Una transacción que se mandó y cuya confirmación no llegó a tiempo (o cuya respuesta se cortó) no se pierde ni se vuelve un doble falso: el hash queda en el espejo apenas se manda (`tx_hash` y `tx_sent_at`, sin `synced`), y el próximo intento del mismo registro le pregunta a la red cómo terminó antes de mandar otra. Si entró, el registro queda `synced` con ese hash; si todavía puede entrar (la transacción vale 60 segundos), espera; si no entró y ya venció, manda otra. Y si el contrato contesta que ya estaba hecho, primero se mira si lo hecho era la transacción anterior de ese mismo registro: solo si no lo era, es un doble.

Si no hay nada pendiente, cada minuto pide igual la foto fresca, para enterarse de lo que registraron los otros puestos.


### La entrada llega enseguida a la mesa

Cada entrada de la puerta, la leída con el QR y la marcada a mano, además de ir a la cola se avisa en segundo plano a `POST /api/scan/anotar` apenas la pantalla dice "Entró", sin esperar la respuesta (`src/lib/escaner-anotar.ts`). El servidor hace las mismas comprobaciones que el sync (que el puesto sea la Puerta, la hora de la lectura, el QR verificado o la marca a mano, que el pase sea del evento, esté activo y tenga cuenta y contrato) y escribe solo la fila de la entrada en el espejo, sin ir a la cadena. Desde ahí la mesa la ve como entrada en su próxima foto, aunque la puerta todavía no la haya llevado al contrato: un canje de esa persona sale verde, sin pasar por "Entregar igual". El sync de siempre encuentra después esa fila por su `clientId` y la lleva al contrato; queda una sola. Si el aviso no llega (sin red, con "Simular sin conexión", o con el puesto detenido no se manda), no pasa nada: la entrada sigue en la cola. Lo que el sync rechazaría, anotar tampoco lo escribe, y la ruta pide la misma ficha de sesión que el sync (con el código, el mismo freno). Anota entradas de la Puerta y canjes de su mesa (abajo); una visita a un stand contesta `rejected` ("solo entradas y canjes").

### Dos celulares en la misma mesa

Con señal, cuando el veredicto local de una mesa sale verde, el escáner le pregunta al servidor antes de mostrar "Canjeado", por la misma ruta `POST /api/scan/anotar`. El registro se arma antes de preguntar, así el `clientId` es el mismo que después va a la cola. El servidor hace las comprobaciones del sync (la mesa, la hora, el QR verificado, el pase del evento y activo, que la entrada traiga el beneficio) y lo admite con una sola sentencia (`admitRedemption` en `src/server/repo.ts`: `INSERT ... SELECT ... WHERE NOT EXISTS`; en Postgres, antes, toma la fila del beneficio con `FOR UPDATE`): que ese pase no tenga otro canje no doble de ese beneficio, y que los canjes no dobles sean menos que el tope. Escribe solo la fila del espejo, sin ir a la cadena, y contesta:

- `noted`: ok. La mesa muestra "Canjeado" y lo pone en la cola; el sync lo lleva al contrato con el mismo `clientId` y queda una sola fila. Repetir el mismo `clientId` vuelve a dar ok.
- `already`, con la hora (`at`) del canje que ya estaba: la mesa muestra "Ya canjeado" con esa hora y no guarda nada.
- `sold_out`: no quedan. La mesa muestra que no corresponde y no guarda nada.

Si el servidor no contesta en dos segundos y medio (o falla la red), la mesa sigue como hoy: "Canjeado", a la cola, y el sync decide después (un doble queda en "Dobles, revisar"). Después de un pedido sin respuesta no vuelve a preguntar por veinte segundos, para que una señal mala no le sume espera a cada persona. Una respuesta que no decide (`rejected`, `retry`, otro estado HTTP) también sigue como hoy, sin ese silencio. Sin red (o con "Simular sin conexión") o con el puesto detenido no pregunta. Los tiempos están en `src/lib/escaner-anotar.ts` (`consultaDeCanje`), no en el componente. "Entregar igual" (un canje confirmado antes de la entrada) no pregunta: sigue como estaba. La puerta queda como está: entrar dos veces no da nada, y una entrada se avisa sin esperar, como arriba.

Todos los pedidos tienen tiempo límite (`src/lib/http.ts`), porque un wifi que el navegador cree conectado y no tiene salida (el del evento, un portal cautivo) deja un pedido colgado: la foto fresca que se pide en medio de una lectura espera cuatro segundos y, si no llega, el escáner decide con lo que sabe; abrir un puesto espera quince; una sincronización, dos minutos (hasta dos transacciones por lote). Si se corta, la cola sigue intacta y el próximo intento no duplica nada. Si el envío se corta pero `/api/hora` contesta, el escáner no marca «Sin conexión» y la puerta puede seguir agregando personas. Si el alta se corta por tiempo, buscá a la persona por nombre en un minuto antes de repetirla. Con `/scan?demo=1` aparece el interruptor "Simular sin conexión", que frena todo eso sin tocar la red: sirve para mostrar el escáner y para probarlo. Sin `demo=1` el voluntario no lo ve, así no lo activa sin querer y deja de sincronizar.

## Recuperar pendientes ya guardados en el servidor

Desde `app/`, la operación local `node scripts/sincronizar-pendientes.mjs --evento SLUG` hace una sola pasada por las entradas y los canjes sin sincronizar y no dobles de **ese evento explícito**. No es una ruta pública ni cambia el acceso de los puestos. No recupera lo que todavía esté solo en la cola de un celular.

Usa la base y la cadena configuradas en el entorno del proceso (no carga archivos `.env`): Solana con `RUMBO_CHAIN=solana` y Stellar sin ella, igual que el servidor. Con credenciales configuradas **puede enviar transacciones reales a la red de prueba** (devnet de Solana o testnet de Stellar). Confirmar la base y el slug antes de ejecutarlo. Con SQLite hay que detener otros procesos que sincronicen esa base: sus turnos son locales al proceso. Postgres comparte los turnos con el servidor.

Primero entradas, después canjes, cada grupo por hora de lectura, de a uno y con el `clientId` original. Reutiliza `syncCheckIn` y `syncRedeem` y la misma cadena que `/sync` (en Solana, la capa de `src/server/solana`), incluidos los hashes o firmas de intentos anteriores y su plazo de espera: un `NOT_FOUND` transitorio no dispara otro envío. No cambia la hora, el puesto ni la vía de la lectura. No crea entradas para arreglar un `NotCheckedIn`, no fuerza rechazos, no manda premios de ruta al contrato ni inventa un `clientId` si falta. Los rechazos permanentes ya guardados se listan sin enviarse otra vez.

La salida es JSON con `eventId`, `event` y `results`: id de fila, `clientId`, acción, estado, hash y error; no incluye nombres ni correos. Salida **0** si no queda nada pendiente, **1** si hay registros para revisar (incluidos rechazos y canjes sin entrada), **2** ante argumentos inválidos, evento inexistente o fallo operativo. No hay opción para forzar. `--help` no abre la base ni usa la red. Las pruebas sin red están en `tests/escaner-reenviar.test.mjs` (Stellar, con base temporal y cadena falsa) y `tests/escaner-reenviar-solana.test.mjs` (`RUMBO_CHAIN=solana`, con la capa de Solana de mentira en memoria).

## El código del puesto

Los emite el panel de quien organiza (`src/server/panel.ts`, tabla `station_codes`): uno para la puerta y uno por cada beneficio, de doce letras y números (sesenta bits), que se muestran como `ABCD-EFGH-JKLM` y se aceptan en minúsculas y sin guiones. En el escáner, el botón se habilita con doce caracteres válidos: `0` se lee como `O` y `8` como `B`; `1` no se corrige porque puede ser `I` o `L`. El código dice a qué evento y a qué puesto abre, así que el servidor solo acepta de un código de puerta entradas, y de un código de mesa canjes de su beneficio. Los códigos de ocho letras de antes se borraron (migración `005-codigos-largos.sql`) y el panel crea los nuevos al abrirse.

Un código no vale para siempre: **vence un día después del final del evento** (o un día y medio después del inicio, si el evento no tiene final; `stationCodesExpireAt` en `src/lib/station-code.ts`), y desde entonces el escáner contesta 401 `expired` ("este código venció") sin contarlo como intento. Así un código que quedó en un celular no sirve semanas después para dejar constancia de una entrada que no pasó. Cuando el servidor contesta eso, el escáner **borra la lista de personas** que tenía guardada (nombres y dietas) y, si no queda nada por mandar ni por revisar, cierra el puesto solo. Lo decide el servidor y no el reloj del celular; un celular que nadie vuelve a abrir, o que se abre sin señal, conserva la lista hasta entonces. Y **quien organiza cambia cualquier código desde el panel** ("Cambiar", al lado de cada uno; `POST /api/admin/<evento>/puestos` con `{ code }`): el viejo deja de abrir en el acto, y con él la sesión de cualquier celular que lo tuviera abierto, que pide el nuevo. El panel de un stand (`/stand/<código>`) no vence con el escáner: quien auspicia baja sus contactos después del evento; si ese código se filtró, se cambia igual desde "Stands y ruta".

**Quien organiza también puede sacar a un celular del puesto sin cambiar el código a los demás**: el panel lista los celulares de cada puesto y, con "Sacar" (`POST /api/admin/<evento>/escaneres`), revoca la ficha de ese celular por su id. Sus pedidos contestan 401 `session_revoked`, distinto de una ficha vencida y de un código cambiado, y el escáner corta en el acto: borra la foto del evento, vuelve a la pantalla del código, avisa "te sacaron de este puesto" y dice cuántas lecturas quedaron sin mandar, que siguen en la cola. Se entera en la próxima vez que habla con el servidor: antes de decir "Canjeado" en una mesa con señal, al avisar o buscar en la puerta, o en la sincronización (a lo sumo un minuto). Sin señal no se entera. La baja queda anotada en la base (`migrations/028-sesiones-escaneres.sql`, porque la ficha firmada no se guarda en ningún lado). Si ese celular vuelve a abrir el puesto con el código, vuelve a estar dentro: para un celular perdido, o alguien que no tiene que volver, se cambia el código.

Contra quien prueba códigos a la fuerza (`src/server/limites.ts`): los equivocados se cuentan por la IP que pone la plataforma (en Vercel `x-real-ip`; detrás de otro proxy, el encabezado de `RUMBO_TRUSTED_IP_HEADER`), nunca por lo que diga `x-forwarded-for` en el pedido. Sin plataforma ni proxy configurado, todos los pedidos cuentan como uno solo. Veinticuatro equivocados en diez minutos frenan esa IP diez minutos; las siguientes esperas son de veinte y como máximo treinta minutos. Ciento cincuenta equivocados en total en diez minutos (alguien prueba desde muchas IP) encienden una alarma: mientras dura, cada IP que ya falló una vez queda frenada, y quien escribe bien su código sigue entrando. La respuesta frenada es un 429 con `Retry-After`.

El escáner y el panel del stand comparten este freno de códigos; la clave de creación de eventos mantiene sus límites anteriores. El buscador de la puerta tiene un cupo de 600 búsquedas por puesto e IP cada diez minutos. Si recibe un 429, busca por nombre en la lista local y muestra un aviso. Al abrirlo, el escáner recibe con la foto una **ficha de sesión** (`session.token`, `src/server/sesion-escaner.ts`): la firma el servidor con una clave derivada de la raíz secreta del evento, dice el evento, el código, el id del celular y hasta cuándo vale (treinta y seis horas), y desde ahí sincronizar, buscar y agregar viajan con ella en vez del código, sin pasar por el freno. Así el wifi del evento, donde todos los celulares salen con la misma IP, no se frena entero por códigos equivocados o porque un celular quedó con un código muerto. La ficha va atada al código: si quien organiza lo cambia, el servidor contesta 401 `wrong_code`; si venció, 401 `session_expired`; y ante cualquiera de los dos el escáner deja de reintentar solo, avisa ("este código ya no vale") y guarda lo pendiente en el celular, que sale la próxima vez que se abra ese mismo puesto con su código: también con el código nuevo, si se cambió, porque la cola agrupa lo pendiente por evento y puesto, no por el código con que se registró (`agruparParaSincronizar` en `src/lib/cola.ts`), y el servidor vuelve a comprobar el QR de cada lectura. Lo que se registró con un código que ya no existe y viaja con otro puesto abierto se rechaza ("puesto cerrado") y queda a la vista para revisar; el aviso del escáner y el del panel al cambiar un código lo dicen. Si el servidor confirma 401 `expired`, el escáner avisa que el código venció, no ofrece reabrir y deja lo pendiente del puesto para revisar con el motivo «evento vencido». Una sesión guardada sin ficha (de una versión anterior) se descarta y se vuelve a pedir el código; la cola de una versión anterior, que viaja con el código, sigue entrando por el camino de antes, con el freno.

Un enlace `/scan#ABCD-EFGH-JKLM` permite abrir sin escribir: el escáner retira el fragmento de la dirección y usa `normalizeStationCode`; solo envía automáticamente si quedan doce caracteres. Hace un único intento por carga mediante el mismo POST, con los mismos errores y límites que el formulario. Si falla, deja el código para reintentar a mano, no insiste solo. Una sesión guardada válida tiene prioridad: el enlace no cambia el puesto ni reaparece al cerrarlo. Un fragmento de longitud inválida no se envía. Esto no agrega un parser de enlaces pegados ni cambia los enlaces del panel.

El fragmento no viaja en la URL de un pedido, ni se registra en logs o telemetría ni se pasa como recurso al service worker: el código solo entra en el cuerpo del POST existente. El calentamiento excluye URLs con fragmentos, las APIs y los orígenes ajenos a la app y sus fuentes.

## Sin red, de verdad

`public/sw.js` es el service worker, registrado solo desde `/scan` y con ese alcance. Va a la red primero y guarda lo que pasa (el HTML, los scripts, los estilos, las fuentes); sin red sirve lo guardado. Al cargar, la página le pasa la lista de todo lo que ya usó (la lista de recursos del navegador), para que la primera visita también quede guardada. Lo de `/api` no pasa por él: de eso se encarga la cola. `public/scan/manifest.webmanifest` hace la página instalable.

Al adoptar un puesto, también se descarga `@noble/ed25519` aunque WebCrypto sepa Ed25519, y su SHA-512 cuando haga falta. Después se vuelve a enviar al service worker la lista de recursos cargados para incluir esos chunks en el caché de la primera visita. Si no hay service worker, el respaldo queda cargado para esa página pero no se promete una recarga sin conexión. Si la descarga falla, no bloquea recuperar una sesión guardada; hace falta volver con señal para preparar lo que falte.

## Las rutas

| Ruta | Qué recibe | Qué devuelve |
|---|---|---|
| `POST /api/scan/open` | `{ code, scannerId? }` (o `{ token }`, para la foto fresca) | La foto del evento (`ScanSnapshot`, con el puesto) y la ficha de sesión (`session.token`), o 401 si el código no es de ningún puesto |
| `POST /api/scan/sync` | `{ token, items: ScanItem[] }` (hasta 20; `code` en vez de `token`, con el freno) | `{ results: ScanItemResult[], snapshot }` |
| `POST /api/scan/anotar` | `{ token, item: ScanItem }`, una entrada de la Puerta o un canje de su mesa (`code` en vez de `token`, con el freno) | `{ clientId, status: "noted" \| "rejected" \| "retry", error }`; con un canje, también `"already"` (con `at`, la hora del que ya estaba) o `"sold_out"`. Escribe la fila del espejo sin ir a la cadena |
| `POST /api/scan/buscar` | `{ token, query }`, solo con la sesión (o el código) de la Puerta | `{ matches: DoorMatch[] }` (hasta 8), o 403 |
| `POST /api/scan/agregar` | `{ token, name, email }`, solo con la sesión (o el código) de la Puerta | `{ kind: "added" \| "existing", match }`, o `{ kind: "error", error }` |

Las formas están en `src/lib/escaner-api.ts`.

## Cómo se prueba

Con el servidor levantado y el evento de muestra creado (`pnpm seed`):

```bash
node scripts/prueba-escaner.mjs --base http://localhost:3000
```

Crea cinco pases en la red de prueba (una inscripción gratis, una entrada con almuerzo, una persona que ya entró en el contrato sin pasar por la app, una que entra sin red y una que se marca a mano), abre `/scan` en Chrome sin interfaz con el código de la puerta, escribe a mano los QR (el del celular, armado en el momento con lo que recibe la credencial, y el de la credencial impresa, con su etiqueta; uno de hace un minuto, que da "venció"), corta la red (también la del service worker), vuelve a abrir la página sin red, la restablece, abre la mesa del almuerzo con su código y comprueba en la cadena con `status()` que la entrada y el canje quedaron, y en la base que el doble quedó marcado. Prueba también el respaldo de la puerta: el buscador (con tres letras, en mayúsculas, con el correo tapado, sin red), la entrada marcada a mano y la persona agregada en el momento, y que en la mesa del almuerzo el buscador no aparece. Deja capturas de las tres pantallas en 1440x900, 973x700 y 390x844.

### Pruebas físicas pendientes

En Chrome, forzar `usarRespaldo(true)` en una compilación de prueba, abrir un puesto con señal, esperar la descarga y el calentamiento del service worker, cortar la conexión real y leer una credencial válida: tiene que dar verde. Repetir recargando sin conexión. Probar también en Android/iOS: cambiar de app y volver, bloquear/desbloquear el celular, denegar permiso y luego habilitarlo con el botón de reintento, cámara ocupada, navegador sin wake lock y batería baja. Verificar que cerrar el puesto apaga la cámara y libera el wake lock. Son pruebas físicas, no las sustituye `node --test`.

## Lo que falta

- Un voluntario con dos puestos cierra uno y abre el otro con su código: no hay cambio rápido.
- El informe de los dobles y los rechazados es del panel: acá quedan contados en la página y marcados en el espejo.
- Una entrada marcada a mano por error no se deshace desde el escáner: el contrato no tiene cómo borrar una entrada. Queda en el espejo con su id `manual:puerta:<celular>` para que quien organiza la revise.
- La cámara necesita HTTPS (o localhost). En celular, con la página servida por Vercel, alcanza.
