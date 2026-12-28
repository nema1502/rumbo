// Qué se lee en un nombre: de mujer, de varón, o nada seguro. Sirve solo para que el personaje no confunda (look.ts): si el nombre se
// lee claro, el pelo y la ropa lo acompañan. Si no, lleva lo que le queda a cualquiera.
//
// Sale del texto y nada más, con el final de cada palabra (name-endings.ts), ahí donde se dibuja: no se guarda, no se escribe y no se
// manda a ningún lado. Primero mira si empieza con un nombre o con un apellido (QUISPE MAMANI JUAN), y después de quién es ese nombre.
// Ante la duda no contesta: mejor neutro que errado. Medido contra los registros, lee bien a 95 de cada 100, duda con casi todos los
// demás y se equivoca con dos de cada mil.
import { GIVEN, KIND, SAMPLE_SURNAMES, WHOSE } from "./name-endings.ts";

export type Reading = "f" | "m" | "";

const tableOf = (endings: Readonly<Record<string, string>>): ReadonlyMap<string, string> =>
  new Map(Object.entries(endings).flatMap(([says, all]) => all.split(" ").map((ending) => [ending, says] as const)));
const [OWNERS, KINDS, KNOWN] = [tableOf(WHOSE), tableOf(KIND), tableOf(GIVEN)];
const SURNAMES = new Set(SAMPLE_SURNAMES.split(" "));

/** Lo que dice el final más largo que esté en la tabla. Ninguno tiene más de veinte letras. */
function lookUp(table: ReadonlyMap<string, string>, word = ""): string {
  for (let rest = `^${word.slice(-20)}`; rest; rest = rest.slice(1)) {
    const says = table.get(rest);
    if (says !== undefined) return says;
  }
  return "";
}
/** De quién es un nombre de pila. */
const ownerOf = (word?: string): Reading => lookUp(OWNERS, word) as Reading;
/** "a" si es un apellido, "p" si es un nombre de pila, o vacío si puede ser las dos cosas. */
const kindOf = (word = ""): string => (SURNAMES.has(word) ? "a" : lookUp(KINDS, word));

/** Los que van adelante. Sra. y Doña ya dicen de quién es, y Sr. y Don también. Los demás no: tampoco si sigue un nombre o un apellido. */
const TITLES = tableOf({ f: "sra srta dra profa dona seno", m: "sr don", "": "lic ing dr prof arq abg mgr msc sc phd ph univ" });
/** Una mesa, una cuenta, una pareja o Los del fondo: no es una persona. */
const NOT_ONE_PERSON = /[\d@_&]| (?:y|and) |^(?:el|l[ao]s?|equipo|team|grupo|mesa|curso|familia|pareja|club|colegio)\b/;
/** El número de orden de una lista, el (2) de dos que se llaman igual, y lo que sigue a de, del, de la o de los, que es apellido o devoción. */
const EXTRA = /^\d+\W*| \(\d+\)$| ?\b(?:del?(?: l[ao]s?)? [a-z]+|diez)\b/g;

/** Sin tildes, en minúsculas y con un solo espacio: se lee igual se escriba como se escriba. */
const plain = (name: string): string => name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

export function readName(name: string): Reading {
  const text = plain(name).replace(EXTRA, "");
  if (NOT_ONE_PERSON.test(text)) return "";
  const all: readonly string[] = text.match(/[a-z]+/g) ?? [];
  // Una letra suelta es una inicial, y no dice nada
  const whole = all.filter((word) => word.length > 1);
  let from = 0;
  for (let title; (title = TITLES.get(whole[from] ?? "-")) !== undefined; from++) if (title) return title as Reading;
  const words = whole.slice(from);
  const [first] = words;
  const last = words.at(-1);
  const [theirs, opens, closes] = [ownerOf(first), kindOf(first), kindOf(last)];
  // Uno de los que se saben enteros. Si además es un apellido y termina con un nombre (VERA JUAN), el suyo es el de atrás
  const known = KNOWN.get(first ?? "");
  if (known !== undefined && all[0] === first && !(words.length > 1 && opens === "a" && closes === "p")) return known as Reading;
  // Una sola palabra, si es un apellido, no dice de quién es, y después de un título o de una inicial casi siempre lo es (Dr. Paz, C. Laura).
  // Con la inicial detrás es el nombre: Laura M.
  if (words.length < 2) return opens === "a" || (all[0] !== first && opens !== "p") ? "" : theirs;
  // Va con el apellido adelante si empieza con uno, o si termina con un nombre y no se sabe qué es la primera palabra
  if (opens === "a" || (!opens && closes === "p")) {
    const given = words.find((word, i) => i > 0 && kindOf(word) === "p") ?? words[words.length > 2 ? 2 : 1];
    return kindOf(given) === "a" ? "" : ownerOf(given);
  }
  // Empieza con un nombre. Si la última palabra también puede ser uno, y de lo contrario, no se sabe cuál es el suyo. María y José van con cualquiera
  const against = closes === "a" || (opens && !closes) || /^(?:maria|jose)$/.test(last!) ? "" : ownerOf(last);
  return against && against !== theirs ? "" : theirs;
}
