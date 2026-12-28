import { randomUUID } from "node:crypto";
import QRCode from "qrcode";
import { sql, transaction } from "../../../lib/db.js";
import {
  AuthError, CONSENT_VERSION, audit, checkWrite, cleanup, clearCookie, context,
  createSession, emailAvailable, getDummyHash, getSession, isLocal, json,
  publicUser, rateLimit, readJson, seal, sealData, openData, sendEmail, unseal,
} from "../../../lib/auth.js";
import {
  equal, hash, hashPassword, newTotpSecret, numericCode, passwordError,
  token, verifyPassword, verifyTotp,
} from "../../../lib/security.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const fail = (message, status = 400) => { throw new AuthError(message, status); };

function emailOf(value) {
  if (typeof value !== "string") fail("Escribe un correo electrónico válido.");
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Escribe un correo electrónico válido.");
  return email;
}

function passwordOf(value, email) {
  const error = passwordError(value, email);
  if (error) fail(error);
  return value;
}

function handleError(error) {
  if (error instanceof AuthError) return json({ error: error.message }, error.status);
  console.error("Error en el servicio de cuentas.");
  return json({ error: "No pudimos completar la operación. Inténtalo de nuevo." }, 500);
}

async function legacyAvailable(owner) {
  if (!owner) return false;
  const rows = await sql(
    `select 1 from payment_data p where p.owner = $1
     and not exists (select 1 from app_users u where u.data_owner = p.owner)`,
    [owner],
  );
  return rows.length > 0;
}

export async function GET(request) {
  try {
    const ctx = await context(request);
    const user = await getSession(request, ctx);
    const url = new URL(request.url);
    const section = url.searchParams.get("section");

    if (section === "dev-email") {
      if (!isLocal()) return json({ error: "No disponible." }, 404);
      const rows = await sql("select id, content, created_at from app_dev_emails where created_at > now() - interval '1 hour' order by created_at desc limit 10");
      const emails = [];
      for (const row of rows) emails.push({ id: row.id, ...(await unseal(row.content, `dev-email:${row.id}`)) });
      return json({ emails });
    }

    if (section === "security") {
      if (!user) fail("Inicia sesión para continuar.", 401);
      if (request.headers.get("x-aldia-account") !== user.id) fail("La sesión cambió. Vuelve a cargar la aplicación.", 401);
      const sessions = await sql(
        `select id, device, created_at, last_active_at from app_sessions
         where user_id = $1 and expires_at > now() and last_active_at > now() - interval '30 minutes'
         order by last_active_at desc`,
        [user.id],
      );
      const events = await sql(
        "select id, event, device, created_at from app_security_events where user_id = $1 order by created_at desc limit 15",
        [user.id],
      );
      return json({
        user: publicUser(user),
        sessions: sessions.map((s) => ({ ...s, current: s.id === user.session_id })),
        events,
        recoveryRemaining: (user.recovery_codes || []).length,
        legacyAvailable: await legacyAvailable(ctx.legacyOwner),
      });
    }

    return json({
      user: user ? publicUser(user) : null,
      emailAvailable: emailAvailable(),
      localEmail: isLocal() && !process.env.RESEND_API_KEY?.trim(),
      legacyAvailable: await legacyAvailable(ctx.legacyOwner),
      legacyAccess: Boolean(ctx.legacyOwner) && !emailAvailable(),
    });
  } catch (error) {
    return handleError(error);
  }
}

async function createChallenge({ ctx, kind, userId = null, email = null, code, payload = {}, minutes = 15 }) {
  const id = token();
  await sql("delete from app_challenges where stage = $1 and kind = $2 and (user_id = $3 or (email is not null and email = $4))", [
    ctx.stage, kind, userId, email,
  ]);
  await sql(
    `insert into app_challenges (id, stage, kind, user_id, email, code_hash, payload, expires_at)
     values ($1, $2, $3, $4, $5, $6, $7::jsonb, now() + ($8 * interval '1 minute'))`,
    [id, ctx.stage, kind, userId, email, hash(`${id}:${code || ""}`), JSON.stringify(payload), minutes],
  );
  return id;
}

async function consumeChallenge(ctx, id, kind, code) {
  if (typeof id !== "string" || id.length > 100) fail("El código no es válido o ya venció.");
  const rows = await sql(
    `update app_challenges set attempts = attempts + 1
     where id = $1 and stage = $2 and kind = $3 and expires_at > now() and attempts < 5
     returning *`,
    [id, ctx.stage, kind],
  );
  const challenge = rows[0];
  if (!challenge) fail("El código no es válido o ya venció. Solicita uno nuevo.");
  if (typeof code !== "string" || !equal(challenge.code_hash, hash(`${id}:${code.trim()}`))) {
    fail("El código no es válido o ya venció.");
  }
  const deleted = await sql("delete from app_challenges where id = $1 returning id", [id]);
  if (!deleted.length) fail("El código ya fue utilizado.");
  return challenge;
}

async function verifySecondFactor(userId, code) {
  return transaction(async (tx) => {
    const rows = await tx("select * from app_users where id = $1 for update", [userId]);
    const user = rows[0];
    if (!user) fail("Inicia sesión para continuar.", 401);
    if (!user.totp_secret) return true;
    const normalized = typeof code === "string" ? code.trim().replace(/\s/g, "") : "";
    const secret = await unseal(user.totp_secret, `totp:${user.id}`);
    const step = verifyTotp(secret, normalized, user.totp_last_step);
    if (step !== null) {
      await tx("update app_users set totp_last_step = $2 where id = $1", [user.id, step]);
      return true;
    }
    const recoveryHash = hash(normalized.toUpperCase());
    const codes = user.recovery_codes || [];
    if (codes.includes(recoveryHash)) {
      await tx("update app_users set recovery_codes = $2::jsonb where id = $1", [
        user.id, JSON.stringify(codes.filter((c) => c !== recoveryHash)),
      ]);
      return true;
    }
    fail("El código de verificación no es válido o ya fue utilizado.");
  });
}

async function reauthenticate(user, body) {
  await rateLimit(`reauth:${user.id}`, 8, 15);
  if (!(await verifyPassword(body.password, user.password_hash))) fail("La contraseña actual no es correcta.");
  if (user.totp_secret) await verifySecondFactor(user.id, body.code);
}

async function linkLegacy(userId, ctx) {
  if (!ctx.legacyOwner) fail("No hay pagos anteriores disponibles para vincular.", 403);
  return transaction(async (tx) => {
    await tx("select pg_advisory_xact_lock(hashtext($1))", [ctx.legacyOwner]);
    const users = await tx("select * from app_users where id = $1 for update", [userId]);
    const user = users[0];
    if (!user) fail("Inicia sesión para continuar.", 401);
    const claimed = await tx("select id from app_users where data_owner = $1", [ctx.legacyOwner]);
    if (claimed.length) fail("Estos pagos anteriores ya están vinculados a una cuenta.", 409);
    const legacy = await tx("select data, version from payment_data where owner = $1 for update", [ctx.legacyOwner]);
    if (!legacy.length) fail("No hay pagos anteriores disponibles para vincular.");
    const current = await tx("select data from payment_data where owner = $1 for update", [user.data_owner]);
    if (current.length) {
      const data = await openData(current[0].data, user.data_owner);
      if (data.bills?.length || data.history?.length) {
        fail("Tu cuenta actual ya tiene pagos. Descarga una copia de seguridad de los datos actuales y bórralos en Configuración para poder vincular tus pagos anteriores.", 409);
      }
      await tx("delete from payment_data where owner = $1", [user.data_owner]);
    }
    const data = await openData(legacy[0].data, ctx.legacyOwner);
    await tx(
      "update payment_data set data = $2::jsonb, version = version + 1, updated_at = now() where owner = $1",
      [ctx.legacyOwner, await sealData(data, ctx.legacyOwner)],
    );
    await tx("update app_users set data_owner = $2 where id = $1", [user.id, ctx.legacyOwner]);
  });
}

async function signedIn(user, request, event = "login") {
  const previous = await getSession(request, { stage: user.stage });
  if (previous) await sql("delete from app_sessions where id = $1", [previous.session_id]);
  const cookie = await createSession(user, request);
  await audit(user.id, event, request);
  return json({ user: publicUser(user) }, 200, [cookie]);
}

async function sendCode(email, subject, code, purpose) {
  await rateLimit("email:global", 300, 60);
  await sendEmail(
    email,
    subject,
    `Tu código para ${purpose} en Al día es: ${code}\n\nEste código vence en 15 minutos y solo puede usarse una vez. Si no solicitaste este código, ignora este mensaje.`,
  );
}

export async function POST(request) {
  try {
    checkWrite(request);
    const body = await readJson(request);
    const ctx = await context(request);
    const action = body.action;
    if (typeof action !== "string") fail("Solicitud no válida.");

    if (Math.random() < 0.05) await cleanup();

    if (action === "register") {
      if (!emailAvailable()) fail("El registro estará disponible cuando se configure el envío de correos.", 503);
      const email = emailOf(body.email);
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 80) fail("Escribe tu nombre, con máximo 80 caracteres.");
      const password = passwordOf(body.password, email);
      if (body.consent !== true) fail("Debes aceptar el aviso de privacidad para crear tu cuenta.");
      await rateLimit(`register:${ctx.stage}:${email}`, 5, 60);
      await rateLimit("register:global", 100, 60);
      const passwordHash = await hashPassword(password);
      const existing = await sql("select id from app_users where stage = $1 and email = $2", [ctx.stage, email]);
      const code = numericCode();
      const challenge = await createChallenge({
        ctx, kind: "register", email, code,
        payload: existing.length ? { existing: true } : {
          name, passwordHash, consentAt: new Date().toISOString(),
          linkLegacy: body.linkLegacy === true && ctx.legacyOwner ? ctx.legacyOwner : null,
        },
      });
      if (existing.length) {
        await rateLimit("email:global", 300, 60);
        await sendEmail(email, "Ya tienes una cuenta en Al día", "Alguien intentó crear una cuenta en Al día con este correo, pero ya tienes una cuenta. Inicia sesión o recupera tu contraseña. Si no fuiste tú, ignora este mensaje.");
      } else {
        await sendCode(email, "Verifica tu correo en Al día", code, "verificar tu correo");
      }
      return json({ challenge, message: "Revisa tu correo. Te enviamos instrucciones para continuar." });
    }

    if (action === "verify-register") {
      await rateLimit("verify:global", 1000, 15);
      const challenge = await consumeChallenge(ctx, body.challenge, "register", body.code);
      const p = challenge.payload;
      if (p.existing) fail("El código no es válido o ya venció.");
      const id = randomUUID();
      try {
        await sql(
          `insert into app_users (id, stage, email, name, password_hash, data_owner, consent_at, consent_version)
           values ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [id, ctx.stage, challenge.email, p.name, p.passwordHash, `${ctx.stage}:account:${id}`, p.consentAt, CONSENT_VERSION],
        );
      } catch (error) {
        if (error.code === "23505") fail("No pudimos crear la cuenta. Inicia sesión o recupera tu contraseña.", 409);
        throw error;
      }
      let warning = null;
      if (p.linkLegacy && p.linkLegacy === ctx.legacyOwner) {
        try {
          await linkLegacy(id, ctx);
        } catch {
          warning = "Tu cuenta fue creada, pero no pudimos vincular tus pagos anteriores. Puedes intentarlo de nuevo en Configuración.";
        }
      }
      const user = (await sql("select * from app_users where id = $1", [id]))[0];
      const response = await signedIn(user, request, "register");
      if (warning) {
        const headers = new Headers(response.headers);
        return new Response(JSON.stringify({ user: publicUser(user), warning }), { status: 200, headers });
      }
      return response;
    }

    if (action === "login") {
      const email = emailOf(body.email);
      if (typeof body.password !== "string" || body.password.length > 128) fail("Correo o contraseña incorrectos.", 401);
      await rateLimit(`login:${ctx.stage}:${email}`, 8, 15);
      await rateLimit("login:global", 500, 15);
      const user = (await sql("select * from app_users where stage = $1 and email = $2", [ctx.stage, email]))[0];
      const valid = await verifyPassword(body.password, user ? user.password_hash : await getDummyHash());
      if (!user || !valid) {
        if (user) await audit(user.id, "login_failed", request);
        fail("Correo o contraseña incorrectos.", 401);
      }
      await sql("delete from app_rate_limits where key = $1", [hash(`login:${ctx.stage}:${email}`)]);
      if (user.totp_secret) {
        const challenge = await createChallenge({ ctx, kind: "login", userId: user.id, code: "pending", minutes: 5 });
        return json({ twoFactor: true, challenge });
      }
      return signedIn(user, request);
    }

    if (action === "verify-login") {
      if (typeof body.challenge !== "string") fail("Vuelve a iniciar sesión.", 401);
      const rows = await sql(
        `update app_challenges set attempts = attempts + 1
         where id = $1 and stage = $2 and kind = 'login' and expires_at > now() and attempts < 5
         returning *`,
        [body.challenge, ctx.stage],
      );
      const challenge = rows[0];
      if (!challenge) fail("La verificación venció. Vuelve a iniciar sesión.", 401);
      await rateLimit(`2fa:${challenge.user_id}`, 10, 15);
      await verifySecondFactor(challenge.user_id, body.code);
      const deleted = await sql("delete from app_challenges where id = $1 returning id", [challenge.id]);
      if (!deleted.length) fail("La verificación ya fue utilizada.", 401);
      const user = (await sql("select * from app_users where id = $1 and stage = $2", [challenge.user_id, ctx.stage]))[0];
      if (!user) fail("Vuelve a iniciar sesión.", 401);
      return signedIn(user, request);
    }

    if (action === "forgot") {
      if (!emailAvailable()) fail("La recuperación por correo aún no está disponible.", 503);
      const email = emailOf(body.email);
      await rateLimit(`forgot:${ctx.stage}:${email}`, 3, 15);
      await rateLimit("forgot:global", 100, 60);
      const user = (await sql("select * from app_users where stage = $1 and email = $2", [ctx.stage, email]))[0];
      const code = numericCode();
      const challenge = await createChallenge({
        ctx, kind: "reset", userId: user?.id || null, email, code,
        payload: user ? {} : { missing: true },
      });
      if (user) await sendCode(email, "Recupera tu contraseña de Al día", code, "recuperar tu contraseña");
      return json({ challenge, message: "Si existe una cuenta con ese correo, recibirás un código para recuperar tu contraseña." });
    }

    if (action === "reset") {
      const password = passwordOf(body.password);
      const challenge = await consumeChallenge(ctx, body.challenge, "reset", body.code);
      if (!challenge.user_id) fail("El código no es válido o ya venció.");
      const user = (await sql("select * from app_users where id = $1", [challenge.user_id]))[0];
      if (!user) fail("El código no es válido o ya venció.");
      passwordOf(password, user.email);
      const passwordHash = await hashPassword(password);
      await transaction(async (tx) => {
        await tx("update app_users set password_hash = $2 where id = $1", [user.id, passwordHash]);
        await tx("delete from app_sessions where user_id = $1", [user.id]);
        await tx("delete from app_challenges where user_id = $1", [user.id]);
      });
      await audit(user.id, "password_reset", request);
      return json({ message: "Contraseña actualizada. Inicia sesión con tu nueva contraseña." }, 200, [clearCookie()]);
    }

    if (action === "logout") {
      const user = await getSession(request, ctx);
      if (user) {
        await sql("delete from app_sessions where id = $1", [user.session_id]);
        await audit(user.id, "logout", request);
      }
      return json({ ok: true }, 200, [clearCookie()]);
    }

    const user = await getSession(request, ctx, { touch: true });
    if (!user) fail("Tu sesión terminó. Inicia sesión de nuevo.", 401);
    if (request.headers.get("x-aldia-account") !== user.id) fail("La sesión cambió. Vuelve a cargar la aplicación.", 401);

    if (action === "touch") return json({ ok: true });

    if (action === "revoke-sessions") {
      if (body.sessionId === "others") {
        await sql("delete from app_sessions where user_id = $1 and id <> $2", [user.id, user.session_id]);
      } else if (typeof body.sessionId === "string" && body.sessionId !== user.session_id) {
        await sql("delete from app_sessions where user_id = $1 and id = $2", [user.id, body.sessionId]);
      } else {
        fail("Sesión no válida.");
      }
      await audit(user.id, "sessions_revoked", request);
      return json({ ok: true });
    }

    if (action === "change-password") {
      const password = passwordOf(body.newPassword, user.email);
      await reauthenticate(user, body);
      const passwordHash = await hashPassword(password);
      await transaction(async (tx) => {
        await tx("update app_users set password_hash = $2 where id = $1", [user.id, passwordHash]);
        await tx("delete from app_sessions where user_id = $1", [user.id]);
        await tx("delete from app_challenges where user_id = $1", [user.id]);
      });
      return signedIn(user, request, "password_changed");
    }

    if (action === "2fa-setup") {
      if (user.totp_secret) fail("La verificación en dos pasos ya está activada.");
      await reauthenticate(user, body);
      const secret = newTotpSecret();
      await sql("update app_users set totp_pending = $2 where id = $1", [
        user.id, JSON.stringify(await seal(secret, `totp:${user.id}`)),
      ]);
      const uri = `otpauth://totp/${encodeURIComponent(`Al día:${user.email}`)}?secret=${secret}&issuer=${encodeURIComponent("Al día")}&algorithm=SHA1&digits=6&period=30`;
      const qr = await QRCode.toDataURL(uri, { margin: 1, width: 220 });
      return json({ secret, qr });
    }

    if (action === "2fa-enable") {
      await rateLimit(`2fa-enable:${user.id}`, 8, 15);
      if (user.totp_secret || !user.totp_pending) fail("Vuelve a iniciar la configuración de verificación en dos pasos.");
      const secret = await unseal(user.totp_pending, `totp:${user.id}`);
      const step = verifyTotp(secret, body.code);
      if (step === null) fail("El código no es válido. Revisa tu aplicación de autenticación.");
      const recovery = Array.from({ length: 8 }, () => {
        const raw = token(9).replace(/[-_]/g, "A").toUpperCase();
        return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
      });
      await transaction(async (tx) => {
        const updated = await tx(
          `update app_users set totp_secret = totp_pending, totp_pending = null,
           totp_last_step = $2, recovery_codes = $3::jsonb
           where id = $1 and totp_secret is null and totp_pending = $4 returning id`,
          [user.id, step, JSON.stringify(recovery.map(hash)), user.totp_pending],
        );
        if (!updated.length) fail("La configuración cambió. Vuelve a intentarlo.", 409);
        await tx("delete from app_sessions where user_id = $1 and id <> $2", [user.id, user.session_id]);
      });
      await audit(user.id, "2fa_enabled", request);
      return json({ recoveryCodes: recovery, user: { ...publicUser(user), twoFactor: true } });
    }

    if (action === "2fa-disable") {
      if (!user.totp_secret) fail("La verificación en dos pasos no está activada.");
      await reauthenticate(user, body);
      await transaction(async (tx) => {
        await tx("update app_users set totp_secret = null, totp_pending = null, totp_last_step = null, recovery_codes = '[]'::jsonb where id = $1", [user.id]);
        await tx("delete from app_sessions where user_id = $1 and id <> $2", [user.id, user.session_id]);
      });
      await audit(user.id, "2fa_disabled", request);
      return json({ ok: true });
    }

    if (action === "link-legacy") {
      await linkLegacy(user.id, ctx);
      await audit(user.id, "legacy_linked", request);
      return json({ ok: true });
    }

    if (action === "delete-account") {
      if (body.confirmation !== "ELIMINAR") fail("Escribe ELIMINAR para confirmar.");
      await reauthenticate(user, body);
      await transaction(async (tx) => {
        const rows = await tx("select data_owner from app_users where id = $1 for update", [user.id]);
        if (!rows.length) fail("Inicia sesión para continuar.", 401);
        await tx("delete from payment_data where owner = $1", [rows[0].data_owner]);
        await tx("delete from app_users where id = $1", [user.id]);
      });
      return json({ ok: true }, 200, [clearCookie()]);
    }

    fail("Solicitud no válida.");
  } catch (error) {
    return handleError(error);
  }
}
