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

export function ImprimirPases({ slug, passes, elegidas }: { slug: string; passes: PanelPass[]; elegidas: ReadonlySet<string> }) {
  const t = useT();
  // La búsqueda no cambia la selección, pero una baja en la última actualización sí.
  const ids = passes.filter((p) => elegidas.has(p.id) && imprimible(p)).map((p) => encodeURIComponent(p.id));
  const hoja = `/api/admin/${encodeURIComponent(slug)}/credenciales`;
  const seleccion = `${hoja}?ids=${ids.join(",")}`;
  return (
    <>
      <a className="boton boton-secundario boton-chico" href={hoja} target="_blank" rel="noopener">
        {t("panel.pases.imprimirCredenciales")}
      </a>
      {ids.length > 0 && (seleccion.length > MAX_RUTA ? (
        <span className="chico" role="status">{t("panel.pases.demasiadas", { n: ids.length })}</span>
      ) : (
        <a className="boton boton-chico" href={seleccion} target="_blank" rel="noopener">
          {ids.length === 1 ? t("panel.pases.imprimirUna") : t("panel.pases.imprimirElegidas", { n: ids.length })}
        </a>
      ))}
    </>
  );
}
