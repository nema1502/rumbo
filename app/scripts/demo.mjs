// pnpm demo: from a fresh clone to a running Rumbo, on the Stellar testnet, with one command and no keys to ask for.
//
//   pnpm demo [--port 3000]
//
//   1. checks Node, the dependencies, the port and that the testnet can be reached,
//   2. runs setup:dev, which only does what is missing: the accounts, the test USDC and two contracts of this clone,
//   3. runs the seed, which only creates what is missing: the sample event with its tickets and benefits,
//   4. starts the app, opens every page once so that they are compiled, and prints the links to open. Meanwhile, apart, it
//      makes the guided sample event (evento-auspicio.mjs), opens its sponsorship, and then makes the practice event where anyone
//      can be the sponsor (evento-practica.mjs). If that fails, the rest works the same.
//
// It keeps running until Ctrl+C. Where the app runs is written to data/demo.json, and pnpm verify reads it from there.
import { spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { copySite } from "./copiar-sitio.mjs";
import { APP_DIR, readEnvFile } from "./lib/env.mjs";
import { RequirementError, nextFreePort, portInUse, requireDependencies, requireNode, requireTestnet, stopTree } from "./lib/requirements.mjs";

/** The plain sample event, the one that pnpm verify and the other commands use. */
const SLUG = "hackaton-comunidad";
/** The guided one, where one person plays both sides. */
const GUIDED = "pasa-por-la-puerta";
/** How long the links wait for the guided event once the app is ready: it is the one to open first, and it waits for the testnet. */
const GUIDED_WAIT_MS = 90_000;
/** After this, the terminal says what it is waiting for. */
const GUIDED_QUIET_MS = 3_000;
const HELP = `pnpm demo [--port 3000]

Prepares whatever is missing (testnet accounts, contracts, the sample event), starts Rumbo and prints the links to open.
It asks for no keys, and everything it creates is on the Stellar testnet. Ctrl+C stops it.`;

process.chdir(APP_DIR);
const startedAt = Date.now();
const seconds = () => `${Math.round((Date.now() - startedAt) / 1000)} s`;
let server = null;
let guided = null;
let practice = null;
let stateFile = null;

function stop(code) {
  stopTree(practice);
  stopTree(guided);
  stopTree(server);
  if (stateFile) rmSync(stateFile, { force: true });
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => stop(0));

function readArguments(argv) {
  const args = argv.filter((arg) => arg !== "--").flatMap((arg) => (arg.startsWith("--port=") ? ["--port", arg.slice(7)] : [arg]));
  if (args.includes("--help") || args.includes("-h")) {
    console.log(HELP);
    process.exit(0);
  }
  let port = 3000;
  while (args.length > 0) {
    const name = args.shift();
    if (name !== "--port") throw new RequirementError(`Unknown option: ${name}\n\n${HELP}`);
    port = Number(args.shift());
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new RequirementError("--port needs a number between 1024 and 65535.");
  }
  return { port };
}

/** Runs one of the scripts of this folder and shows what it does. Its own message already explains a failure. */
function run(script, args = []) {
  const result = spawnSync(process.execPath, [join(APP_DIR, "scripts", script), ...args], { cwd: APP_DIR, stdio: "inherit", env: process.env });
  if (result.status !== 0) {
    console.error("\nThe demo stopped there. Running pnpm demo again is safe: it continues from what is already done.");
    process.exit(1);
  }
}

/**
 * Makes the guided event in another process, while the app starts. `published`: its page is ready to open. `finished`: null once
 * its sponsorship is open and it has everything, or why not. Neither of them ever fails: the demo goes on without it.
 */
function prepareGuided(logFile) {
  let output = "";
  guided = spawn(process.execPath, [join(APP_DIR, "scripts", "evento-auspicio.mjs"), "--from-demo", "--slug", GUIDED], { cwd: APP_DIR, env: process.env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  const finished = new Promise((done) => {
    guided.on("error", (error) => done(error.message));
    guided.on("close", (code) => {
      writeFileSync(join(APP_DIR, logFile), output, "utf8");
      done(code === 0 ? null : (/It did not finish: (.+)/.exec(output)?.[1] ?? `it stopped with code ${code}`));
    });
  });
  const published = new Promise((ready) => {
    const read = (chunk) => {
      output += chunk;
      if (output.includes(`Published /e/${GUIDED}`)) ready(true);
    };
    guided.stdout.setEncoding("utf8").on("data", read);
    guided.stderr.setEncoding("utf8").on("data", read);
    void finished.then(() => ready(false));
  });
  return { published, finished };
}

/**
 * Makes the practice event, where anyone sponsors with a key of their own. It goes after the guided one: two processes sending at the
 * same time only wait for each other. Never fails: it ends with null, or with why not.
 */
function preparePractice(logFile) {
  let output = "";
  practice = spawn(process.execPath, [join(APP_DIR, "scripts", "evento-practica.mjs"), "--app-running"], { cwd: APP_DIR, env: process.env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  for (const stream of [practice.stdout, practice.stderr]) stream.setEncoding("utf8").on("data", (chunk) => (output += chunk));
  return new Promise((done) => {
    practice.on("error", (error) => done(error.message));
    practice.on("close", (code) => {
      writeFileSync(join(APP_DIR, logFile), output, "utf8");
      done(code === 0 ? null : (/It did not finish: (.+)/.exec(output)?.[1] ?? `it stopped with code ${code}`));
    });
  });
}

/** The two contracts that this clone's deployment points to, or null if there is no deployment yet. */
function deployedContracts(deployFile) {
  try {
    const { events } = JSON.parse(readFileSync(deployFile, "utf8"));
    return { free: events.free.contract, paid: events.paid.contract };
  } catch {
    return null;
  }
}

/** Waits for a page and returns once it answers. The first visit compiles it, so it can take a while. */
async function waitForPage(url, { attempts = 90, logFile }) {
  let last = "no answer";
  for (let i = 0; i < attempts; i++) {
    if (server.exitCode !== null) throw new RequirementError(`The app stopped while starting. The end of its log (${logFile}):\n${tail(logFile)}`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (response.ok) return;
      last = `it answered ${response.status}`;
      if (response.status >= 500 || i > 5) break;
    } catch (error) {
      last = error?.cause?.code ?? error?.name ?? String(error);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new RequirementError(`${url.replace(/([?&]k=)[^&]+/, "$1...")} did not open (${last}). The end of the app's log (${logFile}):\n${tail(logFile)}`);
}

function tail(file, lines = 25) {
  return readFileSync(resolve(APP_DIR, file), "utf8").trimEnd().split(/\r?\n/).slice(-lines).map((line) => `  ${line}`).join("\n");
}

async function main() {
  const { port } = readArguments(process.argv.slice(2));

  // 1. What has to be there before touching anything
  requireNode();
  const nextCli = requireDependencies();
  const chain = process.env.RUMBO_CHAIN ?? readEnvFile().RUMBO_CHAIN;
  if (chain && chain.trim().toLowerCase() !== "stellar") {
    throw new RequirementError(`This clone is set to run on another chain (RUMBO_CHAIN=${chain}). The demo is the Stellar one: leave RUMBO_CHAIN and NEXT_PUBLIC_RUMBO_CHAIN empty in app/.env.local and run it again.`);
  }
  if (await portInUse(port)) {
    const free = await nextFreePort(port);
    throw new RequirementError(
      `Port ${port} is already in use on this machine. If it is Rumbo from an earlier pnpm demo or pnpm dev, use that one or stop it first.${free ? ` If it is something else, run:\n  pnpm demo --port ${free}` : ""}`,
    );
  }
  await requireTestnet({ ...readEnvFile(), ...process.env });

  // This address goes into the links that the app writes. Set here, it wins over the one in .env.local.
  const base = `http://localhost:${port}`;
  process.env.NEXT_PUBLIC_BASE_URL = base;
  // Everything there is to try is on the screen: this offers a sponsor that pays per person when an event is created.
  process.env.RUMBO_PRESENCE ??= "1";

  // 2 and 3. Accounts, contracts and the sample event: each script skips what is already done
  const envBefore = readEnvFile();
  const dataDir = resolve(APP_DIR, process.env.RUMBO_DATA_DIR || envBefore.RUMBO_DATA_DIR || "./data");
  const deployFile = join(APP_DIR, "data", "despliegue-local.json");
  const hadEvent = existsSync(join(dataDir, "rumbo.db"));
  const contractsBefore = deployedContracts(deployFile);
  console.log(`Rumbo on the Stellar testnet: preparing this clone${contractsBefore ? "" : " (about a minute the first time)"}\n`);
  run("setup-dev.mjs", ["--from-demo"]);
  const redeployed = JSON.stringify(contractsBefore) !== JSON.stringify(deployedContracts(deployFile));
  run("seed.mjs", ["--from-demo", "--lang", "en", ...(hadEvent && redeployed ? ["--refresh"] : [])]);

  mkdirSync(join(APP_DIR, "data"), { recursive: true });
  const guidedLog = "data/demo-guided.log";
  const practiceLog = "data/demo-practice.log";
  const { published, finished } = prepareGuided(guidedLog);

  // The organizer's key and the station codes live in this clone's database. The server is not running yet.
  process.loadEnvFile(join(APP_DIR, ".env.local"));
  const { getRepo } = await import("../src/server/repo.ts");
  const { ensureStationCodes, getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
  const { formatStationCode } = await import("../src/lib/station-code.ts");
  const { closeDb } = await import("../src/server/base/index.ts");
  const repo = getRepo();
  const event = await repo.getEventBySlug(SLUG);
  const organizerKey = await getOrCreateOrganizerKey(event.id);
  const stations = await ensureStationCodes(event, repo);
  const benefits = await repo.listBenefits(event.id);
  const codeOf = (kind) => {
    const station = kind === "gate" ? stations.find((s) => s.kind === "gate") : stations.find((s) => s.benefitId && s.benefitId === benefits.find((b) => b.kind === kind)?.id);
    return station ? formatStationCode(station.code) : "(see the organizer's panel)";
  };
  const tickets = await repo.listTicketTypes(event.id);
  const contracts = tickets.filter((ticket) => ticket.contractId).map((ticket) => [ticket.priceUsdc > 0 ? `Paid ticket (${ticket.priceUsdc} test USDC)` : "Free registration", ticket.contractId]);

  // 4. The app. Its log goes to a file, so that the links stay on the screen
  const logFile = "data/demo.log";
  const log = openSync(join(APP_DIR, logFile), "w");
  console.log(`\nStarting the app on port ${port} and compiling its pages (usually under a minute)...`);
  copySite(); // la landing, que la app sirve en /
  server = spawn(process.execPath, [nextCli, "dev", "--turbopack", "-p", String(port)], { cwd: APP_DIR, env: process.env, stdio: ["ignore", log, log], windowsHide: true });
  closeSync(log);
  stateFile = join(APP_DIR, "data", "demo.json");
  writeFileSync(stateFile, `${JSON.stringify({ base, pid: process.pid })}\n`, "utf8");

  const links = {
    event: `${base}/e/${SLUG}?lang=en`,
    scanner: `${base}/scan?demo=1&lang=en`,
    panel: `${base}/admin/${SLUG}?k=${organizerKey}&lang=en`,
  };
  await waitForPage(`${base}/`, { logFile });
  for (const url of Object.values(links)) await waitForPage(url, { attempts: 10, logFile });
  const guidedUrl = `${base}/e/${GUIDED}?lang=en`;
  const waiting = setTimeout(() => console.log("The app is ready. Finishing the sample event to open first..."), GUIDED_QUIET_MS);
  let guidedReady = await Promise.race([published, new Promise((late) => setTimeout(() => late(false), GUIDED_WAIT_MS).unref())]);
  clearTimeout(waiting);
  let guidedPanel = null;
  if (guidedReady) {
    try {
      await waitForPage(guidedUrl, { attempts: 10, logFile });
      guidedPanel = `${base}/admin/${GUIDED}?k=${await getOrCreateOrganizerKey((await repo.getEventBySlug(GUIDED)).id)}&lang=en`;
    } catch (error) {
      if (server.exitCode !== null) throw error;
      guidedReady = false; // the plain event works without it
    }
  }
  await closeDb();
  server.on("exit", (code) => {
    console.error(`\nThe app stopped (code ${code}). The end of its log (${logFile}):\n${tail(logFile)}`);
    stop(1);
  });

  console.log(`
Rumbo is running, ready in ${seconds()}.

${guidedReady ? `Start here            ${guidedUrl}
  In about two minutes you play both sides: you sign up with a made-up name, run the gate, hand out the T-shirt, see a
  sponsor pay for your visit and vote. The pass guides you, with nothing to copy. Its panel: ${guidedPanel}` : `The guided sample event is not ready yet. If it gets ready, this will say so, and it opens at ${guidedUrl}`}

There is also a plain event, with no guide and no sponsor. The commands below use it:

  Front page          ${base}/
  Event page          ${links.event}
  Scanner             ${links.scanner}
      Gate            ${codeOf("gate")}
      Lunch table     ${codeOf("lunch")}
      T-shirt stand   ${codeOf("merch")}
  Organizer's panel   ${links.panel}

  Contracts on the Stellar testnet
${contracts.map(([name, id]) => `      ${name}\n      https://stellar.expert/explorer/testnet/contract/${id}`).join("\n")}

To try that one by hand:
  1. On the event page, register for free with any name and email, or buy the ticket with lunch: a test account
     signs and pays for you. It takes 5 to 15 seconds, because it is a real testnet transaction.
  2. On the pass, press "Copy the code". Open the scanner in another tab with the Gate code, choose "Type the code"
     if it opened the camera, paste it and press "Check". Do it again: it says they are already in.
  3. Turn on "Simulate offline" and check a pass again: the scanner still decides, and it syncs when you turn it off.
  4. Press "Close the station", open the T-shirt stand with its code and check the same pass (copy the code again,
     because it changes every 20 seconds). The T-shirt is handed out once: the second time it is refused.
  5. The panel shows it all, and compares it with what the contract says.

To run the whole journey by itself and see every transaction: pnpm verify, in another terminal.
To see the secret vote for the people who checked in, and what its contract refuses: pnpm vote (a minute and a half).
To see a sponsor pay per person, and six attempts to cheat refused: pnpm presence (about three minutes).
To see the same through the app, also with a sponsor whose key only they have: pnpm door (about four and a half minutes).
The app's log is in app/${logFile}. Ctrl+C stops everything.`);

  void finished.then((problem) => {
    if (problem) console.log(`\nThe guided sample event is missing something: ${problem}\nThe rest of the demo works the same. Run pnpm demo:sponsor to continue it. Its log is in app/${guidedLog}.`);
    else console.log(`\nThe sponsorship of the guided event is open, and its vote and its report are ready: ${guidedUrl}`);
    return preparePractice(practiceLog);
  }).then((problem) => {
    if (problem) console.log(`\nThe practice event for sponsors is not ready: ${problem}\nRun pnpm practice to continue it. Its log is in app/${practiceLog}.`);
    else console.log(`\nYou can be the sponsor too, with a key that stays in your browser: ${base}/auspiciar?lang=en`);
  });

  // While you read that: the pages and routes of the next steps, so that the first click does not wait for them to
  // compile. A GET without the right data answers 404 or 405, which is enough to compile them and changes nothing.
  const next = [
    `/e/${SLUG}/inscripcion?entrada=${tickets[0].id}&lang=en`,
    `/api/evento/${SLUG}/inscripcion`,
    "/p/none?lang=en",
    "/confirmar?lang=en",
    "/api/pase/none",
    "/api/scan/open",
    "/api/scan/anotar",
    "/api/scan/sync",
    "/api/votacion/none",
    "/api/pase/none/llave",
    "/api/pase/none/votacion",
    "/pozo/none/1",
    "/informe/none",
    "/votacion/none",
    "/api/auspiciar",
  ];
  for (const path of next) await fetch(`${base}${path}`, { signal: AbortSignal.timeout(120_000) }).catch(() => {});
}

try {
  await main();
} catch (error) {
  console.error(`\n${error instanceof RequirementError ? error.message : (error?.stack ?? error)}`);
  stop(1);
}
