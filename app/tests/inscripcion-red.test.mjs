import assert from "node:assert/strict";
import { test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_CHAIN = "stellar";
process.env.RUMBO_ACCOUNTS = "pollar";
process.env.RUMBO_GUEST_SIGNUP = "0";
process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "pk_prueba";
process.env.POLLAR_SECRET_KEY = "sk_prueba";

const solana = "1".repeat(32);
const stellar = "C".repeat(56);
const event = { id: "evento", slug: "prueba", published: true, name: "Prueba", contractId: solana };
const tickets = [null, stellar, solana].map((contractId, i) => ({
  id: String(i), eventId: event.id, credentialKind: "attendee", name: `Entrada ${i}`, priceUsdc: i === 2 ? 10 : 0, contractId,
}));
const repo = {
  getEventBySlug: async () => event,
  getTicketType: async (id) => tickets.find((ticket) => ticket.id === id),
  listTicketTypes: async () => tickets,
  listBenefits: async () => [],
  listTicketTypeBenefits: async () => [],
};
let sessions = 0;
const imports = {
  "next/navigation": {},
  "@/server/repo.ts": { getRepo: () => repo },
  "@/server/accounts.ts": await import("../src/server/accounts.ts"),
  "@/server/solana/pollar.ts": await import("../src/server/solana/pollar.ts"),
  "@/server/evento/lugar.tsx": { eventPlace: () => ({}) },
  "@/server/evento/por-lista.ts": { isListOnly: () => false },
  "@/server/kit/plantillas.ts": { isFoodBenefit: () => false },
  "@/server/organizador.ts": { organizerFromCookies: () => { sessions++; return null; } },
  "@/server/pollar-persona.ts": {},
  "@/i18n/server.ts": { getLang: () => "es", getT: () => (key) => key },
  "@/components/aura/Scene.tsx": { SceneMore: "SceneMore" },
  "@/components/entry/SignUp.tsx": { SignUp: "SignUp" },
  "@/components/evento/PollarSolana.tsx": { PollarSolana: "PollarSolana" },
  "./actions.ts": {},
};
const page = componente("app/e/[slug]/inscripcion/page.tsx", imports);
async function form(entrada) {
  const tree = nodes(await page.render("default", { params: event, searchParams: { entrada } }));
  const signup = tree.find(({ type }) => type === "SignUp").props;
  return [signup.pollarKey, signup.session, tree.find(({ type }) => type === "PollarSolana")?.props.ticketId];
}

test("Solana gratis y paga no piden sesión Stellar ni activan Pollar Solana en el servidor mixto", async () => {
  const before = sessions;
  assert.deepEqual(await form("0"), [null, null, undefined]);
  assert.deepEqual(await form("2"), [null, null, undefined]);
  assert.equal(sessions, before);
});

test("el contrato Stellar de la entrada conserva el ingreso por cuenta", async () => {
  const before = sessions;
  assert.deepEqual(await form("1"), ["pk_prueba", null, undefined]);
  assert.equal(sessions, before + 1);
});

test("el servidor solo Solana ofrece Pollar solo para sus entradas gratis", async () => {
  process.env.RUMBO_CHAIN = "solana";
  try {
    assert.deepEqual(await form("0"), [null, null, "0"]);
    assert.deepEqual(await form("2"), [null, null, undefined]);
    assert.deepEqual(await form("1"), [null, null, undefined]);
  } finally {
    process.env.RUMBO_CHAIN = "stellar";
  }
});

test("la muestra ofrece en un toque las entradas Solana, no la que pide cuenta Stellar", async () => {
  const sample = componente("app/e/[slug]/page.tsx", {
    ...imports,
    "./inscripcion/actions.ts": {},
    "@/components/album/shelf.ts": { isOver: () => false },
    "@/components/entry/EventMore.tsx": { EventMore: "EventMore" },
    "@/components/entry/EventScene.tsx": { EventScene: "EventScene" },
    "@/components/entry/JoinButton.tsx": {},
    "@/components/entry/MainLink.tsx": {},
    "@/components/entry/SampleScene.tsx": { SampleScene: "SampleScene" },
    "@/server/evento/cupo.ts": { soldOutTickets: () => new Set() },
    "@/server/evento/despues.ts": { lookBack: () => null },
    "@/server/evento/fecha.ts": { formatEventHeadline: () => ({}), formatEventWhen: () => "" },
    "@/server/panel-sesion.ts": {},
    "@/server/presencia/muestra.ts": { sampleEvent: () => ({ stations: [] }) },
  });
  const tree = nodes(await sample.render("default", { params: event, searchParams: {} }));
  const ids = (name) => tree.find(({ type }) => type === name)?.props.tickets.map(({ id }) => id);
  assert.deepEqual(ids("SampleScene"), ["0", "2"]);
  assert.deepEqual(ids("EventMore"), ["1"]);
});
