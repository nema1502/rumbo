"use client";
// La escena de quien paga: el stand que le cobra, con su bolsa lista y cuánto es, y su propio personaje con la moneda en la mano y su
// nombre al lado, porque de ahí sale la plata. Un botón. Mientras la red contesta, la moneda está en el aire: no se dice que se cobró ni
// que no. Cuando entra, cae en el frasco, y la pantalla es su comprobante.
//
// Acá solo se dibuja: en qué anda el pago lo decide usePago.ts.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BigName } from "@/components/scene/BigName.tsx";
import { isStill, tick } from "@/components/scene/camera.ts";
import { Person } from "@/components/scene/Person.tsx";
import { Pop } from "@/components/scene/Pop.tsx";
import { Scene, SceneMore } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { Ground } from "@/components/sponsor/Ground.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { nameToChoose, rememberBill } from "@/lib/cobros/este-celular.ts";
import type { PayScreen } from "@/lib/cobros/pantalla.ts";
import type { BillView } from "@/server/cobros/vista.ts";
import { defaultLook } from "@/world/templates.ts";
import { BillLines } from "./BillLines.tsx";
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

/** Lo que tarda la moneda en caer en el frasco (pagar.css). Ahí sale la ola verde, y cuando llenó la pantalla, el comprobante. */
const FALLS_MS = 380;
const FILLS_MS = 320;
/** Unas monedas en el frasco, siempre las mismas: cuánto lleva vendido un stand no es cosa de quien compra. */
const SOME_COINS = 5;
/** Las pantallas en las que la cuenta ya no se paga desde acá. */
const OVER: ReadonlySet<PayScreen> = new Set(["taken", "closed", "expired", "cancelled", "gone"]);
/** Después de estas, el stand puede mostrar otro QR. */
const ASK_FOR_ANOTHER: ReadonlySet<PayScreen> = new Set(["taken", "expired", "cancelled"]);

export type PaySceneProps = ReturnType<typeof usePago> & { cuenta: BillView | null };

export function PayScene({ cuenta, screen, look, receipt, problem, fresh, payer, candidates, choose, pay, decline, lookAgain }: PaySceneProps) {
  const t = useT();
  const lang = useLang();
  const [no, setNo] = useState(false);
  const arrival = useArrival(receipt !== null, fresh);
  const isChoosing = screen === "choose" && !no;

  // Al elegir, o al decir que no, lo que se tocó ya no está. El foco pasa a lo que quedó dicho, que con el teclado es la puerta del botón.
  const who = useRef<HTMLDivElement>(null);
  const hasTapped = useRef(false);
  useEffect(() => {
    if (hasTapped.current) who.current?.focus({ preventScroll: true });
    hasTapped.current = false;
  }, [isChoosing, no]);

  const place = cuenta?.place ?? { look: defaultLook(null), tone: "night" as const };
  if (receipt && arrival === "receipt") return <Comprobante recibo={receipt} recien={fresh} quien={payer} look={place.look} />;

  const isOver = no || OVER.has(screen);
  const isGoing = screen === "paying" || screen === "waiting" || screen === "paid";
  const bill = isOver ? null : cuenta?.bill;
  /** Dónde está la moneda. Con un pago que ya había salido, en el aire aunque la página se haya vuelto a abrir. */
  const coin = receipt ? "jar" : isGoing ? "air" : screen === "ready" && !no ? "hand" : null;

  const title = no ? t("cobros.fin.declined") : isOver ? t(`cobros.fin.${screen}`) : screen === "no_pass" ? t("cobros.pagar.sinCredencial") : null;
  const line = screen === "waiting" ? t("cobros.pagar.cortada") : problem && screen === "ready" ? t(`cobros.pagar.problema.${problem}`) : no ? t("cobros.fin.nada") : screen === "closed" ? t("cobros.fin.borrado") : isOver ? t(ASK_FOR_ANOTHER.has(screen) ? "cobros.fin.pedi" : "cobros.fin.nada") : null;

  return (
    <>
      <Scene className="pay" tone={place.tone} look={place.look} action={buttons()}>
        <SceneBar event={cuenta?.event.name} />
        <h1 className="oculto-visual">{bill && cuenta ? t("cobros.pagar.a", { stand: cuenta.stand.name, monto: spokenMoney(t, lang, bill.cents) }) : t("cobros.pagar.titulo")}</h1>
        <div className="fair" data-coin={coin ?? undefined}>
          <Ground />
          <div className="fair-booth">
            {cuenta ? (
              <Booth name={cuenta.stand.name} logoUrl={cuenta.stand.logoUrl} look={place.look} isGlad={receipt !== null} front={bill && <p className="fair-things" data-dato>{bill.items.map((item) => lineText(t, item)).join(", ")}</p>}>
                <span className="fair-jar">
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
              {candidates.map((pass) => {
                const name = nameToChoose(pass, candidates);
                return (
                  <button key={pass.passId} type="button" className="toca" onClick={() => (tick(), (hasTapped.current = true), choose(pass))}>
                    <Person seed={pass.name} code={pass.character} />
                    <strong data-dato data-long={name.length > 22 || undefined}>
                      <span>{name}</span>
                    </strong>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="fair-payer">
              {/* De madera hasta que se sabe quién es: ahí se da vuelta, ya con sus colores. */}
              <Person key={payer?.passId ?? ""} className={payer ? "voltea" : ""} seed={payer?.name ?? ""} code={payer?.character} bare={!payer} pose={receipt ? "wave" : coin ? "give" : "stand"} />
            </div>
          )}
          {coin && (
            <span className="fair-coin">
              <span>
                <Coin />
              </span>
            </span>
          )}
          {arrival === "wave" && <i className="ola fair-wave" style={{ "--x": "var(--jar-x)", "--y": "var(--jar-y)" } as CSSProperties} />}
          <div ref={who} tabIndex={-1} className="fair-who a-la-vista">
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
                  {look?.balance && !line ? <span>{t("cobros.pagar.tenes", { monto: price(lang, look.balance) })}</span> : null}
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
      {/* En el mostrador va lo que entra. Abajo, cada cosa con su precio: se puede revisar antes de pagar. */}
      {bill && bill.items.length > 1 && (
        <SceneMore>
          <h2 className="oculto-visual">{t("cobros.pagar.lleva")}</h2>
          <BillLines items={bill.items} look={place.look} />
        </SceneMore>
      )}
    </>
  );

  /** El botón de cada momento, y lo que va debajo. */
  function buttons(): ReactNode {
    if (no) {
      return (
        <button type="button" className="boton boton-primario" onClick={() => ((hasTapped.current = true), setNo(false), void lookAgain())}>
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
                hasTapped.current = true;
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

type Arrival = "coin" | "wave" | "receipt";

/** Cómo se pasa a mostrar el comprobante: la moneda cae, sale la ola y queda él. Si ya estaba pagada, o sin movimiento, de una vez. */
function useArrival(isPaid: boolean, isFresh: boolean): Arrival {
  const [arrival, setArrival] = useState<Arrival>("coin");
  useEffect(() => {
    if (!isPaid || !isFresh) return;
    if (isStill()) return setArrival("receipt");
    const timers = [setTimeout(() => setArrival("wave"), FALLS_MS), setTimeout(() => setArrival("receipt"), FALLS_MS + FILLS_MS)];
    return () => timers.forEach(clearTimeout);
  }, [isPaid, isFresh]);
  return isFresh ? arrival : "receipt";
}
