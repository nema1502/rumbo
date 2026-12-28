// La hoja de compartir del sistema, la que muestra las aplicaciones y los contactos de la persona. Se usa solo en un celular: algunas
// computadoras también la tienen, y ahí suma un paso.
export const hasShareSheet = (): boolean => "share" in navigator && matchMedia("(pointer: coarse)").matches;
