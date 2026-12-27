#!/usr/bin/env bash
# La corrida de punta a punta en la red de prueba de Stellar, con transcripción.
#
# Qué hace, en orden:
#
#   1. Las cuentas: quien organiza (organizer), la cuenta de Rumbo que recibe la
#      comisión (treasury), la cuenta de puerta que marca entradas y canjes desde
#      el escáner (gate), la patrocinadora que paga las comisiones de red
#      (sponsor) y cuatro personas. Si no existen, las crea y las fondea con
#      friendbot.
#   2. El activo: el USDC que Circle emite en la red de prueba. Cada cuenta que lo
#      recibe agrega su línea de confianza, y quienes compran lo consiguen en la
#      propia red, cambiando el XLM de friendbot (path payment).
#   3. Un evento pago: la subida del WASM, el despliegue con comisión del 2,5
#      por ciento, tres compras con el reparto a la vista, la entrada por la
#      puerta, el canje del almuerzo, y todo lo que la red rechaza: comprar dos
#      veces, marcar la propia entrada sin la puerta, entrar dos veces, canjear
#      dos veces, canjear sin haber entrado, canjear un beneficio que no existe.
#   4. Un evento gratis: la inscripción, la entrada, y lo que la red rechaza:
#      comprar en un evento gratis e inscribirse gratis en uno pago.
#   5. El estado final leído del contrato, los saldos, la lista de quienes
#      entraron y extend_ttl sobre los pases (sin firma: la paga la
#      patrocinadora), como antes de un evento que abrió con meses de anticipación.
#
# Las compras, las inscripciones y las entradas las paga la cuenta patrocinadora
# (--source rb-sponsor): la persona o la puerta solo firman su autorización, que
# el CLI agrega desde la identidad local (--auto-sign) porque su nombre aparece
# en los argumentos. Así ninguna cuenta de persona necesita XLM, que es como lo
# hace la app. Los canjes los manda la propia cuenta de puerta (--source
# rb-gate): en redeem la puerta no es un argumento sino parte de la
# configuración del contrato, y el CLI no la asocia solo con una identidad
# local. La app no tiene ese límite, porque firma la autorización de la puerta
# con su llave de forma explícita.
#
# La corrida se puede repetir: las cuentas y el activo se reusan, y cada vez se
# despliegan dos contratos nuevos. Por eso los saldos se miran antes y después.
#
# Lo que se ejecuta y lo que responde la red queda en demo/transcripcion.txt,
# tal cual. Los datos públicos del despliegue quedan en deploy/testnet.json.
# Nunca se imprime una llave secreta. Las notas de la transcripción van en inglés,
# porque la lee cualquiera que quiera comprobar la corrida.
#
# Uso (Git Bash, desde contracts/rumbo-pass, con gh autenticado):
#   bash scripts/demo_testnet.sh ID_DE_CORRIDA_DE_CONTRACTS
# Si stellar no está en el PATH, definir STELLAR=/ruta/a/stellar.exe.

set -u
cd "$(dirname "$0")/.." || exit 1

ST="${STELLAR:-stellar}"
RED="testnet"
LOG="demo/transcripcion.txt"
REPO=nema1502/rumbo
RUN=${1:-}

# El USDC de Circle en la red de prueba: https://developers.circle.com/stablecoins/usdc-contract-addresses
EMISOR=GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
SAC=CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA
ACTIVO="USDC:$EMISOR"
HORIZON=https://horizon-testnet.stellar.org

# El evento pago: 10 USDC de prueba el pase (siete decimales), 2,5 por ciento
# de comisión, cupo de 50, dos beneficios (0 el almuerzo, 1 la polera).
PRECIO=100000000
COMISION_BPS=250
# El cupo de los dos eventos de muestra. Las pruebas de la app (e2e, escáner, capturas) inscriben gente en estos
# mismos contratos y el 3-nov-2026 agotaron los 50 de la entrada gratis: desde entonces van con el tope del contrato.
CUPO="${CUPO:-1000}"
BENEFICIOS=2
# Lo que compra cada persona para la corrida: justo lo de su pase.
SALDO_INICIAL=$PRECIO

# Verificar antes de tocar la red, las cuentas o la transcripción anterior.
if [[ ! $RUN =~ ^[0-9]+$ ]]; then
  echo 'Give it the numeric ID of a run of the Contracts workflow on main.' >&2
  exit 1
fi
DIR=$(mktemp -d) || exit 1
WASM="$DIR/rumbo_pass.wasm"
trap 'rm -f "$WASM"; rmdir "$DIR"' EXIT
COMMIT=$(gh run view "$RUN" -R "$REPO" --json headSha --jq .headSha) || exit 1
gh run download "$RUN" -R "$REPO" -n rumbo-pass -D "$DIR" || exit 1
gh attestation verify "$WASM" -R "$REPO" --deny-self-hosted-runners \
  --signer-workflow "$REPO/.github/workflows/contracts.yml" \
  --source-ref refs/heads/main --source-digest "$COMMIT" || exit 1
HASH=$(sha256sum "$WASM") || exit 1
HASH=${HASH%% *}

# Lo más que paga cada persona por su USDC, en stroops de XLM: lo que cuesta ahora más un 5 por ciento. Sin precio, se
# corta acá, antes de tocar la transcripción y el despliegue de antes.
TOPE_XLM=$(curl -fsS --max-time 20 "$HORIZON/paths/strict-receive?source_assets=native&destination_asset_type=credit_alphanum4&destination_asset_code=USDC&destination_asset_issuer=$EMISOR&destination_amount=$((SALDO_INICIAL / 10000000))" \
  | grep -o '"source_amount": *"[0-9.]*"' | grep -o '[0-9.]\+' | sort -n | head -1 | awk '{ printf "%.0f", $1 * 1.05 * 10000000 }')
if [[ ! $TOPE_XLM =~ ^[1-9][0-9]*$ ]]; then
  echo "Nobody sells Circle's USDC for XLM on the testnet right now: try again later." >&2
  exit 1
fi

mkdir -p demo deploy
: > "$LOG"

# Escribe el comando como se vería en una terminal y lo ejecuta, guardando la
# salida entera (el CLI escribe los enlaces y los eventos por stderr).
correr() {
  printf '\n$ stellar %s\n' "$*" | tee -a "$LOG"
  "$ST" "$@" 2>&1 | tee -a "$LOG"
  return "${PIPESTATUS[0]}"
}

nota() { printf '\n# %s\n' "$*" | tee -a "$LOG"; }

direccion() { "$ST" keys address "$1"; }

# Una invocación que escribe: la paga rb-sponsor y la firma quien corresponda.
invocar() {
  correr contract invoke --id "$ID" --source rb-sponsor --auto-sign --network "$RED" -- "$@"
}

# Un canje: lo manda la cuenta de puerta, que es la que firma.
puerta() {
  correr contract invoke --id "$ID" --source rb-gate --network "$RED" -- "$@"
}

# Una lectura, sin transacción.
leer() {
  correr contract invoke --id "$ID" --source rb-sponsor --network "$RED" --send=no -- "$@"
}

# Un despliegue. Con la red cargada el envío a veces agota el tiempo ("transaction submission timeout") y el
# alias queda apuntando al contrato anterior (pasó el 4-nov-2026 con el evento gratis, que estaba agotado):
# se reintenta hasta tres veces y se comprueba que el alias cambió antes de seguir.
desplegar() {
  local alias="$1"; shift
  local antes ahora intento
  antes=$("$ST" contract alias show "$alias" --network "$RED" 2>/dev/null || true)
  for intento in 1 2 3; do
    correr contract deploy --wasm-hash "$HASH" --source rb-sponsor --network "$RED" --alias "$alias" -- "$@" || true
    ahora=$("$ST" contract alias show "$alias" --network "$RED" 2>/dev/null || true)
    if [ -n "$ahora" ] && [ "$ahora" != "$antes" ]; then return 0; fi
    printf 'The deployment of %s did not arrive (attempt %s of 3): trying again\n' "$alias" "$intento" | tee -a "$LOG"
    sleep 10
  done
  printf 'Could not deploy %s after three attempts\n' "$alias" | tee -a "$LOG" >&2
  exit 1
}

# El saldo de una cuenta en el activo, como número.
saldo() {
  "$ST" contract invoke --id "$SAC" --source rb-sponsor --network "$RED" --send=no -- balance --id "$1" 2>/dev/null | tr -d '"'
}

# Un intento que la red tiene que rechazar. Recibe la función y sus argumentos.
rechaza() {
  if "$@"; then
    echo "THIS SHOULD NOT HAVE HAPPENED: the network accepted it" | tee -a "$LOG"
  fi
}

nota "Run of $(date -u +%Y-%m-%d) on the Stellar testnet"

nota "The accounts. If one does not exist, it is created and friendbot funds it"
for n in rb-organizer rb-treasury rb-gate rb-sponsor rb-ana rb-beto rb-caro rb-dani; do
  if ! "$ST" keys address "$n" >/dev/null 2>&1; then
    "$ST" keys generate "$n" --network "$RED" --fund >/dev/null 2>&1
  fi
  printf '%-13s %s\n' "$n" "$(direccion "$n")" | tee -a "$LOG"
done

nota "The asset people pay with: the USDC that Circle issues on the testnet, and its contract (SAC)"
printf 'ASSET   %s\nSAC     %s\n' "$ACTIVO" "$SAC" | tee -a "$LOG"
if [[ $("$ST" contract id asset --asset "$ACTIVO" --network "$RED") != "$SAC" ]]; then
  echo 'The contract of the asset is not the one written in this script.' | tee -a "$LOG" >&2
  exit 1
fi

nota "Whoever receives the asset needs its trustline: the organizer, Rumbo and the buyers"
for n in rb-organizer rb-treasury rb-ana rb-beto rb-caro; do
  correr tx new change-trust --source "$n" --line "$ACTIVO" --network "$RED"
done

nota "The buyers get 10 USDC each on the network itself: a path payment changes the XLM that friendbot gave them, with a limit on what they pay"
for n in rb-ana rb-beto rb-caro; do
  if ! correr tx new path-payment-strict-receive --source "$n" --send-asset native --send-max "$TOPE_XLM" \
    --destination "$(direccion "$n")" --dest-asset "$ACTIVO" --dest-amount "$SALDO_INICIAL" --network "$RED"; then
    echo "$n could not buy its USDC" | tee -a "$LOG" >&2
    exit 1
  fi
done

nota "The contract code is the one GitHub Actions built and signed on main. It is uploaded once, and each event is deployed from its hash"
nota "https://github.com/$REPO/actions/runs/$RUN (commit $COMMIT)"
nota 'stellar contract upload --wasm rumbo_pass.wasm --source rb-sponsor --network testnet'
SUBIDO=$("$ST" contract upload --wasm "$WASM" --source rb-sponsor --network "$RED" 2> >(tee -a "$LOG" >&2)) || exit 1
if [[ $SUBIDO != "$HASH" ]]; then
  echo 'The hash on Stellar is not the one of the attested WASM.' | tee -a "$LOG" >&2
  exit 1
fi
printf 'WASM HASH  %s\n' "$HASH" | tee -a "$LOG"

nota "The USDC balances before the event, in units of 0.0000001: the organizer and Rumbo"
for n in rb-organizer rb-treasury; do
  printf '%-13s %s\n' "$n" "$(saldo "$n")" | tee -a "$LOG"
done

nota "Paid event: 10 USDC a pass, 2.5 percent for Rumbo, room for $CUPO, two benefits"
desplegar rumbo-pass-pago \
  --organizer rb-organizer --treasury rb-treasury --gate rb-gate --asset "$SAC" \
  --price "$PRECIO" --fee_bps "$COMISION_BPS" --capacity "$CUPO" --benefits "$BENEFICIOS"
ID=$("$ST" contract alias show rumbo-pass-pago --network "$RED")
PAGO="$ID"
printf 'CONTRACT  %s\n' "$ID" | tee -a "$LOG"

nota "Three people buy their pass. In each purchase 9.75 goes to the organizer and 0.25 to Rumbo, in the same operation"
for n in rb-ana rb-beto rb-caro; do
  invocar buy --buyer "$n"
done

nota "Ana tries to buy another one: one pass per account (AlreadyHasPass, #2)"
rechaza invocar buy --buyer rb-ana

nota "Ana comes in through the door (the door account signs). Caro bought a pass but did not come"
invocar check_in --attendee rb-ana --by rb-gate

nota "Beto tries to mark his own check-in from home: only the door can (NotAuthorized, #8)"
rechaza invocar check_in --attendee rb-beto --by rb-beto

nota "Beto arrives and comes in through the door"
invocar check_in --attendee rb-beto --by rb-gate

nota "Ana tries to come in again: a pass checks in once (AlreadyCheckedIn, #4)"
rechaza invocar check_in --attendee rb-ana --by rb-gate

nota "At the lunch table, the door redeems Ana's benefit 0"
puerta redeem --attendee rb-ana --benefit 0

nota "Ana's second lunch: each benefit is redeemed once (AlreadyRedeemed, #6)"
rechaza puerta redeem --attendee rb-ana --benefit 0

nota "Caro did not check in, so she cannot redeem (NotCheckedIn, #5)"
rechaza puerta redeem --attendee rb-caro --benefit 0

nota "Benefit 2 does not exist in this event (NoSuchBenefit, #7)"
rechaza puerta redeem --attendee rb-ana --benefit 2

nota "The state, read from the contract"
leer status --who rb-ana
leer status --who rb-beto
leer status --who rb-caro
leer info

nota "The balances afterwards: with three passes the organizer went up 29.25 and Rumbo 0.75. The contract keeps nothing"
for n in rb-organizer rb-treasury; do
  correr contract invoke --id "$SAC" --source rb-sponsor --network "$RED" --send=no -- balance --id "$n"
done
correr contract invoke --id "$SAC" --source rb-sponsor --network "$RED" --send=no -- balance --id "$ID"

nota "Who came in, in order of arrival: the list for the raffle"
leer attendees

nota "Before the event, the contract and its passes are kept alive (extend_ttl, no signature needed: the sponsor sends it and pays). It returns how many passes it extended; Dani has no pass in this event"
# Solo mueve vidas de entradas, así que el CLI la toma por una lectura y no la mandaría: --send=yes la manda igual.
correr contract invoke --id "$ID" --source rb-sponsor --network "$RED" --send=yes -- \
  extend_ttl --holders "[\"$(direccion rb-ana)\",\"$(direccion rb-beto)\",\"$(direccion rb-caro)\",\"$(direccion rb-dani)\"]"

nota "Free event: price 0, room for $CUPO, one benefit"
desplegar rumbo-pass-gratis \
  --organizer rb-organizer --treasury rb-treasury --gate rb-gate --asset "$SAC" \
  --price 0 --fee_bps "$COMISION_BPS" --capacity "$CUPO" --benefits 1
ID=$("$ST" contract alias show rumbo-pass-gratis --network "$RED")
GRATIS="$ID"
printf 'CONTRACT  %s\n' "$ID" | tee -a "$LOG"

nota "Dani registers for free and comes in through the door"
invocar register --attendee rb-dani
invocar check_in --attendee rb-dani --by rb-gate
leer attendees

nota "Nobody can buy in a free event (NotPaid, #10)"
rechaza invocar buy --buyer rb-dani

nota "And nobody registers for free in the paid one (NotFree, #9)"
ID="$PAGO"
rechaza invocar register --attendee rb-dani

printf '\nExplorer, paid event:  https://stellar.expert/explorer/testnet/contract/%s\n' "$PAGO" | tee -a "$LOG"
printf 'Explorer, free event:  https://stellar.expert/explorer/testnet/contract/%s\n' "$GRATIS" | tee -a "$LOG"

# Los datos públicos del despliegue, para la app. Solo claves públicas.
cat > deploy/testnet.json <<EOF
{
  "network": "testnet",
  "networkPassphrase": "Test SDF Network ; September 2015",
  "rpcUrl": "https://soroban-testnet.stellar.org",
  "horizonUrl": "https://horizon-testnet.stellar.org",
  "friendbotUrl": "https://friendbot.stellar.org",
  "deployedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "wasmHash": "$HASH",
  "wasmCommit": "$COMMIT",
  "wasmRun": "$RUN",
  "wasmBytes": $(stat -c %s "$WASM"),
  "asset": {
    "code": "USDC",
    "issuer": "$EMISOR",
    "contract": "$SAC",
    "decimals": 7,
    "name": { "es": "USDC de prueba", "en": "test USDC" }
  },
  "accounts": {
    "organizer": "$(direccion rb-organizer)",
    "treasury": "$(direccion rb-treasury)",
    "gate": "$(direccion rb-gate)",
    "sponsor": "$(direccion rb-sponsor)"
  },
  "events": {
    "paid": {
      "contract": "$PAGO",
      "price": "$PRECIO",
      "feeBps": $COMISION_BPS,
      "capacity": $CUPO,
      "benefits": $BENEFICIOS,
      "explorer": "https://stellar.expert/explorer/testnet/contract/$PAGO"
    },
    "free": {
      "contract": "$GRATIS",
      "price": "0",
      "feeBps": $COMISION_BPS,
      "capacity": $CUPO,
      "benefits": 1,
      "explorer": "https://stellar.expert/explorer/testnet/contract/$GRATIS"
    }
  },
  "demoAccounts": {
    "ana": "$(direccion rb-ana)",
    "beto": "$(direccion rb-beto)",
    "caro": "$(direccion rb-caro)",
    "dani": "$(direccion rb-dani)"
  }
}
EOF
printf '\nDeployment: deploy/testnet.json\nTranscript: %s\n' "$LOG"
