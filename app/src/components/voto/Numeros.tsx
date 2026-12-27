// Los tres números de una votación: cuántos entraron, se anotaron y votaron. Los usan el panel y la página pública.
import type { T } from "@/i18n/index.ts";
import type { BallotView } from "@/lib/voto/tipos.ts";

export function Numeros({ ballot, t }: { ballot: Pick<BallotView, "checkedIn" | "enrolled" | "voted">; t: T }) {
  const cifras = [
    [t("voto.publica.entraron"), ballot.checkedIn],
    [t("voto.publica.anotaron"), ballot.enrolled],
    [t("voto.publica.votaron"), ballot.voted],
  ] as const;
  return (
    <dl className="voto-numeros">
      {cifras.map(([nombre, valor]) => (
        <div key={nombre}>
          <dt>{nombre}</dt>
          <dd>{valor}</dd>
        </div>
      ))}
    </dl>
  );
}
