// La puerta al juego de /auspiciar: una moneda y tres palabras, al lado de lo que cada página ya tiene. Sin hooks: quien la pone sabe si
// este servidor tiene evento de práctica. En la credencial, que no lo sabe, va <GameDoorIfOpen>.
import type { T } from "@/i18n/index.ts";
import "./door.css";

export const GameDoor = ({ t }: { t: T }) => (
  <a className="game-door" href="/auspiciar">
    <i aria-hidden="true">1</i>
    <span>{t("auspiciar.puerta")}</span>
  </a>
);
