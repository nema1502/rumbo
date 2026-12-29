"use client";
// La caja es el propio stand, de frente y a pantalla entera: su cartel, el toldo, lo que vende en los estantes y, sobre el mostrador, la
// bolsa de quien compra y el frasco con lo del día. Se toca una cosa y salta a la bolsa; el total está escrito en la bolsa, y un solo
// botón lo cobra. Lo que habla con el servidor está en useCaja.ts.
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { nameSize } from "@/components/scene/big-name.ts";
import { BrowserTint } from "@/components/scene/BrowserTint.tsx";
import { isStill, tick } from "@/components/scene/camera.ts";
import { MenuIcon } from "@/components/scene/MenuIcon.tsx";
import { Pop } from "@/components/scene/Pop.tsx";
import { SelectorIdioma } from "@/components/SelectorIdioma.tsx";
import { BotonTema } from "@/components/Tema.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { EMPTY_BILL, addOne, billCents, isEmpty, roomForLoose, takeOne, withLoose } from "@/lib/cobros/cuenta.ts";
import { centsOf, typedFrom } from "@/lib/cobros/monto.ts";
import type { Product } from "@/lib/cobros/reglas.ts";
import type { Till } from "@/server/cobros/caja.ts";
import type { FairPlace } from "@/server/cobros/vista.ts";
import { FlatSky } from "@/world/FlatMap.tsx";
import { Icon } from "@/world/icons.tsx";
import { Bag, type Packed } from "./booth/Bag.tsx";
import { Lights } from "./booth/Booth.tsx";
import { Jar } from "./booth/Jar.tsx";
import { PAINTS, paintOf } from "./booth/paint.ts";
import { ClosedBooth } from "./ClosedBooth.tsx";
import { CobroEnPantalla } from "./CobroEnPantalla.tsx";
import { HojaProducto } from "./HojaProducto.tsx";
import { HojaVentas } from "./HojaVentas.tsx";
import { hop } from "./hop.ts";
import { Mesa } from "./Mesa.tsx";
import "./pegatinas.css";
import { Price } from "./Price.tsx";
import { Teclado } from "./Teclado.tsx";
import "./caja.css";
import { useCaja } from "./useCaja.ts";
import { price, salesText, spokenMoney, tillProblem } from "./words.ts";

/** El lugar del nombre en el cartel, en un celular angosto: un renglón grande, o dos. */
const SIGN = { width: 270, height: 48, most: 37, lines: 2 };
/** El monto suelto también va en la bolsa, y también se saca con un toque. */
const LOOSE = "loose";

export function Caja({ codigo, ficha, initial, place }: { codigo: string; ficha: string; initial: Till; place: FairPlace }) {
  const t = useT();
  const lang = useLang();
  const { till, bill, setBill, charge, busy, error, setError, offline, start, dismiss, leave, again, saveProduct, removeProduct } = useCaja(codigo, ficha, initial);
  const [origen, setOrigen] = useState("");
  const [teclado, setTeclado] = useState(false);
  const [escrito, setEscrito] = useState("");
  const [cambiando, setCambiando] = useState(false);
  const [hoja, setHoja] = useState<(Partial<Product> & { tone: number }) | null>(null);
  const [ventas, setVentas] = useState(false);
  const bag = useRef<HTMLDivElement>(null);
  useEffect(() => setOrigen(window.location.origin), []);

  const { products, today, stand } = till;
  const { look } = place;
  const paint = paintOf(stand.name);
  const cents = billCents(products, bill);
  const vacia = isEmpty(bill);
  const isFirst = products.length === 0 && !teclado;
  const hoy = today.count === 0 ? t("cobros.hoy.nada") : t("cobros.hoy", { ventas: salesText(t, today.count), monto: spokenMoney(t, lang, today.cents) });

  const packed: Packed[] = bill.lines.flatMap(({ id, qty }) => {
    const product = products.find((p) => p.id === id);
    return product ? [{ id, name: product.name, qty, paint: product.tone }] : [];
  });
  if (bill.looseCents > 0) packed.push({ id: LOOSE, name: null, qty: 1, paint });
  // Lo último que entró queda a la vista, aunque ya no entren todas.
  const kinds = packed.length;
  useEffect(() => {
    const row = bag.current?.querySelector(".bag-things");
    row?.scrollTo({ left: row.scrollWidth, behavior: isStill() ? "auto" : "smooth" });
  }, [kinds]);

  // Al cerrarse un cobro, quien usa el teclado queda en los estantes: ahí empieza la venta que sigue.
  const hasCharge = charge !== null;
  const shelves = useRef<HTMLDivElement>(null);
  const wasCharging = useRef(false);
  useEffect(() => {
    if (wasCharging.current && !hasCharge) shelves.current?.querySelector("button")?.focus({ preventScroll: true });
    wasCharging.current = hasCharge;
  }, [hasCharge]);

  // El código cambió, o sacaron el stand: con ese ya no se puede nada. Un cobro que ya está en pantalla termina igual.
  if (error === "codigo" && !charge) return <ClosedBooth />;

  function escribir(nuevo: string) {
    setEscrito(nuevo);
    setBill((now) => withLoose(products, now, centsOf(nuevo)));
  }
  function sumar(id: string, good: Element | null) {
    if (addOne(products, bill, id) === bill) return setError("too_much");
    tick();
    hop(good, bag.current);
    setBill((now) => addOne(products, now, id));
  }
  function sacar(id: string) {
    tick();
    if (id === LOOSE) escribir("");
    else setBill((now) => takeOne(now, id));
  }
  function seguir() {
    setEscrito("");
    setTeclado(false);
    void dismiss();
  }
  /** Lo del menú se toca y el menú se guarda. El foco queda en su botón, que es adonde se vuelve. */
  const desdeElMenu = (hacer: () => void) => (event: MouseEvent<HTMLElement>) => {
    const menu = event.currentTarget.closest("details");
    menu?.removeAttribute("open");
    menu?.querySelector("summary")?.focus();
    hacer();
  };

  return (
    <div className="till">
      <BrowserTint day={PAINTS[paint]!} night={PAINTS[paint]!} />
      <FlatSky look={look} />
      <div className="lit" data-light="day">
        <div className="flat lit" data-world={look.theme} data-accent={look.accent} data-paint={paint}>
          <header className="till-sign">
            {stand.logoUrl && <img src={stand.logoUrl} alt="" referrerPolicy="no-referrer" />}
            <h1 data-dato style={{ "--name-size": `${nameSize(stand.name, SIGN)}px` } as CSSProperties}>
              {stand.name}
            </h1>
            <Pop className="scene-menu till-menu" label={t("cobros.caja.menu")} icon={<MenuIcon />}>
              <button type="button" className="boton boton-secundario" onClick={desdeElMenu(() => setVentas(true))}>
                {t("cobros.vendido.titulo")}
              </button>
              {products.length > 0 && (
                <button type="button" className="boton boton-secundario" onClick={desdeElMenu(() => (setTeclado(false), setCambiando(true)))}>
                  {t("cobros.mesa.cambiar")}
                </button>
              )}
              <a className="boton boton-secundario" href={`/stand/${encodeURIComponent(codigo)}`}>
                {t("cobros.caja.volver")}
              </a>
              <span className="till-menu-row">
                <SelectorIdioma />
                <BotonTema />
              </span>
            </Pop>
          </header>
          <i className="awning" />

          <div ref={shelves} className="till-wall">
            {teclado ? (
              <Teclado escrito={escrito} alEscribir={escribir} max={roomForLoose(products, bill)} alConfirmar={() => cents > 0 && void start(bill)} />
            ) : (
              <Mesa productos={products} cuenta={bill} cambiando={cambiando} alSumar={sumar} alAbrir={(producto) => (setError(null), setHoja(producto))} />
            )}
          </div>

          <div className="till-desk">
            <Lights />
            {isFirst || cambiando ? (
              <p className="till-ask">{t(cambiando ? "cobros.mesa.cambiando" : "cobros.mesa.primera")}</p>
            ) : (
              <>
                <div ref={bag} className="till-bag">
                  <Bag things={packed} take={{ label: (thing) => t("cobros.caja.sacar", { nombre: thing.name ?? t("cobros.suelto") }), onTake: sacar }}>
                    <p role="status">
                      {vacia ? (
                        <span className="till-hint">{t("cobros.caja.vacia")}</span>
                      ) : (
                        <>
                          <Price cents={cents} />
                          <small>{t("cobros.prueba")}</small>
                        </>
                      )}
                    </p>
                  </Bag>
                  {!vacia && (
                    <button type="button" className="till-empty" aria-label={t("cobros.caja.borrar")} onClick={() => (setBill(EMPTY_BILL), setEscrito(""))}>
                      <Icon name="close" />
                    </button>
                  )}
                </div>
                <button type="button" className="till-jar toca" aria-label={hoy} onClick={() => setVentas(true)}>
                  <Jar count={today.count} />
                  <b data-dato>{price(lang, today.cents)}</b>
                </button>
              </>
            )}
          </div>
          {hoja && (
            <HojaProducto
              producto={hoja}
              error={error}
              alGuardar={async (producto) => (await saveProduct(producto)) !== null}
              alSacar={async (id) => (await removeProduct(id)) !== null}
              alCerrar={() => {
                setHoja(null);
                setError(null);
              }}
            />
          )}
          {ventas && <HojaVentas codigo={codigo} caja={till} look={look} alCerrar={() => setVentas(false)} />}
        </div>
      </div>

      <footer className="till-front">
        {error && !hoja && !charge && (
          <p className="till-problem" role="alert">
            {tillProblem(t, error)}
          </p>
        )}
        {!till.open && <p className="till-problem">{t("cobros.error.closed")}</p>}
        {cambiando ? (
          <button type="button" className="boton boton-primario" onClick={() => setCambiando(false)}>
            {t("cobros.mesa.listo")}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="till-keys toca"
              aria-label={t(teclado ? "cobros.caja.mesa" : "cobros.caja.teclado")}
              onClick={() => {
                setEscrito(typedFrom(bill.looseCents));
                setTeclado(!teclado);
              }}
            >
              {teclado ? <Icon name="booths" /> : <span aria-hidden="true">123</span>}
            </button>
            <button type="button" className="boton boton-primario" disabled={vacia || busy || !till.open} aria-busy={busy} onClick={() => void start(bill)}>
              {busy ? t("cobros.caja.armando") : vacia ? t("cobros.entrada.cobrar") : t("cobros.caja.cobrar", { monto: price(lang, cents) })}
            </button>
          </>
        )}
      </footer>

      {charge && origen && (
        <CobroEnPantalla
          cobro={charge}
          origen={origen}
          caja={till}
          look={look}
          sinSenal={offline}
          error={error}
          alAnular={() => (offline || charge.phase === "paying" ? leave() : void dismiss())}
          alSeguir={seguir}
          alRepetir={() => void again()}
        />
      )}
    </div>
  );
}
