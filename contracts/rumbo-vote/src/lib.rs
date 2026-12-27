#![no_std]
//! A vote among the people who checked in to an event, without anyone knowing
//! what each of them chose.
//!
//! It takes two separate steps, on purpose:
//!
//! - `enroll` carries the person's signature. The contract asks the event's pass
//!   if they checked in, and stores their commitment: the hash of two secret
//!   numbers that never leave their phone.
//! - `vote` carries nobody's signature. It carries a proof that the voter knows
//!   the two secrets of one of the commitments, without saying which, and a
//!   number that comes out the same each time that person votes here: it shows
//!   that they already voted, and not who they are.
//!
//! What the network guarantees without trusting Rumbo: only people who checked in vote, and once. The count is public,
//! and whoever carries a vote to the network cannot change it. That someone enrolled is public. What they chose is not.
//! The limits are in README.md.
//! The `///` comments are in Spanish on purpose: they travel inside the deployed WASM, and changing them would change its hash. README.md says the same in English.

use soroban_poseidon::{Field, PoseidonSponge};
use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    crypto::bls12_381::{Bls12381Fr, Bls12381G1Affine, Bls12381G2Affine},
    panic_with_error, vec,
    xdr::ToXdr,
    Address, BytesN, Env, Vec, U256,
};

#[cfg(test)]
mod fixtures;
#[cfg(test)]
mod test;
mod vk;

/// Depth of the tree. It is fixed in the circuit: changing it takes another key.
pub const LEVELS: u32 = 10;
/// How many people fit: 1,024.
pub const MAX_ENROLLED: u32 = 1 << LEVELS;
/// How many past roots are still good, so that a vote does not fail because
/// someone else enrolled while the phone was building the proof.
pub const ROOTS: u32 = 32;
/// Commitments are stored 32 at a time: one entry with all 1,024 would be
/// expensive on every enrollment, and one entry per person would make two
/// enrollments at the same time always collide.
pub const LEAF_PAGE: u32 = 32;

pub const MAX_PASSES: u32 = 10;
pub const MAX_OPTIONS: u32 = 32;
/// With a single person enrolled, their vote can be read in the count.
pub const MIN_ENROLLED: u32 = 2;

/// Ledgers per day, at one every five seconds. Life is handled as in rumbo-pass:
/// with less than 30 days left, it is extended to 120.
pub const DAY_LEDGERS: u32 = 17_280;
pub const TTL_THRESHOLD: u32 = 30 * DAY_LEDGERS;
pub const TTL_EXTEND_TO: u32 = 120 * DAY_LEDGERS;

/// Lo que responde `status` en rumbo-pass, con la misma forma.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PassStatus {
    pub has_pass: bool,
    pub number: u32,
    pub checked_in: bool,
    pub redeemed: Vec<u32>,
}

/// Lo único que la votación le pide al evento. Cualquier contrato que responda
/// `status` así sirve de puerta, sea o no de Rumbo.
#[contractclient(name = "GateClient")]
pub trait Gate {
    fn status(env: Env, who: Address) -> PassStatus;
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    /// La configuración, fija desde el despliegue. Almacenamiento de instancia.
    Config,
    /// Si la votación ya cerró. Almacenamiento de instancia.
    Closed,
    /// El árbol de compromisos. Almacenamiento persistente, igual que el resto.
    Tree,
    /// Los compromisos, de a `LEAF_PAGE`.
    Leaves(u32),
    /// Los votos de cada opción.
    Tally,
    /// En qué lugar se anotó una cuenta.
    Enrolled(Address),
    /// Un número de votante ya usado.
    Used(U256),
}

#[contracttype]
#[derive(Clone)]
pub struct Config {
    pub admin: Address,
    pub passes: Vec<Address>,
    pub options: u32,
    pub min_enrolled: u32,
    pub poll_id: U256,
    /// La raíz de un árbol vacío de cada altura, de la hoja para arriba.
    pub zeros: Vec<U256>,
}

/// Lo que cambia al anotar a alguien. Mide siempre lo mismo: dos anotaciones
/// simuladas a la vez no se pisan ni la huella ni los bytes que pagaron.
#[contracttype]
#[derive(Clone)]
pub struct Tree {
    pub next: u32,
    pub filled: Vec<U256>,
    /// Las últimas raíces: la de `n` anotados está en el lugar `n % ROOTS`.
    pub roots: Vec<U256>,
}

/// La prueba, como la entienden las funciones de BLS12-381 de la red.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Proof {
    pub a: BytesN<96>,
    pub b: BytesN<192>,
    pub c: BytesN<96>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Info {
    pub admin: Address,
    pub passes: Vec<Address>,
    pub options: u32,
    pub min_enrolled: u32,
    pub enrolled: u32,
    pub votes: u32,
    pub closed: bool,
    pub tally: Vec<u32>,
    pub poll_id: U256,
    pub root: U256,
}

/// Los códigos son parte de la interfaz: nunca se renumeran.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// La cuenta no entró con ese pase.
    NotCheckedIn = 1,
    /// Ya se anotó, con este pase o con otro del mismo evento.
    AlreadyEnrolled = 2,
    /// Se anotaron las 1.024 personas que entran.
    TreeFull = 3,
    /// Un número que no es del campo (o un compromiso en cero): serviría para
    /// votar dos veces.
    NotCanonical = 4,
    /// La raíz no es de esta votación, o ya es muy vieja.
    UnknownRoot = 5,
    AlreadyVoted = 6,
    UnknownOption = 7,
    /// La prueba no vale para estos datos.
    InvalidProof = 8,
    /// La votación cerró.
    Closed = 9,
    /// Todavía hay menos anotados que el mínimo, o la prueba se armó cuando los había.
    TooFew = 10,
    /// Esa credencial no es de este evento.
    UnknownPass = 11,
    BadConfig = 12,
}

#[contractevent]
pub struct Enrolled {
    #[topic]
    pub index: u32,
    pub commitment: U256,
    pub root: U256,
}

#[contractevent]
pub struct Voted {
    #[topic]
    pub choice: u32,
    pub nullifier_hash: U256,
}

#[contractevent]
pub struct PollClosed {
    pub enrolled: u32,
    pub tally: Vec<u32>,
}

#[contract]
pub struct RumboVote;

#[contractimpl]
impl RumboVote {
    /// Se configura una sola vez, al desplegar. `passes` son los contratos de
    /// pase del evento, uno por tipo de credencial. `min_enrolled` es cuánta
    /// gente tiene que haberse anotado para que se pueda votar.
    pub fn __constructor(
        env: Env,
        admin: Address,
        passes: Vec<Address>,
        options: u32,
        min_enrolled: u32,
    ) {
        if passes.is_empty()
            || passes.len() > MAX_PASSES
            || !(2..=MAX_OPTIONS).contains(&options)
            || !(MIN_ENROLLED..=MAX_ENROLLED).contains(&min_enrolled)
        {
            panic_with_error!(&env, Error::BadConfig);
        }

        let mut sponge = PoseidonSponge::<3, Bls12381Fr>::new(&env);
        let mut zeros = vec![&env];
        let mut zero = U256::from_u32(&env, 0);
        for _ in 0..LEVELS {
            zeros.push_back(zero.clone());
            zero = sponge.compute_hash(&vec![&env, zero.clone(), zero]);
        }
        let mut roots = vec![&env];
        for _ in 0..ROOTS {
            roots.push_back(zero.clone());
        }
        let mut tally = vec![&env];
        for _ in 0..options {
            tally.push_back(0u32);
        }

        write(
            &env,
            &DataKey::Tree,
            &Tree {
                next: 0,
                filled: zeros.clone(),
                roots,
            },
        );
        write(&env, &DataKey::Tally, &tally);
        let instance = env.storage().instance();
        instance.set(&DataKey::Closed, &false);
        instance.set(
            &DataKey::Config,
            &Config {
                admin,
                passes,
                options,
                min_enrolled,
                poll_id: poll_id(&env),
                zeros,
            },
        );
    }

    /// Anota a quien entró. Firma la persona. `pass` es el contrato de su
    /// credencial y `commitment`, el hash de sus dos secretos. Una anotación por
    /// cuenta, aunque tenga dos tipos de credencial. Devuelve en qué lugar quedó
    /// (el primero es 0).
    pub fn enroll(
        env: Env,
        pass: Address,
        attendee: Address,
        commitment: U256,
    ) -> Result<u32, Error> {
        attendee.require_auth();
        let config = config(&env);
        if closed(&env) {
            return Err(Error::Closed);
        }
        if !config.passes.contains(&pass) {
            return Err(Error::UnknownPass);
        }
        if !GateClient::new(&env, &pass).status(&attendee).checked_in {
            return Err(Error::NotCheckedIn);
        }
        let enrolled = DataKey::Enrolled(attendee);
        if env.storage().persistent().has(&enrolled) {
            return Err(Error::AlreadyEnrolled);
        }
        canonical(&env, &commitment)?;
        // Zero is the empty place of the tree: enrolling it would not change the root.
        if commitment == U256::from_u32(&env, 0) {
            return Err(Error::NotCanonical);
        }
        let mut tree = tree(&env);
        let index = tree.next;
        if index >= MAX_ENROLLED {
            return Err(Error::TreeFull);
        }

        // Only the path of the new leaf is rebuilt: there is nobody to its right yet,
        // and what is to its left is in `filled`.
        let mut sponge = PoseidonSponge::<3, Bls12381Fr>::new(&env);
        let mut node = commitment.clone();
        for level in 0..LEVELS {
            node = if (index >> level) & 1 == 0 {
                tree.filled.set(level, node.clone());
                sponge.compute_hash(&vec![&env, node, config.zeros.get_unchecked(level)])
            } else {
                sponge.compute_hash(&vec![&env, tree.filled.get_unchecked(level), node])
            };
        }
        tree.next = index + 1;
        tree.roots.set(tree.next % ROOTS, node.clone());
        write(&env, &DataKey::Tree, &tree);

        let mut page = leaf_page(&env, index / LEAF_PAGE);
        page.set(index % LEAF_PAGE, commitment.clone());
        write(&env, &DataKey::Leaves(index / LEAF_PAGE), &page);
        write(&env, &enrolled, &index);
        extend_instance(&env);

        Enrolled {
            index,
            commitment,
            root: node,
        }
        .publish(&env);
        Ok(index)
    }

    /// Cuenta un voto. No pide firma y lo puede mandar cualquiera: lo que vale es
    /// la prueba. `root` es la raíz con la que se armó y `nullifier_hash`, el
    /// número de quien vota en esta votación.
    pub fn vote(
        env: Env,
        root: U256,
        nullifier_hash: U256,
        choice: u32,
        proof: Proof,
    ) -> Result<(), Error> {
        let config = config(&env);
        if closed(&env) {
            return Err(Error::Closed);
        }
        let tree = tree(&env);
        if tree.next < config.min_enrolled {
            return Err(Error::TooFew);
        }
        if choice >= config.options {
            return Err(Error::UnknownOption);
        }
        // Without this, `nullifier_hash + r` would be the same number for the proof and
        // a different one for the list of used numbers: a second vote.
        canonical(&env, &nullifier_hash)?;
        // A root from when two people were enrolled would say that one of those two voted.
        if enrolled_at(&tree, &root)? < config.min_enrolled {
            return Err(Error::TooFew);
        }
        let used = DataKey::Used(nullifier_hash.clone());
        if env.storage().persistent().has(&used) {
            return Err(Error::AlreadyVoted);
        }
        let public = vec![
            &env,
            Bls12381Fr::from_u256(root),
            Bls12381Fr::from_u256(nullifier_hash.clone()),
            Bls12381Fr::from_u256(config.poll_id),
            Bls12381Fr::from_u256(U256::from_u32(&env, choice)),
        ];
        if !verify(&env, &proof, public) {
            return Err(Error::InvalidProof);
        }

        write(&env, &used, &());
        let mut tally = tally(&env);
        tally.set(choice, tally.get_unchecked(choice) + 1);
        write(&env, &DataKey::Tally, &tally);
        extend_instance(&env);
        Voted {
            choice,
            nullifier_hash,
        }
        .publish(&env);
        Ok(())
    }

    /// Cierra la votación: nadie más se anota ni vota. Firma quien la creó. No se
    /// puede reabrir.
    pub fn close(env: Env) -> Result<(), Error> {
        config(&env).admin.require_auth();
        if closed(&env) {
            return Err(Error::Closed);
        }
        env.storage().instance().set(&DataKey::Closed, &true);
        extend_instance(&env);
        PollClosed {
            enrolled: tree(&env).next,
            tally: tally(&env),
        }
        .publish(&env);
        Ok(())
    }

    /// La configuración, cuánta gente se anotó y el conteo.
    pub fn info(env: Env) -> Info {
        let config = config(&env);
        let tree = tree(&env);
        let tally = tally(&env);
        Info {
            admin: config.admin,
            passes: config.passes,
            options: config.options,
            min_enrolled: config.min_enrolled,
            enrolled: tree.next,
            votes: tally.iter().sum(),
            closed: closed(&env),
            tally,
            poll_id: config.poll_id,
            root: tree.roots.get_unchecked(tree.next % ROOTS),
        }
    }

    /// En qué lugar se anotó una cuenta, si se anotó.
    pub fn enrollment(env: Env, attendee: Address) -> Option<u32> {
        env.storage().persistent().get(&DataKey::Enrolled(attendee))
    }

    /// Los compromisos en orden, de `from` en adelante y hasta `count`. Con la
    /// lista entera cualquiera rehace el árbol sin preguntarle nada a Rumbo.
    pub fn leaves(env: Env, from: u32, count: u32) -> Vec<U256> {
        let end = from.saturating_add(count).min(tree(&env).next);
        let mut leaves = vec![&env];
        let mut index = from;
        while index < end {
            let page = leaf_page(&env, index / LEAF_PAGE);
            let stop = end.min((index / LEAF_PAGE + 1) * LEAF_PAGE);
            for i in index..stop {
                leaves.push_back(page.get_unchecked(i % LEAF_PAGE));
            }
            index = stop;
        }
        leaves
    }
}

/// The number of the vote comes from the address of the contract, which in turn
/// depends on the network: a proof made for another vote does not work here. Three
/// bits are dropped so that it always fits in the field.
fn poll_id(env: &Env) -> U256 {
    let address = env.current_contract_address().to_xdr(env);
    let mut id = env.crypto().sha256(&address).to_bytes();
    id.set(0, id.get_unchecked(0) & 0x1f);
    U256::from_be_bytes(env, id.as_ref())
}

fn config(env: &Env) -> Config {
    env.storage().instance().get(&DataKey::Config).unwrap()
}

fn closed(env: &Env) -> bool {
    env.storage().instance().get(&DataKey::Closed).unwrap()
}

fn tree(env: &Env) -> Tree {
    env.storage().persistent().get(&DataKey::Tree).unwrap()
}

fn tally(env: &Env) -> Vec<u32> {
    env.storage().persistent().get(&DataKey::Tally).unwrap()
}

/// A page of commitments. A new one is born whole, filled with zeros, so that it
/// always has the same size.
fn leaf_page(env: &Env, page: u32) -> Vec<U256> {
    env.storage()
        .persistent()
        .get(&DataKey::Leaves(page))
        .unwrap_or_else(|| {
            let mut empty = vec![env];
            for _ in 0..LEAF_PAGE {
                empty.push_back(U256::from_u32(env, 0));
            }
            empty
        })
}

fn write<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey, value: &V) {
    let store = env.storage().persistent();
    store.set(key, value);
    store.extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

/// Only the instance. `instance().extend_ttl` also renews the code, which belongs
/// to every vote, and whoever enrolls first would pay all of that rent.
fn extend_instance(env: &Env) {
    env.deployer().extend_ttl_for_contract_instance(
        env.current_contract_address(),
        TTL_THRESHOLD,
        TTL_EXTEND_TO,
    );
}

fn canonical(env: &Env, value: &U256) -> Result<(), Error> {
    if *value >= Bls12381Fr::modulus(env) {
        return Err(Error::NotCanonical);
    }
    Ok(())
}

/// How many people were enrolled when the tree had that root.
fn enrolled_at(tree: &Tree, root: &U256) -> Result<u32, Error> {
    let place = tree.roots.first_index_of(root).ok_or(Error::UnknownRoot)?;
    let ago = (tree.next % ROOTS + ROOTS - place) % ROOTS;
    // A place that has not been used yet, with the root of the empty tree.
    tree.next.checked_sub(ago).ok_or(Error::UnknownRoot)
}

/// Groth16 over BLS12-381: e(-A, B) * e(alpha, beta) * e(vk_x, gamma) * e(C, delta)
/// has to be 1, with vk_x = IC[0] + the sum of public[i] * IC[i + 1]. The network
/// checks that the points of the proof are on the curve and in the group: if they
/// are not, the whole operation fails before it gets to `InvalidProof`.
fn verify(env: &Env, proof: &Proof, public: Vec<Bls12381Fr>) -> bool {
    let bls = env.crypto().bls12_381();
    let g1 = |bytes: &[u8; 96]| Bls12381G1Affine::from_array(env, bytes);
    let g2 = |bytes: &[u8; 192]| Bls12381G2Affine::from_array(env, bytes);

    let mut points = vec![env];
    for point in &vk::IC[1..] {
        points.push_back(g1(point));
    }
    let vk_x = bls.g1_add(&g1(&vk::IC[0]), &bls.g1_msm(points, public));
    let minus_a = -Bls12381G1Affine::from_bytes(proof.a.clone());
    bls.pairing_check(
        vec![
            env,
            minus_a,
            g1(&vk::ALPHA),
            vk_x,
            Bls12381G1Affine::from_bytes(proof.c.clone()),
        ],
        vec![
            env,
            Bls12381G2Affine::from_bytes(proof.b.clone()),
            g2(&vk::BETA),
            g2(&vk::GAMMA),
            g2(&vk::DELTA),
        ],
    )
}
