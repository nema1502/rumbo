import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, MOTOR } from "./lib/entorno.mjs";
entornoDePrueba();
delete process.env.RUMBO_RETENTION;

function ejecutar(...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ["scripts/retencion.mjs", ...args], {
    encoding: "utf8", env: { PATH: process.env.PATH, RUMBO_REPO: "sqlite", RUMBO_DATA_DIR: process.env.RUMBO_DATA_DIR,
      RUMBO_MAILER: "dev", RUMBO_RETENTION: process.env.RUMBO_RETENTION ?? "off" },
  });
  return { status, stdout, stderr };
}

test("el proceso no se activa con argumentos ni repite datos privados", () => {
  const help = ejecutar("--help");
  assert.equal(help.status, 0);
  assert.equal(help.stderr, "");
  assert.match(help.stdout, /--dry-run/);
  const apagado = { status: 1, stdout: "", stderr: "Retención apagada. / Retention disabled.\n" };
  for (const op of ["--request", "--keep-name", "--hide-name"]) {
    assert.deepEqual(ejecutar(op, "feria", "privado"), apagado);
  }
  assert.deepEqual(ejecutar("--run"), apagado);
  assert.deepEqual(ejecutar("--run", "--dry-run", "privado"), { status: 1, stdout: "", stderr: help.stdout });
  assert.deepEqual(ejecutar("--dry-run"), { status: 0, stdout: '{"simular":true,"eventos":0,"dieta":0,"datos":0,"solicitud":0,"avisos":0,"borrados":0,"errores":0}\n', stderr: "" });
});

test("la CLI registra el pedido verificado sin imprimirlo y no borra sin correo", { skip: MOTOR !== "sqlite" }, async t => {
  const { getRepo } = await import("../src/server/repo.ts");
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  const { pass, person } = await paseDePrueba(repo, datos);
  process.env.RUMBO_RETENTION = "enabled";
  t.after(() => { delete process.env.RUMBO_RETENTION; });
  const pedido = { status: 0, stdout: "Pedido registrado. / Request recorded.\n", stderr: "" };
  for (const op of ["--keep-name", "--hide-name", "--request", "--request"]) {
    assert.deepEqual(ejecutar(op, datos.event.slug, pass.id), pedido);
  }
  for (const simular of [true, false]) {
    const resumen = { simular, eventos: 1, dieta: 0, datos: 0, solicitud: 1, avisos: 0, borrados: 0, errores: 0 };
    assert.deepEqual(ejecutar(simular ? "--dry-run" : "--run"), { status: 0, stdout: JSON.stringify(resumen) + "\n", stderr: "" });
    assert.equal((await repo.getPersonById(person.id)).email, person.email);
  }
});
