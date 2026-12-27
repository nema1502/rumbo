"use client";
// La caja de un stand, a pantalla entera y para el pulgar: se tocan las cosas de la mesa, el número crece, "Cobrar", y el
// QR. Dos toques y diez segundos, con una fila adelante. Lo que habla con el servidor está en useCaja.ts.
import { useEffect, useState } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { EMPTY_BILL, addOne, billCents, isEmpty, roomForLoose, takeOne, withLoose } from "@/lib/cobros/cuenta.ts";
import { centsOf, moneyText, typedFrom } from "@/lib/cobros/monto.ts";
import type { Product } from "@/lib/cobros/reglas.ts";
import type { Till } from "@/server/cobros/caja.ts";
import { CobroEnPantalla } from "./CobroEnPantalla.tsx";
import { HojaProducto } from "./HojaProducto.tsx";
import { HojaVentas } from "./HojaVentas.tsx";
import { Mesa } from "./Mesa.tsx";
import { Monto, errorEscrito, montoEscrito, ventasEscritas } from "./Papel.tsx";
import { Teclado } from "./Teclado.tsx";
import { useCaja } from "./useCaja.ts";

export function Caja({ codigo, ficha, initial }: { codigo: string; ficha: string; initial: Till }) {
  const t = useT();
  const lang = useLang();
  const { till, bill, setBill, charge, busy, error, setError, offline, start, dismiss, leave, again, saveProduct, removeProduct } = useCaja(codigo, ficha, initial);
  const [origen, setOrigen] = useState("");
  const [teclado, setTeclado] = useState(false);
  const [escrito, setEscrito] = useState("");
  const [cambiando, setCambiando] = useState(false);
  const [hoja, setHoja] = useState<(Partial<Product> & { tone: number }) | null>(null);
  const [ventas, setVentas] = useState(false);
  // Al abrir, las pegatinas caen sobre la mesa. Una sola vez: al volver del teclado ya están puestas.
  const [llegando, setLlegando] = useState(true);
  useEffect(() => {
    setOrigen(window.location.origin);
    const timer = setTimeout(() => setLlegando(false), 900);
    return () => clearTimeout(timer);
  }, []);

  const { products, today } = till;
  const cents = billCents(products, bill);
  const vacia = isEmpty(bill);
  const hoy = today.count === 0 ? t("cobros.hoy.nada") : t("cobros.hoy", { ventas: ventasEscritas(t, today.count), monto: montoEscrito(t, lang, today.cents) });

  function escribir(nuevo: string) {
    setEscrito(nuevo);
    setBill((now) => withLoose(products, now, centsOf(nuevo)));
  }
  function limpiar() {
    setBill(EMPTY_BILL);
    setEscrito("");
  }
  function seguir() {
    setEscrito("");
    setTeclado(false);
    void dismiss();
  }

  return (
    <div className={`caja${llegando ? " caja-llega" : ""}`}>
      <header className="caja-cabeza">
        <a className="caja-volver" href={`/stand/${encodeURIComponent(codigo)}`} aria-label={t("cobros.caja.volver")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </a>
        <h1>{till.stand.name}</h1>
        {products.length > 0 && !teclado && (
          <button type="button" className="caja-cambiar" aria-pressed={cambiando} aria-label={t(cambiando ? "cobros.mesa.listo" : "cobros.mesa.cambiar")} onClick={() => setCambiando(!cambiando)}>
            {cambiando ? (
              t("cobros.mesa.listo")
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 20l1-4.5L16.5 4a1.8 1.8 0 0 1 2.6 0l.9.9a1.8 1.8 0 0 1 0 2.6L8.500 19z" />
              </svg>
            )}
          </button>
        )}
        {today.count + products.length > 0 && (
          <button type="button" className="caja-hoy" onClick={() => setVentas(true)}>
            {hoy}
          </button>
        )}
      </header>

      {products.length === 0 && !teclado ? (
        <p className="caja-primera">
          {t("cobros.mesa.primera")}
          <small>{t("cobros.mesa.primeraAyuda")}</small>
        </p>
      ) : (
        <div className="caja-cuenta">
          <div role="status">
            {/* El número cae cada vez que cambia: es la respuesta al toque. */}
            <div key={cents} className="caja-monto">
              <Monto t={t} lang={lang} cents={cents} />
            </div>
          </div>
          {!vacia && (
            <button type="button" className="caja-borrar" aria-label={t("cobros.caja.borrar")} onClick={limpiar}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          )}
          <ul className="caja-lineas">
            {vacia && !teclado && <li className="caja-pregunta">{t(cambiando ? "cobros.mesa.cambiando" : "cobros.caja.vacia")}</li>}
            {bill.lines.map(({ id, qty }) => {
              const nombre = products.find((p) => p.id === id)?.name ?? "";
              return (
                <li key={id}>
                  <button type="button" aria-label={t("cobros.caja.sacar", { nombre })} onClick={() => setBill((now) => takeOne(now, id))}>
                    {t("cobros.linea", { n: qty, nombre })}
                    <span aria-hidden="true">−</span>
                  </button>
                </li>
              );
            })}
            {bill.looseCents > 0 && !teclado && (
              <li>
                <button type="button" aria-label={t("cobros.caja.sacar", { nombre: t("cobros.suelto") })} onClick={() => escribir("")}>
                  {t("cobros.suelto")} {moneyText(lang, bill.looseCents)}
                  <span aria-hidden="true">−</span>
                </button>
              </li>
            )}
          </ul>
        </div>
      )}

      <div className="caja-mesa">
        {teclado ? (
          <Teclado escrito={escrito} alEscribir={escribir} max={roomForLoose(products, bill)} alConfirmar={() => cents > 0 && void start(bill)} />
        ) : (
          <Mesa productos={products} cuenta={bill} cambiando={cambiando} alSumar={(id) => setBill((now) => addOne(products, now, id))} alAbrir={(producto) => (setError(null), setHoja(producto))} />
        )}
      </div>

      <footer className="caja-pie">
        {error && !hoja && !charge && (
          <p className="caja-error" role="alert">
            {errorEscrito(t, error)}
          </p>
        )}
        {!till.open && <p className="caja-error">{t("cobros.error.closed")}</p>}
        <div className="caja-botones">
          <button
            type="button"
            className="caja-teclas"
            aria-label={t(teclado ? "cobros.caja.mesa" : "cobros.caja.teclado")}
            onClick={() => {
              setCambiando(false);
              setEscrito(typedFrom(bill.looseCents));
              setTeclado(!teclado);
            }}
          >
            {teclado ? (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 6a2 2 0 0 1 2-2h4v7H4zM14 4h4a2 2 0 0 1 2 2v5h-6zM4 14.500h6V20H6a2 2 0 0 1-2-2zM14 14.500h6V18a2 2 0 0 1-2 2h-4z" />
              </svg>
            ) : (
              <span aria-hidden="true">123</span>
            )}
          </button>
          <button type="button" className="boton boton-primario caja-cobrar" disabled={vacia || busy || !till.open} aria-busy={busy} onClick={() => void start(bill)}>
            {busy ? t("cobros.caja.armando") : vacia ? t("cobros.entrada.cobrar") : t("cobros.caja.cobrar", { monto: moneyText(lang, cents) })}
          </button>
        </div>
      </footer>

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
      {ventas && <HojaVentas codigo={codigo} caja={till} alCerrar={() => setVentas(false)} />}
      {charge && origen && (
        <CobroEnPantalla cobro={charge} origen={origen} timezone={till.event.timezone} hoy={hoy} sinSenal={offline} error={error} alAnular={() => (offline || charge.phase === "paying" ? leave() : void dismiss())} alSeguir={seguir} alRepetir={() => void again()} />
      )}
    </div>
  );
}
