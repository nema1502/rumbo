// Apaga un perfil público con su dirección, si alguien lo denuncia: borra lo escrito y lo marcado, y el enlace deja de andar. No dice de quién
// es la cuenta, que no pierde nada más: la persona puede volver a publicar, con otra dirección. Usa la base de RUMBO_REPO.
//
//   node scripts/perfil-apagar.mjs https://.../perfil/<dirección>
//   node scripts/perfil-apagar.mjs <dirección>
import { APP_DIR, loadEnv } from "./lib/env.mjs";

const id = (process.argv[2] ?? "").trim().replace(/[?#].*$/, "").split("/").filter(Boolean).at(-1) ?? "";
if (!/^[a-f0-9-]{36}$/.test(id)) {
  console.error("Falta la dirección del perfil: node scripts/perfil-apagar.mjs https://.../perfil/<dirección>");
  process.exit(1);
}

process.chdir(APP_DIR);
loadEnv();
const { closeDb } = await import("../src/server/base/index.ts");
const { disableByAddress } = await import("../src/server/perfil/service.ts");
try {
  const isOff = await disableByAddress(id);
  console.log(isOff ? "Perfil apagado: su enlace ya no anda." : "No hay ningún perfil publicado en esa dirección.");
  if (!isOff) process.exitCode = 1;
} finally {
  await closeDb();
}
