"use client";
// Sumar algo a la mesa, o cambiarlo: se escribe arriba de la propia pegatina y el precio se toca. Sin campos ni etiquetas:
// lo que se ve es cómo va a quedar.
import { useEffect, useRef, useState } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { centsOf, typedFrom, typedText } from "@/lib/cobros/monto.ts";
import { MAX_CHARGE_CENTS, PRODUCT_NAME_MAX, type Product } from "@/lib/cobros/reglas.ts";
import { errorEscrito } from "./Papel.tsx";
import { Teclado } from "./Teclado.tsx";

interface Props {
  /** La pegatina que se cambia. Sin `id` es una nueva, con el nombre que se tocó. */
  producto: Partial<Product> & { tone: number };
  error: string | null;
  alGuardar: (producto: Omit<Product, "id"> & { id?: string }) => Promise<boolean>;
  alSacar: (id: string) => Promise<boolean>;
  alCerrar: () => void;
}

export function HojaProducto({ producto, error, alGuardar, alSacar, alCerrar }: Props) {
  const t = useT();
  const lang = useLang();
  const [nombre, setNombre] = useState(producto.name ?? "");
  const [escrito, setEscrito] = useState(typedFrom(producto.cents ?? 0));
  const [guardando, setGuardando] = useState(false);
  const hoja = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const cents = centsOf(escrito);
  const lista = nombre.trim() !== "" && cents > 0;

  useEffect(() => {
    hoja.current?.showModal();
    // Con el nombre ya elegido lo que falta es el precio: el teclado del celular no tiene que taparlo.
    if (producto.name) hoja.current?.focus();
    else campo.current?.focus();
  }, [producto.name]);

  async function hacer(que: () => Promise<boolean>) {
    if (guardando) return;
    setGuardando(true);
    if (await que()) alCerrar();
    else setGuardando(false);
  }
  const guardar = () => lista && void hacer(() => alGuardar({ ...(producto.id ? { id: producto.id } : {}), name: nombre, cents, tone: producto.tone }));

  return (
    <dialog ref={hoja} className="hoja hoja-producto" tabIndex={-1} aria-label={t(producto.id ? "cobros.mesa.cambiarUna" : "cobros.producto.pegar", { nombre })} onCancel={alCerrar} onClick={(e) => e.target === hoja.current && alCerrar()}>
      <div className="hoja-papel">
        <button type="button" className="hoja-cerrar" aria-label={t("cobros.producto.cerrar")} onClick={alCerrar}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <label className="pegatina pegatina-grande" data-tono={producto.tone}>
          <input
            ref={campo}
            className="pegatina-escribir"
            value={nombre}
            maxLength={PRODUCT_NAME_MAX}
            placeholder={t("cobros.producto.nombre")}
            aria-label={t("cobros.producto.nombre")}
            enterKeyHint="done"
            autoComplete="off"
            onChange={(e) => setNombre(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (lista) guardar();
              else e.currentTarget.blur();
            }}
          />
          <span className="pegatina-precio" aria-live="polite">
            {typedText(lang, escrito)} <small>{t("cobros.moneda")}</small>
          </span>
        </label>
        {error && (
          <p className="caja-error" role="alert">
            {errorEscrito(t, error)}
          </p>
        )}
        <Teclado escrito={escrito} alEscribir={setEscrito} max={MAX_CHARGE_CENTS} alConfirmar={guardar} />
        <button type="button" className="boton boton-primario caja-cobrar" disabled={!lista || guardando} aria-busy={guardando} onClick={guardar}>
          {t(producto.id ? "cobros.producto.guardar" : "cobros.producto.pegar")}
        </button>
        {producto.id && (
          <button type="button" className="enlace hoja-sacar" disabled={guardando} onClick={() => void hacer(() => alSacar(producto.id!))}>
            {t("cobros.producto.sacar")}
          </button>
        )}
      </div>
    </dialog>
  );
}
