"use client";
// La pantalla de publicar: el mundo que se acaba de armar, con la puerta cerrada. Cada credencial que queda lista prende su luz y,
// apenas están las de quienes se inscriben, la puerta se abre, hay papelitos y queda un solo botón: compartir. Las del equipo se
// siguen preparando mientras tanto, sin frenar nada. Cómo se piden los pasos está en usePublicar.ts.
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DancingMark } from "@/components/marca/DancingMark.tsx";
import { useFreeFrame } from "@/components/world/build/useFreeFrame.ts";
import { useT } from "@/i18n/client.tsx";
import type { PublishProgress } from "@/server/kit/publicar.ts";
import type { EventWorld } from "@/server/world/event-world.ts";
import { Icon } from "@/world/icons.tsx";
import type { PlaceId } from "@/world/types.ts";
import { useSimpleMap } from "@/world/simple-map.ts";
import { World, skyLight } from "@/world/World.tsx";
import { CompartirEvento } from "./CompartirEvento.tsx";
import { usePublicar, type Problema } from "./usePublicar.ts";
import "./publicando.css";

/** Lo que tarda de verdad preparar una credencial en la red de prueba (medido: la inscripción de un meetup abre a los 15 s). */
const SEGUNDOS_POR_CREDENCIAL = 15;

/** El evento que se publica, como lo dibuja la isla. */
interface PublishedWorld {
  name: string;
  city: string;
  capacity: number;
  /** A qué hora empieza, de 0 a 24: con esa luz se la ve. */
  hour: number;
  world: EventWorld;
  /** Las credenciales, en el orden en que se preparan. */
  credentials: string[];
}

interface PublicandoProps {
  slug: string;
  initial: PublishProgress;
  autoStart: boolean;
  chooseNetwork?: boolean;
  event: PublishedWorld;
}

export function Publicando({ slug, initial, autoStart, chooseNetwork, event }: PublicandoProps) {
  const t = useT();
  const [chain, setChain] = useState<"stellar" | "solana">("stellar");
  const { avance, problema, corriendo, empezado, seguir } = usePublicar(slug, initial, autoStart && !chooseNetwork, chooseNetwork ? chain : undefined);
  const { name, city, capacity, hour, world, credentials } = event;
  const { published } = avance;
  const [hueco, frame] = useFreeFrame();
  const light = useSimpleMap() ? "night" : skyLight(world.look.theme, hour, "build");
  const borrador = `/admin/${encodeURIComponent(slug)}/armar`;

  // Cuando abre, la pantalla cambia entera: el foco va al título, para que el lector de pantalla diga que ya está.
  const titulo = useRef<HTMLHeadingElement>(null);
  const abierto = useRef(initial.published);
  useEffect(() => {
    if (!published || abierto.current) return;
    abierto.current = true;
    titulo.current?.focus({ preventScroll: true });
  }, [published]);

  const faltan = Math.max(1, avance.publicTotal - avance.publicDone);
  const estado = published ? "listo" : problema ? "todaviaNo" : empezado ? "titulo" : "confirmarTitulo";
  return (
    <section className="publish" data-light={light} data-page-light={light} data-open={published || undefined}>
      {/* Lo que va pasando se anuncia solo, y la zona está desde antes de tocar Publicar. */}
      <header aria-live="polite">
        {/* Baila mientras se prepara la inscripción, y se planta cuando abre (docs/marca.md). */}
        {empezado && !(problema && !published) && <DancingMark dancing={!published && corriendo} size={60} />}
        <p data-dato>{name}</p>
        <h1 ref={titulo} tabIndex={-1}>
          {t(`kit.publicando.${estado}`)}
        </h1>
        {!published && !problema && <p>{empezado ? t("kit.publicando.cuanto", { segundos: SEGUNDOS_POR_CREDENCIAL * faltan }) : t("kit.publicando.confirmar")}</p>}
      </header>
      <div className="publish-hole" ref={hueco} />

      <footer>
        {empezado && <Luces credentials={credentials} avance={avance} corriendo={corriendo} />}
        {problema && <Tropiezo problema={problema} yaAbrio={published} borrador={borrador} onSeguir={() => void seguir()} />}
        {chooseNetwork && !empezado && (
          <fieldset>
            <legend>{t("kit.publicando.red")}</legend>
            {(["stellar", "solana"] as const).map((value) => (
              <label key={value}>
                <input type="radio" name="chain" value={value} checked={chain === value} onChange={() => setChain(value)} />
                {value === "stellar" ? "Stellar" : "Solana"}
              </label>
            ))}
          </fieldset>
        )}
        {!empezado && (
          <button type="button" className="publish-go" onClick={() => void seguir()}>
            {t("kit.publicando.publicar")}
          </button>
        )}
        {published ? (
          <>
            <CompartirEvento slug={slug} name={name} />
            <nav>
              <Link href={`/e/${encodeURIComponent(slug)}`} target="_blank" rel="noopener">
                {t("kit.publicando.verPagina")}
              </Link>
              <Link href={`/admin/${encodeURIComponent(slug)}`}>{t("kit.publicando.irPanel")}</Link>
            </nav>
          </>
        ) : (
          !corriendo && !problema && <Link href={borrador}>{t("kit.publicando.volverBorrador")}</Link>
        )}
      </footer>

      <World
        mode="build"
        name={name}
        template={world.template}
        city={city}
        look={world.look}
        capacity={capacity}
        hour={hour}
        places={world.places}
        options={world.options}
        frame={frame}
        open={published}
        selected={aLaVista(world.places, avance, corriendo)}
        party={published && !initial.published}
        label={t(published ? "mundo.vivo.publicar.abierta" : "mundo.vivo.publicar.cerrada", { evento: name })}
      />
    </section>
  );
}

/** Una luz por credencial: la que se está preparando late, y las listas quedan prendidas. */
function Luces({ credentials, avance, corriendo }: { credentials: readonly string[]; avance: PublishProgress; corriendo: boolean }) {
  const t = useT();
  const { published, done, total, publicDone, publicTotal } = avance;
  const equipo = { hechos: done - publicDone, total: total - publicTotal };
  const dicho = published
    ? t(equipo.hechos < equipo.total ? "kit.publicando.equipo" : "kit.publicando.equipoListo", equipo)
    : t("kit.publicando.avance", { hechos: publicDone, total: publicTotal });
  return (
    <>
      <p className="oculto-visual" role="status">
        {dicho}
      </p>
      {done < total && (
        <ol className="publish-lights">
          {credentials.map((credential, i) => {
            const estado = i < done ? "lista" : i === done && corriendo ? "ahora" : "falta";
            const texto = t(`mundo.vivo.publicar.${estado}`, { nombre: credential });
            return (
              <li key={i} data-state={estado} title={texto}>
                <Icon name={estado === "lista" ? "check" : "pass"} />
                <span className="oculto-visual">{texto}</span>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

interface TropiezoProps {
  problema: Problema;
  /** La inscripción ya está abierta: lo que falta es del equipo, y nada se frena. */
  yaAbrio: boolean;
  borrador: string;
  onSeguir(): void;
}

/** Qué pasó, y la única cosa para hacer. */
function Tropiezo({ problema, yaAbrio, borrador, onSeguir }: TropiezoProps) {
  const t = useT();
  const boton = (texto: string, onClick: () => void) => (
    <button type="button" className={yaAbrio ? "publish-quiet" : "publish-go"} onClick={onClick}>
      {t(texto)}
    </button>
  );
  const volver = (texto: string) => (
    <Link className="publish-go" href={borrador}>
      {t(texto)}
    </Link>
  );
  const salidas: Record<Problema, [texto: string, salida: ReactNode]> = {
    fallo: [yaAbrio ? "kit.publicando.errorEquipo" : "kit.publicando.error", boton("kit.publicando.reintentar", onSeguir)],
    // Al recargar, la página pide entrar de nuevo y después sigue desde donde quedó.
    sesion: ["kit.publicando.errorSesion", boton("kit.publicando.entrar", () => location.reload())],
    red: ["kit.publicando.errorRed", boton("kit.publicando.reintentar", () => location.reload())],
    pasada: ["kit.publicando.errorPasada", volver("kit.publicando.otraFecha")],
    fecha: ["kit.publicando.errorFecha", volver("kit.publicando.volverBorrador")],
    borrador: ["kit.publicando.errorBorrador", volver("kit.publicando.volverBorrador")],
    tope: ["kit.publicando.errorTope", volver("kit.publicando.volverBorrador")],
  };
  const [texto, salida] = salidas[problema];
  return (
    <div className="publish-problem">
      <p role="alert">{t(texto)}</p>
      {salida}
    </div>
  );
}

/** Qué se mira de cerca: la puerta hasta que abre y, mientras se terminan las del equipo, un lugar distinto con cada una. */
function aLaVista(places: readonly PlaceId[], { published, done, publicDone, total }: PublishProgress, corriendo: boolean): PlaceId | null {
  if (!published) return corriendo ? "gate" : null;
  const listas = done - publicDone;
  return listas > 1 && done < total && places.length > 0 ? places[(listas - 1) % places.length]! : null;
}
