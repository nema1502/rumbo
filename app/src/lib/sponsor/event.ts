// In English: the page of someone who sponsors a real event, on their phone: put the money in, and decide which phones at the door count.
//
// La página de quien auspicia un evento de verdad, del lado del celular: poner la plata y decidir qué celulares de la puerta cuentan. La
// llave está en este celular: el enlace solo no alcanza, y quien organiza, que también lo tiene, no puede autorizar a nadie.
import { bytesToBase64url } from "../qr-codec.ts";
import { knownDeviceKey } from "../llave-dispositivo.ts";
import { deviceLetters } from "../presencia-lectura.ts";
import { createDesk, type DeskOptions, type Doing } from "./desk.ts";
import { hasSponsorKeys } from "./phone-keys.ts";
import type { EventSponsorAction, EventSponsorState } from "./types.ts";

export { SponsorFailed } from "./desk.ts";

/** Lo que las pantallas dibujan. */
export interface EventSponsorView {
  /** Null hasta la primera respuesta: mientras tanto vale lo que trajo la página. */
  state: EventSponsorState | null;
  doing: Doing;
  /** El celular de la puerta que se está autorizando o retirando. */
  changing: string | null;
  /** True: este navegador no guarda llaves. Con esta plata no alcanza con avisar: que lo abra en otro. */
  isUnsaved: boolean;
}

export type EventSponsor = ReturnType<typeof createEventSponsor>;

export function createEventSponsor({ token, eventId, onChange, url = `/api/auspiciar/${token}`, ...options }: DeskOptions & { token: string; eventId: string; onChange?(view: EventSponsorView): void }) {
  const { deal } = options;
  const { perPerson, maxPeople, advance } = deal;
  let view: EventSponsorView = { state: null, doing: null, changing: null, isUnsaved: false };
  const show = (change: Partial<EventSponsorView>) => {
    view = { ...view, ...change };
    onChange?.(view);
  };
  const desk = createDesk<EventSponsorState, EventSponsorAction>({
    ...options,
    url,
    begin: { action: "start", shown: { perPerson, maxPeople, advance } },
    // Las seis letras salen acá, de la llave que se va a firmar: si valieran las que dice el servidor, podría mostrar un celular y autorizar otro.
    onAnswer: ({ state }) => show({ state: state && { ...state, phones: state.phones.map((phone) => ({ ...phone, letters: deviceLetters(phone.key) })) } }),
    onDoing: (doing) => show({ doing: view.changing ? null : doing }),
  });

  return {
    get view() {
      return view;
    },
    /** Baja la librería y prepara las llaves para que el toque no espere. No le pide nada al servidor. */
    async warmUp(): Promise<void> {
      await desk.warmUp();
      show({ isUnsaved: !(await desk.identity()).keys.saved });
    },
    /** Al abrir la página: si este celular es el que auspicia, trae cómo va. Devuelve false si nunca se usó para esto. */
    async resume(): Promise<boolean> {
      if (!options.keys && !(await hasSponsorKeys(deal.gate))) return false;
      return (await desk.ask({ action: "look" })).state?.isMine ?? false;
    },
    /** El toque: toma el enlace y pone la plata. Falla con `taken` si ya lo tomó otro celular. */
    deposit: () => desk.deposit(),
    /** Que lo que lee ese celular de la puerta cuente (también lo que ya leyó), o que deje de contar. */
    async setPhone(key: string, counts: boolean): Promise<void> {
      show({ changing: key });
      try {
        const ask = () => desk.ask({ action: "phone", key, counts });
        await desk.signAll(await ask(), ask, { steps: ["phone"], phone: { key, counts } });
      } finally {
        show({ changing: null, doing: null });
      }
    },
    /** La llave del escáner de este mismo celular, si tiene abierta la puerta de este evento: ahí no hace falta comparar letras. */
    async ownDoorPhone(): Promise<string | null> {
      const key = await knownDeviceKey(`puesto:${eventId}`);
      return key && bytesToBase64url(key);
    },
    /** Lo que cambió en la puerta y en la red. */
    refresh: async (): Promise<void> => void (await desk.ask({ action: "look" })),
    /** Después del cierre, que vuelva a esta cuenta lo que sobró. */
    close: async (): Promise<void> => void (await desk.ask({ action: "close" })),
  };
}
