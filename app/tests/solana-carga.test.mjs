// Las dependencias de Solana tienen que cargar con require en un servidor que no acepta require de un módulo ESM:
// así corre el entorno donde se despliega la app. Si una actualización vuelve a meter una dependencia que es solo
// ESM en el camino CommonJS, esta prueba lo dice antes que el despliegue.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("las dependencias de Solana cargan con require donde no se acepta require de un módulo ESM", () => {
  const r = spawnSync(
    process.execPath,
    ["--no-experimental-require-module", "-e", "require('@solana/web3.js'); require('@solana/spl-token')"],
    { cwd: fileURLToPath(new URL("..", import.meta.url)), encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr);
});
