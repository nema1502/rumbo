//! Los bytes que firma cada uno. Largo fijo, enteros en big endian, sin separadores. Los tres empiezan igual:
//! rótulo de 18 bytes, red (32) y puerta (32). Así una firma no sirve en otra red, en otro evento ni como otra
//! cosa. El espejo en TypeScript es app/src/lib/presencia-mensajes.ts, y vectors.json los ata.
use crate::append_contract;
use soroban_sdk::{Address, Bytes, BytesN, Env};

fn head(env: &Env, domain: &[u8; 18]) -> Bytes {
    let mut message = Bytes::from_slice(env, domain);
    message.append(env.ledger().network_id().as_ref());
    append_contract(&mut message, &env.current_contract_address());
    message
}

/// Lo firma la llave del evento: "esta llave de celular es de esta cuenta, con este pase". 178 bytes.
pub fn certificate(env: &Env, account: &BytesN<32>, pass: &Address, phone: &BytesN<32>) -> Bytes {
    let mut message = head(env, b"rumbo.gate.cert.v1");
    message.append(account.as_ref());
    append_contract(&mut message, pass);
    message.append(phone.as_ref());
    message
}

/// Lo firma el celular de quien asiste, en cada ventana de 20 segundos: "estoy en este puesto". 122 bytes.
/// Lleva el puesto porque la firma queda pública al mandarla: sin él, quien robe un celular autorizado en otro
/// puesto podría contar ahí a toda la gente que ya pasó por la puerta.
pub fn here(env: &Env, account: &BytesN<32>, station: u32, window: u32) -> Bytes {
    let mut message = head(env, b"rumbo.gate.here.v1");
    message.append(account.as_ref());
    message.extend_from_array(&station.to_be_bytes());
    message.extend_from_array(&window.to_be_bytes());
    message
}

/// Lo firma el celular que lee: a quién, con qué pase, en qué puesto y a qué hora. 194 bytes.
pub fn reading(
    env: &Env,
    station: u32,
    account: &BytesN<32>,
    pass: &Address,
    phone: &BytesN<32>,
    window: u32,
    at: u64,
) -> Bytes {
    let mut message = head(env, b"rumbo.gate.read.v1");
    message.extend_from_array(&station.to_be_bytes());
    message.append(account.as_ref());
    append_contract(&mut message, pass);
    message.append(phone.as_ref());
    message.extend_from_array(&window.to_be_bytes());
    message.extend_from_array(&at.to_be_bytes());
    message
}
