// El resultado de una votación (/votacion/<id>): público, sin cuenta y sin nada personal. Lo que se ve sale del
// contrato de la votación (src/server/voto/lectura.ts). En Solana no hay votaciones: contesta que no existe.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ResultadoVotacion } from "@/components/voto/ResultadoVotacion.tsx";
import { getT } from "@/i18n/server.ts";
import { eventCover } from "@/server/evento/tapa.ts";
import { describeForLog } from "@/server/log.ts";
import { getRepo } from "@/server/repo.ts";
import { publicBallot } from "@/server/voto/lectura.ts";
import { findBallot } from "@/server/voto/votacion.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const ballot = await findBallot((await params).id);
  if (!ballot) return {};
  const t = await getT();
  return { title: ballot.question, description: t("voto.publica.titulo") };
}

export default async function BallotPage({ params }: { params: Params }) {
  const ballot = await findBallot((await params).id);
  if (!ballot) notFound();
  const repo = getRepo();
  const event = await repo.getEventById(ballot.eventId);
  const [initial, island] = await Promise.all([
    publicBallot(repo, ballot).catch((error: unknown) => {
      console.warn(`[votacion] No se pudo leer la votación ${ballot.id}: ${describeForLog(error)}`);
      return null;
    }),
    event ? eventCover(event) : undefined,
  ]);
  return <ResultadoVotacion id={ballot.id} initial={initial} island={island} />;
}
