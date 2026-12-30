"use client";
// El parlante de la pared: prende el sonido, o lo calla. Está en la barra de abajo; mientras no va a sonar nada, también al lado del reloj
// chico; en una esquina del día repetido, si nadie tocó la pantalla; y durante la medianoche, solo en una esquina cuando alguien mueve el
// ratón. La tecla M hace lo mismo.
import { useT } from "@/i18n/client.tsx";
import { Icon, type IconName } from "@/world/icons.tsx";
import { useIdle } from "./useQuietScreen.ts";
import { useSound, type SoundState } from "./useWallSound.ts";
import "./sound.css";

/** Lo que muestra: cómo está ahora. Y lo que dice: qué pasa si se lo toca. */
export const soundFace = (state: SoundState): { icon: IconName; label: string } =>
  state === "on" ? { icon: "sound", label: "mundo.vivo.callar" } : { icon: "muted", label: "mundo.vivo.sonido" };

/**
 * Nadie tocó la pantalla todavía: va escrito, porque sin un toque no va a sonar nada. `evenMuted`: también si alguien la calló. Al lado del
 * reloj sí, porque pudo ser otro día, y esa noche nadie se enteraría de que la pared está muda.
 */
export function SoundInvite({ evenMuted = false }: { evenMuted?: boolean }) {
  const t = useT();
  const { state, toggle } = useSound();
  if (state !== "waiting" && !(evenMuted && state === "muted")) return null;
  return (
    <button type="button" className="live-chip sound-invite" onClick={toggle}>
      <Icon name="sound" />
      {t("mundo.vivo.sonido")}
    </button>
  );
}

/** El de la línea del día. */
export function SoundInBar() {
  const t = useT();
  const { state, toggle } = useSound();
  if (state === "none") return null;
  const { icon, label } = soundFace(state);
  return (
    <button type="button" className="live-leave" onClick={toggle} aria-label={t(label)} title={t(label)} data-sound>
      <Icon name={icon} />
    </button>
  );
}

/** El de la esquina. Si todavía falta un toque espera a la vista, hasta que empiezan los últimos diez. */
export function SoundInCorner({ isEarly }: { isEarly: boolean }) {
  const t = useT();
  const { state, toggle } = useSound();
  const isIdle = useIdle();
  if (state === "none") return null;
  const { icon, label } = soundFace(state);
  const waits = isEarly && state === "waiting";
  return (
    <button type="button" className="sound-corner" onClick={toggle} aria-label={t(label)} data-hidden={(isIdle && !waits) || undefined}>
      <Icon name={waits ? "sound" : icon} />
      {waits && <span>{t(label)}</span>}
    </button>
  );
}
