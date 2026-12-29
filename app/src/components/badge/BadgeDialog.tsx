"use client";
// La ventana de la insignia: la medalla enorme, en el cielo de su hora, y dónde se la ganó. De acá se la muestra, se la comprueba y se la
// lleva a su billetera. Llevársela no es un formulario: la medalla se da vuelta, y atrás hay un solo lugar donde pegar.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { tick } from "@/components/scene/camera.ts";
import { eventColors } from "@/components/scene/event-colors.ts";
import { useT } from "@/i18n/client.tsx";
import type { BadgeView } from "@/lib/insignia.ts";
import { openDialog } from "@/lib/open-dialog.ts";
import { Icon } from "@/world/icons.tsx";
import { askBadge, moveBadge } from "./ask.ts";
import { BurnActions } from "./BurnActions.tsx";
import { Coin } from "./Coin.tsx";
import { medalLabel, type BadgeFace } from "./face.ts";
import { flyFrom } from "./fly.ts";
import { InWallet } from "./InWallet.tsx";
import { DeepMedal, Medal, MedalBack } from "./Medal.tsx";
import { ShowIt } from "./ShowIt.tsx";
import { skyStyle } from "./sky.ts";
import { GET_WALLET_URL, addressIn, ends } from "./wallet-address.ts";

interface BadgeDialogProps {
  passId: string;
  accessKey: string;
  event: string;
  /** El día y la hora en que entró, ya escritos. */
  when: string;
  face: BadgeFace;
  badge: BadgeView;
  /** De dónde sale: el sello que se tocó. */
  from: DOMRect;
  onChange: (badge: BadgeView | null) => void;
  onClose: () => void;
}

export function BadgeDialog({ passId, accessKey, event, when, face, badge, from, onChange, onClose }: BadgeDialogProps) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const coin = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLInputElement>(null);
  const [isFlipped, setFlipped] = useState(false);
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState<"mala" | "red" | null>(null);
  const [isMoving, setMoving] = useState(false);
  const [isBurning, setBurning] = useState(false);
  const [burn, setBurn] = useState<"ask" | "done" | null>(null);
  const busy = isMoving || isBurning;
  const canBurn = badge.canBurn === true && !badge.wallet;
  const cancelBurn = () => {
    setBurn(null);
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLButtonElement>(".badge-delete")?.focus());
  };
  /** Desde dónde sale volando hacia la billetera, si se la llevó recién. */
  const [leftFrom, setLeftFrom] = useState<DOMRect | null>(null);
  const address = addressIn(text);

  useLayoutEffect(() => {
    openDialog(dialog.current);
    flyFrom(coin.current, from);
    // Se abre una sola vez
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const deleted = () => {
    setBurn("done");
    onChange(null);
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLButtonElement>(".badge-close")?.focus());
  };

  const write = (value: string) => {
    setText(value);
    // Entera y mal es otra cosa: mientras la escribe no se la corrige.
    setWrong(value.trim().length >= 56 && !addressIn(value) ? "mala" : null);
  };
  const paste = async () => {
    try {
      const value = await navigator.clipboard.readText();
      setText(value.trim().slice(0, 200));
      setWrong(addressIn(value) ? null : "mala");
    } catch {
      // El navegador no lo deja leer: que se escriba, o que se pegue con el dedo.
      slot.current?.focus();
    }
  };
  const move = async () => {
    if (!address || isMoving) return;
    setMoving(true);
    setWrong(null);
    const moved = await moveBadge(passId, accessKey, address);
    let after = moved.ok ? moved.badge : null;
    if (!moved.ok && moved.error === "moved") {
      const now = await askBadge(passId, accessKey);
      if (now.state === "ready" && now.badge.wallet) after = now.badge;
    }
    setMoving(false);
    if (!after) return setWrong(!moved.ok && moved.error === "wallet" ? "mala" : "red");
    tick([12, 60, 24]);
    setLeftFrom(coin.current?.getBoundingClientRect() ?? null);
    onChange(after);
  };

  const [front, small] = useMemo(() => [<DeepMedal key="deep" {...face} />, <Medal key="small" {...face} />], [face]);
  const label = medalLabel(t, face.number);
  const style = { ...eventColors(face.look), ...skyStyle(face.back) } as CSSProperties;
  const check = (
    <p className="badge-check">
      <a href={badge.checkUrl} target="_blank" rel="noopener noreferrer">
        {t("insignia.ventana.comprobar")}
      </a>
    </p>
  );
  return (
    <dialog ref={dialog} className="badge-window" style={style} data-step={badge.wallet ? "wallet" : isFlipped ? "back" : "front"} aria-labelledby="badge-title" onClose={onClose}
      onCancel={(e) => {
        if (busy || burn === "ask") e.preventDefault();
        if (!busy && burn === "ask") cancelBurn();
      }}
    >
      <header className="badge-head">
        <h2 id="badge-title">{t(burn === "ask" ? "insignia.borrar.abrir" : badge.wallet ? "insignia.lista.titulo" : "insignia.ventana.titulo")}</h2>
        <p data-dato>
          <span>{event}</span> <span>{when}</span>
        </p>
      </header>
      <button type="button" className="badge-close" aria-describedby={burn === "done" ? "badge-deleted" : undefined} disabled={busy} aria-label={t("pase.cerrar")} onClick={() => dialog.current?.close()}>
        <Icon name="close" />
      </button>
      {burn === "done" ? (
        <div className="badge-stage">
          <p id="badge-deleted" role="status" className="badge-earned">{t("insignia.borrar.lista")}</p>
        </div>
      ) : badge.wallet ? (
        <InWallet badge={badge} wallet={badge.wallet} medal={small} label={label} from={leftFrom} />
      ) : (
        <div className="badge-stage">
          <i className="badge-sky" />
          <Coin
            ref={coin}
            front={front}
            label={label}
            isFlipped={isFlipped}
            back={!burn && (
              <>
                <MedalBack look={face.look} />
                <div className="badge-slot">
                  {address ? (
                    <button type="button" className="badge-ends" aria-label={`${address}. ${t("insignia.llevar.otra")}`} disabled={isMoving} onClick={() => (write(""), requestAnimationFrame(() => slot.current?.focus()))}>
                      {ends(address).map((part, i) => (
                        <b key={i} data-dato>
                          {part}
                        </b>
                      ))}
                    </button>
                  ) : (
                    <>
                      <label htmlFor="badge-wallet">{t("insignia.llevar.titulo")}</label>
                      <input
                        ref={slot}
                        id="badge-wallet"
                        aria-label={t("insignia.llevar.direccion")}
                        aria-invalid={wrong === "mala" || undefined}
                        aria-describedby="badge-wrong"
                        placeholder="G…"
                        autoComplete="off"
                        autoCapitalize="characters"
                        autoCorrect="off"
                        spellCheck={false}
                        value={text}
                        onChange={(change) => write(change.target.value)}
                      />
                    </>
                  )}
                </div>
              </>
            )}
          />
        </div>
      )}
      {canBurn && burn === "ask" && (
        <BurnActions passId={passId} accessKey={accessKey} onCancel={cancelBurn} onBusy={setBurning} onChange={deleted} />
      )}
      {!badge.wallet && !isFlipped && !burn && (
        <footer key="front" className="badge-actions">
          <p className="badge-earned">{t("insignia.ventana.ganada")}</p>
          <ShowIt path={badge.path} title={t("insignia.ventana.estuve", { evento: event })} />
          {badge.canMove && (
            <button type="button" className="badge-round" aria-label={t("insignia.ventana.llevar")} title={t("insignia.ventana.llevar")} onClick={() => setFlipped(true)}>
              <Icon name="wallet" />
            </button>
          )}
          <div className="badge-links">
            {canBurn && (
              <button type="button" className="badge-delete" aria-label={t("insignia.borrar.abrir")} title={t("insignia.borrar.abrir")} onClick={() => setBurn("ask")}>
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
                </svg>
              </button>
            )}
            {check}
          </div>
          <p className="badge-small">
            <span>{t("insignia.lista.red")}</span> <span>{t("insignia.ventana.poap")}</span>
          </p>
        </footer>
      )}
      {!badge.wallet && isFlipped && (
        <footer key="back" className="badge-actions">
          <button type="button" className="badge-round" aria-label={t("insignia.llevar.volver")} disabled={isMoving} onClick={() => setFlipped(false)}>
            <Icon name="back" />
          </button>
          {address ? (
            <button type="button" className="boton boton-primario" disabled={isMoving} aria-busy={isMoving || undefined} onClick={() => void move()}>
              {t(isMoving ? "insignia.llevar.yendo" : "insignia.llevar.ir")}
            </button>
          ) : (
            <button type="button" className="boton boton-primario" onClick={() => void paste()}>
              {t("insignia.llevar.pegar")}
            </button>
          )}
          <p id="badge-wrong" className="badge-line" role="status" data-wrong={wrong ? "" : undefined}>
            {t(wrong ? `insignia.llevar.${wrong}` : "insignia.llevar.una")}
            {address && !wrong && ` ${t("insignia.llevar.queda")}`}
          </p>
          {/* Con una puesta no hace falta, pero guarda su lugar: la medalla no se corre */}
          <p className="badge-check" data-gone={address ? "" : undefined}>
            <a href={GET_WALLET_URL} target="_blank" rel="noopener noreferrer">
              {t("insignia.llevar.sin")}
            </a>
          </p>
        </footer>
      )}
      {badge.wallet && (
        <footer key="wallet" className="badge-actions">
          {check}
        </footer>
      )}
    </dialog>
  );
}
