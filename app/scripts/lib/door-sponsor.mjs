// Lo que pnpm door prueba de quien auspicia con la llave en su celular, a través de la app y contra la red de prueba: el juego de
// /auspiciar entero, y un evento de verdad con su enlace. Las llaves de quien auspicia nacen y mueren en este guion, con el mismo código
// que corre en su navegador, y cada pedido se revisa: si una saliera, se corta ahí. Lo que tiene que fallar, falla por su motivo.
import { spawn } from "node:child_process";
import { Keypair, scValToNative } from "@stellar/stellar-sdk";
import { createEventSponsor } from "../../src/lib/sponsor/event.ts";
import { SponsorFailed, createGame } from "../../src/lib/sponsor/game.ts";
import { accountOf } from "../../src/lib/sponsor/phone-keys.ts";
import { bytesToBase64url } from "../../src/lib/qr-codec.ts";
import { http, until } from "./app-for-run.mjs";
import { phoneKey } from "./door-phones.mjs";

const UNKNOWN_KEY = 102;

/** Un celular con sus dos llaves, y un fetch que comprueba que ninguna sale. */
function sponsorPhone() {
  const seeds = [Keypair.random(), Keypair.random()];
  const [own, reader] = seeds.map((keypair) => phoneKey(keypair));
  const written = seeds.flatMap((k) => [k.secret(), ...["hex", "base64", "base64url"].map((as) => k.rawSecretKey().toString(as))]);
  let sent = 0;
  const fetchImpl = (url, init) => {
    if (written.some((secret) => String(init?.body).includes(secret) || String(url).includes(secret))) throw new Error("a key of the sponsor was about to leave their phone");
    sent++;
    return http(url, init);
  };
  return { keys: { account: accountOf(own.publicKey), sign: own.sign, reader, saved: true }, fetchImpl, requests: () => sent };
}

/** El comando que arma el evento de práctica, en otro proceso: mientras tanto, este sigue atendiendo sus conexiones con la app. */
function makePractice() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["scripts/evento-practica.mjs", "--app-running"], { env: process.env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding("utf8").on("data", (chunk) => (output += chunk));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`the practice event could not be made. ${output}`))));
  });
}

/** Que falle, y por eso. */
async function refused(what, work, reason) {
  try {
    await work();
  } catch (error) {
    if (error instanceof SponsorFailed && error.error === reason) return;
    throw new Error(`${what}: expected "${reason}" and got: ${error?.error ?? error?.message}`);
  }
  throw new Error(`${what}: it had to fail with "${reason}" and it worked`);
}

export function sponsorsFromTheirPhones({ base, ask, good, title, say, note, expect, net, code }) {
  const { explorer, usdc } = net;
  const read = (contract, id, method, args) => net.read(contract, id, method, args);
  let attempts = 0;
  const tried = (text, why) => {
    attempts++;
    say(`REFUSED  ${text}`);
    note(why);
  };
  const seconds = (from) => ((Date.now() - from) / 1000).toFixed(1);

  /** La cuenta de Rumbo, la que manda todo, intenta autorizar un celular suyo en el puesto de quien auspicia, sin pasar por la app. */
  async function rumboAuthorizesItself(gate, station) {
    const rumbo = Keypair.fromSecret(process.env.STELLAR_GATE_SECRET || process.env.STELLAR_SPONSOR_SECRET);
    const now = net.networkNow();
    const operation = net.call(code.gate, gate, "set_key", { station, key: Keypair.random().rawPublicKey(), from: BigInt(now - 60), until: BigInt(now + 3600) });
    const { reason, hash } = await net.sendRefused(rumbo, operation, { code: code.gate, twin: operation });
    expect("the network's reason", reason, "Auth, InvalidAction");
    tried("Rumbo's own account authorizes a phone at that station, straight on the network", `the network answers ${reason}: only the sponsor's key can. ${explorer("tx", hash)}`);
  }

  // ---------- El juego ----------

  async function game() {
    title("10. Anyone can be the sponsor: the practice event, with a key that stays on their phone");
    if (!(await good("the practice event", "/api/auspiciar")).deal) {
      await makePractice();
      say("There was no practice event: made with one command, which can be run again without repeating anything");
    }
    const { deal } = await good("the practice event", "/api/auspiciar");
    expect("what the game costs", `${deal.perPerson} x ${deal.maxPeople}`, "1 x 5");
    const { organizer } = await read(code.gate, deal.gate, "config", {});
    const token = (await read(code.pool, deal.pool, "config", {})).asset;
    const balance = (who) => net.balanceOf(token, who);
    const before = await balance(organizer);

    const phone = sponsorPhone();
    const { account, reader } = phone.keys;
    const play = createGame({ deal, url: `${base}/api/auspiciar`, ...phone });
    const tap = Date.now();
    await play.deposit();
    const opened = play.view.state;
    say(`A new account is born on a phone, opens its own station and deposits 5 USDC: ${seconds(tap)} s from the tap`);
    note(explorer("tx", opened.txs.deposit));
    const poolId = Number(opened.path.split("/").pop());
    const chain = async () => read(code.pool, deal.pool, "pool", { id: poolId });
    const terms = await chain();
    expect("who sponsors, in the contract", terms.sponsor, account);
    expect("who runs the station", (await read(code.gate, deal.gate, "station", { id: opened.station })).admin, account);
    expect("what is left in that account", usdc(await balance(account)), 0);

    // Una atrás de la otra, sin esperar a la red entre las dos.
    await Promise.all([play.read(await play.next()), play.next().then(play.read)]);
    const counted = play.view.state.people.map(({ name }) => name);
    expect("people counted, in the contract", (await read(code.gate, deal.gate, "station", { id: opened.station })).count, 2);
    say(`${counted.join(" and ")} arrive. Their phones sign that they are there, and this one signs that it read them: both count`);
    await until("the payment", async () => (await play.refresh(), play.view.state.paid), (paid) => paid === 2, 60);
    expect("what the organizer received", usdc((await balance(organizer)) - before), 2);
    say("The contract pays 1 USDC for each, by itself");
    for (const { txHash } of play.view.state.payments) note(explorer("tx", txHash));

    await play.cheat();
    const { cheat } = play.view.state;
    expect("the answer to the invented visit", cheat.code, UNKNOWN_KEY);
    // El nodo que contesta puede venir un cierre atrás del que recibió la transacción.
    const sent = await until("the network's record of the invented visit", () => net.server.getTransaction(cheat.txHash), ({ status }) => status !== "NOT_FOUND", 40);
    expect("what the network recorded", `${sent.status} ${scValToNative(sent.returnValue).join()}`, `SUCCESS ${UNKNOWN_KEY}`);
    tried(`Rumbo's server says that ${cheat.name} came too, signed by a phone of its own`, `the contract answers UnknownKey (${UNKNOWN_KEY}) and counts nobody: ${explorer("tx", cheat.txHash)}`);
    const visitor = await play.next();
    const thief = createGame({ deal, url: `${base}/api/auspiciar`, ...phone, keys: { ...phone.keys, reader: phoneKey() } });
    await refused("a reading signed by another phone", async () => {
      // Con la cuenta de quien juega y otro celular: la app no lo manda, y la red tampoco lo contaría.
      await thief.refresh();
      await thief.read(visitor);
    }, "not_read");
    tried("Someone else's phone reads a person for that sponsor", "the app does not take it: that phone is not the one the sponsor authorized");
    await rumboAuthorizesItself(deal.gate, opened.station);
    expect("people counted after all that", (await read(code.gate, deal.gate, "station", { id: opened.station })).count, 2);

    await play.finish();
    expect("what the app says went back", play.view.state.returned, 3);
    expect("what went back to the sponsor's account", usdc(await balance(account)), 3);
    expect("the pool is closed", (await chain()).closed, true);
    say("The organizer ends the event, and the 3 USDC that nobody earned go back to the phone's account");
    note(explorer("tx", play.view.state.txs.back));
    say(`${phone.requests()} requests left that phone, and none had a key`);
    expect("the reader's key is another one", bytesToBase64url(reader.publicKey) === account, false);
  }

  // ---------- Un evento de verdad ----------

  /** Un evento ya publicado: su panel, su puerta, cómo se inscribe alguien y cómo se abre el celular que lee. */
  async function realEvent({ panel, key, gate, organizer, register, openDoor }) {
    say("The organizer proposes the amounts, and sends a link");
    const sponsorship = async () => (await good("the panel", `${panel}/auspicio?${key}`)).state;
    const act = (body) => ask(`${panel}/auspicio?${key}`, body);
    const { state } = await good("inviting the sponsor", `${panel}/auspicio?${key}`, { action: "invite", perPerson: "1", maxPeople: 5, advance: "0" });
    const token = state.invite.path.split("/").pop();
    expect("opening it with a test account", `${(await act({ action: "open", perPerson: "1", maxPeople: 5, advance: "0" })).data.error}`, "invited");
    const link = await good("the sponsor's link", `/api/auspiciar/${token}`);
    const phone = sponsorPhone();
    const { account } = phone.keys;
    const on = (device) => createEventSponsor({ token, eventId: link.event.id, deal: link.deal, url: `${base}/api/auspiciar/${token}`, ...device });
    const sponsor = on(phone);
    const tap = Date.now();
    await sponsor.deposit();
    const opened = sponsor.view.state;
    say(`The link shows 1 USDC per person, up to 5. The sponsor deposits from their phone: ${seconds(tap)} s from the tap`);
    note(explorer("tx", opened.txs.deposit));
    const [, , poolContract, poolId] = opened.path.split("/");
    const terms = await read(code.pool, poolContract, "pool", { id: Number(poolId) });
    expect("who sponsors, in the contract", terms.sponsor, account);
    expect("who gets paid", terms.organizer, organizer);
    expect("who authorizes, in the panel", (await sponsorship()).authorizedBy, "sponsor");

    title("12. The door reads two people, and only the sponsor can make them count");
    const people = [];
    for (const name of ["Dani", "Eva"]) people.push(await register(name));
    const door = await openDoor();
    for (const person of people) await door.reads(person);
    say("Dani and Eva are in, read by the phone at the door with both signatures. Nobody counts yet");
    const waiting = await until("the readings", async () => (await sponsor.refresh(), sponsor.view.state), (s) => s.waiting === 2, 40);
    const [{ key: scanner, letters }] = waiting.phones;
    const panelTry = await act({ action: "authorize", key: scanner });
    expect("the panel", `${panelTry.status} ${panelTry.data.error}`, "409 sponsor");
    tried("The organizer authorizes that phone from the panel", "the app says that only the sponsor can: this server has no key to sign it");
    await rumboAuthorizesItself(gate, opened.station);
    const other = on(sponsorPhone());
    await refused("another phone with the same link", () => other.setPhone(scanner, true), "taken");
    tried("Another phone opens the same link and tries to authorize it", "the link belongs to the first phone that took it");
    expect("people counted so far", (await read(code.gate, gate, "station", { id: opened.station })).count, 0);

    await sponsor.setPhone(scanner, true);
    say(`The sponsor compares the letters, ${letters}, and authorizes the phone from theirs`);
    const paid = await until("the payment", async () => (await sponsor.refresh(), sponsor.view.state), (s) => s.numbers?.released === 2, 90);
    expect("people counted, in the app", paid.numbers.people, 2);
    expect("people counted, in the contract", (await read(code.gate, gate, "station", { id: opened.station })).count, 2);
    expect("USDC paid, in the contract", usdc((await read(code.pool, poolContract, "pool", { id: Number(poolId) })).released), 2);
    say("The two readings that were waiting count, and the contract pays 2 USDC to the organizer");
    await sponsor.setPhone(scanner, false);
    expect("the phone at the door", sponsor.view.state.phones[0].status, "retired");
    say("And from now on that phone does not count: the sponsor retired it");
  }

  return { game, realEvent, attempts: () => attempts };
}
