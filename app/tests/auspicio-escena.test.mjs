// La página de un auspicio, por dentro: cómo se para la gente con tres personas o con mil, en qué estado está el auspicio y qué
// hay que avisar antes de creerle. La misma foto, de noche, es la del informe. Sin red y sin dibujar nada.
import assert from "node:assert/strict";
import { test } from "node:test";

const { MOST_DRAWN, TALL, figuresFor, placesInSight, rowSizes, seatPeople } = await import("../src/components/sponsor/crowd-seats.ts");
const { keyHolder } = await import("../src/components/sponsor/key-holder.ts");
const { coinState, drawnCrowd, isMadeUp, poolState, poolWarnings } = await import("../src/components/sponsor/pool-view.ts");
const { informe } = await import("../src/i18n/informe.ts");
const { pozo: textos } = await import("../src/i18n/pozo.ts");

const LUGAR = { width: 350, height: 296, most: 78 };
const suma = (filas) => filas.reduce((total, n) => total + n, 0);

test("cada fila de atrás tiene más lugares que la de adelante, y entre todas suman los que hay", () => {
  for (let lugares = 1; lugares <= 300; lugares++) {
    for (let filas = 1; filas <= 20; filas++) {
      const sizes = rowSizes(lugares, filas);
      if (sizes[0] < 1) continue;
      assert.equal(suma(sizes), lugares, `${lugares} en ${filas} filas`);
      assert.ok(sizes.every((n, i) => i === 0 || n > sizes[i - 1]), `dos filas iguales se tapan: ${sizes}`);
    }
  }
});

test("con una persona o con doscientas, la foto entra en su lugar y nadie queda afuera", () => {
  for (let lugares = 1; lugares <= MOST_DRAWN; lugares++) {
    for (const gente of [0, 1, Math.floor(lugares / 2), lugares]) {
      const { rows, height } = seatPeople(lugares, gente, LUGAR);
      assert.deepEqual(rows.flat().map((lugar) => lugar.index), Array.from({ length: lugares }, (_, i) => i));
      assert.ok(height <= LUGAR.height, `${gente} de ${lugares}: ${height}`);
      for (const { x, size } of rows.flat()) assert.ok(x - size / 2 >= -0.01 && x + size / 2 <= LUGAR.width + 0.01, `${lugares}: alguien se sale por un costado`);
    }
  }
});

test("cuando entra alguien más, los que ya estaban no cambian de lugar ni de tamaño", () => {
  for (const lugares of [3, 10, 49, 100, MOST_DRAWN]) {
    let antes = { gente: [], height: seatPeople(lugares, 0, LUGAR).height };
    for (let gente = 0; gente <= lugares; gente++) {
      const { rows, height } = seatPeople(lugares, gente, LUGAR);
      assert.equal(height, antes.height, "la foto mide siempre lo mismo");
      assert.deepEqual(rows.flat().slice(0, antes.gente.length), antes.gente, `${gente} de ${lugares}`);
      antes = { gente: rows.flat().slice(0, gente), height };
    }
  }
});

test("los lugares que quedaron libres se ven: ninguna cabeza los tapa", () => {
  for (const [lugares, gente] of [[49, 35], [100, 99], [100, 50], [10, 3]]) {
    const { rows } = seatPeople(lugares, gente, LUGAR);
    const [ultima] = rows.findLast(([primero]) => primero.index < gente);
    const libres = rows.filter(([primero]) => primero.index >= gente);
    const cabezas = ultima.y - ultima.size * TALL;
    for (const [lugar] of libres) assert.ok(lugar.y <= cabezas + ultima.size * 0.25, `${gente} de ${lugares}: ${lugar.y} contra ${cabezas}`);
  }
});

test("en el informe, quien no vino también ocupa el lugar de una persona, y la foto entra igual", () => {
  const sala = { width: 350, height: 300, most: 78 };
  for (let inscriptas = 1; inscriptas <= MOST_DRAWN; inscriptas++) {
    const { rows, height } = seatPeople(inscriptas, inscriptas, sala);
    assert.equal(rows.flat().length, inscriptas);
    assert.ok(height <= sala.height, `${inscriptas}: ${height}`);
  }
});

test("la foto del informe cuenta lo mismo que el número: tantas con luz, y el resto en contorno", () => {
  assert.deepEqual(figuresFor(35, 49), { places: 49, people: 35, each: 1 });
  assert.deepEqual([figuresFor(0, 49).people, figuresFor(49, 49).people], [0, 49]);
  const miles = (vinieron) => figuresFor(vinieron, 5000);
  assert.deepEqual([0, 1, 4999, 5000].map((n) => miles(n).people), [0, 1, 199, 200], "con miles no miente en las puntas");
  assert.equal(miles(1).each, 25);
});

test("si a la gente la hizo un programa, se dice", () => {
  assert.deepEqual(["scripted", "replay", "sample", "event"].filter(isMadeUp), ["scripted", "replay"]);
});

const ahora = Date.parse("2026-12-27T12:00:00Z");
const pozo = (cambios = {}) => ({ closed: false, closesAt: "2026-12-28T12:00:00Z", people: 3, maxPeople: 10, circle: true, perPerson: 5, pending: 0, ...cambios });

test("abierto, completo, por cerrar y cerrado", () => {
  assert.equal(poolState(pozo(), ahora), "open");
  assert.equal(poolState(pozo({ people: 10 }), ahora), "full");
  assert.equal(poolState(pozo({ people: 10, closesAt: "2026-12-27T11:00:00Z" }), ahora), "due");
  assert.equal(poolState(pozo({ closed: true }), ahora), "closed", "se puede cerrar antes de la fecha");
});

test("se avisa si no es de los que publicó Rumbo, si la moneda es otra y si el evento se corrió para después", () => {
  const evento = { startsAt: "2026-12-27T09:00:00Z", endsAt: "2026-12-27T12:00:00Z" };
  assert.deepEqual(poolWarnings(pozo(), { known: true, event: null }), []);
  assert.deepEqual(poolWarnings(pozo(), { known: true, event: evento }), [], "la puerta cierra un día después del final");
  assert.deepEqual(poolWarnings(pozo({ circle: false }), { known: false, event: null }), ["unknown", "otherMoney"]);
  const corrido = { ...evento, endsAt: "2027-01-03T12:00:00Z" };
  assert.deepEqual(poolWarnings(pozo(), { known: true, event: corrido }), ["moved"]);
  assert.deepEqual(poolWarnings(pozo({ closed: true }), { known: true, event: corrido }), [], "cerrado ya no cuenta a nadie");
  assert.deepEqual(poolWarnings(pozo(), { known: true, event: { startsAt: "2026-12-20T09:00:00Z", endsAt: null } }), [], "si se adelantó, cuentan igual");
});

const deQuien = (countedBy, own, mas = {}) => keyHolder(countedBy, { own, isPractice: false, isScripted: false, ...mas });

test("quién tiene la llave: quien auspicia en su celular, una cuenta que guarda Rumbo, quien jugó, un programa, o no se sabe", () => {
  assert.equal(deQuien("sponsor", { autoAuthorize: false, heldBy: "phone" }), "phone");
  assert.equal(deQuien("sponsor", { autoAuthorize: false, heldBy: "server" }), "test", "los celulares los autoriza el panel");
  assert.equal(deQuien("sponsor", { autoAuthorize: true, heldBy: "server" }), "sample");
  assert.equal(deQuien("sponsor", null, { isPractice: true }), "player");
  assert.equal(deQuien("sponsor", null, { isScripted: true }), "script", "un guion con todas las llaves no es quien auspicia");
  assert.deepEqual([deQuien("sponsor", null), deQuien("organizer", null)], ["sponsor", "organizer"], "lo abrió otra persona: vale lo que dice el contrato");
});

test("de cada caso se dice quién puso la plata, quién autoriza y en qué hay que creer; y que nadie más puede, solo donde es cierto", () => {
  for (const texto of [textos.es, textos.en]) {
    for (const holder of ["phone", "player", "test", "sample", "script", "sponsor", "organizer"]) for (const parte of ["plata", "autoriza", "creer"]) assert.ok(texto[`pozo.llave.${holder}.${parte}`], `${holder}.${parte}`);
  }
  const niRumbo = Object.entries(textos.es).filter(([, texto]) => /ni Rumbo pueden/.test(texto)).map(([clave]) => clave);
  assert.deepEqual(niRumbo, ["pozo.llave.phone.autoriza", "pozo.llave.player.autoriza"]);
  for (const holder of ["phone", "test", "sample"]) assert.ok(informe.es[`informe.auspicio.quien.${holder}`] && informe.en[`informe.auspicio.quien.${holder}`], holder);
});

test("la moneda de quien vino se queda, la que se está pagando late, y las que sobran se van solo si alguien estaba mirando cuando cerró", () => {
  const gente = { people: 3, paying: 1 };
  const monedas = (cierre) => [0, 1, 2, 3, 4].map((lugar) => coinState(lugar, gente, cierre));
  assert.deepEqual(monedas({ isClosed: false, wasClosed: false }), ["still", "still", "paying", "still", "still"]);
  assert.deepEqual(monedas({ isClosed: true, wasClosed: false }).slice(3), ["leaves", "leaves"]);
  assert.deepEqual(monedas({ isClosed: true, wasClosed: true }).slice(3), ["back", "back"]);
});

test("una figura por persona, también con un tope enorme; con más de las que entran, cada una vale por varias y no miente en las puntas", () => {
  const toda = { paying: 0, each: 1, goesOn: false };
  assert.deepEqual(drawnCrowd(pozo()), { ...toda, places: 10, people: 3 });
  assert.deepEqual(drawnCrowd(pozo({ pending: 10 })), { ...toda, places: 10, people: 3, paying: 2 });
  assert.deepEqual(drawnCrowd(pozo({ people: 0, pending: 0 })), { ...toda, places: 10, people: 0 });
  assert.deepEqual(drawnCrowd(pozo({ people: MOST_DRAWN, maxPeople: MOST_DRAWN })), { ...toda, places: MOST_DRAWN, people: MOST_DRAWN });
  const muchos = (people) => drawnCrowd(pozo({ people, maxPeople: 1000, perPerson: 0.1 }));
  assert.deepEqual([muchos(0), muchos(1), muchos(150), muchos(999), muchos(1000)].map((c) => [c.people, c.places, c.each]), [[0, 40, 1], [1, 40, 1], [150, 200, 1], [199, 200, 5], [200, 200, 5]]);
  assert.ok(drawnCrowd(pozo({ people: 7, maxPeople: 4_294_967_295 })).places <= MOST_DRAWN, "un tope absurdo no cuelga la página");
});

test("con lugar para cuatrocientas y catorce adentro, las catorce se ven grandes y las monedas de atrás se pierden de vista", () => {
  const { goesOn, ...foto } = drawnCrowd(pozo({ people: 14, maxPeople: 400 }));
  assert.deepEqual([foto, goesOn], [{ places: 40, people: 14, paying: 0, each: 1 }, true]);
  const adelante = (lugares) => seatPeople(lugares, 14, LUGAR).rows[0][0].size;
  assert.ok(adelante(foto.places) > 1.5 * adelante(MOST_DRAWN), `${adelante(foto.places)} contra ${adelante(MOST_DRAWN)}`);
  for (let gente = 0; gente < 400; gente++) {
    const { people, places, each } = drawnCrowd(pozo({ people: gente, maxPeople: 400 }));
    assert.ok(places > people, `${gente}: mientras haya lugar se ve alguna moneda libre`);
    if (each === 1) assert.equal(people, gente);
  }
  assert.deepEqual([1, 49, 100].map((lugares) => placesInSight(0, lugares)), [1, 49, 100], "hasta cien, se ven todas");
  assert.deepEqual([34, 35, 60, 61, 86, 87, 130, 131, 173].map((gente) => placesInSight(gente, 400)), [40, 70, 70, 100, 100, 150, 150, 200, 200], "la foto crece de a saltos");
});
