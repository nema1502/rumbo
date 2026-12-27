// Crea el evento de muestra, "Hackatón de la comunidad", con sus dos entradas (inscripción gratis y
// "Con almuerzo" a 10 USDC de prueba) y sus tres beneficios, apuntando a los contratos del despliegue
// (contracts/rumbo-pass/deploy/testnet.json: el gratis y el pago). Se puede correr las veces que haga falta.
//   --lang en            los nombres del evento de muestra en inglés (los usan pnpm demo y pnpm e2e); si ya existe, no cambia
//   --demo               agrega a una persona de ejemplo con su pase, su cuenta de prueba y su inscripción en el contrato
//   --refresh            vuelve a apuntar las entradas a los contratos del despliegue actual (si se volvió a desplegar)
//   --contratos-propios  despliega contratos nuevos solo para este evento, en vez de usar los compartidos del
//                        despliegue: así cada base (la de quien evalúa, la de producción) tiene los suyos
//   --contratos-nuevos   lo mismo (el nombre que usa el e2e)
// Con RUMBO_CHAIN=solana no hay despliegue compartido: cada entrada crea siempre su propio registro en Solana (como
// con --contratos-propios), y la persona de ejemplo se inscribe ahí. Si la cuenta del servidor no tiene saldo, lo dice.
import { APP_DIR, loadEnv } from "./lib/env.mjs";

process.chdir(APP_DIR);
loadEnv();

const { Keypair } = await import("@stellar/stellar-sdk");
const { getRepo } = await import("../src/server/repo.ts");
const { readDeployInfo } = await import("../src/server/stellar.ts");
const { isSolanaAddress, solanaEnabled } = await import("../src/server/solana/index.ts");

const repo = getRepo();
const solana = solanaEnabled();
const deploy = solana ? null : readDeployInfo();
const freeContract = solana ? null : (deploy?.events.free?.contract ?? process.env.RUMBO_CONTRACT_ID ?? null);
const paidContract = solana ? null : (deploy?.events.paid?.contract ?? null);
// En Solana, sin cuenta de quien organiza: la venta y la comisión van a la tesorería (SOLANA_TREASURY).
const organizerAccount = solana ? null : (deploy?.accounts.organizer ?? (process.env.STELLAR_ORGANIZER_SECRET ? Keypair.fromSecret(process.env.STELLAR_ORGANIZER_SECRET).publicKey() : null));
const refresh = process.argv.includes("--refresh");
const SLUG = "hackaton-comunidad";
// Lo que se lee del evento de muestra es contenido, no interfaz: no se traduce solo con el idioma de quien mira.
const SAMPLE = {
  es: {
    name: "Hackatón de la comunidad",
    description: "Un día entero para construir en equipo. Inscribite gratis, o sumá el almuerzo.",
    organizer: "La comunidad",
    free: "Inscripción",
    paid: "Con almuerzo",
    lunch: ["Almuerzo", "Mesa del almuerzo"],
    shirt: ["Polera talle M", "Stand de la comunidad"],
    prize: ["Premio del sorteo", "Escenario"],
  },
  en: {
    name: "Community hackathon",
    description: "A whole day to build as a team. Register for free, or add lunch.",
    organizer: "The community",
    free: "Registration",
    paid: "With lunch",
    lunch: ["Lunch", "Lunch table"],
    shirt: ["T-shirt, size M", "Community stand"],
    prize: ["Raffle prize", "Stage"],
  },
};
const sample = SAMPLE[process.argv[process.argv.indexOf("--lang") + 1]] ?? SAMPLE.es;

const manana = new Date(Date.now() - 4 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const startsAt = `${manana}T09:00:00-04:00`;
const endsAt = `${manana}T19:00:00-04:00`;

let event = await repo.getEventBySlug(SLUG);
if (!event) {
  event = await repo.createEvent({
    slug: SLUG,
    name: sample.name,
    description: sample.description,
    startsAt,
    endsAt,
    timezone: "America/La_Paz",
    place: "Santa Cruz de la Sierra",
    venue: null,
    organizerName: sample.organizer,
    organizerAccount,
    contractId: freeContract,
    capacity: 200,
  });
  console.log(`Created   The sample event: ${event.name} (/e/${event.slug})`);
} else {
  const patch = {};
  if ((!event.contractId || refresh) && freeContract && event.contractId !== freeContract) patch.contractId = freeContract;
  if (!event.organizerAccount && organizerAccount) patch.organizerAccount = organizerAccount;
  if (Date.parse(event.endsAt ?? event.startsAt) < Date.now()) Object.assign(patch, { startsAt, endsAt });
  if (Object.keys(patch).length > 0) event = await repo.updateEvent(event.id, patch);
  console.log(`Exists    The sample event: ${event.name} (/e/${event.slug})`);
}

let tickets = await repo.listTicketTypes(event.id);
if (tickets.length === 0) {
  await repo.createTicketType({ eventId: event.id, name: sample.free, priceUsdc: 0, contractId: freeContract, sortOrder: 0 });
  await repo.createTicketType({ eventId: event.id, name: sample.paid, priceUsdc: 10, contractId: paidContract, sortOrder: 1 });
  tickets = await repo.listTicketTypes(event.id);
  console.log(`Created   Its tickets: ${sample.free} (free) and ${sample.paid} (10 test USDC)`);
}
const freeTicket = tickets.find((t) => t.priceUsdc === 0) ?? tickets[0];
const paidTicket = tickets.find((t) => t.priceUsdc > 0) ?? null;
for (const [ticket, contract] of [[freeTicket, freeContract], [paidTicket, paidContract]]) {
  if (ticket && contract && (!ticket.contractId || refresh) && ticket.contractId !== contract) {
    await repo.updateTicketType(ticket.id, { contractId: contract });
    console.log(`Updated   The ticket "${ticket.name}" now points to the contract ${contract}`);
  }
}

let benefits = await repo.listBenefits(event.id);
if (benefits.length === 0) {
  // El almuerzo sin día; la polera con tope, así el panel muestra "Quedan N".
  await repo.createBenefit({ eventId: event.id, name: sample.lunch[0], kind: "lunch", station: sample.lunch[1], sortOrder: 0 });
  await repo.createBenefit({ eventId: event.id, name: sample.shirt[0], kind: "merch", station: sample.shirt[1], sortOrder: 1, stock: 25 });
  await repo.createBenefit({ eventId: event.id, name: sample.prize[0], kind: "prize", station: sample.prize[1], sortOrder: 2 });
  benefits = await repo.listBenefits(event.id);
  const lunch = benefits.find((b) => b.kind === "lunch");
  const shirt = benefits.find((b) => b.kind === "merch");
  // Los números con que se canjea cada beneficio en su contrato. En el despliegue de muestra el evento
  // pago tiene dos beneficios (0 el almuerzo, 1 la polera) y el gratis uno (0 la polera).
  if (paidTicket) {
    await repo.linkBenefit(paidTicket.id, lunch.id, 0);
    await repo.linkBenefit(paidTicket.id, shirt.id, 1);
  }
  await repo.linkBenefit(freeTicket.id, shirt.id, 0);
  console.log(`Created   Its benefits: ${sample.lunch[0]} (with the paid ticket), ${sample.shirt[0]} (everyone, 25 in all) and ${sample.prize[0]} (awarded later)`);
}

// Contratos propios: los crea networkProvisioner (el mismo camino que usa el kit al publicar un evento), con el
// WASM del despliegue de muestra y el cupo del evento. Se despliegan una sola vez: si una entrada ya apunta a un
// contrato que no es de los compartidos, se deja; con --refresh además, se renuevan. Son dos transacciones.
if (solana || process.argv.includes("--contratos-propios") || process.argv.includes("--contratos-nuevos")) {
  const { networkProvisioner } = await import("../src/server/kit/publicar.ts");
  const shared = new Set([freeContract, paidContract].filter(Boolean));
  for (const ticket of [freeTicket, paidTicket]) {
    if (!ticket) continue;
    // En Solana vale solo un registro de Solana: un contrato de Stellar que quedó en la base se reemplaza.
    const own = solana ? isSolanaAddress(ticket.contractId) : Boolean(ticket.contractId && !shared.has(ticket.contractId));
    if (own && !refresh) {
      console.log(`Exists    The ticket "${ticket.name}" already has its own ${solana ? "registry on Solana" : "contract"}: ${ticket.contractId}`);
      continue;
    }
    // Cuántos canjes tiene el contrato: los beneficios enlazados a la entrada (0 el almuerzo, 1 la polera).
    const benefitsCount = (await repo.listTicketTypeBenefits(ticket.id)).length;
    console.log(solana ? `Creating the registry of "${ticket.name}" on Solana...` : `Deploying a contract just for "${ticket.name}" on the testnet...`);
    let contractId;
    try {
      contractId = await networkProvisioner.deploy({ price: ticket.priceUsdc, capacity: event.capacity ?? 200, benefits: benefitsCount, organizerAccount: event.organizerAccount });
    } catch (error) {
      if (!solana) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      const saldo = /insufficient|lamports|balance|saldo|no record of a prior credit/i.test(detail);
      console.error(
        saldo
          ? `The registry could not be created on Solana: the server account (SOLANA_SECRET_KEY) has no SOL to pay for the transaction. Give it devnet SOL (https://faucet.solana.com) and run pnpm seed again.
  ${detail}`
          : `The registry could not be created on Solana: ${detail}`,
      );
      process.exitCode = 1;
      break;
    }
    await repo.updateTicketType(ticket.id, { contractId });
    if (ticket.priceUsdc === 0) event = await repo.updateEvent(event.id, { contractId });
    console.log(`Updated   The ticket "${ticket.name}" now points to its own ${solana ? "registry" : "contract"} ${contractId}`);
    if (solana) continue;
    // Con la clave secreta de Pollar, su firmante conoce el contrato nuevo (si no, la inscripción con Google falla).
    const { allowEventContractInPollar } = await import("../src/server/pollar-politica.ts");
    const aviso = await allowEventContractInPollar(contractId, `${event.name}: ${ticket.name}`);
    console.log(aviso.ok ? `  Pollar knows it (row ${aviso.policyId})` : aviso.reason === "not_configured" ? "  No POLLAR_SECRET_KEY: Pollar was not told" : `  Pollar did not accept it: ${aviso.detail}`);
  }
  tickets = await repo.listTicketTypes(event.id);
}

if (process.argv.includes("--demo") && process.exitCode !== 1) {
  const { getAccountProvider } = await import("../src/server/accounts.ts");
  const { buildPrintedPayload } = await import("../src/server/qr.ts");
  const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
  const { rumboPass, isContractError } = await import("../src/server/stellar.ts");

  const person = await repo.upsertPerson({ name: "Ana Quiroga", email: "ana@example.com" });
  let pass = await repo.findPass(event.id, person.id);
  if (!pass) {
    pass = await repo.createPass({ eventId: event.id, personId: person.id, ticketTypeId: freeTicket.id, status: "pending" });
    await repo.grantTicketBenefits(pass.id);
  }
  const accounts = getAccountProvider(repo);
  console.log(solana ? "Creating the test account of the sample person (on Solana the server pays)..." : "Creating the test account of the sample person (friendbot, trustline and balance)...");
  const account = await accounts.getOrCreateForPerson(person.id);
  if (pass.status === "pending") {
    // Se vuelve a leer: los contratos propios (o los registros de Solana) se crearon arriba.
    const contract = (await repo.getTicketType(freeTicket.id))?.contractId ?? event.contractId;
    let txHash = null;
    let chainNumber = null;
    if (contract) {
      try {
        const result = await rumboPass.register(contract, account, await accounts.authSigner(person.id));
        txHash = result.hash;
        chainNumber = result.number;
        console.log(`Registered in the contract: pass number ${chainNumber}, transaction ${txHash}`);
      } catch (error) {
        if (isContractError(error, "AlreadyHasPass")) console.log("The account already had its pass in the contract.");
        else throw error;
      }
    } else {
      console.log("No contract deployed: the pass is active only in the database.");
    }
    pass = await repo.updatePass(pass.id, { account, status: "active", txHash, chainNumber });
  }
  const qr = buildPrintedPayload(pass.id, await getEventQrKeys(event.id));
  console.log(`Sample person: ${person.name} <${person.email}>\n  Pass: ${pass.id}  Account: ${account}\n  QR text of the printed pass: ${qr}`);
}

const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
// Con --from-demo (lo llama pnpm demo) no se repiten los enlaces: los muestra la demo, con sus códigos.
if (!process.argv.includes("--from-demo")) {
  console.log(`
Done. With pnpm dev:
  Event page:         ${base}/e/${event.slug}
  Organizer's panel:  ${base}/admin/${event.slug}
  Scanner:            ${base}/scan
For the panel's link with its key and the station codes: node scripts/panel-clave.mjs
`);
}

// Con Postgres el pool deja las conexiones abiertas un rato: se cierra, así el script termina enseguida.
const { closeDb } = await import("../src/server/base/index.ts");
await closeDb();
