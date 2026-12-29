"use client";
// Quien leyó el QR de un stand sin tener credencial se inscribe y vuelve a su cuenta. Si salió a sacarla desde esa cuenta,
// apenas la tiene vuelve sola, sea como sea que se inscribió; si abrió una que ya tenía, se le ofrece. Sin una cuenta
// esperando en ese evento no dibuja nada.
//
// Antes de volver deja la credencial guardada en este celular, igual que al abrirla: con esa llave se firma el pago.
import { useCallback, useEffect, useRef, useState } from "react";
import { Dial } from "@/components/scene/Dial.tsx";
import { useT } from "@/i18n/client.tsx";
import { pendingBill } from "@/lib/cobros/este-celular.ts";
import { guardar, type Copia } from "@/lib/credencial-local.ts";
import { Bag } from "./booth/Bag.tsx";
import { Coin } from "./booth/Coin.tsx";
// Los colores de los cobros. La página de la credencial no los trae de ningún otro lado.
import "./pegatinas.css";
import "./vuelta.css";

interface Props {
  slug: string;
  copia: Copia;
  clave: string;
}

export function VolverAPagar({ slug, copia, clave }: Props) {
  const t = useT();
  const [bill, setBill] = useState<ReturnType<typeof pendingBill>>(null);
  const yendo = useRef(false);

  const volver = useCallback(
    async (a: string) => {
      if (yendo.current) return;
      yendo.current = true;
      const escribir = () => guardar(localStorage, copia, clave);
      // Mismo turno que CredencialGuardar: dos escrituras a la vez no se pisan.
      await (navigator.locks ? navigator.locks.request("rumbo.credencial.guardar", escribir) : escribir()).catch(() => undefined);
      location.assign(`/pagar/${a}`);
    },
    [copia, clave],
  );

  useEffect(() => {
    const pending = pendingBill(slug);
    setBill(pending);
    if (pending?.leaving) void volver(pending.code);
  }, [slug, volver]);

  if (!bill) return null;
  if (bill.leaving) {
    return (
      <aside className="going-back" data-light="night">
        <Dial needle="search">
          <Coin />
        </Dial>
        <p role="status">{t("cobros.vuelta.volviendo")}</p>
      </aside>
    );
  }
  return (
    <aside className="bill-waits" data-light="night">
      <div className="lit" data-light="day">
        <Bag things={[]}>
          <Coin />
        </Bag>
      </div>
      <p role="status">{t("cobros.vuelta.espera")}</p>
      <button type="button" className="boton boton-primario" onClick={() => void volver(bill.code)}>
        {t("cobros.vuelta.pagar")}
      </button>
    </aside>
  );
}
