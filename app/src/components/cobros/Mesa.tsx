"use client";
// La mesa del stand: cada cosa que vende es una pegatina, y tocarla la suma a la cuenta. La primera vez hay pegatinas para
// elegir, sin precio: se tocan y se les pone. Con menos cosas las pegatinas son más grandes.
import type { CSSProperties } from "react";
import { useT, useLang } from "@/i18n/client.tsx";
import { moneyText } from "@/lib/cobros/monto.ts";
import { MAX_PRODUCTS, nextTone, type Product } from "@/lib/cobros/reglas.ts";
import { qtyOf, type Bill } from "@/lib/cobros/cuenta.ts";
import { CaraPegatina, montoEscrito } from "./Papel.tsx";

interface Props {
  productos: readonly Product[];
  cuenta: Bill;
  cambiando: boolean;
  alSumar: (id: string) => void;
  /** Abre la hoja de una pegatina: la de ese producto, o una nueva con ese nombre. */
  alAbrir: (producto: Partial<Product> & { tone: number }) => void;
}

/** Cuántas ideas se muestran la primera vez, y hasta cuántas pegatinas se sigue invitando a sumar otra. */
const IDEAS = 8;
const POCAS = 4;

export function Mesa({ productos, cuenta, cambiando, alSumar, alAbrir }: Props) {
  const t = useT();
  const lang = useLang();
  const vacia = productos.length === 0;
  const usadas = new Set(productos.map((p) => p.name.toLowerCase()));
  // Cada hueco toma el color que le tocaría si se pegaran en orden: el que se toca queda de ese color.
  const huecos: { nombre: string; tono: number }[] = [];
  const tonos = productos.map((p) => p.tone);
  const proximo = () => (tonos.push(nextTone(tonos)), tonos.at(-1)!);
  const ideas = t("cobros.mesa.ideas").split(", ").filter((idea) => !usadas.has(idea.toLowerCase()));
  for (const nombre of ideas.slice(0, vacia ? IDEAS - 1 : Math.max(0, POCAS + 1 - productos.length))) huecos.push({ nombre, tono: proximo() });
  const conOtra = (productos.length < POCAS || cambiando) && productos.length < MAX_PRODUCTS;
  const columnas = productos.length > 6 ? 3 : 2;

  return (
    <div className={`mesa${vacia ? " mesa-vacia" : ""}${columnas === 3 ? " mesa-llena" : ""}${cambiando ? " mesa-cambiando" : ""}`}>
      <div className="mesa-pegatinas" style={{ "--filas": Math.ceil((productos.length + huecos.length + (conOtra ? 1 : 0)) / columnas) } as CSSProperties}>
        {productos.map((producto) => {
          const van = cambiando ? 0 : qtyOf(cuenta, producto.id);
          const precio = montoEscrito(t, lang, producto.cents);
          return (
            <button
              key={producto.id}
              type="button"
              className={`pegatina pegatina-boton${van > 0 ? " pegatina-va" : ""}`}
              data-tono={producto.tone}
              aria-label={cambiando ? t("cobros.mesa.cambiarUna", { nombre: producto.name }) : `${t("cobros.caja.sumar", { nombre: producto.name, monto: precio })}${van > 0 ? `. ${t("cobros.caja.van", { n: van })}` : ""}`}
              onClick={() => (cambiando ? alAbrir(producto) : alSumar(producto.id))}
            >
              <CaraPegatina nombre={producto.name} precio={moneyText(lang, producto.cents)} van={van} />
            </button>
          );
        })}
        {huecos.map(({ nombre, tono }) => (
          <button key={nombre} type="button" className="pegatina pegatina-boton pegatina-hueco" data-tono={tono} onClick={() => alAbrir({ name: nombre, tone: tono })}>
            <span className="pegatina-nombre">{nombre}</span>
          </button>
        ))}
        {conOtra && (
          <button type="button" className="pegatina pegatina-boton pegatina-hueco" data-tono={nextTone(tonos)} onClick={() => alAbrir({ tone: nextTone(tonos) })}>
            <span className="pegatina-nombre">{t("cobros.mesa.otra")}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
