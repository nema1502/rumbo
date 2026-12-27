# La ceremonia de la llave

[In English](CEREMONY.md)

Groth16 necesita una llave que se arma una vez, en dos fases, cada una con azar que después hay que olvidar. Quien se quede con todo el azar de cualquiera de las dos puede fabricar pruebas falsas. Acá está cómo se hizo, qué hay que creer y cómo comprobar el resto.

## Qué hay que creer, sin vueltas

- **Fase 1:** que se olvidó el azar de al menos uno de sus ocho aportes. Es pública y no participamos. El README de `snarkjs` da el archivo y su hash, y no dice quiénes aportaron.
- **Fase 2: que Rumbo olvidó el suyo.** Hubo un solo aporte, y fue nuestro. El guion lo sacó del generador del sistema, lo tuvo en la memoria del proceso y no lo escribió en ningún lado, pero eso no se puede demostrar.
- **El cierre con drand no reemplaza a otra persona.** Es un número público: sirve para que no pudiéramos elegir la llave final a gusto, no para tapar el aporte si alguien lo guardó.

**Si alguien hubiera guardado el azar de la fase 2, podría inventar votos.** Si además lleva los votos, como nuestro servidor, podría cambiar uno antes de que llegue a la cadena. No podría saber de quién es cada voto: para eso alcanza con que la llave esté bien formada, y eso lo comprueba `pnpm verify`. Y costaría darse cuenta: el contrato no compara cuántos votos hay con cuánta gente se anotó, así que solo se vería si hubiera más votos que personas.

Para una votación con plata o poder en juego hacen falta más aportes, de gente que no sea de Rumbo. En la fase 2 alcanza con uno solo que olvide el suyo.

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
2. `ceremony.mjs finish` espera la ronda, cierra la llave con ella y escribe los archivos nuevos de la app y del contrato.
3. Corrés `pnpm verify` y comparás la huella del anuncio con la tuya.

Los aportes van de a uno. Si dos personas parten de la misma llave, la segunda lo tiene que rehacer sobre la nueva. Las votaciones ya desplegadas siguen con la llave con la que nacieron.

## El aporte de una máquina de GitHub

[`ceremony.yml`](../../.github/workflows/ceremony.yml) corre ese mismo `contribute` en una máquina que GitHub crea para el trabajo y destruye al terminar. La corrida es pública. Guarda la llave y su huella, nunca el azar. Un segundo trabajo, que no ejecuta código nuestro, firma la llave: así cualquiera comprueba de qué corrida, de qué commit y de qué workflow salió. GitHub guarda el archivo por un tiempo, y para bajarlo hay que tener la sesión iniciada. Con ese archivo:

```bash
gh attestation verify voto_contributed.zkey -R nema1502/rumbo --deny-self-hosted-runners \
  --signer-workflow nema1502/rumbo/.github/workflows/ceremony.yml --source-ref refs/heads/main
```

El trabajo no cambia nada del repositorio. La llave nueva entra después, con los mismos pasos que cualquier otro aporte, y el número de la corrida queda adentro, como nombre.

- **Qué suma:** un azar que nunca estuvo en una computadora nuestra. Para inventar votos por la fase 2 haría falta el nuestro y también el de esa máquina.
- **Qué no suma:** otra persona. El trabajo lo lanzamos nosotros, porque pide permiso de escritura en el repositorio. Hay que creer que GitHub destruyó la máquina y que nadie le miró la memoria. El código que corrió es el nuestro, que se puede leer en el commit firmado, y el de `snarkjs`, en la versión que ese commit deja fija.

**La llave publicada todavía no tiene un aporte de GitHub.**

## Qué se hizo, el 27 de diciembre de 2026 (UTC)

| Paso | Hora | Qué |
|---|---|---|
| Circuito | | `voto.r1cs`, sha256 `62943fcef242ce1880212f93f5f23cfda56b878cd6fe7bd021b8f0371748ad3a` |
| Fase 1 | | [`pot28_bls12381_0008_prepared_12.ptau`](https://circom.info/pot28_bls12381_0008_prepared_12.ptau), la pública que lista el README de snarkjs. blake2b `195a798f0f3ba1554a8602d95a0d3b463b908e825a0209f210624ab6a0f629efcd7921477a9f9fb1ba487bcdc47292db64d773cf62b5883afbc94c3eb31667b7` |
| Llave inicial | | sha256 `11a260d4506f57618a1cf2eb757265ba248e18bc030de20ab2403552946a9eb1`. Sale siempre igual del circuito y la fase 1 |
| Aporte | 00:36:24 | Huella `7b69375f96a3edbbffc325018b92807e853998d8d8994e9a87c839b4af467eaf3eb5dec4418371fbf181e62073a1a8b6e75d9a85490dd43e4756af4f85c3dc53` |
| Anuncio | 00:36:45 | El hash de la llave aportada y la ronda 35176321 de drand, que todavía no existía, anotados en la red de prueba de Stellar |
| Cierre | 00:45:27 | La ronda salió: `0b8e7f58e160d5a0c0899e2cf6b2792191746cb128ab1a6b17bb9e1511f7c7fa`. Se aplicó con 2^10 vueltas. Huella `1a91190f983aa8166b1f7d3384f11da173b43bffdf24fc9e1339cdb6d8849a0ed30615ea2894692363360f54c0b41cde3d0d424801e9ff2b1e28f84d69aa3163` |

Los tres archivos publicados, en `app/public/voto/`:

| Archivo | sha256 |
|---|---|
| `voto.zkey` | `9ae696d710edf42cab3f79fa3fe0a1b861a69f133581f85e05428a162fa92b8a` |
| `voto.wasm` | `9d95263bbeb6c944800a48f42a6464e9ac70fea67292e547047662525115b0f2` |
| `verification_key.json` (con finales de línea LF) | `9afdd3d27ff8171930d0fb47e5bc565a300b4abaa7ee26b1bea2504fba2802d2` |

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
```

Tiene que terminar en `ZKey Ok!`, mostrar las dos huellas de arriba y decir `Beacon generator` con el mismo número que responde drand. (`pnpm verify` deja la fase 1 en `build/`; si no lo corriste, bajala del enlace de la tabla.)

**Que la ronda se anunció antes de salir:** el sha256 del anuncio quedó escrito en la red de prueba de Stellar a las 00:36:45, casi nueve minutos antes de la ronda, en la transacción [`f836bcf4...`](https://stellar.expert/explorer/testnet/tx/f836bcf45e06c9fce512a25ac05d962fc7f54733a4a1cfc1c64213f7bfe37ed7) (el dato `rumbo-vote-ceremony`, en base64). Para comparar hay que tomar el archivo como estaba en ese commit. Después cambió de formato, para que entre más de un aporte, y el de hoy da otro hash:

```bash
git show 318c829:./ceremony-announcement.json | sha256sum
# 0332b2e5864f2a8062b132df6f79591557adf9cc11b5969eef05cee7a33875e0
echo AzKy5YZPKoBisTLfb3lZFVet+cwRtZae7wXO56M4deA= | base64 -d | od -An -tx1
# el mismo número, leído de la transacción
```

La red de prueba se reinicia cada tanto y ese día la transacción se pierde. Queda la hora del commit del anuncio, que vale menos porque la pone quien lo escribe.
