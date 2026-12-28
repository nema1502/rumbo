import assert from "node:assert/strict";
import test from "node:test";
import { componente } from "./lib/componente.mjs";

// Servidor sin Pollar, sin sesión y sin la clave de la casa. Sólo cambia la disponibilidad de cuentas.
function gates(enabled) {
  const imports = {
    "next/headers": {},
    "next/navigation": {},
    "@/i18n/server.ts": { getT: () => k => k, getLang: () => "es" },
    "@/server/accounts.ts": { pollarEnabled: () => false },
    "@/server/cuentas-habilitadas.ts": { accountsEnabled: () => enabled },
    "@/server/organizador.ts": { organizerFromCookies: () => null },
    "@/server/kit/acceso.ts": { createGate: () => ({ open: false }) },
    "@/server/kit/plantillas.ts": {},
    "@/server/limites.ts": {},
    "@/server/repo.ts": { getRepo: () => ({ listEvents: () => [{}], getEventBySlug: () => null }) },
    "@/server/evento-del-panel.ts": { panelEventBySlug: () => ({ access: null }) },
    "@/server/evento/por-lista.ts": { listedEvents: events => events },
    "@/server/evento/tapa.ts": { eventIslands: () => [], freeEvents: () => [] },
    "@/server/presencia/muestra.ts": { withOneSample: (_, events) => events },
    "@/server/panel-sesion.ts": {},
    "@/server/vivo.ts": {},
    "@/server/vivo/acceso.ts": {},
    "@/server/vivo/compartida.ts": {},
    "@/server/world/event-world.ts": {},
    "@/components/vivo/PantallaVivo.tsx": {},
    "@/components/album/EventsAlbum.tsx": { EventsAlbum: "Album" },
    "@/components/album/shelf.ts": { shelve: () => ({}) },
    "@/components/lost/LostScene.tsx": { LostScene: "Lost" },
    "@/components/kit/Importador.tsx": {},
    "@/components/panel/AccesoPanel.tsx": { AccesoPanel: "Panel" },
    "@/components/ui.tsx": { Pantalla: "Pantalla", BotonEnlace: "a" },
    "@/components/world/build/saving.ts": {},
    "./actions.ts": {},
  };
  return async (path, name = "default") => {
    const screen = componente(`app/${path}.tsx`, imports);
    const tree = await screen.render(name, { params: { slug: "festival" }, query: {}, searchParams: {} });
    return tree.props;
  };
}

for (const enabled of [true, false]) {
  const draw = gates(enabled);
  const mode = enabled ? "con llave" : "sin cuentas";
  test(`${mode}: creación detallada, álbum y credencial perdida`, async () => {
    const form = await draw("admin/nuevo/Formulario", "Formulario");
    assert.equal(form.accion.props.href !== "/", enabled);
    assert.equal((await draw("eventos/page")).canBuild, enabled);
    assert.equal((await draw("p/[passId]/not-found")).action.props.href, enabled ? "/cuenta" : "/eventos");
  });
  test(`${mode}: el panel secundario y la pantalla en vivo conservan el destino`, async () => {
    for (const [path, next] of [["admin/[slug]/importar/page", "importar"], ["vivo/[slug]/page", "vivo"]]) {
      const panel = await draw(path);
      assert.deepEqual([panel.conCuenta, panel.next], [enabled, next]);
    }
  });
}
