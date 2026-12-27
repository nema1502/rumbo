// La entrada a la caja, en el panel del stand: lo de hoy y un botón grande. A quien nunca cobró se le cuenta en una línea.
// Sin estado: la dibuja el servidor con lo que haya en ese momento.
import Link from "next/link";
import type { Lang, T } from "@/i18n/index.ts";
import type { SalesTally } from "@/server/cobros/tablas.ts";
import { montoEscrito, ventasEscritas } from "./Papel.tsx";
import "./entrada.css";

export function EntradaCaja({ codigo, hoy, t, lang }: { codigo: string; hoy: SalesTally; t: T; lang: Lang }) {
  const vendio = hoy.count > 0;
  return (
    <section className="entrada-caja">
      <div>
        <h2>{vendio ? t("cobros.hoy", { ventas: ventasEscritas(t, hoy.count), monto: montoEscrito(t, lang, hoy.cents) }) : t("cobros.entrada.titulo")}</h2>
        {!vendio && <p>{t("cobros.entrada.texto")}</p>}
      </div>
      <Link className="boton boton-primario" href={`/stand/${encodeURIComponent(codigo)}/cobrar`} prefetch={false}>
        {t(vendio ? "cobros.entrada.cobrar" : "cobros.entrada.abrir")}
      </Link>
    </section>
  );
}
