import {
  createCipheriv, createDecipheriv, createHash, createHmac,
  randomBytes, randomInt, scrypt as scryptCallback, timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

export const token = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const hash = (value) => createHash("sha256").update(String(value)).digest("hex");
export const numericCode = () => String(randomInt(0, 100000000)).padStart(8, "0");

export function equal(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password.normalize("NFKC"), salt, 64, {
    N: 32768, r: 8, p: 3, maxmem: 128 * 1024 * 1024,
  });
  return `scrypt$32768$8$3$${salt.toString("base64")}$${derived.toString("base64")}`;
}

export async function verifyPassword(password, stored) {
  if (typeof password !== "string" || password.length > 128 || typeof stored !== "string") return false;
  const [algorithm, n, r, p, salt, expected] = stored.split("$");
  if (algorithm !== "scrypt" || !salt || !expected) return false;
  const derived = await scrypt(password.normalize("NFKC"), Buffer.from(salt, "base64"), 64, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: 128 * 1024 * 1024,
  });
  return timingSafeEqual(derived, Buffer.from(expected, "base64"));
}

const COMMON = new Set([
  "123456789012", "1234567890123", "12345678901234", "password1234",
  "password12345", "contraseña123", "contrasena123", "qwertyuiop12",
  "qwerty123456", "111111111111", "000000000000", "abcdefghijkl",
  "administrador", "1234567890ab", "passwordpassword",
]);

export function passwordError(password, email = "") {
  if (typeof password !== "string" || password.length < 12) return "La contraseña debe tener al menos 12 caracteres.";
  if (password.length > 128) return "La contraseña debe tener máximo 128 caracteres.";
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(password) || (email && lower === email.toLowerCase())) {
    return "Elige una contraseña menos común o una frase más larga.";
  }
  return null;
}

export function encrypt(value, key, context) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return {
    encrypted: 1,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    content: encrypted.toString("base64"),
  };
}

export function decrypt(value, key, context) {
  if (!value || value.encrypted !== 1) throw new Error("Encrypted data is invalid.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(value.iv, "base64"));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(Buffer.from(value.tag, "base64"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(value.content, "base64")), decipher.final()]);
  return JSON.parse(decrypted.toString("utf8"));
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) output += ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(input) {
  let bits = 0;
  let value = 0;
  const output = [];
  for (const char of input.replace(/=+$/, "").toUpperCase()) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error("Invalid base32.");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return Buffer.from(output);
}

export function newTotpSecret() {
  return base32Encode(randomBytes(20));
}

export function totp(secret, step = Math.floor(Date.now() / 30000)) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  const code = (digest.readUInt32BE(offset) & 0x7fffffff) % 1000000;
  return String(code).padStart(6, "0");
}

export function verifyTotp(secret, code, lastStep = null, now = Date.now()) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / 30000);
  for (const step of [current, current - 1, current + 1]) {
    if (lastStep != null && step <= Number(lastStep)) continue;
    if (equal(totp(secret, step), code)) return step;
  }
  return null;
}
