"use client";
// Poner algo en el estante, o cambiarlo: se ve cómo va a quedar mientras se escribe. El dibujo sale del nombre, y el precio se toca en
// el cartelito. Sin campos ni etiquetas.
import { useEffect, useRef, useState } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { centsOf, typedFrom, typedText } from "@/lib/cobros/monto.ts";
import { MAX_CHARGE_CENTS, PRODUCT_NAME_MAX, type Product } from "@/lib/cobros/reglas.ts";
import { Icon } from "@/world/icons.tsx";
import { Good } from "./goods/Good.tsx";
import { thingOf } from "./goods/things.ts";
import { Teclado } from "./Teclado.tsx";
import { tillProblem } from "./words.ts";

interface Props {
  /** Lo que se cambia. Sin `id` es algo nuevo, con el nombre que se tocó. */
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
  const thing = thingOf(nombre);

  useEffect(() => {
    hoja.current?.showModal();
    // Con el nombre ya elegido lo que falta es el precio: el teclado del celular no tiene que taparlo.
    if (producto.name) hoja.current?.focus();
    else campo.current?.focus();
  }, [producto.name]);

  /** Con close() el foco vuelve a lo que se había tocado. */
  function cerrar() {
    hoja.current?.close();
    alCerrar();
  }
  async function hacer(que: () => Promise<boolean>) {
    if (guardando) return;
    setGuardando(true);
    if (await que()) cerrar();
    else setGuardando(false);
  }
  const guardar = () => lista && void hacer(() => alGuardar({ ...(producto.id ? { id: producto.id } : {}), name: nombre, cents, tone: producto.tone }));

  return (
    <dialog ref={hoja} className="till-sheet" tabIndex={-1} data-light="day" aria-label={t(producto.id ? "cobros.mesa.cambiarUna" : "cobros.producto.pegar", { nombre })} onCancel={cerrar} onClick={(e) => e.target === hoja.current && cerrar()}>
      <div className="till-sheet-inside">
        <button type="button" className="round-button till-close" aria-label={t("cobros.producto.cerrar")} onClick={cerrar}>
          <Icon name="close" />
        </button>
        <div className="new-good">
          <Good key={thing} className="voltea" thing={thing} paint={producto.tone} />
          <label className="shelf-tag">
            <input
              ref={campo}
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
            <b aria-live="polite" data-dato>
              ${typedText(lang, escrito)}
            </b>
          </label>
        </div>
        {error && (
          <p className="till-problem" role="alert">
            {tillProblem(t, error)}
          </p>
        )}
        <Teclado escrito={escrito} alEscribir={setEscrito} max={MAX_CHARGE_CENTS} alConfirmar={guardar} />
        <div className="till-sheet-go">
          {producto.id && (
            <button type="button" className="boton boton-secundario" disabled={guardando} onClick={() => void hacer(() => alSacar(producto.id!))}>
              {t("cobros.producto.sacar")}
            </button>
          )}
          <button type="button" className="boton boton-primario" disabled={!lista || guardando} aria-busy={guardando} onClick={guardar}>
            {t(producto.id ? "cobros.producto.guardar" : "cobros.producto.pegar")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
