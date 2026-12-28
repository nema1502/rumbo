// Todo lo que el video escribe de su cuenta, en los dos idiomas y en un solo lugar. Lo demás que se lee es de la app.
//
// Cinco palabras por escena, como mucho. Cada texto es una lista de renglones, y lo que va entre asteriscos lleva el color del
// acento. `tall` es el mismo texto partido para el video parado.
export const WORDS = {
  en: {
    signedUp: { wide: ["49 confirmed."], tall: ["49", "confirmed."] },
    came: { wide: ["35 came."], tall: ["35", "came."] },
    empty: { wide: ["Sponsors pay", "for *empty* *seats.*"], tall: ["Sponsors pay", "for *empty* *seats.*"] },
    build: { wide: ["Build", "your", "*event*"], tall: ["Build", "your *event*"] },
    game: { wide: ["Like", "a *game*"], tall: ["Like a *game*"] },
    scan: { wide: ["One scan."], tall: ["One scan."] },
    inside: { wide: ["*You’re* *in.*"], tall: ["*You’re* *in.*"] },
    once: { wide: ["Only", "once."], tall: ["Only once."] },
    contract: { wide: ["The contract", "on Stellar:", "no."], tall: ["The contract", "on Stellar:", "no."] },
    sponsor: { wide: ["The sponsor", "pays *per*", "*person*"], tall: ["The sponsor", "pays *per* *person*"] },
    replayed: "Replayed, invented names",
    vote: { wide: ["Vote", "in *secret*"], tall: ["Vote in *secret*"] },
    youWereThere: { wide: ["You", "were", "*there.*"], tall: ["You were", "*there.*"] },
    onStellar: { wide: ["On", "*Stellar.*"], tall: ["On *Stellar.*"] },
    day: { wide: ["The whole", "day, *again*"], tall: ["The whole", "day, *again*"] },
    check: { wide: ["Check it *yourself*"], tall: ["Check it", "*yourself*"] },
    whole: { wide: ["One QR. The whole *event.*"], tall: ["One QR.", "The whole *event.*"] },
    built: "Built on Stellar. Test money.",
  },
  es: {
    signedUp: { wide: ["Confirmaron 49."], tall: ["Confirmaron", "49."] },
    came: { wide: ["Fueron 35."], tall: ["Fueron", "35."] },
    empty: { wide: ["El auspicio paga", "*lugares* *vacíos.*"], tall: ["El auspicio paga", "*lugares* *vacíos.*"] },
    build: { wide: ["Armá", "tu", "*evento*"], tall: ["Armá", "tu *evento*"] },
    game: { wide: ["Como", "un *juego*"], tall: ["Como un *juego*"] },
    scan: { wide: ["Un escaneo"], tall: ["Un escaneo"] },
    inside: { wide: ["*y* *adentro.*"], tall: ["*y* *adentro.*"] },
    once: { wide: ["Una sola", "vez."], tall: ["Una sola vez."] },
    contract: { wide: ["El contrato", "en Stellar:", "no."], tall: ["El contrato", "en Stellar:", "no."] },
    sponsor: { wide: ["El auspicio", "paga *por*", "*persona*"], tall: ["El auspicio", "paga *por* *persona*"] },
    replayed: "Repetido, con nombres inventados",
    vote: { wide: ["Votá", "en *secreto*"], tall: ["Votá en *secreto*"] },
    youWereThere: { wide: ["*Estuviste.*"], tall: ["*Estuviste.*"] },
    onStellar: { wide: ["Quedó en", "*Stellar.*"], tall: ["Quedó en *Stellar.*"] },
    day: { wide: ["El día,", "*otra* *vez*"], tall: ["El día, *otra* *vez*"] },
    check: { wide: ["Comprobalo *vos*"], tall: ["Comprobalo", "*vos*"] },
    whole: { wide: ["Un QR. Todo el *evento.*"], tall: ["Un QR.", "Todo el *evento.*"] },
    built: "Hecho sobre Stellar. Plata de prueba.",
  },
};

/** La dirección, al final. */
export const ADDRESS = "rumbo-eventos.vercel.app";
