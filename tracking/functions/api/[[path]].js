const SESSION_ID_PATTERN = /^[0-9a-f-]{36}$/i;

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  if (url.pathname === "/api/health" && request.method === "GET") {
    return json({ ok: true, app: "GestarLink Radar" });
  }
  if (!url.pathname.startsWith("/api/")) return json({ error: "Recurso não encontrado." }, 404);
  if (request.method !== "POST") return json({ error: "Método não permitido." }, 405);

  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) return json({ error: "Origem não autorizada." }, 403);

  let body;
  try {
    const raw = await request.text();
    if (raw.length > 8192) return json({ error: "Requisição muito grande." }, 413);
    body = JSON.parse(raw || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid");
  } catch {
    return json({ error: "Envie os dados em formato JSON válido." }, 400);
  }

  let sessionId = body.sessionId;
  let actionPath = url.pathname.slice("/api/".length);
  if (actionPath === "sessions") {
    sessionId = crypto.randomUUID();
    actionPath = "create";
    body = { sessionId };
  } else if (actionPath === "sessions/read") {
    actionPath = "read";
  } else if (actionPath === "sessions/update") {
    actionPath = "update";
  } else {
    return json({ error: "Recurso não encontrado." }, 404);
  }

  if (typeof sessionId !== "string" || !SESSION_ID_PATTERN.test(sessionId)) {
    return json({ status: "invalid" });
  }

  try {
    const id = env.RADAR_STATE.idFromName(sessionId);
    const session = env.RADAR_STATE.get(id);
    return await session.fetch(
      new Request(`https://radar.internal/${actionPath}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  } catch {
    return json({ error: "O Radar está temporariamente indisponível. Tente novamente." }, 503);
  }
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
