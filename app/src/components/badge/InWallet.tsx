"use client";
// Ya está en su billetera: la medalla asoma del bolsillo. Varial (antes, Freighter) no la muestra sola: hay que sumarla, y para eso pide el
// contrato y el número. Un botón copia el contrato, que es lo primero que se pega, y recién ahí se ven los pasos.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { isStill } from "@/components/scene/camera.ts";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { useT } from "@/i18n/client.tsx";
import type { BadgeView } from "@/lib/insignia.ts";
import { Icon } from "@/world/icons.tsx";
import { flyFrom } from "./fly.ts";
import { ends } from "./wallet-address.ts";

const FLIGHT_MS = 1150;
/** Lo que hay que tocar allá, como está escrito en Varial: está solo en inglés y en portugués. */
const STEPS = ["Testnet", "Collectibles", "Add Collectible"] as const;
/** Entra a la billetera, y la billetera lo siente. */
const GULP = [{ transform: "none" }, { transform: "translateY(10px) scale(1.05, 0.93)", offset: 0.25 }, { transform: "translateY(-5px) scale(0.98, 1.03)", offset: 0.6 }, { transform: "none" }];

interface InWalletProps {
  badge: BadgeView;
  wallet: string;
  medal: ReactNode;
  label: string;
  /** Dónde estaba la medalla, si se la llevó recién. */
  from: DOMRect | null;
}

export function InWallet({ badge, wallet, medal, label, from }: InWalletProps) {
  const t = useT();
  const holder = useRef<HTMLDivElement>(null);
  const piece = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!from || isStill()) return;
    holder.current?.querySelectorAll(".wallet-side").forEach((side) => side.animate([{ transform: "translateY(70vh)" }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(0.2, 0.7, 0.1, 1.02)" }));
    flyFrom(piece.current, from, { duration: FLIGHT_MS, lift: 210 });
    holder.current?.animate(GULP, { duration: 460, delay: FLIGHT_MS - 90, easing: "ease-out" });
    // Sale una sola vez, apenas se la llevó
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [isGoing, setGoing] = useState(false);
  const [isCopied, setCopied] = useState(false);
  const how = useRef<HTMLElement>(null);
  // El botón que se tocó ya no está: el foco pasa a los pasos
  useEffect(() => {
    if (isGoing) how.current?.focus({ preventScroll: true });
  }, [isGoing]);
  const see = () => {
    // Si el navegador no deja copiar, el contrato queda igual a la vista, con su botón
    void navigator.clipboard?.writeText(badge.contract).then(() => setCopied(true), () => undefined);
    setGoing(true);
  };

  const [first, last] = ends(wallet);
  const facts = [
    { name: t(isCopied ? "insignia.lista.yaCopiado" : "insignia.lista.contrato"), value: badge.contract, shown: ends(badge.contract).join("…") },
    { name: t("insignia.lista.numero"), value: String(badge.number), shown: String(badge.number) },
  ];
  return (
    <>
      <div className="badge-stage">
        <i className="badge-sky" />
        <div ref={holder} className="wallet">
          <svg className="wallet-side" viewBox="0 0 240 170" aria-hidden="true">
            <path d="M22 34Q22 14 42 14H198Q218 14 218 34V150H22Z" fill="#0b1626" />
            <path d="M34 44Q34 28 50 28H190Q206 28 206 44V120H34Z" fill="#2a4468" />
          </svg>
          <div ref={piece} className="wallet-medal" role="img" aria-label={label}>
            {medal}
          </div>
          <svg className="wallet-side" viewBox="0 0 240 170" aria-hidden="true">
            <path d="M12 74Q12 62 24 62H84C92 62 92 78 120 78S148 62 156 62H216Q228 62 228 74V146Q228 168 206 168H34Q12 168 12 146Z" fill="#0b1626" />
            <path d="M12 70Q12 58 24 58H84C92 58 92 74 120 74S148 58 156 58H216Q228 58 228 70V142Q228 162 206 162H34Q12 162 12 142Z" fill="#1c3252" />
            <path d="M22 78Q22 69 31 69H80C90 69 92 85 120 85S150 69 160 69H209Q218 69 218 78V140Q218 152 204 152H36Q22 152 22 140Z" fill="none" stroke="#5b7aa6" strokeWidth="2.4" strokeDasharray="7 6" strokeLinecap="round" />
          </svg>
          <p className="wallet-owner" data-dato aria-label={wallet}>
            {first}…{last}
          </p>
        </div>
      </div>
      {!isGoing && (
        <div className="badge-actions wallet-go">
          <button type="button" className="boton boton-primario" onClick={see}>
            {t("insignia.lista.ver")}
          </button>
        </div>
      )}
      {isGoing && (
        <section ref={how} tabIndex={-1} className="wallet-how" aria-label={t("insignia.lista.pasos")}>
          <p>
            {t("insignia.lista.app")} <small>{t("insignia.lista.antes")}</small>
          </p>
          <ol lang="en">
            {STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {facts.map(({ name, value, shown }) => (
            <BotonCopiar
              key={name}
              className="wallet-fact"
              chico={false}
              texto={value}
              etiqueta={
                <>
                  <span>{name}</span> <b data-dato>{shown}</b> <Icon name="copy" />
                </>
              }
              listo={
                <>
                  <span>{t("insignia.lista.copiado")}</span> <b data-dato>{shown}</b> <Icon name="check" />
                </>
              }
            />
          ))}
        </section>
      )}
    </>
  );
}
