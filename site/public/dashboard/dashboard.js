"use strict";

const $ = (selector, root) => (root || document).querySelector(selector);
const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));
const state = { prospects: [], drafts: [], overview: null, selected: null, activeDraft: null, filters: {} };
const stageLabels = { new: "Novo", qualified: "Qualificado", contacted: "Contatado", proposal: "Proposta", won: "Fechado", lost: "Encerrado" };
const stageOrder = ["new", "qualified", "contacted", "proposal", "won", "lost"];

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}
function showToast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => el.classList.remove("show"), 3000);
}
function showLogin(message) {
  $("#dashboard-app").hidden = true;
  $("#login-screen").hidden = false;
  $("#login-error").textContent = message || "";
}
function showApp() {
  $("#login-screen").hidden = true;
  $("#dashboard-app").hidden = false;
}
async function api(path, options) {
  const opts = options || {};
  const headers = Object.assign({ "content-type": "application/json" }, opts.headers || {});
  const response = await fetch("/api/admin/prospecting/" + path, {
    method: opts.method || "GET",
    credentials: "same-origin",
    headers: headers,
    body: opts.body || undefined
  });
  let data = {};
  try { data = await response.json(); } catch (_) {}
  if (response.status === 401) {
    const error = new Error(data.error || "Entre para continuar.");
    error.unauthorized = true;
    throw error;
  }
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir a solicitação.");
  return data;
}
function openView(name) {
  $$(".view").forEach(el => { el.hidden = el.id !== "view-" + name; });
  $$(".nav-item").forEach(el => el.classList.toggle("active", el.dataset.view === name));
  const titles = { overview: "Visão geral", prospects: "Prospectos", drafts: "Demonstrações", insights: "Insights de nicho" };
  $("#page-title").textContent = titles[name] || "Radar comercial";
  if (name === "drafts") loadDrafts().catch(handleError);
}
function handleError(error) {
  if (error && error.unauthorized) return showLogin("Sua sessão expirou. Entre novamente.");
  showToast(error && error.message ? error.message : "Ocorreu um erro.");
}
async function loadData() {
  const overview = await api("overview");
  const result = await api("prospects");
  state.overview = overview;
  state.prospects = result.prospects || [];
  state.drafts = overview.recent_drafts || [];
  showApp();
  renderOverview();
  renderProspects();
  renderDrafts();
}
async function loadDrafts() {
  const result = await api("drafts");
  state.drafts = result.drafts || [];
  renderDrafts();
}
function renderOverview() {
  const data = state.overview || {};
  $("#metric-total").textContent = data.total || 0;
  $("#metric-qualified").textContent = data.qualified || 0;
  $("#metric-drafts").textContent = data.draft_count || 0;
  $("#metric-consented").textContent = data.whatsapp_authorized || 0;
  const counts = data.stages || {};
  const max = Math.max(1, ...stageOrder.map(key => Number(counts[key] || 0)));
  $("#stage-summary").innerHTML = stageOrder.map(key => {
    const count = Number(counts[key] || 0);
    return '<div class="stage-row"><span class="stage-label">' + stageLabels[key] + '</span><span class="stage-track"><i style="width:' + Math.round(count * 100 / max) + '%"></i></span><span class="stage-count">' + count + '</span></div>';
  }).join("");
  const regions = data.regions || [];
  $("#region-summary").innerHTML = regions.length ? regions.slice(0, 6).map(item =>
    '<div class="region-row"><span class="region-label">' + escapeHtml(item.municipality || "Sem município") + ', ' + escapeHtml(item.state || "--") + '</span><span class="region-chip">' + escapeHtml(item.niche || "Sem nicho") + '</span><span class="region-count">' + Number(item.total || 0) + '</span></div>'
  ).join("") : '<div class="empty-state compact-empty"><h3>Sua cobertura aparece aqui</h3><p>Cadastre prospectos autorizados para comparar regiões e nichos.</p></div>';
  const recent = (state.prospects || []).slice(0, 5);
  $("#recent-prospects").innerHTML = recent.length ? prospectTable(recent, false) : emptyTable("Sua base está pronta para começar", "Cadastre um negócio com informações que você pode usar.");
  bindProspectActions($("#recent-prospects"));
}
function prospectTable(items, withToolbar) {
  const rows = items.map(p => '<tr>' +
    '<td><button class="lead-name" data-open-prospect="' + escapeHtml(p.id) + '">' + escapeHtml(p.company_name) + '</button><span class="lead-sub">' + escapeHtml(p.niche || "Nicho não informado") + '</span></td>' +
    '<td>' + escapeHtml(p.municipality || "—") + ', ' + escapeHtml(p.state || "—") + '</td>' +
    '<td>' + escapeHtml(p.source_kind_label || sourceLabel(p.source_kind)) + '</td>' +
    '<td><span class="stage-pill">' + escapeHtml(stageLabels[p.stage] || "Novo") + '</span></td>' +
    '<td>' + (p.whatsapp_opt_in ? '<span class="consent-yes">Autorizado</span>' : '<span class="consent-no">Pendente</span>') + '</td>' +
    '</tr>').join("");
  return (withToolbar ? '<div class="list-toolbar"><span>' + items.length + ' prospectos encontrados</span><span>Selecione um negócio para abrir os detalhes</span></div>' : '') +
    '<div class="table-wrap"><table class="data-table"><thead><tr><th>Negócio</th><th>Região</th><th>Fonte</th><th>Etapa</th><th>WhatsApp</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
}
function emptyTable(title, description) {
  return '<div class="empty-state"><span class="empty-icon">⌕</span><h3>' + escapeHtml(title) + '</h3><p>' + escapeHtml(description) + '</p><button class="button primary" type="button" id="empty-add-button">＋ Cadastrar negócio</button></div>';
}
function sourceLabel(source) {
  return { manual: "Pesquisa independente", business: "Informação do negócio", licensed: "Fonte licenciada" }[source] || "Fonte autorizada";
}
function currentFilters() {
  const params = new URLSearchParams();
  const pairs = [
    ["q", $("#filter-search").value.trim()],
    ["state", $("#filter-state").value.trim().toUpperCase()],
    ["municipality", $("#filter-city").value.trim()],
    ["niche", $("#filter-niche").value.trim()],
    ["stage", $("#filter-stage").value]
  ];
  pairs.forEach(pair => { if (pair[1]) params.set(pair[0], pair[1]); });
  return params.toString();
}
async function refreshProspects() {
  const suffix = currentFilters();
  const result = await api("prospects" + (suffix ? "?" + suffix : ""));
  state.prospects = result.prospects || [];
  renderProspects();
}
function renderProspects() {
  $("#prospect-list").innerHTML = state.prospects.length
    ? prospectTable(state.prospects, true)
    : emptyTable("Nenhum prospecto encontrado", "Ajuste os filtros ou cadastre um negócio com fonte autorizada.");
  bindProspectActions($("#prospect-list"));
}
function renderDrafts() {
  const el = $("#draft-list");
  if (!state.drafts.length) {
    el.innerHTML = '<div class="empty-state"><span class="empty-icon">▤</span><h3>Nenhuma demonstração criada</h3><p>Abra um prospecto e gere uma prévia original para revisar.</p><button class="button secondary" type="button" data-open-view="prospects">Ver prospectos</button></div>';
    bindProspectActions(el);
    el.querySelector("[data-open-view]").addEventListener("click", () => openView("prospects"));
    return;
  }
  el.innerHTML = '<div class="draft-list">' + state.drafts.map(d =>
    '<article class="draft-card"><div><h3>' + escapeHtml(d.company_name || "Demonstração GestarLink") + '</h3><p>' + escapeHtml(d.headline || "Prévia criada") + ' · ' + escapeHtml(d.created_at || "") + (d.share_expires_at ? ' · Link temporário ativo' : '') + '</p></div><button class="button secondary" type="button" data-open-prospect="' + escapeHtml(d.prospect_id) + '" data-open-draft="' + escapeHtml(d.id) + '">Abrir prévia</button></article>'
  ).join("") + '</div>';
  bindProspectActions(el);
}
function detailItem(label, value, isLink) {
  let content = escapeHtml(value || "Não informado");
  if (isLink && value) content = '<a href="' + escapeHtml(value) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(value) + '</a>';
  return '<div class="detail-item"><span>' + escapeHtml(label) + '</span><strong>' + content + '</strong></div>';
}
async function openProspect(id, draftId) {
  const p = state.prospects.find(item => item.id === id);
  if (!p) return;
  state.selected = p;
  state.activeDraft = null;
  if (draftId) {
    try {
      const result = await api("drafts?prospect_id=" + encodeURIComponent(id));
      state.activeDraft = (result.drafts || []).find(item => item.id === draftId) || (result.drafts || [])[0] || null;
    } catch (error) { handleError(error); }
  } else {
    try {
      const result = await api("drafts?prospect_id=" + encodeURIComponent(id));
      state.activeDraft = (result.drafts || [])[0] || null;
    } catch (_) {}
  }
  renderDetail();
  $("#detail-dialog").showModal();
}
function renderDraftPreview(draft) {
  if (!draft || !draft.content) return "";
  const content = draft.content;
  const sections = Array.isArray(content.sections) ? content.sections : [];
  return '<div class="draft-preview"><div class="eyebrow">DEMONSTRAÇÃO • RASCUNHO</div><h3>' + escapeHtml(content.headline) + '</h3><strong>' + escapeHtml(content.subheadline) + '</strong><p>' + escapeHtml(content.intro) + '</p>' +
    sections.map(s => '<div class="draft-section"><h4>' + escapeHtml(s.title) + '</h4><p>' + escapeHtml(s.body) + '</p></div>').join("") +
    '<span class="draft-cta">' + escapeHtml(content.cta) + '</span><p class="draft-disclaimer">Prévia demonstrativa criada pela GestarLink. Não é o site oficial do negócio.</p>' +
    '<div class="share-row"><label class="check-row"><input id="share-confirm" type="checkbox"><span>Revisei a prévia e confirmo que posso compartilhar este material com o negócio.</span></label></div>' +
    '<div class="detail-actions"><button class="button secondary" id="share-draft-button" type="button">Criar link temporário</button>' +
    (draft.share_url ? '<a class="button secondary share-link" href="' + escapeHtml(draft.share_url) + '" target="_blank" rel="noopener noreferrer">Abrir link de demonstração</a><button class="button secondary" id="copy-share-button" type="button" data-url="' + escapeHtml(draft.share_url) + '">Copiar link</button>' : '') +
    '</div><div id="share-status" class="share-link"></div></div>';
}
function renderDetail() {
  const p = state.selected;
  if (!p) return;
  $("#detail-title").textContent = p.company_name;
  const website = p.website ? '<a href="' + escapeHtml(p.website) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(p.website) + '</a>' : "Não informado";
  const phone = p.phone ? '<a href="tel:' + escapeHtml(p.phone.replace(/[^\d+]/g, "")) + '">' + escapeHtml(p.phone) + '</a>' : "Não informado";
  const email = p.email ? '<a href="mailto:' + escapeHtml(p.email) + '">' + escapeHtml(p.email) + '</a>' : "Não informado";
  let html = '<div class="detail-grid">' +
    detailItem("Nicho", p.niche) + detailItem("Localidade", (p.neighborhood ? p.neighborhood + " · " : "") + (p.municipality || "—") + ", " + (p.state || "—")) +
    '<div class="detail-item"><span>Site</span><strong>' + website + '</strong></div>' +
    '<div class="detail-item"><span>Telefone</span><strong>' + phone + '</strong></div>' +
    '<div class="detail-item"><span>E-mail</span><strong>' + email + '</strong></div>' +
    detailItem("Origem declarada", sourceLabel(p.source_kind)) + '</div>';
  if (p.notes) html += '<section class="panel"><div class="eyebrow">NOTAS PARA ANÁLISE</div><p class="detail-notes">' + escapeHtml(p.notes) + '</p></section>';
  html += '<div class="stage-edit"><label>Etapa comercial<select id="detail-stage">' + stageOrder.map(key => '<option value="' + key + '"' + (p.stage === key ? " selected" : "") + '>' + stageLabels[key] + '</option>').join("") + '</select></label><button class="button secondary" id="save-stage-button" type="button">Salvar etapa</button><button class="button primary" id="generate-draft-button" type="button">✦ Gerar demonstração com IA</button></div>';
  html += '<div class="permission-box"><div><div class="eyebrow">WHATSAPP</div><p class="detail-notes">' + (p.whatsapp_opt_in ? "Autorização registrada: " + escapeHtml(p.whatsapp_consent_note || "confirmada") : "Ainda não há autorização registrada para mensagens pelo WhatsApp. Você pode registrar a autorização depois de recebê-la.") + '</p></div>';
  if (!p.whatsapp_opt_in) html += '<label>Como a autorização foi recebida<input id="consent-note" maxlength="240" placeholder="Ex.: pediu contato pelo WhatsApp em 11/12/2026"></label><button class="button secondary" id="save-consent-button" type="button">Registrar autorização recebida</button>';
  html += '</div>';
  const content = state.activeDraft && state.activeDraft.content ? state.activeDraft.content : null;
  if (content) {
    html += '<div class="detail-actions">';
    if (p.email && content.email_subject && content.email_body) html += '<a class="button secondary" id="send-email-button" href="' + emailHref(p.email, content.email_subject, content.email_body, state.activeDraft.share_url) + '">Preparar e-mail</a>';
    if (p.phone) html += '<a class="button secondary" href="tel:' + escapeHtml(p.phone.replace(/[^\d+]/g, "")) + '">Ligar</a>';
    if (p.whatsapp_opt_in && p.phone && content.whatsapp_message) html += '<a class="button secondary" href="' + whatsappHref(p.phone, content.whatsapp_message, state.activeDraft.share_url) + '" target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>';
    html += '</div>';
    html += renderDraftPreview(state.activeDraft);
  } else {
    html += '<div class="empty-state compact-empty"><span class="empty-icon">✦</span><h3>Prepare uma demonstração original</h3><p>A IA usará somente os dados cadastrados com fonte autorizada. Revise o texto antes de compartilhar.</p></div>';
  }
  $("#detail-content").innerHTML = html;
  $("#save-stage-button").addEventListener("click", saveStage);
  $("#generate-draft-button").addEventListener("click", generateDraft);
  const saveConsent = $("#save-consent-button");
  if (saveConsent) saveConsent.addEventListener("click", saveConsentNote);
  const share = $("#share-draft-button");
  if (share) share.addEventListener("click", shareDraft);
  const copy = $("#copy-share-button");
  if (copy) copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(copy.dataset.url); showToast("Link copiado."); } catch (_) { showToast(copy.dataset.url); }
  });
}
function emailHref(email, subject, body, shareUrl) {
  const text = body + (shareUrl ? "\n\nDemonstração: " + shareUrl : "");
  return "mailto:" + encodeURIComponent(email) + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(text);
}
function whatsappHref(phone, message, shareUrl) {
  const digits = String(phone).replace(/\D/g, "");
  const text = message + (shareUrl ? "\n\nDemonstração: " + shareUrl : "");
  return "https://wa.me/" + digits + "?text=" + encodeURIComponent(text);
}
async function saveStage() {
  const p = state.selected;
  try {
    await api("stage", { method: "POST", body: JSON.stringify({ prospect_id: p.id, stage: $("#detail-stage").value }) });
    showToast("Etapa atualizada.");
    await loadData();
    state.selected = state.prospects.find(item => item.id === p.id);
    renderDetail();
  } catch (error) { handleError(error); }
}
async function saveConsentNote() {
  const p = state.selected;
  const note = $("#consent-note").value.trim();
  if (note.length < 8) return showToast("Registre quando e como a autorização foi recebida.");
  try {
    await api("consent", { method: "POST", body: JSON.stringify({ prospect_id: p.id, whatsapp_opt_in: true, consent_note: note }) });
    showToast("Autorização registrada.");
    await loadData();
    state.selected = state.prospects.find(item => item.id === p.id);
    renderDetail();
  } catch (error) { handleError(error); }
}
async function generateDraft() {
  const p = state.selected;
  const button = $("#generate-draft-button");
  button.disabled = true;
  button.textContent = "Preparando demonstração…";
  try {
    const result = await api("draft", { method: "POST", body: JSON.stringify({ prospect_id: p.id }) });
    state.activeDraft = result.draft;
    state.drafts.unshift(result.draft);
    renderDetail();
    renderDrafts();
    showToast("Demonstração criada. Revise antes de compartilhar.");
  } catch (error) {
    button.disabled = false;
    button.textContent = "✦ Gerar demonstração com IA";
    handleError(error);
  }
}
async function shareDraft() {
  const p = state.selected;
  const d = state.activeDraft;
  if (!d || !$("#share-confirm").checked) return showToast("Marque a confirmação depois de revisar o material.");
  const button = $("#share-draft-button");
  button.disabled = true;
  try {
    const result = await api("share", { method: "POST", body: JSON.stringify({ draft_id: d.id, confirmed_authorized: true }) });
    d.share_url = result.share_url;
    d.share_expires_at = result.expires_at;
    renderDetail();
    renderDrafts();
    showToast("Link temporário criado por 7 dias.");
  } catch (error) {
    button.disabled = false;
    handleError(error);
  }
}
async function applyInsight() {
  const button = $("#analyze-button");
  const target = $("#insight-result");
  button.disabled = true;
  button.textContent = "Analisando…";
  try {
    const result = await api("insight", { method: "POST", body: JSON.stringify({
      state: $("#insight-state").value.trim().toUpperCase(),
      municipality: $("#insight-city").value.trim(),
      niche: $("#insight-niche").value.trim()
    }) });
    const insight = result.insight || {};
    target.innerHTML = '<div class="insight-summary"><div class="insight-stat"><span>Registros analisados</span><strong>' + Number(result.sample_size || 0) + '</strong></div><div class="insight-stat"><span>Região</span><strong>' + escapeHtml(result.region_label || "Base filtrada") + '</strong></div><div class="insight-stat"><span>Fonte</span><strong>Base GestarLink</strong></div></div>' +
      '<div class="draft-preview"><div class="eyebrow">ANÁLISE DE IA • AMOSTRA INTERNA</div><h3>' + escapeHtml(insight.headline || "Resumo da oportunidade") + '</h3><p class="insight-copy">' + escapeHtml(insight.analysis || "") + '</p>' +
      '<div class="draft-section"><h4>Oportunidades</h4><p class="insight-copy">' + escapeHtml(insight.opportunities || "") + '</p></div><div class="draft-section"><h4>Próximo passo sugerido</h4><p class="insight-copy">' + escapeHtml(insight.next_step || "") + '</p></div><p class="draft-disclaimer">A análise descreve somente os registros disponíveis na base; não representa pesquisa completa de mercado.</p></div>';
  } catch (error) {
    target.innerHTML = '<div class="empty-state compact-empty"><h3>Não foi possível analisar</h3><p>' + escapeHtml(error.message || "Tente novamente.") + '</p></div>';
  } finally {
    button.disabled = false;
    button.textContent = "✦ Analisar com IA";
  }
}
async function queryGoogleMarket(event) {
  event.preventDefault();
  const button = $("#google-insight-button");
  const target = $("#google-insight-result");
  const regionId = $("#google-region-id").value.trim().replace(/^places\//, "");
  const type = $("#google-place-type").value;
  const typeLabel = $("#google-place-type").selectedOptions[0].textContent;
  button.disabled = true;
  button.textContent = "Consultando…";
  target.innerHTML = '<div class="empty-state compact-empty"><h3>Consultando o Google Maps</h3><p>Buscando somente uma contagem agregada para a região escolhida.</p></div>';
  try {
    const result = await api("google-market", { method: "POST", body: JSON.stringify({ region_place_id: regionId, included_type: type }) });
    const mapUrl = "https://www.google.com/maps/search/?api=1&query_place_id=" + encodeURIComponent(regionId);
    const count = Number(result.count || 0);
    target.innerHTML = '<div class="aggregate-result-card"><div><span>Locais em operação na categoria</span><strong>' + count.toLocaleString("pt-BR") + '</strong></div><div class="aggregate-result-meta">' + escapeHtml(typeLabel) + '<br><span>Contagem agregada • Google Maps</span><br><a class="aggregate-map-link" href="' + escapeHtml(mapUrl) + '" target="_blank" rel="noopener noreferrer">Abrir região no Google Maps ↗</a></div></div><p class="aggregate-help">Consulta feita agora; este resultado não foi salvo. A contagem não identifica empresas nem serve como lista de contatos.</p>';
  } catch (error) {
    target.innerHTML = '<div class="aggregate-error">' + escapeHtml(error.message || "Não foi possível consultar a API do Google Maps.") + '</div>';
  } finally {
    button.disabled = false;
    button.textContent = "⌕ Consultar contagem";
  }
}
function bindProspectActions(root) {
  $$("[data-open-prospect]", root || document).forEach(button => {
    button.addEventListener("click", () => openProspect(button.dataset.openProspect, button.dataset.openDraft));
  });
  const emptyAdd = $("#empty-add-button", root || document);
  if (emptyAdd) emptyAdd.addEventListener("click", () => $("#prospect-dialog").showModal());
}
function bindStaticEvents() {
  $("#login-form").addEventListener("submit", async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button[type=submit]");
    button.disabled = true;
    $("#login-error").textContent = "";
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: $("#password").value })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível entrar.");
      $("#password").value = "";
      await loadData();
    } catch (error) { $("#login-error").textContent = error.message || "Falha ao entrar."; }
    finally { button.disabled = false; }
  });
  $("#logout-button").addEventListener("click", async () => {
    try { await fetch("/api/admin/logout", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: "{}" }); } catch (_) {}
    showLogin("");
  });
  $$(".nav-item").forEach(button => button.addEventListener("click", () => openView(button.dataset.view)));
  $$("[data-open-view]").forEach(button => button.addEventListener("click", () => openView(button.dataset.openView)));
  $("#refresh-button").addEventListener("click", () => loadData().catch(handleError));
  $("#apply-filters").addEventListener("click", () => refreshProspects().catch(handleError));
  ["filter-search", "filter-state", "filter-city", "filter-niche"].forEach(id => $("#" + id).addEventListener("keydown", event => { if (event.key === "Enter") refreshProspects().catch(handleError); }));
  $("#filter-stage").addEventListener("change", () => refreshProspects().catch(handleError));
  $("#new-prospect-button").addEventListener("click", () => $("#prospect-dialog").showModal());
  $("#new-prospect-button-2").addEventListener("click", () => $("#prospect-dialog").showModal());
  $("#analyze-button").addEventListener("click", applyInsight);
  $("#google-insight-form").addEventListener("submit", queryGoogleMarket);
  $$("[data-close]").forEach(button => button.addEventListener("click", () => $("#" + button.dataset.close).close()));
  $("#prospect-dialog").addEventListener("click", event => { if (event.target === event.currentTarget) event.currentTarget.close(); });
  $("#detail-dialog").addEventListener("click", event => { if (event.target === event.currentTarget) event.currentTarget.close(); });
  $("#prospect-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    data.source_confirmed = form.elements.source_confirmed.checked;
    data.whatsapp_opt_in = form.elements.whatsapp_opt_in.checked;
    if (data.whatsapp_opt_in && String(data.whatsapp_consent_note || "").trim().length < 8) {
      $("#prospect-error").textContent = "Informe quando e como a autorização do WhatsApp foi recebida.";
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    $("#prospect-error").textContent = "";
    try {
      await api("prospects", { method: "POST", body: JSON.stringify(data) });
      form.reset();
      $("#prospect-dialog").close();
      await loadData();
      openView("prospects");
      showToast("Prospecto cadastrado.");
    } catch (error) { $("#prospect-error").textContent = error.message || "Não foi possível salvar."; }
    finally { button.disabled = false; }
  });
}
async function init() {
  bindStaticEvents();
  try {
    await loadData();
  } catch (error) {
    if (error.unauthorized) return showLogin("");
    showLogin(error.message || "Entre para carregar o dashboard.");
  }
}
document.addEventListener("DOMContentLoaded", init);
