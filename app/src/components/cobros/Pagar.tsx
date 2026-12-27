"use client";
// Lo que ve quien leyó el QR de un stand con la cámara de su celular: a quién le paga, qué se lleva, cuánto es, y un botón.
// Después, el mismo verde y el mismo sello que ve el stand, y su comprobante.
import { useCallback, useEffect, useState } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import type { T } from "@/i18n/index.ts";
import { nameToChoose, rememberBill, type PhonePass } from "@/lib/cobros/este-celular.ts";
import type { PayScreen } from "@/lib/cobros/pantalla.ts";
import type { BillView } from "@/server/cobros/vista.ts";
import { Logo } from "@/components/stands/RutaCredencial.tsx";
import { Comprobante } from "./Comprobante.tsx";
import { LoQueSeLleva, Monto, montoEscrito } from "./Papel.tsx";
import { usePago } from "./usePago.ts";

export function Pagar({ cuenta }: { cuenta: BillView | null }) {
  const t = useT();
  const lang = useLang();
  const { screen, look, receipt, problem, fresh, payer, candidates, choose, pay, decline, lookAgain } = usePago(cuenta);
  const [no, setNo] = useState(false);

  if (receipt) return <Comprobante recibo={receipt} recien={fresh} credencial={payer?.href ?? null} />;
  if (no) return <Fin titulo={t("cobros.fin.declined")} t={t} accion={() => (setNo(false), void lookAgain())} etiqueta={t("cobros.fin.volver")} />;
  if (!cuenta || !cuenta.bill || ["taken", "expired", "cancelled", "gone"].includes(screen)) {
    // Un pago que ya había salido, o que se cortó: se espera a saber cómo terminó.
    if (cuenta && (screen === "looking" || screen === "paying" || screen === "waiting")) return <Esperando t={t} texto={t(screen === "waiting" ? "cobros.pagar.cortada" : screen === "paying" ? "cobros.pagar.pagando" : "cobros.pagar.buscando")} />;
    return <Fin titulo={t(`cobros.fin.${finDe(screen)}`)} t={t} credencial={payer?.href ?? null} />;
  }

  const { items, cents } = cuenta.bill;
  const saliendo = screen === "paying" || screen === "waiting";
  return (
    <section className={`pagar pagar-${screen}`}>
      <div className="pagar-cuenta">
        <p className="pagar-evento">{cuenta.event.name}</p>
        <h1 className="pagar-quien">
          <Logo stand={cuenta.stand} />
          <span>{t("cobros.pagar.a", { stand: cuenta.stand.name })}</span>
        </h1>
        <Monto t={t} lang={lang} cents={cents} className="pagar-monto" />
        <LoQueSeLleva items={items} t={t} lang={lang} />
      </div>
      <div className="pagar-pie">
        {screen === "no_pass" ? (
          <SinCredencial cuenta={cuenta} t={t} />
        ) : (
          <>
            {screen === "choose" ? (
              <QuienPaga candidatas={candidates} t={t} alElegir={choose} />
            ) : (
              <>
                <p className="pagar-nota" role="status">
                  {screen === "waiting" ? (
                    t("cobros.pagar.cortada")
                  ) : problem ? (
                    <strong className="pagar-problema">{t(`cobros.pagar.problema.${problem}`)}</strong>
                  ) : (
                    <>
                      {payer && `${t("cobros.pagar.paga", { nombre: payer.name })} `}
                      {look?.balance !== undefined && look.balance !== null && `${t(look.topUp === 0 ? "cobros.pagar.tenes" : look.balance === 0 ? "cobros.pagar.primera" : "cobros.pagar.falta", { monto: montoEscrito(t, lang, look.balance === 0 ? look.topUp : look.balance) })} `}
                      {t("cobros.pagar.guarda")}
                    </>
                  )}
                </p>
                <button type="button" className="boton boton-primario pagar-boton" disabled={screen !== "ready"} aria-busy={saliendo} onClick={() => void pay()}>
                  {saliendo && <span className="pagar-avance" aria-hidden="true" />}
                  <span>{screen === "looking" ? t("cobros.pagar.buscando") : saliendo ? t("cobros.pagar.pagando") : t("cobros.pagar.boton", { monto: montoEscrito(t, lang, cents) })}</span>
                </button>
              </>
            )}
            <button
              type="button"
              className="enlace pagar-no"
              disabled={saliendo}
              onClick={() => {
                setNo(true);
                void decline();
              }}
            >
              {t("cobros.pagar.no")}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

const finDe = (screen: PayScreen): string => (screen === "taken" || screen === "expired" || screen === "cancelled" ? screen : "gone");

/** En este celular hay más de una credencial de este evento: de quién sale la plata lo dice la persona, nunca se adivina. */
function QuienPaga({ candidatas, t, alElegir }: { candidatas: readonly PhonePass[]; t: T; alElegir: (pass: PhonePass) => void }) {
  return (
    <>
      <p className="pagar-nota pagar-nota-clara">{t("cobros.pagar.quien")}</p>
      {candidatas.map((pass) => (
        <button key={pass.passId} type="button" className="boton boton-secundario pagar-boton" onClick={() => alElegir(pass)}>
          <span>{nameToChoose(pass, candidatas)}</span>
        </button>
      ))}
    </>
  );
}

/** Falta la credencial de este evento: se saca en medio minuto y se vuelve a esta cuenta. */
function SinCredencial({ cuenta, t }: { cuenta: BillView; t: T }) {
  const [tiene, setTiene] = useState(false);
  // Se anota también para quien ya tiene la suya: al abrirla en este navegador se le ofrece volver acá.
  const recordar = useCallback((leaving: boolean) => rememberBill({ code: cuenta.code, slug: cuenta.event.slug, leaving }), [cuenta.code, cuenta.event.slug]);
  useEffect(() => recordar(false), [recordar]);
  if (!cuenta.signUp) return <p className="pagar-nota pagar-nota-clara">{t("cobros.pagar.porLista")}</p>;
  return (
    <>
      <p className="pagar-nota pagar-nota-clara">
        {tiene ? t("cobros.pagar.yaTengoTexto") : `${t("cobros.pagar.sinCredencial", { evento: cuenta.event.name })} ${t("cobros.pagar.vuelta")}`}
      </p>
      <a className="boton boton-primario pagar-boton" href={cuenta.signUp} onClick={() => recordar(true)}>
        <span>{t("cobros.pagar.sacar")}</span>
      </a>
      <button type="button" className="enlace pagar-no" aria-expanded={tiene} onClick={() => setTiene(!tiene)}>
        {t("cobros.pagar.yaTengo")}
      </button>
    </>
  );
}

/** Esa cuenta ya no se paga desde acá, y lo primero que hace falta saber es que no se cobró nada. */
function Fin({ titulo, t, accion, etiqueta, credencial = null }: { titulo: string; t: T; accion?: () => void; etiqueta?: string; credencial?: string | null }) {
  return (
    <section className="pagar pagar-fin">
      <div className="pagar-cuenta">
        <h1>{titulo}</h1>
        <p>{t("cobros.fin.nada")}</p>
      </div>
      {(accion || credencial) && (
        <div className="pagar-pie">
          {accion ? (
            <button type="button" className="boton boton-secundario pagar-boton" onClick={accion}>
              {etiqueta}
            </button>
          ) : (
            // Quien se inscribió recién para pagar vuelve derecho acá: que igual sepa dónde quedó su credencial.
            <a className="boton boton-secundario pagar-boton" href={credencial!}>
              {t("cobros.comprobante.credencial")}
            </a>
          )}
        </div>
      )}
    </section>
  );
}

function Esperando({ t, texto }: { t: T; texto: string }) {
  return (
    <section className="pagar pagar-fin">
      <div className="pagar-cuenta">
        <h1 role="status">{texto}</h1>
        <div className="pagar-espera" role="progressbar" aria-label={t("cobros.pagar.pagando")}>
          <span />
        </div>
      </div>
    </section>
  );
}
