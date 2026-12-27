import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
const { certificateCode, verifyAttendance } = await import("../src/server/verificacion.ts");
const { getPanelState } = await import("../src/server/panel.ts");
const { rumboPass } = await import("../src/server/stellar.ts");
const createdAt = "2024-01-01T10:00:00Z";
const reset = "2024-02-01T00:00:00Z";
const receipt = { ledger: 42, result: "success", createdAt };
const hash = "ab".repeat(32);
const evidence = (patch = {}) => ({
  network: "stellar-testnet",
  contracts: [{ contractId: "CPRUEBA", passes: [{ transactions: [
    { ...receipt, kind: "issue", hash: "cd".repeat(32), ledger: 40 },
    { ...receipt, kind: "check_in", hash, ...patch },
  ] }] }],
});

async function fixture() {
  const repo = getRepo();
  const data = await eventoDePrueba(repo);
  const { event } = data;
  const { pass } = await paseDePrueba(repo, data);
  const scan = await repo.recordCheckIn({ clientId: pass.id, eventId: event.id, passId: pass.id, scannerId: "puerta", scannedAt: createdAt });
  await repo.markCheckIn(scan.id, { synced: true, txHash: hash });
  await repo.updatePass(pass.id, { status: "checked_in", txHash: "cd".repeat(32) });
  const code = certificateCode(pass.id, (await getEventQrKeys(event.id)).credentialRoot);
  return { event, verify: (key = code) => verifyAttendance(pass.id, key) };
}

test("la entrada pendiente conserva el aviso y la explicación desplegable sin enlace", async () => {
  const { componente } = await import("./lib/componente.mjs");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { makeT } = await import("../src/i18n/index.ts");
  const t = makeT("es");
  const page = componente("app/v/[passId]/page.tsx", {
    "react/jsx-runtime": await import("react/jsx-runtime"),
    "@/i18n/server.ts": { getLang: async () => "es", getT: async () => t },
    "@/server/verificacion.ts": { verifyAttendance },
  });
  const repo = getRepo();
  const data = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, data);
  await repo.updatePass(pass.id, { status: "checked_in", checkedInAt: createdAt });
  const c = certificateCode(pass.id, (await getEventQrKeys(data.event.id)).credentialRoot);
  const html = renderToStaticMarkup(await page.render("default", { params: { passId: pass.id }, searchParams: { c } }));
  assert.ok(html.includes(t("verificacion.confirmando")));
  assert.match(html, /<details[^>]*><summary>Cómo se comprueba<\/summary>.*<\/details>/);
  assert.ok(html.includes(t("verificacion.comoTexto")));
  assert.doesNotMatch(html, /<a\b/);
});

test("solo el reinicio confirmado sustituye el enlace y la verificación del panel por el recibo", async t => {
  t.mock.method(rumboPass, "info", async () => { throw new Error("unavailable"); });
  const { event, verify } = await fixture();
  const other = await fixture();
  const url = `https://stellar.expert/explorer/testnet/tx/${hash}`;
  assert.equal((await verify()).txUrl, url);
  assert.equal((await getPanelState(event)).archivedReceipt, null);
  const { saveEvidence } = await import("../src/server/evidencia.ts");
  assert.equal(await saveEvidence(event.slug, evidence()), 2);
  assert.equal((await verify()).txUrl, url);
  assert.equal((await getPanelState(event)).archivedReceipt, null);
  await saveEvidence(event.slug, evidence(), reset);
  await saveEvidence(event.slug, evidence());
  const result = await verify();
  assert.equal(result.checkedIn, true);
  assert.equal(result.txUrl, null);
  assert.deepEqual(result.archivedReceipt, receipt);
  assert.deepEqual((await getPanelState(event)).archivedReceipt, receipt);
  assert.deepEqual(await verify(null), { found: false });
  assert.equal((await other.verify()).txUrl, url);
});

test("rechaza archivos ajenos, incompletos, fechas inválidas y contradicciones sin archivar", async () => {
  const { event, verify } = await fixture();
  const { saveEvidence } = await import("../src/server/evidencia.ts");
  const incomplete = evidence();
  incomplete.contracts[0].passes[0].transactions.pop();
  for (const data of [incomplete, { ...evidence(), network: "solana" }, evidence({ hash: "ef".repeat(32) }), evidence({ kind: "redeem" }), evidence({ createdAt: "2024-02-30T00:00:00Z" }), evidence({ ledger: 0 }), evidence({ result: "unknown" })]) {
    await assert.rejects(saveEvidence(event.slug, data, reset));
  }
  await assert.rejects(saveEvidence(event.slug, evidence(), "2999-01-01T00:00:00Z"));
  await assert.rejects(saveEvidence(event.slug, evidence(), createdAt));
  await saveEvidence(event.slug, evidence({ result: "failed" }));
  await assert.rejects(saveEvidence(event.slug, evidence(), reset));
  assert.equal((await verify()).txUrl, `https://stellar.expert/explorer/testnet/tx/${hash}`);
  await saveEvidence(event.slug, evidence({ result: "failed" }), reset);
  assert.deepEqual((await verify()).archivedReceipt, { ...receipt, result: "failed" });
});
