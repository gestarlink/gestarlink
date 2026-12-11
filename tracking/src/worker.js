const TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const SESSION_TTL_SECONDS = 4 * 60 * 60;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return handleApi(request, env, url);
    }
    const asset = await env.ASSETS.fetch(request);
    const headers = new Headers(asset.headers);
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Permissions-Policy", "geolocation=(self)");
    return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
  },

  async scheduled(event, env, ctx) {
    const nowSeconds = Math.floor(Date.now() / 1000);
    await env.DB.prepare("DELETE FROM tracking_sessions WHERE expires_at <= ?")
      .bind(nowSeconds)
      .run();
  },
};

async function handleApi(request, env, url) {
  if (request.method === "GET" && url.pathname === "/api/health") {
    return json({ ok: true, app: "GestarLink Radar" });
  }
  if (request.method !== "POST") {
    return json({ error: "Método não permitido." }, 405);
  }
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) {
    return json({ error: "Origem não autorizada." }, 403);
  }
  const body = await readJson(request);
  if (body instanceof Response) return body;

  try {
    if (url.pathname === "/api/sessions") {
      return await createSession(env);
    }
    if (url.pathname === "/api/sessions/read") {
      return await readSession(env, body);
    }
    if (url.pathname === "/api/sessions/update") {
      return await updateSession(env, body);
    }
    return json({ error: "Recurso não encontrado." }, 404);
  } catch {
    return json({ error: "O Radar está temporariamente indisponível. Tente novamente." }, 500);
  }
}

async function readJson(request) {
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return json({ error: "Envie os dados em formato JSON." }, 415);
  }
  const raw = await request.text();
  if (raw.length > 8192) return json({ error: "Requisição muito grande." }, 413);
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return json({ error: "Dados inválidos." }, 400);
    }
    return value;
  } catch {
    return json({ error: "Dados inválidos." }, 400);
  }
}

async function createSession(env) {
  const now = Math.floor(Date.now() / 1000);
  const ownerToken = randomToken();
  const viewerToken = randomToken();
  const sessionId = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO tracking_sessions (id, owner_hash, viewer_hash, status, created_at, expires_at) VALUES (?, ?, ?, 'active', ?, ?)",
  )
    .bind(sessionId, await hashToken(ownerToken), await hashToken(viewerToken), now, now + SESSION_TTL_SECONDS)
    .run();
  return json({
    session: {
      id: sessionId,
      status: "active",
      expiresAt: new Date((now + SESSION_TTL_SECONDS) * 1000).toISOString(),
      updatedAt: null,
      latitude: null,
      longitude: null,
      accuracy: null,
    },
    ownerToken,
    viewerToken,
  });
}

async function readSession(env, body) {
  if (!validToken(body.token) || !["owner", "viewer"].includes(body.role)) {
    return json({ status: "invalid" });
  }
  const column = body.role === "owner" ? "owner_hash" : "viewer_hash";
  const row = await env.DB.prepare(
    "SELECT id, status, latitude, longitude, accuracy, updated_at, expires_at FROM tracking_sessions WHERE " + column + " = ?",
  )
    .bind(await hashToken(body.token))
    .first();
  if (!row) return json({ status: "invalid" });
  if (row.expires_at <= Math.floor(Date.now() / 1000)) {
    await env.DB.prepare("DELETE FROM tracking_sessions WHERE id = ?").bind(row.id).run();
    return json({ status: "expired" });
  }
  return json(publicSession(row));
}

async function updateSession(env, body) {
  if (!validToken(body.token) || !["position", "pause", "resume", "end"].includes(body.action)) {
    return json({ error: "Sessão ou ação inválida." }, 400);
  }
  const row = await env.DB.prepare(
    "SELECT id, status, latitude, longitude, accuracy, updated_at, expires_at FROM tracking_sessions WHERE owner_hash = ?",
  )
    .bind(await hashToken(body.token))
    .first();
  if (!row) return json({ status: "invalid" });
  if (row.expires_at <= Math.floor(Date.now() / 1000)) {
    await env.DB.prepare("DELETE FROM tracking_sessions WHERE id = ?").bind(row.id).run();
    return json({ status: "expired" });
  }
  if (row.status === "ended") return json({ status: "ended" });

  const now = Date.now();
  if (body.action === "position") {
    const point = body.position;
    if (!validPosition(point)) return json({ error: "Posição inválida." }, 400);
    if (row.status !== "active") return json(publicSession(row));
    if (row.updated_at && now - row.updated_at < 1000) return json(publicSession(row));
    await env.DB.prepare(
      "UPDATE tracking_sessions SET latitude = ?, longitude = ?, accuracy = ?, updated_at = ? WHERE id = ? AND status = 'active'",
    )
      .bind(point.latitude, point.longitude, point.accuracy, now, row.id)
      .run();
  } else if (body.action === "pause" || body.action === "end") {
    const status = body.action === "end" ? "ended" : "paused";
    await env.DB.prepare(
      "UPDATE tracking_sessions SET status = ?, latitude = NULL, longitude = NULL, accuracy = NULL, updated_at = ? WHERE id = ?",
    )
      .bind(status, now, row.id)
      .run();
  } else {
    await env.DB.prepare(
      "UPDATE tracking_sessions SET status = 'active', latitude = NULL, longitude = NULL, accuracy = NULL, updated_at = NULL WHERE id = ?",
    )
      .bind(row.id)
      .run();
  }

  const updated = await env.DB.prepare(
    "SELECT id, status, latitude, longitude, accuracy, updated_at, expires_at FROM tracking_sessions WHERE id = ?",
  )
    .bind(row.id)
    .first();
  return json(updated ? publicSession(updated) : { status: "invalid" });
}

function publicSession(row) {
  return {
    id: row.id,
    status: row.status,
    expiresAt: new Date(row.expires_at * 1000).toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    latitude: row.status === "active" ? row.latitude : null,
    longitude: row.status === "active" ? row.longitude : null,
    accuracy: row.status === "active" ? row.accuracy : null,
  };
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function validToken(token) {
  return typeof token === "string" && TOKEN_PATTERN.test(token);
}

function validPosition(position) {
  return Boolean(
    position &&
      Number.isFinite(position.latitude) &&
      position.latitude >= -90 &&
      position.latitude <= 90 &&
      Number.isFinite(position.longitude) &&
      position.longitude >= -180 &&
      position.longitude <= 180 &&
      Number.isFinite(position.accuracy) &&
      position.accuracy >= 0 &&
      position.accuracy <= 100000,
  );
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "Pragma": "no-cache",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
