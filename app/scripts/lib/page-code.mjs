/** Un valor escrito adentro del código que un guion corre en la página, sin que nada de lo que trae se lea como código. */
export const js = (value) => JSON.stringify(value).replace(/[<>\u2028\u2029]/g, (sign) => `\\u${sign.charCodeAt(0).toString(16).padStart(4, "0")}`);
