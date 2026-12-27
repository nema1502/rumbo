// Lo que los comprobadores (pnpm verify, pnpm door, pnpm replay) leen de una página.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageText } from "../scripts/lib/page-text.mjs";

test("un número grande se lee una vez, aunque se dibuje cifra por cifra", () => {
  const big =
    '<p class="big"><span class="big-line"><b class="big-number"><span class="oculto-visual">35</span><span aria-hidden="true"><span class="big-digit"><i>3</i></span><span class="big-digit"><i>5</i></span></span></b><span class="big-label">people counted</span></span></p>';
  assert.equal(pageText(big), "35 people counted");
});

test("los comentarios y las etiquetas sueltas no esconden lo que sigue", () => {
  const row = '<li><span>Lunch</span><svg aria-hidden="true"><path d="M0 0"></path><br/><title>adorno</title></svg><b>1</b> <!-- -->of 1<img alt=""></li><p>después</p>';
  assert.equal(pageText(row), "Lunch 1 of 1 después");
});
