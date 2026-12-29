// Abrir una ventana (<dialog>). De lo demás se ocupa el navegador: el foco no se escapa, Escape la cierra, y al cerrarse vuelve a quien la
// abrió. Un Safari de antes del 15.4 no sabe, y pedírselo rompía la pantalla entera: ahí se abre igual, y eso mismo se hace acá. Cómo
// se ve en ese caso, en globals.css (data-plain).

export function openDialog(dialog: HTMLDialogElement | null): void {
  if (!dialog || dialog.hasAttribute("open")) return;
  if (typeof dialog.showModal === "function") return dialog.showModal();

  const opener = document.activeElement as HTMLElement | null;
  const close = () => {
    if (!dialog.hasAttribute("open")) return;
    document.removeEventListener("keydown", onKey, true);
    dialog.removeEventListener("submit", onSubmit);
    dialog.removeAttribute("open");
    dialog.dispatchEvent(new Event("close"));
    opener?.focus();
  };
  /**
   * Se la escucha antes que nadie: una ventana puede frenar sus teclas para que no lleguen a lo que quedó atrás (Modal.tsx), y el foco puede
   * haberse ido con un toque. Cierra esta ventana y nada más.
   */
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    close();
  };
  /** La cruz de una ventana es el botón de un <form method="dialog">: sin esto se mandaría, y recargaría la página. */
  const onSubmit = (event: Event) => {
    if ((event.target as Element).getAttribute("method") !== "dialog") return;
    event.preventDefault();
    close();
  };
  document.addEventListener("keydown", onKey, true);
  dialog.addEventListener("submit", onSubmit);
  dialog.close = close;
  dialog.setAttribute("data-plain", "");
  dialog.setAttribute("open", "");
  dialog.querySelector<HTMLElement>("button, a[href], input, textarea")?.focus();
}
