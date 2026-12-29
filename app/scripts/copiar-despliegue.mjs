// Copia lo público del despliegue del contrato (contracts/rumbo-pass/deploy/testnet.json) a app/deploy/, para que
// entre en el paquete que se sube a Vercel: con la carpeta raíz en app/, lo que está afuera no viaja. Corre antes
// de next build (pnpm build). Sin RUMBO_DEPLOY_SOURCE, si no encuentra el original (una compilación sin el resto del repositorio), deja la
// copia que haya y no falla. La app lo lee con RUMBO_DEPLOY_JSON=./deploy/testnet.json (src/server/stellar.ts).
// Con el contrato de las votaciones (contracts/rumbo-vote) hace lo mismo, en app/deploy/rumbo-vote.json: ese lo
// encuentra solo src/server/voto/despliegue.ts, y sin él la app anda igual y no ofrece votaciones.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Un origen explícito se resuelve desde app/. Nunca sustituirlo por la puerta de otro entorno.
const source = process.env.RUMBO_DEPLOY_SOURCE?.trim();
const origen = resolve(appDir, source ?? "../contracts/rumbo-pass/deploy/testnet.json");
const destino = join(appDir, "deploy", "testnet.json");
const origenVoto = join(appDir, "..", "contracts", "rumbo-vote", "deploy", "testnet.json");
const destinoVoto = join(appDir, "deploy", "rumbo-vote.json");

if ((process.env.RUMBO_CHAIN ?? "").trim().toLowerCase() === "solana") {
  // En Solana no hay contrato desplegado: cada tipo de credencial crea su registro al publicar (src/server/solana).
  console.log("deploy/testnet.json: no hace falta con RUMBO_CHAIN=solana");
} else if (source !== "" && existsSync(origen)) {
  mkdirSync(dirname(destino), { recursive: true });
  copyFileSync(origen, destino);
  console.log("deploy/testnet.json copiado del contrato");
} else if (source !== undefined) {
  console.error("No se encontró el archivo de RUMBO_DEPLOY_SOURCE.");
  process.exit(1);
} else if (existsSync(destino)) {
  console.log("deploy/testnet.json: se usa la copia que ya había");
} else {
  console.warn("deploy/testnet.json: no hay original ni copia; publicar eventos nuevos desde una plantilla no va a andar");
}

if ((process.env.RUMBO_CHAIN ?? "").trim().toLowerCase() !== "solana" && existsSync(origenVoto)) {
  mkdirSync(dirname(destinoVoto), { recursive: true });
  copyFileSync(origenVoto, destinoVoto);
  console.log("deploy/rumbo-vote.json copiado del contrato de las votaciones");
}
