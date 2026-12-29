import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, MOTOR } from "./lib/entorno.mjs";
const dir = entornoDePrueba();
delete process.env.RUMBO_RETENTION;

const ejecutar = (...args) => ejecutarCon({}, ...args);
function ejecutarCon(env, ...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ["scripts/retencion.mjs", ...args], {
    encoding: "utf8", env: { PATH: process.env.PATH, RUMBO_REPO: "sqlite", RUMBO_DATA_DIR: process.env.RUMBO_DATA_DIR,
      RUMBO_MAILER: "dev", RUMBO_RETENTION: process.env.RUMBO_RETENTION ?? "off", ...env },
  });
  return { status, stdout, stderr };
}

const vacio = { status: 0, stdout: '{"simular":true,"eventos":0,"dieta":0,"datos":0,"solicitud":0,"avisos":0,"borrados":0,"errores":0}\n', stderr: "" };
const incompatible = { status: 1, stdout: "", stderr: "Revisá la base y el pedido. / Check the database and request.\n" };

test("Vercel no inicia el recorrido automático aunque esté habilitado", async t => {
  const { getDb } = await import("../src/server/base/index.ts");
  const { programarRetencion } = await import("../src/server/retencion/tarea.ts");
  const listar = t.mock.method(getDb(), "all", () => new Promise(() => {}));
  const previo = process.env.VERCEL;
  try {
    process.env.VERCEL = "1";
    process.env.RUMBO_RETENTION = "enabled";
    programarRetencion();
    assert.equal(listar.mock.callCount(), 0);
  } finally {
    delete process.env.RUMBO_RETENTION;
    if (previo === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previo;
  }
});

test("el manual exige confirmar la caducidad de copias antes de activar", () => {
  const manual = readFileSync(new URL("../MANUAL.md", import.meta.url), "utf8");
  assert.match(manual, /copias de seguridad.*plazo.*proveedor/i);
  assert.match(manual, /restaurar.*borrados/i);
});

test("la simulación no crea la carpeta ni la base", () => {
  const datos = join(dir, "vacia");
  mkdirSync(datos);
  for (const ruta of [datos, join(datos, "ausente")]) {
    assert.deepEqual(ejecutarCon({ RUMBO_DATA_DIR: ruta }, "--dry-run"), vacio);
    assert.deepEqual(readdirSync(datos), []);
  }
});

test("la simulación rechaza una base anterior a la 046 sin cambiar un byte", () => {
  const datos = join(dir, "anterior");
  mkdirSync(datos);
  const archivo = join(datos, "rumbo.db");
  const db = new DatabaseSync(archivo);
  try {
    db.exec("CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    const carpeta = "src/server/migrations";
    for (const nombre of readdirSync(carpeta).filter(n => n.endsWith(".sql") && n < "046").sort()) {
      db.exec(readFileSync(join(carpeta, nombre), "utf8"));
      db.prepare("INSERT INTO schema_migrations VALUES (?, ?)").run(nombre, new Date().toISOString());
    }
  } finally {
    db.close();
  }
  const antes = readFileSync(archivo);
  const resultado = ejecutarCon({ RUMBO_DATA_DIR: datos }, "--dry-run");
  assert.ok(antes.equals(readFileSync(archivo)), "cambió la base anterior a la 046");
  assert.deepEqual(resultado, incompatible);
});

test("la simulación no inicializa el directorio de PGlite", () => {
  const ruta = join(dir, "pglite");
  const env = { RUMBO_REPO: "pglite", RUMBO_PGLITE_DIR: ruta, RUMBO_DATA_KEY: Buffer.alloc(32, 1).toString("base64") };
  mkdirSync(ruta);
  assert.deepEqual(ejecutarCon(env, "--dry-run"), incompatible);
  assert.deepEqual(readdirSync(ruta), []);
  assert.deepEqual(ejecutarCon({ ...env, RUMBO_PGLITE_DIR: "memory" }, "--dry-run"), vacio);
});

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
  assert.deepEqual(ejecutar("--dry-run"), vacio);
});

test("la CLI registra el pedido verificado sin imprimirlo y no borra sin correo", { skip: MOTOR !== "sqlite" }, async t => {
  const { getRepo } = await import("../src/server/repo.ts");
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  const { pass, person } = await paseDePrueba(repo, datos);
  process.env.RUMBO_RETENTION = "enabled";
  t.after(() => { delete process.env.RUMBO_RETENTION; });
  const pedido = { status: 0, stdout: "Pedido registrado. / Request recorded.\n", stderr: "" };
  for (const op of ["--keep-name", "--hide-name"]) assert.deepEqual(ejecutar(op, datos.event.slug, pass.id), pedido);
  // No se hizo con una cuenta: si entró después con la suya, el borrado no la reconoce, y quien opera se entera acá.
  const { stdout, ...resto } = ejecutar("--request", datos.event.slug, pass.id);
  assert.deepEqual(resto, { status: 0, stderr: "" });
  assert.match(stdout, /^Pedido registrado\. \/ Request recorded\.\nEsa credencial no se hizo con una cuenta\..*\nThat pass was not made with an account\..*docs\/attendee-data\.md\n$/);
  await repo.upsertOrganizer({ publicKey: pass.account, provider: "pollar", name: person.name });
  assert.deepEqual(ejecutar("--request", datos.event.slug, pass.id), pedido);
  for (const simular of [true, false]) {
    const resumen = { simular, eventos: 1, dieta: 0, datos: 0, solicitud: 1, avisos: 0, borrados: 0, errores: simular ? 0 : 1 };
    const archivos = ["rumbo.db", "rumbo.db-wal"].map(nombre => join(dir, nombre));
    const antes = archivos.map(ruta => readFileSync(ruta));
    assert.deepEqual(ejecutar(simular ? "--dry-run" : "--run"), { status: simular ? 0 : 1, stdout: JSON.stringify(resumen) + "\n", stderr: "" });
    if (simular) archivos.forEach((ruta, i) => assert.ok(antes[i].equals(readFileSync(ruta))));
    assert.equal((await repo.getPersonById(person.id)).email, person.email);
  }
});

test("la simulación de Postgres continúa tras una sentencia fallida", { skip: MOTOR !== "postgres" }, async t => {
  const { getDb } = await import("../src/server/base/index.ts");
  const { getRepo } = await import("../src/server/repo.ts");
  const { recorrerEventos } = await import("../src/server/retencion/tarea.ts");
  const db = getDb(), repo = getRepo();
  for (let i = 0; i < 2; i++) {
    const datos = await eventoDePrueba(repo);
    await paseDePrueba(repo, datos);
  }
  await db.run("UPDATE events SET ends_at = '2020-01-01T00:00:00Z'");
  const transaction = db.transaction.bind(db);
  let falla = true;
  t.mock.method(db, "transaction", fn => transaction(async tx => {
    const one = tx.one.bind(tx);
    tx.one = async (sql, params) => {
      if (falla && sql.includes("FROM events WHERE id")) {
        falla = false;
        return one("SELECT 1 / 0");
      }
      return one(sql, params);
    };
    return fn(tx);
  }));
  const r = await recorrerEventos(true);
  assert.equal(falla, false);
  assert.deepEqual([r.errores, r.eventos, r.datos, r.borrados], [1, 1, 1, 0]);
});
