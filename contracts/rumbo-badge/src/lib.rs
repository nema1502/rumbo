#![no_std]
//! The attendance badge, like a POAP: one token for each person who came to an event. It follows SEP-50, so a wallet can show
//! it. Each event has its own contract, with no owner, no admin and no way to upgrade it. Nobody decides who gets a badge: the
//! contract asks the event's own contract, and only whoever the door let in has one. There is no claim link, so there is
//! nothing to pass around. The number of a badge is the number of the pass, so two people never compete for the same one and
//! a full room can receive them at once.
//! The `///` comments are in Spanish on purpose: they travel inside the deployed WASM, and changing them would change its hash. README.md says the same in English.
use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, Address, Env, String, Vec,
};

#[cfg(test)]
mod test;

const DAY_LEDGERS: u32 = 17_280;
const TTL_THRESHOLD: u32 = 30 * DAY_LEDGERS;
const TTL_EXTEND_TO: u32 = 120 * DAY_LEDGERS;
/// The longest base address it takes: `token_uri` writes the whole address in a fixed buffer.
pub const MAX_BASE: usize = 200;
/// A contract address written out, and the digits of the biggest number.
const ADDRESS_CHARS: usize = 56;
const MAX_DIGITS: usize = 10;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    /// El contrato del evento que dice quién entró. Almacenamiento de instancia, igual que las dos que siguen.
    Pass,
    /// El nombre del evento.
    Name,
    /// Con qué empieza la dirección de la ficha de cada insignia.
    Base,
    /// Una insignia, por su número. Almacenamiento persistente.
    Badge(u32),
    /// Cuántas tiene una cuenta. Almacenamiento persistente.
    Balance(Address),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Badge {
    /// La cuenta que entró al evento.
    pub attendee: Address,
    /// Quién la tiene: esa misma cuenta, o la billetera a donde la llevó. Nadie, si la borró.
    pub owner: Option<Address>,
    /// Cuándo se dio, en segundos.
    pub given_at: u64,
}

/// Lo que contesta el contrato del evento por una cuenta.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PassStatus {
    pub has_pass: bool,
    pub number: u32,
    pub checked_in: bool,
    pub redeemed: Vec<u32>,
}

/// Lo único que la insignia le pide al evento. Cualquier contrato que responda
/// `status` así sirve de puerta, sea o no de Rumbo.
#[contractclient(name = "DoorClient")]
pub trait Door {
    fn status(env: Env, who: Address) -> PassStatus;
}

/// Nunca se renumeran.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// El evento no tiene anotado que esa cuenta entró.
    NotCheckedIn = 301,
    /// Esa credencial ya recibió la suya.
    AlreadyGiven = 302,
    /// Esa insignia no existe, o su dueña la borró.
    NoBadge = 303,
    /// La tiene otra cuenta.
    NotYours = 304,
    /// Se muda una sola vez, y ya se mudó.
    AlreadyMoved = 305,
    /// Nadie puede moverla por otra cuenta: no se presta ni se pone en venta.
    NotForSale = 306,
    /// La dirección de las fichas es demasiado larga.
    BaseTooLong = 307,
}

/// Los tres que define SEP-50 y que acá pasan, con la forma que pide.
#[contractevent(topics = ["mint"], data_format = "single-value")]
pub struct Mint {
    #[topic]
    pub to: Address,
    pub token_id: u32,
}

#[contractevent(topics = ["transfer"], data_format = "single-value")]
pub struct Transfer {
    #[topic]
    pub from: Address,
    #[topic]
    pub to: Address,
    pub token_id: u32,
}

/// SEP-50 no dice cómo se avisa que una se borró: va como las demás.
#[contractevent(topics = ["burn"], data_format = "single-value")]
pub struct Burn {
    #[topic]
    pub from: Address,
    pub token_id: u32,
}

#[contract]
pub struct RumboBadge;

#[contractimpl]
impl RumboBadge {
    /// `pass` es el contrato del evento. `base` es con qué empieza la dirección de cada ficha: después van la dirección de este
    /// contrato y el número. Nada de esto se puede cambiar.
    pub fn __constructor(env: Env, pass: Address, name: String, base: String) {
        if base.len() as usize > MAX_BASE {
            panic_with_error!(&env, Error::BaseTooLong);
        }
        let instance = env.storage().instance();
        instance.set(&DataKey::Pass, &pass);
        instance.set(&DataKey::Name, &name);
        instance.set(&DataKey::Base, &base);
    }

    /// Le da su insignia a quien entró al evento. No firma nadie, y la puede mandar cualquiera: la decisión es de la puerta, que
    /// ya la leyó. Una sola por credencial. Devuelve el número, que es el de la credencial.
    pub fn claim(env: Env, attendee: Address) -> Result<u32, Error> {
        let status = DoorClient::new(&env, &pass(&env)).status(&attendee);
        if !status.checked_in {
            return Err(Error::NotCheckedIn);
        }
        let token_id = status.number;
        let key = DataKey::Badge(token_id);
        if env.storage().persistent().has(&key) {
            return Err(Error::AlreadyGiven);
        }
        let badge = Badge {
            attendee: attendee.clone(),
            owner: Some(attendee.clone()),
            given_at: env.ledger().timestamp(),
        };
        env.storage().persistent().set(&key, &badge);
        keep(&env, &key);
        count(&env, &attendee, |had| had + 1);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        Mint {
            to: attendee,
            token_id,
        }
        .publish(&env);
        Ok(token_id)
    }

    /// Quien entró se la lleva a su billetera. Firma la cuenta que entró, y es una sola vez: después no se mueve más, así que
    /// comprar una no sirve para nada más que para tener la de otra persona.
    pub fn transfer(env: Env, from: Address, to: Address, token_id: u32) {
        from.require_auth();
        let mut badge = held_by(&env, token_id, &from);
        if badge.attendee != from {
            panic_with_error!(&env, Error::AlreadyMoved);
        }
        badge.owner = Some(to.clone());
        let key = DataKey::Badge(token_id);
        env.storage().persistent().set(&key, &badge);
        keep(&env, &key);
        count(&env, &from, |had| had - 1);
        count(&env, &to, |had| had + 1);
        Transfer { from, to, token_id }.publish(&env);
    }

    /// La borra. Firma quien la tiene. Que haya entrado al evento lo sigue diciendo el contrato del evento, y la insignia no se
    /// vuelve a dar.
    pub fn burn(env: Env, from: Address, token_id: u32) {
        from.require_auth();
        let mut badge = held_by(&env, token_id, &from);
        badge.owner = None;
        let key = DataKey::Badge(token_id);
        env.storage().persistent().set(&key, &badge);
        keep(&env, &key);
        count(&env, &from, |had| had - 1);
        Burn { from, token_id }.publish(&env);
    }

    /// Paga para que sigan guardadas. La puede llamar cualquiera. Devuelve cuántas de esas existen.
    pub fn extend_ttl(env: Env, token_ids: Vec<u32>) -> u32 {
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        let mut kept = 0;
        for token_id in token_ids {
            let key = DataKey::Badge(token_id);
            if env.storage().persistent().has(&key) {
                keep(&env, &key);
                kept += 1;
            }
        }
        kept
    }

    /// Todo lo de una insignia, también si se borró.
    pub fn badge(env: Env, token_id: u32) -> Badge {
        read(&env, token_id)
    }

    /// El contrato del evento que dice quién entró.
    pub fn pass(env: Env) -> Address {
        pass(&env)
    }

    // ---------- Lo que lee una billetera: SEP-50 ----------

    pub fn owner_of(env: Env, token_id: u32) -> Address {
        owner(&env, &read(&env, token_id))
    }

    pub fn balance(env: Env, owner: Address) -> u32 {
        env.storage()
            .persistent()
            .get(&DataKey::Balance(owner))
            .unwrap_or(0)
    }

    pub fn name(env: Env) -> String {
        env.storage().instance().get(&DataKey::Name).unwrap()
    }

    pub fn symbol(env: Env) -> String {
        String::from_str(&env, "RUMBO")
    }

    /// Dónde está la ficha con el nombre, la fecha y el dibujo: `<base><este contrato>/<número>`.
    pub fn token_uri(env: Env, token_id: u32) -> String {
        owner(&env, &read(&env, token_id));
        let base: String = env.storage().instance().get(&DataKey::Base).unwrap();
        let mut text = [0u8; MAX_BASE + ADDRESS_CHARS + 1 + MAX_DIGITS];
        let mut end = 0;
        for part in [base, env.current_contract_address().to_string()] {
            let next = end + part.len() as usize;
            part.copy_into_slice(&mut text[end..next]);
            end = next;
        }
        text[end] = b'/';
        end += 1;
        let mut digits = [0u8; MAX_DIGITS];
        let mut first = MAX_DIGITS;
        let mut left = token_id;
        loop {
            first -= 1;
            digits[first] = b'0' + (left % 10) as u8;
            left /= 10;
            if left == 0 {
                break;
            }
        }
        let next = end + MAX_DIGITS - first;
        text[end..next].copy_from_slice(&digits[first..]);
        String::from_bytes(&env, &text[..next])
    }

    pub fn get_approved(env: Env, token_id: u32) -> Option<Address> {
        owner(&env, &read(&env, token_id));
        None
    }

    pub fn is_approved_for_all(_env: Env, owner: Address, operator: Address) -> bool {
        let _ = (owner, operator);
        false
    }

    // Las tres que dejarían que otra cuenta la mueva. Están porque el estándar las pide, y siempre dicen que no.

    pub fn transfer_from(env: Env, spender: Address, from: Address, to: Address, token_id: u32) {
        let _ = (spender, from, to, token_id);
        panic_with_error!(&env, Error::NotForSale);
    }

    pub fn approve(
        env: Env,
        approver: Address,
        approved: Address,
        token_id: u32,
        live_until_ledger: u32,
    ) {
        let _ = (approver, approved, token_id, live_until_ledger);
        panic_with_error!(&env, Error::NotForSale);
    }

    pub fn approve_for_all(env: Env, owner: Address, operator: Address, live_until_ledger: u32) {
        let _ = (owner, operator, live_until_ledger);
        panic_with_error!(&env, Error::NotForSale);
    }
}

fn pass(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Pass).unwrap()
}

fn read(env: &Env, token_id: u32) -> Badge {
    env.storage()
        .persistent()
        .get(&DataKey::Badge(token_id))
        .unwrap_or_else(|| panic_with_error!(env, Error::NoBadge))
}

/// Who has it. A deleted one behaves as if it did not exist.
fn owner(env: &Env, badge: &Badge) -> Address {
    badge
        .owner
        .clone()
        .unwrap_or_else(|| panic_with_error!(env, Error::NoBadge))
}

fn held_by(env: &Env, token_id: u32, who: &Address) -> Badge {
    let badge = read(env, token_id);
    if owner(env, &badge) != *who {
        panic_with_error!(env, Error::NotYours);
    }
    badge
}

fn count(env: &Env, who: &Address, change: impl Fn(u32) -> u32) {
    let key = DataKey::Balance(who.clone());
    let had = env.storage().persistent().get(&key).unwrap_or(0);
    env.storage().persistent().set(&key, &change(had));
    keep(env, &key);
}

fn keep(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}
