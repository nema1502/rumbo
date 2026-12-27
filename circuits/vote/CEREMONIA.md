# La ceremonia de la llave

[In English](CEREMONY.md)

Groth16 necesita una llave que se arma una vez, en dos fases, cada una con azar que después hay que olvidar. Quien se quede con todo el azar de cualquiera de las dos puede fabricar pruebas falsas. Acá está cómo se hizo, qué hay que creer y cómo comprobar el resto.

## Qué hay que creer, sin vueltas

- **Fase 1:** que se olvidó el azar de al menos uno de sus ocho aportes. Es pública y no participamos. El README de `snarkjs` da el archivo y su hash, y no dice quiénes aportaron.
- **Fase 2: que se olvidó al menos uno de sus dos azares.** Uno es nuestro: el guion lo sacó del generador del sistema, lo tuvo en la memoria del proceso y no lo escribió en ningún lado, pero eso no se puede demostrar. El otro lo sacó una máquina de GitHub: hay que creer que GitHub la destruyó y que nadie le miró la memoria.
- **Los cierres con drand no reemplazan a otra persona.** Son números públicos: sirven para que no pudiéramos elegir la llave final a gusto, no para tapar un aporte si alguien lo guardó.

**Para inventar votos por la fase 2 harían falta los dos: el azar que tiró Rumbo y el de esa máquina de GitHub.** Con uno solo no alcanza. Si quien los tuviera además lleva los votos, como nuestro servidor, podría cambiar uno antes de que llegue a la cadena. No podría saber de quién es cada voto: para eso alcanza con que la llave esté bien formada, y eso lo comprueba `pnpm verify`. Y costaría darse cuenta: el contrato no compara cuántos votos hay con cuánta gente se anotó, así que solo se vería si hubiera más votos que personas.

Todavía no aportó nadie de afuera del equipo. Para una red de prueba alcanza; para una votación con plata o poder en juego hacen falta aportes de otra gente. En la fase 2 alcanza con uno solo que olvide el suyo.

## Cualquiera puede aportar

Tu computadora le mezcla un azar propio a la llave publicada. No hace falta que confíes en quienes aportaron antes.

```bash
cd circuits/vote
pnpm install
node scripts/ceremony.mjs contribute "tu nombre"
```

El nombre queda público adentro de la llave: poné el que quieras que se vea. El azar vive solo en la memoria de ese proceso: no se muestra ni se guarda. En `build/` quedan dos archivos:

- `voto_contributed.zkey`, la llave con tu aporte adentro.
- `contribution.json`, con su huella (`hash`). **Guardala:** con ella te vas a encontrar en la llave final.

Para mandarlo, [abrí un issue](https://github.com/nema1502/rumbo/issues/new) y adjuntá los dos archivos en un zip. Después hacemos esto:

1. `ceremony.mjs announce` comprueba que el archivo salga de este circuito, que no le falte ningún paso ya publicado y que sume algo. Con eso escribe tu huella y una ronda futura de drand en [`ceremony-announcement.json`](ceremony-announcement.json), que va en un commit antes de que la ronda exista.
2. `ceremony.mjs finish` espera la ronda, cierra la llave con ella y escribe los archivos nuevos de la app y del contrato. Sus sha256 van también en [`archivos.ts`](../../app/src/lib/voto/archivos.ts), a mano: el teléfono no usa otro archivo, y una prueba falla hasta que coincidan.
3. Corrés `pnpm verify` y comparás la huella del anuncio con la tuya.

Los aportes van de a uno. Si dos personas parten de la misma llave, la segunda lo tiene que rehacer sobre la nueva. Las votaciones ya desplegadas siguen con la llave con la que nacieron.

## El aporte de una máquina de GitHub

[`ceremony.yml`](../../.github/workflows/ceremony.yml) corre ese mismo `contribute` en una máquina que GitHub crea para el trabajo y destruye al terminar. La corrida es pública. Guarda la llave y su huella, nunca el azar. Un segundo trabajo, que no ejecuta código nuestro, firma la llave: así cualquiera comprueba de qué corrida, de qué commit y de qué workflow salió. GitHub guarda el archivo por un tiempo, y para bajarlo hay que tener la sesión iniciada.

**La llave publicada tiene uno de estos aportes, el de la [corrida 52052207114](https://github.com/nema1502/rumbo/actions/runs/52052207114).** Para comprobarlo, bajá `voting-key-contribution` de esa página, descomprimilo y, con [`gh`](https://cli.github.com):

```bash
gh attestation verify voto_contributed.zkey -R nema1502/rumbo --deny-self-hosted-runners \
  --signer-workflow nema1502/rumbo/.github/workflows/ceremony.yml --source-ref refs/heads/main \
  --source-digest afd9f60871ea00aef502091e8a610e7a43b3ec7c
sha256sum voto_contributed.zkey
# 2bcb82d6dc5bce122dc0c35cba81486ecf591841b5c7aa6bc481c6d2a4ac0c0c
```

Lo primero sale con error si el archivo no lo firmó ese workflow, en el commit [`afd9f60`](https://github.com/nema1502/rumbo/commit/afd9f60871ea00aef502091e8a610e7a43b3ec7c). Ese hash es el `contributedZkeySha256` de [`ceremony-announcement.json`](ceremony-announcement.json). La huella está en `contribution.json`, y `pnpm verify` encuentra esa misma adentro de la llave publicada.

El trabajo no cambia nada del repositorio. La llave nueva entra después, con los mismos pasos que cualquier otro aporte, y el número de la corrida queda adentro, como nombre.

- **Qué suma:** un azar que nunca estuvo en una computadora nuestra. Para inventar votos por la fase 2 haría falta el nuestro y también el de esa máquina.
- **Qué no suma:** otra persona. El trabajo lo lanzamos nosotros, porque pide permiso de escritura en el repositorio. Hay que creer que GitHub destruyó la máquina y que nadie le miró la memoria. El código que corrió es el nuestro, que se puede leer en el commit firmado, y el de `snarkjs`, en la versión que ese commit deja fija.

## Qué se hizo, el 27 de diciembre de 2026 (UTC)

| Paso | Hora | Qué |
|---|---|---|
| Circuito | | `voto.r1cs`, sha256 `62943fcef242ce1880212f93f5f23cfda56b878cd6fe7bd021b8f0371748ad3a` |
| Fase 1 | | [`pot28_bls12381_0008_prepared_12.ptau`](https://circom.info/pot28_bls12381_0008_prepared_12.ptau), la pública que lista el README de snarkjs. blake2b `195a798f0f3ba1554a8602d95a0d3b463b908e825a0209f210624ab6a0f629efcd7921477a9f9fb1ba487bcdc47292db64d773cf62b5883afbc94c3eb31667b7` |
| Llave inicial | | sha256 `11a260d4506f57618a1cf2eb757265ba248e18bc030de20ab2403552946a9eb1`. Sale siempre igual del circuito y la fase 1 |
| Aporte nuestro | 00:36:24 | Huella `7b69375f96a3edbbffc325018b92807e853998d8d8994e9a87c839b4af467eaf3eb5dec4418371fbf181e62073a1a8b6e75d9a85490dd43e4756af4f85c3dc53` |
| Primer anuncio | 00:36:45 | El hash de la llave aportada y la ronda 35176321 de drand, que todavía no existía, anotados en la red de prueba de Stellar |
| Primer cierre | 00:45:27 | La ronda salió: `0b8e7f58e160d5a0c0899e2cf6b2792191746cb128ab1a6b17bb9e1511f7c7fa`. Se aplicó con 2^10 vueltas. Huella `1a91190f983aa8166b1f7d3384f11da173b43bffdf24fc9e1339cdb6d8849a0ed30615ea2894692363360f54c0b41cde3d0d424801e9ff2b1e28f84d69aa3163` |
| Aporte de GitHub | 03:43:47 | Sobre el primer cierre, en la [corrida 52052207114](https://github.com/nema1502/rumbo/actions/runs/52052207114). Huella `1ccfa8a16820b0eb41b5995a706c4955c843da549ac96aba4c20f96ddb2aeb3084e807a58877cce90adb655076b736cdbd76bc0811e5081696b9b5009da4b78d`. El archivo tiene sha256 `2bcb82d6dc5bce122dc0c35cba81486ecf591841b5c7aa6bc481c6d2a4ac0c0c` |
| Segundo anuncio | 03:44:47 | El hash de ese archivo y la ronda 35180048 de drand, que todavía no existía. Anotado en la red de prueba de Stellar a las 03:45:05 |
| Segundo cierre | 03:51:48 | La ronda salió: `65afaa2539a6254475803667c9ac0e6838be2eebaa42be9b07029b5c09147ea1`. Se aplicó con 2^10 vueltas. Huella `b7df5fbeb93a561442443b0083079e008463ce2ec9f83f2989415c6f68bb93f7677d4168602d06a08d6f07cd9954c7eeee0100dfe1574eabc8c8acc67e658dd8` |

El primer cierre dio la llave que se usó hasta ahí, con nuestro aporte solo. Sigue adentro de la nueva, como uno de sus cuatro pasos. Una votación desplegada con la primera llave se queda con ella.

Los tres archivos publicados, en `app/public/voto/`:

| Archivo | sha256 |
|---|---|
| `voto.zkey` | `cee04d313b73221c565a0ab68f49b79b0058e30a1e337e4babf0d6e4a4e4a621` |
| `voto.wasm` | `9d95263bbeb6c944800a48f42a6464e9ac70fea67292e547047662525115b0f2` |
| `verification_key.json` (con finales de línea LF) | `ec166783910c86d9fefd578f1eb2bb064934781f2aab45ae50374ee1c62dbc9f` |

## Cómo comprobarlo

De una vez, desde `circuits/vote` (compila, baja la fase 1, le pregunta a drand y compara también la llave que está en el código del contrato):

```bash
pnpm install
pnpm verify
```

No lee un contrato desplegado. Ese lado lo cubre `pnpm vote`, desde `app/`: arma sus pruebas con la llave publicada, y un contrato con otra llave rechazaría esos votos.

O a mano, con snarkjs:

```bash
pnpm compile
pnpm exec snarkjs zkey verify build/voto.r1cs build/pot12_bls12381.ptau ../../app/public/voto/voto.zkey
curl https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/35176321
curl https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/35180048
```

Tiene que terminar en `ZKey Ok!`, mostrar las cuatro huellas de arriba (dos aportes y dos cierres) y decir, en cada cierre, `Beacon generator` con el mismo número que responde drand. (`pnpm verify` deja la fase 1 en `build/`; si no lo corriste, bajala del enlace de la tabla.)

**Que las dos rondas se anunciaron antes de salir:** cada vez, el sha256 del anuncio quedó escrito en la red de prueba de Stellar (el dato `rumbo-vote-ceremony`, en base64).

El segundo se escribió a las 03:45:05, más de seis minutos antes de su ronda, en la transacción [`35cc9331...`](https://stellar.expert/explorer/testnet/tx/35cc93318175229b33f4e6ca1985b099e0aa674750206430e83af6f5963962f1). Desde `circuits/vote`:

```bash
git show 3d9b229:./ceremony-announcement.json | sha256sum
# 1fa0544c421d9e715fd9be23c3cc645d13cfa89d0444f769ff09c42e3c72805a
echo H6BUTEIdnnFf2b4jw8xkXRPPqJ0ERPdp/wnELjxygFo= | base64 -d | od -An -tx1
# el mismo número, leído de la transacción
```

El primero se escribió a las 00:36:45, casi nueve minutos antes de la suya, en la transacción [`f836bcf4...`](https://stellar.expert/explorer/testnet/tx/f836bcf45e06c9fce512a25ac05d962fc7f54733a4a1cfc1c64213f7bfe37ed7), y se compara igual. El archivo tenía entonces otro formato, para un solo aporte:

```bash
git show 318c829:./ceremony-announcement.json | sha256sum
# 0332b2e5864f2a8062b132df6f79591557adf9cc11b5969eef05cee7a33875e0
echo AzKy5YZPKoBisTLfb3lZFVet+cwRtZae7wXO56M4deA= | base64 -d | od -An -tx1
```

La red de prueba se reinicia cada tanto y ese día las transacciones se pierden. Queda la hora de los commits, que vale menos porque la pone quien los escribe.
