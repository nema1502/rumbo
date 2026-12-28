"use client";
// Cómo terminó el juego: por cuánta gente pagó, cada quien parada en su moneda, y lo que le volvió. Es la misma imagen que la página
// pública de un auspicio (PoolScene.tsx), con la gente que se leyó recién. Abajo, cada cosa en el registro público (GameCheck.tsx).
import { Big } from "@/components/scene/Big.tsx";
import { Scene, SceneMore } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { Deal, GameState } from "@/lib/sponsor/types.ts";
import type { WorldLook } from "@/world/types.ts";
import { Ground } from "../Ground.tsx";
import { PaidCrowd } from "../PaidCrowd.tsx";
import { Truth } from "../Truth.tsx";
import { Usdc } from "../Usdc.tsx";
import { GameCheck } from "./GameCheck.tsx";
import { comeIn } from "./steps.ts";
import "../sponsor-scene.css";
import "../pool.css";

interface GameEndProps {
  deal: Deal;
  look: WorldLook;
  state: GameState;
  onAgain(): void;
}

export function GameEnd({ deal, look, state, onAgain }: GameEndProps) {
  const t = useT();
  const lang = useLang();
  const people = comeIn(state.people).filter(({ status }) => status === "counted");
  const each = Number(deal.perPerson);
  const back = state.returned ?? 0;
  const paid = state.deposit - back;
  const sums = [
    { kind: "paid", label: t("auspiciar.fin.pago"), amount: paid },
    { kind: "back", label: t("auspiciar.fin.volvio"), amount: back },
  ].filter(({ amount }) => amount > 0);
  return (
    <>
      <Scene
        tone="dawn"
        look={look}
        className="sponsor-scene pool game-end"
        action={
          <a className="boton boton-primario" href="/admin/nuevo">
            {t("pase.armar")}
          </a>
        }
      >
        <SceneBar aside={t("auspiciar.prueba")} />
        <h1 className="oculto-visual">
          {t("auspiciar.fin.pagaste")} {people.length} {t(people.length === 1 ? "auspiciar.fin.persona" : "auspiciar.fin.personas")}
        </h1>
        <Big value={people.length} lead={t("auspiciar.fin.pagaste")} label={t(people.length === 1 ? "auspiciar.fin.persona" : "auspiciar.fin.personas")} />
        <div className="sponsor-floor">
          <Ground />
          <PaidCrowd crowd={{ places: deal.maxPeople, people: people.length, each: 1, paying: 0, goesOn: false }} amount={formatAmount(lang, each)} isClosed seeds={people.map(({ name }) => name)} />
          <div className="pool-bar" aria-hidden="true">
            {sums.map(({ kind, amount }) => (
              <i key={kind} data-part={kind} style={{ flexGrow: amount }} />
            ))}
          </div>
          <dl className="pool-sums">
            {sums.map(({ kind, label, amount }) => (
              <div key={kind} data-part={kind}>
                <dt>{label}</dt>
                <dd>
                  <Usdc amount={formatAmount(lang, amount)} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <Truth check={t("auspiciar.ver.titulo")}>{t("auspiciar.fin.gente")}</Truth>
      </Scene>
      <SceneMore className="check">
        <GameCheck state={state} onAgain={onAgain} />
      </SceneMore>
    </>
  );
}
