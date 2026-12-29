"use client";
// Del escáner de un stand a su caja: quien atiende lee la credencial de quien pasa y, si compra, le cobra. En la edición de Solana los
// stands no cobran, y el botón no está.
import { useT } from "@/i18n/client.tsx";
import { chainIsSolana } from "@/lib/cadena.ts";
import { formatStationCode } from "@/lib/station-code.ts";
import { Coin } from "./booth/Coin.tsx";
import "./pegatinas.css";

export function ChargeLink({ code }: { code: string }) {
  const t = useT();
  if (chainIsSolana()) return null;
  return (
    <a className="boton boton-primario charge-link" href={`/stand/${formatStationCode(code)}/cobrar`}>
      <Coin />
      {t("cobros.entrada.cobrar")}
    </a>
  );
}
