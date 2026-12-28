import { sql, transaction } from "../../../lib/db.js";
import { initialData, validateData } from "../../../lib/model.mjs";
import { AuthError, context, emailAvailable, getSession, openData, sealData } from "../../../lib/auth.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY = 4 * 1024 * 1024;

function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

async function viewer(request) {
  try {
    const ctx = await context(request);
    const expected = request.headers.get("x-aldia-account");
    const user = await getSession(request, ctx, { touch: request.headers.get("x-aldia-activity") === "1" });

    if (user) {
      if (expected !== user.id) {
        return json({ error: "La sesión cambió. Vuelve a iniciar sesión.", sessionExpired: true }, 401);
      }
      return { owner: user.data_owner, userId: user.id };
    }

    // Temporary access for the existing private owner while email delivery is not configured.
    if (expected === "legacy" && ctx.legacyOwner) {
      if (emailAvailable()) return json({ error: "Inicia sesión para ver y guardar tus pagos.", sessionExpired: true }, 401);
      const claimed = await sql("select 1 from app_users where data_owner = $1", [ctx.legacyOwner]);
      if (!claimed.length) return { owner: ctx.legacyOwner, userId: null };
    }

    return json({ error: "Inicia sesión para ver y guardar tus pagos.", sessionExpired: true }, 401);
  } catch (error) {
    if (error instanceof AuthError) return json({ error: error.message }, error.status);
    console.error("No se pudo verificar la sesión.");
    return json({ error: "No pudimos verificar tu sesión. Inténtalo de nuevo." }, 500);
  }
}

async function readData(owner, query = sql) {
  const rows = await query("select data, version from payment_data where owner = $1", [owner]);
  return rows[0]
    ? { data: await openData(rows[0].data, owner), version: rows[0].version }
    : { data: initialData(), version: 0 };
}

export async function GET(request) {
  const access = await viewer(request);
  if (access instanceof Response) return access;
  try {
    return json(await readData(access.owner));
  } catch {
    console.error("No se pudieron leer los datos de pagos.");
    return json({ error: "No pudimos cargar tus pagos. Inténtalo de nuevo." }, 500);
  }
}

async function readBody(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_BODY) throw new RangeError("too large");
  if (!request.body) throw new SyntaxError("empty");
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      throw new RangeError("too large");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function PUT(request) {
  const access = await viewer(request);
  if (access instanceof Response) return access;
  const owner = access.owner;

  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (
    (site !== null && site !== "same-origin" && site !== "none") ||
    (site === null && (!origin || origin === "null"))
  ) {
    return json({ error: "Solicitud no permitida." }, 403);
  }
  if (!(request.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) {
    return json({ error: "Formato de solicitud no permitido." }, 415);
  }

  let data;
  let version;
  try {
    const body = await readBody(request);
    if (!body || !Number.isInteger(body.version) || body.version < 0) throw new Error("Versión no válida.");
    version = body.version;
    data = validateData(body.data);
  } catch (error) {
    if (error instanceof RangeError) return json({ error: "Hay demasiados datos para guardar." }, 413);
    return json({ error: error instanceof SyntaxError ? "Los datos no son válidos." : error.message || "Los datos no son válidos." }, 400);
  }

  try {
    const serialized = await sealData(data, owner);
    return await transaction(async (tx) => {
      await tx("select pg_advisory_xact_lock(hashtext($1))", [owner]);
      if (access.userId) {
        const users = await tx("select data_owner from app_users where id = $1 for update", [access.userId]);
        if (!users.length || users[0].data_owner !== owner) {
          return json({ error: "La sesión cambió. Vuelve a cargar la aplicación.", sessionExpired: true }, 401);
        }
      } else {
        const claimed = await tx("select 1 from app_users where data_owner = $1", [owner]);
        if (claimed.length) return json({ error: "Inicia sesión para continuar.", sessionExpired: true }, 401);
      }

      const rows =
        version === 0
          ? await tx(
              "insert into payment_data (owner, data, version) values ($1, $2::jsonb, 1) on conflict (owner) do nothing returning version",
              [owner, serialized],
            )
          : await tx(
              "update payment_data set data = $2::jsonb, version = version + 1, updated_at = now() where owner = $1 and version = $3 returning version",
              [owner, serialized, version],
            );
      if (!rows.length) {
        return json(
          { error: "Tus pagos cambiaron en otra pestaña o dispositivo. Actualizamos la información; revisa y repite el cambio.", ...(await readData(owner, tx)) },
          409,
        );
      }
      return json({ data, version: rows[0].version });
    });
  } catch {
    console.error("No se pudieron guardar los datos de pagos.");
    return json({ error: "No pudimos guardar los cambios. Inténtalo de nuevo." }, 500);
  }
}
