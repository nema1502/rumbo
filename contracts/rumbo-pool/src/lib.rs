#![no_std]
//! The sponsorship pool: a sponsor deposits, and the contract pays for each person that a station counted. One contract for
//! all the pools, with no owner, no fee and no way to upgrade it. Nobody hands it a list of people: it reads the counter of a
//! station at the event's door, which it deploys itself so that it starts empty. Whoever organizes that door is always the
//! one who gets paid, and what is left always goes back to the sponsor. The cut-off is the door's: after that time the
//! counter does not move, so it does not matter when the pool is settled or closed.
//! The `///` comments are in Spanish on purpose: they travel inside the deployed WASM, and changing them would change its hash. README.md says the same in English.
use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    token::TokenClient, Address, BytesN, ContractExecutable, Env, IntoVal, Val,
};

#[cfg(test)]
mod test;

/// The station at the door, run by the organizer.
pub const DOOR: u32 = 0;
const DAY_LEDGERS: u32 = 17_280;
const TTL_THRESHOLD: u32 = 30 * DAY_LEDGERS;
const TTL_EXTEND_TO: u32 = 120 * DAY_LEDGERS;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    NextPool,
    /// Una puerta que desplegó este contrato.
    Gate(Address),
    Pool(u32),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Config {
    pub asset: Address,
    /// El código de las puertas que despliega.
    pub gate_wasm: BytesN<32>,
    /// El servidor que las crea y las opera.
    pub operator: Address,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Pool {
    pub sponsor: Address,
    pub organizer: Address,
    pub gate: Address,
    pub station: u32,
    pub per_person: i128,
    pub max_people: u32,
    /// Lo que quien organiza cobra seguro, a cuenta de las personas.
    pub advance: i128,
    pub closes_at: u64,
    pub people: u32,
    pub released: i128,
    pub refunded: i128,
    pub closed: bool,
}

/// Nunca se renumeran.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    NoPool = 201,
    InvalidTerms = 202,
    UnknownGate = 203,
    NothingToRelease = 204,
    TooEarly = 205,
    AlreadyClosed = 206,
    TransferFailed = 207,
    NotYourStation = 208,
}

#[contractevent]
pub struct PoolOpened {
    #[topic]
    pub id: u32,
    #[topic]
    pub gate: Address,
    pub station: u32,
    pub sponsor: Address,
    pub deposited: i128,
}

#[contractevent]
pub struct Released {
    #[topic]
    pub id: u32,
    #[topic]
    pub organizer: Address,
    pub people: u32,
    pub amount: i128,
}

#[contractevent]
pub struct PoolClosed {
    #[topic]
    pub id: u32,
    #[topic]
    pub sponsor: Address,
    pub people: u32,
    pub refunded: i128,
}

#[contracttype]
#[derive(Clone)]
pub struct Station {
    pub admin: Address,
    pub count: u32,
}

#[contracttype]
#[derive(Clone)]
pub struct GateConfig {
    pub organizer: Address,
    pub operator: Address,
    pub issuer: BytesN<32>,
    pub closes_at: u64,
    pub grace: u64,
}

/// Lo que el pozo lee de `rumbo-gate`.
#[contractclient(name = "GateClient")]
pub trait Gate {
    fn config(env: Env) -> GateConfig;
    fn station(env: Env, id: u32) -> Station;
}

#[contract]
pub struct RumboPool;

#[contractimpl]
impl RumboPool {
    pub fn __constructor(env: Env, asset: Address, gate_wasm: BytesN<32>, operator: Address) {
        let instance = env.storage().instance();
        instance.set(
            &DataKey::Config,
            &Config {
                asset,
                gate_wasm,
                operator,
            },
        );
        instance.set(&DataKey::NextPool, &1u32);
    }

    /// Despliega la puerta de un evento. Firma `operator`. Con la misma `salt` sale la misma dirección, así que
    /// repetir una llamada no crea dos.
    ///
    /// Mirar el código de una puerta ajena no alcanza: un contrato puede llenar su memoria con contadores y llaves
    /// inventados y después cambiar su propio código por el bueno. Desplegada desde acá, nace vacía.
    pub fn create_gate(
        env: Env,
        salt: BytesN<32>,
        organizer: Address,
        issuer: BytesN<32>,
        closes_at: u64,
        grace: u64,
    ) -> Address {
        let cfg = config(&env);
        cfg.operator.require_auth();
        let gate = env.deployer().with_current_contract(salt).deploy_contract(
            ContractExecutable::Wasm(cfg.gate_wasm),
            (organizer, cfg.operator, issuer, closes_at, grace),
        );
        keep(&env, &DataKey::Gate(gate.clone()), &());
        gate
    }

    /// Deposita `per_person * max_people` y paga el anticipo. Firma quien financia.
    ///
    /// Solo cuenta la puerta o un puesto propio: uno abierto por quien cobra, con otro nombre, sería lo mismo que
    /// su puerta sin que se note.
    #[allow(clippy::too_many_arguments)]
    pub fn open(
        env: Env,
        sponsor: Address,
        gate: Address,
        station: u32,
        per_person: i128,
        max_people: u32,
        advance: i128,
    ) -> Result<u32, Error> {
        sponsor.require_auth();
        let cfg = config(&env);
        let total = per_person
            .checked_mul(i128::from(max_people))
            .ok_or(Error::InvalidTerms)?;
        if per_person <= 0 || max_people == 0 || advance < 0 || advance > total {
            return Err(Error::InvalidTerms);
        }
        // A foreign one is never asked anything: it would answer whatever it wants.
        if !env.storage().persistent().has(&DataKey::Gate(gate.clone())) {
            return Err(Error::UnknownGate);
        }
        let gate_client = GateClient::new(&env, &gate);
        let gate_config = gate_client.config();
        if gate_config.closes_at <= env.ledger().timestamp() {
            return Err(Error::InvalidTerms);
        }
        if station != DOOR {
            match gate_client.try_station(&station) {
                Ok(Ok(found)) if found.admin == sponsor => {}
                _ => return Err(Error::NotYourStation),
            }
        }

        TokenClient::new(&env, &cfg.asset).transfer(
            &sponsor,
            env.current_contract_address(),
            &total,
        );
        let instance = env.storage().instance();
        let id: u32 = instance.get(&DataKey::NextPool).unwrap();
        instance.set(&DataKey::NextPool, &(id + 1));
        let mut pool = Pool {
            sponsor: sponsor.clone(),
            organizer: gate_config.organizer,
            gate: gate.clone(),
            station,
            per_person,
            max_people,
            advance,
            closes_at: gate_config.closes_at,
            people: 0,
            released: 0,
            refunded: 0,
            closed: false,
        };
        PoolOpened {
            id,
            gate,
            station,
            sponsor,
            deposited: total,
        }
        .publish(&env);
        if advance > 0 {
            release(&env, &cfg, id, &mut pool)?;
        }
        write_pool(&env, id, &pool);
        Ok(id)
    }

    /// Paga lo que falte por la gente contada hasta ahora. Lo puede llamar cualquiera.
    pub fn settle(env: Env, id: u32) -> Result<i128, Error> {
        let mut pool = read_pool(&env, id)?;
        count_people(&env, &mut pool);
        let paid = release(&env, &config(&env), id, &mut pool)?;
        if paid == 0 {
            return Err(Error::NothingToRelease);
        }
        write_pool(&env, id, &pool);
        Ok(paid)
    }

    /// Después del cierre de la puerta: devuelve lo que sobra y paga lo pendiente. Lo puede llamar cualquiera.
    pub fn close(env: Env, id: u32) -> Result<i128, Error> {
        let pool = read_pool(&env, id)?;
        if env.ledger().timestamp() <= pool.closes_at {
            return Err(Error::TooEarly);
        }
        finish(&env, id, pool)
    }

    /// Lo mismo, antes de la fecha: firma quien organiza, que es quien deja de cobrar.
    pub fn cancel(env: Env, id: u32) -> Result<i128, Error> {
        let pool = read_pool(&env, id)?;
        pool.organizer.require_auth();
        finish(&env, id, pool)
    }

    pub fn config(env: Env) -> Config {
        config(&env)
    }

    pub fn pool(env: Env, id: u32) -> Result<Pool, Error> {
        read_pool(&env, id)
    }
}

fn config(env: &Env) -> Config {
    env.storage().instance().get(&DataKey::Config).unwrap()
}

fn read_pool(env: &Env, id: u32) -> Result<Pool, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Pool(id))
        .ok_or(Error::NoPool)
}

fn write_pool(env: &Env, id: u32, pool: &Pool) {
    keep(env, &DataKey::Pool(id), pool);
}

fn keep<V: IntoVal<Env, Val>>(env: &Env, entry: &DataKey, value: &V) {
    let persistent = env.storage().persistent();
    persistent.set(entry, value);
    persistent.extend_ttl(entry, TTL_THRESHOLD, TTL_EXTEND_TO);
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

/// The count of the station, up to the maximum. A closed pool keeps the one it had.
fn count_people(env: &Env, pool: &mut Pool) {
    if !pool.closed {
        let station = GateClient::new(env, &pool.gate).station(&pool.station);
        pool.people = station.count.min(pool.max_people);
    }
}

fn earned(pool: &Pool) -> i128 {
    (pool.per_person * i128::from(pool.people)).max(pool.advance)
}

/// Pays the organizer what was earned, minus what was already paid.
fn release(env: &Env, cfg: &Config, id: u32, pool: &mut Pool) -> Result<i128, Error> {
    let amount = earned(pool) - pool.released;
    if amount == 0 {
        return Ok(0);
    }
    let token = TokenClient::new(env, &cfg.asset);
    match token.try_transfer(&env.current_contract_address(), &pool.organizer, &amount) {
        Ok(Ok(())) => {}
        _ => return Err(Error::TransferFailed),
    }
    pool.released += amount;
    Released {
        id,
        organizer: pool.organizer.clone(),
        people: pool.people,
        amount,
    }
    .publish(env);
    Ok(amount)
}

/// Freezes the count, returns what is left and pays what is due. If the organizer cannot receive, the refund goes out
/// all the same, and their part stays for another `settle`.
fn finish(env: &Env, id: u32, mut pool: Pool) -> Result<i128, Error> {
    if pool.closed {
        return Err(Error::AlreadyClosed);
    }
    let cfg = config(env);
    count_people(env, &mut pool);
    let refund = pool.per_person * i128::from(pool.max_people) - earned(&pool);
    if refund > 0 {
        TokenClient::new(env, &cfg.asset).transfer(
            &env.current_contract_address(),
            &pool.sponsor,
            &refund,
        );
    }
    pool.refunded = refund;
    pool.closed = true;
    let _ = release(env, &cfg, id, &mut pool);
    write_pool(env, id, &pool);
    PoolClosed {
        id,
        sponsor: pool.sponsor,
        people: pool.people,
        refunded: refund,
    }
    .publish(env);
    Ok(refund)
}
