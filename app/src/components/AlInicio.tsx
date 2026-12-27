"use client";
// Una pantalla que reemplaza a otra al mandar un formulario (la confirmación, "Ya tenés tu credencial", el borrador
// recién creado) heredaba el desplazamiento de la de antes y abría por la mitad, sin el título a la vista. Al llegar
// sube al principio y deja el foco en el título, para que lo lea el lector de pantalla.
import { useEffect } from "react";

export function AlInicio() {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    const titulo = document.querySelector<HTMLElement>("main h1");
    if (!titulo) return;
    titulo.tabIndex = -1;
    titulo.classList.add("a-la-vista");
    titulo.focus({ preventScroll: true });
  }, []);
  return null;
}
