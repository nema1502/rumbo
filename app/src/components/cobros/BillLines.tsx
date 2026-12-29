// Una cuenta, cosa por cosa: su dibujo, cuántas son y cuánto suman. Va en la hoja que asoma al pie, antes de pagar y en el comprobante.
import { useLang, useT } from "@/i18n/client.tsx";
import type { ChargeItem } from "@/lib/cobros/reglas.ts";
import type { WorldLook } from "@/world/types.ts";
import { Good } from "./goods/Good.tsx";
import { thingOf } from "./goods/things.ts";
import "./pegatinas.css";
import "./lines.css";
import { lineText, price } from "./words.ts";

export function BillLines({ items, look }: { items: readonly ChargeItem[]; look: WorldLook }) {
  const t = useT();
  const lang = useLang();
  return (
    <ul className="bill-lines">
      {items.map((item, i) => (
        <li key={i}>
          {/* Fuera del stand, con sus mismos colores de día */}
          <span data-light="day">
            <span className="flat" data-world={look.theme} data-accent={look.accent}>
              <Good thing={thingOf(item.name)} paint={item.tone ?? 1} />
            </span>
          </span>
          <strong data-dato>{lineText(t, item)}</strong>
          <b data-dato>{price(lang, item.cents * item.qty)}</b>
        </li>
      ))}
    </ul>
  );
}
