"use client";
// Los estantes del stand: cada cosa que vende, dibujada, con su cartelito. Tocarla la manda a la bolsa. La primera vez están de madera,
// sin pintar: se toca la que se vende y se le pone precio.
import type { CSSProperties } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { moneyText } from "@/lib/cobros/monto.ts";
import { MAX_PRODUCTS, nextTone, type Product } from "@/lib/cobros/reglas.ts";
import { qtyOf, type Bill } from "@/lib/cobros/cuenta.ts";
import { Icon } from "@/world/icons.tsx";
import { Good } from "./goods/Good.tsx";
import { thingOf } from "./goods/things.ts";
import { spokenMoney } from "./words.ts";

interface Props {
  productos: readonly Product[];
  cuenta: Bill;
  cambiando: boolean;
  /** El dibujo que se tocó sale volando a la bolsa. */
  alSumar: (id: string, good: Element | null) => void;
  /** Abre la hoja de una cosa: la de ese producto, o una nueva con ese nombre. */
  alAbrir: (producto: Partial<Product> & { tone: number }) => void;
}

/** Cuántas ideas hay la primera vez, y hasta cuántos lugares se sigue invitando a llenar. */
const IDEAS = 8;
const FEW = 4;

const columnsFor = (spots: number): number => (spots <= 4 ? 2 : spots <= 9 ? 3 : 4);

export function Mesa({ productos, cuenta, cambiando, alSumar, alAbrir }: Props) {
  const t = useT();
  const lang = useLang();
  const taken = new Set(productos.map((p) => p.name.toLowerCase()));
  // Cada lugar libre toma el color que le tocaría si se llenaran en orden: el que se toca queda de ese color.
  const tones = productos.map((p) => p.tone);
  const nextPaint = () => (tones.push(nextTone(tones)), tones.at(-1)!);
  const wanted = productos.length === 0 ? IDEAS : productos.length < FEW ? FEW - productos.length : 0;
  const ideas = t("cobros.mesa.ideas")
    .split(", ")
    .filter((idea) => !taken.has(idea.toLowerCase()))
    .slice(0, wanted)
    .map((name) => ({ name, tone: nextPaint() }));
  const hasOther = (ideas.length > 0 || cambiando) && productos.length < MAX_PRODUCTS;
  const spots = productos.length + ideas.length + (hasOther ? 1 : 0);
  const columns = columnsFor(spots);

  return (
    <ul className="shelves" data-tight={columns > 3 || undefined} style={{ "--columns": columns, "--rows": Math.ceil(spots / columns) } as CSSProperties}>
      {productos.map((product) => {
        const inBag = cambiando ? 0 : qtyOf(cuenta, product.id);
        const spoken = t("cobros.caja.sumar", { nombre: product.name, monto: spokenMoney(t, lang, product.cents) });
        return (
          <li key={product.id}>
            <button
              type="button"
              aria-label={cambiando ? t("cobros.mesa.cambiarUna", { nombre: product.name }) : `${spoken}${inBag > 0 ? `. ${t("cobros.caja.van", { n: inBag })}` : ""}`}
              onClick={(event) => (cambiando ? alAbrir(product) : alSumar(product.id, event.currentTarget.querySelector(".good")))}
            >
              <Good thing={thingOf(product.name)} paint={product.tone} />
              {cambiando && <Icon className="shelf-pencil" name="pencil" />}
              {inBag > 0 && (
                <span key={inBag} className="shelf-count" aria-hidden="true">
                  {inBag}
                </span>
              )}
              <span className="shelf-tag" data-dato>
                <span>{product.name}</span>
                <b>{moneyText(lang, product.cents)}</b>
              </span>
            </button>
          </li>
        );
      })}
      {ideas.map(({ name, tone }) => (
        <li key={name} data-free>
          <button type="button" onClick={() => alAbrir({ name, tone })}>
            <Good thing={thingOf(name)} paint={tone} />
            <span className="shelf-tag">{name}</span>
          </button>
        </li>
      ))}
      {hasOther && (
        <li data-free>
          <button type="button" onClick={() => alAbrir({ tone: nextTone(tones) })}>
            <Icon className="shelf-other" name="plus" />
            <span className="shelf-tag">{t("cobros.mesa.otra")}</span>
          </button>
        </li>
      )}
    </ul>
  );
}
