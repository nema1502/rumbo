"use client";
// Ese correo o esa cuenta ya tenían su credencial en este evento. A quien probó que es suya se le abre. A quien solo escribió el correo
// se le dice que entre con esa cuenta (o, sin cuentas en este servidor, que use el enlace que guardó): si no, cualquiera vería la
// credencial de otra persona.
import type { ReactNode } from "react";
import type { FormState } from "@/app/e/[slug]/inscripcion/actions.ts";
import { AlInicio } from "@/components/AlInicio.tsx";
import { BigName } from "@/components/scene/BigName.tsx";
import { Person } from "@/components/scene/Person.tsx";
import { Scene, type SceneTone } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { ACCOUNT_PATH, loginHref } from "@/lib/cuenta.ts";
import type { WorldLook } from "@/world/types.ts";
import { Stage } from "./Stage.tsx";
import "./entry.css";

interface AlreadyInProps {
  tone: SceneTone;
  look: WorldLook;
  event: string;
  isle: ReactNode;
  name: string;
  pass: NonNullable<FormState["existing"]>;
  /** Si en este servidor se entra con cuenta. */
  hasAccounts: boolean;
  back: string;
}

export function AlreadyIn({ tone, look, event, isle, name, pass, hasAccounts, back }: AlreadyInProps) {
  const t = useT();
  const { title, why, action, href } = pass.href
    ? { title: "evento.existente.titulo", why: "cuenta.existente.tuya", action: "escena.abrirla", href: pass.href }
    : pass.revoked
      ? { title: "cuenta.existente.bajaTitulo", why: "cuenta.existente.baja", action: "evento.form.volver", href: back }
      : hasAccounts
        ? { title: "evento.existente.titulo", why: "cuenta.existente.entra", action: "cuenta.existente.entrar", href: loginHref(ACCOUNT_PATH) }
        : { title: "evento.existente.titulo", why: "evento.existente.texto", action: "evento.form.volver", href: back };
  return (
    <Scene
      className="signup-scene"
      tone={tone}
      look={look}
      action={
        <BotonEnlace href={href} prefetch={false}>
          {t(action)}
        </BotonEnlace>
      }
    >
      <SceneBar event={event} />
      <AlInicio />
      <div className="ask">
        <BigName height={110} most={52}>
          {t(title)}
        </BigName>
        <Why title={t("escena.porque")}>
          <p>{t(why)}</p>
        </Why>
      </div>
      <Stage isle={isle}>
        <div className="stage-who">
          <Person className="me" seed={name} pose={pass.revoked ? "stand" : "wave"} />
        </div>
      </Stage>
    </Scene>
  );
}
