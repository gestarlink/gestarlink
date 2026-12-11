import { useEffect, useRef, useState } from "react";
import { postApi } from "./api.js";

const OWNER_STORAGE = "gestarlink-radar-owner-v1";
const TOKEN_RE = /^[a-f0-9]{64}$/;
const POLL_MS = 2000;
const STALE_MS = 15000;

function gpsError(code) {
  if (code === 1) return "Permita o acesso à localização nas configurações do navegador e tente novamente.";
  if (code === 2) return "Localização indisponível. Ative o GPS e tente novamente.";
  return "O GPS demorou para responder. Vá para uma área aberta e tente novamente.";
}

function currentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Este navegador não oferece localização. Abra o Radar no Chrome."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      (error) => reject(new Error(gpsError(error.code))),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  });
}

function getInviteToken(value) {
  const text = value.trim();
  try {
    const url = new URL(text);
    const invite = new URLSearchParams(url.hash.slice(1));
    const token = invite.get("convite");
    const sessionId = invite.get("sessao");
    return token && TOKEN_RE.test(token) && sessionId ? { token, sessionId } : null;
  } catch {
    return null;
  }
}

function toPosition(latitude, longitude, accuracy) {
  return { latitude, longitude, accuracy: accuracy || 0 };
}

function distanceMeters(a, b) {
  const radians = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * radians;
  const dLng = (b.longitude - a.longitude) * radians;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) *
      Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function shouldSend(previous, next, now) {
  return !previous || now - previous.time >= 10000 ||
    (now - previous.time >= 2000 && distanceMeters(previous.position, next) >= 8);
}

function readOwnerStorage() {
  try {
    const value = JSON.parse(localStorage.getItem(OWNER_STORAGE) || "null");
    if (value && TOKEN_RE.test(value.ownerToken) && TOKEN_RE.test(value.viewerToken) && value.sessionId) return value;
  } catch {
    // Storage may be unavailable in private browsing.
  }
  return null;
}

export function useRadar() {
  const [mode, setMode] = useState("share");
  const [owner, setOwner] = useState(null);
  const [viewer, setViewer] = useState("");
  const [viewerSessionId, setViewerSessionId] = useState("");
  const [session, setSession] = useState(null);
  const [position, setPosition] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [network, setNetwork] = useState(true);
  const [wantGps, setWantGps] = useState(false);
  const [now, setNow] = useState(Date.now());
  const latestFix = useRef(null);
  const lastSent = useRef(null);
  const sending = useRef(false);
  const actionVersion = useRef(0);

  useEffect(() => {
    const invite = new URLSearchParams(window.location.hash.slice(1));
    const token = invite.get("convite");
    const sessionId = invite.get("sessao");
    if (token && TOKEN_RE.test(token) && sessionId) {
      setViewer(token);
      setViewerSessionId(sessionId);
      setMode("follow");
    } else {
      setOwner(readOwnerStorage());
    }
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    const offline = () => setNetwork(false);
    const online = () => setNetwork(true);
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => {
      window.clearInterval(clock);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, []);

  useEffect(() => {
    if (mode === "demo") return undefined;
    const token = mode === "follow" ? viewer : owner && owner.ownerToken;
    if (!token) {
      setSession(null);
      setPosition(null);
      return undefined;
    }
    let disposed = false;
    let timer;
    async function poll() {
      try {
        const result = await postApi("/api/sessions/read", {
          token,
          sessionId: mode === "share" ? owner.sessionId : viewerSessionId,
          role: mode === "share" ? "owner" : "viewer",
        });
        if (disposed) return;
        setSession(result);
        setNetwork(true);
        if (typeof result.latitude === "number" && typeof result.longitude === "number") {
          const next = toPosition(result.latitude, result.longitude, result.accuracy);
          setPosition((previous) =>
            previous &&
            previous.latitude === next.latitude &&
            previous.longitude === next.longitude &&
            previous.accuracy === next.accuracy
              ? previous
              : next,
          );
        } else {
          setPosition(null);
        }
        if (["ended", "expired", "invalid"].includes(result.status)) {
          setWantGps(false);
          return;
        }
      } catch {
        if (!disposed) setNetwork(false);
      }
      if (!disposed) timer = window.setTimeout(poll, POLL_MS);
    }
    void poll();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [mode, viewer, viewerSessionId, owner]);

  useEffect(() => {
    if (mode !== "demo") return undefined;
    setSession(null);
    setError("");
    let step = 0;
    const tick = () => {
      const angle = step++ * 0.055;
      setPosition({
        latitude: -9.9741 + Math.sin(angle) * 0.0028,
        longitude: -67.8128 + Math.cos(angle) * 0.0034,
        accuracy: 15,
      });
    };
    tick();
    const timer = window.setInterval(tick, 1500);
    return () => {
      window.clearInterval(timer);
      setPosition(null);
    };
  }, [mode]);

  const sessionStatus = session && session.status;
  const ownerToken = owner && owner.ownerToken;
  useEffect(() => {
    if (!ownerToken || !wantGps || mode !== "share" || sessionStatus !== "active") return undefined;
    let disposed = false;
    async function send() {
      const fix = latestFix.current;
      const sent = lastSent.current;
      if (!fix || sending.current || !shouldSend(sent, fix, Date.now())) return;
      sending.current = true;
      const version = actionVersion.current;
      try {
        const result = await postApi("/api/sessions/update", {
          token: ownerToken,
          sessionId: owner.sessionId,
          action: "position",
          position: fix,
        });
        if (!disposed && version === actionVersion.current) {
          setSession(result);
          setNetwork(true);
          setError("");
          lastSent.current = { position: fix, time: Date.now() };
          if (result.status !== "active") {
            setWantGps(false);
            setPosition(null);
          }
        }
      } catch {
        if (!disposed) {
          setNetwork(false);
          setError("Sem conexão. O Radar tentará atualizar quando o sinal voltar.");
        }
      } finally {
        sending.current = false;
      }
    }
    const watch = navigator.geolocation.watchPosition(
      (fix) => {
        if (disposed) return;
        const next = toPosition(fix.coords.latitude, fix.coords.longitude, fix.coords.accuracy);
        latestFix.current = next;
        setPosition(next);
        void send();
      },
      (gps) => {
        if (!disposed) {
          setError(gpsError(gps.code));
          setWantGps(false);
        }
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
    void send();
    const heartbeat = window.setInterval(send, 2000);
    return () => {
      disposed = true;
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(heartbeat);
    };
  }, [ownerToken, owner && owner.sessionId, wantGps, mode, sessionStatus]);

  useEffect(() => {
    if (!wantGps || mode !== "share" || sessionStatus !== "active" || !("wakeLock" in navigator)) return undefined;
    let disposed = false;
    let lock = null;
    async function acquire() {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (disposed) await next.release();
        else lock = next;
      } catch {
        // Optional browser feature.
      }
    }
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      disposed = true;
      if (lock) void lock.release();
      document.removeEventListener("visibilitychange", acquire);
    };
  }, [wantGps, mode, sessionStatus]);

  async function start() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const fix = await currentPosition();
      const created = await postApi("/api/sessions", {});
      const credentials = { ownerToken: created.ownerToken, viewerToken: created.viewerToken, sessionId: created.sessionId };
      try {
        localStorage.setItem(OWNER_STORAGE, JSON.stringify(credentials));
      } catch {
        setError("O navegador não salvou a sessão. Mantenha esta aba aberta.");
      }
      latestFix.current = toPosition(fix.coords.latitude, fix.coords.longitude, fix.coords.accuracy);
      lastSent.current = null;
      setPosition(latestFix.current);
      setOwner(credentials);
      setSession(created.session);
      setMode("share");
      setWantGps(true);
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : "Não foi possível iniciar.");
    } finally {
      setBusy(false);
    }
  }

  async function act(action) {
    if (!owner) return;
    setBusy(true);
    setError("");
    actionVersion.current += 1;
    if (action !== "resume") setWantGps(false);
    try {
      const result = await postApi("/api/sessions/update", { token: owner.ownerToken, sessionId: owner.sessionId, action });
      setSession(result);
      setPosition(null);
      latestFix.current = null;
      lastSent.current = null;
      if (action === "resume" && result.status === "active") setWantGps(true);
      if (action === "end") {
        localStorage.removeItem(OWNER_STORAGE);
        setOwner(null);
        setNotice("Compartilhamento encerrado. A localização foi removida.");
      }
    } catch {
      setError(
        action === "end"
          ? "O GPS parou neste aparelho, mas não foi possível encerrar no servidor. Tente novamente."
          : "Não foi possível alterar a sessão. Verifique a conexão e tente novamente.",
      );
    } finally {
      setBusy(false);
    }
  }

  function changeMode(next) {
    if (owner && session && ["active", "paused"].includes(session.status)) return;
    setError("");
    setNotice("");
    setViewer("");
    setPosition(null);
    setSession(null);
    setMode(next);
  }

  return {
    mode,
    changeMode,
    owner,
    viewer,
    viewerSessionId,
    setViewer,
    setViewerSessionId,
    session,
    position,
    busy,
    error,
    setError,
    notice,
    network,
    wantGps,
    now,
    start,
    act,
  };
}

export { getInviteToken, STALE_MS };
