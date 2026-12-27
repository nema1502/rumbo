// Lo que hace falta para probar el evento de muestra desde la web: el código de su puerta, que es público, y la página de su
// auspicio. Lo muestran la página del evento y la credencial (components/evento/ProbarPuerta.tsx).
import { formatStationCode, stationCodesExpired } from "../../lib/station-code.ts";
import { listStationCodes } from "../panel.ts";
import type { EventRecord } from "../repo.ts";
import { getEventGate, getEventPool, isOpen } from "./tablas.ts";

export interface SampleDoor {
  code: string;
  /** La página del auspicio. */
  path: string;
}

/** Null en cualquier evento que no sea el de muestra: el código de una puerta no se le muestra a nadie. */
export async function sampleDoor(event: EventRecord): Promise<SampleDoor | null> {
  const gate = await getEventGate(event.id);
  if (!gate?.autoAuthorize || !gate.poolContract || stationCodesExpired(event)) return null;
  const pool = await getEventPool(event.id);
  const door = (await listStationCodes(event.id)).find((s) => s.kind === "gate");
  return isOpen(pool) && door ? { code: formatStationCode(door.code), path: `/pozo/${gate.poolContract}/${pool.poolId}` } : null;
}
