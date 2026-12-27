// La luz de la isla en los cinco momentos: amanecer, mediodía, atardecer, anochecer y noche.
import type { ThemeLight } from "../theme.ts";

export const light: ThemeLight = {
  skyCenter: ["#FCF3E4", "#F7F2E8", "#FBDDC4", "#8E6A86", "#0B1626"],
  skyEdge: ["#F1DCC0", "#EFE7D6", "#EDAE93", "#5A4A74", "#101F35"],
  skyGlow: [0.9, 0, 1, 1, 1],
  ambientSky: ["#FFEBD6", "#FFFAF0", "#F2CBD6", "#C4B5D1", "#7F9CCB"],
  ambientGround: ["#A9B7A0", "#9FB7A4", "#9A93B8", "#726F8F", "#1B2C4A"],
  ambientStrength: [1.5, 1.6, 1.55, 1.63, 1.7],
  sun: ["#FFD6A3", "#FFF0D6", "#FFAE73", "#D5B5BE", "#9CBBEE"],
  sunStrength: [2.2, 2.3, 2.35, 1.7, 1.05],
  sunFrom: [
    [-25, 15, 9],
    [-13, 28, 13],
    [23, 12, 9],
    [16.5, 19.5, 11.5],
    [10, 27, 14],
  ],
  night: [0, 0, 0.18, 0.82, 1],
};
