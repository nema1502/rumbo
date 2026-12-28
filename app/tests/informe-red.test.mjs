import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk";
import { entornoDePrueba, mananaALas9, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_CHAIN = "stellar";
const { getRepo } = await import("../src/server/repo.ts");
const { buildEventReportData } = await import("../src/server/informe.ts");
const { certificateCode, verifyAttendance } = await import("../src/server/verificacion.ts");
const { getEventQrKeys } = await import("../src/server/qr-keys.ts");

const { rumboPass } = await import("../src/server/stellar.ts");

beforeEach(t => {
  t.mock.method(rumboPass, "info", async () => ({ capacity: 100, issued: 1 }));
});

async function registro(slug, contractId, ticketContract, txHash) {
  const repo = getRepo();
  const event = await repo.createEvent({ slug, name: slug, startsAt: mananaALas9(), place: "La Paz", organizerName: "Prueba", contractId });
  const ticket = await repo.createTicketType({ eventId: event.id, name: "Entrada", priceUsdc: 0, contractId: ticketContract });
  const { pass } = await paseDePrueba(repo, { event, ticket });
  const scannedAt = "2026-01-01T10:00:00Z";
  const scan = await repo.recordCheckIn({ clientId: pass.id, eventId: event.id, passId: pass.id, scannerId: "puerta", scannedAt });
  await repo.markCheckIn(scan.id, { synced: true, txHash });
  await repo.updatePass(pass.id, { status: "checked_in", checkedInAt: scannedAt });
  const code = certificateCode(pass.id, (await getEventQrKeys(event.id)).credentialRoot);
  return { report: await buildEventReportData(event), certificate: await verifyAttendance(pass.id, code) };
}

const solana = "1".repeat(32);
const signature = "2".repeat(88);
const hash = "ab".repeat(32);

test("el informe reconoce Solana por el contrato de la entrada en un servidor Stellar", async () => {
  const { report } = await registro("entrada-solana", null, solana, signature);
  assert.equal(report.network, "solana");
});

test("el certificado usa la red del evento cuando la entrada hereda el contrato", async () => {
  const { certificate } = await registro("evento-solana", solana, null, signature);
  assert.equal(certificate.network, "solana");
  assert.equal(certificate.txUrl, `https://explorer.solana.com/tx/${signature}?cluster=devnet`);
});

test("el informe y el certificado conservan Stellar y el enlace de testnet", async () => {
  const stellar = StrKey.encodeContract(Buffer.alloc(32));
  const { report, certificate } = await registro("evento-stellar", stellar, stellar, hash);
  assert.equal(report.network, "testnet");
  assert.equal(certificate.network, "testnet");
  assert.equal(certificate.txUrl, `https://stellar.expert/explorer/testnet/tx/${hash}`);
});

test("sin contrato reconocible se conserva la red histórica del servidor", async t => {
  t.after(() => { process.env.RUMBO_CHAIN = "stellar"; });
  process.env.RUMBO_CHAIN = "solana";
  const { report, certificate } = await registro("historico", "CPRUEBA", null, signature);
  assert.equal(report.network, "solana");
  assert.equal(certificate.network, "solana");
  assert.equal(certificate.txUrl, `https://explorer.solana.com/tx/${signature}?cluster=devnet`);
});
