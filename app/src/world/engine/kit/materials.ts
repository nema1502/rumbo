// Los materiales que comparten todos los lugares. Son pocos a propósito: cada uno es un programa más en la placa.
import {
  AddEquation,
  Color,
  CustomBlending,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OneFactor,
  SrcAlphaFactor,
  ZeroFactor,
} from "three";
import { Edge, EDGE_GLSL } from "./edge.ts";
import { ORANGE, SLATE } from "./palette.ts";
import { patchShader } from "./shader.ts";

/**
 * Luz que suma sin tapar lo de atrás: haces, brillos y faroles. El lienzo es transparente y atrás está el cielo de la
 * página: por eso suma color y no toca la transparencia. Con la suma de siempre, cada haz oscurecería el cielo.
 */
export const GLOW = {
  transparent: true,
  depthWrite: false,
  blending: CustomBlending,
  blendEquation: AddEquation,
  blendSrc: SrcAlphaFactor,
  blendDst: OneFactor,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: OneFactor,
} as const;

const WINDOW_LIT = new Color("#FFD27A");

/**
 * A las doce, entre la gente, el mundo es de negro y oro: de cada color queda solo lo claro y lo oscuro. Lo usan los juguetes y el piso, con
 * el mismo `uGilt`: en 0, que es siempre salvo esa noche, no cambia nada.
 */
export const GILT_GLSL = {
  common: "uniform float uGilt;",
  color: "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.33, 0.17) * dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)), uGilt);",
};

export class Materials {
  /** Lo de juguete: cada pieza con su color, más lo que lleve del color del evento. */
  readonly toy: MeshStandardMaterial;
  private dark: MeshStandardMaterial | null = null;
  /** Las ventanas: oscuras de día y con la luz prendida de noche. */
  readonly window = new MeshBasicMaterial({ color: SLATE });
  /** El color del evento, tal como lo recibe la placa: lo comparte todo lo que lo lleve. */
  readonly accent = { value: new Color(ORANGE) };
  /** 1 en la noche dorada de fin de año, y 0 en todas las demás: lo que es de luz se pone de oro. */
  readonly golden = { value: 0 };
  /** El contorno de luz de lo que está a contraluz. Fuera de la medianoche de fin de año está apagado. */
  readonly edge = new Edge();
  /** Cuánto se fueron los colores al negro y oro, de 0 a 1. */
  readonly gilt = { value: 0 };
  /** Cuánto queda de la luz de las ventanas aunque sea de noche, de 0 a 1. */
  windowShare = 1;
  private readonly windowDark = new Color(SLATE);

  constructor() {
    this.toy = this.painted(this.edge);
  }

  /**
   * Como lo de juguete, y siempre sin filo: el aro negro de la noche dorada, que a contraluz se vería de oro macizo. Se hace recién cuando
   * alguien lo pide.
   */
  get obsidian(): MeshStandardMaterial {
    return (this.dark ??= this.painted(new Edge()));
  }

  private painted(edge: Edge): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
    patchShader(material, {
      name: "rumbo-toy",
      uniforms: { uAccent: this.accent, uGilt: this.gilt, ...edge.uniforms },
      vertex: {
        common: "attribute float accent;\nuniform vec3 uAccent;",
        color_vertex: "vColor.rgb += uAccent * accent;",
      },
      fragment: { ...EDGE_GLSL, common: `${EDGE_GLSL.common}\n${GILT_GLSL.common}`, color_fragment: GILT_GLSL.color },
    });
    return material;
  }

  setAccent(color: string): void {
    this.accent.value.set(color);
  }

  /** `night` va de 0, de día, a 1. */
  setNight(night: number): void {
    this.window.color.copy(this.windowDark).lerp(WINDOW_LIT, night).multiplyScalar(this.windowShare);
  }
}
