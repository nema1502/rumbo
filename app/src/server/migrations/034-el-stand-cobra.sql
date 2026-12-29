-- El stand cobra (src/server/cobros): lo que vende cada stand, la cuenta donde recibe los dólares de prueba y cada cobro.
-- Un evento cuyos stands no cobran no tiene ninguna fila acá, y todo sigue como siempre. Los montos van en centavos.

-- La cuenta de cada stand. SOLO RED DE PRUEBA: la guarda el servidor, como las de dev_accounts. Nace la primera vez que
-- hace falta; "ready" es que ya existe en la red y acepta el USDC. No se va en cascada con el stand: así ningún camino que lo
-- borre, tampoco una versión anterior de la app, se lleva la llave de una cuenta con plata (cobros/tablas.ts, removeUnlessSold).
CREATE TABLE IF NOT EXISTS stand_accounts (
  stand_id TEXT PRIMARY KEY REFERENCES stands(id),
  public_key TEXT NOT NULL UNIQUE,
  secret_key TEXT NOT NULL,
  ready INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- Lo que el stand tiene en la mesa: hasta doce, con nombre y precio.
CREATE TABLE IF NOT EXISTS stand_products (
  id TEXT PRIMARY KEY,
  stand_id TEXT NOT NULL REFERENCES stands(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cents INTEGER NOT NULL CHECK (cents > 0),
  -- De qué color es su pegatina: el mismo en la mesa del stand y en el celular de quien compra.
  tone INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS stand_products_stand ON stand_products(stand_id, sort_order);

-- Un cobro por fila. No se guarda quién compró: payer_mark es una marca que solo esa credencial puede volver a hacer, para
-- que esa persona, y nadie más, pueda volver a abrir su comprobante.
CREATE TABLE IF NOT EXISTS stand_charges (
  -- Lo que va en el QR (/pagar/<código>).
  code TEXT PRIMARY KEY,
  -- El que le puso el celular del stand: si se corta la señal y lo pide de nuevo, es el mismo cobro.
  client_id TEXT NOT NULL UNIQUE,
  stand_id TEXT NOT NULL REFERENCES stands(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  -- Lo que se lleva, con el nombre y el precio de ese momento.
  items_json TEXT NOT NULL,
  cents INTEGER NOT NULL CHECK (cents > 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paying', 'paid', 'cancelled')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  seen_at TEXT,
  payer_mark TEXT,
  -- La transacción ya firmada, anotada ANTES de mandarla: mientras no se sepa cómo terminó, nadie arma otra.
  tx_hash TEXT UNIQUE,
  tx_xdr TEXT,
  tx_built_at TEXT,
  tx_expires_at TEXT,
  paid_at TEXT,
  -- Un cobro que se está pagando, o ya pagado, siempre dice con qué transacción.
  CHECK (status NOT IN ('paying', 'paid') OR tx_hash IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS stand_charges_stand ON stand_charges(stand_id, status, paid_at);
CREATE INDEX IF NOT EXISTS stand_charges_event ON stand_charges(event_id, status);
