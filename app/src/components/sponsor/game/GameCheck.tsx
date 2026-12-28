"use client";
// Lo que sigue al deslizar el final del juego: cada cosa que pasó, en el registro público, con su enlace; qué quedó probado, y qué hay
// que creerle todavía a Rumbo.
import Link from "next/link";
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { GameState } from "@/lib/sponsor/types.ts";
import { OutLink, Proofs } from "../check-parts.tsx";
import { comeIn } from "./steps.ts";
import "./game.css";

/** Qué prueba y qué no, y cómo está hecho. */
const HOW_IT_WORKS = "https://github.com/nema1502/rumbo/blob/main/docs/presence.md";
const seeTx = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

export function GameCheck({ state: { txs, people, payments, cheat, path }, onAgain }: { state: GameState; onAgain(): void }) {
  const t = useT();
  const happened: Array<[what: string, hash: string | null | undefined, why?: string]> = [
    [t("auspiciar.ver.deposito"), txs.deposit],
    ...comeIn(people).map(({ name, txHash }): [string, string | null] => [t("auspiciar.ver.persona", { nombre: name }), txHash]),
    ...payments.map(({ amount, txHash }): [string, string] => [t("auspiciar.ver.pago", { n: amount }), txHash]),
    ...(cheat ? [[t("auspiciar.ver.rechazo", { nombre: cheat.name }), cheat.txHash, t("auspiciar.ver.rechazo.porque", { n: cheat.code })] as [string, string, string]] : []),
    [t("auspiciar.ver.vuelta"), txs.back],
  ];
  return (
    <>
      <h2 id="comprobar">{t("auspiciar.ver.titulo")}</h2>
      <section>
        <p>{t("auspiciar.ver.texto")}</p>
        <ol className="game-record">
          {happened.map(([what, hash, why]) =>
            hash ? (
              <li key={hash}>
                <OutLink href={seeTx(hash)}>{what}</OutLink>
                {why && <p>{why}</p>}
              </li>
            ) : null,
          )}
        </ol>
        {path && (
          <Link className="check-event" href={path}>
            {t("auspiciar.ver.pozo")}
          </Link>
        )}
      </section>
      <Proofs title={t("auspiciar.ver.probado")} items={[t("auspiciar.ver.probado.llave"), t("auspiciar.ver.probado.trampa")]} areTrue />
      <Proofs title={t("auspiciar.ver.creer")} items={[t("auspiciar.ver.creer.pagina"), t("auspiciar.ver.creer.gente")]} />
      <p>
        <OutLink href={HOW_IT_WORKS}>{t("auspiciar.ver.detalle")}</OutLink>
      </p>
      <Boton variante="secundario" grande onClick={onAgain}>
        {t("auspiciar.fin.otra")}
      </Boton>
    </>
  );
}
