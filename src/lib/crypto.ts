import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";

const scrypt = (pw: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scryptCb(pw, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));
export const token = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const safeEqual = (a: string, b: string) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
export async function hashPassword(pw: string) { const salt = randomBytes(16); return `${salt.toString("hex")}:${(await scrypt(pw, salt)).toString("hex")}`; }
export async function verifyPassword(pw: string, stored: string) { const [s, h] = stored.split(":"); return timingSafeEqual(await scrypt(pw, Buffer.from(s, "hex")), Buffer.from(h, "hex")); }
export const sign = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest("hex");

// TOTP (RFC 6238, SHA-1, 6 digits, 30 seconds)
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const newTotpSecret = () => [...randomBytes(32)].map((b) => B32[b & 31]).join("");
function hotp(secret: string, step: number) {
  let bits = ""; for (const c of secret) bits += B32.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", key).update(msg).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
}
/** Returns the matched time step (store it so a code cannot be replayed) or null. */
export function verifyTotp(secret: string, code: string, lastStep: number | null, now = Date.now()) {
  const step = Math.floor(now / 30000);
  for (const s of [step, step - 1, step + 1]) if (s > (lastStep ?? 0) && safeEqual(hotp(secret, s), code)) return s;
  return null;
}
export const totpNow = (secret: string) => hotp(secret, Math.floor(Date.now() / 30000));
