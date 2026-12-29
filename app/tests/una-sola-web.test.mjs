// Una sola web: la landing de site/ servida por la app (la copia a public/ y las reescrituras), el idioma que las dos
// comparten en una cookie, y el dominio viejo que manda al de hoy sin que un enlace armado a mano lleve a otro sitio.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import vm from "node:vm";
import { SITE_ENTRIES, copySite, servedText } from "../scripts/copiar-sitio.mjs";
import { APP_DIR } from "./lib/entorno.mjs";

const { default: config } = await import("../next.config.ts");
const { NextRequest } = await import("next/server");
const { middleware, config: enrutador } = await import("../src/middleware.ts");
const { oldHostRedirect } = await import("../src/lib/dominio-viejo.ts");

const SITE = join(APP_DIR, "..", "site");
const temporal = mkdtempSync(join(tmpdir(), "rumbo-sitio-"));
after(() => rmSync(temporal, { recursive: true, force: true }));

/** Una carpeta vacía propia de la prueba, con los archivos que se le pidan. */
let cuenta = 0;
function carpeta(archivos = {}) {
  const dir = join(temporal, String(++cuenta));
  mkdirSync(dir, { recursive: true });
  for (const [ruta, texto] of Object.entries(archivos)) {
    mkdirSync(join(dir, ruta, ".."), { recursive: true });
    writeFileSync(join(dir, ruta), texto);
  }
  return dir;
}

/** Una landing de juguete completa: cada nombre de la lista, con una marca para reconocerla. */
function sitioDeJuguete(marca) {
  return carpeta(Object.fromEntries(SITE_ENTRIES.map((nombre) => [nombre.includes(".") ? nombre : `${nombre}/pieza.txt`, `${marca} ${nombre}`])));
}

// ---------- La copia ----------

test("la copia trae la landing entera, saca lo viejo de esos nombres y no toca lo demás de public/", () => {
  const from = sitioDeJuguete("nueva");
  writeFileSync(join(from, "vercel.json"), "{}");
  writeFileSync(join(from, "robots.txt"), "el de la landing");
  const to = carpeta({ "robots.txt": "el de la app", "sw.js": "escáner", "scan/icono.svg": "icono", "index.html": "vieja", "assets/borrado-en-site.png": "resto" });

  assert.equal(copySite({ from, to, chain: "" }), "copied");
  assert.equal(readFileSync(join(to, "index.html"), "utf8"), "nueva index.html");
  assert.equal(readFileSync(join(to, "assets", "pieza.txt"), "utf8"), "nueva assets");
  assert.equal(existsSync(join(to, "assets", "borrado-en-site.png")), false, "queda un archivo que ya no está en site/");
  assert.equal(readFileSync(join(to, "robots.txt"), "utf8"), "el de la app");
  assert.equal(readFileSync(join(to, "sw.js"), "utf8"), "escáner");
  assert.equal(readFileSync(join(to, "scan", "icono.svg"), "utf8"), "icono");
  assert.equal(existsSync(join(to, "vercel.json")), false);
});

test("lo que baja un celular va sin comentarios y con los estilos adentro de la página, y es la misma página", () => {
  const written = (name) => readFileSync(join(SITE, name), "utf8");
  for (const page of ["index.html", "numeros.html"]) {
    const sheets = [...written(page).matchAll(/<link rel="stylesheet" href="([\w-]+\.css)">/g)].map(([, name]) => name);
    assert.ok(sheets.length > 1, page);
    const served = servedText(SITE, page);
    assert.doesNotMatch(served, /<!--|rel="stylesheet"/, page);
    assert.equal(served.split("<style>").length - 1, sheets.length, page);
    for (const sheet of sheets) assert.ok(served.includes(servedText(SITE, sheet)), `${page}: ${sheet}`);
    // Lo que se lee es lo mismo, palabra por palabra
    const words = (html) => html.slice(html.indexOf("<body")).replace(/<!--[\s\S]*?-->|<[^>]*>/g, " ").split(/\s+/).join(" ");
    assert.equal(words(served), words(written(page)), page);
  }
  // En un guion solo se va el renglón que es entero un comentario: lo demás queda como está, y se puede correr
  for (const name of SITE_ENTRIES.filter((entry) => entry.endsWith(".js"))) {
    const [before, after] = [written(name), servedText(SITE, name)].map((text) => text.split(/\r?\n/));
    let isComment = false;
    const code = before.filter((line) => {
      const starts = /^\s*(?:\/\/|\/\*\*)/.test(line);
      const skip = isComment || starts;
      if (starts && /^\s*\/\*\*/.test(line)) isComment = true;
      if (/\*\/\s*$/.test(line)) isComment = false;
      return !skip;
    });
    assert.deepEqual(after, code, name);
    assert.doesNotThrow(() => new vm.Script(after.join("\n")), name);
  }
  // Y una dirección no es un comentario
  const from = carpeta({ "a.js": 'const b = "https://rum.bo"; // queda\n// se va\n/** se va\n * entero */\nconst c = 1;\n', "a.css": "/* se va */\na { color: red; } /* se va */\nb { color: blue; }\n" });
  assert.equal(servedText(from, "a.js"), 'const b = "https://rum.bo"; // queda\nconst c = 1;\n');
  assert.equal(servedText(from, "a.css"), "a { color: red; }b { color: blue; }\n");
});

test("sin site/ (el build que se sube a Vercel) usa la copia que viajó, y si no está entera falla y dice qué falta", () => {
  const from = join(temporal, "no-existe");
  const to = sitioDeJuguete("copia");
  assert.equal(copySite({ from, to, chain: undefined }), "kept");
  assert.equal(readFileSync(join(to, "index.html"), "utf8"), "copia index.html");

  rmSync(join(to, "numeros.html"));
  assert.throws(() => copySite({ from, to, chain: "" }), /landing is missing.*lacks numeros\.html\./s);
  assert.throws(() => copySite({ from, to: carpeta(), chain: "" }), /lacks index\.html, numeros\.html/);
});

test("con un site/ incompleto falla antes de borrar la copia buena", () => {
  const from = sitioDeJuguete("nueva");
  rmSync(join(from, "assets"), { recursive: true });
  const to = sitioDeJuguete("copia");
  assert.throws(() => copySite({ from, to, chain: "" }), /incomplete.*lacks assets/s);
  assert.equal(readFileSync(join(to, "assets", "pieza.txt"), "utf8"), "copia assets");
});

test("la edición de Solana no lleva la landing: ni copia ni falla", () => {
  const to = carpeta();
  assert.equal(copySite({ from: join(temporal, "no-existe"), to, chain: " Solana " }), "skipped");
  assert.deepEqual(readdirSync(to), []);
});

test("corrido como comando, sin landing sale con error y lo explica sin una traza", () => {
  // Un app/ sin nada al lado, como el que recibe Vercel, pero sin la copia
  const app = carpeta();
  cpSync(join(APP_DIR, "scripts", "copiar-sitio.mjs"), join(app, "scripts", "copiar-sitio.mjs"));
  const r = spawnSync(process.execPath, [join(app, "scripts", "copiar-sitio.mjs")], { encoding: "utf8", env: { ...process.env, RUMBO_CHAIN: "" } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^The landing is missing/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});

test("la lista de la copia es la de site/ y la de .gitignore, y pnpm dev y pnpm build la corren antes de Next", () => {
  const AFUERA = ["og.html", "robots.txt", "vercel.json"];
  assert.deepEqual(readdirSync(SITE).filter((n) => !n.startsWith(".")).sort(), [...SITE_ENTRIES, ...AFUERA].sort(), "algo nuevo en site/: va en SITE_ENTRIES o en lo que queda afuera");

  const ignorados = [...readFileSync(join(APP_DIR, "..", ".gitignore"), "utf8").matchAll(/^app\/public\/(.+?)\/?\r?$/gm)].map((m) => m[1]);
  assert.deepEqual(ignorados.sort(), [...SITE_ENTRIES].sort());

  const { scripts } = JSON.parse(readFileSync(join(APP_DIR, "package.json"), "utf8"));
  for (const nombre of ["dev", "build"]) assert.match(scripts[nombre], /node scripts\/copiar-sitio\.mjs && next /, nombre);
});

test("lo que piden las dos páginas de la landing está en lo que se copia", () => {
  for (const pagina of ["index.html", "numeros.html"]) {
    const html = readFileSync(join(SITE, pagina), "utf8");
    const pedidos = [...html.matchAll(/\s(?:src|poster|data-src|href)="\/?([\w-][\w./-]*\.[a-z0-9]+)(?:\?v=\w+)?"/g)].map((m) => m[1]);
    assert.ok(pedidos.length > 5, pagina);
    for (const ruta of pedidos) {
      // Las letras y la ficha para instalarla en el celular son las mismas de la app, y ya están en su carpeta pública: no se copian.
      if (/^(?:letras|instalar)\//.test(ruta)) {
        assert.ok(existsSync(join(APP_DIR, "public", ruta)), `${pagina}: no existe ${ruta}`);
        continue;
      }
      assert.ok(existsSync(join(SITE, ruta)), `${pagina}: no existe ${ruta}`);
      assert.ok(SITE_ENTRIES.includes(ruta.split("/")[0]), `${pagina}: ${ruta} no se copia`);
    }
  }
  // Las letras y los dibujos que piden las hojas de estilo. Lo que empieza con una barra lo sirve la app
  for (const hoja of SITE_ENTRIES.filter((nombre) => nombre.endsWith(".css"))) {
    for (const [, ruta] of readFileSync(join(SITE, hoja), "utf8").matchAll(/url\("(?!data:)([^"]+)"\)/g)) {
      assert.ok(existsSync(ruta.startsWith("/") ? join(APP_DIR, "public", ruta) : join(SITE, ruta)), `${hoja}: no existe ${ruta}`);
    }
  }
});

test("en la portada no queda ningún archivo que ya nadie pide", () => {
  const pide = ["index.html", "numeros.html", ...SITE_ENTRIES.filter((nombre) => /\.(?:css|js)$/.test(nombre))].map((nombre) => readFileSync(join(SITE, nombre), "utf8")).join("\n");
  // Lo que se pide desde afuera: el video desde los README, la tarjeta desde las redes, el logo y la licencia de la letra.
  const DESDE_AFUERA = /^(?:mvp-(?:es|en)\.mp4|og\.png|logo\.svg|OFL-\w+\.txt)$/;
  // Al elegir otro tipo de evento, isla.js cambia los dibujos de su isla: el nombre lo arma con ese tipo.
  const [, dondeSeLaVe] = /const SUS_ISLAS = (\[.*\]);/.exec(pide);
  const alElegir = [...pide.matchAll(/name="tipo" value="(\w+)"/g)].flatMap(([, tipo]) => JSON.parse(dondeSeLaVe).map(([, cual]) => `isla-${tipo}${cual}.svg`));
  const sobran = readdirSync(join(SITE, "assets"), { recursive: true, withFileTypes: true }).filter((archivo) => archivo.isFile() && !pide.includes(archivo.name) && !alElegir.includes(archivo.name) && !DESDE_AFUERA.test(archivo.name));
  assert.deepEqual(sobran.map(({ name }) => name), []);
});

// ---------- Las reescrituras ----------

test("/ y /numeros son la landing; en la edición de Solana, / es la lista de eventos", async () => {
  const antes = process.env.RUMBO_CHAIN;
  try {
    delete process.env.RUMBO_CHAIN;
    const stellar = await config.rewrites();
    assert.deepEqual(stellar.beforeFiles, [
      { source: "/", destination: "/index.html" },
      { source: "/numeros", destination: "/numeros.html" },
    ]);
    for (const { destination } of stellar.beforeFiles) assert.ok(SITE_ENTRIES.includes(destination.slice(1)), destination);

    process.env.RUMBO_CHAIN = "Solana";
    assert.deepEqual((await config.rewrites()).beforeFiles, [{ source: "/", destination: "/eventos" }]);
  } finally {
    if (antes === undefined) delete process.env.RUMBO_CHAIN;
    else process.env.RUMBO_CHAIN = antes;
  }
  // Una página en la raíz de la app quedaría tapada por la landing sin que nadie lo note
  assert.equal(existsSync(join(APP_DIR, "src", "app", "page.tsx")), false);
  assert.equal(existsSync(join(APP_DIR, "src", "app", "eventos", "page.tsx")), true);
  const assets = (await config.headers()).filter((r) => r.source === "/assets/:path*").flatMap((r) => r.headers);
  assert.deepEqual(assets, [{ key: "Cache-Control", value: "public, max-age=86400" }]);
});

test("quien escribe /en o /es a mano llega a la portada en ese idioma, y no le tapan la dirección a nada", async () => {
  assert.deepEqual(await config.redirects(), [
    { source: "/es", destination: "/?lang=es", permanent: false },
    { source: "/en", destination: "/?lang=en", permanent: false },
  ]);
  // Los eventos viven en /e/<nombre>, y ninguna página ni archivo se llama así
  for (const lang of ["es", "en"]) for (const dir of [join(APP_DIR, "src", "app"), join(APP_DIR, "public"), SITE]) assert.equal(existsSync(join(dir, lang)), false, `${dir}: ${lang}`);
});

// ---------- El middleware ----------

const VIEJO = "rumbo-eventos-app.vercel.app";
const HOY = "https://rumbo-eventos.vercel.app";

/** Corre fn con esas variables y después deja las de antes. */
function conVariables(variables, fn) {
  const antes = Object.fromEntries(Object.keys(variables).map((k) => [k, process.env[k]]));
  const poner = (valores) => {
    for (const [k, v] of Object.entries(valores)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  poner(variables);
  try {
    return fn();
  } finally {
    poner(antes);
  }
}

const pasar = (ruta, { cookie, navegador, host = "localhost:3000", method = "GET" } = {}) =>
  middleware(new NextRequest(`http://localhost:3000${ruta}`, { method, headers: { host, ...(cookie ? { cookie } : {}), ...(navegador ? { "accept-language": navegador } : {}) } }));
const idioma = (respuesta) => respuesta.headers.get("x-middleware-request-x-rumbo-lang");

test("el idioma: ?lang= manda, después la cookie, después castellano, y la cookie se guarda solo con ?lang=", () => {
  conVariables({ RUMBO_OLD_HOSTS: undefined }, () => {
    // Quien nunca eligió no queda fijado en castellano
    const sinNada = pasar("/eventos");
    assert.equal(idioma(sinNada), "es");
    assert.equal(sinNada.headers.get("set-cookie"), null);

    const conCookie = pasar("/eventos", { cookie: "rumbo.lang=en" });
    assert.equal(idioma(conCookie), "en");
    assert.equal(conCookie.headers.get("set-cookie"), null);

    const eligiendo = pasar("/eventos?lang=en");
    assert.equal(idioma(eligiendo), "en");
    assert.match(eligiendo.headers.get("set-cookie"), /^rumbo\.lang=en; Path=\/;.*Max-Age=31536000;.*SameSite=lax$/i);

    const cambiando = pasar("/eventos?lang=es", { cookie: "rumbo.lang=en" });
    assert.equal(idioma(cambiando), "es");
    assert.match(cambiando.headers.get("set-cookie"), /^rumbo\.lang=es;/);

    // Ya elegido, no hace falta escribirla de nuevo; y un idioma que no existe no se guarda ni pisa el elegido
    assert.equal(pasar("/eventos?lang=en", { cookie: "rumbo.lang=en" }).headers.get("set-cookie"), null);
    const raro = pasar("/eventos?lang=fr", { cookie: "rumbo.lang=en" });
    assert.equal(idioma(raro), "en");
    assert.equal(raro.headers.get("set-cookie"), null);
    assert.equal(pasar("/eventos", { cookie: "rumbo.lang=fr" }).headers.get("set-cookie"), null);
  });
});

test("sin haber elegido, la app sale en el idioma del navegador, con la misma regla que la landing", () => {
  conVariables({ RUMBO_OLD_HOSTS: undefined }, () => {
    for (const [navegador, lang] of [["en-US,en;q=0.9,es;q=0.8", "en"], ["es-BO,es;q=0.9,en;q=0.8", "es"], ["ES", "es"], ["pt-BR,pt;q=0.9", "en"], ["*", "es"], ["", "es"]]) {
      const respuesta = pasar("/e/hackaton-comunidad", { navegador });
      assert.equal(idioma(respuesta), lang, navegador);
      assert.equal(respuesta.headers.get("set-cookie"), null, "no lo eligió: no se guarda");
    }
    assert.equal(idioma(pasar("/eventos", { navegador: "en-US", cookie: "rumbo.lang=es" })), "es", "lo elegido manda");
    assert.equal(idioma(pasar("/eventos?lang=es", { navegador: "en-US" })), "es");
  });
  assert.match(readFileSync(join(SITE, "index.html"), "utf8"), /navigator\.language \|\| "es"\)\.toLowerCase\(\)\.startsWith\("es"\) \? "es" : "en"/);
});

test("la dirección corta de armar se contesta en el borde: con el tipo de evento, con el idioma, y sin despertar al servidor", () => {
  conVariables({ RUMBO_OLD_HOSTS: undefined }, () => {
    const lleva = (ruta, opciones) => {
      const respuesta = pasar(ruta, opciones);
      assert.equal(respuesta.status, 307, ruta);
      assert.equal(respuesta.headers.get("x-middleware-next"), null, `${ruta}: sigue hasta el servidor`);
      const { origin, pathname, search } = new URL(respuesta.headers.get("location"));
      assert.equal(origin, "http://localhost:3000", ruta);
      return pathname + search;
    };
    for (const [ruta, destino] of [
      ["/armar", "/admin/nuevo"],
      ["/armar?tipo=meetup", "/admin/nuevo?plantilla=meetup"],
      ["/armar?plantilla=hackaton", "/admin/nuevo?plantilla=hackaton"],
      ["/armar?plantilla=nada&tipo=taller", "/admin/nuevo?plantilla=taller"],
      ["/armar?lang=en&plantilla=hackaton", "/admin/nuevo?plantilla=hackaton&lang=en"],
      ["/armar?lang=fr", "/admin/nuevo"],
      // Lo que no es de armar no pasa a la otra página: ni un tipo inventado, ni un parámetro de más, ni otro sitio
      ["/armar?tipo=//otro.example&volver=https://otro.example&detalle=1", "/admin/nuevo"],
    ]) assert.equal(lleva(ruta), destino);
    // El idioma queda además en la cookie, como en cualquier otra página
    assert.match(pasar("/armar?tipo=meetup&lang=en").headers.get("set-cookie"), /^rumbo\.lang=en;/);
    assert.equal(pasar("/armar?tipo=meetup").headers.get("set-cookie"), null);
    // Y las que se le parecen siguen de largo
    for (const ruta of ["/admin/nuevo?plantilla=meetup", "/armar/algo", "/armario", "/admin/feria/armar"]) assert.equal(pasar(ruta).headers.get("location"), null, ruta);
  });
  // Por el dominio viejo, primero se pasa al de hoy, con todo lo que traía
  conVariables({ RUMBO_OLD_HOSTS: VIEJO, NEXT_PUBLIC_BASE_URL: HOY }, () => assert.equal(pasar("/armar?tipo=meetup&lang=en", { host: VIEJO }).headers.get("location"), `${HOY}/armar?tipo=meetup&lang=en`));
  assert.equal(existsSync(join(APP_DIR, "src", "app", "armar")), false, "si hay una página, el servidor la vuelve a contestar");
});

test("el middleware mira las páginas, la landing incluida, y no los archivos ni la API", () => {
  const mira = (ruta) => new RegExp(`^${enrutador.matcher[0]}$`).test(ruta);
  for (const ruta of ["/", "/numeros", "/eventos", "/e/hackaton-comunidad", "/entrar", "/armar"]) assert.equal(mira(ruta), true, ruta);
  for (const ruta of ["/index.html", "/assets/mark.svg", "/sw.js", "/robots.txt", "/_next/static/x", "/api/hora"]) assert.equal(mira(ruta), false, ruta);
});

test("por el dominio viejo se pasa al de hoy con 307, a la misma página y con la misma consulta", () => {
  conVariables({ RUMBO_OLD_HOSTS: ` otro.example, ${VIEJO.toUpperCase()}`, NEXT_PUBLIC_BASE_URL: `${HOY}/` }, () => {
    for (const ruta of ["/", "/eventos", "/e/hackaton-comunidad?lang=en", "/p/ABCDEFGH?k=una%2Bclave", "/admin/feria?k=abc&x=1", "/entrar", "/scanner"]) {
      for (const method of ["GET", "HEAD"]) {
        const r = pasar(ruta, { host: VIEJO, method });
        assert.equal(r.status, 307, `${method} ${ruta}`);
        assert.equal(r.headers.get("location"), `${HOY}${ruta}`);
        assert.equal(r.headers.get("set-cookie"), null);
      }
    }
    // Lo que se manda no se redirige: perdería el cuerpo o las cookies de la sesión
    assert.equal(pasar("/admin/nuevo", { host: VIEJO, method: "POST" }).headers.get("location"), null);
    // El escáner con cosas sin mandar y la credencial guardada viven en el navegador para ese dominio
    for (const ruta of ["/scan", "/scan?demo=1", "/scan/algo", "/p/guardada", "/p/guardada/"]) assert.equal(pasar(ruta, { host: VIEJO }).headers.get("location"), null, ruta);
    // Por cualquier otro dominio no pasa nada
    for (const host of ["rumbo-eventos.vercel.app", "localhost:3000", `${VIEJO}.otro.example`, `x${VIEJO}`]) assert.equal(pasar("/eventos", { host }).headers.get("location"), null, host);
  });
});

test("la API y los archivos quedan en el dominio viejo aunque el middleware llegue a verlos", () => {
  const a = (pathname, method = "GET") => oldHostRedirect({ method, host: VIEJO, pathname, search: "" }, VIEJO, HOY);
  for (const ruta of ["/api", "/api/mcp", "/api/scan/sync", "/_next/static/x", "/sw.js", "/assets/mark.svg"]) assert.equal(a(ruta), null, ruta);
  assert.equal(a("/apicultura"), `${HOY}/apicultura`);
});

test("sin las variables, o con el mismo dominio de los dos lados, no redirige", () => {
  const pedido = { method: "GET", host: VIEJO, pathname: "/eventos", search: "" };
  assert.equal(oldHostRedirect(pedido, undefined, HOY), null);
  assert.equal(oldHostRedirect(pedido, "", HOY), null);
  assert.equal(oldHostRedirect(pedido, " , ", HOY), null);
  assert.equal(oldHostRedirect(pedido, VIEJO, undefined), null);
  assert.equal(oldHostRedirect(pedido, VIEJO, "sin-esquema"), null);
  assert.equal(oldHostRedirect({ ...pedido, host: null }, VIEJO, HOY), null);
  assert.equal(oldHostRedirect(pedido, VIEJO, `https://${VIEJO}`), null, "daría vueltas sin fin");
  // Se entiende igual si alguien pega la dirección completa en la lista
  assert.equal(oldHostRedirect(pedido, `https://${VIEJO}/`, HOY), `${HOY}/eventos`);
});

test("un enlace armado a mano por el dominio viejo nunca manda a otro sitio", () => {
  const RUTAS = ["//otro.example", "//otro.example/e/x", "///otro.example", "/\\otro.example", "/\\\\otro", "/%2F%2Fotro.example", "/@otro", "/:80@otro", "https://otro.example/", "javascript:alert(1)", "/e/x\r\nLocation: https://otro", "/../../otro", "/\t/otro"];
  const CONSULTAS = ["", "?volver=https://otro.example", "?@otro.example", "?//otro.example", "?x=1#@otro.example"];
  for (const pathname of RUTAS) {
    for (const search of CONSULTAS) {
      const destino = oldHostRedirect({ method: "GET", host: VIEJO, pathname, search }, VIEJO, HOY);
      if (destino === null) continue;
      assert.equal(new URL(destino).origin, HOY, `${JSON.stringify(pathname + search)} lleva a ${destino}`);
      assert.ok(destino.startsWith(`${HOY}/`) && !/[\r\n]/.test(destino), destino);
    }
  }
  // Las que sí redirigen tienen que estar entre las probadas, o la prueba no prueba nada
  assert.equal(oldHostRedirect({ method: "GET", host: VIEJO, pathname: "//otro", search: "" }, VIEJO, HOY), `${HOY}//otro`);
  // Las cabeceras del pedido tampoco eligen el destino
  conVariables({ RUMBO_OLD_HOSTS: VIEJO, NEXT_PUBLIC_BASE_URL: HOY }, () => {
    const r = middleware(new NextRequest("http://localhost:3000/eventos", { headers: { host: VIEJO, "x-forwarded-host": "otro.example", "x-forwarded-proto": "http" } }));
    assert.equal(r.headers.get("location"), `${HOY}/eventos`);
  });
});
