// La credencial: el estado que se pone al día solo, el QR que se renueva y la escena que los muestra. Lo que va adentro (la hoja de
// abajo, la votación) usa el mismo estado y el mismo QR. Sin clave de acceso no le pregunta nada al servidor: así se abre la copia
// guardada en el celular.
import type { ReactNode } from "react";
import { PassScene } from "@/components/pass/PassScene.tsx";
import type { DatosCredencial } from "@/lib/credencial-local.ts";
import type { GuideState } from "@/lib/guia-muestra.ts";
import type { LiveGrant } from "@/lib/qr-live.ts";
import { CredencialAlDia } from "./CredencialAlDia.tsx";
import { QrRotante } from "./QrRotante.tsx";

interface Props {
  view: DatosCredencial;
  evento: { id: string; nombre: string };
  live: LiveGrant;
  accessKey?: string;
  /** Solo en el evento de muestra: por dónde va en la guía. */
  guide?: GuideState;
  /** La puerta ya la leyó, pero este navegador la dejó de noche (lib/luz-credencial.ts). */
  deNoche?: boolean;
  children?: ReactNode;
}

export function Credencial({ view, evento, live, accessKey = "", guide, deNoche, children }: Props) {
  const { checkedIn, arrival, benefits, visit } = view;
  return (
    <CredencialAlDia key={view.pass.id} passId={view.pass.id} accessKey={accessKey} initial={{ checkedIn, arrival, benefits, visit, ...(guide ? { guide } : {}) }}>
      <QrRotante grant={live} accessKey={accessKey}>
        <PassScene view={view} event={evento.nombre} eventId={evento.id} grant={live} accessKey={accessKey} opensAtNight={deNoche} />
        {children}
      </QrRotante>
    </CredencialAlDia>
  );
}
