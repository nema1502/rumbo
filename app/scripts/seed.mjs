// Crea el evento de muestra, "Hackatón de la comunidad", con sus dos entradas (inscripción gratis y
// "Con almuerzo" a 10 USDC de prueba) y sus tres beneficios, apuntando a los contratos del despliegue
// (contracts/rumbo-pass/deploy/testnet.json: el gratis y el pago). Se puede correr las veces que haga falta.
// y una votación del premio del público, abierta (solo en Stellar; hace falta la red y la llave del servidor).
//   --demo               agrega a una persona de ejemplo con su pase, su cuenta de prueba y su inscripción en el contrato,
//                        y a dos que ya entraron y se anotaron para votar: con quien esté probando son tres, el mínimo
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

const manana = new Date(Date.now() - 4 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const startsAt = `${manana}T09:00:00-04:00`;
const endsAt = `${manana}T19:00:00-04:00`;

let event = await repo.getEventBySlug(SLUG);
if (!event) {
  event = await repo.createEvent({
    slug: SLUG,
    name: "Hackatón de la comunidad",
    description: "Un día entero para construir en equipo. Inscribite gratis, o sumá el almuerzo.",
    startsAt,
    endsAt,
    timezone: "America/La_Paz",
    place: "Santa Cruz de la Sierra",
    venue: null,
    organizerName: "La comunidad",
    organizerAccount,
    contractId: freeContract,
    capacity: 200,
  });
  console.log(`Evento creado: ${event.name} (/e/${event.slug})`);
} else {
  const patch = {};
  if ((!event.contractId || refresh) && freeContract && event.contractId !== freeContract) patch.contractId = freeContract;
  if (!event.organizerAccount && organizerAccount) patch.organizerAccount = organizerAccount;
  if (Date.parse(event.endsAt ?? event.startsAt) < Date.now()) Object.assign(patch, { startsAt, endsAt });
  if (Object.keys(patch).length > 0) event = await repo.updateEvent(event.id, patch);
  console.log(`El evento ya existía: ${event.name} (/e/${event.slug})`);
}

let tickets = await repo.listTicketTypes(event.id);
/** Los contratos de las credenciales antes de tocar nada: la votación, abajo, mira si cambiaron. */
const contractsBefore = JSON.stringify(tickets.map((t) => t.contractId ?? event.contractId));
if (tickets.length === 0) {
  await repo.createTicketType({ eventId: event.id, name: "Inscripción", priceUsdc: 0, contractId: freeContract, sortOrder: 0 });
  await repo.createTicketType({ eventId: event.id, name: "Con almuerzo", priceUsdc: 10, contractId: paidContract, sortOrder: 1 });
  tickets = await repo.listTicketTypes(event.id);
  console.log("Entradas: Inscripción (gratis) y Con almuerzo (10 USDC de prueba)");
}
const freeTicket = tickets.find((t) => t.priceUsdc === 0) ?? tickets[0];
const paidTicket = tickets.find((t) => t.priceUsdc > 0) ?? null;
for (const [ticket, contract] of [[freeTicket, freeContract], [paidTicket, paidContract]]) {
  if (ticket && contract && (!ticket.contractId || refresh) && ticket.contractId !== contract) {
    await repo.updateTicketType(ticket.id, { contractId: contract });
    console.log(`La entrada "${ticket.name}" apunta ahora al contrato ${contract}`);
  }
}

let benefits = await repo.listBenefits(event.id);
if (benefits.length === 0) {
  // El almuerzo sin día; la polera con tope, así el panel muestra "Quedan N".
  await repo.createBenefit({ eventId: event.id, name: "Almuerzo", kind: "lunch", station: "Mesa del almuerzo", sortOrder: 0 });
  await repo.createBenefit({ eventId: event.id, name: "Polera talle M", kind: "merch", station: "Stand de la comunidad", sortOrder: 1, stock: 25 });
  await repo.createBenefit({ eventId: event.id, name: "Premio del sorteo", kind: "prize", station: "Escenario", sortOrder: 2 });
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
  console.log("Beneficios: almuerzo (con la entrada paga), polera talle M (todos, 25 en total), premio del sorteo (se otorga después)");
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
      console.log(`La entrada "${ticket.name}" ya tiene su propio ${solana ? "registro en Solana" : "contrato"}: ${ticket.contractId}`);
      continue;
    }
    // Cuántos canjes tiene el contrato: los beneficios enlazados a la entrada (0 el almuerzo, 1 la polera).
    const benefitsCount = (await repo.listTicketTypeBenefits(ticket.id)).length;
    console.log(solana ? `Creando el registro de "${ticket.name}" en Solana...` : `Desplegando el contrato propio de "${ticket.name}" en la red de prueba...`);
    let contractId;
    try {
      contractId = await networkProvisioner.deploy({ price: ticket.priceUsdc, capacity: event.capacity ?? 200, benefits: benefitsCount, organizerAccount: event.organizerAccount });
    } catch (error) {
      if (!solana) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      const saldo = /insufficient|lamports|balance|saldo|no record of a prior credit/i.test(detail);
      console.error(
        saldo
          ? `No se pudo crear el registro en Solana: la cuenta del servidor (SOLANA_SECRET_KEY) no tiene SOL para pagar la transacción. Cargale SOL de devnet (https://faucet.solana.com) y volvé a correr pnpm seed.
  ${detail}`
          : `No se pudo crear el registro en Solana: ${detail}`,
      );
      process.exitCode = 1;
      break;
    }
    await repo.updateTicketType(ticket.id, { contractId });
    if (ticket.priceUsdc === 0) event = await repo.updateEvent(event.id, { contractId });
    console.log(`La entrada "${ticket.name}" apunta ahora a su propio ${solana ? "registro" : "contrato"} ${contractId}`);
    if (solana) continue;
    // Con la clave secreta de Pollar, su firmante conoce el contrato nuevo (si no, la inscripción con Google falla).
    const { allowEventContractInPollar } = await import("../src/server/pollar-politica.ts");
    const aviso = await allowEventContractInPollar(contractId, `${event.name}: ${ticket.name}`);
    console.log(aviso.ok ? `  Pollar ya lo conoce (fila ${aviso.policyId})` : aviso.reason === "not_configured" ? "  Sin POLLAR_SECRET_KEY: a Pollar no se le avisó" : `  Pollar no lo aceptó: ${aviso.detail}`);
  }
  tickets = await repo.listTicketTypes(event.id);
}

// Las personas de ejemplo (--demo). Ana todavía no entró: su QR sirve para probar el escáner.
let demoPerson = null;
if (process.argv.includes("--demo") && process.exitCode !== 1) {
  const { getAccountProvider } = await import("../src/server/accounts.ts");
  const { buildPrintedPayload } = await import("../src/server/qr.ts");
  const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
  const { rumboPass, isContractError } = await import("../src/server/stellar.ts");

  /** Una persona con su credencial y su inscripción en el contrato. Si ya estaba, la que tenía. */
  demoPerson = async (name, email) => {
    const person = await repo.upsertPerson({ name, email });
    let pass = await repo.findPass(event.id, person.id);
    if (!pass) {
      pass = await repo.createPass({ eventId: event.id, personId: person.id, ticketTypeId: freeTicket.id, status: "pending" });
      await repo.grantTicketBenefits(pass.id);
    }
    const accounts = getAccountProvider(repo);
    console.log(solana ? `Creando la cuenta de prueba de ${name} (en Solana paga el servidor)...` : `Creando la cuenta de prueba de ${name} (friendbot, línea de confianza y saldo)...`);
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
          console.log(`Inscripta en el contrato: pase número ${chainNumber}, transacción ${txHash}`);
        } catch (error) {
          if (isContractError(error, "AlreadyHasPass")) console.log("La cuenta ya tenía su pase en el contrato.");
          else throw error;
        }
      } else {
        console.log("Sin contrato desplegado: el pase queda activo solo en la base.");
      }
      pass = await repo.updatePass(pass.id, { account, status: "active", txHash, chainNumber });
    }
    return { person, pass, account };
  };
  const { person, pass, account } = await demoPerson("Ana Quiroga", "ana@example.com");
  const qr = buildPrintedPayload(pass.id, await getEventQrKeys(event.id));
  console.log(`Persona de ejemplo: ${person.name} <${person.email}>\n  Pase: ${pass.id}  Cuenta: ${account}\n  QR de la credencial impresa: ${qr}`);
}

// La votación del premio del público. Cada una nace atada a los contratos de las credenciales: si recién cambiaron
// (--contratos-propios, --refresh), la que había no dejaría anotarse a nadie, así que se cierra y se abre otra.
let votacion = null;
if (!solana && process.exitCode !== 1) {
  const { createBallot, closeBallot, eventBallots } = await import("../src/server/voto/votacion.ts");
  const contractsNow = JSON.stringify((await repo.listTicketTypes(event.id)).map((t) => t.contractId ?? event.contractId));
  votacion = (await eventBallots(event.id)).find((b) => b.status === "open") ?? null;
  if (votacion && contractsNow !== contractsBefore) {
    await closeBallot(event, votacion.id);
    votacion = null;
  }
  if (!votacion) {
    console.log("Abriendo la votación del premio del público en la red de prueba...");
    const result = await createBallot(repo, event, { question: "¿Qué proyecto se lleva el premio del público?", options: ["Quinua Labs", "Código Selva", "Los Cóndores"], minEnrolled: 3 }, 3);
    if (result.ok) votacion = result.ballot;
    // Sin red, sin la llave del servidor o sin la migración, el evento de muestra sirve igual.
    else console.log(`  Quedó sin votación (${result.error}). Se puede abrir después desde el panel, o corriendo esto de nuevo.`);
  }
  if (votacion && demoPerson) {
    const { rumboPass, isAlreadyDone } = await import("../src/server/stellar.ts");
    const { enrollInBallot } = await import("../src/server/voto/anotar.ts");
    const { hash2, randomNumber } = await import("../src/lib/voto/poseidon.ts");
    for (const [name, email] of [["Beto Flores", "beto@example.com"], ["Caro Méndez", "caro@example.com"]]) {
      let { pass, account } = await demoPerson(name, email);
      if (pass.status !== "checked_in") {
        const contract = (await repo.getTicketType(pass.ticketTypeId))?.contractId ?? event.contractId;
        await rumboPass.checkIn(contract, account).catch((error) => {
          if (!isAlreadyDone(error)) throw error;
        });
        pass = await repo.updatePass(pass.id, { status: "checked_in", checkedInAt: new Date().toISOString() });
      }
      // Los secretos no se guardan: están para completar el mínimo, y no van a votar.
      const enrolled = await enrollInBallot(repo, pass, { ballotId: votacion.id, commitment: String(hash2(randomNumber(), randomNumber())) });
      console.log(enrolled.ok || enrolled.error === "already_enrolled" ? `${name} entró y está en la lista para votar` : `${name} no se pudo anotar para votar (${enrolled.error})`);
    }
  }
}

const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
console.log(`
Listo. Con pnpm dev:
  El evento:    ${base}/e/${event.slug}
  El panel:     ${base}/admin/${event.slug}
  El escáner:   ${base}/scan${votacion ? `\n  La votación:  ${base}/votacion/${votacion.id}` : ""}
`);

// Con Postgres el pool deja las conexiones abiertas un rato: se cierra, así el script termina enseguida.
const { closeDb } = await import("../src/server/base/index.ts");
await closeDb();
