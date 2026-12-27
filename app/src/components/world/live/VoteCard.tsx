"use client";
// La votación. Recién abierta, qué se pregunta y dónde se vota; mientras suben, cuántos votos hay y nada más, porque son
// secretos; al cerrar, quién ganó, y un código para que cualquiera lo compruebe desde su celular.
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { winners } from "@/lib/voto/resultado.ts";
import { Icon } from "@/world/icons.tsx";
import { placeIcon } from "@/world/places.ts";
import type { ThemeId, WorldVote } from "@/world/types.ts";
import { SideCard } from "./SideCard.tsx";
import { WallQr } from "./WallQr.tsx";

interface VoteCardProps {
  vote: WorldVote;
  /** En órbita se vota en un observatorio, y en la isla, en un faro. */
  theme: ThemeId;
  isOpen: boolean;
  onToggle(): void;
}

export function VoteCard({ vote, theme, ...fold }: VoteCardProps) {
  const t = useT();
  const lang = useLang();
  const { status, voted, results, question, id } = vote;
  if (status === "ready" || (results && voted === 0)) return null;
  const card = { className: "live-vote", icon: placeIcon("vote", theme), title: t("mundo.vivo.voto"), ...fold } as const;
  if (results) {
    const best = winners(results);
    return (
      <SideCard {...card} brief={best[0]?.label ?? ""}>
        {/* Cuánto sacó cada una se acaba de ver en el cielo, y está entero en la página del código. */}
        <div className="live-result">
          <h2>{t(best.length > 1 ? "mundo.vivo.voto.empate" : "mundo.vivo.voto.gano")}</h2>
          {best.map(({ label }) => (
            <p key={label} data-dato>
              {label}
            </p>
          ))}
        </div>
        <WallQr href={`/votacion/${encodeURIComponent(id)}`} label={t("mundo.vivo.voto.comprobar")} />
      </SideCard>
    );
  }
  return (
    <SideCard {...card} brief={voted === 0 ? t("mundo.vivo.voto.abierta") : formatAmount(lang, voted)}>
      <h2 data-dato>{question}</h2>
      {voted === 0 ? (
        <p className="live-how">
          <Icon name="pass" />
          {t("mundo.vivo.voto.credencial")}
        </p>
      ) : (
        <p className="live-votes">
          <strong key={voted}>{formatAmount(lang, voted)}</strong> {t("mundo.vivo.voto.secretos")}
        </p>
      )}
    </SideCard>
  );
}
