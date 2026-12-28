import { useT } from "@/i18n/client.tsx";
import type { PanelPass } from "@/server/panel.ts";

// Dejamos margen para el dominio en navegadores que admiten direcciones de 2.048 caracteres.
const MAX_RUTA = 1800;

function imprimible(pass: PanelPass) {
  return pass.status !== "pending" && !pass.revokedAt;
}

export function CasillaImpresion({ pass, elegida, onElegir }: { pass: PanelPass; elegida: boolean; onElegir: (id: string, marcada: boolean) => void }) {
  const t = useT();
  const disponible = imprimible(pass);
  return (
    <input
      type="checkbox"
      aria-label={t("panel.pases.elegir", { nombre: pass.name, codigo: pass.id })}
      disabled={!disponible}
      checked={disponible && elegida}
      onChange={(e) => onElegir(pass.id, e.target.checked)}
    />
  );
}

/** Va debajo de la lista y se queda al pie de la pantalla: arriba, con cien personas, quien elige no lo vería aparecer. */
export function ImprimirElegidas({ slug, passes, elegidas, onDesmarcar }: { slug: string; passes: PanelPass[]; elegidas: ReadonlySet<string>; onDesmarcar: () => void }) {
  const t = useT();
  // La búsqueda no cambia la selección, pero una baja en la última actualización sí.
  const ids = passes.filter((p) => elegidas.has(p.id) && imprimible(p)).map((p) => encodeURIComponent(p.id));
  if (ids.length === 0) return null;
  const hoja = `/api/admin/${encodeURIComponent(slug)}/credenciales`;
  const seleccion = `${hoja}?ids=${ids.join(",")}`;
  const demasiadas = seleccion.length > MAX_RUTA;
  return (
    <div className="pases-elegidas">
      <button type="button" className="enlace" onClick={onDesmarcar}>
        {t("panel.pases.desmarcar")}
      </button>
      {demasiadas && <p role="status">{t("panel.pases.demasiadas", { n: ids.length })}</p>}
      <a className="boton boton-primario boton-chico" href={demasiadas ? hoja : seleccion} target="_blank" rel="noopener">
        {demasiadas ? t("panel.pases.imprimirCredenciales") : ids.length === 1 ? t("panel.pases.imprimirUna") : t("panel.pases.imprimirElegidas", { n: ids.length })}
      </a>
    </div>
  );
}
