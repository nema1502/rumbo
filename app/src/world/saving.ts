// Lo que la pantalla de armar y el servidor se dicen al guardar una isla: hasta dónde llega un logo, y por qué algo no se
// pudo guardar, con un nombre que la pantalla sabe explicar. Lo leen los dos lados: acá no se importa nada del servidor.

/** Lo que puede pesar el logo de la bandera. El navegador lo achica antes de mandarlo. */
export const LOGO_MAX_BYTES = 40 * 1024;

/** Qué se hace una vez guardado un evento nuevo: publicarlo, seguir otro día, o afinar todos los detalles en el formulario. */
export type SaveNext = "publish" | "keep" | "details";

/** Por qué no se guardó, y la clave del texto que lo explica. El tope de eventos dice además cuándo se libera. */
export const SAVE_ERRORS = {
  // Lo que se eligió
  name: "kit.datos.errorNombre",
  place: "kit.datos.errorCiudad",
  venue: "mundo.guardar.venue",
  organizer: "kit.datos.errorOrganiza",
  date: "kit.datos.errorFecha",
  capacity: "kit.datos.errorCupo",
  logo: "mundo.guardar.logo",
  // Quién puede
  cuenta: "mundo.guardar.cuenta",
  clave: "kit.datos.errorClave",
  frenado: "kit.datos.errorFrenado",
  tope: "mundo.guardar.tope",
  ocupado: "panel.cuenta.ocupado",
  sesion: "kit.publicando.errorSesion",
  // El borrador ya no está como se abrió
  cambiado: "kit.armar.errorCambiado",
  publicando: "kit.armar.errorPublicando",
  preparadas: "kit.armar.errorPreparadas",
  general: "kit.armar.errorGeneral",
} as const;

export type SaveError = keyof typeof SAVE_ERRORS;
