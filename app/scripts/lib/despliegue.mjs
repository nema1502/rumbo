// Lo que pnpm setup:dev decide antes de tocar la red, sin red ni archivos: qué despliegue le sirve a esta máquina
// (el de muestra o uno propio) y qué quiere decir un error al leer un contrato. Va aparte del guion para poder
// probarlo (tests/setup-dev-modo.test.mjs): de estas decisiones depende que la máquina que tiene las llaves del
// despliegue de muestra no arme nunca un despliegue propio pagando con esa cuenta, y que un tropiezo del nodo no
// termine en contratos desplegados de más.

/** Las cinco llaves de .env.local, con el nombre con el que se guardan sus claves públicas en un despliegue. */
export const KEY_NAMES = {
  sponsor: "STELLAR_SPONSOR_SECRET",
  gate: "STELLAR_GATE_SECRET",
  issuer: "STELLAR_ISSUER_SECRET",
  organizer: "STELLAR_ORGANIZER_SECRET",
  treasury: "STELLAR_TREASURY_SECRET",
};

const samePathOn = (platform) => (a, b) => (platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);

/** Las claves públicas del despliegue de muestra: sus cuatro cuentas y el emisor de su USDC. */
function samplePublicKeys(sample) {
  return [sample?.accounts?.sponsor, sample?.accounts?.gate, sample?.accounts?.organizer, sample?.accounts?.treasury, sample?.asset?.issuer].filter((key) => typeof key === "string" && key);
}

/**
 * Qué despliegue le sirve a esta máquina.
 *
 *   sample      el despliegue de muestra (contracts/rumbo-pass/deploy/testnet.json), o null si no se pudo leer
 *   circle      el emisor del USDC de Circle en la red de prueba: ese se compra, y no hace falta la llave de nadie
 *   keys        las claves públicas de las llaves de .env.local: { sponsor, gate, issuer, organizer, treasury }, con
 *               null en la que falta (el guion la genera; la del emisor, solo si hace falta un USDC propio)
 *   configured  la ruta absoluta de RUMBO_DEPLOY_JSON, o null si no está definida
 *   localPath   la ruta absoluta del despliegue propio (data/despliegue-local.json)
 *
 * Devuelve:
 *   own           true si hay que armar (o revisar) un despliegue propio; false si se usa el de muestra o el que se
 *                 eligió a mano
 *   sampleServes  si el de muestra sirve con estas llaves: su puerta, que firma entradas y canjes, y, si no cobra con
 *                 el USDC de Circle, el emisor del suyo, que da el saldo. Las otras cuentas solo pagan o reciben
 *   problem       null, o por qué no se puede armar el despliegue propio con estas llaves: alguna es del despliegue
 *                 de muestra. Esas cuentas las usa otro servidor; dos máquinas mandando con la misma cuenta que paga
 *                 se pisan el número de secuencia. El guion corta ahí, antes de tocar la red
 */
export function deployMode({ sample, circle, keys, configured, localPath, platform = process.platform }) {
  const givesBalance = Boolean(sample?.asset?.issuer) && (sample.asset.issuer === circle || keys.issuer === sample.asset.issuer);
  const sampleServes = Boolean(sample) && Boolean(keys.gate) && keys.gate === sample.accounts?.gate && givesBalance;
  // Despliegue propio: si ya se usa el de data/, o si no hay otro elegido a mano y el de muestra no sirve con estas llaves.
  const own = configured ? samePathOn(platform)(configured, localPath) : Boolean(sample) && !sampleServes;
  if (!own) return { own, sampleServes, problem: null };

  const ofSample = new Set(samplePublicKeys(sample));
  const shared = Object.entries(KEY_NAMES)
    .filter(([name]) => keys[name] && ofSample.has(keys[name]))
    .map(([, envName]) => envName);
  if (shared.length === 0) return { own, sampleServes, problem: null };
  if (sampleServes) {
    return {
      own,
      sampleServes,
      problem:
        "the keys in .env.local are the ones of the shared sample deployment, and RUMBO_DEPLOY_JSON points to a deployment of this clone. With these keys it does not make its own: remove the RUMBO_DEPLOY_JSON line from .env.local and run it again.",
    };
  }
  return {
    own,
    sampleServes,
    problem: `.env.local mixes keys of the shared sample deployment (${shared.join(", ")}) with others that are not, or that are missing, and a deployment cannot be made with that mix. If this machine owns the sample deployment, restore its whole .env.local. If not, delete the STELLAR_*_SECRET lines from .env.local and run it again: new ones are created.`,
  };
}

/**
 * Con qué USDC de prueba cobra el despliegue propio de este clon: el de Circle, o uno que emite el clon.
 *
 *   problem   null si ahora mismo se puede comprar el de Circle; si no, por qué no: "no_path", "price" o "network"
 *   previous  el emisor del USDC del despliegue propio que ya había, o null
 *   circle    el emisor del de Circle
 *
 * Si nadie lo vende o el precio está fuera de lugar, uno propio: con el de Circle no se podría comprar ninguna entrada.
 * Si solo falla la red, los contratos que ya cobran con el de Circle se quedan: cambiarlos por un tropiezo dejaría al
 * evento de muestra con otros contratos.
 */
export function usdcOfClone({ problem, previous, circle }) {
  if (!problem) return "circle";
  return problem === "network" && previous === circle ? "circle" : "own";
}

/**
 * Si el error de leer un contrato dice que ese contrato no está en la red, o que no es un rumbo-pass (no tiene la
 * función que se le pidió). Cualquier otro error de simulación (el nodo que contesta mal un momento) no dice nada
 * del contrato: con uno de esos no se da el contrato por perdido ni se despliega otro en su lugar.
 */
export function saysNotOurContract(error) {
  const text = `${error?.message ?? ""} ${error?.detail ?? ""}`;
  return /Error\(Storage, MissingValue\)|non-existing value for contract instance|Error\(WasmVm, MissingValue\)|non-existent contract function|symbol not found in slice of strs/i.test(text);
}
