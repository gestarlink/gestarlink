const TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const SESSION_KEY = "session";
const SESSION_TTL_SECONDS = 4 * 60 * 60;

export class RadarSession {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    if (request.method !== "POST") return json({ error: "Método não permitido." }, 405);
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Dados inválidos." }, 400);
    }

    const path = new URL(request.url).pathname;
    if (path === "/create") return this.create(body);
    if (path === "/read") return this.read(body);
    if (path === "/update") return this.update(body);
    return json({ error: "Recurso não encontrado." }, 404);
  }

  async alarm() {
    await this.state.storage.deleteAll();
  }

  async create(body) {
    if (!isSessionId(body.sessionId)) return json({ error: "Sessão inválida." }, 400);
    const existing = await this.state.storage.get(SESSION_KEY);
    if (existing) return json({ error: "Esta sessão já existe." }, 409);

    const now = Math.floor(Date.now() / 1000);
    const ownerToken = randomToken();
    const viewerToken = randomToken();
    const session = {
      id: body.sessionId,
      status: "active",
      ownerHash: await hashToken(ownerToken),
      viewerHash: await hashToken(viewerToken),
      latitude: null,
      longitude: null,
      accuracy: null,
      updatedAt: null,
      expiresAt: now + SESSION_TTL_SECONDS,
    };
    await this.state.storage.put(SESSION_KEY, session);
    await this.state.storage.setAlarm(session.expiresAt * 1000);

    return json({
      session: publicSession(session),
      ownerToken,
      viewerToken,
      sessionId: session.id,
    });
  }

  async read(body) {
    const session = await this.getValidSession(body.sessionId);
    if (!session) return json({ status: "invalid" });
    if (!validToken(body.token) || !["owner", "viewer"].includes(body.role)) {
      return json({ status: "invalid" });
    }
    const key = body.role === "owner" ? "ownerHash" : "viewerHash";
    if ((await hashToken(body.token)) !== session[key]) return json({ status: "invalid" });
    if (this.expired(session)) return this.expire();
    return json(publicSession(session));
  }

  async update(body) {
    const session = await this.getValidSession(body.sessionId);
    if (!session || !validToken(body.token)) return json({ status: "invalid" });
    if ((await hashToken(body.token)) !== session.ownerHash) return json({ status: "invalid" });
    if (this.expired(session)) return this.expire();
    if (!["position", "pause", "resume", "end"].includes(body.action)) {
      return json({ error: "Sessão ou ação inválida." }, 400);
    }
    if (session.status === "ended") return json(publicSession(session));

    const now = Date.now();
    if (body.action === "position") {
      if (!validPosition(body.position)) return json({ error: "Posição inválida." }, 400);
      if (session.status === "active" && (!session.updatedAt || now - session.updatedAt >= 1000)) {
        session.latitude = body.position.latitude;
        session.longitude = body.position.longitude;
        session.accuracy = body.position.accuracy;
        session.updatedAt = now;
      }
    } else if (body.action === "pause" || body.action === "end") {
      session.status = body.action === "end" ? "ended" : "paused";
      session.latitude = null;
      session.longitude = null;
      session.accuracy = null;
      session.updatedAt = now;
    } else {
      session.status = "active";
      session.latitude = null;
      session.longitude = null;
      session.accuracy = null;
      session.updatedAt = null;
    }

    await this.state.storage.put(SESSION_KEY, session);
    return json(publicSession(session));
  }

  async getValidSession(sessionId) {
    if (!isSessionId(sessionId)) return null;
    const session = await this.state.storage.get(SESSION_KEY);
    return session && session.id === sessionId ? session : null;
  }

  expired(session) {
    return session.expiresAt <= Math.floor(Date.now() / 1000);
  }

  async expire() {
    await this.state.storage.deleteAll();
    return json({ status: "expired" });
  }
}

export default {
  async fetch() {
    return json({ error: "Serviço interno." }, 404);
  },
};

function publicSession(session) {
  return {
    id: session.id,
    status: session.status,
    expiresAt: new Date(session.expiresAt * 1000).toISOString(),
    updatedAt: session.updatedAt ? new Date(session.updatedAt).toISOString() : null,
    latitude: session.status === "active" ? session.latitude : null,
    longitude: session.status === "active" ? session.longitude : null,
    accuracy: session.status === "active" ? session.accuracy : null,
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

function isSessionId(value) {
  return typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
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
