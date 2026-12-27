pragma circom 2.1.6;
include "constants.circom";

// El circuito del voto. Prueba esto y nada más:
//
//   "Conozco los dos secretos de una hoja de este árbol, y este es mi número
//    para esta votación."
//
// No dice cuál hoja. Todo va en el campo escalar de BLS12-381 (--prime bls12381).

template Pow5() {
    signal input x;
    signal output y;
    signal x2 <== x * x;
    signal x4 <== x2 * x2;
    y <== x4 * x;
}

// Poseidon de dos entradas, el mismo que calcula el contrato: estado [0, a, b],
// 8 rondas completas y 56 parciales, y sale el primero.
template Hash2() {
    signal input a;
    signal input b;
    signal output y;
    var M[3][3] = MDS();
    var RC[64][3] = ROUND_CONSTANTS();

    signal s[65][3];
    signal t[64][3];
    component sbox[64][3];
    s[0][0] <== 0;
    s[0][1] <== a;
    s[0][2] <== b;
    for (var r = 0; r < 64; r++) {
        for (var i = 0; i < 3; i++) {
            if (r < 4 || r >= 60 || i == 0) {
                sbox[r][i] = Pow5();
                sbox[r][i].x <== s[r][i] + RC[r][i];
                t[r][i] <== sbox[r][i].y;
            } else {
                t[r][i] <== s[r][i] + RC[r][i];
            }
        }
        for (var i = 0; i < 3; i++) {
            s[r + 1][i] <== M[i][0] * t[r][0] + M[i][1] * t[r][1] + M[i][2] * t[r][2];
        }
    }
    y <== s[64][0];
}

// Sube por el árbol: `lados[i]` es 1 si lo que se trae va a la derecha.
template MerkleRoot(levels) {
    signal input leaf;
    signal input lados[levels];
    signal input hermanos[levels];
    signal output root;

    signal node[levels + 1];
    signal left[levels];
    component h[levels];
    node[0] <== leaf;
    for (var i = 0; i < levels; i++) {
        lados[i] * (1 - lados[i]) === 0;
        left[i] <== node[i] + lados[i] * (hermanos[i] - node[i]);
        h[i] = Hash2();
        h[i].a <== left[i];
        h[i].b <== hermanos[i] + node[i] - left[i];
        node[i + 1] <== h[i].y;
    }
    root <== node[levels];
}

template Vote(levels) {
    // Público, en este orden: así sale en las señales y así lo arma el contrato.
    signal input root;
    signal input nullifierHash;
    signal input pollId;
    signal input choice;
    // Secreto: no sale del teléfono. `lados` y `hermanos` son el camino desde la
    // hoja hasta la raíz, y también son secretos: dicen cuál es la hoja.
    signal input nullifier;
    signal input trapdoor;
    signal input lados[levels];
    signal input hermanos[levels];

    component commitment = Hash2();
    commitment.a <== nullifier;
    commitment.b <== trapdoor;

    component tree = MerkleRoot(levels);
    tree.leaf <== commitment.y;
    tree.lados <== lados;
    tree.hermanos <== hermanos;
    root === tree.root;

    component once = Hash2();
    once.a <== nullifier;
    once.b <== pollId;
    nullifierHash === once.y;

    // La opción no entra en ninguna cuenta: esta línea la ata a la prueba, para
    // que quien lleve el voto no la pueda cambiar.
    signal choiceSquared <== choice * choice;
}

component main {public [root, nullifierHash, pollId, choice]} = Vote(10);
