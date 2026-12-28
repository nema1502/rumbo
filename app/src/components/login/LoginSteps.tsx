"use client";
// Los pasos del ingreso, uno por pantalla: un título, a lo sumo un dato, y qué se puede hacer. Cuál toca lo dice step.ts.
import { useEffect, useRef, type ReactNode } from "react";
import { BigName } from "@/components/scene/BigName.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { AskHead } from "@/components/entry/AskHead.tsx";
import { BigField, Wrong } from "@/components/entry/BigField.tsx";
import type { Ingreso } from "@/components/evento/IngresoPollar.tsx";
import { Boton, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { ACCOUNT_PATH } from "@/lib/cuenta.ts";
import type { LoginStep } from "./step.ts";

export interface LoginStepProps {
  ingreso: Ingreso;
  /** El título del primer paso, y por qué se entra si alguien lo mandó acá: el evento de una invitación, y quién invita. */
  title: ReactNode;
  reason?: string;
  /** Quién es, según Pollar. Al recargar la página ya no lo dice. */
  name: string;
  email: string;
  /** Se tocó algo y el servidor todavía no contestó. */
  isBusy: boolean;
  /** Lo que salió mal, dicho entero, arriba del botón que se vuelve a tocar. */
  error: string | null;
  onEnter(): void;
  onAnotherAccount(): void;
  consent: { accept(): void; refuse(): void } | null;
}

/** El título recibe el foco al cambiar de paso: es lo que lee el lector de pantalla. */
const Title = ({ children }: { children: ReactNode }) => (
  <h1 className="login-title a-la-vista" tabIndex={-1}>
    {children}
  </h1>
);
const Problem = ({ children }: { children: string | null }) =>
  children && (
    <p className="login-problem" role="alert">
      {children}
    </p>
  );
/** Los botones, abajo, donde llega el pulgar. */
const Actions = ({ error = null, children }: { error?: string | null; children: ReactNode }) => (
  <div className="scene-action">
    <Problem>{error}</Problem>
    {children}
  </div>
);

function Inside({ onAnotherAccount }: LoginStepProps) {
  const t = useT();
  return (
    <>
      <Title>{t("cuenta.entrar.adentro")}</Title>
      <Actions>
        <BotonEnlace href={ACCOUNT_PATH} grande>
          {t("album.titulo")}
        </BotonEnlace>
        <Boton variante="secundario" onClick={onAnotherAccount}>
          {t("cuenta.entrar.conOtra")}
        </Boton>
      </Actions>
    </>
  );
}

function Welcome({ ingreso, title, reason, error }: LoginStepProps) {
  const t = useT();
  return (
    <>
      <div className="login-head">
        <Title>{title}</Title>
        <Why title={t("cuenta.entrar.una")}>
          <p>{t("cuenta.entrar.unaTexto")}</p>
          <p>{t("panel.cuenta.custodia")}</p>
          <p>{t("cuenta.entrar.conClave")}</p>
        </Why>
      </div>
      {reason && <p className="login-line">{reason}</p>}
      <Actions error={error}>
        <Boton grande disabled={!ingreso.listo || ingreso.enCurso} aria-busy={ingreso.enCurso || undefined} onClick={ingreso.google}>
          {t("cuenta.entrar.google")}
        </Boton>
        <Boton variante="secundario" disabled={!ingreso.listo || ingreso.enCurso} onClick={ingreso.abrirCorreo}>
          {t("cuenta.entrar.correo")}
        </Boton>
      </Actions>
    </>
  );
}

function Google({ ingreso }: LoginStepProps) {
  const t = useT();
  return (
    <>
      <Title>{t("cuenta.entrar.otraPestana")}</Title>
      <Actions>
        <Boton variante="secundario" onClick={ingreso.volver}>
          {t("evento.cuenta.volver")}
        </Boton>
      </Actions>
    </>
  );
}

function Email({ ingreso, error }: LoginStepProps) {
  const t = useT();
  return (
    <form
      className="login-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        ingreso.mandarCodigo();
      }}
    >
      <AskHead field="correo-ingreso" back={ingreso.volver}>
        {t("cuenta.entrar.tuCorreo")}
      </AskHead>
      <BigField
        id="correo-ingreso"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        enterKeyHint="send"
        autoFocus
        example={t("cuenta.entrar.ejemplo")}
        value={ingreso.correoIngreso}
        onValue={ingreso.setCorreoIngreso}
        hasError={false}
        readOnly={ingreso.enCurso}
      />
      <Problem>{error}</Problem>
      <Boton type="submit" grande disabled={!ingreso.listo || ingreso.enCurso || !ingreso.correoIngreso.trim()} aria-busy={ingreso.enCurso || undefined}>
        {t("cuenta.entrar.mandar")}
      </Boton>
    </form>
  );
}

function Code({ ingreso }: LoginStepProps) {
  const t = useT();
  const field = useRef<HTMLInputElement>(null);
  // Si el código no era, queda marcado: el que sigue se escribe encima.
  useEffect(() => {
    if (!ingreso.codigoMal) return;
    field.current?.focus();
    field.current?.select();
  }, [ingreso.codigoMal]);
  return (
    <form
      className="login-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        ingreso.verificar();
      }}
    >
      <AskHead field="codigo" back={ingreso.volver}>
        {t("cuenta.entrar.codigo")}
      </AskHead>
      <p className="login-line">{t("cuenta.entrar.codigoFue", { correo: ingreso.correoCodigo })}</p>
      <BigField
        id="codigo"
        field={field}
        inputMode="numeric"
        autoComplete="one-time-code"
        enterKeyHint="go"
        autoFocus
        example="000000"
        value={ingreso.codigo}
        onValue={ingreso.setCodigo}
        hasError={ingreso.codigoMal}
        readOnly={ingreso.enCurso}
      />
      {ingreso.codigoMal && <Wrong>{t("cuenta.entrar.codigoMal")}</Wrong>}
      <Boton type="submit" grande disabled={ingreso.enCurso || !ingreso.codigo.trim()} aria-busy={ingreso.enCurso || undefined}>
        {t("cuenta.entrar.pasar")}
      </Boton>
      <button type="button" className="login-other" onClick={ingreso.otroCodigo}>
        {t("cuenta.entrar.otroCodigo")}
      </button>
    </form>
  );
}

function Account({ name, email, isBusy, error, onEnter, onAnotherAccount }: LoginStepProps) {
  const t = useT();
  return (
    <>
      <Title>
        {t("cuenta.entrar.hola")}
        {name && <BigName as="strong" height={130} most={76}>{name}</BigName>}
      </Title>
      {email && (
        <p className="login-line" data-dato>
          {email}
        </p>
      )}
      <Actions error={error}>
        <Boton grande onClick={onEnter} disabled={isBusy} aria-busy={isBusy || undefined}>
          {t("cuenta.entrar.pasar")}
        </Boton>
        <Boton variante="secundario" onClick={onAnotherAccount} disabled={isBusy}>
          {t("cuenta.entrar.conOtra")}
        </Boton>
      </Actions>
    </>
  );
}

function Consent({ consent }: LoginStepProps) {
  const t = useT();
  return (
    <>
      <Title>{t("cuenta.entrar.esTuya")}</Title>
      <p className="login-line">{t("cuenta.entrar.noPaga")}</p>
      <div className="scene-action" role="group" aria-label={t("evento.cuenta.confirmacion.titulo")}>
        <Boton grande onClick={consent?.accept}>
          {t("cuenta.entrar.si")}
        </Boton>
        <Boton variante="secundario" onClick={consent?.refuse}>
          {t("cuenta.entrar.no")}
        </Boton>
      </div>
    </>
  );
}

const Opening = () => {
  const t = useT();
  return <Title>{t("cuenta.entrar.abriendo")}</Title>;
};

export const LOGIN_STEPS: Record<LoginStep, (props: LoginStepProps) => ReactNode> = {
  inside: Inside, welcome: Welcome, google: Google, email: Email, code: Code, account: Account, consent: Consent, opening: Opening,
};
