import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  decrypt, encrypt, hashPassword, newTotpSecret, passwordError,
  totp, verifyPassword, verifyTotp,
} from "../lib/security.mjs";

test("guarda contraseñas como hashes y verifica su valor", async () => {
  const stored = await hashPassword("una frase de prueba segura");
  assert.notEqual(stored, "una frase de prueba segura");
  assert.equal(await verifyPassword("una frase de prueba segura", stored), true);
  assert.equal(await verifyPassword("otra frase de prueba", stored), false);
  assert.ok(passwordError("corta"));
  assert.ok(passwordError("123456789012"));
});

test("cifra datos y rechaza alteraciones o datos de otro propietario", () => {
  const key = randomBytes(32);
  const encrypted = encrypt({ amount: 1000 }, key, "payments:a");
  assert.deepEqual(decrypt(encrypted, key, "payments:a"), { amount: 1000 });
  assert.throws(() => decrypt(encrypted, key, "payments:b"));
  const altered = { ...encrypted, content: Buffer.from("alterado").toString("base64") };
  assert.throws(() => decrypt(altered, key, "payments:a"));
});

test("verifica códigos temporales e impide reutilizarlos", () => {
  const secret = newTotpSecret();
  const now = Date.now();
  const step = Math.floor(now / 30000);
  const code = totp(secret, step);
  assert.equal(verifyTotp(secret, code, null, now), step);
  assert.equal(verifyTotp(secret, code, step, now), null);
});
