// snarkjs no trae tipos: acá va lo único que se usa.
declare module "snarkjs" {
  import type { Prover } from "@/lib/voto/prueba.ts";
  export const groth16: Prover;
}
