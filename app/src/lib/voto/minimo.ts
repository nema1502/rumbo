// Cuánta gente tiene que haber en la lista para que se pueda votar: lo mismo para el panel y para el servidor.
// La prueba esconde de quién es cada voto, pero el resultado habla: si todas las personas eligen lo mismo, se sabe qué
// votó cada una. Con dos opciones parejas pasa 1 de cada 16 veces con cinco votos y 1 de cada 500 con diez. Con veinte
// queda en menos de 1 de cada 100 hasta para una opción que se lleva el 79 % de los votos.
// La cuenta entera: docs/paper, sección 5, y `node docs/paper/how-many.mjs`.

/** `desde` es lo menos que se acepta al abrir una votación. Las que ya estaban abiertas siguen con el suyo. */
export const MINIMO_ANOTADOS = {
  desde: 10,
  sugerido: 20,
  /** Los lugares del árbol del contrato. */
  hasta: 1024,
};
