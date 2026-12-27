"use client";
// La escena de quien paga: el stand que le cobra, con su bolsa lista y cuánto es, y su propio personaje con la moneda en la mano y su
// nombre al lado, porque de ahí sale la plata. Un botón. Mientras la red contesta, la moneda está en el aire: no se dice que se cobró ni
// que no. Cuando entra, cae en el frasco, y la pantalla es su comprobante.
//
// Acá solo se dibuja: en qué anda el pago lo decide usePago.ts.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BigName } from "@/components/aura/BigName.tsx";
import { isStill, tick, wave } from "@/components/aura/camera.ts";
import { Person } from "@/components/aura/Person.tsx";
import { Pop } from "@/components/aura/Pop.tsx";
import { Scene } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { Why } from "@/components/aura/Why.tsx";
import { Ground } from "@/components/sponsor/Ground.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { nameToChoose, rememberBill } from "@/lib/cobros/este-celular.ts";
import type { PayScreen } from "@/lib/cobros/pantalla.ts";
import type { BillView } from "@/server/cobros/vista.ts";
import { defaultLook } from "@/world/templates.ts";
import { Bag } from "./booth/Bag.tsx";
import { Booth } from "./booth/Booth.tsx";
import { Coin } from "./booth/Coin.tsx";
import { EmptyLot } from "./booth/EmptyLot.tsx";
import { Jar } from "./booth/Jar.tsx";
import { packedOf } from "./booth/packed.ts";
import { Comprobante } from "./Comprobante.tsx";
import "./pagar.css";
import { Price } from "./Price.tsx";
import type { usePago } from "./usePago.ts";
import { lineText, price, spokenMoney } from "./words.ts";

/** Lo que tarda la moneda en caer en el frasco (pagar.css). Recién ahí la pantalla pasa a ser el comprobante. */
const FALLS_MS = 520;
/** Unas monedas en el frasco, siempre las mismas: cuánto lleva vendido un stand no es cosa de quien compra. */
const SOME_COINS = 5;
/** Las pantallas en las que la cuenta ya no se paga desde acá. */
const OVER: ReadonlySet<PayScreen> = new Set(["taken", "expired", "cancelled", "gone"]);
/** Después de estas, el stand puede mostrar otro QR. */
const ASK_FOR_ANOTHER: ReadonlySet<PayScreen> = new Set(["taken", "expired", "cancelled"]);

export type PaySceneProps = ReturnType<typeof usePago> & { cuenta: BillView | null };

export function PayScene({ cuenta, screen, look, receipt, problem, fresh, payer, candidates, choose, pay, decline, lookAgain }: PaySceneProps) {
  const t = useT();
  const lang = useLang();
  const [no, setNo] = useState(false);
  const jar = useRef<HTMLSpanElement>(null);
  const isShown = useLanded(receipt !== null, fresh, jar);

  const place = cuenta?.place ?? { look: defaultLook(null), tone: "night" as const };
  if (receipt && isShown) return <Comprobante recibo={receipt} recien={fresh} quien={payer} look={place.look} />;

  const isOver = no || OVER.has(screen);
  const isGoing = screen === "paying" || screen === "waiting" || screen === "paid";
  const isChoosing = screen === "choose" && !no;
  const bill = isOver ? null : cuenta?.bill;
  /** Dónde está la moneda. Con un pago que ya había salido, en el aire aunque la página se haya vuelto a abrir. */
  const coin = receipt ? "jar" : isGoing ? "air" : screen === "ready" && !no ? "hand" : null;

  const title = no ? t("cobros.fin.declined") : isOver ? t(`cobros.fin.${screen}`) : screen === "no_pass" ? t("cobros.pagar.sinCredencial") : null;
  const line = screen === "waiting" ? t("cobros.pagar.cortada") : problem && screen === "ready" ? t(`cobros.pagar.problema.${problem}`) : no ? t("cobros.fin.nada") : isOver ? t(ASK_FOR_ANOTHER.has(screen) ? "cobros.fin.pedi" : "cobros.fin.nada") : null;

  return (
    <Scene className="pay" tone={place.tone} look={place.look} action={buttons()}>
      <SceneBar event={cuenta?.event.name} />
      <h1 className="oculto-visual">{bill && cuenta ? t("cobros.pagar.a", { stand: cuenta.stand.name, monto: spokenMoney(t, lang, bill.cents) }) : t("cobros.pagar.titulo")}</h1>
      <div className="fair" data-coin={coin ?? undefined}>
        <Ground />
        <div className="fair-booth">
          {cuenta ? (
            <Booth name={cuenta.stand.name} logoUrl={cuenta.stand.logoUrl} look={place.look} isGlad={receipt !== null} front={bill && <p className="fair-things" data-dato>{bill.items.map((item) => lineText(t, item)).join(", ")}</p>}>
              <span ref={jar} className="fair-jar">
                <Jar count={SOME_COINS} />
              </span>
              {bill && (
                <Bag things={packedOf(bill.items)}>
                  <Price cents={bill.cents} />
                </Bag>
              )}
            </Booth>
          ) : (
            <EmptyLot />
          )}
        </div>
        {isChoosing ? (
          <div className="fair-choose" role="group" aria-label={t("cobros.pagar.quien")}>
            {candidates.map((pass) => (
              <button
                key={pass.passId}
                type="button"
                className="toca"
                onClick={() => {
                  tick();
                  choose(pass);
                }}
              >
                <Person seed={pass.name} />
                <strong data-dato>{nameToChoose(pass, candidates)}</strong>
              </button>
            ))}
          </div>
        ) : (
          <div className="fair-payer">
            <Person seed={payer?.name ?? ""} bare={!payer} pose={receipt ? "wave" : coin ? "give" : "stand"} />
          </div>
        )}
        {coin && (
          <span className="fair-coin">
            <span>
              <Coin />
            </span>
          </span>
        )}
        <div className="fair-who">
          {isChoosing ? (
            <p className="fair-title">{t("cobros.pagar.quien")}</p>
          ) : title ? (
            <p className="fair-title" role="status">
              {title}
            </p>
          ) : (
            payer && (
              <>
                <span>{t("cobros.pagar.paga")}</span>
                <BigName as="strong" width={190} height={104} most={50}>
                  {payer.name}
                </BigName>
                {look?.balance ? <span>{t("cobros.pagar.tenes", { monto: price(lang, look.balance) })}</span> : null}
              </>
            )
          )}
          {line && (
            <p className="fair-line" role={problem ? "alert" : "status"}>
              {line}
            </p>
          )}
        </div>
      </div>
    </Scene>
  );

  /** El botón de cada momento, y lo que va debajo. */
  function buttons(): ReactNode {
    if (no) {
      return (
        <button type="button" className="boton boton-primario" onClick={() => (setNo(false), void lookAgain())}>
          {t("cobros.fin.volver")}
        </button>
      );
    }
    if (isOver) {
      // Quien se inscribió recién para pagar vuelve derecho acá: que igual sepa dónde quedó su credencial.
      return (
        payer && (
          <a className="boton boton-primario" href={payer.href}>
            {t("cobros.comprobante.credencial")}
          </a>
        )
      );
    }
    if (screen === "no_pass" && cuenta) return <NoPass cuenta={cuenta} />;
    return (
      <>
        {!isChoosing && <button type="button" className="boton boton-primario" aria-busy={screen !== "ready"} onClick={() => screen === "ready" && (tick(), void pay())}>
          {screen === "looking" ? t("cobros.pagar.buscando") : screen === "waiting" ? t("cobros.pagar.esperando") : isGoing || !bill ? t("cobros.pagar.pagando") : t("cobros.pagar.boton", { monto: price(lang, bill.cents) })}
        </button>}
        <div className="fair-note">
          <span>{t("cobros.prueba")}</span>
          <Why title={t("cobros.pagar.porque")}>
            <p>{t("cobros.pagar.guarda")}</p>
            {look?.topUp ? <p>{look.balance === 0 ? t("cobros.pagar.primera", { monto: price(lang, look.topUp) }) : t("cobros.pagar.falta")}</p> : null}
          </Why>
          {!isGoing && (
            <button
              type="button"
              className="fair-link"
              onClick={() => {
                setNo(true);
                void decline();
              }}
            >
              {t("cobros.pagar.no")}
            </button>
          )}
        </div>
      </>
    );
  }
}

/** Falta la credencial de este evento: se saca en medio minuto y se vuelve a esta cuenta. */
function NoPass({ cuenta }: { cuenta: BillView }) {
  const t = useT();
  // Se anota también para quien ya tiene la suya: al abrirla en este navegador se le ofrece volver acá.
  const remember = useCallback((leaving: boolean) => rememberBill({ code: cuenta.code, slug: cuenta.event.slug, leaving }), [cuenta.code, cuenta.event.slug]);
  useEffect(() => remember(false), [remember]);
  if (!cuenta.signUp) return <p className="fair-list">{t("cobros.pagar.porLista")}</p>;
  return (
    <>
      <a className="boton boton-primario" href={cuenta.signUp} onClick={() => remember(true)}>
        {t("cobros.pagar.sacar")}
      </a>
      <div className="fair-note">
        <span>{t("cobros.pagar.vuelta")}</span>
        <Pop className="why fair-have" label={t("cobros.pagar.yaTengo")} icon={<span>{t("cobros.pagar.yaTengo")}</span>}>
          <strong className="why-title">{t("cobros.pagar.yaTengo")}</strong>
          <div className="why-text">{t("cobros.pagar.yaTengoTexto")}</div>
        </Pop>
      </div>
    </>
  );
}

/** Si ya se puede mostrar el comprobante: recién cuando la moneda cayó, si se la vio salir. */
function useLanded(isPaid: boolean, isFresh: boolean, jar: { current: Element | null }): boolean {
  const [hasLanded, setLanded] = useState(false);
  useEffect(() => {
    if (!isPaid || !isFresh) return;
    const from = jar.current;
    if (!from || isStill()) return setLanded(true);
    const timer = setTimeout(() => void wave(() => setLanded(true), from), FALLS_MS);
    return () => clearTimeout(timer);
  }, [isPaid, isFresh, jar]);
  return hasLanded || !isFresh;
}
