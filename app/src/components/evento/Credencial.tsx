// La credencial: el estado que se pone al día solo, el QR que se renueva y la escena que los muestra. Lo que va adentro (la hoja de
// abajo, la votación) usa el mismo estado y el mismo QR. Sin clave de acceso no le pregunta nada al servidor, y la persona no se puede
// vestir: así se abre la copia guardada en el celular.
import type { ReactNode } from "react";
import { PassScene, type PassEvent } from "@/components/pass/PassScene.tsx";
import { OwnCharacter } from "@/components/pass/wardrobe/OwnCharacter.tsx";
import type { DatosCredencial } from "@/lib/credencial-local.ts";
import type { GuideState } from "@/lib/guia-muestra.ts";
import type { LiveGrant } from "@/lib/qr-live.ts";
import { defaultLook } from "@/world/templates.ts";
import { CredencialAlDia } from "./CredencialAlDia.tsx";
import { QrRotante } from "./QrRotante.tsx";

interface Props {
  view: DatosCredencial;
  /** Su figura en grande (GlowPerson). La dibuja quien arma la página, y no este archivo: son 24 KB que el celular no baja. */
  figure: ReactNode;
  evento: PassEvent;
  live: LiveGrant;
  accessKey?: string;
  /** Solo en el evento de muestra: por dónde va en la guía. */
  guide?: GuideState;
  /** La puerta ya la leyó, pero este navegador la dejó de noche (lib/luz-credencial.ts). */
  deNoche?: boolean;
  /** Los pasos de la guía que este navegador ya vio prendidos. */
  litBefore?: readonly string[];
  children?: ReactNode;
}

export function Credencial({ view, figure, evento, live, accessKey = "", guide, deNoche, litBefore, children }: Props) {
  const { checkedIn, arrival, benefits, visit, person, pass } = view;
  const scene = <PassScene view={view} figure={figure} event={evento} grant={live} accessKey={accessKey} opensAtNight={deNoche} litBefore={litBefore} />;
  return (
    <CredencialAlDia key={pass.id} passId={pass.id} accessKey={accessKey} initial={{ checkedIn, arrival, benefits, visit, ...(guide ? { guide } : {}) }}>
      <QrRotante grant={live} accessKey={accessKey}>
        {accessKey ? (
          <OwnCharacter name={person.name} saved={person.character ?? null} pass={{ passId: pass.id, accessKey }} look={view.path?.look ?? defaultLook(null)}>
            {scene}
          </OwnCharacter>
        ) : (
          scene
        )}
        {children}
      </QrRotante>
    </CredencialAlDia>
  );
}
