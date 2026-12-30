// Mandar una imagen o un video: con el menú del celular o, donde no lo hay, se guarda.

export const canSend = (file: File | undefined | null): file is File => Boolean(file) && typeof navigator.canShare === "function" && navigator.canShare({ files: [file!] });

function save(file: File): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Tiene que salir de un toque, y con el archivo ya hecho: un iPhone no comparte de otra manera. */
export function send(file: File): void {
  if (!canSend(file)) return save(file);
  // Si cierra el menú sin mandar nada no es un error
  void navigator.share({ files: [file] }).catch(() => undefined);
}
