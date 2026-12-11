import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Crosshair,
  FlaskConical,
  Link2,
  LocateFixed,
  MapPin,
  Navigation,
  Pause,
  Play,
  Radio,
  Radar,
  Share2,
  ShieldCheck,
  Signal,
  Smartphone,
  Square,
  WifiOff,
  Copy,
} from "lucide-react";
import RadarMap from "./RadarMap.jsx";
import { getInviteToken, STALE_MS, useRadar } from "./useRadar.js";

function Button({ children, variant = "primary", className = "", ...props }) {
  return (
    <button className={"button button-" + variant + " " + className} {...props}>
      {children}
    </button>
  );
}

function App() {
  const radar = useRadar();
  const {
    mode,
    owner,
    viewer,
    session,
    position,
    busy,
    error,
    notice,
    network,
    wantGps,
    now,
  } = radar;
  const [consent, setConsent] = useState(false);
  const [inviteInput, setInviteInput] = useState("");
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [focusKey, setFocusKey] = useState(0);
  const demo = mode === "demo";
  const ongoing = Boolean(owner && session && ["active", "paused"].includes(session.status));
  const age = session && session.updatedAt
    ? Math.max(0, Math.floor((now - Date.parse(session.updatedAt)) / 1000))
    : null;
  const stale = !demo && (
    !network ||
    (session && session.updatedAt && now - Date.parse(session.updatedAt) > STALE_MS)
  );
  const live = Boolean(position && (demo || (!stale && session && session.status === "active")));
  const terminal = session && ["expired", "invalid", "ended"].includes(session.status);
  const inviteLink = owner && origin
    ? origin + "/#convite=" + owner.viewerToken + "&sessao=" + owner.sessionId
    : "";
  const remainingMinutes = session && session.expiresAt
    ? Math.min(240, Math.max(0, Math.ceil((Date.parse(session.expiresAt) - now) / 60000)))
    : 0;

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const status = demo
    ? "Demonstração"
    : !network
      ? "Sem conexão"
      : session && session.status === "paused"
        ? "Compartilhamento pausado"
        : session && session.status === "ended"
          ? "Compartilhamento encerrado"
          : session && session.status === "expired"
            ? "Sessão expirada"
            : session && session.status === "invalid"
              ? "Convite inválido"
              : position && session && !session.updatedAt
                ? "Enviando posição"
                : position && stale
                  ? "Sinal desatualizado"
                  : position
                    ? "Localização ao vivo"
                    : "Aguardando localização";

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      radar.setError("Não foi possível copiar. Selecione o link e copie manualmente.");
    }
  }

  async function shareInvite() {
    if (!navigator.share) {
      await copyInvite();
      return;
    }
    try {
      await navigator.share({
        title: "Acompanhe pelo GestarLink Radar",
        text: "Estou compartilhando minha localização durante a entrega. O convite expira em até 4 horas.",
        url: inviteLink,
      });
    } catch (shareError) {
      if (!(shareError instanceof DOMException && shareError.name === "AbortError")) {
        radar.setError("Não foi possível compartilhar. Use a opção Copiar link.");
      }
    }
  }

  function join(event) {
    event.preventDefault();
    const invite = getInviteToken(inviteInput);
    if (!invite) {
      radar.setError("Cole um convite válido do GestarLink Radar.");
      return;
    }
    radar.setError("");
    radar.setViewer(invite.token);
    radar.setViewerSessionId(invite.sessionId);
  }

  function useAnotherInvite() {
    radar.setViewer("");
    radar.setViewerSessionId("");
    setInviteInput("");
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  return (
    <div className={"radar-app" + (ongoing || viewer || demo ? " is-focused" : "")}>
      <header className="app-header">
        <a
          href="/"
          className="brand"
          aria-label="GestarLink Radar início"
          onClick={(event) => {
            if (ongoing) event.preventDefault();
          }}
        >
          <span className="brand-icon"><Radar size={31} strokeWidth={1.7} /></span>
          <span className="brand-copy">
            <span className="brand-name">GestarLink <strong>Radar</strong></span>
            <span className="brand-tagline">CONECTADOS EM CADA CAMINHO</span>
          </span>
        </a>
        <div className="header-meta">
          <span className="location-chip"><MapPin size={14} />Rio Branco, Acre</span>
          <span className="privacy-chip"><ShieldCheck size={14} />Por sua escolha</span>
        </div>
      </header>

      <main className="app-main">
        <section className="control-panel" aria-label="Controles do compartilhamento">
          <div className="eyebrow">SEU CAMINHO. SUA ESCOLHA.</div>
          <h1 className="panel-title">Perto, mesmo<br />de longe.</h1>
          <p className="panel-copy">
            Mais tranquilidade em cada entrega.<br />
            Compartilhe o caminho, sem histórico.
          </p>

          <div className="mode-tabs" role="group" aria-label="Modo do Radar">
            <Button
              variant="tab"
              data-active={mode === "share"}
              disabled={ongoing || busy}
              onClick={() => radar.changeMode("share")}
            >
              <Navigation size={15} />Compartilhar
            </Button>
            <Button
              variant="tab"
              data-active={mode === "follow"}
              disabled={ongoing || busy}
              onClick={() => radar.changeMode("follow")}
            >
              <Radio size={15} />Acompanhar
            </Button>
          </div>

          {mode === "share" && (
            <>
              <div className="section-label">{ongoing ? "SEU COMPARTILHAMENTO" : "QUEM VAI COMPARTILHAR"}</div>
              <div className="identity-row">
                <span className="avatar">J</span>
                <span className="identity-copy">
                  <strong>Jay <span className="subtle">(você)</span></strong>
                  <small>{ongoing ? wantGps ? "GPS ativo neste aparelho" : "GPS pausado neste aparelho" : "Pronto para a próxima entrega"}</small>
                </span>
                <span className="live-pill"><i className={"status-dot" + (ongoing && wantGps ? "" : " muted")} />{ongoing && wantGps ? "Ao vivo" : "Parado"}</span>
              </div>
              {terminal && (
                <div className="inline-notice">
                  {session.status === "expired"
                    ? "Esta sessão expirou. Inicie uma nova para compartilhar novamente."
                    : session.status === "invalid"
                      ? "Esta sessão não existe mais. Inicie um novo compartilhamento."
                      : "Compartilhamento encerrado. A localização foi removida."}
                </div>
              )}
              {!ongoing ? (
                <>
                  <label className="consent-row">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(event) => setConsent(event.target.checked)}
                    />
                    <span>
                      Concordo em compartilhar minha localização ao vivo com <strong>qualquer pessoa que tenha o link</strong>, até eu encerrar ou a sessão expirar em 4 horas.
                    </span>
                  </label>
                  <Button
                    className="primary-action"
                    disabled={!consent || busy}
                    onClick={() => void radar.start()}
                  >
                    <LocateFixed size={17} />
                    {busy ? "Obtendo localização…" : "Compartilhar minha localização"}
                    {!busy && <ArrowRight className="action-arrow" size={17} />}
                  </Button>
                  <div className="action-footnote"><ShieldCheck size={13} />O GPS só começa com sua permissão</div>
                </>
              ) : (
                <>
                  <div className="section-label invite-heading">CONVITE PARA SARA</div>
                  <div className="invite-display" aria-label="Link de convite">{inviteLink}</div>
                  <div className="share-actions">
                    <Button variant="outline" onClick={() => void copyInvite()}>
                      {copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copiado" : "Copiar link"}
                    </Button>
                    <Button variant="outline" onClick={() => void shareInvite()}>
                      <Share2 size={16} />Enviar convite
                    </Button>
                  </div>
                  <Button
                    variant="secondary"
                    className="primary-action"
                    disabled={busy}
                    onClick={() => void radar.act(wantGps ? "pause" : "resume")}
                  >
                    {wantGps ? <Pause size={16} /> : <Play size={16} />}
                    {busy ? "Atualizando…" : wantGps ? "Pausar localização" : "Retomar localização"}
                  </Button>
                  <Button
                    variant="quiet"
                    className="end-action"
                    disabled={busy}
                    onClick={() => void radar.act("end")}
                  >
                    <Square size={14} />Encerrar compartilhamento
                  </Button>
                  <div className="action-footnote">Expira em {Math.floor(remainingMinutes / 60)}h {remainingMinutes % 60}min</div>
                </>
              )}
            </>
          )}

          {mode === "follow" && (
            <>
              <div className="section-label">O CAMINHO CHEGA ATÉ VOCÊ</div>
              <div className="identity-row">
                <span className="avatar sara-avatar">S</span>
                <span className="identity-copy">
                  <strong>Sara</strong>
                  <small>Acompanhe com um convite de Jay</small>
                </span>
                <Link2 className="identity-link" size={18} />
              </div>
              {!viewer ? (
                <form onSubmit={join}>
                  <label htmlFor="invite-link" className="field-label">Link de convite</label>
                  <textarea
                    id="invite-link"
                    rows={3}
                    className="invite-input"
                    placeholder="Cole aqui o link que Jay enviou"
                    value={inviteInput}
                    onChange={(event) => setInviteInput(event.target.value)}
                  />
                  <Button type="submit" className="primary-action" disabled={!inviteInput.trim()}>
                    <Radio size={17} />Acompanhar localização<ArrowRight className="action-arrow" size={17} />
                  </Button>
                  <div className="action-footnote"><ShieldCheck size={13} />Seu próprio GPS não é usado</div>
                </form>
              ) : (
                <>
                  <div className="inline-notice" role="status">
                    {terminal
                      ? session.status === "expired"
                        ? "Este convite expirou. Peça um novo link a Jay."
                        : session.status === "ended"
                          ? "Jay encerrou o compartilhamento. A localização foi removida."
                          : "Este convite não existe ou expirou. Peça um novo link a Jay."
                      : !session
                        ? "Conectando ao compartilhamento…"
                        : session.status === "paused"
                          ? "Jay pausou a localização. Aguarde a retomada."
                          : "Você acompanha Jay. Sua localização não é compartilhada."}
                  </div>
                  <Button variant="outline" className="primary-action" onClick={useAnotherInvite}>
                    <Link2 size={16} />Usar outro convite
                  </Button>
                </>
              )}
            </>
          )}

          {demo && (
            <>
              <div className="section-label cyan-text">MODO DE DEMONSTRAÇÃO</div>
              <div className="identity-row">
                <span className="avatar demo-avatar"><FlaskConical size={19} /></span>
                <span className="identity-copy"><strong>Entrega simulada</strong><small>Rio Branco, Acre</small></span>
                <span className="simulation-pill">SIMULAÇÃO</span>
              </div>
              <p className="demo-caption">Este ponto é fictício. Nenhuma localização real é acessada ou enviada.</p>
              <Button variant="secondary" className="primary-action" onClick={() => radar.changeMode("share")}>
                <ArrowRight size={16} />Voltar ao compartilhamento
              </Button>
            </>
          )}

          {error && <div className="inline-notice error-notice" role="alert">{error}</div>}
          {notice && <div className="inline-notice" role="status">{notice}</div>}
          {!network && !error && (
            <div className="inline-notice" role="status">Sem conexão. A posição pode estar desatualizada. Tentando reconectar…</div>
          )}

          <div className="trip-tip">
            <Smartphone size={16} />
            <span><strong>Mantenha esta tela aberta durante a entrega.</strong><br />O navegador pode parar o GPS em segundo plano ou com a tela bloqueada. Para rastreamento confiável em segundo plano, será necessário um app nativo.</span>
          </div>

          {!demo && !ongoing && (
            <Button variant="quiet" className="demo-link" onClick={() => radar.changeMode("demo")}>
              <FlaskConical size={15} />Ver demonstração<ChevronRight size={15} className="action-arrow" />
            </Button>
          )}

          <footer className="panel-footer">
            <div className="privacy-line"><ShieldCheck size={14} />Sem histórico. Sem rastreadores. Você no controle.</div>
            <div className="panel-bottom"><span>GESTARLINK RADAR</span><span>FEITO PARA CONECTAR</span></div>
          </footer>
        </section>

        <section className="map-region" aria-label="Mapa de acompanhamento">
          <RadarMap position={position} demo={demo} focusKey={focusKey} />
          <div className="map-top">
            <div className="map-chip">
              <i className={"status-dot" + (demo || live ? "" : stale ? " warning" : " muted")} />
              {demo ? "SIMULAÇÃO" : live ? "AO VIVO" : "RADAR EM ESPERA"}
              <span className="map-city">Rio Branco, AC</span>
            </div>
            <div className="map-chip secondary-chip"><ShieldCheck size={13} />{demo ? "Dados simulados" : "Sem histórico"}</div>
          </div>
          {!position && (
            <div className="empty-map">
              <div className="radar-empty-icon"><LocateFixed size={31} strokeWidth={1.4} /></div>
              <strong>{status}</strong>
              <span>{mode === "follow" ? "A posição de Jay aparecerá aqui." : "Seu próximo caminho começa aqui."}</span>
            </div>
          )}
          <div className="map-bottom">
            <div className="map-status">
              <div className={"signal-icon" + (live ? " signal-live" : "")}>
                {network ? <Signal size={21} /> : <WifiOff size={21} />}
              </div>
              <div className="signal-copy">
                <strong>{status}</strong>
                <span>
                  {demo
                    ? "Posição fictícia · nenhuma transmissão real"
                    : position
                      ? "Atualizado " + (age === null ? "há pouco" : "há " + age + "s") + " · precisão ± " + Math.round(position.accuracy) + " m"
                      : "Nenhuma localização está sendo exibida"}
                </span>
              </div>
              <div className="map-stat">
                <small>PRECISÃO</small><strong>{position ? "± " + Math.round(position.accuracy) + " m" : "—"}</strong>
              </div>
              <div className="map-stat update-stat">
                <small>ATUALIZAÇÃO</small><strong>{demo ? "Simulada" : age === null ? "—" : age + "s atrás"}</strong>
              </div>
            </div>
            <Button
              variant="icon"
              aria-label="Centralizar mapa"
              title="Centralizar mapa"
              onClick={() => setFocusKey((value) => value + 1)}
            >
              <Crosshair size={18} />
            </Button>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
