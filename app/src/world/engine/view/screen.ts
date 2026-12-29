// La pantalla: el programa que dibuja, su nitidez y el compás de los cuadros. Dibuja solo mientras la isla está a la vista.
import { Mesh, PCFShadowMap, Points, Sprite, WebGLRenderer, type Camera, type Material, type Object3D, type Scene } from "three";
import { QUALITY_LEVELS, type Quality } from "./quality.ts";

/** Los puntos que se dibujan como mucho, en toda la pantalla: en una pared 4K la diferencia no se ve, y se paga cuatro veces. */
const MAX_PIXELS = 3_700_000;

export class Screen {
  private readonly renderer: WebGLRenderer;
  private readonly onFrame: (elapsed: number) => void;
  private readonly sight: IntersectionObserver;
  private running = false;
  private visible = true;
  private request = 0;
  private lastFrame = 0;
  private frames = 0;
  private quality: Quality = QUALITY_LEVELS[0]!;
  private readonly ears = new AbortController();

  /** `onFrame` recibe cuántos segundos pasaron desde el cuadro anterior. `onLost` avisa que el equipo nos sacó la placa. */
  constructor(canvas: HTMLCanvasElement, onFrame: (elapsed: number) => void, onLost: () => void) {
    this.onFrame = onFrame;
    canvas.addEventListener("webglcontextlost", onLost, { signal: this.ears.signal });
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    // Las sombras se rehacen cuando toca, no en cada dibujo.
    this.renderer.shadowMap.autoUpdate = false;
    this.sight = new IntersectionObserver(([entry]) => {
      this.visible = entry?.isIntersecting ?? true;
      this.resume();
    });
    this.sight.observe(canvas);
  }

  get size(): { width: number; height: number } {
    const { clientWidth, clientHeight } = this.renderer.domElement;
    return { width: Math.max(1, clientWidth), height: Math.max(1, clientHeight) };
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.fit();
  }

  /** Toma el tamaño que tiene el lienzo en la página, con la nitidez que se pueda pagar. */
  fit(): void {
    const { width, height } = this.size;
    const affordable = Math.sqrt(MAX_PIXELS / (width * height));
    this.renderer.setPixelRatio(Math.min(this.quality.pixelRatio, window.devicePixelRatio, affordable));
    this.renderer.setSize(width, height, false);
  }

  /** Prepara los programas de la placa sin trabar la página. Sin esto, el primer cuadro tarda y la página se congela. */
  async warmUp(scene: Scene, camera: Camera): Promise<void> {
    await this.renderer.compileAsync(scene, camera);
  }

  /**
   * Dibuja un cuadro que no se ve, en un solo punto de la pantalla: la placa termina de preparar una forma recién la primera vez que
   * la dibuja. El cuadro que sigue lo tapa.
   */
  rehearse(scene: Scene, camera: Camera): void {
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(0, 0, 1, 1);
    this.renderer.render(scene, camera);
    this.renderer.setScissorTest(false);
  }

  render(scene: Scene, camera: Camera): void {
    this.renderer.shadowMap.needsUpdate = !this.running || this.frames % this.quality.shadowEvery === 0;
    this.frames++;
    this.renderer.render(scene, camera);
  }

  start(): void {
    this.running = true;
    this.resume();
  }

  /** Deja de correr. Con todo quieto se dibuja solo cuando algo cambia. */
  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.request);
    this.request = 0;
  }

  /** Suelta la placa y todo lo que se le mandó. */
  close(scene: Scene): void {
    this.stop();
    this.ears.abort();
    this.sight.disconnect();
    scene.traverse(free);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private resume(): void {
    if (!this.running || !this.visible || this.request !== 0) return;
    this.lastFrame = performance.now();
    this.request = requestAnimationFrame(this.frame);
  }

  private readonly frame = (now: number): void => {
    this.request = this.visible ? requestAnimationFrame(this.frame) : 0;
    const elapsed = Math.max(0, now - this.lastFrame) / 1000;
    this.lastFrame = now;
    if (elapsed > 0) this.onFrame(elapsed);
  };
}

function free(object: Object3D): void {
  if (!(object instanceof Mesh || object instanceof Points || object instanceof Sprite)) return;
  object.geometry.dispose();
  const materials: Material[] = Array.isArray(object.material) ? object.material : [object.material];
  for (const material of materials) {
    if ("map" in material && isTexture(material.map)) material.map.dispose();
    material.dispose();
  }
}

const isTexture = (value: unknown): value is { dispose(): void } => typeof value === "object" && value !== null && "dispose" in value;
