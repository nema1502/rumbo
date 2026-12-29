// La puerta de la caja, en el panel del stand: el propio stand con su frasco, lo de hoy en grande y un botón. Sin estado: la dibuja el
// servidor con lo que haya en ese momento.
import Link from "next/link";
import "@/components/scene/scene.css";
import type { T } from "@/i18n/index.ts";
import type { Till } from "@/server/cobros/caja.ts";
import type { WorldLook } from "@/world/types.ts";
import { Booth } from "./booth/Booth.tsx";
import { Jar } from "./booth/Jar.tsx";
import { Price } from "./Price.tsx";
import "./entrada.css";
import { salesText } from "./words.ts";

export function EntradaCaja({ codigo, caja: { stand, today }, look, t }: { codigo: string; caja: Till; look: WorldLook; t: T }) {
  const hasSold = today.count > 0;
  return (
    <section className="dusk-card till-door" data-tone="dusk" data-light="night">
      <i className="scene-rings" />
      <div className="till-door-words">
        {hasSold ? (
          <p className="price-line">
            <Price cents={today.cents} />
            <small>{t("cobros.vendido.hoy", { ventas: salesText(t, today.count) })}</small>
          </p>
        ) : (
          <h2>{t("cobros.entrada.titulo")}</h2>
        )}
        <Link className="boton boton-primario" href={`/stand/${encodeURIComponent(codigo)}/cobrar`} prefetch={false}>
          {t(hasSold ? "cobros.entrada.cobrar" : "cobros.entrada.abrir")}
        </Link>
        <p className="dusk-truth">{t("cobros.prueba")}</p>
      </div>
      <Booth name={stand.name} logoUrl={stand.logoUrl} look={look} isGlad={hasSold}>
        <span className="booth-jar">
          <Jar count={today.count} />
        </span>
      </Booth>
    </section>
  );
}
