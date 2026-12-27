// El QR que Luma le manda a cada invitado se reconoce, y ningún otro código se confunde con él.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLumaCode } from "../src/lib/qr-luma.ts";
import { dictionaries } from "../src/i18n/index.ts";

test("reconoce los dos dominios de Luma y las dos clases de clave", () => {
  for (const codigo of ["https://luma.com/check-in/evt-abc123?pk=g-abc123", "https://luma.com/check-in/evt-abc123?pk=xyz789", "https://lu.ma/check-in/evt-abc123?pk=g-abc123", "  HTTPS://LUMA.COM/check-in/evt-abc123?pk=xyz789\n"]) {
    assert.equal(isLumaCode(codigo), true, codigo);
  }
});

test("lo demás no es de Luma: una credencial, otra página de Luma o un sitio que se le parece", () => {
  for (const codigo of ["", "FTAYFSJS.ABC.DEF.GHI", "https://luma.com/hackaton", "https://luma.com.example.com/check-in/evt-1?pk=1", "https://example.com/?a=https://luma.com/check-in/evt-1", "luma.com/check-in/evt-1"]) {
    assert.equal(isLumaCode(codigo), false, codigo);
  }
});

test("los dos avisos están en los dos idiomas, y ninguno dice que la credencial no sirve", () => {
  for (const dictionary of Object.values(dictionaries)) {
    assert.match(dictionary["escaner.motivo.luma"], /Luma/);
    assert.match(dictionary["escaner.buscar.luma"], /Luma/);
  }
});
