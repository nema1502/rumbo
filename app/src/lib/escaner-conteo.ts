// El número grande del escáner: cuántas personas hay adentro, cuántas cosas entregó la mesa o cuántas visitas tuvo el stand. Suma
// lo que el servidor contó en la última foto y lo que este celular leyó después, también sin señal: sube en la misma lectura.
import { estacionDeOpcion, isRevoked, type LocalUsage, type ScanPassInfo, type ScanSnapshot, type ScanStation } from "./escaner-api.ts";

export interface StationCount {
  /** Qué se cuenta. Es el final de la clave del texto (escaner.cuenta.inside). */
  kind: "inside" | "handed" | "visits";
  value: number;
}

const KIND_OF: Record<ScanStation["kind"], StationCount["kind"]> = { gate: "inside", benefit: "handed", stand: "visits", mesa: "handed" };

/** Si esa persona ya pasó por este puesto, según lo que se sepa de ella: el servidor o este celular. */
function hasPassed(known: Pick<ScanPassInfo, "checkedInAt" | "redeemed" | "visited"> | LocalUsage, { id, kind }: ScanStation): boolean {
  if (kind === "gate") return known.checkedInAt !== null;
  return Boolean(kind === "benefit" ? known.redeemed[id] : known.visited?.[id]);
}

/** `read`: lo que ya leyó este celular, por pase. Cada persona cuenta una sola vez, aunque figure en los dos lados. */
export function stationCount({ station: source, passes }: Pick<ScanSnapshot, "station" | "passes">, read: ReadonlyMap<string, LocalUsage>, optionId?: string | null): StationCount {
  const station = source.kind === "mesa" ? estacionDeOpcion(source, optionId) : source;
  if (!station) return { kind: KIND_OF.mesa, value: 0 };
  const people = new Set(passes.filter((pass) => hasPassed(pass, station)).map((pass) => pass.id));
  for (const [passId, usage] of read) {
    if (hasPassed(usage, station) && !isRevoked(station, passId)) people.add(passId);
  }
  return { kind: KIND_OF[station.kind], value: people.size };
}
