//! El pozo contra los WASM de verdad de la puerta y del pase, con USDC de prueba.
extern crate std;
use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::address_payload::AddressPayload;
use soroban_sdk::testutils::{
    storage::Persistent as _, Address as _, AuthorizedFunction, AuthorizedInvocation, IssuerFlags,
    Ledger,
};
use soroban_sdk::token::StellarAssetClient;
use soroban_sdk::{IntoVal, Symbol};

mod gate_wasm {
    soroban_sdk::contractimport!(file = "../wasm/rumbo_gate.wasm");
}
#[allow(clippy::too_many_arguments)]
mod pass_wasm {
    soroban_sdk::contractimport!(file = "../wasm/rumbo_pass.wasm");
}

const NOW: u64 = 1_798_000_000;
const HOUR: u64 = 3_600;
const USDC: i128 = 10_000_000;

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
    organizer: Address,
    operator: Address,
    sponsor: Address,
    asset: Address,
    gate: Address,
    pass: Address,
    pool: Address,
}

impl World {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().with_mut(|ledger| {
            ledger.timestamp = NOW;
            ledger.max_entry_ttl = 3_110_400;
            ledger.min_persistent_entry_ttl = 2_073_600;
        });
        let [organizer, operator, sponsor, issuer] = [(); 4].map(|_| Address::generate(&env));
        let sac = env.register_stellar_asset_contract_v2(issuer);
        sac.issuer().set_flag(IssuerFlags::RevocableFlag);
        let asset = sac.address();
        StellarAssetClient::new(&env, &asset).mint(&sponsor, &(1_000 * USDC));
        let gate_wasm = env.deployer().upload_contract_wasm(gate_wasm::WASM);
        let pool = env.register(RumboPool, (&asset, gate_wasm, &operator));
        let gate = new_gate(&env, &pool, 1, &organizer);
        let args = (
            &organizer, &operator, &gate, &asset, 0i128, 250u32, 1000u32, 64u32,
        );
        let pass = env.register(pass_wasm::WASM, args);
        gate_wasm::Client::new(&env, &gate).add_pass(&pass);
        World {
            env,
            organizer,
            operator,
            sponsor,
            asset,
            gate,
            pass,
            pool,
        }
    }
    fn client(&self) -> RumboPoolClient<'_> {
        RumboPoolClient::new(&self.env, &self.pool)
    }
    fn gate(&self) -> gate_wasm::Client<'_> {
        gate_wasm::Client::new(&self.env, &self.gate)
    }
    fn balance(&self, who: &Address) -> i128 {
        TokenClient::new(&self.env, &self.asset).balance(who)
    }
    /// 5 USDC por persona, hasta diez.
    fn open(&self, station: u32, advance: i128) -> u32 {
        self.client().open(
            &self.sponsor,
            &self.gate,
            &station,
            &(5 * USDC),
            &10,
            &advance,
        )
    }
    fn at(&self, timestamp: u64) {
        self.env.ledger().with_mut(|l| l.timestamp = timestamp);
    }
    /// Inscribe a alguien y lo cuenta en ese puesto, con las tres firmas.
    fn count(&self, station: u32, seed: u32) {
        let env = &self.env;
        let scanner = keypair(2, 8);
        let bytes32 = |key: &SigningKey| BytesN::from_array(env, &key.verifying_key().to_bytes());
        self.gate()
            .set_key(&station, &bytes32(&scanner), &NOW, &(NOW + HOUR));
        let account = bytes32(&keypair(seed, 7));
        let attendee = Address::from_payload(
            env,
            AddressPayload::AccountIdPublicKeyEd25519(account.clone()),
        );
        let _ = pass_wasm::Client::new(env, &self.pass).try_register(&attendee);
        let phone = keypair(seed, 6);
        let at = NOW + 30;
        let window = (at / 20) as u32;
        let sign = |key: &SigningKey, domain: &[u8], rest: &[&[u8]]| {
            let mut message = domain.to_vec();
            message.extend(env.ledger().network_id().to_array());
            message.extend(raw(&self.gate));
            rest.iter().for_each(|part| message.extend(*part));
            BytesN::from_array(env, &key.sign(&message).to_bytes())
        };
        let (who, phone_key) = (account.to_array(), phone.verifying_key().to_bytes());
        self.gate().record(&gate_wasm::Read {
            cert_sig: sign(
                &keypair(1, 9),
                b"rumbo.gate.cert.v1",
                &[&who, &raw(&self.pass), &phone_key],
            ),
            phone_sig: sign(
                &phone,
                b"rumbo.gate.here.v1",
                &[&who, &station.to_be_bytes(), &window.to_be_bytes()],
            ),
            scanner_sig: sign(
                &scanner,
                b"rumbo.gate.read.v1",
                &[
                    &station.to_be_bytes(),
                    &who,
                    &raw(&self.pass),
                    &phone_key,
                    &window.to_be_bytes(),
                    &at.to_be_bytes(),
                ],
            ),
            pass: self.pass.clone(),
            attendee,
            phone: bytes32(&phone),
            window,
            station,
            scanner: bytes32(&scanner),
            at,
        });
    }
}

fn issuer(env: &Env) -> BytesN<32> {
    BytesN::from_array(env, &keypair(1, 9).verifying_key().to_bytes())
}

fn new_gate(env: &Env, pool: &Address, salt: u8, organizer: &Address) -> Address {
    RumboPoolClient::new(env, pool).create_gate(
        &BytesN::from_array(env, &[salt; 32]),
        organizer,
        &issuer(env),
        &(NOW + 48 * HOUR),
        &(24 * HOUR),
    )
}

#[test]
fn the_sponsor_pays_per_person_counted_at_their_own_station() {
    let w = World::new();
    let booth = w.gate().open_station(&w.sponsor);
    let id = w.open(booth, 0);
    assert_eq!(w.balance(&w.pool), 50 * USDC);
    // La puerta puede contar a quien quiera: este pozo no la mira.
    w.count(DOOR, 1);
    w.count(DOOR, 2);
    assert_eq!(w.client().try_settle(&id), Err(Ok(Error::NothingToRelease)));
    w.count(booth, 1);
    assert_eq!(w.client().settle(&id), 5 * USDC);
    w.at(NOW + 48 * HOUR + 1);
    assert_eq!(w.client().close(&id), 45 * USDC);
    assert_eq!(w.balance(&w.organizer), 5 * USDC);
    assert_eq!(w.balance(&w.sponsor), 995 * USDC);
    assert_eq!(w.balance(&w.pool), 0);
}

#[test]
fn the_advance_is_paid_first_and_on_account() {
    let w = World::new();
    let id = w.open(DOOR, 10 * USDC);
    assert_eq!(w.balance(&w.organizer), 10 * USDC);
    w.count(DOOR, 1);
    w.count(DOOR, 2);
    assert_eq!(w.client().try_settle(&id), Err(Ok(Error::NothingToRelease)));
    w.count(DOOR, 3);
    assert_eq!(w.client().settle(&id), 5 * USDC);
    w.at(NOW + 48 * HOUR + 1);
    assert_eq!(w.client().close(&id), 35 * USDC);
    assert_eq!(w.balance(&w.pool), 0);
}

#[test]
fn settling_never_passes_the_maximum() {
    let w = World::new();
    let id = w.open(DOOR, 0);
    (0..12).for_each(|seed| w.count(DOOR, seed));
    assert_eq!(w.client().settle(&id), 50 * USDC);
    w.at(NOW + 48 * HOUR + 1);
    assert_eq!(w.client().close(&id), 0);
    assert_eq!(w.client().try_close(&id), Err(Ok(Error::AlreadyClosed)));
    assert_eq!(w.client().try_settle(&id), Err(Ok(Error::NothingToRelease)));
}

#[test]
fn it_closes_only_after_the_gate_unless_the_organizer_cancels() {
    let w = World::new();
    let id = w.open(DOOR, 0);
    w.count(DOOR, 1);
    assert_eq!(w.client().try_close(&id), Err(Ok(Error::TooEarly)));
    // En la hora justa del cierre la puerta todavía cuenta: recién se cierra un segundo después.
    w.at(NOW + 48 * HOUR);
    assert_eq!(w.client().try_close(&id), Err(Ok(Error::TooEarly)));
    w.at(NOW);
    assert_eq!(w.client().cancel(&id), 45 * USDC);
    assert_eq!(w.balance(&w.organizer), 5 * USDC);
    // Lo que se cuente después ya no cambia nada.
    w.count(DOOR, 2);
    assert_eq!(w.client().try_settle(&id), Err(Ok(Error::NothingToRelease)));
}

#[test]
fn a_gate_born_from_the_pool_starts_empty_and_once() {
    let w = World::new();
    let gate = new_gate(&w.env, &w.pool, 2, &w.organizer);
    let signers: std::vec::Vec<Address> = w.env.auths().into_iter().map(|(who, _)| who).collect();
    assert_eq!(signers, std::vec![w.operator.clone()]);
    let client = gate_wasm::Client::new(&w.env, &gate);
    let config = client.config();
    assert_eq!(
        (config.organizer, config.operator),
        (w.organizer.clone(), w.operator.clone())
    );
    assert_eq!(
        (config.closes_at, config.grace),
        (NOW + 48 * HOUR, 24 * HOUR)
    );
    assert_eq!(client.station(&DOOR).count, 0);
    // La misma `salt` no crea otra ni pisa la que hay.
    let again = w.client().try_create_gate(
        &BytesN::from_array(&w.env, &[2; 32]),
        &w.sponsor,
        &issuer(&w.env),
        &(NOW + HOUR),
        &0,
    );
    assert!(again.is_err());
    assert_eq!(client.config().organizer, w.organizer);
}

/// La trampa del código prestado: un contrato que llenó su memoria y recién después se cambió por el código bueno.
/// Acá se llega al mismo estado escribiéndole la memoria a una puerta legítima que no desplegó el pozo.
#[test]
fn the_right_code_with_a_planted_memory_is_refused() {
    let w = World::new();
    let args = (
        &w.organizer,
        &w.operator,
        issuer(&w.env),
        NOW + 48 * HOUR,
        24 * HOUR,
    );
    let planted = w.env.register(gate_wasm::WASM, args);
    let gate = gate_wasm::Client::new(&w.env, &planted);
    gate.add_pass(&w.pass);
    w.env.as_contract(&planted, || {
        let station = Station {
            admin: w.sponsor.clone(),
            count: 10,
        };
        // Así escribe la puerta sus puestos: ("Station", 1).
        let entry = (Symbol::new(&w.env, "Station"), 1u32);
        w.env.storage().persistent().set(&entry, &station);
    });
    // Por fuera es una puerta como cualquiera, con su código, su servidor y un puesto a nombre de quien financia.
    assert_eq!(planted.executable(), w.gate.executable());
    assert_eq!(gate.config().operator, w.operator);
    let station = gate.station(&1);
    assert_eq!((station.admin, station.count), (w.sponsor.clone(), 10));
    let opened = w
        .client()
        .try_open(&w.sponsor, &planted, &1, &(5 * USDC), &10, &0);
    assert_eq!(opened, Err(Ok(Error::UnknownGate)));
    assert_eq!(w.balance(&w.sponsor), 1_000 * USDC);
}

#[test]
fn only_a_gate_from_the_pool_is_accepted() {
    let w = World::new();
    let try_open = |gate: &Address, station: u32| {
        w.client()
            .try_open(&w.sponsor, gate, &station, &USDC, &10, &0)
            .unwrap_err()
            .unwrap()
    };
    // Un contrato cualquiera, y una puerta creada desde otro contrato de pozos.
    assert_eq!(try_open(&w.pass, DOOR), Error::UnknownGate);
    let other = w.env.register(
        RumboPool,
        (&w.asset, w.client().config().gate_wasm, &w.operator),
    );
    let foreign = new_gate(&w.env, &other, 1, &w.organizer);
    assert_eq!(try_open(&foreign, DOOR), Error::UnknownGate);
    // Un puesto que abrió quien cobra.
    let booth = w.gate().open_station(&w.organizer);
    assert_eq!(try_open(&w.gate, booth), Error::NotYourStation);
    // Un puesto que nadie abrió.
    assert_eq!(try_open(&w.gate, 99), Error::NotYourStation);
    // Una puerta que ya cerró.
    w.at(NOW + 48 * HOUR);
    assert_eq!(try_open(&w.gate, DOOR), Error::InvalidTerms);
}

#[test]
fn the_terms_are_checked() {
    let w = World::new();
    let refuse = |per_person: i128, max_people: u32, advance: i128| {
        let result = w.client().try_open(
            &w.sponsor,
            &w.gate,
            &DOOR,
            &per_person,
            &max_people,
            &advance,
        );
        assert_eq!(result, Err(Ok(Error::InvalidTerms)));
    };
    refuse(0, 10, 0);
    refuse(-1, 10, 0);
    refuse(USDC, 0, 0);
    refuse(USDC, 10, -1);
    refuse(USDC, 10, 10 * USDC + 1);
    refuse(i128::MAX, 2, 0);
    assert_eq!(w.client().try_pool(&1), Err(Ok(Error::NoPool)));
}

#[test]
fn an_organizer_who_cannot_receive_does_not_block_the_refund() {
    let w = World::new();
    let admin = StellarAssetClient::new(&w.env, &w.asset);
    let id = w.open(DOOR, 0);
    w.count(DOOR, 1);
    admin.set_authorized(&w.organizer, &false);
    assert_eq!(w.client().try_settle(&id), Err(Ok(Error::TransferFailed)));
    w.at(NOW + 48 * HOUR + 1);
    assert_eq!(w.client().close(&id), 45 * USDC);
    assert_eq!(w.balance(&w.pool), 5 * USDC);
    admin.set_authorized(&w.organizer, &true);
    assert_eq!(w.client().settle(&id), 5 * USDC);
    assert_eq!(w.balance(&w.pool), 0);
}

/// La otra punta: si quien financia no puede recibir, quien organiza cobra igual y la devolución espera.
#[test]
fn a_sponsor_who_cannot_receive_does_not_block_the_organizer() {
    let w = World::new();
    let admin = StellarAssetClient::new(&w.env, &w.asset);
    let id = w.open(DOOR, 0);
    w.count(DOOR, 1);
    admin.set_authorized(&w.sponsor, &false);
    w.at(NOW + 48 * HOUR + 1);
    assert!(w.client().try_close(&id).is_err());
    assert_eq!(w.client().settle(&id), 5 * USDC);
    assert_eq!(w.balance(&w.organizer), 5 * USDC);
    admin.set_authorized(&w.sponsor, &true);
    assert_eq!(w.client().close(&id), 45 * USDC);
    assert_eq!(w.balance(&w.pool), 0);
}

/// El pozo mira el contador entero: también paga por la gente que el puesto ya había contado.
#[test]
fn people_counted_before_the_pool_opened_are_paid_too() {
    let w = World::new();
    let booth = w.gate().open_station(&w.sponsor);
    w.count(booth, 1);
    w.count(booth, 2);
    let id = w.open(booth, 0);
    assert_eq!(w.client().settle(&id), 10 * USDC);
}

/// Un pozo que nadie toca se archiva con su plata adentro. A la vuelta, la cuenta es la misma.
#[test]
fn a_pool_left_alone_until_it_is_archived_still_pays_back() {
    let w = World::new();
    w.env
        .ledger()
        .with_mut(|l| l.min_persistent_entry_ttl = 7 * DAY_LEDGERS);
    let id = w.open(DOOR, 0);
    w.count(DOOR, 1);
    let life = w.env.as_contract(&w.pool, || {
        w.env.storage().persistent().get_ttl(&DataKey::Pool(id))
    });
    assert_eq!(life, TTL_EXTEND_TO);
    w.env
        .ledger()
        .with_mut(|l| l.sequence_number += TTL_EXTEND_TO + DAY_LEDGERS);
    w.at(NOW + 48 * HOUR + 1);
    assert_eq!(w.client().close(&id), 45 * USDC);
    assert_eq!(w.balance(&w.organizer), 5 * USDC);
    assert_eq!(w.balance(&w.pool), 0);
}

#[test]
fn creating_opening_and_cancelling_ask_for_a_signature() {
    let w = World::new();
    let id = w.open(DOOR, 0);
    w.env.set_auths(&[]);
    assert!(w
        .client()
        .try_open(&w.sponsor, &w.gate, &DOOR, &USDC, &10, &0)
        .is_err());
    assert!(w.client().try_cancel(&id).is_err());
    let salt = BytesN::from_array(&w.env, &[3; 32]);
    let closes_at = NOW + HOUR;
    assert!(w
        .client()
        .try_create_gate(&salt, &w.organizer, &issuer(&w.env), &closes_at, &0)
        .is_err());
}

#[test]
fn the_sponsor_signs_one_transfer_and_the_organizer_signs_the_cancellation() {
    let w = World::new();
    let id = w.open(DOOR, 10 * USDC);
    // Una sola firma, la de quien financia, y adentro una sola transferencia: el total, a este contrato.
    let auths = w.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, w.sponsor);
    let deposit = AuthorizedInvocation {
        function: AuthorizedFunction::Contract((
            w.asset.clone(),
            Symbol::new(&w.env, "transfer"),
            (&w.sponsor, &w.pool, 50 * USDC).into_val(&w.env),
        )),
        sub_invocations: std::vec![],
    };
    assert_eq!(auths[0].1.sub_invocations, std::vec![deposit]);

    w.count(DOOR, 1);
    w.count(DOOR, 2);
    w.count(DOOR, 3);
    w.client().settle(&id);
    assert!(w.env.auths().is_empty());
    w.client().cancel(&id);
    let signers: std::vec::Vec<Address> = w.env.auths().into_iter().map(|(who, _)| who).collect();
    assert_eq!(signers, std::vec![w.organizer.clone()]);
}

/// Con cualquier anticipo y cualquier cantidad de gente, lo que entró es lo que salió.
#[test]
fn every_unit_that_goes_in_comes_out() {
    let w = World::new();
    for (round, advance) in [0, 3 * USDC, 10 * USDC, 20 * USDC].into_iter().enumerate() {
        for visits in 0..=5u32 {
            let booth = w.gate().open_station(&w.sponsor);
            let (sponsor, organizer) = (w.balance(&w.sponsor), w.balance(&w.organizer));
            let id = w
                .client()
                .open(&w.sponsor, &w.gate, &booth, &(5 * USDC), &4, &advance);
            for seed in 0..visits {
                w.count(booth, seed);
                // Cobrar en el medio, o no cobrar nunca, no cambia la cuenta final.
                if round % 2 == 0 {
                    let _ = w.client().try_settle(&id);
                }
            }
            w.client().cancel(&id);
            let earned = (5 * USDC * i128::from(visits.min(4))).max(advance);
            assert_eq!(w.balance(&w.organizer) - organizer, earned);
            assert_eq!(sponsor - w.balance(&w.sponsor), earned);
            assert_eq!(w.balance(&w.pool), 0);
        }
    }
}
