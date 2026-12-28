import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_CHAIN = "solana";
const { explorerUrl, reportNetwork } = await import("../src/server/explorador.ts");

for (const [tipo, id] of [["contract", `C${"A".repeat(55)}`], ["tx", "Ac".repeat(32)]]) {
  test(`el ${tipo} de Stellar abre stellar.expert aunque el servidor sea de Solana`, () => {
    assert.equal(reportNetwork(), "solana");
    assert.equal(explorerUrl(reportNetwork(), tipo, id), `https://stellar.expert/explorer/testnet/${tipo}/${id}`);
    assert.equal(explorerUrl("public", tipo, id), `https://stellar.expert/explorer/public/${tipo}/${id}`);
  });
}

test("si no se reconoce la forma se respeta la red indicada", () => {
  assert.equal(explorerUrl("solana", "contract", "C/ejemplo"), "https://explorer.solana.com/address/C%2Fejemplo?cluster=devnet");
  assert.equal(explorerUrl("testnet", "tx", "a/b"), "https://stellar.expert/explorer/testnet/tx/a%2Fb");
});
