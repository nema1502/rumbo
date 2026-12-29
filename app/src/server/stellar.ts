// In English: everything that talks to the Stellar testnet. The RPC and Horizon clients, the server's accounts that pay
// every fee, how a transaction is simulated, signed, sent and waited for, and the calls to rumbo-pass. The code is in
// stellar/, one file per subject, and the rest of the app imports it from here.
//
// Hablar con la red de prueba de Stellar: RPC y Horizon, las cuentas del servidor que pagan las
// comisiones de todo, y los helpers del contrato rumbo-pass (contracts/rumbo-pass). Nada de acá
// corre en el navegador.
//
// El código está en stellar/, un archivo por tema, y esta es la puerta: el resto de la app importa de acá y no de las
// piezas. Lo que una pieza exporta y no figura en esta lista es solo para las demás.
//
// Cómo se paga una operación del contrato: la transacción la arma y la firma el servidor. La fuente, que
// paga la comisión, es un canal (canales.ts) o la patrocinadora. Lo que el contrato le pide a la persona
// (register, buy) o a la puerta (check_in, redeem) se firma como autorización aparte, con su cuenta. Así
// ninguna cuenta de persona necesita XLM.
//
// Cada evento tiene su propio contrato, con el precio fijo: por eso los helpers reciben el id del
// contrato (viene del tipo de entrada, o del evento). El despliegue de muestra deja dos, uno gratis
// y uno pago, en contracts/rumbo-pass/deploy/testnet.json.

// El contrato de un evento: inscribirse, comprar, entrar, canjear y leer cómo está.
export { chargesOtherAsset, rumboPass, type EventInfoOnChain, type PassStatusOnChain } from "./stellar/rumbo-pass.ts";

// Llamar a cualquier contrato: simular, dejar un margen (leaveRoom), firmar, mandar y leer.
export {
  CONTRACT_FN,
  EXTERNAL_AUTH_VALID_LEDGERS,
  buildInvoke,
  invoke,
  invokePresigned,
  keypairSigner,
  prepareExternalAuth,
  readContract,
  submitSponsored,
  type AuthSigner,
  type BadgeFn,
  type ContractFn,
  type GateFn,
  type PoolFn,
  type PreparedAuth,
  type VoteFn,
} from "./stellar/llamadas.ts";

// Mandar una transacción ya firmada y saber cómo terminó.
export {
  SEND_RETRY_DELAYS_MS,
  SOLANA_SETTLE_MS,
  TX_TIMEOUT_SECONDS,
  sendAndWait,
  sleepMs,
  trackIssuance,
  transactionOutcome,
  type SubmitHooks,
  type TxOutcome,
  type TxResult,
  type TxSender,
} from "./stellar/envio.ts";

// Con qué cuenta sale cada una: la patrocinadora en su turno, o un canal.
export { CHANNEL_TURN, prepareChannels, sendingLanes, withFreshSequence, withSource, withSponsorLock } from "./stellar/turnos.ts";

// Pagos, líneas de confianza y cuentas nuevas.
export { MAX_OPERATIONS, NEW_ACCOUNT_XLM, createAccounts, submitClassic } from "./stellar/clasicas.ts";

// Las cuentas: si existen, cuánto tienen, friendbot y el XLM de la patrocinadora.
export {
  ASSET_DECIMALS,
  FRIENDBOT_TIMEOUT_MS,
  SPONSOR_FLOOR_XLM,
  SPONSOR_LOW_XLM,
  SPONSOR_MAX_PURCHASE_XLM,
  accountExists,
  askFriendbot,
  existingAccounts,
  friendbotTimeoutMs,
  fromStroops,
  fundWithFriendbot,
  getBalance,
  hasTrustline,
  keepSponsorFunded,
  spendableXlm,
  toStroops,
} from "./stellar/cuentas.ts";

// El USDC de prueba: cuál es, cuánto cuesta y cómo se compra.
export {
  CIRCLE_TEST_USDC,
  MAX_XLM_PER_USDC,
  USDC_PRICE_MARGIN,
  UsdcUnavailable,
  buyUsdc,
  getIssuer,
  getTestAsset,
  initialTestUsdc,
  ownUsdcIssuer,
  quoteUsdc,
  type TestAsset,
  type UsdcProblem,
  type UsdcPurchase,
  type UsdcQuote,
} from "./stellar/usdc.ts";

// Que una cuenta exista, acepte el USDC y le alcance para inscribirse.
export { walletChain } from "./stellar/cuenta-propia.ts";

// Los contratos de muestra que ya están en la red.
export { deployInfoPath, readDeployInfo, requireContractId, resolveContractId, type DeployInfo, type DeployedEvent } from "./stellar/despliegue.ts";

// Los errores, con el nombre que les da el contrato.
export {
  CONTRACT_ERRORS,
  ContractError,
  ExpiredTransaction,
  OutdatedSimulation,
  PERMANENT_CONTRACT_ERRORS,
  StaleSequence,
  SubmissionRejected,
  isAlreadyDone,
  isContractError,
  isPermanentContractError,
  type ContractErrorCode,
  type ContractErrorName,
} from "./stellar/errores.ts";

// El nodo, Horizon y las llaves del servidor.
export { INCLUSION_FEE, NETWORK_PASSPHRASE, getGate, getHorizon, getRpc, getSponsor, isBehind } from "./stellar/red.ts";
