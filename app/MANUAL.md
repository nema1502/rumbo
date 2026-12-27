# La app de Rumbo: el manual

[In English: a map of the code](README.md)

La página pública del evento, la inscripción gratis o la entrada paga, la credencial con QR, el escáner del voluntario y el panel de quien organiza con el informe para quien auspicia. Next.js 15 con TypeScript, CSS propio con la marca ([docs/marca.md](../docs/marca.md)) y la red de prueba de Stellar debajo, con el contrato [rumbo-pass](../contracts/rumbo-pass/README.md). La arquitectura está en [docs/stack.md](../docs/stack.md).

## Levantarla desde cero

Hace falta Node 24 (la versión que fija `package.json`; trae `node:sqlite`) y pnpm. Rust y `stellar-cli` solo hacen falta para compilar o desplegar el contrato: la app usa el código de contrato que ya está subido a la red de prueba, el que describe [contracts/rumbo-pass/deploy/testnet.json](../contracts/rumbo-pass/deploy/testnet.json).

```bash
cd app
pnpm install
pnpm demo          # prepara lo que falte, levanta la app y muestra los enlaces y los códigos para probarla (--port 3001 para otro puerto)
pnpm verify        # en otra terminal: el recorrido entero contra esa app, con cada comprobación y cada transacción de testnet
```

`pnpm demo` no pide ninguna llave: crea las suyas en la red de prueba, y si falla (sin internet, friendbot caído, el puerto ocupado) dice qué pasó y qué hacer. Correrlo de nuevo sigue desde lo que ya está. Mientras corre, el registro de la app queda en `data/demo.log`. `pnpm verify` usa la app de este clon si está levantada, y si no, la levanta y la baja; deja la transcripción en `data/verify.txt`. La salida de los dos es en inglés.

Lo mismo, paso por paso:

```bash
pnpm setup:dev     # las llaves del servidor en .env.local, fondeadas con friendbot; las líneas de confianza al USDC de Circle; y un despliegue propio para esas llaves
pnpm seed          # el evento de muestra, "Hackatón de la comunidad", con sus entradas y beneficios (con --lang en, en inglés: así lo crea pnpm demo)
pnpm dev           # http://localhost:3000
```

Los dos scripts se pueden correr las veces que haga falta: solo hacen lo que falta.

**El despliegue propio.** Los contratos de muestra de `deploy/testnet.json` aceptan una sola puerta, la de quien los desplegó, así que en un clon nuevo `pnpm setup:dev` arma un despliegue propio con las llaves que genera: un contrato gratis y uno pago, anotados en `data/despliegue-local.json`, y `RUMBO_DEPLOY_JSON` apuntando ahí en `.env.local`. Con eso, inscribirse, marcar la entrada, canjear y cobrar la entrada paga andan en tu máquina sin pedirle una llave a nadie. La primera vez tarda cerca de un minuto y las siguientes unos segundos, porque no vuelve a desplegar lo que sirve. Si la red de prueba o friendbot no contestan, lo dice y deja `.env.local` como estaba: alcanza con correrlo de nuevo. Si borrás `data/`, corrélo otra vez antes de `pnpm seed`. Con las llaves del despliegue de muestra en `.env.local` no arma nada y usa ese. Y con una mezcla (alguna llave del despliegue de muestra junto a otras propias o que faltan, o esas llaves con `RUMBO_DEPLOY_JSON` apuntando a `data/`) corta antes de tocar la red y dice qué cambiar: un despliegue propio no se arma pagando con una cuenta que usa otro servidor. El guion no usa la base, aunque `.env.local` apunte a Postgres, y no necesita `stellar-cli`.

Para entregar un cambio, abajo: "Cómo aportar". Después de levantarla:

- **El evento:** `http://localhost:3000/e/hackaton-comunidad`. "Inscribirme" o "Comprar", nombre y correo, y la credencial tarda entre quince y cuarenta segundos (la red de prueba crea la cuenta, le da saldo y la inscribe en el contrato). El correo con el enlace personal queda en `data/correos/` (la consola dice a qué dominio fue y en qué carpeta está, nunca el enlace).
- **El panel:** `node scripts/panel-clave.mjs` imprime el enlace del panel con su clave (`/admin/hackaton-comunidad?k=...`) y los códigos de puesto para los voluntarios. El informe para quien auspicia está en `/admin/hackaton-comunidad/informe`.
- **El escáner:** `http://localhost:3000/scan`, con el código de un puesto. Con la cámara, o sin ella (una laptop, un celular por http): en la credencial, "Copiar el código" (debajo del QR) copia el texto del QR vigente, y en el escáner se pega en "Código de la credencial" y se toca "Verificar". Sin cámara ese campo ya está a la vista; con cámara, se abre con "Escribir el código". El QR cambia solo cada tanto: copiá el código justo antes de pegarlo. El veredicto ("Entró", "Canjeado") queda unos segundos en pantalla y vuelve solo al campo.
- **Solana:** todo lo de arriba es la red de prueba de Stellar. Para la red de prueba de Solana (devnet), en `.env.local` van además `RUMBO_CHAIN=solana` y `SOLANA_SECRET_KEY` (la llave del servidor: el JSON con los 64 bytes, el formato de la CLI de Solana), con SOL de devnet para pagar (https://faucet.solana.com); después `pnpm seed` crea los registros del evento de muestra en Solana. `pnpm setup:dev` no crea esa llave. El detalle, en [docs/solana.md](../docs/solana.md#cómo-correrla).

- **La votación:** el evento de muestra trae abierta la del premio del público (`pnpm seed` imprime su enlace). Votan quienes entraron, cuando hay tres en la lista. Para probarla con una sola persona, `pnpm seed -- --demo`: deja a dos ya anotadas y falta la tuya. Inscribite, pasá tu credencial por el escáner con el código de la Puerta y, en la credencial, tocá "Anotarme". El voto se abre a los pocos minutos, para que no se adivine de quién es; para no esperar, "Votar ahora igual".

`pnpm seed -- --demo` agrega además a una persona de ejemplo con su pase y su cuenta de prueba, y a las dos que ya entraron y se anotaron para votar; `node scripts/panel-pases-prueba.mjs` llena el panel con doce personas de prueba, canjes y dobles (solo el espejo, sin tocar la red).

`pnpm seed -- --contratos-propios` despliega en la red de prueba dos contratos solo para el evento de muestra (con el WASM del despliegue, por el mismo camino que usa el kit al publicar) y apunta las entradas a ellos, en vez de a los compartidos de `deploy/testnet.json`. Conviene en toda base que no sea la de desarrollo (la de quien evalúa, la de producción): así el "Verificar el registro del evento" del panel no trae credenciales emitidas desde otras bases contra el mismo contrato. Se despliegan una sola vez; con `--refresh --contratos-propios` se renuevan. Sin la opción, el seed sigue usando los compartidos. Estos contratos, como los de muestra de `pnpm setup:dev` y los de `pnpm e2e -- --contratos nuevos`, nacen con la cuenta justa de canjes y no con lugar de sobra: el lugar para sumar canjes después lo tienen solo los eventos que se publican desde el panel o con el asistente (abajo, "Publicar por pasos"). Un evento real o de ensayo se publica por ahí, no se siembra.

Si los contratos del despliegue no existen (la red de prueba se reinicia cada tanto, y las fechas de 2027 todavía no están anunciadas), hay que volver a desplegarlos como dice [contracts/rumbo-pass/README.md](../contracts/rumbo-pass/README.md) y correr `pnpm seed -- --refresh` para que las entradas apunten a los nuevos. Con despliegue propio, cuando el código del contrato ya está subido de nuevo, `pnpm setup:dev` despliega los contratos de muestra que falten, y después va el mismo `pnpm seed -- --refresh`.

En desarrollo conviene un solo servidor por carpeta: dos `next dev` sobre la misma `app/` se pisan la salida en `.next` y aparecen errores al azar.

## Qué es el modo de prueba

Todo corre contra la red de prueba de Stellar (testnet): si `STELLAR_NETWORK` dice otra cosa, el servidor no arranca ninguna operación. En la red de prueba la plata no es plata, pero el resto es real: el contrato garantiza que cada entrada y cada canje ocurren una sola vez, el pago llega a quien organiza en la misma transacción que separa la comisión, y quien auspicia ve los canjes.

Lo que hoy es distinto de producción, y la interfaz lo dice ("Modo de prueba: tu credencial queda en una cuenta de prueba que guarda este servidor"):

- **La cuenta de cada persona la crea y la guarda el servidor** (`DevAccountProvider`, tabla `dev_accounts` en la base local): la fondea con friendbot, le agrega la línea de confianza al USDC, cambia un poco de ese XLM por un saldo inicial (`RUMBO_INITIAL_TEST_USDC`, veinte por defecto) y firma por ella cuando el contrato se lo pide. Con Pollar prendido (abajo, "Entrar con Google") la cuenta es de la persona y el servidor no tiene su llave.
- **El USDC es el que Circle emite en la red de prueba,** y en pantalla se llama "USDC de prueba". No vale nada fuera de ahí. Nadie de acá lo emite: se compra con XLM en la propia red (`buyUsdc`, en `src/server/stellar.ts`), con el precio cotizado antes y un tope. Si en ese momento nadie lo vende, `pnpm setup:dev` arma uno propio y lo dice, y una inscripción gratis sigue igual.
- **Las comisiones de red las paga el servidor** con sus cuentas (la patrocinadora y los canales, abajo en "La red"), así ninguna cuenta de persona necesita XLM. Eso sí se queda igual en producción: también con la cuenta propia (abajo, "Entrar con Google") el servidor manda y paga cada transacción.
- **En desarrollo la base es un archivo SQLite** (`data/rumbo.db`); en producción es Postgres en Supabase (abajo, "En producción"). **Los correos se escriben a disco** (`data/correos/`) en vez de mandarse: Resend queda como interfaz con su esqueleto, por hacer.
- **El panel se abre con una clave por evento**, y además con la cuenta de organizador si Pollar está prendido (abajo, "La cuenta de organizador"). En el modo de prueba, sin Pollar, queda solo la clave.

Nada de `data/` ni de `.env.local` se versiona.

## Entrar con Google (Pollar)

Con `RUMBO_ACCOUNTS=pollar` y `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` (la clave publicable de la app "Rumbo" en [Pollar](https://pollar.xyz), red de prueba), quien se inscribe entra con Google o con su correo (un código de un solo uso), y su credencial queda en su propia cuenta de Stellar, que crea y custodia Pollar. El servidor nunca tiene esa llave. Sin las dos variables, todo sigue en el modo de prueba de arriba, que queda como respaldo y para las pruebas. El SDK es `@pollar/core` 0.12.0, en versión exacta (no una candidata de 0.12.1).

**La política de firma de Pollar.** El firmante de Pollar firma por las cuentas que custodia solo lo que la política de la app permite (en su panel: Wallets, Auth Policy): una fila por contrato, con las funciones exactas, y hay que incluir cada contrato del árbol de la llamada. Sin la fila, rechaza la entrada de autorización (`SOROBAN_AUTH_NO_POLICY`) y la inscripción termina en "Tu cuenta no autorizó la inscripción": así falló la primera prueba real, el 4-nov-2026. Como cada evento tiene su propio contrato, al publicar uno el servidor le avisa a Pollar con una fila (`register` y `buy`) usando `POLLAR_SECRET_KEY` (`src/server/pollar-politica.ts`; `pnpm seed -- --contratos-propios` hace lo mismo). Si el aviso falla, publicar sigue y queda en el registro del servidor. El USDC de prueba (`transfer`, que `buy` llama adentro) y los dos contratos del evento de muestra se cargaron a mano ese día. La fila comodín (`*`) existe, pero no se usa: abriría la firma a cualquier contrato. La API v1 que usaba el SDK 0.11 se retira el 30-nov-2026; Rumbo usa 0.12.0 con `confirmation: "prompt"` explícito. La custodia de Pollar no se ofrece en mainnet (allá van billeteras cofirmadas o passkeys).

**Confirmar cada firma.** En la inscripción y al entrar al panel, el botón en curso se reemplaza por el motivo de la firma, **Autorizar** y **Cancelar**, sin abrir otra pantalla. No se confirma nada globalmente ni se habilitan ventanas de firma automática. El consentimiento vale solo para la acción y la cuenta actuales; salir, cambiar de cuenta o abandonar la pantalla invalida el pedido pendiente. Cancelar no firma ni continúa ese paso; permite intentarlo de nuevo.

`src/lib/pollar-confirmacion.ts` mantiene un suscriptor `onConfirmationRequest` por cliente y deduplica por ID. **Diferencias reales de 0.12.0:** `stellar.sep53.signMessage` y `signAuthEntry` no emiten ese evento: Rumbo pide consentimiento local antes de llamarlos, con el mensaje o la autorización exactos de esa acción. Un `SorobanAuthorizationEntry` no es un envelope de transacción. Para `setTrustline` interno el SDK emite `build_sign_submit`, `STELLAR`, `change_trust` y `details.asset`, sin `unsignedXdr`: se exige el activo exacto solicitado por el servidor y ningún parámetro adicional. Si otra custodia entrega un envelope (`sign`), debe traer XDR válido y solo la línea de confianza de esa cuenta y activo (opcionalmente entre inicio/fin de patrocinio), sin memo, con límite estándar y comisión máxima de 0.01 XLM. Otros pedidos, redes, operaciones o XDR faltantes/ajenos se rechazan. El evento no trae la cuenta firmante ni el ID del pedido de Rumbo: se liga a la única operación en curso y se revalida la cuenta al responder. Las verificaciones del servidor, la política de contratos y la comprobación de la firma no cambian.

Pruebas sin red: `node --test tests/cuenta-propia.test.mjs tests/organizador.test.mjs tests/pollar-politica.test.mjs tests/pollar-confirmacion.test.mjs`. Cubren consentimiento, rechazo, repetición, cancelación y conservación de los recorridos. Las capturas antiguas todavía necesitan adaptar su cliente falso a `onConfirmationRequest` y accionar los nuevos botones; `--salida` cambia las imágenes, pero no aísla la compilación de Next ni evita que lean `.env.local`. No equivalen a probar Google real.

Cómo va una inscripción:

1. **Entrar.** El formulario muestra "Entrar con Google" y "Entrar con mi correo" (`src/components/evento/FormularioConCuenta.tsx`, con un solo `PollarClient` por pestaña en `usePollar.ts`). Google abre una pestaña nueva; al terminar, esa pestaña cae en la portada de la app y la inscripción sigue en la de antes, que ya dice "Entraste como ..." y trae el nombre y el correo escritos. Pollar crea la cuenta al entrar: mientras tanto la pantalla dice "Estamos creando tu cuenta de Stellar" y espera hasta un minuto y medio.
2. **Probar que la cuenta es suya.** El servidor da un desafío de un solo uso que vence a los cinco minutos (`POST /api/cuenta/desafio`, o la acción del formulario); el navegador lo firma con `client.stellar.sep53.signMessage` y el servidor verifica la firma ed25519 sobre `SHA-256("Stellar Signed Message:\n" + mensaje)` con esa clave pública (`src/server/cuenta-propia.ts`). Recién ahí la persona queda ligada a la cuenta, con el proveedor `pollar` (tabla `wallet_links`). Una cuenta es de una sola persona y una persona tiene una sola cuenta propia: el contrato da un pase por cuenta.
3. **La cuenta en la red.** Si Pollar todavía no la creó, la crea la patrocinadora con 2 XLM (`walletChain.ensureAccount`). Para la entrada paga, la cuenta tiene que aceptar el USDC de prueba: el servidor contesta `needs_trustline` y el navegador lo pide con `client.setTrustline`; en la red de prueba, si no le alcanza, la patrocinadora compra lo que falta y se lo manda.
4. **Autorizar sin pagar comisión.** El servidor simula `register` o `buy` con la patrocinadora como fuente y devuelve la autorización de la persona sin firmar (con las credenciales de antes de CAP-71, las que entiende cualquier billetera), y la guarda como pedido de un solo uso (`wallet_auth_requests`). El navegador la firma con `client.signAuthEntry(entry, { validUntilLedger })` (unos cinco minutos) y la devuelve (`POST /api/evento/<slug>/inscripcion/firma`, o la acción del formulario). El servidor revisa que sea la misma que dio a firmar, de esa cuenta y con una firma que valga, y la manda con el envío de siempre, que ya trata `DUPLICATE` y `TRY_AGAIN_LATER`. Nada personal va a la cadena: el contrato, la función, la cuenta y un nonce.
5. **El final** es el de siempre: el pase activo con la cuenta de la persona, sus beneficios, su clave y el correo con el enlace.

La API sigue igual para el modo de prueba. Con la cuenta propia, `POST /api/evento/<slug>/inscripcion` lleva además `wallet: { provider: "pollar", publicKey, challengeId, signature }` y contesta 202 con `needs_signature` (`requestId`, `authEntry`, `validUntilLedger`, `fn`) o `needs_trustline` (`asset`). Con Pollar prendido, sin `wallet` contesta 401 `wallet_required`. Quien inscribe a otras personas (un equipo, la puerta, una lista importada) no puede firmar por ellas: esas siguen, solo en la red de prueba, con la cuenta de prueba que guarda el servidor. `POLLAR_APP_ID` y `POLLAR_SECRET_KEY` se quedan en el servidor y esta inscripción no los usa.

### La cuenta de organizador

Con Pollar prendido, quien organiza entra en `/admin` con la misma cuenta: "Entrar con Google" o "Entrar con mi correo" (`src/components/panel/EntrarOrganizador.tsx`, que comparte con la inscripción el ingreso de `src/components/evento/IngresoPollar.tsx`) y después "Entrar al panel": el navegador firma el mismo desafío SEP-53 de la inscripción y `POST /api/organizador/entrar` lo verifica (`src/server/organizador.ts`). Con eso:

- **Lo que se guarda, y lo que no.** La tabla `organizers` (migración `018-organizadores.sql`, en los dos dialectos) tiene la clave pública de la cuenta, quién la custodia (`pollar`) y un nombre; **ningún correo**. El nombre lo manda el navegador (el que dio Pollar), así que el servidor lo limpia (`cleanOrganizerName`): sin caracteres de control ni NUL, recortado a ochenta caracteres, y vacío si parece un correo. La sesión dura treinta días en la cookie `rumbo.organizador` (httpOnly, sameSite lax, secure por https) y en la base queda solo su huella (`organizer_sessions.id` es el SHA-256 de la ficha): quien lea la base no tiene con qué entrar. `last_seen_at` se escribe como mucho una vez por hora. "Cerrar sesión" (`POST /api/organizador/salir`) borra la sesión y la cookie de este navegador. Entrar y salir solo aceptan pedidos de la propia app (`fromOwnSite` en `src/server/pedido.ts`: el Origin tiene que ser el del pedido o el de `NEXT_PUBLIC_BASE_URL`; sin Origin, solo si `Sec-Fetch-Site` es `same-origin` o no viene) y contestan 403 a los demás: SameSite frena que otro sitio mande las cookies de Rumbo, no que el navegador guarde la sesión que trae la respuesta a un formulario ajeno.
- **Mis eventos.** `/admin` con sesión lista los eventos de esa cuenta (`events.organizer_id`), borrador o publicado, con el enlace a su panel o a seguir armándolo (secundario), y una sola acción principal: "Crear evento". Los eventos de muestra y los que crea el servidor MCP no tienen dueño y siguen con su clave.
- **Crear sin la clave de la casa.** En `/admin/nuevo` con sesión el campo de la clave no aparece y el evento queda a nombre de la cuenta, con dos topes en veinticuatro horas: `RUMBO_EVENTS_PER_DAY` por cuenta (tres) y `RUMBO_EVENTS_PER_IP_PER_DAY` por IP (diez, `eventCreateAttempts`; una IPv6 cuenta por su /64), porque una cuenta es cualquier llave que firme el desafío y se abren de a muchas: el de la cuenta frena a una cuenta, no a una persona. Y un techo para todo Rumbo, `RUMBO_EVENTS_GLOBAL_PER_DAY` (cien), que no se esquiva abriendo cuentas ni cambiando de conexión: en la red de prueba cada evento publicado despliega contratos. Contar y crear van dentro del turno `crear-evento:<cuenta>` (`src/server/compartido.ts`), así una ráfaga de pedidos a la vez no pasa el tope, y un doble clic contesta "ya estamos creando" en vez de crear dos. Con el tope alcanzado, `/admin/nuevo` no muestra el formulario: dice cuándo se libera y vuelve a Mis eventos. Si dos creaciones a la vez eligen el mismo slug, la segunda prueba con un sufijo al azar (`createEventIfSlugFree`, con `ON CONFLICT DO NOTHING`). Sin sesión y con Pollar, `/admin/nuevo` ofrece primero entrar como organizador; la clave de la casa queda como camino secundario, y el panel con la clave del evento. El MCP no cambia: la clave de la casa y la de organizador por HTTP.
- **El panel entra solo si el evento es tuyo o lo coorganizás.** `panelAccess` (páginas) y `authorizePanelRequest` (rutas) en `src/server/panel-sesion.ts` aceptan la clave del evento, como siempre, o la sesión de la cuenta que lo creó o lo coorganiza (`canManageEvent`, que mira `eventRole` de `src/server/coorganizar.ts`; los dos devuelven además el papel, `owner` o `coorganizer`). La clave por evento sigue existiendo para quien no tiene cuenta y para el MCP: quien entró con la cuenta la pide en "Compartir el panel" (en el panel y al armar; `POST /api/admin/<evento>/compartir`, que la arma recién ahí) y copia el enlace, que abre ese panel sin cuenta. Con Pollar, la puerta del panel tiene como acción principal "Entrar como organizador" (`/admin?volver=/admin/<evento>`, que después de entrar vuelve ahí, solo a una ruta propia que empiece con `/admin/`: `safeReturnPath`) y la clave plegada como camino secundario; la sesión vencida lleva al mismo lugar. Con la sesión, el panel y el borrador muestran "Mis eventos" arriba, y el panel "Cerrar sesión" en vez de "Salir del panel".
- **Sumar a tu equipo (coorganizar).** La dueña del evento (la cuenta que lo creó) ve "Tu equipo" en el panel y en el borrador (`src/components/panel/TuEquipo.tsx`, que habla con `GET` y `POST /api/admin/<evento>/equipo`): "Crear un enlace de invitación" (de un solo uso, vence a los siete días; el enlace se muestra una sola vez, con "Copiar", para mandarlo por correo, por WhatsApp o como sea), "Autorizar una cuenta" (pegar la cuenta G... de esa persona, que la copia de arriba de su Mis eventos), la lista de quienes coorganizan con "Sacar", las invitaciones y cuentas autorizadas abiertas con "Anular" y "Cambiar la clave del panel" (sacar a alguien corta su cuenta, no el enlace con la clave que quizás también tenía: esto lo corta para todos). La invitación es `/admin/invitacion#<ficha>`: la ficha va en el fragmento, que el navegador nunca le manda al servidor, así no queda en los registros de pedidos ni en una redirección. La página (`src/components/panel/Invitacion.tsx`) la lee en el navegador y la manda en el cuerpo: pregunta cómo está (`POST /api/organizador/invitacion/estado`, que no la gasta) y muestra quién invita y a qué evento; sin sesión, la puerta de entrar como organizador, y al entrar vuelve a preguntar (la ficha sigue en el fragmento); con sesión, "Sumarme al equipo de este evento" (`POST /api/organizador/invitacion`, que contesta el panel o el borrador a donde ir, con "Ya sos parte del equipo"); usada, vencida o anulada, lo dice y lleva a Mis eventos. Abrirla no la gasta: solo el botón, y dos pedidos a la vez con la misma ficha los decide la base (entra uno). Quien entra como organizador con una cuenta autorizada queda en el equipo la primera vez (al entrar, al abrir Mis eventos o el panel). Quien coorganiza puede todo lo del panel y el borrador (editar, publicar, importar, operar el día) salvo sumar o sacar personas y pedir el enlace con la clave: esas rutas le contestan 403 `owner_only`, y lo mismo a quien entró con la clave. Mis eventos lista los propios y los que coorganizás, con la etiqueta "Coorganizás", y arriba "Tu cuenta: G...XXXX" con "Copiar tu cuenta". **Lo que se guarda** (migración `020-coorganizadores.sql`, en los dos dialectos y con el acceso por fila en Postgres): `event_coorganizers` (evento, cuenta, quién la sumó, cuándo), `event_invites` (la huella SHA-256 de la ficha, nunca la ficha; quién la creó, cuándo vence, cuándo y quién la usó, cuándo se anuló) y `event_account_grants` (evento y cuenta pública G...). Ninguna llave ni correo. **Frenos:** veinte invitaciones y cuentas autorizadas abiertas por evento como mucho (409 `limit`), y preguntar por una ficha que no existe, o aceptarla, cuenta como una entrada fallida en el freno por IP de entrar (`organizerLoginAttempts`). Las pruebas están en `tests/coorganizar.test.mjs`.
- **Frenos.** Ciento veinte entradas fallidas por IP en diez minutos frenan esa IP (`organizerLoginAttempts`), y doscientas entradas por IP por hora, aunque salgan bien (`organizerSessionAttempts`): cada llave nueva sería una cuenta nueva con su propio tope. Los números son altos porque una IP es el wifi entero de un evento, y una firma no se adivina probando. Un pedido que no trae una prueba contesta 400 y no cuenta. Cada intento gasta además un desafío de un solo uso. Con Pollar apagado, `POST /api/organizador/entrar` contesta 503 `pollar_off` y `/admin` es la lista de paneles, que se abren con la clave de cada evento.

Las pruebas están en `tests/organizador.test.mjs` (sin red, en los tres motores): entrar por la ruta con una llave local que firma el desafío, la cookie que abre Mis eventos, crear sin la clave de la casa, el panel propio y la pantalla en vivo con la sesión y el ajeno con 401, la sesión vencida, el tope por día, el tope en una ráfaga, dos eventos con el mismo nombre a la vez, el tope por IP, el freno a las entradas, el nombre limpio, compartir el panel, a dónde vuelve `/admin`, entrar y salir desde otro sitio (403), salir, el desafío usado dos veces y Pollar apagado. Las capturas salen con `node scripts/capturas-organizador.mjs` (abajo, "Probarlo"). Lo que no se puede probar sin una persona: entrar con una cuenta de Google real.

Lo probado de la inscripción: el lado del servidor de punta a punta contra la red de prueba en `pnpm e2e`, con una llave local que hace de billetera de Pollar (firma el desafío y la autorización), y en `tests/cuenta-propia.test.mjs` sin red: el desafío, la verificación de la firma, que un desafío no sirva dos veces, que una firma de otra cuenta no valga y que una autorización cambiada o de otra llave no se mande. Lo que no se puede probar sin una persona: entrar con una cuenta de Google real, y que el firmante de Pollar acepte la autorización del contrato del evento.

### Probar Google a mano

1. En `app/.env.local`, `RUMBO_ACCOUNTS=pollar` (la clave publicable ya está). La base, la de siempre: SQLite.
2. `pnpm seed -- --refresh`, para que el evento de muestra apunte a los contratos del despliegue actual (tienen cupo de mil; si algún día se llenan con las corridas de prueba, `pnpm seed -- --contratos-nuevos` le despliega un contrato gratis y uno pago nuevos, en medio minuto).
3. `pnpm dev`, y abrir `http://localhost:3000/e/hackaton-comunidad` (con `localhost`, que es el dominio que tiene permitido la app de Pollar; `127.0.0.1:3000` también está permitido).
4. "Inscribirme" en la entrada gratis, y "Entrar con Google". Se abre una pestaña con Google: elegir la cuenta. Esa pestaña termina en `/entrar/listo` y se puede cerrar. En la pestaña de la inscripción tiene que decir "Entraste como <tu correo>", con tu nombre y tu correo escritos. Si dice "Estamos creando tu cuenta de Stellar", esperar unos segundos.
5. "Confirmar inscripción". Autorizar la firma que prueba que la cuenta es tuya y después la que autoriza la inscripción, leyendo el motivo en el mismo lugar del botón. Entre ambas se ve "Preparando tu inscripción"; al terminar, "Anotándote en el evento" y la credencial. Probar también **Cancelar**: no debe continuar ese paso y debe dejar reintentar. El correo con el enlace queda en `data/correos/`.
6. La credencial quedó en la cuenta de Pollar: `node -e "const {DatabaseSync}=require('node:sqlite');console.log(new DatabaseSync('data/rumbo.db').prepare('SELECT w.public_key, w.provider, p.account, p.tx_hash FROM wallet_links w JOIN passes p ON p.person_id = w.person_id').all())"` muestra la cuenta ligada (la misma que el panel de Pollar le da a ese usuario), la del pase y la transacción, que se puede abrir en `https://stellar.expert/explorer/testnet/tx/<tx_hash>`.
7. La entrada paga: volver al evento y "Comprar" en "Con almuerzo", y "Pagar 10 USDC de prueba". Si falta la línea de confianza, autorizar que la cuenta reciba USDC de prueba (no paga todavía la entrada). Después el servidor le da saldo de prueba, vuelve a probar la cuenta y pide autorizar la inscripción con el pago indicado.
8. Con el correo: "Salir", "Inscribirme" otra vez con otro correo que no tenga Google, "Entrar con mi correo", el código que llega y "Entrar".
9. Recargar la página después de entrar: la sesión sigue, pero el nombre y el correo no vuelven escritos (Pollar los tiene solo en memoria).
10. En `/admin`, entrar con Google y repetir con correo. "Entrar al panel" pide autorizar la prueba de la cuenta, sin pago; cancelar no abre la sesión de organizador. Autorizar lleva a Mis eventos. Probar "Usar otra cuenta" antes de entrar y "Cerrar sesión" desde el panel; no debe quedar ningún pedido de firma utilizable de la sesión anterior.

Si algo falla, la consola del navegador dice `[pollar] ...` con lo que contestó Pollar, y la del servidor `[inscripcion] <motivo>: <detalle>`. Si dice "Tu cuenta no autorizó la inscripción", el firmante de Pollar rechazó la autorización: Pollar firma por las cuentas que custodia solo lo que permite la política de la app (contratos y funciones) y con un vencimiento acotado. Cada evento tiene su propio contrato, con `register` (gratis) o `buy` (paga, que adentro llama a `transfer` del contrato del USDC de Circle, `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`).

## El recorrido

| Pantalla | Qué hace |
|---|---|
| `/` | La landing: la fuente es `site/`, y `scripts/copiar-sitio.mjs` la copia a `public/` antes de `pnpm dev`, `pnpm demo` y `pnpm build`. Con `RUMBO_CHAIN=solana`, la lista de eventos |
| `/numeros` | Los números públicos, también de `site/` |
| `/eventos` | La lista de eventos |
| `/entrar` | El ingreso, el mismo para quien asiste y para quien organiza |
| `/cuenta` | Mi cuenta: las credenciales de la persona, los eventos que organiza y salir |
| `/e/<evento>` | El afiche y las entradas, cada una con su único botón |
| `/e/<evento>/inscripcion?entrada=<id>` | Nombre y correo, y una sola acción: "Confirmar inscripción" o "Pagar 10 USDC de prueba" |
| `/e/<evento>/listo?pase=<id>&k=<clave>` | "Inscripción lista" o "Entrada paga", y el enlace a la credencial |
| `/p/<pase>?k=<clave>` | La credencial: el QR que se renueva solo cada 20 segundos (también sin conexión), el nombre, "Credencial N de M", el estado y lo que le toca a la persona. "Descargar en SVG" baja la versión para imprimir, con un QR fijo marcado como impresa |
| `/scan` | El escáner del voluntario: el código del puesto, la cámara, los tres veredictos, la cola local. Instalable, funciona sin red. En la puerta, además, el respaldo manual: buscar a alguien por nombre o correo, marcarle la entrada o agregarlo |
| `/admin` | Entrar como organizador (con Google o con el correo, por Pollar) y Mis eventos: cada uno con su panel o su borrador, y "Crear evento". Con `?volver=/admin/<evento>`, después de entrar vuelve ahí. Con Pollar apagado, la lista de paneles, que se abren con la clave de cada evento |
| `/admin/<evento>` | El panel de quien organiza: contadores en vivo, canjes por franja, códigos de puesto, pases, dobles, CSV y el contraste con la cadena. Entra con la clave del evento o con la sesión de la cuenta que lo creó o lo coorganiza. Para la dueña, "Tu equipo". Si quedaron credenciales del equipo por preparar, "Terminar de preparar" |
| `/admin/nuevo` | Armar un evento desde una plantilla: elegirla, contar lo básico, y queda el borrador |
| `/admin/<evento>/armar` | El borrador: cómo termina el enlace del evento, "Ver cómo va a quedar", credenciales, canjes, puestos y topes; "Publicar el evento" |
| `/admin/<evento>/publicando` | Publicar con el avance a la vista: "Preparando tu evento: 2 de 5", y apenas abre, el enlace entero con "Copiar el enlace" como acción principal, "Ver la página" e "Ir al panel". Un borrador arranca solo únicamente si se llegó desde "Publicar el evento"; si no, pide el botón |
| `/e/<evento>?vista=1` | La vista previa de un borrador, solo para quien tiene acceso a su panel, con el aviso arriba y la inscripción apagada. Sin acceso, el borrador no existe (404) |
| `/admin/invitacion#<ficha>` | La invitación a coorganizar un evento (la ficha en el fragmento, nunca en la ruta) |
| `/admin/<evento>/importar` | Importar la lista de Luma o de Bevy; cada persona recibe su enlace (por correo cuando el servicio exista; mientras tanto, se baja en CSV) |
| `/e/<evento>/equipo` | La inscripción por equipos de la hackatón |
| `/admin/<evento>/informe` | El informe para quien auspicia: números, nunca personas, con hoja de impresión |
| `/informe/<enlace>` | El mismo informe, para mandárselo a quien auspicia: sin clave ni cuenta. Quien organiza hace el enlace y lo corta desde su informe |
| `/admin/<evento>/stands` | Stands y ruta: un stand por auspiciante con su código, la meta de la ruta y los números de cada uno |
| `/stand/<código>` | El panel de quien atiende un stand: sus visitas y los contactos de quienes aceptaron compartirlos, con calificación, nota y CSV |
| `/vivo/<evento>` | La pantalla en vivo para proyectar: quienes entraron, almuerzos y merch entregados, el ranking de la ruta y el espacio del sorteo. Quien organiza la abre con su clave y copia el enlace para el proyector (`?pantalla=`), que muestra la pantalla y nada más |
| `/v/<pase>?c=<código>` | La verificación pública de un certificado de asistencia: si esa persona entró, cuándo, y el enlace a su entrada en el registro público |

Al terminar el evento, `pnpm informe`, `pnpm certificados` y `pnpm paquete-embajadores` arman en PDF el informe del evento (para quien organiza, quien auspicia y el programa de embajadores de Stellar), un certificado verificable por persona que entró y el paquete para el capítulo. Todo eso, con sus plantillas de XeLaTeX y sus ejemplos, está en [informes/](informes/README.md).

Cada parte tiene su guía: [la inscripción y la credencial](src/server/evento/README.md), [el escáner](src/app/scan/README.md), [el panel](src/app/admin/README.md) y [los stands y la ruta](src/app/stand/README.md). La API:

| Ruta | Qué hace |
|---|---|
| `GET /api/evento/<evento>` | Lo público del evento, sus entradas y su catálogo de beneficios |
| `POST /api/evento/<evento>/inscripcion` | Inscribe o cobra, igual que el formulario |
| `GET /api/pase/<pase>?k=<clave>` y `/svg` | La credencial como datos, y para imprimir |
| `POST /api/scan/open` y `/api/scan/sync` | El escáner: abrir el puesto con su código (recibe la foto del evento y una ficha de sesión de treinta y seis horas, atada al código), y subir la cola con esa ficha. Los códigos vencen un día después del evento |
| `POST /api/scan/anotar` | La puerta avisa cada entrada apenas dice "Entró", sin esperar: el servidor la comprueba como el sync y la anota en el espejo sin ir a la cadena, así la mesa ya la ve. Una mesa, con señal, pregunta ahí por cada canje antes de decir "Canjeado": el servidor lo admite de una sola vez y contesta ok, "ya canjeado" con su hora o "no quedan" (sin respuesta en 2,5 s, la mesa sigue como sin red). El sync lo lleva al contrato después, con el mismo `clientId` |
| `POST /api/scan/buscar` y `/api/scan/agregar` | El respaldo de la puerta (solo con la sesión del puesto Puerta): buscar por nombre o por el correo entero, e inscribir gratis a quien llegó sin credencial |
| `GET /api/hora` | La hora del servidor, para que una credencial con el reloj desfasado arme el QR de la ventana que corresponde |
| `GET /api/admin/<evento>` y `/csv`, `POST .../cadena`, `.../entrar`, `.../salir`, `.../puestos`, `.../escaneres` | El panel: el estado en JSON, la lista en CSV, el contraste con la cadena (de a uno por evento: con otro en curso contesta 409 `busy`), la sesión, un código de puesto nuevo en lugar de uno que se filtró y sacar a un celular de su puesto sin cambiar el código a los demás (su ficha contesta 401 `session_revoked` y los demás siguen) |
| `GET` y `POST /api/admin/<evento>/stands` | Stands y ruta: leer, y agregar, cambiar o sacar un stand, cambiarle el código, fijar la meta y sacar a alguien de la pantalla en vivo |
| `GET` y `POST /api/pase/<pase>/ruta?k=<clave>` | La ruta de una credencial, y la respuesta de la persona a la pregunta de permiso o cómo quiere aparecer en la pantalla |
| `GET /api/stand/<código>`, `POST .../contacto`, `GET .../csv` | El panel del stand en JSON, la calificación y la nota de un contacto, y el CSV |
| `GET` y `POST /api/vivo/<evento>`, `GET` y `POST .../sorteo` | La pantalla en vivo en JSON (con la clave del panel o con el enlace del proyector, `?pantalla=`; `POST` cambia ese enlace), y la lista del sorteo (JSON con huella y algoritmo, o `?formato=csv`; `POST` la congela o vuelve a la viva) |
| `POST /api/admin/<evento>/importar` y `GET .../asistencia` | Importar una lista (vista, importar y tandas de correos) y bajar la asistencia en la forma de Bevy |
| `POST /api/organizador/entrar` y `/salir` | La cuenta de organizador: entrar con la prueba de la cuenta propia (abre la sesión en la cookie) y cerrar la sesión. Solo desde la propia app: de otro sitio, 403 |
| `POST /api/admin/<evento>/compartir` | El enlace con la clave del evento, para quien no tiene cuenta (la arma si no existía). Pide lo mismo que el panel, y solo desde la propia app; quien coorganiza con su cuenta recibe 403 |
| `POST /api/admin/<evento>/publicar` | Un paso de publicar: crea el contrato de un tipo de credencial y contesta el avance (`published`, `done`, `total`, `publicDone`, `publicTotal`) y la página pública (`path`); 409 `busy` si otro paso está corriendo, 422 si al borrador le falta algo, 502 si el despliegue falló. Pide lo mismo que el panel, solo desde la propia app |
| `GET` y `POST /api/admin/<evento>/equipo` | Tu equipo, solo para la dueña: invitar, autorizar una cuenta, sacar y anular |
| `POST /api/organizador/invitacion/estado` | Cómo está una invitación (la ficha en el cuerpo), sin gastarla |
| `POST /api/organizador/invitacion` | Aceptar una invitación con la sesión de organizador (la ficha en el cuerpo) |
| `POST /api/mcp` | El servidor MCP por HTTP, con las mismas herramientas para el asistente (abajo, "El servidor MCP") |

## El kit listo

Una comunidad arma su evento en dos minutos con una plantilla y trae su lista desde donde ya inscribe (Luma, Bevy). Todo está en `src/server/kit/` y `src/components/kit/`; los textos, en `src/i18n/kit.ts`; las tablas nuevas, en `src/server/migrations/007-kit.sql`. Los eventos son gratis por defecto: lo pago (la entrada con polera, el kit del taller) es opcional y viene apagado.

### Plantillas

`/admin/nuevo` elige entre seis plantillas y pide lo básico (nombre, día y hora, ciudad, quién organiza, cuántos lugares). Crea un **borrador**: el evento, sus tipos de credencial, sus canjes y lo que trae cada tipo. El borrador no se ve en la página pública hasta que se publica.

| Plantilla | Dura | Lugares | Qué trae |
|---|---|---|---|
| DevFest | 1 día | 300 | Almuerzo, refrigerio, café del auspiciante; cena para oradores, mentoría y organización; polera para oradores |
| Build with AI | 1 día | 150 | Almuerzo, refrigerio, café del auspiciante; cena para mentoría y organización |
| Día de la Mujer (IWD) | 1 día | 120 | Almuerzo, refrigerio, café del auspiciante; cena para oradoras, mentoras y organización |
| Hackatón | 2 días | 200 | Desayuno, almuerzo, refrigerio y cena del día 1 y del día 2, cada franja un canje distinto; mentoría y jurado; **inscripción por equipos** |
| Meetup | 3 horas | 60 | Refrigerio y café del auspiciante |
| Taller | 4 horas | 40 | Refrigerio; kit del taller opcional |

Todas traen además el premio del sorteo (no viene con la credencial: lo ganan quienes salen en el sorteo) y los puestos del escáner, que salen de los canjes: la puerta y una mesa por canje (almuerzo, refrigerio, merch, premios...). La entrada paga ("con polera", "con kit") existe en todas, apagada, a 10 USDC de prueba.

`/admin/<evento>/armar` es el borrador: cada tipo de credencial se enciende o se apaga, se renombra y se le tilda lo que trae; cada canje tiene su nombre, su puesto y cuántos hay (el tope). "Publicar el evento" guarda y lleva a `/admin/<evento>/publicando` (abajo, "Publicar por pasos"); el evento recibe inscripciones apenas el asistente tiene su contrato. Arriba del borrador está **el enlace del evento**: el comienzo fijo (el sitio y `/e/`) y el final editable, en minúsculas, números y guiones, de 3 a 60, que no choque con otro evento ni con una palabra que usa la app (`nuevo`, `invitacion`, `publicando`...; `src/server/kit/direccion.ts`, validado en el servidor y con la restricción única de la base si dos lo piden a la vez). Se cambia solo antes de publicar: después rompería los enlaces y los QR ya repartidos, y la pantalla lo dice. Al cambiarlo, la dirección vieja queda anotada (`event_slug_aliases`, migración `020-direcciones-y-contratos.sql`): `/admin/<vieja>` (y sus páginas, y `/api/admin/<vieja>/entrar`, el enlace para compartir el panel que se pasó antes) llevan a la nueva, la cookie de la clave con el nombre viejo sigue sirviendo, el MCP la encuentra, y ningún otro evento la puede tomar (ni cambiando la suya ni al crearse). Si el enlace probado no sirve, el campo vuelve con lo que se probó y el aviso lo nombra. Un evento nuevo cuyo nombre da un final corto o reservado lleva el sufijo `-evento`. **"Ver cómo va a quedar"** guarda y lleva a `/e/<evento>?vista=1` en la misma pestaña (vuelve con "Volver al borrador"), con las cabeceras de las páginas privadas: la página pública tal como va a quedar, con un aviso arriba y los botones de inscripción apagados, solo para quien tiene acceso al panel (la dueña, quien coorganiza, la clave); para el resto un borrador sigue sin existir (404) y no se indexa. Enter en un campo del borrador guarda (un botón de guardar invisible va primero en el formulario): no abre la vista previa ni publica. **Varias personas editando:** el formulario lleva el id del evento (no su dirección, así un cambio de enlace en el medio no rompe el guardado) y la huella del borrador como se mostró (`draftVersion`); si alguien del equipo guardó en el medio, no se pisa lo suyo: vuelve al borrador con "Alguien del equipo guardó cambios mientras editabas". Guardar nunca lleva a la portada pública. Crear eventos lo controla `RUMBO_CREATE_KEY` (la "clave de la casa"): vacía, está abierto en desarrollo y cerrado en producción. Con la cuenta de organizador (arriba, "La cuenta de organizador") no hace falta la clave: el tope es `RUMBO_EVENTS_PER_DAY` por cuenta y por día.

### Publicar por pasos

Un meetup trae cinco tipos de credencial (con todo prendido, más) y cada uno necesita su contrato: desplegarlos todos en un solo pedido tardaba más de un minuto con la pantalla quieta (4-nov-2026). Ahora publicar va de a un contrato por pedido (`publishStep` en `src/server/kit/publicar.ts`):

1. **El orden.** Primero los tipos que se inscriben desde la página (el asistente, `isPublicKind`), después el resto en su orden (`deployOrder`). Apenas todos los del asistente tienen su contrato, el evento queda publicado y su página abre, aunque falten los del equipo.
2. **El turno.** Cada paso toma el turno exclusivo `publish:<evento>` (`tryExclusive`, en la base, así vale entre instancias), valida el borrador como siempre (asistente gratis, cupo de 1 a 1000) y despliega uno solo. Si otro paso tiene el turno, contesta `busy` sin esperar. Cada contrato nace con lugar para 64 canjes (`CONTRACT_BENEFIT_SLOTS`, el máximo que acepta el contrato), tenga los que tenga tildados su tipo: el contrato no se agranda nunca, y así un canje sumado con el evento publicado tiene su número; no cuesta más, porque cada credencial guarda solo lo que canjeó. Un contrato ya creado no gana lugar: los eventos publicados cuando todavía se pedía la cuenta justa de canjes (hasta mediados de noviembre de 2026) siguen con esa cuenta, y se ve en `benefits` de lo que contesta `info()`. Guardar el borrador toma el mismo turno, para que un paso no despliegue con un precio que cambia debajo; y si un publicar a medias ya le había creado el contrato a un tipo y en el borrador cambian su precio o sus canjes, ese contrato (sin nadie inscripto) se deja y al publicar se crea otro.
3. **La pantalla.** La acción "publicar" del borrador guarda y lleva a `/admin/<evento>/publicando` (`src/components/kit/Publicando.tsx`), que pide `POST /api/admin/<evento>/publicar` en bucle y muestra el avance con palabras y una barra. Si un paso falla, reintenta solo dos veces y después ofrece "Reintentar"; con `busy` espera y vuelve a pedir. Apenas abre: "Tu evento ya está publicado", el enlace entero (en el celular baja de renglón, así se ve el final elegido) con "Copiar el enlace" como acción principal, "Ver la página" e "Ir al panel", y una línea chica "Terminando las credenciales del equipo: 3 de 4" que no frena nada. Si se cierra la pestaña, el panel dice qué tipos faltan, por su nombre, con "Terminar de preparar", que vuelve a esa pantalla y sigue desde donde quedó. El enlace del evento queda además en el panel, debajo del título, y en Mis eventos cada evento publicado tiene "Copiar el enlace".
4. **Un enlace no publica.** `/publicando` es un GET que cualquier sitio puede abrir, y la cookie de la sesión viaja en esa navegación. Por eso un borrador arranca solo únicamente si quien llega tocó "Publicar el evento": esa acción deja la cookie `rumbo.publicar` (SameSite=Strict, con el id del evento, dos minutos) que el primer paso borra (`src/server/kit/publicar-pedido.ts`). Si no está, la pantalla pregunta "¿Publicamos tu evento?" con el botón. Ya publicado, arranca sola: terminar las credenciales del equipo no cambia nada que se vea.
5. **Un tope de contratos por borrador.** Cada contrato creado queda anotado en `event_contracts` (evento, tipo, contrato y fecha, `src/server/kit/contratos-del-evento.ts`), usado o no. Un publicar a medias seguido de cambiar el precio o los canjes de una credencial ya preparada (o apagarla) deja su contrato sin usar; guardar el borrador deja descartar así hasta tres (`MAX_DISCARDED`) y después contesta "preparadas": lo ya preparado queda como está hasta publicar. Y un paso no despliega para un borrador que ya creó tantos contratos como tipos más tres (422 `too_many_contracts`). Sin esto, sacar y poner un canje creaba un contrato por vuelta, a costa de la cuenta patrocinadora y esquivando el tope de eventos por día.
6. **Las credenciales del equipo, en el momento.** Si alguien emite una credencial de un tipo que todavía no tiene contrato, se crea ahí (`ensureTicketTypeContract`, con el mismo turno, esperándolo si otro paso lo tiene, así nunca hay dos contratos para un tipo): al activar una lista importada (`activateOne` en `importar.ts`; si no se puede, esa persona queda como fallida para reintentar), y cuando una credencial importada del equipo se inscribe por la página (`registerForEvent`). La puerta y la inscripción por equipos usan la entrada del asistente, que ya tiene el suyo al abrir. Importar ya no pide que el tipo tenga contrato.
7. **Lo que no cambia.** `publishEvent` es el bucle de `publishStep` con el turno tomado todo el tiempo: lo usan el servidor MCP (que ahora también termina un evento publicado desde la pantalla al que le faltan las del equipo) y las pruebas. El desplegador de verdad es `networkProvisioner`; las capturas y las pruebas con la app adentro ponen uno de mentira en `globalThis.__rumboProvisioner`, que en producción se ignora.

**Medido en la red de prueba** (6-nov-2026, `next dev` en el puerto 3500 con una base nueva y Chrome sin interfaz): un meetup desde la plantilla, con sus cinco tipos, quedó publicado a los **17 segundos** de tocar "Publicar el evento" y terminó todo a los **70 segundos**. Cada paso es un despliegue (de 10 a 13 segundos medidos solos: lo que tarda la red en confirmar) más el aviso a Pollar de ese contrato. Las pruebas están en `tests/publicar-rapido.test.mjs`: el orden, que el evento abra con los del asistente, el turno con dos pasos a la vez, el contrato del equipo creado en el momento por cada camino, la ruta con y sin acceso y desde otro sitio, la vista previa y el enlace personalizable. Las capturas: `node scripts/capturas-publicar.mjs`.

### Credenciales por tipo

Cada tipo de entrada es un tipo de credencial: asistente, oradora u orador, mentora o mentor, jurado, voluntaria o voluntario, organización y auspiciante (`src/lib/credential-kinds.ts`). Cada tipo trae sus propios canjes: el jurado y la mentoría tienen cena, quien es voluntario tiene su polera de staff. La credencial en pantalla y la que se imprime llevan el tipo en grande (la banda de arriba cambia de color si no es asistente) y el equipo si lo hay; el escáner lo muestra en cada veredicto. **Solo el asistente se inscribe desde la página pública**: las demás se entregan por invitación, importando la lista.

### Importar desde Luma y desde Bevy

`/admin/<evento>/importar` (el evento tiene que estar publicado): se sube el CSV, se revisa lo que se leyó (con las tres primeras filas tal como se leyeron, para que se note un archivo con las tildes rotas), se eligen los estados que entran (por defecto, aprobadas o confirmadas) y qué credencial recibe cada tipo de entrada de la lista, y se importa. Cada persona recibe su enlace (por correo cuando el servicio exista; mientras tanto, se baja en CSV), **de a tandas de cinco** (la pantalla las pide una tras otra con su barra de avance). Al final: "Importadas 142, salteadas 6 duplicadas, 3 con correo inválido". Una credencial que no se pudo preparar queda pendiente y pasa al final de la fila, así no frena a las que vienen atrás; se vuelve a intentar cuando ya salieron las demás. La que no sale nunca es la de quien ya entró alguna vez con su cuenta propia con ese correo: el servidor no firma por esa persona. Con Pollar prendido conviene cruzar la lista con esas personas antes de importar, y a ellas importarlas con otro correo.

- **Si se corta, se retoma.** La pantalla recuerda la importación en curso en ese navegador y, al volver, ofrece seguirla. Y si se perdió (otra computadora, otro navegador), volver a subir el mismo archivo retoma lo que quedó pendiente: la vista previa lo dice ("quedaron pendientes de una importación anterior") y esas credenciales pasan a la importación nueva, sin crear ninguna de más.
- **Sin servicio de correo, los enlaces se bajan.** Mientras el servidor no tenga con qué mandar correos (hoy, en producción: Resend está por hacer), la importación prepara igual cada credencial y cuenta aparte "con enlace, sin correo"; "Descargar enlaces (CSV)" baja nombre, correo y enlace personal para mandarlos a mano. Nunca se anuncia un correo que no salió.
- Una persona no se duplica: el mismo correo dos veces en el archivo entra una vez (sin importar mayúsculas, espacios, caracteres invisibles ni, en Gmail, los puntos o lo que sigue a un "+"), y quien ya tiene credencial en el evento no se toca (ni su entrada, ni sus canjes, ni su tipo): **volver a importar no pisa los check-ins ya hechos**. A quien ya existía como persona no se le cambia el nombre, y una credencial importada como oradora o jurado no pasa a asistente si esa persona después se inscribe por la página: queda inscripta en el contrato de su propia entrada, con sus beneficios (y si la suya es una entrada paga y eligió la gratis, se le pide que elija la suya).
- El lector se planta ante un archivo roto o armado para hacerlo trabajar de más: más de 1000 letras en una celda, más de 100 columnas o más de 5000 filas se rechazan con un aviso claro (partir el archivo), las líneas vacías no cuentan como filas y una coma final en cada fila no corre las columnas.
- La cuenta de Stellar se crea igual que en la inscripción; a la cadena no va ningún dato personal.
- Lo que la lista trae de más se ignora. Se importa solo a los tipos de entrada gratis.

Las columnas se buscan por nombre, sin importar mayúsculas, tildes ni si se separa con espacio o con guion bajo. Lo que lee de cada plataforma:

| Qué | Luma | Bevy |
|---|---|---|
| Nombre | `name`, o `first_name` y `last_name` | `First Name` y `Last Name` (o `Name`) |
| Correo | `email` | `Email` |
| Estado | `approval_status`: `approved` entra; `pending_approval` e `invited` son pendientes; `declined` rechazada | `Attendee Status` o `Registration Status`: `Registered`, `Checked In` y `Attended` entran; `Waitlisted` es lista de espera; `Cancelled` cancelada |
| Tipo de entrada | `ticket_name` | `Ticket Type` |
| Dieta (opcional) | una pregunta de la inscripción con "dieta", "alimentaria" o "alergia" en el título | igual (`diet`, `dietary`, `allergy`) |

El resto (teléfono, fechas, URL del QR, pagos, cupón, UTM, respuestas, empresa, cargo, capítulo) se ignora. La lista se reconoce como de Luma por `api_id`, `guest_id`, `qr_code_url` o `approval_status` con `checked_in_at`, y como de Bevy por `Chapter`, `Event ID`, `Event Name`, `Attendee ID`, `Registration Date` o el estado del asistente; cualquier otro archivo con una columna de correos (en castellano también: `nombre`, `correo`, `estado`) se importa igual. Una entrada que se llama como un tipo de credencial (`Speaker`, `Mentor`, `Jurado`, `Volunteer`, `Sponsor`, `Orador`...) va sugerida a ese tipo, y quien organiza lo puede cambiar antes de importar.

El lector (`src/server/kit/csv.ts`) entiende comillas, nombres con coma, punto y coma de Excel en español, BOM, UTF-16 y Windows-1252, filas más cortas o más largas que el encabezado. Sus pruebas, pasadas a `node --test`, están en `tests/kit-csv.test.mjs`. **Sin verificar con un export real:** los nombres de las columnas de Luma salen de su ayuda y de exports reales; los de Bevy son una inferencia, porque su documentación pública no los lista. Si una columna no se reconoce, la lista se importa igual mientras tenga correos.

Los CSV de ejemplo, inventados, están en `tests/fixtures/` como `luma-invitados.csv.txt` y `bevy-asistentes.csv.txt`: terminan en `.txt` porque el auditor de subida frena cualquier `.csv` (puede traer personas reales).

### Comidas por franja, topes, dieta y asistencia

- **Comidas por franja.** En un evento de varios días cada comida es un canje distinto (`Desayuno, día 1`, `Almuerzo, día 1`...). El panel muestra, en "Canjes por franja", cuántas personas canjearon cada uno, para pedir la comida justa.
- **Tope por canje.** Cada canje puede tener un total (150 poleras). El panel dice cuántas quedan y avisa cuando se acaban; el escáner de esa mesa baja el total que sabe el servidor, descuenta lo que ese escáner ya entregó sin conexión y, cuando no queda ninguna, responde "no corresponde" y no anota nada. El tope no se puede hacer cumplir desde el servidor (dos mesas sin red deciden cada una por su cuenta, y la polera ya se entregó), pero sí se detecta: el canje que se pasa queda registrado con el aviso `stock_exceeded`, el escáner lo muestra ("avisale a quien organiza") y el panel dice "pasadas por N" en vez de recortar a cero.
- **Dieta.** La inscripción (y una pregunta de la lista importada) puede traer una restricción de dieta, opcional. Se guarda en la credencial y solo viaja a los escáneres de los puestos de comida (el almuerzo, y lo que la plantilla marcó como desayuno, refrigerio o cena: `isFoodBenefit` en `src/server/kit/plantillas.ts`), donde sale en grande. La mesa del café del auspiciante o de una taza no la recibe.
- **Asistencia.** `GET /api/admin/<evento>/asistencia` baja un CSV con la forma de una lista de Bevy (`First Name`, `Last Name`, `Email`, `Ticket Type`) y la columna `Attended` (`Yes` o `No`) que piden las ligas de hackatones, más `Checked In At`, `Credential Type` y `Team`. Los GDG pueden devolverla a su plataforma.
- **Equipos.** La hackatón se inscribe en `/e/<evento>/equipo`: nombre del equipo y hasta cinco integrantes; cada uno recibe su propia credencial (el enlace por correo, cuando el servicio exista). El equipo se ve en la credencial, en el panel y en el escáner. Un equipo que ya existe se puede volver a mandar (para reintentar si la red falló para alguien, o para sumar gente), pero el pedido tiene que traer a todos los que ya están: quien conozca el correo de un solo integrante no mete gente en un equipo ajeno, y el equipo nunca pasa de cinco contando a quienes ya están.

Lo que el kit **no** hace todavía: cambiar el tope de un canje o los precios después de publicar, importar a una entrada de pago, ni leer un `.xlsx` (hay que exportar CSV). `networkProvisioner`, el que despliega el contrato de cada entrada, ya corre contra la red de prueba: `pnpm e2e -- --contratos nuevos` despliega con él los dos contratos de la corrida, y `pnpm seed -- --contratos-nuevos` los del evento de muestra; publicar un evento desde el panel con él todavía no se probó de punta a punta.

## El servidor MCP

El asistente que ya usás puede operar tu evento con las mismas funciones que usan las pantallas: armarlo desde una plantilla contándolo en palabras, cargar la lista de Luma o de Bevy y leer los números, el informe para quien auspicia y la lista del sorteo (reenviar los enlaces de las credenciales, cuando el servicio de correo exista). Es gratis para tus propios eventos, igual que la API; el pago por uso queda para las plataformas y agentes que crean eventos a volumen. Todo vive en `src/server/mcp/`: `herramientas.ts` hace cada cosa con el código del servidor (nunca una copia) y `servidor.ts` las registra con su esquema y su descripción, en inglés, que es lo que lee el modelo. Las pruebas están en `tests/mcp.test.mjs`.

Hay dos maneras de conectarlo, y las dos llegan al mismo servidor:

- **Por HTTP**, contra tu Rumbo (`pnpm dev`, o el desplegado): `POST /api/mcp`, Streamable HTTP sin sesiones (cada pedido se contesta en JSON, así en Vercel da lo mismo en qué instancia caiga). La clave de organizador va en la cabecera `Authorization: Bearer <clave>`; la clave de la casa, si hace falta para crear eventos, en `X-Rumbo-Create-Key`. Sin cabeceras sirve igual para descubrir las herramientas y para lo público.
- **Por stdio**, en tu máquina: `pnpm mcp` (`scripts/mcp.mjs`) es un puente que el asistente levanta como proceso y que habla con `/api/mcp` del Rumbo que diga `RUMBO_BASE_URL` (`http://localhost:3000` si no se dice), con `RUMBO_ORGANIZER_KEY` y, si ese servidor la pide para crear eventos, `RUMBO_CREATE_KEY`. La clave viaja solo entre tu máquina y tu servidor, y las herramientas siguen en un solo lugar.

La configuración es la misma en el asistente de escritorio, en el de la terminal y en el del editor: una entrada en `mcpServers` del archivo de servidores MCP de cada uno (el archivo de configuración de la app de escritorio; `.mcp.json` en la carpeta del proyecto, o el comando `mcp add`, en la terminal; el `mcp.json` del editor):

```json
{
  "mcpServers": {
    "rumbo": {
      "command": "node",
      "args": ["C:/ruta/a/rumbo/app/scripts/mcp.mjs"],
      "env": {
        "RUMBO_BASE_URL": "http://localhost:3000",
        "RUMBO_ORGANIZER_KEY": "LA-CLAVE-DEL-PANEL-DE-TU-EVENTO"
      }
    }
  }
}
```

Los clientes que hablan HTTP directo (el de la terminal y el del editor, entre otros) pueden saltear el puente:

```json
{
  "mcpServers": {
    "rumbo": {
      "type": "http",
      "url": "https://<tu-rumbo>/api/mcp",
      "headers": { "Authorization": "Bearer LA-CLAVE-DEL-PANEL-DE-TU-EVENTO" }
    }
  }
}
```

Las herramientas, y qué clave pide cada una (la de organizador es la del enlace del panel, `?k=`; también se puede pasar en cada llamada como `organizer_key`):

| Herramienta | Qué hace | Clave |
|---|---|---|
| `list_templates` | Las seis plantillas con lo que trae cada una: credenciales, canjes, puestos, el premio del sorteo | Ninguna |
| `create_event_draft` | Crea el borrador desde una plantilla con lo básico (nombre, día y hora, ciudad y lugar, quién organiza, cupo) y devuelve el borrador, la clave de organizador del evento nuevo y el enlace para revisarlo en `/admin/<evento>/armar` | La de la casa (`RUMBO_CREATE_KEY`), como el formulario |
| `publish_event` | Publica el borrador: un contrato por tipo de credencial en la red de prueba, y la página pública abierta | La de organizador |
| `get_event` | Lo público del evento, sus entradas, canjes y puestos; con la clave, también un borrador, las credenciales por invitación y los contratos | Ninguna; la de organizador para un borrador |
| `import_guest_list` | Recibe el CSV como texto. Sin `confirm`, la vista previa: qué plataforma parece, qué columnas leyó, cuántas personas entran por estado y qué credencial recibe cada entrada. Con `confirm: true`, crea las credenciales y prepara la primera tanda (cuenta, contrato y correo, de a cinco) | La de organizador |
| `continue_import` | La siguiente tanda de una importación, hasta que `remaining` sea 0 | La de organizador |
| `resend_links` | Reenvía el enlace a quienes todavía no entraron, de a veinte, con el freno que ya existe: uno cada diez minutos por persona. Sale cuando el servicio de correo exista; en producción hoy no manda nada | La de organizador |
| `event_status` | Los números del panel: credenciales, quiénes entraron (cuántos), canjes por beneficio y por franja con su stock, dobles por código, los códigos de puesto y el último contraste con la cadena | La de organizador |
| `sponsor_report` | El informe para quien auspicia, del evento o de un stand: solo números | La de organizador |
| `draw_list` | La lista del sorteo: los códigos de quienes entraron, ordenados, con su huella SHA-256, igual que la pantalla en vivo | La de organizador |
| `chapter_package_summary` | El sí o el no de cada requisito del programa de embajadores: asistentes verificados, minutos de Stellar (se le pasan), comida por persona (se le pasa el gasto), y cuántos contactos se compartieron | La de organizador |

El prompt `describe_your_event` guía al asistente para armar un evento desde una frase: pedir lo básico que falte, elegir la plantilla, crear el borrador, mostrar el enlace para revisarlo y publicar recién cuando la persona aprueba.

Lo que conviene saber:

- **Ninguna herramienta devuelve nombres ni correos.** La lista de personas sigue en el panel, en el navegador. Y a la cadena no va nada personal, como siempre.
- **Una llamada, una tanda.** Importar y reenviar van de a tandas, como la pantalla; cada respuesta dice cuánto falta. En la red de prueba cada credencial importada tarda unos segundos (la cuenta, la inscripción en el contrato); si el asistente corta la llamada antes, bajá `batch_size`.
- **Publicar es real:** crea un contrato por tipo de credencial en la red de prueba, y tarda. El prompt y las descripciones le piden al asistente que pregunte antes.
- **La clave del evento nuevo** la devuelve `create_event_draft`; el asistente la usa en las llamadas que siguen, y después la podés dejar en `RUMBO_ORGANIZER_KEY` para no pasarla cada vez.
- `pnpm e2e:mcp` (`scripts/prueba-mcp.mjs`) corre el flujo entero contra la red de prueba con su propio servidor: por HTTP arma y publica un Build with AI, y por el puente de stdio importa el CSV de ejemplo, reenvía los enlaces, hace entrar a dos personas por la puerta y lee el estado, la lista del sorteo, el informe y el resumen para el capítulo. Deja la transcripción con los ids reales en [demo/mcp.txt](demo/mcp.txt).

## Recuperar pendientes del escáner (operación local)

Desde `app/`: `node scripts/sincronizar-pendientes.mjs --evento SLUG`. Seleccionar el evento explícitamente y comprobar la configuración del entorno: usa la base y la cadena habituales (Solana con `RUMBO_CHAIN=solana`, Stellar sin ella), sin cargar `.env`, y **puede enviar a la red de prueba**. Con SQLite, detener antes otros procesos que sincronicen esa base. `--help` no abre datos ni usa red.

Reenvía solo filas ya persistidas, entradas antes que canjes, de a una y con su `clientId` original. Consulta los hashes anteriores y usa la sincronización normal; lista rechazos sin forzarlos ni inventar check-ins. Devuelve JSON por fila y salida 0 si no queda nada, 1 si quedan registros para revisar, 2 ante uso inválido o fallo operativo. No agrega rutas públicas ni recupera colas que solo estén en celulares. [Detalle y precauciones](src/app/scan/README.md#recuperar-pendientes-ya-guardados-en-el-servidor). Pruebas sin red: `node --test tests/escaner-reenviar.test.mjs tests/escaner-reenviar-solana.test.mjs`.

## Mantener vivos los contratos publicados (Stellar Testnet)

Desde `app/`, con Node 24 y la configuración habitual de la base y del RPC en el entorno del proceso (no carga `.env`):

```sh
node scripts/extender-ttl.mjs --help
node scripts/extender-ttl.mjs            # informe sin firmar ni enviar
node scripts/extender-ttl.mjs --execute  # paga el servidor, con sus cuentas de prueba
```

Revisá primero el informe. La consulta no necesita `STELLAR_SPONSOR_SECRET`; el envío sí. Usá una base ya preparada: al abrir SQLite la app aplica sus migraciones habituales. Con SQLite, detené antes de enviar los demás procesos que usen la patrocinadora o sus canales. No se admite Solana ni la red principal.

Recorre los eventos publicados, incluso sin ventas. Agrupa por contrato (el del tipo de entrada o, en su defecto, el del evento), sin repetir cuentas activas o con entrada y sin las bajas. Consulta el vencimiento de instancia, WASM, lista de entradas y cada pase por separado. Con menos de 518 400 ledgers de margen (unos 30 días), `extend_ttl` lleva a unos 120 días las claves que toca. Manda hasta 25 cuentas por vez; si solo vence el contrato o la lista, manda una tanda vacía. Una operación también cubre el código compartido.

El JSON informa contratos, motivos (`due`), pases por extender (`holdersDue`), tandas y transacciones confirmadas. Salida 0: recorrido completo (sin `--execute` es solo un plan). 1: revisar `issues`; `Pass#N` indica posición en las cuentas únicas del contrato. `missing` significa que el RPC omitió la clave, no prueba que nunca haya existido; `archived` indica TTL vencido y `expires-now` que ya no llega al próximo ledger. Comprobá el despliegue y la base; si hay archivo, restaurá por separado antes de reintentar. La lista puede faltar hasta la primera entrada. 2: uso incorrecto o fallo operativo; el recorrido se detiene. Si figura `sending`, verificá en la red el resultado de esa tanda y repetí primero la consulta sin envío.

Ejemplo semanal de cron **no instalado**, solo para un entorno con las variables ya inyectadas. Evitá ejecuciones simultáneas y alertá ante cualquier salida distinta de cero:

```cron
15 4 * * 1 cd /ruta/rumbo/app && node scripts/extender-ttl.mjs --execute
```

## Probarlo

**Batería completa desde la raíz del repo:** `bash scripts/check.sh`. Hace falta
Node 24, el pnpm de `app/package.json` y Rust con Cargo, rustfmt y Clippy.
Antes, instalá las dependencias con `(cd app && pnpm install --frozen-lockfile)`.
Cerrá `pnpm dev` y corré una sola batería a la vez.

Comprueba el formato y el lint de los contratos, corre las pruebas del workspace
de Rust, revisa la sintaxis de los scripts, el service worker y la landing y
corre los cuatro pasos de CI de la app. Se detiene al primer error; solo el
código 0 indica que pasó todo. No necesita llaves ni usa la red de prueba.
Los recorridos contra testnet y las capturas se hacen aparte.

Comandos individuales desde `app/`:

```bash
pnpm typecheck                     # TypeScript estricto, sin errores
pnpm test                          # las pruebas sin red (tests/*.test.mjs, con node --test): cada una con su base propia y vacía
pnpm test:pg                       # las mismas, con la base en Postgres: en PGlite (Postgres en WASM, dentro del proceso) y con el driver de producción por la red
pnpm build                         # la app entera compila
pnpm verify                        # el flujo entero contra la red de prueba, con la app levantada o levantándola
pnpm e2e                           # lo mismo, siempre con su propio servidor, y reescribe demo/e2e-testnet.txt (abajo)
pnpm e2e -- --motor postgres       # lo mismo, con la base en Postgres
pnpm crowd                         # veinte personas se inscriben a la vez, y después un solo celular las hace entrar (sin llaves)
pnpm fair                          # una feria entera: seis stands le cobran sesenta veces a veinte personas, y cada centavo tiene que coincidir (sin llaves)
pnpm e2e:mcp                       # el flujo entero por el servidor MCP (HTTP y stdio) contra la red de prueba, con su propio servidor; deja demo/mcp.txt
node scripts/inscribir-prueba.mjs [--pago] [--api http://localhost:3000]   # una inscripción, con todas sus comprobaciones
node scripts/prueba-escaner.mjs    # el escáner en Chrome sin interfaz, con y sin red, contra pnpm demo prendida en otra terminal (dos minutos y medio)
node scripts/smoke-contrato.mjs    # los helpers del contrato, de punta a punta
node scripts/capturas.mjs --base http://localhost:3000 --salida data/capturas   # cada pantalla en tres tamaños y dos idiomas
node scripts/capturas-stands.mjs   # los stands, la ruta y la pantalla en vivo, sin la red de Stellar (hace falta pnpm build antes)
pnpm informe -- --datos informes/ejemplo.json --lang es --salida informes/ejemplo-es.pdf      # el informe de ejemplo (hace falta XeLaTeX)
node scripts/capturas-kit.mjs --salida data/capturas-kit   # las pantallas del kit en 1440x900 y 390x844, en es y en; levanta la app adentro, con una base propia y cuentas, contrato y correo de mentira: no toca la red de prueba
node scripts/capturas-pollar.mjs --salida data/capturas-pollar   # entrar con Google o con el correo y cada paso de la inscripción con la cuenta propia, en 1440x900 y 390x844, en es y en; igual que el kit, sin la red de prueba y con un Pollar de mentira que firma con una llave local
node scripts/capturas-organizador.mjs --salida data/capturas-organizador   # la cuenta de organizador: entrar, Mis eventos vacío y con un evento, crear sin la clave de la casa y el panel con Salir, en los dos tamaños, los dos idiomas y los dos temas; con el mismo Pollar de mentira
node scripts/capturas-publicar.mjs --salida data/capturas-publicar   # publicar con el avance, la vista previa, el enlace del evento, Tu equipo, la invitación y Mis eventos con un evento coorganizado, en los dos tamaños, idiomas y temas; con un desplegador y un Pollar de mentira
node scripts/sanear-fechas.mjs [--borrar]   # las lecturas del espejo con una hora que no existe o de antes del 2000 (de antes de que el servidor la validara): las lista, y con --borrar las borra
```

**Cuánto tarda cada una, y cuándo correrla.** Los tiempos son de un clon nuevo en una laptop; lo que usa la red de prueba cambia según cómo ande ese día.

- Siempre, antes de pedir revisión: `pnpm typecheck` (menos de veinte segundos) y `pnpm test` (menos de un minuto, sin conexión).
- Si tocaste la puerta, el escáner o un canje, además: `node scripts/smoke-contrato.mjs` (medio minuto: una inscripción, la entrada, el canje y los dos dobles rechazados), `node scripts/inscribir-prueba.mjs --pago` (unos veinte segundos) y `pnpm e2e -- --salida data/e2e.txt` (entre dos y siete minutos). El `e2e` levanta su propio servidor, así que va con `pnpm dev` cerrado en esa carpeta; con `--salida` la transcripción queda en `data/` y no reescribe `demo/e2e-testnet.txt`, que está versionado.
- Si tocaste tablas, además: `pnpm test:pg`.

`pnpm e2e` (`scripts/e2e-testnet.mjs`) levanta un servidor de desarrollo propio sobre una base nueva en `data/e2e`, crea el evento de muestra sobre los contratos de muestra (con `--contratos nuevos` despliega dos para la corrida, por si los de muestra se llenan), inscribe a una persona gratis y a otra con la entrada paga (y comprueba que la plata llegó a quien organiza y a Rumbo en la misma transacción), abre sus credenciales, las pasa por la puerta y por la mesa del almuerzo con la API del escáner, intenta el segundo canje y la segunda entrada, y comprueba con `status()`, `attendees()` e `info()` en la cadena y con el panel, el informe y el CSV que los números coinciden. Al final hace lo mismo con la cuenta propia: una llave local hace de billetera de Pollar, sin cuenta en la red, firma el desafío y la autorización de una inscripción gratis y de una entrada paga, y pasa por la puerta. Deja la transcripción con los ids de las transacciones en [demo/e2e-testnet.txt](demo/e2e-testnet.txt). Con `--base` usa un servidor ya levantado. Con `--motor postgres` la base es Postgres: levanta un Postgres local (`pnpm db:local`, PGlite servido por la red, que comparten el servidor, el seed y el script), lo migra con `pnpm db:migrate` y corre todo con `RUMBO_REPO=postgres` y el driver de producción. El contrato tiene sus propias pruebas: `cargo test --workspace` desde la raíz del repositorio.

## Cómo está armada

```
src/app/            las páginas: / , /e/[slug] (el evento), /p/[passId] (la credencial), /scan (el escáner), /admin/[slug] (el panel)
src/app/api/        las rutas de la API: evento, pase, scan, admin
src/app/globals.css los tokens de la marca (día y noche) y los componentes base
src/components/     Marca, SelectorIdioma, BotonTema, ui.tsx (Boton, BotonEnlace, Tarjeta, Chip, Campo, Pantalla, Aviso) y los de cada área: evento/, escaner/, panel/
src/i18n/           los diccionarios por área (comun, evento, escaner, panel) y el helper t(clave)
src/server/         lo que corre solo en el servidor: base/ (la base de datos, con SQLite y Postgres), repo, compartido (los turnos entre instancias), accounts, stellar, mailer, qr, qr-keys, env, pedido, evento/, escaner, puerta, panel, stands, informe, embajadores, verificacion, kit/ (plantillas, borrador, publicar, importar, csv, equipos, asistencia), mcp/ (las herramientas y el servidor MCP)
src/lib/            lo que comparten servidor y navegador: la forma del QR, Ed25519 y la verificación, el QR que rota, el veredicto del escáner, la cola local, la búsqueda, los códigos de puesto, los tipos de credencial
public/             el service worker del escáner (sw.js) y su manifiesto
scripts/            demo, setup-dev, seed, e2e-testnet, votacion-testnet, presence, multitud, mcp (el puente por stdio), prueba-mcp, capturas, informe, certificados, paquete-embajadores, las pruebas de cada área y lib/ (env, requirements, browser, latex)
informes/           las plantillas de XeLaTeX del informe y del certificado, sus textos, las fuentes, la marca y los ejemplos
tests/              las pruebas sin red (pnpm test): el CSV, los frenos, el escáner y su cola, la firma del QR y su ventana de tiempo, el respaldo de la puerta, el envío de transacciones, los stands, el informe, los errores, los textos, las del kit (kit-*.test.mjs, con los CSV de ejemplo en fixtures/), las del servidor MCP (mcp.test.mjs) y las de Postgres (base-postgres.test.mjs); lib/ arma una base vacía por archivo, con el motor que diga RUMBO_TEST_ENGINE
demo/               las transcripciones del flujo entero en la red de prueba: por la API (e2e-testnet.txt) y por el servidor MCP (mcp.txt)
```

### El idioma

Castellano por defecto, inglés con `?lang=en`. El middleware (`src/middleware.ts`) lee `?lang=`, y si no la cookie `rumbo.lang`, y se lo pasa al servidor en una cabecera. La cookie se escribe solo cuando la persona elige con `?lang=`. También manda a la dirección de hoy a quien llega por un dominio de `RUMBO_OLD_HOSTS`.

- En un componente de servidor: `const t = await getT()` (de `@/i18n/server.ts`) y `t("inicio.titulo")`.
- En un componente de cliente: `const t = useT()` (de `@/i18n/client.tsx`).
- Los textos con huecos: `t("pago.precio", { monto: 10 })`.

Cada área tiene su diccionario en `src/i18n/`: `comun.ts` (lo general), `evento.ts`, `escaner.ts`, `panel.ts`, `stands.ts` (los stands, la ruta y el permiso), `vivo.ts` (la pantalla en vivo), `verificacion.ts` (la verificación de un certificado) y `kit.ts` (las plantillas, la importación y los equipos), con el prefijo de su área en las claves y los dos idiomas en el mismo cambio. `index.ts` los une.

### Los datos: `src/server/base/` y `src/server/repo.ts`

Todo lo que lee o escribe datos pasa por `src/server/base` (`getDb()`), con el motor que dice `RUMBO_REPO`: `sqlite` para el desarrollo y las pruebas (`data/rumbo.db`) y `postgres` para producción (Supabase, por `DATABASE_URL`); `pglite` es el mismo Postgres en WASM dentro del proceso, para probar sin servidor (`data/pglite`, o `RUMBO_PGLITE_DIR`). Las sentencias se escriben una sola vez, con `?`, `TRUE` y `FALSE` y `ON CONFLICT`; lo que cambia entre motores lo resuelve cada adaptador. `Repo` es la interfaz de los datos del evento y `getRepo()` la da (`SqlRepo`, sobre esa capa); el panel, los stands, la pantalla en vivo, las llaves de los QR y las claves de las credenciales usan la misma base. Las tablas de SQLite están en `src/server/migrations/` (`001-inicial.sql` lo general, `002-acceso-credencial.sql` las claves de acceso de las credenciales, `003-panel.sql` las del panel, `006-llaves-ed25519.sql` las llaves con las que se firman los QR, `007-kit.sql` las plantillas, los tipos de credencial, los equipos, los topes y la dieta, `008-stands.sql` los stands y la ruta, `009-consentimiento-contacto.sql` la casilla opcional de contacto de la inscripción) y se aplican solas al abrir la base. Las de Postgres están en `src/server/migrations-pg/`: las mismas nueve traducidas, con `timestamptz`, `bytea`, `boolean`, `jsonb` y las mismas restricciones, más `010-estado-compartido.sql` (los turnos y los frenos), `011-acceso-por-fila.sql` (el acceso por fila prendido en todas las tablas) y `012-funciones-y-secuencias.sql` (las funciones y las secuencias, las de hoy y las que vengan, cerradas para las llaves de la API). La `013-clave-de-correo.sql` (en los dos dialectos) agrega `persons.email_key`, la clave con la que dos correos que llegan al mismo buzón cuentan como una sola persona (`emailKey` en `repo.ts`: en Gmail, sin los puntos ni lo que sigue a un "+"); la `017-lecturas-recibidas.sql` (también en los dos) agrega a `checkins`, `redemptions` y `stand_visits` la hora en que cada lectura llegó al servidor (`received_at`) y cómo se leyó la credencial (`via`); la `018-organizadores.sql` (en los dos) agrega las cuentas de organizador (`organizers`, sin correos), sus sesiones (`organizer_sessions`, guardadas como huella) y `events.organizer_id`. Esas se aplican con `pnpm db:migrate`.

- **Los secretos guardados.** Con Postgres, la llave privada y la raíz de credenciales de cada evento y la llave de cada cuenta de prueba van cifradas con AES-256-GCM y `RUMBO_DATA_KEY` (`src/server/base/cifrado.ts`), atadas a su fila. En SQLite de desarrollo quedan tal cual.
- **Lo que comparten las instancias.** Con Postgres, los frenos contra quien prueba a la fuerza (`src/server/limites.ts`), el turno de la cuenta patrocinadora y el de cada canal, lo que el escáner está mandando a la cadena, la tanda de cada importación y la verificación del registro de cada evento (`src/server/compartido.ts`) viven en la base (`attempt_limits` y `leases`): en Vercel cada pedido puede caer en otra instancia. Con SQLite viven en la memoria del proceso, como siempre.

- **Eventos.** Las llaves con las que se firman sus QR no están acá sino en `event_qr_keys` (`src/server/qr-keys.ts`): una llave privada por evento que no sale del servidor, y su clave pública, que es lo único que recibe el escáner.
- **Tipos de entrada**: cada uno con su precio en USDC de prueba y su contrato en la red (el precio es fijo por contrato: el evento de muestra tiene uno gratis y uno pago).
- **Beneficios**: el catálogo del evento, y qué trae cada tipo de entrada con el número con que se canjea en su contrato (`linkBenefit`, `listTicketTypeBenefits`).
- **Personas** (nombre y correo, nunca en la cadena), **pases** (id de ocho letras y números, cuenta, estado `pending`, `active` o `checked_in`, la transacción y el número de pase del contrato) y los beneficios de cada pase.
- **Check-ins y canjes**: el espejo de la cadena, con `synced` (ya llegó al contrato), `duplicate` (el contrato lo rechazó por repetido, "doble, revisar") y `clientId` (el id de la cola del escáner: reintentar no duplica). La hora de cada lectura (`scannedAt`) la pone el escáner y el servidor la valida dos veces: al leer el pedido (`src/lib/fecha-iso.ts`: una fecha que exista, nunca antes del 2000) y otra vez al escribir (`recordCheckIn`, `recordRedemption`, `recordVisit` rechazan con `InvalidScannedAt`), y tiene que caer entre un día antes del inicio del evento (o de hoy) y diez minutos adelante. Una fila que igual quedó con una hora ilegible (de antes de validarla) no tumba ninguna lectura: se muestra con la hora de llegada y `node scripts/sanear-fechas.mjs` la lista y la borra.
- **Cuentas de desarrollo**: solo red de prueba, ver "modo de prueba".
- `getEventStats(eventId)`: los números para el panel y para quien auspicia.

### Las cuentas: `src/server/accounts.ts`

`AccountProvider` es la interfaz: `getOrCreateForPerson(personId)` devuelve la cuenta de Stellar de la persona (clave pública), `authSigner(personId)` da quien firma por ella lo que el contrato le pide, y `signAndSubmit(personId, tx)` firma y manda con la comisión patrocinada. `DevAccountProvider` es la del modo de prueba y es solo para la red de prueba. `PollarAccountProvider` (con `RUMBO_ACCOUNTS=pollar` y la clave publicable) da la cuenta propia de quien entró con Pollar y, como el servidor no puede firmar por ella, `authSigner` falla con `SignsOnDevice`: la inscripción va en dos pasos ("Entrar con Google", arriba). Para quien no entró con Pollar (un equipo, una lista importada) sigue con la de prueba. `PasskeyAccountProvider` es un esqueleto.

### La red: `src/server/stellar.ts`

- `getRpc()`, `getHorizon()`, `getSponsor()` (crea los contratos y las cuentas, y manda las operaciones clásicas), `getGate()` (firma check-ins y canjes), `fundWithFriendbot(publicKey)`.
- `readDeployInfo()` lee el despliegue (`contracts/rumbo-pass/deploy/testnet.json`, o el archivo que diga `RUMBO_DEPLOY_JSON`: el propio que arma `pnpm setup:dev`, o la copia de producción): el activo de prueba, las cuentas y los contratos desplegados (`events.free`, `events.paid`). `getTestAsset()` da el USDC de prueba; `resolveContractId("free" | "paid")` el contrato de muestra.
- `rumboPass`: `register(contractId, attendee, signer)`, `buy(contractId, buyer, signer)`, `checkIn(contractId, attendee)` (lo marca la puerta, y solo la puerta), `redeem(contractId, attendee, benefit)`, `extendTtl(contractId, holders)` (mantiene vivos el evento y los pases antes de un evento que abrió con meses de anticipación), `status(contractId, who)`, `attendees(contractId)` e `info(contractId)`. Las dos primeras las firma la persona (`AuthSigner`, de `accounts.authSigner(personId)` o `keypairSigner(keypair)`), la paga el servidor; las dos siguientes las firma la puerta.
- Los errores del contrato llegan como `ContractError`, con `code` y `errorName` (`AlreadyCheckedIn`, `AlreadyRedeemed`, `NotCheckedIn`...). `isContractError(error, "AlreadyRedeemed")` y `isAlreadyDone(error)` son los que marcan "doble" en el espejo.
- `submitSponsored(tx, signers)` es la pieza de abajo: simula, firma las autorizaciones, arma la transacción con algo más de recursos y de comisión que lo que dio la simulación, la firma con la cuenta fuente y espera el resultado. Mandar y esperar es `sendAndWait`, que trata lo que contesta el nodo como corresponde: `DUPLICATE` es "ya está en camino" (se sigue esperando el resultado por su hash, no es un error) y `TRY_AGAIN_LATER` es "ocupado, reintentá después" (se vuelve a mandar la misma transacción con espera de 1, 2, 4, 8 y 8 segundos y, si sigue ocupado, queda como un error sin código de contrato que el escáner deja pendiente, sin esperar a una transacción que nunca entró). Si la conexión se corta, manda la misma otra vez y pregunta por su hash hasta saber cómo terminó o hasta que venza: recién ahí se suelta la cuenta fuente. Todo lo que manda la patrocinadora (desplegar contratos y las operaciones clásicas) pasa por `withSponsorLock`, de a una, porque comparten el número de secuencia; con Postgres, además, entre instancias, con el turno `sponsor` de la base. El SDK de Stellar queda fuera del bundle del servidor (`serverExternalPackages` en `next.config.ts`): adentro se duplicaban los tipos XDR y firmar una autorización fallaba.
- **Los canales** (`src/server/canales.ts`). Una cuenta puede ser la fuente de [una sola transacción por ledger](https://developers.stellar.org/docs/build/guides/transactions/channel-accounts), así que las llamadas a los contratos (`invoke`) salen por varias cuentas que se turnan. Sus llaves se derivan de la semilla de la patrocinadora: no hay nada que guardar. Cuántas son lo dice `STELLAR_CHANNELS`, ocho si está vacía; con 0 o 1 todo va por la patrocinadora. Se toma una libre y, si no hay, se espera a la que tenga menos fila; con Postgres, cada una tiene su turno `channel:<n>` en la base. Se crean solas con friendbot al publicar un evento o al empezar una inscripción. Mientras no hay ninguna lista se usa la patrocinadora, y quien espera su turno pasa a un canal apenas hay uno. Los saldos se miran una vez por minuto, y a la que baja de 5.000 XLM se la recarga.
- **La puerta usa los canales con un solo celular.** El escáner manda un pedido y espera la respuesta, así que el pedido lleva varios registros y `processScanItems` los reparte: hasta uno por canal listo (`sendingLanes`), lo de una misma persona siempre en orden. La respuesta de `/api/scan/sync` dice en `batch` cuántos mandar la próxima vez. Con una sola cuenta, o en Solana, son dos por pedido y van de a uno, como siempre: el escáner corta a los 120 segundos.
- **Quién firma con un canal de fuente.** La puerta y quien administra una votación ya no autorizan por ser la fuente: firman su autorización aparte, como cualquier persona. Quien agregue una llamada que pida la firma de una cuenta del servidor la pasa en `signers`.
- **Si la red cambió entre simular y entrar.** Otras transacciones pueden agrandar una lista o empezar una página nueva en el mismo ledger. Cada una declara un margen de recursos (`leaveRoom`), y si igual falla sin que el contrato dé un motivo (`OutdatedSimulation`), se simula y se manda una vez más.
- `pnpm crowd` (`scripts/multitud.mjs`) lo mide en la red de prueba, sin llaves ni `.env.local`: veinte personas se inscriben a la vez, dice a qué segundo terminó cada una y comprueba en el contrato que no hay dos pases con el mismo número. Después un solo celular manda la entrada de todas por las rutas del escáner, y comprueba que el contrato tiene adentro justo a esas personas. `--people` y `--channels` cambian cuánta gente y cuántas cuentas; `--channels 1` muestra cómo era antes. Lo medido el 27 de diciembre de 2026: ocho personas, 44,3 segundos con una cuenta y 10,0 con ocho; veinte, 105,1 y 20,2. En la puerta, con un celular: veinte personas, 99,7 segundos con una cuenta (12 por minuto) y 19,5 con ocho (62 por minuto); cincuenta, 33,2 con ocho (90 por minuto). Son inscripciones gratis: las entradas pagas siguen de a una (ocho a la vez, 49 segundos), porque el USDC de prueba de cada cuenta se consigue con `submitClassic`, que va por la patrocinadora.

### Las votaciones: `src/server/voto/`

Quien entró al evento vota una vez, y el voto no dice de quién es. Lo que no se puede asegurar está en el [README del contrato](../contracts/rumbo-vote/README.es.md#qué-no-garantiza). Cada votación tiene su contrato (`contracts/rumbo-vote`), y son dos pedidos que no se tocan:

- **Anotarse** (`anotar.ts`, `POST /api/pase/<id>/votacion`) va con la credencial. Lleva un número que sale de dos secretos que no dejan el navegador. Que alguien se anotó es público. Con la cuenta de prueba firma el servidor; con la propia contesta `sign_required` y la persona firma en su dispositivo.
- **Votar** (`votar.ts`, `POST /api/votacion/<contrato>/votar`) va sin nada que diga quién es: el voto y una prueba. Se pide por la dirección del contrato, que es la misma para todos, y no por el id que llegó con la credencial. La ruta no lee cabeceras, un campo de más la rechaza y un voto bueno no escribe nada en la base ni en el registro. `tests/votacion.test.mjs` compara la base entera antes y después.

Entre las dos cosas, la credencial espera a que se anoten cinco personas más, o de dos a cuatro minutos si no viene nadie (`src/lib/voto/mezcla.ts`): cada voto dice con cuánta gente en la lista se armó, y votar apenas uno se anota lo delata. Si el voto salió y en la red no aparece, la opción queda fija y se manda la misma, porque cuenta la primera que llegó.

El navegador no le cree al servidor ni la lista ni la respuesta (`src/lib/voto/pedidos.ts`). Lee `info` y `leaves` del contrato en un nodo de Stellar y arma la prueba solo con eso; si el servidor dice otra lista, otra raíz u otro contrato que el guardado al anotarse, no vota y avisa. Después busca en el nodo la marca que deja el voto, y recién ahí dice que cuenta y borra los secretos. Si el nodo no contesta se puede reintentar, y nunca se vuelve a creer en el servidor. La lectura está escrita a mano en `src/lib/voto/nodo.ts`, unos 8 KB, para no bajar el SDK de Stellar en la credencial. `tests/voto-nodo.test.mjs` la compara con el SDK, y `tests/voto-navegador.test.mjs` tiene un servidor que miente de cada una de esas maneras. `tests/voto-tramposo.test.mjs` sigue con las menos obvias: un id para cada persona, una llave que marca el voto, un permiso para otra cosa, una votación que desaparece. Al cambiar la llave hay que cambiar también sus huellas en `src/lib/voto/archivos.ts`: con las de antes, nadie puede votar. La dirección del nodo está fija ahí, no sale de `STELLAR_RPC_URL`: en otra red hay que cambiarla.

El freno contra la basura (`ballotJunkVotes`) cuenta por votación, nunca por quién manda, y solo las pruebas falsas que llegaron a la red. Lo mal escrito, la raíz inventada y el voto repetido se contestan antes, con la copia de la lista. Queda un límite: quien mande cien pruebas falsas por segundo con la lista verdadera tiene la votación ocupada un tercio del tiempo.

El resultado y la lista de anotados se leen del contrato (`lectura.ts`), con una copia de tres segundos en memoria. La tabla `ballots` (migración 030) guarda solo la pregunta, las opciones y en qué contrato se vota. El código del contrato sale de `contracts/rumbo-vote/deploy/testnet.json`, o de la copia que arma `pnpm build`; sin ese archivo, y en Solana, las votaciones no se ofrecen.

`pnpm vote` (`scripts/votacion-testnet.mjs`) la corre entera en la red de prueba, sin `.env.local` ni ninguna llave: crea el evento, entran tres personas, se anotan, votan y se cierra, con el enlace de cada transacción. En el medio muestra lo que el contrato rechaza: anotarse sin haber entrado, votar dos veces, cambiar la opción en el camino, votar sin estar en la lista y votar con la votación cerrada. Tarda un minuto y medio.

Tres límites. Anotarse y votar salen de a ocho por vez, por los canales, unos cinco segundos cada tanda. Anotar a 34 personas a la vez tardó 24 segundos el 27 de diciembre; con cien, entre anotarse y votar serían unos dos minutos y medio de red (es una cuenta, no una medida, y no suma la espera entre las dos cosas). A quien espera de más se le contesta `busy` para que el navegador lo mande de nuevo. Y quien aloja la app sí ve la IP y la hora de cada pedido, como en cualquier página: Rumbo no las guarda ni las junta con el voto, pero no puede esconderlas de su proveedor. El tercero: el navegador le sigue creyendo a la página que le sirve la app, y hasta anotarse, también la dirección del contrato: la credencial la muestra para compararla con otra persona. Qué podría hacer con eso un servidor deshonesto está en los límites del contrato.

### El pozo de quien auspicia: `src/server/pozo.ts` y `src/server/presencia/`

Quien auspicia deposita USDC y un contrato lo libera por cada persona cuya presencia firmaron dos celulares. Está explicado en [docs/presence.md](../docs/presence.md), en inglés, con lo que hace la puerta de la app y lo que falta.

`pnpm presence` lo corre entero en la red de prueba, sin la app, sin `.env.local` ni ninguna llave: entran 50 USDC, dos celulares firman por cada una de tres personas, el contrato paga 15 y devuelve 35. Manda además seis trampas, y el contrato las rechaza. Tarda unos tres minutos; con `--fast`, menos de dos. Con `--test-usdc` usa un USDC propio. La página `/pozo/<contrato>/<número>` muestra cualquier pozo, leído de la red en el momento, y avisa si no es del contrato que publicamos.

**En la puerta de la app.** Se elige en el borrador, antes de publicar, y solo se ofrece con `RUMBO_PRESENCE=1`. Un evento que ya nació así anda igual con la variable apagada, y uno que no, sigue como siempre: lo que decide es su fila en `event_gates` (migración 032). En Solana no existe.

- `contrato.ts` habla con los dos contratos. El de pozos es uno por servidor, porque su `operator` es la cuenta de la puerta: se crea solo la primera vez. Si se vuelve a subir el código, se crea otro, y los pozos abiertos con el anterior dejan de verse en `/pozo` y en el panel.
- `pozo-evento.ts` crea la puerta al publicar y abre el pozo. **La cuenta de quien auspicia es de prueba y su llave la guarda el servidor**, cifrada como las demás. Cada paso queda anotado, así que un pedido que se corta sigue desde ahí y no deposita dos veces.
- `puerta.ts` dice a los celulares qué comprobar y qué firmar. Las llaves de los celulares nacen en el navegador (`src/lib/llave-dispositivo.ts`) y no salen de él.
- `contar.ts` guarda las lecturas y las manda después de contestar. Que falle no frena una entrada: lo retoma la próxima lectura, o quien abra el panel o la página del pozo (`despues.ts`).
- El QR que firma el celular no firma el número de pase. `claimsAnotherPass` (`src/lib/escaner-presencia.ts`) mira que la cuenta sea la de ese pase, también sin señal, y el servidor lo vuelve a mirar.
- Los frenos están en `limites.ts`: quince celulares nuevos por conexión y cien por evento en una hora, y veinte esperando a la vez. Quien organiza puede descartar uno que no reconoce.

`pnpm door` (`scripts/puerta-testnet.mjs`) recorre todo eso en la red de prueba. Con `pnpm demo` corriendo usa esa app; si no, levanta una en el puerto 4420 o el siguiente libre, con base temporal, sin leer `.env.local` ni tocar `data/`. Sale con error si algo no dio lo esperado. Tarda dos minutos y medio.

`pnpm demo:sponsor` (`scripts/evento-auspicio.mjs`) crea el evento de muestra con su pozo ya abierto, en la base y con las llaves de `.env.local`. Es el único donde los celulares se autorizan solos, y su página muestra el código de la puerta. Se puede correr las veces que haga falta. Paga hasta 100 personas: si se llena, se crea otro con `--slug`. En Postgres pide antes `pnpm db:migrate`.

### El stand cobra: `src/server/cobros` y `src/lib/cobros`

Un stand arma la cuenta tocando, muestra un QR, y quien compra lo lee con la cámara de su celular y paga con un toque, en dólares de prueba. La caja está en `/stand/<código>/cobrar` y la cuenta en `/pagar/<código>`. No hay contrato propio: es una transferencia del USDC de prueba de Circle, de la cuenta de la persona a la del stand. No lleva ninguna variable: aparece en los eventos con stands, y en Solana no existe. Las tablas son las de la migración 034.

- `caja.ts` es el lado del stand. Los precios salen de la base: el celular dice qué se tocó y cuánto suma en su pantalla, y si no coincide no se cobra. Un cobro dura cinco minutos, y lo que nadie pagó se borra una hora después, cuando ese stand vuelve a cobrar.
- `pagar.ts` es el de quien compra, y cuida que se pague una sola vez: el pago se arma y se firma, un solo `UPDATE` toma la cuenta y anota su hash, y recién ahí se manda. Si algo se corta, `settle` le pregunta a la red cómo terminó ese hash. Mientras no se sepa, la cuenta queda tomada y no se arma otro.
- `red.ts` es lo único que habla con la red. La transacción sale por un canal, que paga la comisión (100 stroops). Si a la persona no le alcanza, la misma transacción le compra USDC de prueba antes de pagar.
- `cuentas.ts`: **la cuenta del stand y la de quien compra son de prueba y sus llaves las guarda el servidor**, cifradas como las demás. Quien se inscribió con su cuenta propia paga igual desde una de prueba, porque el servidor no puede firmar por la suya.
- Quien paga se presenta con una firma de su credencial (`src/lib/cobros/firma.ts`), que dice qué cuenta y cuánto. El QR de la puerta no sirve para cobrarle a nadie.
- Ninguna pantalla ni ninguna ruta dice quién compró. En la base queda qué pase pagó cada cobro, para que esa persona pueda volver a abrir su comprobante.

`pnpm fair` (`scripts/fair.mjs`) arma una feria con seis stands y veinte personas, hace sesenta ventas y seis intentos de trampa, y compara lo vendido, el panel y los saldos en la red. Con `pnpm demo` corriendo usa esa app y deja la feria ahí, con los enlaces para cobrar y pagar a mano. `--sales 24` hace menos.

### El QR: `src/server/qr.ts`, `src/lib/qr-codec.ts` y `src/lib/qr-verify.ts`

El QR va firmado con una llave pública (Ed25519): cada evento tiene su par de llaves en `event_qr_keys`, la privada nunca sale del servidor y el escáner recibe solo la clave pública al abrir el puesto. Un celular de voluntario perdido no sirve para fabricar credenciales. Hay tres QR, y el escáner los distingue por cuántos pedazos trae (todo en mayúsculas y números, para que salga chico):

- **La credencial impresa** (`<pase>.<firma>`, 112 letras): el pase y la firma del evento sobre su id. Es fija, vale siempre y la lleva el SVG que se descarga, con la marca "Credencial impresa". El escáner la acepta pero la muestra con esa etiqueta, porque una impresa se puede copiar.
- **La del celular** (`<pase>.<ventana>.<certificado>.<firma>`, 274 letras): rota cada 20 segundos. La ventana es el tiempo dividido en tramos de 20 segundos; el certificado es la clave pública de esa credencial más la firma del evento que la liga al pase; la firma de la ventana la hace la clave de la credencial. El escáner comprueba el certificado con la clave pública del evento y la ventana con la clave del certificado, y acepta la ventana actual, la anterior (el celular de la persona va atrasado) y la siguiente (va adelantado). Una captura de pantalla vieja da "No corresponde: este QR venció", con el nombre de quien es.
- **La que firma el celular** (`<pase>.<ventana>.<puesto>.<cuenta>.<certificado>.<firma>`, unas 333 letras): la de un evento con un auspicio abierto, también cada 20 segundos. La llave nace en el celular, y lo que firma lo comprueba el contrato de la puerta. Mientras falte algo se muestra la de siempre, con la que se entra igual.
- **Sin conexión del lado de quien asiste.** Al abrir la credencial con red, el servidor le entrega a la página la semilla de la llave de ESA credencial (derivada con HMAC de una raíz secreta del evento y el id del pase) y su certificado (`buildLiveGrant`). Desde ahí el celular arma el QR de cada ventana solo, sin red (`QrRotante.tsx`, `src/lib/qr-live.ts`). Nadie puede armar el QR de otro pase: no tiene el certificado de ese pase, y firmarlo pide la llave privada del evento. Si el reloj del celular está desfasado más de tres segundos, se corrige con `GET /api/hora` (`src/lib/reloj.ts`: medido con el viaje de ida y vuelta, otra vez cada minuto y apenas se nota que el reloj saltó; una medida de cero también vale, así cuando el reloj se sincroniza solo y vuelve a estar bien la corrección de antes se va, y sin red no hay medida y queda la última); el escáner mide lo mismo con cada foto del evento. Sin una hora que valga, el QR del celular no se acepta.
- **El servidor también lo comprueba.** Cada lectura que sube la cola (una entrada, un canje, una visita a un stand) viaja con el texto del QR que se leyó, y el servidor vuelve a comprobar la firma con la clave pública del evento y que sea de ese mismo pase antes de registrar nada (sin exigir la ventana de tiempo: la cola puede subir tarde). Con un código de puesto, entonces, no se registra a quien nunca pasó. De ahí sale cómo se leyó la credencial, que queda en el espejo (`via`: `live`, `printed` o `manual`, junto con `received_at`, la hora en que llegó al servidor), el panel lo dice en los dobles y el escáner lo marca en el veredicto, también en un stand. La única lectura sin QR es la entrada marcada a mano en la puerta (`via: "manual"`), que solo vale con el código de la Puerta y cuyo id de escáner `manual:puerta:` pone el servidor.
- **Un límite conocido:** el QR de la credencial impresa es fijo y vale mientras valga el evento. Si una impresa se filtra, hoy no hay forma de revocar solo ese QR (una época por pase, firmada en el QR y comprobada por el escáner) sin cambiar las llaves de todo el evento. Queda anotado, no hecho.

- Servidor: `buildPrintedPayload(passId, keys)`, `buildLiveGrant(passId, keys)`, `verifyQrPayload(payload, clavePública, ahora)`; `newPassId()` y `newEventQrKeys()`. Las llaves de un evento: `getEventQrKeys(eventId)` en `src/server/qr-keys.ts` (las crea la primera vez que hacen falta).
- Navegador (el escáner, sin red): `importEventKey(clavePública)` y `verifyQrPayloadInBrowser(payload, clave, ahora)` con WebCrypto. Si el navegador no sabe Ed25519 (antes de Chrome 137, Firefox 129 o Safari 17), `src/lib/ed25519.ts` cae a `@noble/ed25519`, que se carga recién cuando hace falta.
- `src/lib/qr-svg.ts`: `renderQrSvg(payload)` dibuja el QR como SVG, para la credencial y su exportación.
- Los QR viejos, con firma HMAC y llave compartida, dejan de valer (migración 006).

### La credencial sin señal

Abrí el enlace personal con conexión en el navegador del celular y esperá la confirmación de guardado. Desde su menú o Compartir, elegí «Agregar a pantalla de inicio». Probá el acceso en modo avión antes del evento: algunos navegadores integrados (WhatsApp, Instagram, Gmail), modos privados y apps instaladas aíslan o descartan los datos. Si no funciona, volvé al enlace en el mismo navegador donde se guardó o descargá el SVG con conexión. No uses un equipo compartido; borrar los datos del sitio elimina las copias locales.

`public/credencial-sw.js` solo controla `/p/`. Guarda la página genérica `/p/guardada` y sus JS y CSS locales, nunca la página personal, la API ni el enlace. Si falla la red, busca la copia por una huella del pase y la clave; el acceso de inicio usa un identificador local al azar. Ninguno abre la credencial en otro navegador. `src/lib/credencial-local.ts` cifra en localStorage los datos de pantalla y la autorización para rotar el QR con una clave no exportable de IndexedDB. No protege de quien ya tenga acceso al navegador o ejecute código en ese origen. Mientras la credencial está abierta, cada consulta exitosa (al volver y cada minuto visible) actualiza la copia cifrada con la entrada, los canjes y las mesas que muestra la pantalla. Sin señal queda la última actualización guardada; no confirma la vigencia: manda el escáner y su lista de pases.

### El respaldo manual de la puerta: `src/server/puerta.ts`

Solo con la sesión (o el código) del puesto Puerta (los demás reciben 403). `searchDoor` busca entre las personas inscriptas por nombre (sin mayúsculas ni tildes, con tres letras como mínimo) o por el correo entero, nunca por un pedazo del correo (con el dominio a la vista se reconstruía letra por letra), y da hasta ocho resultados con el correo tapado, también el dominio (`a***@e***.com`). El freno de la búsqueda (ciento veinte en diez minutos) cuenta por evento, puesto (su código, que la ficha de sesión lleva adentro) e IP, nunca por ficha (abrir el puesto da una ficha nueva sin contar nada, y con eso el cupo se renovaba en segundos), y cuenta y decide de un solo golpe (`Limiter.take`): una ráfaga no pasa entera, y quien agota su cupo no deja sin buscador a la Puerta de al lado. `addAtDoor` inscribe gratis con nombre y correo, con la misma inscripción de siempre y la primera entrada sin precio del evento, y le manda la credencial al correo. La entrada marcada a mano va por la misma cola que una lectura, marcada como manual y con el id de escáner `manual:puerta:<celular>` que pone el servidor, así queda en el espejo como manual, con su puesto y su hora. Sin red, el escáner busca por nombre en la lista que ya bajó. `addAtDoor` inscribe gratis con nombre y correo, con la misma inscripción de siempre y la primera entrada sin precio del evento, y le prepara la credencial (el correo con el enlace, cuando el servicio exista). La entrada marcada a mano va por la misma cola que una lectura, con el id de escáner `manual:puerta:<celular>`, así queda en el espejo como manual, con su puesto y su hora. Sin red, el escáner busca por nombre en la lista que ya bajó.

### Los correos: `src/server/mailer.ts`

`Mailer.send({ to, subject, text, html? })` devuelve un resultado honesto: `{ outcome: "sent" }` si de verdad salió, `{ outcome: "not_configured" }` si en este servidor no hay con qué mandarlo (y entonces el enlace se muestra en pantalla, o quien organiza lo baja en CSV desde la importación). `DevMailer` escribe cada correo en `data/correos/` en desarrollo (al registro va solo el dominio y la carpeta: nunca el enlace personal ni el correo) y en producción no manda nada y contesta `not_configured`; `ResendMailer` es un esqueleto que también contesta `not_configured`. Armar el correo nunca tira un error: si ni la carpeta se puede escribir, se degrada a "no configurado". Nunca llaves ni contraseñas en un correo.

## Las variables

Están todas en [`.env.example`](.env.example), con lo que hace cada una. Las llaves secretas viven en `.env.local` y nunca se versionan. `RUMBO_EVENTS_PER_DAY` es cuántos eventos puede crear una cuenta de organizador en veinticuatro horas (tres si no se dice; en la red de prueba cada evento publicado despliega contratos). Las cuentas son las mismas que usa el despliegue del contrato ([contracts/rumbo-pass](../contracts/rumbo-pass/README.md)): `STELLAR_SPONSOR_SECRET`, `STELLAR_GATE_SECRET`, `STELLAR_ISSUER_SECRET`, `STELLAR_ORGANIZER_SECRET` y `STELLAR_TREASURY_SECRET`. `STELLAR_CHANNELS` dice por cuántas cuentas salen las llamadas a los contratos (ocho si está vacía; arriba, "La red"). `RUMBO_DATA_DIR` cambia la carpeta de la base y los correos (los scripts de prueba la usan para no mezclar datos). `RUMBO_DEPLOY_JSON` dice qué despliegue usa la app: vacía, el de muestra; `pnpm setup:dev` la deja apuntando al despliegue propio cuando las llaves no son las de muestra (arriba, "Levantarla desde cero"). `RUMBO_LIST_ONLY_EVENTS` lleva, separados por coma, los eventos que entran solo por lista (el final de su `/e/<evento>`): no salen en el inicio, su página dice que la inscripción la lleva quien organiza, y el formulario, el de equipos y la API contestan que no (403 `list_only`), mientras importar la lista y agregar en la puerta siguen andando (`src/server/evento/por-lista.ts`); vacía, todo queda como siempre. Una dirección mal escrita no cierra nada, y el evento queda en el inicio con la inscripción abierta. Por eso se lee con tolerancia (comillas pegadas, punto y coma, la ruta `/e/<evento>` o el enlace entero) y lo que igual no sirve queda avisado en el registro del servidor con la marca `[por-lista]`: lo que no tiene forma de dirección, y la dirección que no es de ningún evento. El orden que no deja al evento abierto ni un rato: fijar la dirección en el borrador, cargar la variable, desplegar, abrir la vista previa del borrador (tiene que decir que la inscripción la lleva quien organiza) y recién ahí publicar. Después de publicar, y después de cada despliegue, se comprueba en tres lugares: el panel del evento lo dice arriba, `GET /api/evento/<evento>` trae `"registration":"list_only"` y el inicio no lo lista.

## En producción

La app corre en Vercel y la base es Postgres en Supabase, por el pooler en modo transacción. Además de las variables de siempre (`STELLAR_*`, `RUMBO_ACCOUNTS`, `RUMBO_MAILER`, `RUMBO_CREATE_KEY`, `NEXT_PUBLIC_BASE_URL`, y con Pollar `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY`, que Next pone en el navegador al compilar y el servidor lee al pedir, y `POLLAR_SECRET_KEY`, con la que el servidor le avisa a Pollar el contrato de cada evento que se publica):

| Variable | Qué es |
|---|---|
| `RUMBO_REPO` | `postgres`. Sin ella la app usa SQLite, y en Vercel no arranca |
| `DATABASE_URL` | La cadena del pooler de Supabase en modo transacción, la del puerto 6543: `postgres://postgres.<proyecto>:<clave>@<región>.pooler.supabase.com:6543/postgres` |
| `RUMBO_DATA_KEY` | 32 bytes al azar en base64, con los que se cifran los secretos guardados. Se genera una vez y no se cambia: con otra llave, lo guardado no se descifra. Sin ella la app no arranca |
| `RUMBO_PG_CA` | **Hace falta con Supabase.** La conexión verifica el certificado del servidor, y el del pooler de Supabase lo firma su propia autoridad (`Supabase Root 2021 CA`), que no está en el sistema: bajá el `.crt` desde el panel de Supabase (Project Settings, Database, SSL, "Download certificate") y ponelo acá, como la ruta al archivo o como el PEM entero (en Vercel, el PEM entero en la variable). La raíz que presenta el pooler hoy (`Supabase Root 2021 CA`, vence en abril de 2031) está guardada en `certs/supabase-root-2021.crt`: en desarrollo, `RUMBO_PG_CA=./certs/supabase-root-2021.crt`. Sin ella la app no se conecta, y el error dice qué cargar |
| `RUMBO_PG_POOL_MAX` | Opcional: cuántas conexiones abre cada instancia (cinco) |
| `RUMBO_DATA_DIR` | `/tmp/rumbo`: en Vercel el disco es de solo lectura salvo `/tmp`. Ya no hace falta para los correos: en producción el `DevMailer` no manda nada (abajo) |
| `RUMBO_DEPLOY_JSON` | `./deploy/testnet.json`: la copia de `contracts/rumbo-pass/deploy/testnet.json` que `pnpm build` arma con `scripts/copiar-despliegue.mjs`, porque con la carpeta raíz en `app/` lo de afuera no viaja. Hace falta para publicar eventos nuevos desde una plantilla |
| `RUMBO_EVENTS_PER_DAY` | Opcional: cuántos eventos puede crear cada cuenta de organizador en veinticuatro horas (tres). Frena a una cuenta, no a una persona: el servidor solo comprueba que la llave firmó el desafío, no que la custodie Pollar, así que cualquier llave de Stellar es una cuenta |
| `RUMBO_EVENTS_PER_IP_PER_DAY` | Opcional: cuántos eventos se crean con cuenta desde una misma IP en veinticuatro horas (diez), el freno a quien abre cuentas en serie. Se lee una vez por proceso. Con Pollar prendido, cualquiera que entre puede crear eventos sin la clave de la casa: estos dos son los frenos |
| `RUMBO_EVENTS_GLOBAL_PER_DAY` | Opcional: cuántos eventos se crean con cuenta en veinticuatro horas en todo Rumbo, sumando todas las cuentas y conexiones (cien). Pasado eso, `/admin/nuevo` lo dice y no muestra el formulario |

`vercel.json` fija la región `pdx1` (Oregón), la misma de la base en Supabase (`us-west-2`), y el preset de Next.

1. **El proyecto.** Crear el proyecto en Supabase y copiar la cadena del pooler en modo transacción (Connect, Transaction pooler) y el certificado de su autoridad (`RUMBO_PG_CA`). Generar la llave con `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"` y guardarla también en un gestor de contraseñas: si se pierde, las llaves de los QR y las cuentas guardadas no se recuperan.
2. **Migrar.** Desde `app/`: `DATABASE_URL=<la cadena> RUMBO_PG_CA=<el .crt> pnpm db:migrate`. Aplica lo que falte, en orden, y se puede correr las veces que haga falta. Deja el acceso por fila prendido en todas las tablas y cerradas las funciones y las secuencias (las de hoy y las que vengan) para las llaves de la API: por la API pública de Supabase no se ve ni se ejecuta nada, y la app entra como dueña de las tablas. Antes de desplegar un cambio que trae una migración nueva, se migra primero.
3. **Desplegar.** En el proyecto de Vercel de la app, con la carpeta raíz en `app`, cargar las variables para producción y desplegar; o desde esta carpeta, con `pnpm dlx vercel deploy --prod` después de `pnpm build` (`.vercelignore` dice qué no viaja: la base local, los correos y `.env.local`; y deja viajar `deploy/testnet.json`). Como `package.json` fija la versión de pnpm en `packageManager`, la variable `ENABLE_EXPERIMENTAL_COREPACK=1` en Vercel hace que instale esa misma versión. Al levantar, cada instancia comprueba `DATABASE_URL` y `RUMBO_DATA_KEY` (`src/instrumentation.ts`): si falta algo, no arranca y el registro dice qué.

**Baja de credenciales (026-baja.sql).** La app no migra Postgres al arrancar. Si el despliegue automático llega antes que la migración manual del paso 2 y la base sigue en 025, el panel y los puestos siguen funcionando como antes: no aparece «Dar de baja» y un pedido autorizado a `POST /api/admin/<evento>/baja` recibe 503. Al aplicar la 026, el panel habilita la acción al actualizarse, sin reiniciar la app. Antes de usarla, comprobá que todos los servidores tengan la versión nueva y que los puestos hayan recargado el escáner. Después de cada baja, cada puesto necesita actualizar su lista con conexión. Una foto vieja puede seguir aceptando la credencial, pero el servidor rechaza lecturas nuevas y conserva las ya anotadas. La baja es local: no devuelve pagos, no libera cupo ni cambia el historial en la red. Una versión anterior de la app no hace cumplir estas bajas.

**El correo real queda para Resend.** Mientras no esté, en producción ningún correo sale y nada se anuncia como enviado: la inscripción muestra el enlace en pantalla, y la importación cuenta "con enlace, sin correo" y ofrece "Descargar enlaces (CSV)" para mandarlos a mano. `RUMBO_MAILER=dev` en producción no escribe archivos ni deja el enlace en el registro.

**Un límite conocido:** la clave del panel de cada evento (`organizer_keys.key`), los códigos de puesto (`station_codes.code`) y la clave de acceso de cada credencial (`pass_access.access_key`) se guardan en claro en la base (las sesiones de organizador, no: solo su huella). Quien lea la base (una copia de seguridad, la consola de Supabase) tiene con qué abrir cualquier panel, puesto o credencial. Guardarlas como huella (y comparar la huella) es un rediseño de esas tres tablas y de cómo se muestran las claves a quien organiza; queda anotado, no hecho.

Para probar el motor de producción en esta máquina, sin Supabase: `pnpm db:local` levanta un Postgres local (PGlite servido por la red) y dice su `DATABASE_URL`; después, `pnpm db:migrate` y `pnpm dev` con `RUMBO_REPO=postgres`, esa `DATABASE_URL` y una `RUMBO_DATA_KEY`.

## Lo que falta

- **Un informe por auspiciante.** Hoy el enlace que se comparte (`/informe/<enlace>`) es uno por evento y muestra todos los beneficios. Falta uno por auspiciante, que muestre solo lo suyo.
- **La cuenta de organizador no pasa un evento a otra cuenta.** Un evento es de la cuenta que lo creó; la dueña suma a quien coorganiza (Tu equipo) y, para quien no tiene cuenta, está "Compartir el panel", con la clave del evento. Tampoco se comprueba del lado del servidor que la cuenta sea de Pollar (la API de Pollar con `POLLAR_SECRET_KEY` lo permitiría): hoy cualquier llave que firme el desafío entra, y por eso los topes por IP. Y los eventos de antes (los de muestra, los del MCP) no tienen dueño: se abren con su clave. Pasar un evento a una cuenta queda para después.
- **Pollar 0.12 antes del 30-nov-2026.** La API v1 que usa `@pollar/core` 0.11 se retira ese día; en 0.12 cada firma pide confirmación a la persona salvo que la política de la app diga otra cosa, así que la inscripción tiene que mostrar ese pedido (`onConfirmationRequest`). Y para mainnet, donde Pollar no custodia cuentas, la inscripción con Google pasa a billeteras cofirmadas o a passkeys.

## Cómo aportar

- Cada persona trabaja con las cuentas que crea su máquina (`pnpm setup:dev`). Nadie usa un `.env.local` copiado de otra.
- Una rama por issue y un pull request contra `main`. Nada va directo a `main`.
- La primera revisión de cada pull request la hace otra persona del equipo. Si necesitás tocar un archivo que lleva otra persona, avisá antes.
- Sobre cada archivo grande (`Escaner.tsx`, `PanelCliente.tsx`) va un solo pull request abierto por persona, y se fusiona a diario.
- En el pull request va qué cambia, cómo lo probaste (arriba, "Probarlo") y si deja vieja alguna frase de este README.
- En la semana de un evento no entra ninguna migración de la base: así siempre se puede volver al despliegue anterior.
- Commits en castellano, con una frase que cuente qué cambió.
- Todo texto que ve la gente va en castellano y en inglés en el mismo pull request. Hay pruebas que frenan palabras técnicas en pantalla (`tests/textos.test.mjs` y `tests/kit-textos.test.mjs`): se dice credencial, canje, conexión y enlace.
- Las pantallas nuevas van simples: primero importa que anden.
- En el repositorio no van nombres de personas, correos reales (en las pruebas, el dominio `example.com`), archivos `.csv` ni llaves.
- En los comentarios y en los pull requests tampoco van llaves, códigos de puesto, el enlace del panel con su clave ni enlaces de credenciales. Tampoco en una captura.
- Si `git status` te muestra cambiados `app/demo/*.txt` o `contracts/rumbo-pass/deploy/testnet.json`, no los subas.

## Cómo se escribe lo visible

Castellano con voseo e inglés en el mismo cambio. Sin tecnicismos en pantalla: se dice credencial, canje, vale, pase y cuenta. Una sola acción principal por pantalla, a la vista sin hacer scroll (el componente `Pantalla` la deja abajo, fija). Los estados siempre con palabra y color (`Chip`). Más en [docs/marca.md](../docs/marca.md).
