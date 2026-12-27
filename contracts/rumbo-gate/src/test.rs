//! La puerta de verdad contra el WASM de `rumbo-pass`. Las pruebas viven en src/ y no en tests/: en Windows, con el
//! SDK 30, el cdylib en modo debug no enlaza.
extern crate std;
use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::testutils::{
    storage::{Instance as _, Persistent as _},
    Address as _, Ledger,
};
use std::vec::Vec as StdVec;

#[allow(clippy::too_many_arguments)]
mod pass_wasm {
    soroban_sdk::contractimport!(file = "../wasm/rumbo_pass.wasm");
}
/// La misma puerta, ya compilada: solo para medir lo que gasta de verdad.
mod gate_wasm {
    soroban_sdk::contractimport!(file = "../wasm/rumbo_gate.wasm");
}

const NOW: u64 = 1_798_000_000;
const HOUR: u64 = 3_600;

fn keypair(seed: u32, kind: u8) -> SigningKey {
    let mut bytes = [kind; 32];
    bytes[..4].copy_from_slice(&seed.to_be_bytes());
    SigningKey::from_bytes(&bytes)
}

fn raw(address: &Address) -> [u8; 32] {
    match address.to_payload().unwrap() {
        AddressPayload::ContractIdHash(hash) => hash.to_array(),
        AddressPayload::AccountIdPublicKeyEd25519(key) => key.to_array(),
    }
}

struct World {
    env: Env,
    gate: Address,
    pass: Address,
    organizer: Address,
    operator: Address,
    issuer: SigningKey,
    scanner: SigningKey,
}

/// Lo que cambia de una lectura a otra. Todo lo demás se firma bien.
struct Reading {
    person: u32,
    station: u32,
    at: u64,
    pass: Address,
}

impl World {
    fn new() -> Self {
        Self::with_gate(false)
    }
    fn with_gate(compiled: bool) -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.cost_estimate().disable_resource_limits();
        env.ledger().with_mut(|ledger| {
            ledger.timestamp = NOW;
            ledger.max_entry_ttl = 3_110_400;
            ledger.min_persistent_entry_ttl = 2_073_600;
        });
        let organizer = Address::generate(&env);
        let operator = Address::generate(&env);
        let issuer = keypair(1, 9);
        let scanner = keypair(2, 8);
        let issuer_key = BytesN::from_array(&env, &issuer.verifying_key().to_bytes());
        let args = (
            &organizer,
            &operator,
            issuer_key,
            NOW + 48 * HOUR,
            24 * HOUR,
        );
        let gate = if compiled {
            env.register(gate_wasm::WASM, args)
        } else {
            env.register(RumboGate, args)
        };
        let mut world = World {
            pass: gate.clone(),
            env,
            gate,
            organizer,
            operator,
            issuer,
            scanner,
        };
        world.pass = world.new_pass();
        world.set_key(DOOR, NOW, NOW + HOUR);
        world
    }
    fn client(&self) -> RumboGateClient<'_> {
        RumboGateClient::new(&self.env, &self.gate)
    }
    fn new_pass(&self) -> Address {
        let asset = Address::generate(&self.env);
        let args = (
            &self.organizer,
            &self.operator,
            &self.gate,
            asset,
            0i128,
            250u32,
            1000u32,
            64u32,
        );
        let pass = self.env.register(pass_wasm::WASM, args);
        self.client().add_pass(&pass);
        pass
    }
    fn scanner_key(&self) -> BytesN<32> {
        BytesN::from_array(&self.env, &self.scanner.verifying_key().to_bytes())
    }
    fn set_key(&self, station: u32, from: u64, until: u64) {
        self.client()
            .set_key(&station, &self.scanner_key(), &from, &until);
    }
    fn at(&self, timestamp: u64) {
        self.env.ledger().with_mut(|l| l.timestamp = timestamp);
    }
    fn person(&self, seed: u32) -> Address {
        let key = BytesN::from_array(&self.env, &keypair(seed, 7).verifying_key().to_bytes());
        Address::from_payload(&self.env, AddressPayload::AccountIdPublicKeyEd25519(key))
    }
    fn register(&self, seed: u32) -> Address {
        let who = self.person(seed);
        pass_wasm::Client::new(&self.env, &self.pass).register(&who);
        who
    }
    fn message(&self, domain: &[u8], rest: &[&[u8]]) -> StdVec<u8> {
        let mut bytes = domain.to_vec();
        bytes.extend(self.env.ledger().network_id().to_array());
        bytes.extend(raw(&self.gate));
        rest.iter().for_each(|part| bytes.extend(*part));
        bytes
    }
    fn sign(&self, key: &SigningKey, message: &[u8]) -> BytesN<64> {
        BytesN::from_array(&self.env, &key.sign(message).to_bytes())
    }
    fn at_door(&self, person: u32) -> Read {
        self.read(Reading {
            person,
            station: DOOR,
            at: NOW + 30,
            pass: self.pass.clone(),
        })
    }
    fn read(&self, r: Reading) -> Read {
        let attendee = self.person(r.person);
        let account = raw(&attendee);
        let phone_key = keypair(r.person, 6);
        let phone = phone_key.verifying_key().to_bytes();
        let window = (r.at / WINDOW_SECONDS) as u32;
        let cert = self.message(b"rumbo.gate.cert.v1", &[&account, &raw(&r.pass), &phone]);
        let here = self.message(
            b"rumbo.gate.here.v1",
            &[&account, &r.station.to_be_bytes(), &window.to_be_bytes()],
        );
        let reading = self.message(
            b"rumbo.gate.read.v1",
            &[
                &r.station.to_be_bytes(),
                &account,
                &raw(&r.pass),
                &phone,
                &window.to_be_bytes(),
                &r.at.to_be_bytes(),
            ],
        );
        Read {
            cert_sig: self.sign(&self.issuer, &cert),
            phone_sig: self.sign(&phone_key, &here),
            scanner_sig: self.sign(&self.scanner, &reading),
            pass: r.pass,
            attendee,
            phone: BytesN::from_array(&self.env, &phone),
            window,
            station: r.station,
            scanner: self.scanner_key(),
            at: r.at,
        }
    }
    fn admission(&self, attendee: &Address) -> Vec<Admission> {
        let entry = Admission {
            pass: self.pass.clone(),
            attendee: attendee.clone(),
        };
        Vec::from_array(&self.env, [entry])
    }
    fn code(&self, read: &Read) -> u32 {
        let codes = self
            .client()
            .record_many(&Vec::from_array(&self.env, [read.clone()]));
        codes.get(0).unwrap()
    }
    fn count(&self, station: u32) -> u32 {
        self.client().station(&station).count
    }
}

#[test]
fn a_reading_signed_by_both_counts_once() {
    let w = World::new();
    let ana = w.register(1);
    assert_eq!(w.client().record(&w.at_door(1)), 1);
    assert_eq!(w.client().presence(&DOOR, &ana), Some(NOW + 30));
    assert!(
        pass_wasm::Client::new(&w.env, &w.pass)
            .status(&ana)
            .checked_in
    );
    assert_eq!(w.code(&w.at_door(1)), Error::AlreadySeen as u32);
    assert_eq!(w.count(DOOR), 1);
}

#[test]
fn each_refusal_has_its_code() {
    let w = World::new();
    w.register(1);
    let good = w.at_door(1);
    let refuse = |change: &dyn Fn(&mut Read), error: Error| {
        let mut read = good.clone();
        change(&mut read);
        assert_eq!(w.code(&read), error as u32, "{error:?}");
    };
    refuse(
        &|r| r.scanner = BytesN::from_array(&w.env, &[3; 32]),
        Error::UnknownKey,
    );
    refuse(&|r| r.at = NOW - 1, Error::KeyNotValidYet);
    refuse(&|r| r.at = NOW + HOUR + 1, Error::KeyExpired);
    refuse(&|r| r.at = NOW + CLOCK_AHEAD + 1, Error::ClockAhead);
    refuse(&|r| r.at = NOW + 300, Error::WindowMismatch);
    refuse(&|r| r.pass = Address::generate(&w.env), Error::UnknownPass);
    refuse(&|r| r.station = 9, Error::NoStation);
    refuse(
        &|r| r.attendee = Address::generate(&w.env),
        Error::UnsupportedAccount,
    );
    // Sin credencial: las firmas son buenas, pero el pase no la conoce.
    assert_eq!(w.code(&w.at_door(2)), Error::NoPass as u32);
    assert_eq!(w.count(DOOR), 0);
    assert_eq!(w.code(&good), 0);
}

#[test]
fn a_false_signature_reverts_the_whole_call() {
    let w = World::new();
    w.register(1);
    w.register(2);
    let good = w.at_door(1);
    let fail = |read: Read| assert!(w.client().try_record(&read).is_err());
    // El QR de una con la cuenta de otra.
    fail(Read {
        attendee: w.person(2),
        ..good.clone()
    });
    // Un celular sin certificado del evento.
    fail(Read {
        cert_sig: good.phone_sig.clone(),
        ..good.clone()
    });
    // El servidor, sin el celular de quien asiste.
    fail(Read {
        phone_sig: good.cert_sig.clone(),
        ..good.clone()
    });
    // Una lectura que nadie firmó.
    fail(Read {
        scanner_sig: good.cert_sig.clone(),
        ..good.clone()
    });
    // Las firmas de la puerta no sirven en otro puesto.
    let sponsor = Address::generate(&w.env);
    let booth = w.client().open_station(&sponsor);
    w.set_key(booth, NOW, NOW + HOUR);
    fail(Read {
        station: booth,
        ..good.clone()
    });
    // Cambiar el pase por otro del mismo evento tampoco, ni siquiera con el certificado de ese otro pase.
    let other = w.new_pass();
    pass_wasm::Client::new(&w.env, &other).register(&w.person(1));
    fail(Read {
        pass: other.clone(),
        ..good.clone()
    });
    let with_other = w.read(Reading {
        person: 1,
        station: DOOR,
        at: good.at,
        pass: other.clone(),
    });
    fail(Read {
        pass: other,
        cert_sig: with_other.cert_sig,
        ..good.clone()
    });
    assert_eq!(w.client().record(&good), 1);
}

/// Las firmas quedan públicas al mandarlas. Quien robe un celular autorizado en un puesto no puede juntar las de la
/// puerta y contar ahí a todo el evento: la de quien asiste dice en qué puesto está.
#[test]
fn a_stolen_scanner_cannot_reuse_what_was_signed_at_the_door() {
    let w = World::new();
    let booth = w.client().open_station(&Address::generate(&w.env));
    w.set_key(booth, NOW, NOW + HOUR);
    for person in 1..=5 {
        w.register(person);
        let public = w.at_door(person);
        assert_eq!(w.code(&public), 0);
        // El celular robado firma bien su parte, para su puesto. Lo demás sale de la red.
        let honest = w.read(Reading {
            person,
            station: booth,
            at: public.at,
            pass: w.pass.clone(),
        });
        let stolen = Read {
            cert_sig: public.cert_sig,
            phone_sig: public.phone_sig,
            ..honest.clone()
        };
        assert!(w.client().try_record(&stolen).is_err());
        assert_eq!(w.count(booth), person - 1);
        // Con la firma que esa persona dio en ese puesto, sí.
        assert_eq!(w.client().record(&honest), person);
    }
}

#[test]
fn an_expired_key_that_lies_about_the_time_stops_after_the_grace() {
    let w = World::new();
    w.register(1);
    w.register(2);
    // Una cola que llega tarde, dentro de la gracia, vale.
    w.at(NOW + 20 * HOUR);
    assert_eq!(w.code(&w.at_door(1)), 0);
    w.at(NOW + 25 * HOUR + 1);
    assert_eq!(w.code(&w.at_door(2)), Error::LateRead as u32);
}

#[test]
fn after_closing_nothing_counts_but_people_can_still_enter() {
    let w = World::new();
    let ana = w.register(1);
    w.register(2);
    // La hora justa del cierre todavía vale: el pozo recién se puede cerrar un segundo después.
    w.at(NOW + 48 * HOUR);
    w.set_key(DOOR, NOW, NOW + 90 * HOUR);
    assert_eq!(w.code(&w.at_door(2)), 0);
    w.at(NOW + 48 * HOUR + 1);
    assert_eq!(w.code(&w.at_door(1)), Error::GateClosed as u32);
    assert_eq!(w.client().admit(&w.admission(&ana)).get(0), Some(0));
    assert_eq!(w.count(DOOR), 1);
}

#[test]
fn a_gate_closes_within_a_year_and_its_grace_within_a_week() {
    let w = World::new();
    let with_grace = |closes_at: u64, grace: u64| {
        let issuer = BytesN::from_array(&w.env, &w.issuer.verifying_key().to_bytes());
        let args = (&w.organizer, &w.operator, issuer, closes_at, grace);
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            w.env.register(RumboGate, args)
        }))
        .is_ok()
    };
    let open = |closes_at: u64| with_grace(closes_at, HOUR);
    assert!(!open(NOW));
    assert!(open(NOW + MAX_OPEN_SECONDS));
    assert!(!open(NOW + MAX_OPEN_SECONDS + 1));
    // La fecha en milisegundos, el error de siempre.
    assert!(!open((NOW + HOUR) * 1000));
    // Con una gracia sin tope, una llave retirada seguiría sirviendo hasta el cierre.
    assert!(with_grace(NOW + HOUR, MAX_GRACE_SECONDS));
    assert!(!with_grace(NOW + HOUR, MAX_GRACE_SECONDS + 1));
    assert!(!with_grace(NOW + HOUR, u64::MAX));
}

#[test]
fn a_rejected_reading_does_not_stop_the_batch() {
    let w = World::new();
    w.register(1);
    w.register(2);
    let reads = [1, 1, 3, 2].map(|person| w.at_door(person));
    let codes = w
        .client()
        .record_many(&Vec::from_array(&w.env, reads.clone()));
    let expected = [0, Error::AlreadySeen as u32, Error::NoPass as u32, 0];
    assert_eq!(codes, Vec::from_array(&w.env, expected));
    assert_eq!(w.count(DOOR), 2);

    // Una firma falsa sí: no queda nada de esa tanda, tampoco lo bueno que venía antes.
    w.register(4);
    w.register(5);
    let mut forged = w.at_door(5);
    forged.scanner_sig = forged.cert_sig.clone();
    let batch = Vec::from_array(&w.env, [w.at_door(4), forged]);
    assert!(w.client().try_record_many(&batch).is_err());
    assert_eq!(w.count(DOOR), 2);
    assert_eq!(w.client().presence(&DOOR, &w.person(4)), None);
}

#[test]
fn one_signature_enters_and_the_second_one_counts() {
    let w = World::new();
    let ana = w.register(1);
    let entry = w.admission(&ana);
    assert_eq!(w.client().admit(&entry).get(0), Some(0));
    assert_eq!(w.count(DOOR), 0);
    assert_eq!(
        w.client().admit(&entry).get(0),
        Some(Error::AlreadyCheckedIn as u32)
    );
    let stranger = w.admission(&w.person(9));
    assert_eq!(
        w.client().admit(&stranger).get(0),
        Some(Error::NoPass as u32)
    );
    assert_eq!(w.client().record(&w.at_door(1)), 1);
}

#[test]
fn what_was_read_with_a_key_cannot_be_taken_back() {
    let w = World::new();
    w.register(1);
    w.register(2);
    let before = w.at_door(1);
    w.at(NOW + 60);
    // Sacar el celular: hasta ahora.
    w.set_key(DOOR, NOW + 60, NOW + 60);
    let key = w.client().key(&DOOR, &w.scanner_key()).unwrap();
    assert_eq!(
        key,
        KeyTerm {
            from: NOW,
            until: NOW + 60
        }
    );
    assert_eq!(w.code(&before), 0);
    let after = w.read(Reading {
        person: 2,
        station: DOOR,
        at: NOW + 80,
        pass: w.pass.clone(),
    });
    assert_eq!(w.code(&after), Error::KeyExpired as u32);
    let past = w
        .client()
        .try_set_key(&DOOR, &w.scanner_key(), &NOW, &(NOW + 30));
    assert_eq!(past, Err(Ok(Error::InvalidTerm)));
}

#[test]
fn a_phone_authorized_late_recovers_what_it_read() {
    let w = World::new();
    w.register(1);
    let sponsor = Address::generate(&w.env);
    let booth = w.client().open_station(&sponsor);
    let read = w.read(Reading {
        person: 1,
        station: booth,
        at: NOW + 30,
        pass: w.pass.clone(),
    });
    w.at(NOW + 40 * 60);
    assert_eq!(w.code(&read), Error::UnknownKey as u32);
    w.set_key(booth, NOW, NOW + HOUR);
    assert_eq!(w.code(&read), 0);
    // Un puesto que no es la puerta cuenta, y no marca la entrada.
    assert_eq!((w.count(booth), w.count(DOOR)), (1, 0));
}

#[test]
fn redeem_keeps_the_errors_of_the_pass() {
    let w = World::new();
    let ana = w.register(1);
    let c = w.client();
    assert_eq!(
        c.try_redeem(&w.pass, &ana, &0),
        Err(Ok(Error::NotCheckedIn))
    );
    c.record(&w.at_door(1));
    c.redeem(&w.pass, &ana, &0);
    assert_eq!(
        c.try_redeem(&w.pass, &ana, &0),
        Err(Ok(Error::AlreadyRedeemed))
    );
    assert_eq!(
        c.try_redeem(&w.pass, &ana, &64),
        Err(Ok(Error::NoSuchBenefit))
    );
}

#[test]
fn each_function_asks_for_its_own_signature() {
    let w = World::new();
    let ana = w.register(1);
    let read = w.at_door(1);
    let c = w.client();
    w.env.set_auths(&[]);
    assert!(c.try_add_pass(&w.pass).is_err());
    assert!(c.try_open_station(&ana).is_err());
    assert!(c
        .try_set_key(&DOOR, &w.scanner_key(), &NOW, &(NOW + HOUR))
        .is_err());
    assert!(c.try_admit(&w.admission(&ana)).is_err());
    assert!(c.try_redeem(&w.pass, &ana, &0).is_err());
    // La presencia no pide ninguna: valen las tres firmas.
    assert_eq!(c.record(&read), 1);
}

/// No alcanza con que pidan una firma: tiene que ser la de quien corresponde, y ninguna otra.
#[test]
fn each_signature_belongs_to_who_it_should() {
    let w = World::new();
    let ana = w.register(1);
    let sponsor = Address::generate(&w.env);
    let c = w.client();
    let signed_by = |who: &Address| {
        let signers: StdVec<Address> = w
            .env
            .auths()
            .into_iter()
            .map(|(signer, _)| signer)
            .collect();
        assert_eq!(signers, std::vec![who.clone()]);
    };
    c.add_pass(&w.pass);
    signed_by(&w.operator);
    let booth = c.open_station(&sponsor);
    signed_by(&sponsor);
    // Quien organiza manda en su puerta, y no en el puesto de quien financia.
    w.set_key(DOOR, NOW, NOW + HOUR);
    signed_by(&w.organizer);
    w.set_key(booth, NOW, NOW + HOUR);
    signed_by(&sponsor);
    c.admit(&w.admission(&ana));
    signed_by(&w.operator);
    c.redeem(&w.pass, &ana, &0);
    signed_by(&w.operator);
    c.record(&w.at_door(1));
    assert!(w.env.auths().is_empty());
}

/// Lo que nadie toca se archiva, no se olvida: a la vuelta sigue contando una sola vez.
#[test]
fn what_was_counted_outlives_the_archive() {
    let w = World::new();
    w.env
        .ledger()
        .with_mut(|l| l.min_persistent_entry_ttl = 7 * DAY_LEDGERS);
    let ana = w.register(1);
    w.register(2);
    w.client().record(&w.at_door(1));
    let life = w.env.as_contract(&w.gate, || {
        let persistent = w.env.storage().persistent();
        [
            persistent.get_ttl(&DataKey::Seen(DOOR, ana.clone())),
            persistent.get_ttl(&DataKey::Station(DOOR)),
            w.env.storage().instance().get_ttl(),
        ]
    });
    assert!(life.iter().all(|ledgers| *ledgers >= TTL_THRESHOLD));
    assert_eq!(life[0], TTL_EXTEND_TO);
    w.env
        .ledger()
        .with_mut(|l| l.sequence_number += TTL_EXTEND_TO + DAY_LEDGERS);
    assert_eq!(w.code(&w.at_door(1)), Error::AlreadySeen as u32);
    assert_eq!(w.code(&w.at_door(2)), 0);
    assert_eq!(w.count(DOOR), 2);
}

/// Los topes de testnet del 26-dic-2026. Si diez lecturas con 900 personas adentro no entran, esto falla.
#[test]
fn ten_readings_fit_with_nine_hundred_people_inside() {
    let w = World::with_gate(true);
    for seed in 0..900 {
        let who = w.register(10_000 + seed);
        w.client().admit(&w.admission(&who));
    }
    let mut reads = Vec::new(&w.env);
    for seed in 0..10 {
        w.register(seed);
        reads.push_back(w.at_door(seed));
    }
    let codes = w.client().record_many(&reads);
    let used = w.env.cost_estimate().resources();
    assert!(codes.iter().all(|code| code == 0));
    std::println!(
        "10 lecturas, 900 adentro: {} instrucciones, {} bytes de memoria, {} de eventos, {} escritos, {} entradas",
        used.instructions, used.mem_bytes, used.contract_events_size_bytes, used.write_bytes, used.write_entries
    );
    assert!(used.instructions < 400_000_000);
    assert!(used.mem_bytes < 41_943_040);
    assert!(used.contract_events_size_bytes < 16_384);
    assert!(used.write_bytes < 132_096);
}

/// Escribe vectors.json, que lee la prueba de TypeScript. Con RUMBO_WRITE_VECTORS=1 lo rehace; sin eso, compara.
#[test]
fn vectors_match_the_contract() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| {
        l.timestamp = NOW;
        l.network_id = env
            .crypto()
            .sha256(&Bytes::from_slice(
                &env,
                b"Test SDF Network ; September 2015",
            ))
            .to_array();
    });
    let contract = |byte: u8| {
        Address::from_payload(
            &env,
            AddressPayload::ContractIdHash(BytesN::from_array(&env, &[byte; 32])),
        )
    };
    let (gate, pass) = (contract(0x11), contract(0x22));
    let hex = |bytes: &[u8]| {
        bytes
            .iter()
            .map(|b| std::format!("{b:02x}"))
            .collect::<std::string::String>()
    };
    let (issuer, phone, scanner) = (keypair(1, 9), keypair(1, 6), keypair(2, 8));
    let account = keypair(1, 7).verifying_key().to_bytes();
    let phone_key = phone.verifying_key().to_bytes();
    let (station, at) = (3u32, NOW + 30);
    let window = (at / WINDOW_SECONDS) as u32;
    let n = |bytes: &[u8; 32]| BytesN::from_array(&env, bytes);
    env.register_at(
        &gate,
        RumboGate,
        (
            Address::generate(&env),
            Address::generate(&env),
            n(&issuer.verifying_key().to_bytes()),
            NOW + HOUR,
            HOUR,
        ),
    );
    let (cert, here, reading) = env.as_contract(&gate, || {
        (
            messages::certificate(&env, &n(&account), &pass, &n(&phone_key)),
            messages::here(&env, &n(&account), station, window),
            messages::reading(
                &env,
                station,
                &n(&account),
                &pass,
                &n(&phone_key),
                window,
                at,
            ),
        )
    });
    let line = |key: &SigningKey, message: &Bytes| {
        let bytes: StdVec<u8> = message.iter().collect();
        std::format!(
            "{{ \"seed\": \"{}\", \"publicKey\": \"{}\", \"message\": \"{}\", \"signature\": \"{}\" }}",
            hex(&key.to_bytes()), hex(&key.verifying_key().to_bytes()), hex(&bytes), hex(&key.sign(&bytes).to_bytes())
        )
    };
    let json = std::format!(
        "{{\n  \"networkPassphrase\": \"Test SDF Network ; September 2015\",\n  \"gate\": \"{}\",\n  \"pass\": \"{}\",\n  \"account\": \"{}\",\n  \"station\": {station},\n  \"window\": {window},\n  \"at\": {at},\n  \"certificate\": {},\n  \"here\": {},\n  \"reading\": {}\n}}\n",
        hex(&raw(&gate)), hex(&raw(&pass)), hex(&account), line(&issuer, &cert), line(&phone, &here), line(&scanner, &reading)
    );
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/vectors.json");
    if std::env::var("RUMBO_WRITE_VECTORS").is_ok() {
        std::fs::write(path, &json).unwrap();
    }
    assert_eq!(
        std::fs::read_to_string(path).unwrap().replace("\r\n", "\n"),
        json
    );
}
