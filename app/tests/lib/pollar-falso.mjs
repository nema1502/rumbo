// Pollar, visto desde el servidor, sin red: contesta GET /v3/users con la forma de la API de verdad. Cada prueba dice
// quién es cada cuenta, o que no contesta. Cualquier otro pedido por la red es un error de la prueba.
const personas = [];
export const pollar = {
  /** null contesta; "corte", "500" o "roto" (algo que no es la respuesta de siempre). */
  falla: null,
  pedidos: 0,
  /** Una persona de la app de Pollar con esa cuenta de Stellar. */
  sumar({ clave, email, nombre = "Persona", apellido = "Prueba", providers = ["GOOGLE"], wallets }) {
    personas.push({
      id: `u-${personas.length + 1}`,
      first_name: nombre,
      last_name: apellido,
      email,
      avatar: "",
      providers,
      wallet_public_key: clave,
      wallets: wallets ?? [{ network: "STELLAR", public_key: clave }],
      last_login_at: null,
      created_at: "2026-12-01T00:00:00.000Z",
    });
  },
  /** Esa cuenta pasa a tener un correo probado. */
  confirmar(clave, email) {
    Object.assign(personas.find((p) => p.wallet_public_key === clave), { email, providers: ["EMAIL"] });
  },
};

process.env.POLLAR_SECRET_KEY = "sk_de_mentira";
globalThis.fetch = async (url, init) => {
  const { origin, pathname, searchParams } = new URL(url);
  if (origin !== "https://server.api.pollar.xyz" || pathname !== "/v3/users") throw new Error(`Una prueba salió a la red: ${url}`);
  if (init?.headers?.["x-pollar-api-key"] !== "sk_de_mentira") return new Response("{}", { status: 401 });
  pollar.pedidos++;
  if (pollar.falla === "corte") throw new TypeError("fetch failed");
  if (pollar.falla === "500") return new Response("{}", { status: 500 });
  if (pollar.falla === "roto") return Response.json({ success: true, content: null });
  // La búsqueda es por texto: trae también a quien tiene la clave en otro lado, o parecida.
  const q = searchParams.get("q");
  const items = personas.filter((p) => JSON.stringify(p).includes(q.slice(0, 20)));
  return Response.json({ content: { items, total: items.length, page: 1, limit: 10, totalPages: 1, stats: {} }, code: "USERS_LISTED", success: true });
};
