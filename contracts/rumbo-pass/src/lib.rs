#![no_std]
//! The pass of a Rumbo event.
//!
//! Each event deploys its own contract, with its settings fixed: who organizes
//! it, the Rumbo account that receives the fee, the gate account (the
//! volunteers' scanner), the asset it charges in, the price (0 if the event is
//! free), the fee in basis points, the capacity, and how many benefits can be
//! redeemed (benefit 0 is the lunch).
//!
//! What the network guarantees without trusting Rumbo:
//!
//! - one pass per account, and never more than the capacity;
//! - on a purchase, the money goes from the buyer to the organizer, and the fee
//!   to Rumbo, in the same invocation: the contract never holds a balance;
//! - people check in once, and each benefit is redeemed once per pass;
//! - only the gate account marks an entry, never the attendee: so `attendees()` is
//!   the list of who really came through the door, in order.
//!
//! On the chain there are accounts, benefit numbers and marks of use. Names,
//! emails and anything personal stay in the database of the app.
//! The `///` comments are in Spanish on purpose: they travel inside the deployed WASM, and changing them would change its hash. README.md says the same in English.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, Address, Env, Vec,
};

#[cfg(test)]
mod test;

/// Ledgers per day, at one every five seconds.
pub const DAY_LEDGERS: u32 = 17_280;
/// When an entry has less than 30 days left to live, it is extended to 120.
/// Each sale, check-in and redemption does it with what it touches. `extend_ttl`
/// does it on request, for passes that go months without moving.
pub const TTL_THRESHOLD: u32 = 30 * DAY_LEDGERS;
pub const TTL_EXTEND_TO: u32 = 120 * DAY_LEDGERS;

/// The list of people who checked in lives in a single storage entry, and an
/// entry has a maximum size. A thousand accounts fit with room to spare. More
/// than that would need another way to store them.
pub const MAX_CAPACITY: u32 = 1_000;
/// Benefits per event. Each pass stores which ones it redeemed.
pub const MAX_BENEFITS: u32 = 64;
/// The fee is in basis points: 10000 is 100 percent.
pub const BPS: u32 = 10_000;
/// The highest price an event accepts: with it, `price * fee_bps` cannot overflow
/// even with the whole fee, so `buy` can always work out the split.
pub const MAX_PRICE: i128 = i128::MAX / BPS as i128;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    /// La configuración del evento. Almacenamiento de instancia.
    Config,
    /// Cuántos pases se emitieron, gratis o pagos. Almacenamiento de instancia.
    Issued,
    /// El pase de una cuenta. Almacenamiento persistente.
    Pass(Address),
    /// Quienes entraron, en orden de llegada. Almacenamiento persistente.
    Attendees,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub organizer: Address,
    /// La cuenta de Rumbo que recibe la comisión.
    pub treasury: Address,
    /// La cuenta de puerta: marca entradas y canjes desde el escáner.
    pub gate: Address,
    /// El activo con el que se paga (su contrato SEP-41).
    pub asset: Address,
    /// 0 si el evento es gratis.
    pub price: i128,
    /// Comisión de Rumbo en puntos básicos sobre el precio.
    pub fee_bps: u32,
    pub capacity: u32,
    /// Cantidad de beneficios canjeables: valen los números de 0 a benefits - 1.
    pub benefits: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pass {
    /// En qué orden se emitió: el primero es 1.
    pub number: u32,
    pub checked_in: bool,
    /// Los beneficios ya canjeados, en el orden en que se canjearon.
    pub redeemed: Vec<u32>,
}

/// Lo que se sabe de una cuenta: si tiene pase, si entró y qué canjeó.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PassStatus {
    pub has_pass: bool,
    /// El número de pase, o 0 si no tiene.
    pub number: u32,
    pub checked_in: bool,
    pub redeemed: Vec<u32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EventInfo {
    pub organizer: Address,
    pub treasury: Address,
    pub gate: Address,
    pub asset: Address,
    pub price: i128,
    pub fee_bps: u32,
    pub capacity: u32,
    pub benefits: u32,
    pub issued: u32,
    pub checked_in: u32,
}

/// Los códigos son parte de la interfaz: nunca se renumeran.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// La cuenta no tiene pase.
    NoPass = 1,
    /// La cuenta ya tiene pase: es uno por cuenta.
    AlreadyHasPass = 2,
    /// Se llegó al cupo.
    SoldOut = 3,
    /// Ya entró.
    AlreadyCheckedIn = 4,
    /// Para canjear hay que haber entrado.
    NotCheckedIn = 5,
    /// Ese beneficio ya se canjeó con este pase.
    AlreadyRedeemed = 6,
    /// El evento no tiene ese beneficio.
    NoSuchBenefit = 7,
    /// Quien marca la entrada no es la cuenta de puerta.
    NotAuthorized = 8,
    /// `register` en un evento pago: hay que comprar.
    NotFree = 9,
    /// No hubo pago: `buy` en un evento gratis, o el activo no se pudo mover
    /// (sin saldo, sin línea de confianza).
    NotPaid = 10,
    /// El precio es negativo o pasa de `MAX_PRICE`.
    InvalidPrice = 11,
    InvalidFee = 12,
    InvalidCapacity = 13,
    InvalidBenefits = 14,
    NotConfigured = 15,
}

#[contractevent]
pub struct PassIssued {
    #[topic]
    pub attendee: Address,
    /// El número de pase: el primero es 1.
    pub number: u32,
    /// Lo que pagó (0 si fue gratis) y cuánto de eso fue comisión.
    pub paid: i128,
    pub fee: i128,
}

#[contractevent]
pub struct CheckedIn {
    #[topic]
    pub attendee: Address,
    /// En qué lugar entró: el primero es 1.
    pub arrival: u32,
}

#[contractevent]
pub struct Redeemed {
    #[topic]
    pub attendee: Address,
    pub benefit: u32,
}

#[contract]
pub struct RumboPass;

#[contractimpl]
impl RumboPass {
    /// Se configura una sola vez, al desplegar, y no se puede cambiar: ni el
    /// precio, ni la comisión, ni el cupo se tocan después de que alguien tiene
    /// su pase.
    #[allow(clippy::too_many_arguments)]
    pub fn __constructor(
        env: Env,
        organizer: Address,
        treasury: Address,
        gate: Address,
        asset: Address,
        price: i128,
        fee_bps: u32,
        capacity: u32,
        benefits: u32,
    ) {
        if !(0..=MAX_PRICE).contains(&price) {
            panic_with_error!(&env, Error::InvalidPrice);
        }
        if fee_bps > BPS {
            panic_with_error!(&env, Error::InvalidFee);
        }
        if capacity == 0 || capacity > MAX_CAPACITY {
            panic_with_error!(&env, Error::InvalidCapacity);
        }
        if benefits > MAX_BENEFITS {
            panic_with_error!(&env, Error::InvalidBenefits);
        }
        env.storage().instance().set(
            &DataKey::Config,
            &Config {
                organizer,
                treasury,
                gate,
                asset,
                price,
                fee_bps,
                capacity,
                benefits,
            },
        );
        env.storage().instance().set(&DataKey::Issued, &0u32);
    }

    /// Emite un pase gratis. Firma quien se inscribe. Solo en eventos gratis:
    /// en uno pago falla con `NotFree`. Un pase por cuenta y nunca más que el
    /// cupo. Devuelve el número de pase.
    pub fn register(env: Env, attendee: Address) -> Result<u32, Error> {
        attendee.require_auth();
        let cfg = config(&env)?;
        if cfg.price != 0 {
            return Err(Error::NotFree);
        }
        let number = next_pass_number(&env, &cfg, &attendee)?;
        write_pass(&env, &attendee, number);
        PassIssued {
            attendee,
            number,
            paid: 0,
            fee: 0,
        }
        .publish(&env);
        Ok(number)
    }

    /// Compra un pase. Firma quien compra. Cobra `price` del activo y, en la
    /// misma invocación, le pasa a quien organiza su parte y a la cuenta de
    /// Rumbo la comisión (`price * fee_bps / 10000`, redondeada hacia abajo).
    /// El contrato nunca retiene saldo: si una transferencia falla, no hay
    /// pase y nadie pagó nada. Un pase por cuenta y nunca más que el cupo.
    /// Devuelve el número de pase.
    pub fn buy(env: Env, buyer: Address) -> Result<u32, Error> {
        buyer.require_auth();
        let cfg = config(&env)?;
        if cfg.price == 0 {
            return Err(Error::NotPaid);
        }
        let number = next_pass_number(&env, &cfg, &buyer)?;

        // It cannot overflow: the constructor bounds the price to MAX_PRICE and the fee to BPS.
        let fee = cfg.price * i128::from(cfg.fee_bps) / i128::from(BPS);
        let token = TokenClient::new(&env, &cfg.asset);
        pay(&token, &buyer, &cfg.organizer, cfg.price - fee)?;
        pay(&token, &buyer, &cfg.treasury, fee)?;

        write_pass(&env, &buyer, number);
        PassIssued {
            attendee: buyer,
            number,
            paid: cfg.price,
            fee,
        }
        .publish(&env);
        Ok(number)
    }

    /// Marca la entrada, una sola vez. Firma `by`, que tiene que ser la cuenta
    /// de puerta: la marca el escáner del voluntario en la puerta, nunca la
    /// propia persona, que de otro modo podría entrar a la lista (y al sorteo)
    /// sin haber ido. `attendee` es solo el dato de quién entró. `by` queda como
    /// parámetro para que, si un día hay varias puertas, la firma siga siendo de
    /// una cuenta concreta. Devuelve en qué lugar entró (el primero es 1).
    pub fn check_in(env: Env, attendee: Address, by: Address) -> Result<u32, Error> {
        let cfg = config(&env)?;
        if by != cfg.gate {
            return Err(Error::NotAuthorized);
        }
        by.require_auth();

        let key = DataKey::Pass(attendee.clone());
        let mut pass: Pass = env.storage().persistent().get(&key).ok_or(Error::NoPass)?;
        if pass.checked_in {
            return Err(Error::AlreadyCheckedIn);
        }
        pass.checked_in = true;
        env.storage().persistent().set(&key, &pass);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);

        let mut list = attendees(&env);
        list.push_back(attendee.clone());
        env.storage().persistent().set(&DataKey::Attendees, &list);
        env.storage()
            .persistent()
            .extend_ttl(&DataKey::Attendees, TTL_THRESHOLD, TTL_EXTEND_TO);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);

        let arrival = list.len();
        CheckedIn { attendee, arrival }.publish(&env);
        Ok(arrival)
    }

    /// Canjea un beneficio del pase de `attendee`, una sola vez por pase y
    /// beneficio. Firma la cuenta de puerta. Hay que haber entrado antes.
    pub fn redeem(env: Env, attendee: Address, benefit: u32) -> Result<(), Error> {
        let cfg = config(&env)?;
        cfg.gate.require_auth();
        if benefit >= cfg.benefits {
            return Err(Error::NoSuchBenefit);
        }

        let key = DataKey::Pass(attendee.clone());
        let mut pass: Pass = env.storage().persistent().get(&key).ok_or(Error::NoPass)?;
        if !pass.checked_in {
            return Err(Error::NotCheckedIn);
        }
        if pass.redeemed.contains(benefit) {
            return Err(Error::AlreadyRedeemed);
        }
        pass.redeemed.push_back(benefit);
        env.storage().persistent().set(&key, &pass);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);

        Redeemed { attendee, benefit }.publish(&env);
        Ok(())
    }

    /// Mantiene vivo el evento: deja en 120 días la vida de la instancia (con el
    /// código del contrato), de la lista de quienes entraron y del pase de cada
    /// cuenta de `holders` que tenga uno. No pide firma: extender la vida no
    /// cambia nada del evento, y la renta la paga quien manda la operación.
    /// Hace falta cuando la inscripción abre más de 120 días antes del evento, o
    /// cuando pasan meses sin ventas, entradas ni canjes: sin esto, un pase
    /// quedaría archivado el día de la puerta. Devuelve cuántos pases extendió.
    pub fn extend_ttl(env: Env, holders: Vec<Address>) -> u32 {
        env.storage()
            .instance()
            .extend_ttl(TTL_EXTEND_TO, TTL_EXTEND_TO);
        let persistent = env.storage().persistent();
        if persistent.has(&DataKey::Attendees) {
            persistent.extend_ttl(&DataKey::Attendees, TTL_EXTEND_TO, TTL_EXTEND_TO);
        }
        let mut extended = 0;
        for who in holders.iter() {
            let key = DataKey::Pass(who);
            if persistent.has(&key) {
                persistent.extend_ttl(&key, TTL_EXTEND_TO, TTL_EXTEND_TO);
                extended += 1;
            }
        }
        extended
    }

    /// Lo que se sabe de una cuenta: si tiene pase, si entró y qué canjeó.
    pub fn status(env: Env, who: Address) -> PassStatus {
        match env
            .storage()
            .persistent()
            .get::<_, Pass>(&DataKey::Pass(who))
        {
            Some(pass) => PassStatus {
                has_pass: true,
                number: pass.number,
                checked_in: pass.checked_in,
                redeemed: pass.redeemed,
            },
            None => PassStatus {
                has_pass: false,
                number: 0,
                checked_in: false,
                redeemed: Vec::new(&env),
            },
        }
    }

    /// Quienes entraron, en orden de llegada. Es la lista que se sortea.
    pub fn attendees(env: Env) -> Vec<Address> {
        attendees(&env)
    }

    /// La configuración del evento y los contadores.
    pub fn info(env: Env) -> Result<EventInfo, Error> {
        let cfg = config(&env)?;
        Ok(EventInfo {
            organizer: cfg.organizer,
            treasury: cfg.treasury,
            gate: cfg.gate,
            asset: cfg.asset,
            price: cfg.price,
            fee_bps: cfg.fee_bps,
            capacity: cfg.capacity,
            benefits: cfg.benefits,
            issued: issued(&env),
            checked_in: attendees(&env).len(),
        })
    }
}

fn config(env: &Env) -> Result<Config, Error> {
    env.storage()
        .instance()
        .get(&DataKey::Config)
        .ok_or(Error::NotConfigured)
}

fn issued(env: &Env) -> u32 {
    env.storage().instance().get(&DataKey::Issued).unwrap_or(0)
}

fn attendees(env: &Env) -> Vec<Address> {
    env.storage()
        .persistent()
        .get(&DataKey::Attendees)
        .unwrap_or(Vec::new(env))
}

/// Checks that `who` can get a pass, and returns the number it would have. It is
/// checked before moving any money, so that nobody is charged for a pass they
/// will not get.
fn next_pass_number(env: &Env, cfg: &Config, who: &Address) -> Result<u32, Error> {
    if env.storage().persistent().has(&DataKey::Pass(who.clone())) {
        return Err(Error::AlreadyHasPass);
    }
    let issued = issued(env);
    if issued >= cfg.capacity {
        return Err(Error::SoldOut);
    }
    Ok(issued + 1)
}

fn write_pass(env: &Env, who: &Address, number: u32) {
    let key = DataKey::Pass(who.clone());
    env.storage().persistent().set(
        &key,
        &Pass {
            number,
            checked_in: false,
            redeemed: Vec::new(env),
        },
    );
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    env.storage().instance().set(&DataKey::Issued, &number);
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

/// Moves `amount` of the asset from `from` to `to`. If it cannot be moved (no
/// balance, no trustline, a frozen account), it returns `NotPaid` and the whole
/// invocation is undone: no earlier transfer stays.
fn pay(token: &TokenClient, from: &Address, to: &Address, amount: i128) -> Result<(), Error> {
    if amount == 0 {
        return Ok(());
    }
    match token.try_transfer(from, to, &amount) {
        Ok(Ok(())) => Ok(()),
        _ => Err(Error::NotPaid),
    }
}
