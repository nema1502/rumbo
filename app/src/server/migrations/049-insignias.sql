-- La insignia de haber estado (contracts/rumbo-badge). Quién la tiene lo dice el contrato: esto es para mostrarla sin preguntarle a la red
-- cada vez. Sin estas tablas no hay insignias, y lo demás anda igual.

-- El contrato de las insignias, uno por cada contrato de credenciales. `wasm`: con qué código se creó.
CREATE TABLE IF NOT EXISTS badge_contracts (
  contract_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pass_contract TEXT NOT NULL,
  wasm TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (pass_contract, wasm)
);

-- La de cada credencial. No guarda ningún nombre: solo la billetera a donde la llevó, que ya es pública.
CREATE TABLE IF NOT EXISTS badges (
  pass_id TEXT PRIMARY KEY REFERENCES passes(id) ON DELETE CASCADE,
  contract_id TEXT NOT NULL REFERENCES badge_contracts(contract_id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  -- La transacción que la dio. Nula si la mandó otra persona: la puede pedir cualquiera.
  tx_hash TEXT,
  wallet TEXT,
  wallet_tx TEXT,
  moved_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (contract_id, number)
);
