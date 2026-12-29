// /privacidad: qué se guarda de cada persona, quién lo ve y qué queda en el registro público. Se llega desde el pie y desde el "?" de
// la inscripción. Lo primero se toca (WhoSees), y lo demás se abre en la hoja.
import type { Metadata } from "next";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { SceneMore } from "@/components/scene/Scene.tsx";
import { Fold } from "@/components/pass/Fold.tsx";
import { WhoSees } from "@/components/privacy/WhoSees.tsx";
import { fill, formatDate } from "@/i18n/index.ts";
import { privacidad } from "@/i18n/privacidad.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { chainText } from "@/lib/cadena.ts";
import { canSendMail } from "@/server/mailer.ts";
import { turnstileSiteKey } from "@/server/turnstile.ts";
import { FlatMap } from "@/world/FlatMap.tsx";

/** El día en que los textos se compararon con el código por última vez. */
const UPDATED = "2026-12-29";

const PARTS = [
  ["keeps", "list"],
  ["seen", "people"],
  ["profile", "people"],
  ["record", "observatory"],
  ["partners", "tools"],
  ["phone", "pass"],
  ["time", "clock"],
] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("nav.privacidad") };
}

export default async function PrivacyPage() {
  const [lang, t] = await Promise.all([getLang(), getT()]);
  const { question, viewers, parts, cloudflare, resend, noLimit, task, write, updated } = privacidad[lang];
  const date = formatDate(lang, UPDATED, "UTC", { day: "numeric", month: "long", year: "numeric" });
  return (
    <>
      <WhoSees
        title={t("nav.privacidad")}
        question={question}
        viewers={viewers}
        diet={t("escena.dieta.sin", { cosas: t("escena.dieta.peanut").toLowerCase() })}
        isle={<FlatMap look={RUMBO_LOOK} places={["food", "booths", "coffee", "stage"]} />}
      />
      <SceneMore>
        <div>
          {PARTS.map(([part, icon]) => {
            const [title, ...lines] = parts[part];
            const isTime = part === "time";
            return (
              <Fold key={part} icon={icon} title={title} note={isTime && noLimit}>
                {lines.map((line) => (
                  <p key={line}>{chainText(line)}</p>
                ))}
                {part === "partners" && turnstileSiteKey() !== null && <p>{cloudflare}</p>}
                {part === "partners" && canSendMail() && <p>{resend}</p>}
                {isTime && (
                  <a className="enlace" href="https://github.com/nema1502/rumbo/issues/40" target="_blank" rel="noopener">
                    {task}
                  </a>
                )}
              </Fold>
            );
          })}
        </div>
        <p className="fila">
          <a className="enlace" href="https://www.instagram.com/rumbo_xyz" target="_blank" rel="noopener">
            {write}
          </a>
          <time className="chico apagado" dateTime={UPDATED}>
            {fill(updated, { fecha: date })}
          </time>
        </p>
      </SceneMore>
    </>
  );
}
