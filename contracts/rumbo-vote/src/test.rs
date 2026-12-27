#![cfg(test)]
//! Las pruebas de la votación. La puerta es un rumbo-pass verdadero, el WASM del
//! evento de la votación de ejemplo (deploy/testnet.json). El que usa hoy la app es
//! otra compilación del mismo código, la que firmó GitHub, con otro hash. Los votos
//! llevan pruebas verdaderas, hechas con la llave publicada (`fixtures.rs`).

extern crate std;

use super::*;
use crate::fixtures::{self as fx, Vote};
use soroban_sdk::{
    testutils::{
        storage::Persistent as _, Address as _, AuthorizedFunction, Ledger as _, MockAuth,
        MockAuthInvoke,
    },
    xdr::{ContractId, Hash, ScAddress},
    Bytes, IntoVal, TryFromVal,
};
use std::vec::Vec as StdVec;

#[allow(clippy::too_many_arguments)]
mod rumbo_pass {
    soroban_sdk::contractimport!(
        file = "testdata/rumbo_pass.wasm",
        sha256 = "c942ce0e118545a9bbd5aa25ca8a9c7482715124cc7c7a28470dfaf66dd4fa65",
    );
}
use rumbo_pass::Client as RumboPassClient;

const OPTIONS: u32 = 3;

struct Setup {
    env: Env,
    poll: RumboVoteClient<'static>,
    pass: RumboPassClient<'static>,
    speaker_pass: RumboPassClient<'static>,
    gate: Address,
}

fn contract_address(env: &Env, byte: u8) -> Address {
    let address = ScAddress::Contract(ContractId(Hash([byte; 32])));
    Address::try_from_val(env, &address).unwrap()
}

/// Un evento gratis con lugar para todos.
fn event(env: &Env, gate: &Address) -> RumboPassClient<'static> {
    let other = Address::generate(env);
    let id = env.register(
        rumbo_pass::WASM,
        (
            other.clone(),
            other.clone(),
            gate.clone(),
            other,
            0i128,
            0u32,
            1000u32,
            0u32,
        ),
    );
    RumboPassClient::new(env, &id)
}

/// Un evento con dos tipos de credencial y su votación de tres opciones, en la
/// dirección para la que se hicieron las pruebas.
fn setup(min_enrolled: u32) -> Setup {
    setup_at(fx::POLL, min_enrolled)
}

fn setup_at(poll: u8, min_enrolled: u32) -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    let gate = Address::generate(&env);
    let pass = event(&env, &gate);
    let speaker_pass = event(&env, &gate);
    let id = contract_address(&env, poll);
    env.register_at(
        &id,
        RumboVote,
        (
            Address::generate(&env),
            vec![&env, pass.address.clone(), speaker_pass.address.clone()],
            OPTIONS,
            min_enrolled,
        ),
    );
    Setup {
        poll: RumboVoteClient::new(&env, &id),
        env,
        pass,
        speaker_pass,
        gate,
    }
}

impl Setup {
    /// Alguien con credencial que ya pasó por la puerta.
    fn attendee(&self) -> Address {
        let who = Address::generate(&self.env);
        self.pass.register(&who);
        self.pass.check_in(&who, &self.gate);
        who
    }

    fn number(&self, bytes: &[u8; 32]) -> U256 {
        U256::from_be_bytes(&self.env, &Bytes::from_array(&self.env, bytes))
    }

    fn enroll(&self, who: &Address, commitment: &U256) -> u32 {
        self.poll.enroll(&self.pass.address, who, commitment)
    }

    /// Anota a las primeras `n` personas de `fixtures`, en orden.
    fn enroll_first(&self, n: usize) -> StdVec<Address> {
        fx::COMMITMENTS[..n]
            .iter()
            .map(|commitment| {
                let who = self.attendee();
                self.enroll(&who, &self.number(commitment));
                who
            })
            .collect()
    }

    fn proof(&self, vote: &Vote) -> Proof {
        Proof {
            a: BytesN::from_array(&self.env, &vote.a),
            b: BytesN::from_array(&self.env, &vote.b),
            c: BytesN::from_array(&self.env, &vote.c),
        }
    }

    fn vote(&self, vote: &Vote) -> Result<(), Error> {
        self.vote_with(vote, |_, _, _| {})
    }

    /// El mismo voto, con algo cambiado en el camino.
    fn vote_with(
        &self,
        vote: &Vote,
        change: impl Fn(&mut U256, &mut U256, &mut u32),
    ) -> Result<(), Error> {
        let mut root = self.number(&vote.root);
        let mut nullifier_hash = self.number(&vote.nullifier_hash);
        let mut choice = vote.choice;
        change(&mut root, &mut nullifier_hash, &mut choice);
        match self
            .poll
            .try_vote(&root, &nullifier_hash, &choice, &self.proof(vote))
        {
            Ok(_) => Ok(()),
            Err(error) => Err(error.expect("un error del contrato, no de la red")),
        }
    }

    fn tally(&self) -> StdVec<u32> {
        self.poll.info().tally.iter().collect()
    }
}

// --- Los cinco casos del voto ---

#[test]
fn only_those_who_entered_enroll() {
    let s = setup(3);
    let commitment = s.number(&fx::COMMITMENTS[0]);

    let stranger = Address::generate(&s.env);
    assert_eq!(
        s.poll.try_enroll(&s.pass.address, &stranger, &commitment),
        Err(Ok(Error::NotCheckedIn))
    );
    // Con credencial, pero sin pasar por la puerta, tampoco.
    s.pass.register(&stranger);
    assert_eq!(
        s.poll.try_enroll(&s.pass.address, &stranger, &commitment),
        Err(Ok(Error::NotCheckedIn))
    );
    assert_eq!(s.poll.enrollment(&stranger), None);

    s.pass.check_in(&stranger, &s.gate);
    assert_eq!(s.enroll(&stranger, &commitment), 0);
    assert_eq!(s.poll.enrollment(&stranger), Some(0));
}

#[test]
fn a_good_vote_counts_and_needs_no_signature() {
    let s = setup(3);
    s.enroll_first(3);
    assert_eq!(s.poll.info().root, s.number(&fx::ROOT));
    // Desde acá nadie firma nada.
    s.env.set_auths(&[]);
    assert_eq!(s.vote(&fx::ANA), Ok(()));
    assert!(s.env.auths().is_empty());
    assert_eq!(s.vote(&fx::BETO), Ok(()));
    assert_eq!(s.tally(), [1, 1, 0]);
    let info = s.poll.info();
    assert_eq!((info.enrolled, info.votes), (3, 2));
}

#[test]
fn nobody_votes_twice() {
    let s = setup(3);
    s.enroll_first(3);
    assert_eq!(s.vote(&fx::ANA), Ok(()));
    // El mismo voto repetido, y otro nuevo de la misma persona con otra opción.
    assert_eq!(s.vote(&fx::ANA), Err(Error::AlreadyVoted));
    assert_eq!(s.vote(&fx::ANA_AGAIN), Err(Error::AlreadyVoted));
    assert_eq!(s.tally(), [0, 1, 0]);
}

#[test]
fn whoever_carries_the_vote_cannot_change_it() {
    let s = setup(3);
    s.enroll_first(3);
    assert_eq!(
        s.vote_with(&fx::BETO, |_, _, choice| *choice = 2),
        Err(Error::InvalidProof)
    );
    // Ni ponerle el número de otra persona.
    let ana = s.number(&fx::ANA.nullifier_hash);
    assert_eq!(
        s.vote_with(&fx::BETO, |_, nullifier, _| *nullifier = ana.clone()),
        Err(Error::InvalidProof)
    );
    assert_eq!(s.vote(&fx::BETO), Ok(()));
    assert_eq!(s.tally(), [1, 0, 0]);
}

#[test]
fn an_outsider_cannot_vote() {
    let s = setup(3);
    s.enroll_first(3);
    assert_eq!(s.vote(&fx::EVA_OWN_TREE), Err(Error::UnknownRoot));
    let real = s.number(&fx::ROOT);
    assert_eq!(
        s.vote_with(&fx::EVA_OWN_TREE, |root, _, _| *root = real.clone()),
        Err(Error::InvalidProof)
    );
    assert_eq!(s.poll.info().votes, 0);
}

// --- Lo demás que la red tiene que rechazar ---

#[test]
fn numbers_outside_the_field_are_rejected() {
    let s = setup(3);
    s.enroll_first(3);
    let r = Bls12381Fr::modulus(&s.env);
    assert_eq!(s.vote(&fx::ANA), Ok(()));
    // El mismo número más el orden del campo: para la prueba es el mismo.
    assert_eq!(
        s.vote_with(&fx::ANA, |_, nullifier, _| *nullifier = nullifier.add(&r)),
        Err(Error::NotCanonical)
    );
    let who = s.attendee();
    for commitment in [r, U256::from_u32(&s.env, 0)] {
        assert_eq!(
            s.poll.try_enroll(&s.pass.address, &who, &commitment),
            Err(Ok(Error::NotCanonical))
        );
    }
    assert_eq!(s.tally(), [0, 1, 0]);
}

#[test]
fn two_credentials_are_one_person() {
    let s = setup(3);
    let who = s.enroll_first(1).remove(0);
    s.speaker_pass.register(&who);
    s.speaker_pass.check_in(&who, &s.gate);
    let another = s.number(&fx::COMMITMENTS[1]);
    for pass in [&s.pass, &s.speaker_pass] {
        assert_eq!(
            s.poll.try_enroll(&pass.address, &who, &another),
            Err(Ok(Error::AlreadyEnrolled))
        );
    }
    // Quien tiene solo la segunda credencial se anota igual.
    let speaker = Address::generate(&s.env);
    s.speaker_pass.register(&speaker);
    s.speaker_pass.check_in(&speaker, &s.gate);
    assert_eq!(
        s.poll.enroll(&s.speaker_pass.address, &speaker, &another),
        1
    );
}

#[test]
fn a_pass_from_another_event_does_not_open_the_door() {
    let s = setup(3);
    let other_event = event(&s.env, &s.gate);
    let who = Address::generate(&s.env);
    other_event.register(&who);
    other_event.check_in(&who, &s.gate);
    assert_eq!(
        s.poll
            .try_enroll(&other_event.address, &who, &s.number(&fx::COMMITMENTS[0])),
        Err(Ok(Error::UnknownPass))
    );
}

#[test]
fn after_closing_nobody_enrolls_or_votes() {
    let s = setup(3);
    s.enroll_first(3);
    s.vote(&fx::ANA).unwrap();
    s.poll.close();
    assert!(s.poll.info().closed);
    assert_eq!(s.vote(&fx::BETO), Err(Error::Closed));
    assert_eq!(
        s.poll.try_enroll(
            &s.pass.address,
            &s.attendee(),
            &s.number(&fx::COMMITMENTS[3])
        ),
        Err(Ok(Error::Closed))
    );
    // No se reabre ni se cierra dos veces, y el resultado queda.
    assert_eq!(s.poll.try_close(), Err(Ok(Error::Closed)));
    assert_eq!(s.tally(), [0, 1, 0]);
}

#[test]
fn no_votes_below_the_minimum() {
    let s = setup(4);
    s.enroll_first(3);
    assert_eq!(s.vote(&fx::ANA), Err(Error::TooFew));
    // Se anota una cuarta. La prueba de antes dice que votó uno de tres: hay que
    // rehacerla con la lista nueva.
    let dani = s.attendee();
    s.enroll(&dani, &s.number(&fx::COMMITMENTS[3]));
    assert_eq!(s.vote(&fx::ANA), Err(Error::TooFew));
}

#[test]
fn an_old_root_cannot_point_at_one_person() {
    let s = setup(3);
    s.enroll_first(3);
    // La prueba es buena, pero su raíz es de cuando Ana estaba sola.
    assert_eq!(s.vote(&fx::ANA_ALONE), Err(Error::TooFew));
    // La raíz del árbol vacío tampoco vale.
    let empty = setup(3).poll.info().root;
    let empty = U256::from_be_bytes(&s.env, &Bytes::from_slice(&s.env, &to_bytes(&empty)));
    assert_eq!(
        s.vote_with(&fx::ANA, |root, _, _| *root = empty.clone()),
        Err(Error::TooFew)
    );
}

fn to_bytes(n: &U256) -> StdVec<u8> {
    n.to_be_bytes().iter().collect()
}

#[test]
fn a_proof_for_another_poll_is_useless_here() {
    let s = setup(3);
    s.enroll_first(3);
    assert_eq!(s.vote(&fx::CARO_OTHER_POLL), Err(Error::InvalidProof));
    // No es que la prueba esté mal: en la suya vale.
    let other = setup_at(fx::OTHER_POLL, 3);
    other.enroll_first(3);
    assert_eq!(other.vote(&fx::CARO_OTHER_POLL), Ok(()));
}

#[test]
fn an_option_that_does_not_exist() {
    let s = setup(3);
    s.enroll_first(3);
    assert_eq!(
        s.vote_with(&fx::ANA, |_, _, choice| *choice = OPTIONS),
        Err(Error::UnknownOption)
    );
}

#[test]
fn points_outside_the_curve_do_not_count() {
    let s = setup(3);
    s.enroll_first(3);
    let mut proof = s.proof(&fx::ANA);
    proof.a = BytesN::from_array(&s.env, &[7; 96]);
    // Lo frena la red, no el contrato: por eso no hay un código propio.
    assert!(s
        .poll
        .try_vote(
            &s.number(&fx::ANA.root),
            &s.number(&fx::ANA.nullifier_hash),
            &1,
            &proof
        )
        .is_err());
    assert_eq!(s.poll.info().votes, 0);
}

// --- La anotación y el árbol ---

#[test]
fn a_vote_survives_31_enrollments_and_not_32() {
    let s = setup(3);
    s.enroll_first(3);
    for n in 0..31 {
        s.enroll(&s.attendee(), &U256::from_u32(&s.env, n + 1));
    }
    assert_eq!(s.vote(&fx::ANA), Ok(()));
    s.enroll(&s.attendee(), &U256::from_u32(&s.env, 99));
    assert_eq!(s.vote(&fx::BETO), Err(Error::UnknownRoot));
}

#[test]
fn leaves_are_on_chain_in_order() {
    let s = setup(2);
    assert!(s.poll.leaves(&0, &100).is_empty());
    for n in 1..=70 {
        assert_eq!(s.enroll(&s.attendee(), &U256::from_u32(&s.env, n)), n - 1);
    }
    let read = |from: u32, count: u32| -> StdVec<u128> {
        s.poll
            .leaves(&from, &count)
            .iter()
            .map(|leaf| leaf.to_u128().unwrap())
            .collect()
    };
    assert_eq!(read(0, 1024), (1..=70).collect::<StdVec<_>>());
    assert_eq!(read(30, 5), [31, 32, 33, 34, 35]);
    assert_eq!(read(69, u32::MAX), [70]);
    assert!(read(70, 10).is_empty());
    assert!(read(0, 0).is_empty());

    // Con esa lista, cualquiera llega a la misma raíz. El árbol entero se rehace
    // afuera de la cadena, así que acá no corre el tope de una transacción.
    s.env.cost_estimate().budget().reset_unlimited();
    let mut sponge = PoseidonSponge::<3, Bls12381Fr>::new(&s.env);
    let mut level = s.poll.leaves(&0, &1024);
    while level.len() < MAX_ENROLLED {
        level.push_back(U256::from_u32(&s.env, 0));
    }
    while level.len() > 1 {
        let mut above = vec![&s.env];
        for i in 0..level.len() / 2 {
            above.push_back(sponge.compute_hash(&level.slice(i * 2..i * 2 + 2)));
        }
        level = above;
    }
    assert_eq!(level.get_unchecked(0), s.poll.info().root);
}

#[test]
fn the_tree_fills_at_1024() {
    let s = setup(2);
    // Se adelanta el contador: anotar a mil personas de verdad es lento.
    s.env.as_contract(&s.poll.address, || {
        let mut full = tree(&s.env);
        full.next = MAX_ENROLLED - 1;
        write(&s.env, &DataKey::Tree, &full);
    });
    let one = U256::from_u32(&s.env, 1);
    assert_eq!(s.enroll(&s.attendee(), &one), MAX_ENROLLED - 1);
    assert_eq!(
        s.poll.try_enroll(&s.pass.address, &s.attendee(), &one),
        Err(Ok(Error::TreeFull))
    );
}

// --- Quién firma y la configuración ---

#[test]
fn enrolling_needs_the_persons_signature() {
    let s = setup(3);
    let who = s.attendee();
    let commitment = s.number(&fx::COMMITMENTS[0]);
    s.enroll(&who, &commitment);
    let auths = s.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, who);
    assert!(matches!(
        &auths[0].1.function,
        AuthorizedFunction::Contract((id, _, _)) if *id == s.poll.address
    ));

    let other = s.attendee();
    s.env.set_auths(&[]);
    assert!(s
        .poll
        .try_enroll(&s.pass.address, &other, &commitment)
        .is_err());
    assert_eq!(s.poll.enrollment(&other), None);
}

#[test]
fn only_the_admin_closes() {
    let s = setup(3);
    let stranger = Address::generate(&s.env);
    let close_as = |who: &Address| {
        s.poll
            .mock_auths(&[MockAuth {
                address: who,
                invoke: &MockAuthInvoke {
                    contract: &s.poll.address,
                    fn_name: "close",
                    args: ().into_val(&s.env),
                    sub_invokes: &[],
                },
            }])
            .try_close()
    };
    assert!(close_as(&stranger).is_err());
    assert!(!s.poll.info().closed);
    assert!(close_as(&s.poll.info().admin).is_ok());
    assert!(s.poll.info().closed);
}

#[test]
fn info_starts_empty() {
    let s = setup(5);
    let info = s.poll.info();
    assert_eq!(
        info.passes,
        vec![
            &s.env,
            s.pass.address.clone(),
            s.speaker_pass.address.clone()
        ]
    );
    assert_eq!((info.options, info.min_enrolled), (OPTIONS, 5));
    assert_eq!((info.enrolled, info.votes, info.closed), (0, 0, false));
    assert_eq!(info.tally, vec![&s.env, 0, 0, 0]);
    assert_eq!(info.poll_id, s.number(&fx::POLL_ID));
}

#[test]
fn bad_configurations_do_not_deploy() {
    let env = Env::default();
    let pass = Address::generate(&env);
    let deploys = |passes: u32, options: u32, min_enrolled: u32| {
        let mut list = vec![&env];
        for _ in 0..passes {
            list.push_back(pass.clone());
        }
        let admin = Address::generate(&env);
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            env.register(RumboVote, (admin, list, options, min_enrolled))
        }))
        .is_ok()
    };
    assert!(deploys(1, 2, MIN_ENROLLED));
    assert!(deploys(MAX_PASSES, MAX_OPTIONS, MAX_ENROLLED));
    assert!(!deploys(0, 2, 2));
    assert!(!deploys(MAX_PASSES + 1, 2, 2));
    assert!(!deploys(1, 1, 2));
    assert!(!deploys(1, MAX_OPTIONS + 1, 2));
    assert!(!deploys(1, 2, MIN_ENROLLED - 1));
    assert!(!deploys(1, 2, MAX_ENROLLED + 1));
}

#[test]
fn what_matters_stays_alive_120_days() {
    let s = setup(3);
    let people = s.enroll_first(3);
    s.env
        .ledger()
        .with_mut(|ledger| ledger.sequence_number += 95 * DAY_LEDGERS);
    s.vote(&fx::ANA).unwrap();
    s.env.as_contract(&s.poll.address, || {
        let store = s.env.storage().persistent();
        let used = DataKey::Used(s.number(&fx::ANA.nullifier_hash));
        for key in [DataKey::Tally, used] {
            assert!(store.get_ttl(&key) >= TTL_EXTEND_TO - 1);
        }
        assert!(store.has(&DataKey::Enrolled(people[0].clone())));
    });
}
