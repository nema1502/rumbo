// De una escena a otra de esta misma página: de la credencial a votar, y de vuelta. La luz de la que viene sale del botón que se
// tocó. Sin cambiar la dirección: con un #ancla de por medio, Atrás no volvía a la credencial.
import { wave } from "@/components/scene/camera.ts";

const LANDING = "[tabindex='-1']";

export async function goTo(id: string, from: Element): Promise<void> {
  const scene = document.getElementById(id);
  if (!scene) return;
  await wave(() => scene.scrollIntoView(), from);
  // El foco va con la persona: el botón que tocó quedó en la otra escena.
  const landing = scene.matches(LANDING) ? scene : scene.querySelector<HTMLElement>(LANDING);
  landing?.focus({ preventScroll: true });
}
