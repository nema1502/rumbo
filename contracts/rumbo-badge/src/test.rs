//! La insignia contra el WASM de verdad de las credenciales: quien entró, entró de verdad en ese contrato.
extern crate std;
use super::*;
use soroban_sdk::testutils::{
    storage::{Instance as _, Persistent as _},
    Address as _, AuthorizedFunction, AuthorizedInvocation, Events as _, Ledger as _,
};
use soroban_sdk::{vec, IntoVal, Symbol, Val};
use std::string::{String as Text, ToString};

#[allow(clippy::too_many_arguments)]
mod pass_wasm {
    soroban_sdk::contractimport!(file = "../wasm/rumbo_pass.wasm");
}

const NOW: u64 = 1_798_000_000;
const EVENT: &str = "Hackatón de la comunidad";
const BASE: &str = "https://rumbo-eventos.vercel.app/api/insignia/";

struct World {
    env: Env,
    gate: Address,
    pass: Address,
    badge: Address,
}

impl World {
    fn new() -> Self {
        let env = Env::default();
        env.ledger().with_mut(|ledger| {
            ledger.timestamp = NOW;
            ledger.max_entry_ttl = 3_110_400;
            ledger.min_persistent_entry_ttl = 4_096;
        });
        let [organizer, treasury, gate, issuer] = [(); 4].map(|_| Address::generate(&env));
        let asset = env.register_stellar_asset_contract_v2(issuer).address();
        let args = (
            &organizer, &treasury, &gate, &asset, 0i128, 0u32, 1000u32, 4u32,
        );
        let pass = env.register(pass_wasm::WASM, args);
        let (name, base) = (String::from_str(&env, EVENT), String::from_str(&env, BASE));
        let badge = env.register(RumboBadge, (&pass, name, base));
        World {
            env,
            gate,
            pass,
            badge,
        }
    }
    fn client(&self) -> RumboBadgeClient<'_> {
        RumboBadgeClient::new(&self.env, &self.badge)
    }
    fn event(&self) -> pass_wasm::Client<'_> {
        pass_wasm::Client::new(&self.env, &self.pass)
    }
    /// Saca su credencial, y nada más.
    fn signs_up(&self) -> Address {
        let person = Address::generate(&self.env);
        self.event().mock_all_auths().register(&person);
        person
    }
    /// Además, la puerta la lee.
    fn comes(&self) -> Address {
        let person = self.signs_up();
        self.event().mock_all_auths().check_in(&person, &self.gate);
        person
    }
    /// Los avisos del contrato de la insignia en la última llamada: sus temas y su dato.
    fn published(&self) -> std::vec::Vec<(Vec<Val>, Val)> {
        self.env
            .events()
            .all()
            .filter_by_contract(&self.badge)
            .events()
            .iter()
            .map(|event| {
                let soroban_sdk::xdr::ContractEventBody::V0(body) = &event.body;
                let topics = Vec::from_iter(
                    &self.env,
                    body.topics
                        .iter()
                        .map(|topic| Val::try_from_val(&self.env, topic).unwrap()),
                );
                (topics, Val::try_from_val(&self.env, &body.data).unwrap())
            })
            .collect()
    }
}

use soroban_sdk::TryFromVal;

fn text(value: &String) -> Text {
    value.to_string()
}

#[test]
fn only_whoever_the_door_let_in_gets_one() {
    let w = World::new();
    let stranger = Address::generate(&w.env);
    let at_home = w.signs_up();
    let person = w.comes();
    for nobody in [&stranger, &at_home] {
        assert_eq!(w.client().try_claim(nobody), Err(Ok(Error::NotCheckedIn)));
        assert_eq!(w.client().balance(nobody), 0);
    }
    // El número es el de su credencial, y no depende de quién la pidió primero.
    assert_eq!(w.client().claim(&person), 2);
    assert_eq!(w.client().owner_of(&2), person);
    assert_eq!(w.client().balance(&person), 1);
    assert_eq!(
        w.client().badge(&2),
        Badge {
            attendee: person.clone(),
            owner: Some(person),
            given_at: NOW
        }
    );
    // Quien se quedó en su casa no tiene, y el día que entre le toca el suyo.
    w.event().mock_all_auths().check_in(&at_home, &w.gate);
    assert_eq!(w.client().claim(&at_home), 1);
}

#[test]
fn anyone_can_send_it_and_nobody_signs() {
    let w = World::new();
    let person = w.comes();
    w.client().claim(&person);
    assert_eq!(w.env.auths(), []);
}

#[test]
fn there_is_one_per_pass() {
    let w = World::new();
    let person = w.comes();
    w.client().claim(&person);
    assert_eq!(w.client().try_claim(&person), Err(Ok(Error::AlreadyGiven)));
    // Tampoco otra vez después de llevársela a su billetera, ni después de borrarla.
    let wallet = Address::generate(&w.env);
    w.client().mock_all_auths().transfer(&person, &wallet, &1);
    assert_eq!(w.client().try_claim(&person), Err(Ok(Error::AlreadyGiven)));
    w.client().mock_all_auths().burn(&wallet, &1);
    assert_eq!(w.client().try_claim(&person), Err(Ok(Error::AlreadyGiven)));
}

#[test]
fn a_wallet_can_read_it() {
    let w = World::new();
    let person = w.comes();
    w.client().claim(&person);
    assert_eq!(text(&w.client().name()), EVENT);
    assert_eq!(text(&w.client().symbol()), "RUMBO");
    let own = text(&w.badge.to_string());
    assert_eq!(
        text(&w.client().token_uri(&1)),
        std::format!("{BASE}{own}/1")
    );
    assert_eq!(w.client().pass(), w.pass);
    assert_eq!(w.client().get_approved(&1), None);
    assert!(!w.client().is_approved_for_all(&person, &w.gate));
}

#[test]
fn the_address_carries_every_digit() {
    let w = World::new();
    let own = text(&w.badge.to_string());
    for number in [1u32, 9, 10, 100, 4_096, u32::MAX] {
        let person = Address::generate(&w.env);
        w.env.as_contract(&w.badge, || {
            let badge = Badge {
                attendee: person.clone(),
                owner: Some(person.clone()),
                given_at: NOW,
            };
            w.env
                .storage()
                .persistent()
                .set(&DataKey::Badge(number), &badge);
        });
        assert_eq!(
            text(&w.client().token_uri(&number)),
            std::format!("{BASE}{own}/{number}")
        );
    }
}

#[test]
fn it_moves_once_from_whoever_came_to_their_wallet() {
    let w = World::new();
    let person = w.comes();
    w.client().claim(&person);
    let [wallet, buyer] = [(); 2].map(|_| Address::generate(&w.env));
    w.client().mock_all_auths().transfer(&person, &wallet, &1);
    // Firmó la cuenta que entró, por ese traspaso.
    let call: Val = 1u32.into_val(&w.env);
    assert_eq!(
        w.env.auths(),
        [(
            person.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    w.badge.clone(),
                    Symbol::new(&w.env, "transfer"),
                    vec![
                        &w.env,
                        person.into_val(&w.env),
                        wallet.into_val(&w.env),
                        call
                    ],
                )),
                sub_invocations: [].into(),
            }
        )]
    );
    assert_eq!(w.client().owner_of(&1), wallet);
    assert_eq!(
        (w.client().balance(&person), w.client().balance(&wallet)),
        (0, 1)
    );
    // Quién entró no cambia.
    assert_eq!(w.client().badge(&1).attendee, person);
    // Desde la billetera ya no sale, ni para volver, y quien entró no la puede mover de nuevo.
    for (from, to, error) in [
        (&wallet, &buyer, Error::AlreadyMoved),
        (&wallet, &person, Error::AlreadyMoved),
        (&person, &buyer, Error::NotYours),
    ] {
        assert_eq!(
            w.client().mock_all_auths().try_transfer(from, to, &1),
            Err(Ok(error.into()))
        );
    }
    assert_eq!(w.client().owner_of(&1), wallet);
}

#[test]
fn only_its_owner_moves_it_or_deletes_it() {
    let w = World::new();
    let person = w.comes();
    let thief = w.comes();
    w.client().claim(&person);
    // Sin la firma de la dueña no pasa nada.
    assert!(w.client().try_transfer(&person, &thief, &1).is_err());
    assert!(w.client().try_burn(&person, &1).is_err());
    // Y con la firma de otra cuenta tampoco.
    let as_thief = w.client().mock_all_auths();
    assert_eq!(
        as_thief.try_transfer(&thief, &thief, &1),
        Err(Ok(Error::NotYours.into()))
    );
    assert_eq!(
        as_thief.try_burn(&thief, &1),
        Err(Ok(Error::NotYours.into()))
    );
    assert_eq!(w.client().owner_of(&1), person);
}

#[test]
fn nobody_can_be_allowed_to_move_it() {
    let w = World::new();
    let person = w.comes();
    w.client().claim(&person);
    let market = Address::generate(&w.env);
    let signed = w.client().mock_all_auths();
    let refused = Err(Ok(Error::NotForSale.into()));
    assert_eq!(signed.try_approve(&person, &market, &1, &1_000), refused);
    assert_eq!(
        signed.try_approve_for_all(&person, &market, &1_000),
        refused
    );
    assert_eq!(
        signed.try_transfer_from(&market, &person, &market, &1),
        refused
    );
    assert_eq!(w.client().owner_of(&1), person);
}

#[test]
fn a_deleted_one_is_gone_and_the_visit_stays() {
    let w = World::new();
    let person = w.comes();
    w.client().claim(&person);
    w.client().mock_all_auths().burn(&person, &1);
    let gone = Err(Ok(Error::NoBadge.into()));
    assert_eq!(w.client().try_owner_of(&1).map(|_| ()), gone);
    assert_eq!(w.client().try_token_uri(&1).map(|_| ()), gone);
    assert_eq!(w.client().try_get_approved(&1).map(|_| ()), gone);
    assert_eq!(w.client().balance(&person), 0);
    assert_eq!(w.client().badge(&1).owner, None);
    assert!(w.event().status(&person).checked_in);
}

#[test]
fn one_that_was_never_given_does_not_exist() {
    let w = World::new();
    let gone = Err(Ok(Error::NoBadge.into()));
    assert_eq!(w.client().try_owner_of(&7).map(|_| ()), gone);
    assert_eq!(w.client().try_token_uri(&7).map(|_| ()), gone);
    assert_eq!(w.client().try_badge(&7).map(|_| ()), gone);
}

#[test]
fn it_tells_each_thing_as_the_standard_says() {
    let w = World::new();
    let person = w.comes();
    let wallet = Address::generate(&w.env);
    let env = &w.env;
    let is = |name: &str, who: &[&Address]| {
        let mut topics: Vec<Val> = vec![env, Symbol::new(env, name).into_val(env)];
        for one in who {
            topics.push_back((*one).into_val(env));
        }
        let [(found, data)] = &w.published()[..] else {
            panic!("un solo aviso por llamada");
        };
        assert_eq!(*found, topics);
        assert_eq!(u32::try_from_val(env, data), Ok(1));
    };
    w.client().claim(&person);
    is("mint", &[&person]);
    w.client().mock_all_auths().transfer(&person, &wallet, &1);
    is("transfer", &[&person, &wallet]);
    w.client().mock_all_auths().burn(&wallet, &1);
    is("burn", &[&wallet]);
}

#[test]
fn it_lasts_and_anyone_can_pay_for_more() {
    let w = World::new();
    let person = w.comes();
    w.client().claim(&person);
    let left = || {
        w.env.as_contract(&w.badge, || {
            let persistent = w.env.storage().persistent();
            [
                persistent.get_ttl(&DataKey::Badge(1)),
                persistent.get_ttl(&DataKey::Balance(person.clone())),
                w.env.storage().instance().get_ttl(),
            ]
        })
    };
    assert_eq!(left(), [TTL_EXTEND_TO; 3]);
    w.env
        .ledger()
        .with_mut(|ledger| ledger.sequence_number += TTL_EXTEND_TO - TTL_THRESHOLD + 1);
    assert_eq!(w.client().extend_ttl(&vec![&w.env, 1, 2]), 1);
    let [badge, _, instance] = left();
    assert_eq!([badge, instance], [TTL_EXTEND_TO; 2]);
}

#[test]
#[should_panic(expected = "Error(Contract, #307)")]
fn the_address_of_the_cards_has_a_limit() {
    let env = Env::default();
    let long = std::string::String::from_utf8(std::vec![b'a'; MAX_BASE + 1]).unwrap();
    let args = (
        Address::generate(&env),
        String::from_str(&env, EVENT),
        String::from_str(&env, &long),
    );
    env.register(RumboBadge, args);
}
