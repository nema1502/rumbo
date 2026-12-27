-- La puerta de dos firmas de un evento y el pozo de quien auspicia (src/server/presencia). Un evento sin fila en
-- event_gates no tiene puerta, y todo sigue como siempre. Los números que valen están en la red: acá queda con qué
-- contratos se habla, qué celulares hay y qué lecturas faltan mandar.

-- El contrato de pozos de este servidor: uno por cuenta de puerta, activo y código. Es el que crea las puertas.
CREATE TABLE IF NOT EXISTS pool_contracts (
  operator TEXT NOT NULL,
  asset TEXT NOT NULL,
  pool_wasm TEXT NOT NULL,
  gate_wasm TEXT NOT NULL,
  contract_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (operator, asset, pool_wasm, gate_wasm)
);

-- Que haya fila es que quien organiza eligió la puerta. Los contratos llegan al publicar.
CREATE TABLE IF NOT EXISTS event_gates (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  contract_id TEXT UNIQUE,
  pool_contract TEXT,
  -- Cuándo deja de contar la puerta: queda fijo en su contrato, aunque el evento cambie de fecha.
  closes_at TEXT,
  -- Solo el evento de muestra: cualquier celular que abra la puerta cuenta, sin que nadie lo autorice.
  auto_authorize INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- Los contratos de credenciales que ya están sumados a su puerta.
CREATE TABLE IF NOT EXISTS gate_passes (
  contract_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS gate_passes_event ON gate_passes(event_id);

-- Uno por evento. La cuenta de quien auspicia es de prueba y la guarda el servidor. Los montos, en la unidad mínima
-- del activo. station y pool_id se anotan a medida que la red contesta: con pool_id, el pozo está abierto.
CREATE TABLE IF NOT EXISTS event_pools (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  sponsor_account TEXT NOT NULL,
  sponsor_secret TEXT NOT NULL,
  per_person INTEGER NOT NULL,
  max_people INTEGER NOT NULL,
  advance INTEGER NOT NULL,
  station INTEGER,
  open_tx TEXT,
  pool_id INTEGER,
  -- El último pago a quien organiza que mandó este servidor, para enlazarlo.
  paid_tx TEXT,
  created_at TEXT NOT NULL
);

-- Los celulares que leen en la puerta. Sin valid_from, espera que lo autoricen.
CREATE TABLE IF NOT EXISTS scanner_keys (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  scanner_id TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  valid_from TEXT,
  valid_until TEXT,
  tx_hash TEXT,
  PRIMARY KEY (event_id, public_key)
);

-- Las llaves de celular que se certificaron para cada credencial, para ponerles un tope.
CREATE TABLE IF NOT EXISTS phone_keys (
  pass_id TEXT NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (pass_id, public_key)
);

-- Las lecturas con las tres firmas. Van aparte de check_ins: que una no cuente no cambia en nada la entrada.
CREATE TABLE IF NOT EXISTS presences (
  client_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pass_id TEXT NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  scanner_key TEXT NOT NULL,
  -- Lo que pide record_many, ya comprobado.
  reading_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'counted', 'invalid')),
  -- Lo que contestó la puerta: 0 contó, 101 ya había contado.
  code INTEGER,
  tx_hash TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS presences_event ON presences(event_id, status, created_at);
