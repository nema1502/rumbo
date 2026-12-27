#![no_std]
//! The door of a Rumbo event: the `gate` of its `rumbo-pass` contracts.
//!
//! A presence counts only with three signatures: the event's (this phone key belongs to this account), the attendee's
//! phone, for that station, and the phone that read it, authorized by whoever runs the station. All three can be made
//! without a connection and sent later, many at a time. Someone without their phone goes through `admit`, with the
//! server's signature: they get in all the same, and they do not count.
//! What this does not prove is that each phone is a different person. Whoever runs a station decides whom to believe, and
//! that is why a sponsor can open their own.
//! The `///` comments are in Spanish on purpose: they travel inside the deployed WASM, and changing them would change its hash. README.md says the same in English.
use soroban_sdk::{
    address_payload::AddressPayload, contract, contractclient, contracterror, contractevent,
    contractimpl, contracttype, panic_with_error, Address, Bytes, BytesN, Env, Vec,
};

mod messages;
#[cfg(test)]
mod test;

/// The station that marks the entry in `rumbo-pass`. The others only count.
pub const DOOR: u32 = 0;
/// How many seconds the phone's QR lasts. The same as `WINDOW_SECONDS` in the app.
pub const WINDOW_SECONDS: u64 = 20;
/// How far ahead the clock of the reading phone can be.
pub const CLOCK_AHEAD: u64 = 600;
/// The furthest away that a door can close. A pool returns nothing before that time: without this limit, a date in
/// milliseconds would lock the money for thousands of years.
pub const MAX_OPEN_SECONDS: u64 = 366 * 86_400;
/// The longest grace. Without this limit, removing the key of a phone could be useless.
pub const MAX_GRACE_SECONDS: u64 = 7 * 86_400;
const DAY_LEDGERS: u32 = 17_280;
const TTL_THRESHOLD: u32 = 30 * DAY_LEDGERS;
const TTL_EXTEND_TO: u32 = 120 * DAY_LEDGERS;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    NextStation,
    Pass(Address),
    Station(u32),
    Key(u32, BytesN<32>),
    Seen(u32, Address),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Config {
    /// Administra la puerta y cobra los pozos.
    pub organizer: Address,
    /// El servidor: suma pases, deja entrar con una sola firma y canjea.
    pub operator: Address,
    /// La llave Ed25519 con que el evento certifica las de los celulares.
    pub issuer: BytesN<32>,
    /// Desde esta hora de la red ninguna presencia entra más: los contadores quedan fijos.
    pub closes_at: u64,
    /// Cuánto después de vencida una llave se aceptan sus lecturas viejas, en segundos.
    pub grace: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Station {
    pub admin: Address,
    pub count: u32,
}

/// Desde y hasta qué hora de lectura vale la llave de un celular en un puesto.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct KeyTerm {
    pub from: u64,
    pub until: u64,
}

/// Una lectura firmada por los dos celulares.
#[contracttype]
#[derive(Clone)]
pub struct Read {
    pub pass: Address,
    pub attendee: Address,
    pub phone: BytesN<32>,
    pub cert_sig: BytesN<64>,
    pub window: u32,
    pub phone_sig: BytesN<64>,
    pub station: u32,
    pub scanner: BytesN<32>,
    pub at: u64,
    pub scanner_sig: BytesN<64>,
}

/// Una entrada con una sola firma, la del servidor.
#[contracttype]
#[derive(Clone)]
pub struct Admission {
    pub pass: Address,
    pub attendee: Address,
}

/// Del 1 al 15, los mismos números que `rumbo-pass`: lo que el pase rechaza llega con su código de siempre.
/// Los propios empiezan en 100. Nunca se renumeran.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    NoPass = 1,
    AlreadyCheckedIn = 4,
    NotCheckedIn = 5,
    AlreadyRedeemed = 6,
    NoSuchBenefit = 7,
    PassRefused = 100,
    AlreadySeen = 101,
    UnknownKey = 102,
    KeyNotValidYet = 103,
    KeyExpired = 104,
    ClockAhead = 105,
    WindowMismatch = 106,
    UnknownPass = 107,
    NoStation = 108,
    InvalidTerm = 109,
    UnsupportedAccount = 110,
    LateRead = 111,
    GateClosed = 112,
}

#[contractevent]
pub struct Presence {
    #[topic]
    pub station: u32,
    #[topic]
    pub attendee: Address,
    pub scanner: BytesN<32>,
    pub at: u64,
    pub count: u32,
}

#[contractevent]
pub struct KeySet {
    #[topic]
    pub station: u32,
    pub key: BytesN<32>,
    pub from: u64,
    pub until: u64,
}

#[contracttype]
#[derive(Clone)]
pub struct PassStatus {
    pub has_pass: bool,
    pub number: u32,
    pub checked_in: bool,
    pub redeemed: Vec<u32>,
}

/// Lo que la puerta usa de `rumbo-pass`.
#[contractclient(name = "PassClient")]
pub trait PassContract {
    fn check_in(env: Env, attendee: Address, by: Address) -> Result<u32, Error>;
    fn redeem(env: Env, attendee: Address, benefit: u32) -> Result<(), Error>;
    fn status(env: Env, who: Address) -> PassStatus;
}

#[contract]
pub struct RumboGate;

#[contractimpl]
impl RumboGate {
    /// Nombrar a `operator` no pide su firma: hasta que suma un pase con `add_pass`, acá no se cuenta a nadie.
    /// Un pozo solo acepta las puertas que despliega su contrato (`create_gate` en `rumbo-pool`).
    pub fn __constructor(
        env: Env,
        organizer: Address,
        operator: Address,
        issuer: BytesN<32>,
        closes_at: u64,
        grace: u64,
    ) {
        let now = env.ledger().timestamp();
        if closes_at <= now || closes_at - now > MAX_OPEN_SECONDS || grace > MAX_GRACE_SECONDS {
            panic_with_error!(&env, Error::InvalidTerm);
        }
        write_station(
            &env,
            DOOR,
            &Station {
                admin: organizer.clone(),
                count: 0,
            },
        );
        let instance = env.storage().instance();
        instance.set(&DataKey::NextStation, &(DOOR + 1));
        instance.set(
            &DataKey::Config,
            &Config {
                organizer,
                operator,
                issuer,
                closes_at,
                grace,
            },
        );
    }

    /// Suma un `rumbo-pass` del evento. Firma `operator`. No se puede sacar.
    pub fn add_pass(env: Env, pass: Address) {
        config(&env).operator.require_auth();
        env.storage().instance().set(&DataKey::Pass(pass), &());
    }

    /// Abre un puesto propio. Lo puede llamar cualquiera, sin permiso de quien organiza.
    pub fn open_station(env: Env, admin: Address) -> u32 {
        admin.require_auth();
        let instance = env.storage().instance();
        let id: u32 = instance.get(&DataKey::NextStation).unwrap();
        instance.set(&DataKey::NextStation, &(id + 1));
        write_station(&env, id, &Station { admin, count: 0 });
        id
    }

    /// Da de alta la llave de un celular, o le cambia las horas. Firma quien administra el puesto.
    /// `from` puede ser anterior a ahora: sirve para el celular que se autorizó tarde. Lo ya leído no se puede
    /// anular: `until` nunca queda antes de ahora, y `from` solo se mueve hacia atrás. Para sacar un celular,
    /// `until` = ahora.
    pub fn set_key(
        env: Env,
        station: u32,
        key: BytesN<32>,
        from: u64,
        until: u64,
    ) -> Result<(), Error> {
        read_station(&env, station)?.admin.require_auth();
        if from > until || until < env.ledger().timestamp() {
            return Err(Error::InvalidTerm);
        }
        let entry = DataKey::Key(station, key.clone());
        let persistent = env.storage().persistent();
        let from = match persistent.get::<_, KeyTerm>(&entry) {
            Some(previous) => from.min(previous.from),
            None => from,
        };
        persistent.set(&entry, &KeyTerm { from, until });
        persistent.extend_ttl(&entry, TTL_THRESHOLD, TTL_EXTEND_TO);
        KeySet {
            station,
            key,
            from,
            until,
        }
        .publish(&env);
        Ok(())
    }

    /// Una presencia, estricta: si algo no cierra, falla la transacción. No pide autorización: valen las firmas.
    /// Devuelve cuánta gente lleva contada el puesto.
    pub fn record(env: Env, read: Read) -> Result<u32, Error> {
        record_one(&env, &config(&env), &read)
    }

    /// Lo mismo de a muchas. Un código por lectura, 0 si contó. Una rechazada no frena a las demás, salvo que
    /// una firma sea falsa: eso corta la transacción entera, y hay que mandarlas de a una para encontrarla.
    pub fn record_many(env: Env, reads: Vec<Read>) -> Vec<u32> {
        let cfg = config(&env);
        let mut codes = Vec::new(&env);
        for read in reads.iter() {
            codes.push_back(code(record_one(&env, &cfg, &read)));
        }
        codes
    }

    /// La entrada con una sola firma, la de `operator`: QR impreso, búsqueda por nombre, celular sin autorizar.
    /// Marca la entrada en el pase y no suma en ningún puesto. Un código por persona, 0 si entró.
    pub fn admit(env: Env, entries: Vec<Admission>) -> Vec<u32> {
        config(&env).operator.require_auth();
        let gate = env.current_contract_address();
        let mut codes = Vec::new(&env);
        for entry in entries.iter() {
            let result = PassClient::new(&env, &entry.pass).try_check_in(&entry.attendee, &gate);
            codes.push_back(match result {
                Ok(Ok(_)) => 0,
                Err(Ok(error)) => error as u32,
                _ => Error::PassRefused as u32,
            });
        }
        codes
    }

    /// El canje de siempre. Firma `operator`.
    pub fn redeem(env: Env, pass: Address, attendee: Address, benefit: u32) -> Result<(), Error> {
        config(&env).operator.require_auth();
        match PassClient::new(&env, &pass).try_redeem(&attendee, &benefit) {
            Ok(Ok(_)) => Ok(()),
            Err(Ok(error)) => Err(error),
            _ => Err(Error::PassRefused),
        }
    }

    pub fn config(env: Env) -> Config {
        config(&env)
    }

    pub fn station(env: Env, id: u32) -> Result<Station, Error> {
        read_station(&env, id)
    }

    /// Desde y hasta cuándo vale una llave en un puesto.
    pub fn key(env: Env, station: u32, key: BytesN<32>) -> Option<KeyTerm> {
        env.storage().persistent().get(&DataKey::Key(station, key))
    }

    /// A qué hora se leyó a esa cuenta en ese puesto, si contó.
    pub fn presence(env: Env, station: u32, attendee: Address) -> Option<u64> {
        env.storage()
            .persistent()
            .get(&DataKey::Seen(station, attendee))
    }
}

fn config(env: &Env) -> Config {
    env.storage().instance().get(&DataKey::Config).unwrap()
}

fn read_station(env: &Env, id: u32) -> Result<Station, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Station(id))
        .ok_or(Error::NoStation)
}

fn write_station(env: &Env, id: u32, station: &Station) {
    let entry = DataKey::Station(id);
    env.storage().persistent().set(&entry, station);
    env.storage()
        .persistent()
        .extend_ttl(&entry, TTL_THRESHOLD, TTL_EXTEND_TO);
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn code(result: Result<u32, Error>) -> u32 {
    match result {
        Ok(_) => 0,
        Err(error) => error as u32,
    }
}

/// The 32 bytes of the key of a `G...` account. An account that is a contract does not sign with Ed25519.
fn account_key(account: &Address) -> Result<BytesN<32>, Error> {
    match account.to_payload() {
        Some(AddressPayload::AccountIdPublicKeyEd25519(key)) => Ok(key),
        _ => Err(Error::UnsupportedAccount),
    }
}

/// From cheap to expensive: first, what can be known without checking signatures.
fn record_one(env: &Env, cfg: &Config, read: &Read) -> Result<u32, Error> {
    let now = env.ledger().timestamp();
    if now > cfg.closes_at {
        return Err(Error::GateClosed);
    }
    let persistent = env.storage().persistent();
    let seen = DataKey::Seen(read.station, read.attendee.clone());
    if persistent.has(&seen) {
        return Err(Error::AlreadySeen);
    }
    let mut station = read_station(env, read.station)?;
    let term: KeyTerm = persistent
        .get(&DataKey::Key(read.station, read.scanner.clone()))
        .ok_or(Error::UnknownKey)?;
    if read.at < term.from {
        return Err(Error::KeyNotValidYet);
    }
    if read.at > term.until {
        return Err(Error::KeyExpired);
    }
    // The phone writes the time of the reading: after the grace, nobody is believed.
    if now > term.until.saturating_add(cfg.grace) {
        return Err(Error::LateRead);
    }
    if read.at > now + CLOCK_AHEAD {
        return Err(Error::ClockAhead);
    }
    if (read.at / WINDOW_SECONDS).abs_diff(u64::from(read.window)) > 1 {
        return Err(Error::WindowMismatch);
    }
    if !env
        .storage()
        .instance()
        .has(&DataKey::Pass(read.pass.clone()))
    {
        return Err(Error::UnknownPass);
    }
    verify_signatures(env, cfg, read)?;

    let pass = PassClient::new(env, &read.pass);
    if read.station == DOOR {
        // If they had come in with a single signature, now they count with two.
        match pass.try_check_in(&read.attendee, &env.current_contract_address()) {
            Ok(Ok(_)) | Err(Ok(Error::AlreadyCheckedIn)) => {}
            Err(Ok(error)) => return Err(error),
            _ => return Err(Error::PassRefused),
        }
    } else {
        match pass.try_status(&read.attendee) {
            Ok(Ok(status)) if status.has_pass => {}
            Ok(Ok(_)) => return Err(Error::NoPass),
            _ => return Err(Error::PassRefused),
        }
    }

    persistent.set(&seen, &read.at);
    persistent.extend_ttl(&seen, TTL_THRESHOLD, TTL_EXTEND_TO);
    station.count += 1;
    write_station(env, read.station, &station);
    Presence {
        station: read.station,
        attendee: read.attendee.clone(),
        scanner: read.scanner.clone(),
        at: read.at,
        count: station.count,
    }
    .publish(env);
    Ok(station.count)
}

/// A signature that does not match stops the transaction (`Error(Crypto, InvalidInput)`): the network does not let us catch it.
fn verify_signatures(env: &Env, cfg: &Config, read: &Read) -> Result<(), Error> {
    let account = account_key(&read.attendee)?;
    let crypto = env.crypto();
    let certificate = messages::certificate(env, &account, &read.pass, &read.phone);
    crypto.ed25519_verify(&cfg.issuer, &certificate, &read.cert_sig);
    let here = messages::here(env, &account, read.station, read.window);
    crypto.ed25519_verify(&read.phone, &here, &read.phone_sig);
    let reading = messages::reading(
        env,
        read.station,
        &account,
        &read.pass,
        &read.phone,
        read.window,
        read.at,
    );
    crypto.ed25519_verify(&read.scanner, &reading, &read.scanner_sig);
    Ok(())
}

/// The 32 bytes of a contract.
pub(crate) fn contract_hash(contract: &Address) -> Option<BytesN<32>> {
    match contract.to_payload() {
        Some(AddressPayload::ContractIdHash(hash)) => Some(hash),
        _ => None,
    }
}

pub(crate) fn append_contract(message: &mut Bytes, contract: &Address) {
    if let Some(hash) = contract_hash(contract) {
        message.append(hash.as_ref());
    }
}
