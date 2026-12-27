// Los bytes de TypeScript son los del contrato: los dos lados leen contracts/rumbo-gate/vectors.json.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { StrKey } from "@stellar/stellar-sdk";
import { ed25519Sign, ed25519Verify, usarRespaldo } from "../src/lib/ed25519.ts";
import { addressBytes, gateCertificateMessage, hereMessage, readingMessage, readingSeconds } from "../src/lib/presencia-mensajes.ts";

const vectors = JSON.parse(readFileSync(new URL("../../contracts/rumbo-gate/vectors.json", import.meta.url), "utf8"));
const bytes = (hex) => new Uint8Array(Buffer.from(hex, "hex"));
const hex = (value) => Buffer.from(value).toString("hex");

const scope = { networkPassphrase: vectors.networkPassphrase, gate: StrKey.encodeContract(Buffer.from(vectors.gate, "hex")) };
const pass = StrKey.encodeContract(Buffer.from(vectors.pass, "hex"));
const account = StrKey.encodeEd25519PublicKey(Buffer.from(vectors.account, "hex"));
const phone = bytes(vectors.here.publicKey);
const { station, window, at } = vectors;
const messages = {
  certificate: gateCertificateMessage(scope, account, pass, phone),
  here: hereMessage(scope, account, station, window),
  reading: readingMessage(scope, { station, account, pass, phone, window, at }),
};

for (const [name, length] of [["certificate", 178], ["here", 122], ["reading", 194]]) {
  test(`${name}: los mismos bytes y la misma firma que el contrato, con WebCrypto y con el respaldo`, async () => {
    assert.equal(messages[name].length, length);
    assert.equal(hex(messages[name]), vectors[name].message);
    for (const fallback of [false, true]) {
      usarRespaldo(fallback);
      assert.equal(hex(await ed25519Sign(bytes(vectors[name].seed), messages[name])), vectors[name].signature);
      assert.ok(await ed25519Verify(bytes(vectors[name].publicKey), messages[name], bytes(vectors[name].signature)));
    }
    usarRespaldo(false);
  });
}

test("una dirección que no es de Stellar no se convierte, y la hora va en segundos enteros", () => {
  assert.throws(() => addressBytes("GABC"));
  assert.throws(() => addressBytes("S".repeat(56)));
  assert.equal(readingSeconds("2026-12-26T21:00:01.999Z"), 1798318801);
});
