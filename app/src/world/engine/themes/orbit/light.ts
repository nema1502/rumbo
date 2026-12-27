// La luz del espacio. Allá arriba siempre es de noche: el cielo no aclara nunca y las luces de la isla están siempre
// prendidas. Lo que cambia con la hora es el sol: sale y se pone en tonos cálidos, y de noche queda la luz de la luna.
import type { ThemeLight } from "../theme.ts";

export const light: ThemeLight = {
  skyCenter: ["#33265C", "#1C2F69", "#3F2356", "#262056", "#15224F"],
  skyEdge: ["#10132F", "#0B1331", "#130F2B", "#0C0E29", "#070D24"],
  skyGlow: [0.95, 0.85, 1, 1, 0.8],
  ambientSky: ["#EBDCF2", "#E4ECFF", "#E6D2F0", "#C9C4EE", "#B3C3F2"],
  // De abajo sube un resplandor violeta: sin él, la panza de roca se perdería en la noche.
  ambientGround: ["#6E58B0", "#6A63C0", "#70509E", "#5A4DA2", "#4C50A4"],
  ambientStrength: [1.2, 1.2, 1.2, 1.3, 1.4],
  sun: ["#FFD9B0", "#FFF5E2", "#FFB98A", "#DCC4E0", "#C2D4FF"],
  sunStrength: [2.2, 2.25, 2.3, 2, 1.85],
  sunFrom: [
    [-24, 16, 10],
    [-15, 25, 13],
    [22, 14, 11],
    [17, 19, 12],
    [11, 25, 14],
  ],
  night: [0.6, 0.4, 0.7, 0.92, 1],
};
