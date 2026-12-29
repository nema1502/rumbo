// Las escenas del stand que cobra, dibujadas de verdad en los dos idiomas: hasta veinte palabras a la vista, que nadie pague sin ver de
// quién sale la plata, que mientras no se sepa cómo terminó un pago ninguna pantalla lo dé por hecho, y que cada cosa tenga su dibujo.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { aLaVista, dibujar, palabras } = await import("./lib/dibujar.mjs");
const { LANGS, dictionaries, makeT } = await import("../src/i18n/index.ts");
const { MAX_PRODUCTS } = await import("../src/lib/cobros/reglas.ts");
const { defaultLook } = await import("../src/world/templates.ts");
const { Caja } = await import("../src/components/cobros/Caja.tsx");
const { ClosedBooth } = await import("../src/components/cobros/ClosedBooth.tsx");
const { CobroEnPantalla } = await import("../src/components/cobros/CobroEnPantalla.tsx");
const { Comprobante } = await import("../src/components/cobros/Comprobante.tsx");
const { EntradaCaja } = await import("../src/components/cobros/EntradaCaja.tsx");
const { HojaProducto } = await import("../src/components/cobros/HojaProducto.tsx");
const { HojaVentas } = await import("../src/components/cobros/HojaVentas.tsx");
const { PayScene } = await import("../src/components/cobros/PayScene.tsx");
const { VentasStands } = await import("../src/components/cobros/VentasStands.tsx");
const { PAINTS, paintOf } = await import("../src/components/cobros/booth/paint.ts");
const { thingOf } = await import("../src/components/cobros/goods/things.ts");
const { Figure } = await import("../src/components/scene/person/Figure.tsx");
const { characterOf, encodeCharacter, lookOf } = await import("../src/components/scene/person/look.ts");
const { price } = await import("../src/components/cobros/words.ts");

const TOPE = 20;
const nada = () => undefined;
const look = defaultLook("hackaton");
const place = { look, tone: "dusk" };
const AT = "2026-12-27T17:30:00.000Z";

const NOMBRES = ["Sticker", "Print A4", "Llavero", "Pin", "Fanzine", "Postal", "Polera", "Retrato rápido", "Bolsa de tela", "Parche", "Libreta", "Póster grande"];
const products = NOMBRES.slice(0, MAX_PRODUCTS).map((name, i) => ({ id: `p${i}`, name, cents: 100 + i * 75, tone: i % PAINTS.length }));
const items = [{ name: "Sticker", cents: 100, qty: 2, tone: 0 }, { name: "Print A4", cents: 850, qty: 1, tone: 1 }, { name: null, cents: 250, qty: 1 }];
const cents = 1300;
const stand = { id: "s1", name: "Luna de Papel", logoUrl: null };
const cuantas = (n) => ({ count: n, cents: n * cents });
const caja = (cambios = {}) => ({
  stand, event: { name: "Feria de ilustración", slug: "feria", timezone: "America/La_Paz" }, open: true, products, today: cuantas(3), all: cuantas(5), accountUrl: "https://example.com/cuenta",
  sales: Array.from({ length: 5 }, (_, i) => ({ at: AT, items, cents, url: `https://example.com/${i}` })), ...cambios,
});
const recibo = { code: "ABCDEFGH23", stand, event: { name: "Feria de ilustración", timezone: "America/La_Paz" }, items, cents, paidAt: AT, url: "https://example.com/tx", balance: 700 };
const ana = { passId: "AAAAAAA2", seed: "x", name: "Ana Prueba", number: 7, event: "Feria", href: "/p/guardada#a" };
const beto = { ...ana, passId: "BBBBBBB2", name: "Beto Prueba", number: 8 };
const cuenta = (cambios = {}) => ({ code: "ABCDEFGH23", phase: "open", expiresAt: AT, stand, event: { name: "Feria de ilustración", slug: "feria" }, place, signUp: "/e/feria/inscripcion", bill: { items, cents }, ...cambios });
const pago = (cambios = {}) => ({ cuenta: cuenta(), screen: "ready", look: { balance: 2000, topUp: 0 }, receipt: null, problem: null, fresh: false, payer: ana, candidates: [], choose: nada, pay: nada, decline: nada, lookAgain: nada, ...cambios });
const cobro = (phase) => ({ code: "ABCDEFGH23", items, cents, phase, expiresAt: new Date(Date.now() + 30_000).toISOString(), ...(phase === "paid" ? { paidAt: AT } : {}) });

/** Lo que se ve sin tocar ni deslizar: sin lo que está detrás de un "?" o del menú, ni la hoja que asoma al pie. */
const aPrimeraVista = (html) => html.replace(/<div class="pop-body.*?<\/div><\/details>/gs, "</details>").replace(/<div class="scene-more .*$/s, "");
/** El botón grande de una escena: el texto. */
const boton = (html) => /<(?:button|a)[^>]*class="boton boton-primario"[^>]*>([^<]*)</.exec(html)?.[1];

const pantallas = {
  "la primera vez": (lang) => dibujar(Caja, { codigo: "ABCD", ficha: "x", place, initial: caja({ products: [], today: cuantas(0), all: cuantas(0), sales: [] }) }, lang),
  "la caja": (lang) => dibujar(Caja, { codigo: "ABCD", ficha: "x", place, initial: caja() }, lang),
  "la caja de un evento que terminó": (lang) => dibujar(Caja, { codigo: "ABCD", ficha: "x", place, initial: caja({ open: false }) }, lang),
  "poner algo en la mesa": (lang) => dibujar(HojaProducto, { producto: { tone: 1 }, error: null, alGuardar: nada, alSacar: nada, alCerrar: nada }, lang),
  "cambiar algo de la mesa": (lang) => dibujar(HojaProducto, { producto: products[2], error: "full", alGuardar: nada, alSacar: nada, alCerrar: nada }, lang),
  ...Object.fromEntries(["open", "seen", "paying", "paid", "expired"].map((phase) => [`el QR: ${phase}`, (lang) => dibujar(CobroEnPantalla, { cobro: cobro(phase), origen: "https://example.com", caja: caja(), look, sinSenal: false, error: null, alAnular: nada, alSeguir: nada, alRepetir: nada }, lang)])),
  "el QR sin señal": (lang) => dibujar(CobroEnPantalla, { cobro: cobro("open"), origen: "https://example.com", caja: caja(), look, sinSenal: true, error: null, alAnular: nada, alSeguir: nada, alRepetir: nada }, lang),
  "las ventas": (lang) => dibujar(HojaVentas, { codigo: "ABCD", caja: caja(), look, alCerrar: nada }, lang),
  "las ventas, sin ninguna": (lang) => dibujar(HojaVentas, { codigo: "ABCD", caja: caja({ today: cuantas(0), all: cuantas(0), sales: [] }), look, alCerrar: nada }, lang),
  "un código que no abre": (lang) => dibujar(ClosedBooth, {}, lang),
  "muchos códigos equivocados": (lang) => dibujar(ClosedBooth, { isBlocked: true }, lang),
  ...Object.fromEntries(["looking", "ready", "paying", "waiting", "taken", "closed", "expired", "cancelled"].map((screen) => [`pagar: ${screen}`, (lang) => dibujar(PayScene, pago({ screen, ...(screen === "looking" ? { payer: null, look: null } : {}) }), lang)])),
  ...Object.fromEntries(["network", "no_usdc", "blocked"].map((problem) => [`pagar: no salió, ${problem}`, (lang) => dibujar(PayScene, pago({ problem }), lang)])),
  "pagar: hay dos credenciales": (lang) => dibujar(PayScene, pago({ screen: "choose", payer: null, candidates: [ana, beto] }), lang),
  "pagar: sin credencial": (lang) => dibujar(PayScene, pago({ screen: "no_pass", payer: null }), lang),
  "pagar: sin credencial y por lista": (lang) => dibujar(PayScene, pago({ screen: "no_pass", payer: null, cuenta: cuenta({ signUp: null }) }), lang),
  "pagar: el stand ya no está": (lang) => dibujar(PayScene, pago({ screen: "gone", payer: null, cuenta: null }), lang),
  "pagar: un pago que ya había salido": (lang) => dibujar(PayScene, pago({ screen: "paying", cuenta: cuenta({ phase: "paying", bill: null }) }), lang),
  "el comprobante": (lang) => dibujar(Comprobante, { recibo, recien: false, quien: ana, look }, lang),
  "la puerta de la caja": (lang) => dibujar(EntradaCaja, { codigo: "ABCD", caja: caja(), look, t: makeT(lang) }, lang),
  "la puerta de la caja, sin ventas": (lang) => dibujar(EntradaCaja, { codigo: "ABCD", caja: caja({ today: cuantas(0) }), look, t: makeT(lang) }, lang),
  "la feria en el panel": (lang) => dibujar(VentasStands, { slug: "feria", initial: { ...cuantas(12), stands: ["Uno", "Dos", "Tres"].map((name) => ({ id: name, name, logoUrl: null, ...cuantas(4), account: { address: "G", url: "https://example.com" } })) } }, lang),
};

test(`cada escena entra en ${TOPE} palabras, en los dos idiomas`, () => {
  const largas = [];
  for (const [nombre, armar] of Object.entries(pantallas)) {
    for (const lang of LANGS) {
      const html = aPrimeraVista(armar(lang));
      assert.ok(html.length > 200, nombre);
      if (palabras(html) > TOPE) largas.push(`${nombre} (${lang}), ${palabras(html)}: ${aLaVista(html).join(" | ")}`);
    }
  }
  // Lo que el QR dice recién a los doce segundos no sale dibujado: se cuenta por sus textos.
  for (const lang of LANGS) {
    const tarda = ["cobros.prueba", "cobros.qr.tarda", "cobros.qr.seguir"].map((clave) => makeT(lang)(clave)).join(" ");
    if (palabras(tarda) > TOPE) largas.push(`el QR que tarda (${lang}), ${palabras(tarda)}: ${tarda}`);
  }
  assert.deepEqual(largas, []);
});

test("ninguna escena muestra la clave de un texto en lugar del texto, ni a la vista ni a un lector de pantalla", () => {
  const areas = [...new Set(Object.keys(dictionaries.es).map((clave) => clave.split(".")[0]))];
  assert.ok(areas.includes("cobros") && areas.includes("escena"), `${areas}`);
  const cruda = new RegExp(`[">\\s](?:${areas.join("|")})\\.[a-z][\\w.]*`, "g");
  for (const [nombre, armar] of Object.entries(pantallas)) for (const lang of LANGS) assert.deepEqual(armar(lang).match(cruda), null, `${nombre} (${lang})`);
});

test("donde se cobra, se paga o se muestra un comprobante se dice que la plata es de prueba", () => {
  for (const nombre of ["el QR: open", "el QR: seen", "el QR: paying", "el QR: paid", "las ventas", "pagar: ready", "pagar: paying", "pagar: waiting", "pagar: hay dos credenciales", "el comprobante", "la puerta de la caja", "la feria en el panel"]) {
    for (const lang of LANGS) assert.ok(aLaVista(aPrimeraVista(pantallas[nombre](lang))).includes(makeT(lang)("cobros.prueba")), `${nombre} (${lang})`);
  }
});

test("el botón de pagar dice cuánto, y al lado está siempre de quién sale la plata", () => {
  for (const lang of LANGS) {
    const lista = pantallas["pagar: ready"](lang);
    assert.equal(boton(lista), makeT(lang)("cobros.pagar.boton", { monto: "$13" }));
    assert.match(lista, /data-dato="true"[^>]*>Ana Prueba</, "el nombre de quien paga");
    assert.match(lista, /2 Sticker, 1 Print A4/, "y qué se lleva");
    // Con dos en el mismo celular no hay ningún botón de pagar hasta que la persona dice quién.
    const dos = pantallas["pagar: hay dos credenciales"](lang);
    assert.equal(boton(dos), undefined);
    for (const { name } of [ana, beto]) assert.ok(dos.includes(name));
    // Y mientras se busca la credencial, el botón espera.
    assert.match(pantallas["pagar: looking"](lang), /aria-busy="true"/);
  }
});

test("quien paga se ve con el personaje que eligió, y con el de su nombre si no eligió; el stand no ve a nadie", () => {
  const character = encodeCharacter({ ...characterOf(ana.name), skin: 6, head: 9, outfit: 4, glasses: true });
  const [elegido, porNombre] = [character, null].map((code) => dibujar(Figure, { look: lookOf(ana.name, code) }));
  assert.notEqual(elegido, porNombre);
  const suyas = (quien) => ({
    "al pagar": dibujar(PayScene, pago({ payer: quien })),
    "al decir quién paga": dibujar(PayScene, pago({ screen: "choose", payer: null, candidates: [beto, quien] })),
    "en su comprobante": dibujar(Comprobante, { recibo, recien: false, quien, look }),
  });
  for (const [donde, html] of Object.entries(suyas({ ...ana, character }))) assert.ok(html.includes(elegido) && !html.includes(porNombre), donde);
  for (const [donde, html] of Object.entries(suyas(ana))) assert.ok(html.includes(porNombre), donde);
  // En las pantallas del stand no hay dónde poner a quien compra: ni su nombre ni su figura llegan.
  for (const nombre of ["la caja", "el QR: seen", "el QR: paying", "el QR: paid", "las ventas"]) assert.doesNotMatch(pantallas[nombre]("es"), /class="person[ "]|Ana Prueba/, nombre);
});

test("antes de pagar se puede ver cada cosa con su precio, aunque en el mostrador no entren todas", () => {
  const muchas = products.map(({ name, cents, tone }, i) => ({ name, cents, tone, qty: i + 1 }));
  for (const lang of LANGS) {
    const html = dibujar(PayScene, pago({ cuenta: cuenta({ bill: { items: muchas, cents: 40_000 } }) }), lang);
    const hoja = html.slice(html.indexOf('class="bill-lines"'));
    for (const { name, cents, qty } of muchas) assert.ok(hoja.includes(`>${qty} ${name}<`) && hoja.includes(`>${price(lang, cents * qty)}<`), `${qty} ${name} (${lang})`);
    assert.equal([...html.matchAll(/data-thing=/g)].length, 3, "de la bolsa asoman las primeras, y los números no tapan los dibujos");
  }
  // Con una sola cosa ya está todo dicho en el mostrador.
  assert.ok(!dibujar(PayScene, pago({ cuenta: cuenta({ bill: { items: items.slice(0, 1), cents: 200 } }) })).includes("bill-lines"));
});

test("mientras no se sepa cómo terminó un pago, ninguna pantalla dice que se cobró ni que no", () => {
  for (const lang of LANGS) {
    const t = makeT(lang);
    const sinSaber = ["pagar: paying", "pagar: waiting", "pagar: un pago que ya había salido", "el QR: paying", "el QR sin señal"].map((nombre) => [nombre, aLaVista(pantallas[nombre](lang)).join(" ")]);
    for (const [nombre, texto] of sinSaber) for (const clave of ["cobros.pagado", "cobros.fin.nada", "cobros.fin.pedi", "cobros.pagar.problema.network"]) assert.ok(!texto.includes(t(clave)) || (nombre === "el QR sin señal" && clave === "cobros.pagado"), `${nombre} (${lang}) dice "${t(clave)}"`);
    // La moneda queda en el aire, y vuelve a la mano solo cuando es seguro que no salió.
    for (const nombre of ["pagar: paying", "pagar: waiting", "pagar: un pago que ya había salido"]) assert.match(pantallas[nombre](lang), /data-coin="air"/, nombre);
    assert.match(pantallas["pagar: no salió, network"](lang), /data-coin="hand"/);
    // De una cuenta cuyos datos ya se borraron no se sabe si la pagó quien mira: no se le dice que no se le cobró.
    const cerrada = aLaVista(pantallas["pagar: closed"](lang)).join(" ");
    assert.ok(cerrada.includes(t("cobros.fin.borrado")) && !cerrada.includes(t("cobros.fin.nada")), lang);
    // Cuando ya no se puede pagar, lo primero que hace falta saber es que no se cobró nada.
    for (const nombre of ["pagar: taken", "pagar: expired", "pagar: cancelled", "pagar: el stand ya no está"]) assert.ok(aLaVista(pantallas[nombre](lang)).join(" ").includes(t("cobros.fin.nada")), `${nombre} (${lang})`);
  }
});

test("cada idea de la primera vez tiene su dibujo, y lo que no se conoce es un paquete", () => {
  for (const lang of LANGS) {
    const ideas = makeT(lang)("cobros.mesa.ideas").split(", ");
    const dibujos = ideas.map(thingOf);
    assert.ok(!dibujos.includes("box"), `${lang}: ${ideas[dibujos.indexOf("box")]}`);
    assert.equal(new Set(dibujos).size, ideas.length, `${lang}: dos ideas con el mismo dibujo`);
  }
  const casos = { "Pack de 5 stickers": "sticker", "PINES": "pin", "Taza de llama": "cup", "Salteña": "food", "Té de coca": "cup", "Tela estampada": "box", "Aros de plata": "earrings", "Aroma de vainilla": "box", "T-Shirt XL": "shirt", "": "box", "王": "box" };
  for (const [nombre, cosa] of Object.entries(casos)) assert.equal(thingOf(nombre), cosa, nombre);
  assert.equal(thingOf(null), "tag", "un monto suelto es la etiqueta de un precio");
});

test("el toldo de un stand es del mismo color en todos lados, y la barra del navegador también", () => {
  const css = readFileSync(new URL("../src/components/cobros/pegatinas.css", import.meta.url), "utf8");
  PAINTS.forEach((color, i) => assert.ok(css.includes(`--pega-${i}: ${color};`), `el color ${i}`));
  assert.equal(paintOf("Luna de Papel"), paintOf(" luna  de papel"));
  const toldos = new Set(Array.from({ length: 60 }, (_, i) => paintOf(`Stand ${i * 37}`)));
  assert.equal(toldos.size, PAINTS.length, "salen todos los colores");
});
