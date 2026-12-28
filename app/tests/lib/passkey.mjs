// Autenticador ES256 local y descubrible. La verificación en el servidor no se simula.
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { isoCBOR } from "@simplewebauthn/server/helpers";

const hash = (data) => createHash("sha256").update(data).digest();
const encode = (data) => Buffer.from(data).toString("base64url");
const cbor = (fields) => Buffer.from(isoCBOR.encode(new Map(fields)));

export function llave() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const { x, y } = publicKey.export({ format: "jwk" });
  const cose = cbor([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(x, "base64url")], [-3, Buffer.from(y, "base64url")]]);
  const raw = randomBytes(32);
  const id = encode(raw);
  let handle;
  return (options, { origin = "https://rumbo.test", rp = "rumbo.test", uv = true, crossOrigin = false, counter = 0, userHandle = handle } = {}) => {
    const create = !!options.user;
    const type = create ? "webauthn.create" : "webauthn.get";
    const client = Buffer.from(JSON.stringify({ type, challenge: options.challenge, origin, crossOrigin }));
    const count = Buffer.alloc(4);
    count.writeUInt32BE(counter);
    const auth = Buffer.concat([hash(rp), Buffer.from([1 | (uv ? 4 : 0) | (create ? 64 : 0)]), count]);
    const response = { clientDataJSON: encode(client) };
    if (create) {
      handle = options.user.id;
      const authData = Buffer.concat([auth, Buffer.alloc(16), Buffer.from([0, raw.length]), raw, cose]);
      response.attestationObject = encode(cbor([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
    } else {
      response.userHandle = userHandle;
      response.authenticatorData = encode(auth);
      response.signature = encode(sign("sha256", Buffer.concat([auth, hash(client)]), privateKey));
    }
    return { id, rawId: id, type: "public-key", response, clientExtensionResults: { credProps: { rk: true } } };
  };
}
