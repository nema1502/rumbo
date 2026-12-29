"use client";
// Donde cada quien arma su perfil público (/cuenta/perfil), y se ve como lo va a ver el resto: ella en grande, que se toca para vestirla, su
// nombre, y sus insignias, que se prenden de a una. Empieza apagado, y para publicar hay que decir que sí. Ya publicado, el botón es para
// compartirlo, y vuelve a publicar recién si se toca algo. Al deslizar, lo opcional y apagarlo.
import { useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { finishOf } from "@/components/pass/glow/finish.ts";
import { HeroStage, heroLight } from "@/components/pass/wardrobe/HeroStage.tsx";
import { OwnCharacter, useOwnCharacter } from "@/components/pass/wardrobe/OwnCharacter.tsx";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { useActionFocus } from "@/components/pass/useActionFocus.ts";
import { isStill } from "@/components/scene/camera.ts";
import { Scene, SceneMore } from "@/components/scene/Scene.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { useT } from "@/i18n/client.tsx";
import { emWidth } from "@/lib/em-width.ts";
import type { ProfileEditor, ProfileInput } from "@/lib/perfil.ts";
import type { WorldLook } from "@/world/types.ts";
import { ProfileMedal } from "./ProfileMedal.tsx";
import { PROFILE_HOUR, PROFILE_SKY } from "./PublicAlbum.tsx";
import { ShareProfile } from "./ShareProfile.tsx";
import "./perfil.css";

const empty: ProfileInput = { name: "", bio: "", community: "", passIds: [], eventIds: [] };
/** Para comparar dos: marcar y desmarcar una insignia no es un cambio, aunque quede en otro orden. */
const keyOf = ({ name, bio, community, passIds, eventIds }: ProfileInput): string => JSON.stringify([name, bio, community, [...passIds].sort(), [...eventIds].sort()]);

/** Falta decir que sí: el interruptor se sacude. */
const SHAKE: Keyframe[] = [0, -10, 8, -5, 3, 0].map((x) => ({ transform: `translateX(${x}px)` }));

type Status = "cargando" | "guardado" | "apagado" | "invalido" | "error" | null;

/** La página, con la luz del acabado que tiene puesto: la misma que va a tener publicada. */
function Lit({ look, children }: { look: WorldLook; children: ReactNode }) {
  const finish = finishOf(useOwnCharacter()?.code);
  return (
    <div className="perfil hero-light" data-finish={finish} style={heroLight(look, PROFILE_HOUR, finish)}>
      {children}
    </div>
  );
}

/** La persona en la escena del editor. Es lo que se va a ver, y se la toca para cambiarla. */
function Self({ name }: { name: string }) {
  const t = useT();
  const own = useOwnCharacter();
  const place = useRef<HTMLDivElement>(null);
  const code = own?.code;
  return (
    <div ref={place} className="perfil-self">
      <HeroStage name={name} code={code} finish={finishOf(code)}>
        <button type="button" className="perfil-dress" aria-haspopup="dialog" onPointerEnter={own?.warm} onClick={() => own?.open(place.current!)}>
          <span>{t("personaje.titulo")}</span>
          <span className="oculto-visual">{t("personaje.abrir")}</span>
        </button>
      </HeroStage>
    </div>
  );
}

export function Editor({ initial, account }: { initial: ProfileEditor | null; account: string }) {
  const t = useT();
  const [input, setInput] = useState<ProfileInput>(() => {
    if (!initial) return empty;
    const { name, bio, community, passIds, eventIds } = initial;
    return { name, bio, community, passIds, eventIds };
  });
  const [href, setHref] = useState(initial?.enabled ? initial.href : null);
  /** Lo que está publicado. */
  const [live, setLive] = useState(input);
  const isUpToDate = href !== null && keyOf(input) === keyOf(live);
  const [activation, setActivation] = useState(initial?.activation ?? "new");
  const [consent, setConsent] = useState(false);
  /** Quiso publicar sin prenderlo. */
  const [isAsked, setAsked] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const form = useRef<HTMLFormElement>(null);
  const permission = useRef<HTMLLabelElement>(null);
  useActionFocus(form, isUpToDate ? "share" : "publish");
  const busy = status === "cargando";
  const error = status === "error" || status === "invalido";

  function change(patch: Partial<ProfileInput>) {
    setStatus(null);
    setInput({ ...input, ...patch });
  }

  async function send(method: "PUT" | "DELETE") {
    if (busy || (method === "PUT" && !href && !consent)) return;
    setStatus("cargando");
    const publish = method === "PUT";
    try {
      const headers = new Headers({ "x-rumbo-account": account });
      if (publish) {
        headers.set("Content-Type", "application/json");
        headers.set("x-rumbo-profile", href ?? activation);
      }
      const response = await fetch("/api/cuenta/perfil", {
        method, headers, body: publish ? JSON.stringify(input) : undefined,
      });
      if (!response.ok) {
        setStatus(response.status === 400 ? "invalido" : "error");
        return;
      }
      const result = await response.json();
      if (result.ok !== true || (publish ? typeof result.href !== "string" || !result.href.startsWith("/perfil/") : result.href !== null)) {
        setStatus("error");
        return;
      }
      setHref(result.href);
      setConsent(false);
      if (publish) setLive(input);
      else {
        setInput(empty);
        setActivation(response.headers.get("x-rumbo-profile") ?? "");
      }
      setStatus(publish ? "guardado" : "apagado");
    } catch {
      setStatus("error");
    }
  }

  const toggled = (field: "passIds" | "eventIds", id: string, isOn: boolean) => change({ [field]: isOn ? [...input[field], id] : input[field].filter((value) => value !== id) });
  const option = (field: "passIds" | "eventIds", id: string) => (
    <input type="checkbox" disabled={busy} checked={input[field].includes(id)} onChange={(event) => toggled(field, id, event.target.checked)} />
  );
  const text = (field: "bio" | "community", limit: number) => (
    <label className="campo">
      <span className="campo-etiqueta">{t(`perfil.${field}`)}</span>
      <input maxLength={limit} disabled={busy} value={input[field]} onChange={(event) => change({ [field]: event.target.value })} />
    </label>
  );

  const canDisable = href || (!initial && status !== "apagado") || status === "error";
  const off = canDisable && (
    // Se lleva el texto y lo marcado, y el enlace que ya compartió no vuelve: se pregunta antes
    <button type="button" className="boton boton-secundario" disabled={busy} onClick={() => (window.confirm(t("perfil.confirmar")) ? send("DELETE") : undefined)}>
      {t("perfil.apagar")}
    </button>
  );
  const feedback = (
    <p className="perfil-status" role="status" data-wrong={error || undefined}>
      {status && t(`perfil.${status}`)}
    </p>
  );
  const look = initial?.passes.find(({ id }) => input.passIds.includes(id))?.island?.look ?? RUMBO_LOOK;

  if (!initial) {
    return (
      <Lit look={look}>
        <Scene tone="night" look={look} sky={PROFILE_SKY} menu className="perfil-scene perfil-shut" action={<>{feedback}{off}</>}>
          <div className="perfil-who">
            <h1>{t("perfil.titulo")}</h1>
            {status !== "apagado" && <p>{t("perfil.noDisponible")}</p>}
            <a className="enlace" href="/cuenta/perfil">{t("perfil.recargar")}</a>
          </div>
        </Scene>
      </Lit>
    );
  }

  /** Lo que falta lo muestra la escena, y no el aviso gris del navegador. */
  const publish = (event: FormEvent) => {
    event.preventDefault();
    if (!input.name.trim()) {
      form.current?.querySelector("input")?.focus();
      return setStatus("invalido");
    }
    if (!href && !consent) {
      setAsked(true);
      permission.current?.querySelector("input")?.focus({ preventScroll: true });
      if (permission.current && !isStill()) permission.current.animate(SHAKE, { duration: 420, easing: "ease-out" });
      return;
    }
    return send("PUT");
  };
  const action = (
    <>
      {feedback}
      {!href && (
        <div className="perfil-consent" data-asked={isAsked || undefined}>
          <label ref={permission}>
            <input type="checkbox" role="switch" required disabled={busy} checked={consent} onChange={(event) => (setConsent(event.target.checked), setAsked(false))} />
            <i aria-hidden="true" />
            {t("perfil.acepto")}
          </label>
          <Why title={t("perfil.porque")}>
            <p>{t("perfil.aviso")}</p>
            <p>{t("perfil.prueba")}</p>
            <p>{t("perfil.privado")}</p>
            <a className="enlace" href="/privacidad" target="_blank" rel="noopener">{t("nav.privacidad")}</a>
          </Why>
        </div>
      )}
      {isUpToDate ? (
        <ShareProfile href={href!} isMain />
      ) : (
        <button className="boton boton-primario" disabled={busy} type="submit">
          {t(href ? "perfil.actualizar" : "perfil.publicar")}
        </button>
      )}
      {href && (
        <div className="perfil-links">
          {!isUpToDate && <ShareProfile href={href} />}
          <a className="enlace" href={href}>{t("perfil.ver")}</a>
        </div>
      )}
    </>
  );
  return (
    // El personaje sale del nombre de sus credenciales, y no del que escribe acá: si no, vestirla en su perfil la cambiaría por otra en todas
    <OwnCharacter name={initial.holder} saved={initial.character ?? null} look={look}>
      <Lit look={look}>
        <form ref={form} tabIndex={-1} autoComplete="off" noValidate onSubmit={publish}>
          <Scene tone="night" look={look} sky={PROFILE_SKY} menu className="perfil-scene perfil-edit" action={action}>
            <h1 className="oculto-visual">{t("perfil.titulo")}</h1>
            <Self name={initial.holder} />
            <label className="perfil-name" style={{ "--wide": Math.max(1, 1.04 * emWidth(input.name)) } as CSSProperties}>
              <span className="oculto-visual">{t("perfil.name")}</span>
              <input required maxLength={60} disabled={busy} placeholder={t("perfil.name.ejemplo")} value={input.name} onChange={(event) => change({ name: event.target.value })} />
            </label>
            {initial.passes.length > 0 && (
              <fieldset className="perfil-medals">
                <legend className="oculto-visual">{t("perfil.insignias")}</legend>
                {initial.passes.map(({ id, name, island }) => (
                  <label key={id} className="perfil-medal">
                    {option("passIds", id)}
                    <ProfileMedal name={name} island={island} isLit={input.passIds.includes(id)} />
                    <strong data-dato>{name}</strong>
                  </label>
                ))}
              </fieldset>
            )}
            {/* Aparece cuando importa: una casilla por evento hace pensar que lo que no se marca no se ve */}
            {input.passIds.length > 0 && <p className="perfil-notice">{t("perfil.cuenta")}</p>}
          </Scene>
        </form>
        <SceneMore className="perfil-more" isNight>
          <details className="perfil-fold">
            <summary>{t("perfil.mas")}</summary>
            {text("bio", 140)}
            {text("community", 80)}
          </details>
          {initial.events.length > 0 && (
            <fieldset className="perfil-events">
              <legend>{t("perfil.organizados")}</legend>
              {initial.events.map(({ id, name }) => (
                <label key={id} className="perfil-choice">
                  {option("eventIds", id)}
                  <span data-dato>{name}</span>
                </label>
              ))}
            </fieldset>
          )}
          <div className="perfil-foot">
            <a className="enlace" href="/cuenta">{t("nav.cuenta")}</a>
            {off}
          </div>
        </SceneMore>
      </Lit>
    </OwnCharacter>
  );
}
