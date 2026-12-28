// Un auspicio que paga por persona, público y de solo lectura: /pozo/<contrato>/<id>. Los números salen de la red en el momento
// (src/server/pozo.ts). Contesta 404 si no existe, si el código de ese contrato no es el del pozo o si la app corre en la edición
// de Solana. Si lo abrió este servidor, lleva el nombre y los colores de su evento, y enlaza el último pago.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Refrescar } from "@/components/Refrescar.tsx";
import { BackToSample } from "@/components/sponsor/BackToSample.tsx";
import { keyHolder } from "@/components/sponsor/key-holder.ts";
import { PoolCheck, closingTime } from "@/components/sponsor/PoolCheck.tsx";
import { PoolOffline } from "@/components/sponsor/PoolOffline.tsx";
import { PoolScene } from "@/components/sponsor/PoolScene.tsx";
import { GameDoor } from "@/components/sponsor/game/GameDoor.tsx";
import { poolState, poolWarnings, type PoolCrowd } from "@/components/sponsor/pool-view.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { replayedEvent } from "@/lib/replayed-event.ts";
import { isListOnly } from "@/server/evento/por-lista.ts";
import { eventCover } from "@/server/evento/tapa.ts";
import { describeForLog } from "@/server/log.ts";
import { SCRIPTED_POOL_ID, readPool } from "@/server/pozo.ts";
import { offersGame, practiceCrowd } from "@/server/presencia/celular/practica.ts";
import { resumeCounting } from "@/server/presencia/despues.ts";
import { isOwnPoolContract, ownPool, presenceCounts } from "@/server/presencia/tablas.ts";
import { getRepo } from "@/server/repo.ts";
import { defaultLook } from "@/world/templates.ts";

export const dynamic = "force-dynamic";
// La página contesta enseguida. Lo que puede quedar después es retomar una cuenta o un pago que se cortó.
export const maxDuration = 300;
const REFRESH_MS = 12_000;
/** En el evento de muestra, mientras se cuenta a alguien o se le está pagando: es lo que se vino a ver. */
const MOVING_MS = 4_000;

type Params = Promise<{ contract: string; id: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("pozo.titulo") };
}

export default async function PoolPage({ params }: { params: Params }) {
  const { contract, id } = await params;
  const lang = await getLang();
  const t = await getT();
  const pool = await readPool(contract, id).catch((error: unknown) => {
    console.warn(`[pozo] No se pudo leer el pozo ${contract}/${id}: ${describeForLog(error)}`);
    return "offline" as const;
  });
  if (pool === null) notFound();
  if (pool === "offline") {
    return (
      <>
        <Refrescar cadaMs={REFRESH_MS} />
        <PoolOffline t={t} path={`/pozo/${contract}/${id}`} />
      </>
    );
  }

  // Lo que se sabe por haberlo abierto acá: de qué contrato es, y de quién es de verdad la cuenta que auspicia.
  const [known, own, played] = await Promise.all([pool.published || isOwnPoolContract(contract), ownPool(pool.gate, pool.sponsor), practiceCrowd(pool.gate, id)]);
  const isPractice = played !== null;
  if (own) resumeCounting(own.eventId, pool);
  const event = own && (await getRepo().getEventById(own.eventId));
  // De un evento que entra solo por lista no se dice nada: ni el nombre ni cómo es su isla.
  const shown = event && !isListOnly(event) ? event : null;
  const look = (shown && (await eventCover(shown))?.look) ?? defaultLook(null);
  const eventPath = shown ? `/e/${encodeURIComponent(shown.slug)}` : undefined;

  const state = poolState(pool, Date.now());
  const replayed = shown && replayedEvent(shown.name);
  const isScripted = pool.published && id === SCRIPTED_POOL_ID;
  const holder = keyHolder(pool.countedBy, { own, isPractice, isScripted });
  const crowd: PoolCrowd = isPractice || isScripted ? "scripted" : replayed ? "replay" : own?.autoAuthorize ? "sample" : "event";
  const warnings = poolWarnings(pool, { known, event }).map((warning) => ({
    id: warning,
    text: t(`pozo.aviso.${warning}`),
    why: t(`pozo.aviso.${warning}.porque`, { fecha: closingTime(lang, pool) }),
  }));
  const sample = crowd === "sample" ? event : null;
  const isMoving = sample !== null && (pool.pending > 0 || (await presenceCounts(sample.id)).waiting > 0);
  const back = sample ? <BackToSample t={t} event={sample} /> : undefined;
  // En la página de un evento de verdad no se invita a jugar, y a quien viene de jugar tampoco.
  const door = crowd !== "event" && !isPractice && (await offersGame()) ? <GameDoor t={t} /> : undefined;

  return (
    <>
      {(state === "open" || state === "full") && <Refrescar cadaMs={isMoving ? MOVING_MS : REFRESH_MS} />}
      <PoolScene t={t} lang={lang} look={look} event={replayed ?? shown?.name} pool={pool} state={state} crowd={crowd} holder={holder} warnings={warnings} played={played} back={back} door={door} />
      <PoolCheck t={t} lang={lang} pool={pool} state={state} crowd={crowd} holder={holder} paidTx={own?.paidTx ?? null} eventPath={eventPath} />
    </>
  );
}
