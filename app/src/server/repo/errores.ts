// Los errores con los que se rechaza una lectura del escáner antes de guardarla: la credencial dada de baja, el clientId
// que ya es de otro registro y la hora que no existe.

export class RevokedPass extends Error {}

/**
 * El clientId ya está en un registro de otro pase, de otro evento o de otro beneficio. Con el mismo
 * clientId se reintenta lo mismo, nunca otra cosa: quien lo manda no recibe el registro ajeno.
 */
export class ClientIdTaken extends Error {
  readonly clientId: string;
  constructor(clientId: string) {
    super(`El clientId ${clientId} ya es de otro registro`);
    this.name = "ClientIdTaken";
    this.clientId = clientId;
  }
}

/**
 * La hora de una lectura no es una fecha que exista, o es de antes del año 2000: no entra al espejo. La forma la
 * mira primero el escáner (parseScanItems); esto es la última puerta, para cualquier otro camino que escriba.
 */
export class InvalidScannedAt extends Error {
  constructor(value: string) {
    super(`La hora de la lectura no es una fecha que exista: ${value.slice(0, 40)}`);
    this.name = "InvalidScannedAt";
  }
}
