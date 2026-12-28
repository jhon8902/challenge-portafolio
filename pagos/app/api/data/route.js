import { requireIdentity } from "../../../cursor/identity.js";
import { sql } from "../../../lib/db.js";
import { initialData, validateData } from "../../../lib/model.mjs";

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
  const identity = await requireIdentity(request);
  if (identity instanceof Response) {
    return json({ error: "Inicia sesión para ver y guardar tus pagos." }, 401);
  }
  if (identity.kind !== "person") {
    return json({ error: "Esta aplicación está disponible para usuarios personales." }, 403);
  }
  return `${identity.stage === "preview" ? "preview" : "production"}:${identity.sub}`;
}

async function readData(owner) {
  const rows = await sql("select data, version from payment_data where owner = $1", [owner]);
  return rows[0] ? { data: rows[0].data, version: rows[0].version } : { data: initialData(), version: 0 };
}

export async function GET(request) {
  const owner = await viewer(request);
  if (owner instanceof Response) return owner;
  try {
    return json(await readData(owner));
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
  const buffer = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(buffer));
}

export async function PUT(request) {
  const owner = await viewer(request);
  if (owner instanceof Response) return owner;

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
    const serialized = JSON.stringify(data);
    const rows =
      version === 0
        ? await sql(
            "insert into payment_data (owner, data, version) values ($1, $2::jsonb, 1) on conflict (owner) do nothing returning data, version",
            [owner, serialized],
          )
        : await sql(
            "update payment_data set data = $2::jsonb, version = version + 1, updated_at = now() where owner = $1 and version = $3 returning data, version",
            [owner, serialized, version],
          );
    if (!rows.length) {
      return json(
        { error: "Tus pagos cambiaron en otra pestaña o dispositivo. Actualizamos la información; revisa y repite el cambio.", ...(await readData(owner)) },
        409,
      );
    }
    return json(rows[0]);
  } catch {
    console.error("No se pudieron guardar los datos de pagos.");
    return json({ error: "No pudimos guardar los cambios. Inténtalo de nuevo." }, 500);
  }
}
