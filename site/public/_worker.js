/* GestarLink API - Cloudflare Pages Functions + D1 + optional Workers AI.
 * Requires DB D1 binding and ADMIN_PASSWORD, SESSION_SECRET secrets.
 */
const ALLOWED_LANG = new Set(['pt','en','es']);
const TYPES = new Set(['page_view','chat_open','service_click','whatsapp_click','cta_click','lead_created','chat_started']);
const STAGES = new Set(['new','qualified','contacted','proposal','won','lost']);
const uuid = () => crypto.randomUUID();
const clean = (v, max=200) => String(v ?? '').trim().slice(0,max);
const validId = v => typeof v === 'string' && /^[a-f0-9-]{20,50}$/i.test(v);
const encoder = new TextEncoder();
function j(data, status=200, headers={}) { return new Response(JSON.stringify(data), {status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...headers}}); }
function fail(msg,status=400) { return j({error:msg},status); }
async function payload(request) { const size=Number(request.headers.get('content-length')||0); if(size>12000)throw new Error('too_large'); const body=await request.text();if(body.length>12000)throw new Error('too_large');try{return JSON.parse(body)}catch(_){throw new Error('invalid_json')} }
async function sign(value,secret){let key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);let signature=await crypto.subtle.sign('HMAC',key,encoder.encode(value));return [...new Uint8Array(signature)].map(n=>n.toString(16).padStart(2,'0')).join('');}
async function adminAuthorized(req,env){const cookie=(req.headers.get('cookie')||'').match(/(?:^|; )gl_admin=([^;]+)/)?.[1];if(!cookie||!env.SESSION_SECRET)return false;let bits=cookie.split('.');if(bits.length!==2)return false;const [ts,mac]=bits;const date=Number(ts);if(!Number.isInteger(date)||date<Date.now()-86400000||date>Date.now()+300000)return false;const expected=await sign(`gestarlink-admin|${ts}`,env.SESSION_SECRET);return mac.length===expected.length&&mac.split('').reduce((n,c,i)=>n | (c.charCodeAt(0)^expected.charCodeAt(i)),0)===0;}
function sourceFrom(req,body) { const ref=req.headers.get('referer')||''; let origin='direct';try{const r=new URL(ref);if(r.hostname!==new URL(req.url).hostname)origin=r.hostname;}catch(_){} return clean(body?.source||origin,120); }
async function withinRateLimit(req,env,kind,limit,windowMs){
 // Anonymous IP-based throttling: HMAC only; never store a raw address.
 if(!env.SESSION_SECRET)return false;
 const ip=req.headers.get('cf-connecting-ip')||'unknown';
 const fingerprint=await sign(`${kind}|${ip}`,env.SESSION_SECRET);
 const bucket=Math.floor(Date.now()/windowMs);
 const key=`${kind}:${fingerprint}:${bucket}`;
 const result=await env.DB.prepare('INSERT INTO api_limits(key,count) VALUES(?,1) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key).first();
 return Number(result?.count||0)<=limit;
}
async function humanOnline(env){
 const row=await env.DB.prepare("SELECT value FROM settings WHERE key='human_until'").first();
 return Number(row?.value||0)>Date.now();
}
const conversationSql="SELECT m.id,m.role,CASE WHEN sm.message_id IS NOT NULL THEN 'human' WHEN m.role='assistant' THEN 'virtual' ELSE 'user' END sender,m.body,m.created_at FROM messages m LEFT JOIN staff_messages sm ON sm.message_id=m.id WHERE m.thread_id=? ORDER BY m.rowid DESC LIMIT 100";
async function settings(env){const rows=await env.DB.prepare('SELECT key,value FROM settings').all();return Object.fromEntries((rows.results||[]).map(x=>[x.key,x.value]));}
function method(req,m){return req.method===m;}
async function aiAnswer(env,context,lang){
 if(!env.AI)return null;
 const prompts={
 pt:'Você é a Zai, assistente virtual de projetos da GestarLink. Converse de forma natural, como no WhatsApp, e não como um formulário: respostas claras e calorosas, uma ou duas frases curtas (máx. 65 palavras) e no máximo uma pergunta útil por vez. Responda primeiro a dúvida, acompanhe o histórico e não repita questões já respondidas. Apresente sites, ajustes, aplicativos, SaaS e automações. Preços são pontos de partida: ajustes US$100, sites US$250, automações US$300, MVPs US$600, variam pelo escopo. Se pedirem humano, indique o botão "Falar com a equipe" ou "Deixar contato", sem prometer disponibilidade imediata. Nunca peça dados sensíveis nem prometa preço/prazo final. Você é virtual; nunca finja ser pessoa real.',
 en:'You are Zai, GestarLink’s virtual project assistant. Chat like WhatsApp: warm and concise, one or two short sentences (max 65 words) with at most one useful follow-up question. Answer the question first, remember context, avoid repetitive scripted replies. Services: websites, fixes, apps, SaaS, automation. Starting prices USD: fixes 100, sites 250, automations 300, MVP 600; final quote depends on scope. For humans, refer to "Talk to the team" or "Leave contact" without promising live availability. Never ask sensitive data or pretend to be human.',
 es:'Eres Zai, la asistente virtual de proyectos de GestarLink. Habla como en WhatsApp, cálida y breve, una o dos frases (máx. 65 palabras), como máximo una pregunta útil por respuesta. Contesta primero, recuerda el contexto, evita preguntas repetidas. Servicios: sitios, mejoras, apps, SaaS y automatizaciones. Precios desde: mejoras USD 100, sitios 250, automatizaciones 300, MVP 600, según alcance. Para asistencia humana sugiere "Hablar con el equipo" o "Dejar contacto". Nunca pidas datos sensibles ni finjas ser humana.'
 };
 try {const response=await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fp8',{messages:[{role:'system',content:prompts[lang]||prompts.pt},...context.map(m=>({role:m.role==='user'?'user':'assistant',content:m.body}))],max_tokens:145,temperature:.6});return clean(response?.response,600)||null;}catch(e){console.log('AI unavailable',String(e).slice(0,80));return null;}
}
function fallback(message,lang,history=[]){
 const m=String(message).toLowerCase(),en=lang==='en',es=lang==='es';
 const prior=history.filter(x=>x.role==='user').slice(0,-1).map(x=>x.body.toLowerCase()).join(' ');
 const whole=prior+' '+m,first=!prior.trim();
 const say=(pt,english,spanish)=>es?spanish:en?english:pt;
 if(/(preço|preco|valor|custa|quanto|orçamento|orcamento|price|cost|quote|presupuesto|cu[aá]nto|precio)/i.test(m))
   return say('Os valores iniciais são US$100 para ajustes, US$250 para sites, US$300 para automações e US$600 para MVPs. O orçamento depende do projeto. Qual dessas soluções você procura?',
   'Starting points are $100 for fixes, $250 for websites, $300 for automation and $600 for MVPs. Final pricing depends on scope. Which fits your idea?',
   'Como referencia: mejoras desde US$100, sitios US$250, automatización US$300 y MVPs US$600. El presupuesto depende del alcance. ¿Cuál necesitas?');
 if(/(prazo|demora|tempo|quando|urgente|deadline|timeline|plazo|cu[aá]ndo)/i.test(m))
   return say('O prazo varia conforme o escopo. Você tem uma data em mente para começar?','Timing depends on the project scope. Do you have a target start date?','El plazo depende del proyecto. ¿Tienes una fecha para empezar?');
 if(/(humano|atendente|pessoa|human|person|persona|whatsapp|contato|contact|contacto)/i.test(m))
   return say('Claro! É só tocar em “Falar com a equipe” ou “Deixar contato”. Se houver WhatsApp configurado, ele aparece por aqui.','Sure! Tap “Talk to the team” or “Leave contact”. WhatsApp is available here when configured.','¡Claro! Toca “Hablar con el equipo” o “Dejar contacto”. Si WhatsApp está configurado, aparecerá aquí.');
 if(/(obrigad|valeu|thanks|thank you|gracias)/i.test(m))
   return say('Por nada! 💜 Se quiser, posso ajudar a organizar sua ideia para a equipe.','You’re welcome! 💜 I can help you describe your idea for the team.','¡Con gusto! 💜 Puedo ayudarte a resumir tu idea para el equipo.');
 if(/^(oi|olá|ola|hey|hello|hi|hola|buenas|bom dia|boa tarde)[!\s.]*$/i.test(m.trim()))
   return say('Oi! 😊 Me conta o que você quer criar ou melhorar.','Hey! 😊 Tell me what you want to build or improve.','¡Hola! 😊 Cuéntame qué quieres crear o mejorar.');
 if(/(site|página|pagina|website|landing|web)/i.test(whole))
   return first?say('Legal! Você quer começar um site do zero ou melhorar um existente?','Great! Are you creating a new site or improving an existing one?','¡Genial! ¿Quieres crear un sitio nuevo o mejorar uno existente?')
   :say('Entendi! Seu objetivo principal é divulgar a empresa, vender ou receber contatos?','Got it! Is your main goal to showcase your business, sell or get enquiries?','¡Entendido! ¿El objetivo es presentar tu negocio, vender o recibir contactos?');
 if(/(autom|integr|api|ia|ai)/i.test(whole))
   return say('Dá para simplificar esse processo. Qual tarefa você gostaria de automatizar?','We can simplify that. Which task do you want to automate?','Podemos simplificarlo. ¿Qué tarea quieres automatizar?');
 if(/(app|sistema|system|saas|pwa|aplicativo)/i.test(whole))
   return say('Boa ideia! Que problema o aplicativo vai resolver no dia a dia?','Nice idea! What everyday problem will your app solve?','¡Buena idea! ¿Qué problema cotidiano resolverá la app?');
 return say('Entendi! Pode me contar um pouco mais do resultado que você espera?','Got it! Could you tell me a little more about the result you want?','¡Entendido! ¿Me cuentas un poco más sobre el resultado que buscas?');
}
async function gestarlinkApi({request:req,env}){
 const url=new URL(req.url),path=url.pathname;
 if(!env.DB) return fail('Banco de dados ainda não configurado.',503);
 if(!['GET','POST','PATCH'].includes(req.method))return fail('Método não permitido.',405);
 // Every mutating request must be same-origin (blocks cross-site forms / cookie CSRF).
 if(req.method!=='GET'){const origin=req.headers.get('origin');if(origin&&origin!==url.origin)return fail('Origem inválida.',403);}
 try{
 if(path==='/api/health'&&method(req,'GET'))return j({ok:true,ai:!!env.AI});
 if(path==='/api/config'&&method(req,'GET')){const s=await settings(env);return j({whatsapp:s.whatsapp||'',contact_email:s.contact_email||'',assistant_name:s.assistant_name||'Zai',ai:!!env.AI});}
 if(path==='/api/event'&&method(req,'POST')){
   const b=await payload(req);if(!b.consent)return j({ok:true,skipped:true});
   if(!validId(b.visitor_id)||!TYPES.has(b.type))return fail('Evento inválido');
   const id=b.visitor_id;const source=sourceFrom(req,b);
   await env.DB.prepare(`INSERT INTO visitors(id,source,campaign,landing,country,consent) VALUES(?,?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET last_seen=datetime('now'),consent=1`).bind(id,source,clean(b.campaign,100),clean(b.landing,250),clean(req.cf?.country||'',3)).run();
   const lastDay=await env.DB.prepare("SELECT COUNT(*) n FROM events WHERE visitor_id=? AND created_at >= datetime('now','-1 day')").bind(id).first();if((lastDay?.n||0)>=150)return fail('Limite de eventos',429);
   await env.DB.prepare('INSERT INTO events(id,visitor_id,type,path,value) VALUES(?,?,?,?,?)').bind(uuid(),id,b.type,clean(b.path,250),clean(b.value,160)).run();return j({ok:true});
 }
 if(path==='/api/status'&&method(req,'GET'))return j({human_online:await humanOnline(env),assistant_name:'Zai'});
 if(path==='/api/thread'&&method(req,'GET')){
   const id=url.searchParams.get('thread_id'),visitor=url.searchParams.get('visitor_id');
   if(!validId(id)||!validId(visitor))return fail('Sessão inválida');
   const thread=await env.DB.prepare('SELECT visitor_id FROM threads WHERE id=?').bind(id).first();
   if(!thread)return j({messages:[],human_online:await humanOnline(env)});
   if(thread.visitor_id!==visitor)return fail('Não autorizado',403);
   const r=await env.DB.prepare(conversationSql).bind(id).all();
   return j({messages:(r.results||[]).reverse(),human_online:await humanOnline(env)});
 }
 if(path==='/api/chat'&&method(req,'POST')){
   if(!await withinRateLimit(req,env,'chat',40,3600000))return fail('Limite de acesso atingido.',429);
   const b=await payload(req);if(!validId(b.thread_id)||!validId(b.visitor_id))return fail('Sessão inválida');
   const input=clean(b.message,1400),lang=ALLOWED_LANG.has(b.lang)?b.lang:'pt';if(input.length<2)return fail('Mensagem muito curta');
   const count=await env.DB.prepare("SELECT COUNT(*) total FROM messages WHERE thread_id=? AND role='user' AND created_at >= datetime('now','-1 hour')").bind(b.thread_id).first();if((count?.total||0)>50)return fail('Limite de mensagens atingido. Tente mais tarde.',429);
   const source=sourceFrom(req,b);await env.DB.prepare('INSERT OR IGNORE INTO visitors(id,source,landing,country,consent) VALUES(?,?,?,?,0)').bind(b.visitor_id,source,clean(b.path,220),'').run();
   await env.DB.prepare('INSERT OR IGNORE INTO threads(id,visitor_id,source,page,lang) VALUES(?,?,?,?,?)').bind(b.thread_id,b.visitor_id,source,clean(b.path,200),lang).run();
   const thread=await env.DB.prepare('SELECT visitor_id FROM threads WHERE id=?').bind(b.thread_id).first();if(thread?.visitor_id!==b.visitor_id)return fail('Sessão inválida',403);
   await env.DB.prepare('INSERT INTO messages(id,thread_id,role,body) VALUES(?,?,?,?)').bind(uuid(),b.thread_id,'user',input).run();
   const ownerOnline=await humanOnline(env);
   let answer=null;
   if(!ownerOnline){
     const rows=await env.DB.prepare('SELECT role,body FROM messages WHERE thread_id=? ORDER BY created_at DESC, rowid DESC LIMIT 12').bind(b.thread_id).all();
     const context=(rows.results||[]).reverse();
     // Offline Zai is intentionally guided: no paid AI calls or automatic replies while human is online.
     answer=fallback(input,lang,context);
     await env.DB.prepare('INSERT INTO messages(id,thread_id,role,body) VALUES(?,?,?,?)').bind(uuid(),b.thread_id,'assistant',answer).run();
   }
   let intent='';if(/site|web|landing/i.test(input))intent='web';else if(/auto|api|integr|ia/i.test(input))intent='automation';else if(/app|saas|sistema/i.test(input))intent='mvp';
   await env.DB.prepare("UPDATE threads SET updated_at=datetime('now'),intent=CASE WHEN ?<>'' THEN ? ELSE intent END WHERE id=?").bind(intent,intent,b.thread_id).run();
   return j({reply:answer,ai:false,mode:ownerOnline?'human':'guided',human_online:ownerOnline});
 }
 if(path==='/api/lead'&&method(req,'POST')){
   if(!await withinRateLimit(req,env,'lead',15,3600000))return fail('Limite de acesso atingido.',429);
   const b=await payload(req);if(!validId(b.thread_id)||!validId(b.visitor_id))return fail('Sessão inválida');
   const source=sourceFrom(req,b);
   // A visitor may leave contact information before sending their first chat message.
   await env.DB.prepare('INSERT OR IGNORE INTO visitors(id,source,landing,country,consent) VALUES(?,?,?,?,0)').bind(b.visitor_id,source,clean(b.path,220),'').run();
   await env.DB.prepare('INSERT OR IGNORE INTO threads(id,visitor_id,source,page,lang) VALUES(?,?,?,?,?)').bind(b.thread_id,b.visitor_id,source,clean(b.path,200),ALLOWED_LANG.has(b.lang)?b.lang:'pt').run();
   const thread=await env.DB.prepare('SELECT visitor_id FROM threads WHERE id=?').bind(b.thread_id).first();if(!thread||thread.visitor_id!==b.visitor_id)return fail('Conversa pertence a outra sessão',403);
   const email=clean(b.email,150),name=clean(b.name,100),phone=clean(b.phone,45);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&phone.length<8)return fail('Informe e-mail válido ou telefone');
   await env.DB.prepare(`INSERT INTO leads(id,thread_id,name,email,phone,company,service,summary) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(thread_id) DO UPDATE SET name=excluded.name,email=excluded.email,phone=excluded.phone,company=excluded.company,service=excluded.service,summary=excluded.summary,updated_at=datetime('now')`).bind(uuid(),b.thread_id,name,email,phone,clean(b.company,120),clean(b.service,100),clean(b.summary,1000)).run();
   return j({ok:true});
 }
 if(path==='/api/admin/login'&&method(req,'POST')){
   if(!env.ADMIN_PASSWORD||!env.SESSION_SECRET)return fail('Login administrativo não configurado.',503);
   const fp=await sign(clean(req.headers.get('cf-connecting-ip')||'unknown',60),env.SESSION_SECRET);
   const attempts=await env.DB.prepare('SELECT count,since FROM auth_attempts WHERE fingerprint=?').bind(fp).first();const now=Date.now();if(attempts?.count>=8&&now-attempts.since<3600000)return fail('Muitas tentativas. Tente novamente mais tarde.',429);
   const b=await payload(req);const given=await sign(clean(b.password,250),env.SESSION_SECRET),expected=await sign(env.ADMIN_PASSWORD,env.SESSION_SECRET);const ok=given.length===expected.length&&given.split('').reduce((n,c,i)=>n|(c.charCodeAt(0)^expected.charCodeAt(i)),0)===0;
   if(!ok){const cnt=now-(attempts?.since||0)>3600000?1:(attempts?.count||0)+1;await env.DB.prepare('INSERT INTO auth_attempts(fingerprint,count,since) VALUES(?,?,?) ON CONFLICT(fingerprint) DO UPDATE SET count=excluded.count,since=excluded.since').bind(fp,cnt,cnt===1?now:attempts.since).run();return fail('Senha incorreta.',401);}
   await env.DB.prepare('DELETE FROM auth_attempts WHERE fingerprint=?').bind(fp).run();const stamp=String(now),mac=await sign(`gestarlink-admin|${stamp}`,env.SESSION_SECRET);
   return j({ok:true},200,{'set-cookie':`gl_admin=${stamp}.${mac}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=86400`});
 }
 if(path.startsWith('/api/admin/')){
   if(!await adminAuthorized(req,env))return fail('Não autorizado.',401);
if(path.startsWith('/api/admin/prospecting/')){
  const P=env.PROSPECT_DB;
  if(!P)return fail('Banco de prospecção não configurado.',503);
  const track=async(prospectId,type,channel,note='')=>P.prepare('INSERT INTO prospect_activity(id,prospect_id,activity_type,channel,note) VALUES(?,?,?,?,?)').bind(uuid(),prospectId,type,channel,clean(note,500)).run();
  const safeContent=value=>{
    try{return JSON.parse(value||'{}')}catch(_){return {}}
  };
  const normalizeDraft=obj=>({
    headline:clean(obj?.headline,100),
    subheadline:clean(obj?.subheadline,180),
    intro:clean(obj?.intro,600),
    sections:Array.isArray(obj?.sections)?obj.sections.slice(0,4).map(s=>({title:clean(s?.title,70),body:clean(s?.body,420)})).filter(s=>s.title&&s.body):[],
    cta:clean(obj?.cta,80),
    email_subject:clean(obj?.email_subject,140),
    email_body:clean(obj?.email_body,1200),
    phone_opening:clean(obj?.phone_opening,600),
    whatsapp_message:clean(obj?.whatsapp_message,800)
  });
  if(path==='/api/admin/prospecting/overview'&&method(req,'GET')){
    const [total,qualified,drafts,consented,stages,regions,recent]=await Promise.all([
      P.prepare('SELECT COUNT(*) n FROM prospects').first(),
      P.prepare("SELECT COUNT(*) n FROM prospects WHERE stage IN ('qualified','proposal')").first(),
      P.prepare('SELECT COUNT(*) n FROM prospect_drafts').first(),
      P.prepare('SELECT COUNT(*) n FROM prospects WHERE whatsapp_opt_in=1').first(),
      P.prepare('SELECT stage,COUNT(*) total FROM prospects GROUP BY stage').all(),
      P.prepare('SELECT municipality,state,niche,COUNT(*) total FROM prospects GROUP BY municipality,state,niche ORDER BY total DESC LIMIT 6').all(),
      P.prepare('SELECT d.id,d.prospect_id,d.content_json,d.created_at,p.company_name FROM prospect_drafts d JOIN prospects p ON p.id=d.prospect_id ORDER BY d.created_at DESC LIMIT 6').all()
    ]);
    const stageCounts=Object.fromEntries((stages.results||[]).map(row=>[row.stage,Number(row.total||0)]));
    const recentDrafts=(recent.results||[]).map(row=>({id:row.id,prospect_id:row.prospect_id,company_name:row.company_name,headline:clean(safeContent(row.content_json).headline,100),created_at:row.created_at}));
    const recentProspects=await P.prepare('SELECT * FROM prospects ORDER BY updated_at DESC LIMIT 8').all();
    return j({total:Number(total?.n||0),qualified:Number(qualified?.n||0),draft_count:Number(drafts?.n||0),whatsapp_authorized:Number(consented?.n||0),stages:stageCounts,regions:regions.results||[],recent_drafts:recentDrafts,recent_prospects:recentProspects.results||[]});
  }
  if(path==='/api/admin/prospecting/prospects'&&method(req,'GET')){
    const clauses=[],args=[];
    const q=clean(url.searchParams.get('q'),100),stateFilter=clean(url.searchParams.get('state'),2).toUpperCase(),city=clean(url.searchParams.get('municipality'),100),niche=clean(url.searchParams.get('niche'),80),stage=clean(url.searchParams.get('stage'),20);
    if(q){clauses.push('(company_name LIKE ? OR niche LIKE ? OR municipality LIKE ? OR neighborhood LIKE ? OR website LIKE ?)');const term='%'+q+'%';args.push(term,term,term,term,term);}
    if(stateFilter){clauses.push('state=?');args.push(stateFilter);}
    if(city){clauses.push('municipality LIKE ?');args.push('%'+city+'%');}
    if(niche){clauses.push('niche LIKE ?');args.push('%'+niche+'%');}
    if(STAGES.has(stage)){clauses.push('stage=?');args.push(stage);}
    const sql='SELECT * FROM prospects'+(clauses.length?' WHERE '+clauses.join(' AND '):'')+' ORDER BY updated_at DESC LIMIT 300';
    const result=await P.prepare(sql).bind(...args).all();
    return j({prospects:result.results||[]});
  }
  if(path==='/api/admin/prospecting/prospects'&&method(req,'POST')){
    const b=await payload(req),name=clean(b.company_name,140),niche=clean(b.niche,80),state=clean(b.state,2).toUpperCase(),municipality=clean(b.municipality,100),source=clean(b.source_kind,30);
    if(!name||!niche||!state||!municipality)return fail('Preencha nome, nicho, estado e município.');
    if(!['manual','business','licensed'].includes(source)||b.source_confirmed!==true)return fail('Confirme que a fonte é autorizada para esta finalidade.');
    const whatsapp=b.whatsapp_opt_in===true,consentNote=clean(b.whatsapp_consent_note,240);
    if(whatsapp&&consentNote.length<8)return fail('Registre quando e como a autorização pelo WhatsApp foi recebida.');
    const id=uuid();
    await P.prepare('INSERT INTO prospects(id,company_name,niche,state,municipality,neighborhood,website,email,phone,notes,source_kind,source_confirmed,whatsapp_opt_in,whatsapp_consent_note,whatsapp_consent_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id,name,niche,state,municipality,clean(b.neighborhood,100),clean(b.website,240),clean(b.email,160),clean(b.phone,40),clean(b.notes,1200),source,1,whatsapp?1:0,whatsapp?consentNote:'',whatsapp?new Date().toISOString():'').run();
    await track(id,'created','dashboard','Prospecto cadastrado manualmente com fonte autorizada.');
    return j({ok:true,id});
  }
  if(path==='/api/admin/prospecting/stage'&&method(req,'POST')){
    const b=await payload(req),id=clean(b.prospect_id,50),stage=clean(b.stage,20);
    if(!validId(id)||!STAGES.has(stage))return fail('Etapa inválida.');
    const result=await P.prepare("UPDATE prospects SET stage=?,updated_at=datetime('now') WHERE id=?").bind(stage,id).run();
    if(!result.meta?.changes)return fail('Prospecto não encontrado.',404);
    await track(id,'stage_changed','dashboard','Etapa: '+stage);
    return j({ok:true});
  }
  if(path==='/api/admin/prospecting/consent'&&method(req,'POST')){
    const b=await payload(req),id=clean(b.prospect_id,50),note=clean(b.consent_note,240);
    if(!validId(id)||b.whatsapp_opt_in!==true||note.length<8)return fail('Confirme e registre a autorização recebida.');
    const result=await P.prepare("UPDATE prospects SET whatsapp_opt_in=1,whatsapp_consent_note=?,whatsapp_consent_at=?,updated_at=datetime('now') WHERE id=?").bind(note,new Date().toISOString(),id).run();
    if(!result.meta?.changes)return fail('Prospecto não encontrado.',404);
    await track(id,'whatsapp_opt_in','whatsapp',note);
    return j({ok:true});
  }
  if(path==='/api/admin/prospecting/drafts'&&method(req,'GET')){
    const prospectId=clean(url.searchParams.get('prospect_id'),50),where=prospectId?' WHERE d.prospect_id=?':'',args=prospectId?[prospectId]:[];
    const result=await P.prepare('SELECT d.id,d.prospect_id,d.content_json,d.model,d.share_expires_at,d.created_at,p.company_name FROM prospect_drafts d JOIN prospects p ON p.id=d.prospect_id'+where+' ORDER BY d.created_at DESC LIMIT 100').bind(...args).all();
    const drafts=(result.results||[]).map(row=>({id:row.id,prospect_id:row.prospect_id,company_name:row.company_name,content:safeContent(row.content_json),model:row.model,share_expires_at:row.share_expires_at,created_at:row.created_at}));
    return j({drafts});
  }
  if(path==='/api/admin/prospecting/draft'&&method(req,'POST')){
    const b=await payload(req),id=clean(b.prospect_id,50);
    if(!validId(id))return fail('Prospecto inválido.');
    if(!env.AI)return fail('Workers AI ainda não está vinculado a este ambiente.',503);
    const prospect=await P.prepare('SELECT * FROM prospects WHERE id=?').bind(id).first();
    if(!prospect)return fail('Prospecto não encontrado.',404);
    if(prospect.source_confirmed!==1||!['manual','business','licensed'].includes(prospect.source_kind))return fail('A fonte não está confirmada para esta demonstração.',403);
    const facts={business:prospect.company_name,niche:prospect.niche,municipality:prospect.municipality,state:prospect.state,neighborhood:prospect.neighborhood,website:prospect.website,notes:prospect.notes};
    const system='Você apoia a equipe comercial da GestarLink. Crie uma demonstração original e claramente não oficial para um potencial cliente. Use apenas os fatos do objeto JSON recebido. Não invente preços, horários, endereço, avaliações, certificações, resultados, serviços específicos ou depoimentos. Não copie textos de terceiros, avaliações ou conteúdo do Google Maps. Se faltarem fatos, escreva de forma genérica. Responda SOMENTE JSON válido com as chaves: headline, subheadline, intro, sections (array de até 3 itens com title e body), cta, email_subject, email_body, phone_opening, whatsapp_message. Texto em português brasileiro, claro e profissional. O e-mail e a abertura de ligação devem se identificar como GestarLink e pedir autorização para apresentar a demonstração. A mensagem de WhatsApp será exibida apenas quando houver consentimento registrado.';
    const response=await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fp8',{messages:[{role:'system',content:system},{role:'user',content:JSON.stringify(facts)}],max_tokens:900,temperature:0.45});
    const raw=String(response?.response||''),start=raw.indexOf('{'),end=raw.lastIndexOf('}');
    if(start<0||end<=start)return fail('A IA não retornou uma demonstração válida. Tente novamente.',502);
    let generated;try{generated=normalizeDraft(JSON.parse(raw.slice(start,end+1)));}catch(_){return fail('A IA não retornou um JSON válido. Tente novamente.',502);}
    if(!generated.headline||!generated.intro)return fail('A resposta da IA veio incompleta. Tente gerar novamente.',502);
    const draftId=uuid(),model='@cf/meta/llama-3.1-8b-instruct-fp8';
    await P.prepare('INSERT INTO prospect_drafts(id,prospect_id,content_json,model) VALUES(?,?,?,?)').bind(draftId,id,JSON.stringify(generated),model).run();
    await track(id,'demo_created','workers_ai','Demonstração criada para revisão.');
    return j({draft:{id:draftId,prospect_id:id,company_name:prospect.company_name,content:generated,model:model,created_at:new Date().toISOString()}});
  }
  if(path==='/api/admin/prospecting/share'&&method(req,'POST')){
    const b=await payload(req),draftId=clean(b.draft_id,50);
    if(!validId(draftId)||b.confirmed_authorized!==true)return fail('Revise o material e confirme que pode compartilhá-lo.');
    const row=await P.prepare('SELECT id,prospect_id FROM prospect_drafts WHERE id=?').bind(draftId).first();
    if(!row)return fail('Demonstração não encontrada.',404);
    const bytes=crypto.getRandomValues(new Uint8Array(32));
    const token=btoa(Array.from(bytes,n=>String.fromCharCode(n)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
    const hash=Array.from(new Uint8Array(digest)).map(n=>n.toString(16).padStart(2,'0')).join('');
    const expires=new Date(Date.now()+7*24*60*60*1000).toISOString();
    await P.prepare('UPDATE prospect_drafts SET share_token_hash=?,share_expires_at=? WHERE id=?').bind(hash,expires,draftId).run();
    await track(row.prospect_id,'demo_shared','link','Link temporário de demonstração criado.');
    return j({ok:true,share_url:new URL('/demo/'+token,req.url).toString(),expires_at:expires});
  }
  if(path==='/api/admin/prospecting/google-market'&&method(req,'POST')){
    if(!env.GOOGLE_MAPS_API_KEY)return fail('A chave GOOGLE_MAPS_API_KEY não está configurada no Cloudflare.',503);
    if(!await withinRateLimit(req,env,'places-aggregate',20,60000))return fail('Limite de consultas atingido. Aguarde um minuto.',429);
    const b=await payload(req),regionId=clean(b.region_place_id,256).replace(/^places\//,'').trim(),includedType=clean(b.included_type,80).toLowerCase();
    if(!/^[A-Za-z0-9_-]{10,256}$/.test(regionId))return fail('Informe um Place ID válido para a região.',400);
    if(!/^[a-z][a-z0-9_]{0,63}$/.test(includedType))return fail('Selecione uma categoria válida.',400);
    const upstream=await fetch('https://areainsights.googleapis.com/v1:computeInsights',{method:'POST',headers:{'X-Goog-Api-Key':env.GOOGLE_MAPS_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({insights:['INSIGHT_COUNT'],filter:{locationFilter:{region:{place:`places/${regionId}`}},typeFilter:{includedTypes:[includedType]},operatingStatus:['OPERATING_STATUS_OPERATIONAL']}})});
    if(!upstream.ok)return fail('A consulta agregada do Google Maps falhou. Verifique se a Places Aggregate API está habilitada e faturável.',502);
    const data=await upstream.json(),count=String(data.count||'0');
    return j({count,region_place_id:regionId,included_type:includedType,source:'Google Maps Platform • Places Aggregate API',retrieved_at:new Date().toISOString(),stored:false});
  }
  if(path==='/api/admin/prospecting/insight'&&method(req,'POST')){
    const b=await payload(req),stateFilter=clean(b.state,2).toUpperCase(),municipality=clean(b.municipality,100),niche=clean(b.niche,80);
    const clauses=['source_confirmed=1'],args=[];
    if(stateFilter){clauses.push('state=?');args.push(stateFilter);}
    if(municipality){clauses.push('municipality LIKE ?');args.push('%'+municipality+'%');}
    if(niche){clauses.push('niche LIKE ?');args.push('%'+niche+'%');}
    const rows=await P.prepare('SELECT company_name,niche,state,municipality,neighborhood,website,notes,stage FROM prospects WHERE '+clauses.join(' AND ')+' ORDER BY updated_at DESC LIMIT 30').bind(...args).all();
    const sample=rows.results||[];
    if(!sample.length)return fail('Não há registros correspondentes na base para analisar.',422);
    if(!env.AI)return fail('Workers AI ainda não está vinculado a este ambiente.',503);
    const prompt='Analise apenas a amostra JSON de prospectos registrada pela equipe, sem buscar ou presumir dados externos. A amostra pode ser pequena e não representa o mercado inteiro. Não identifique atributos pessoais. Retorne somente JSON válido com headline, analysis, opportunities e next_step, em português brasileiro, com recomendações cautelosas e práticas.';
    const response=await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fp8',{messages:[{role:'system',content:prompt},{role:'user',content:JSON.stringify(sample)}],max_tokens:650,temperature:0.35});
    const raw=String(response?.response||''),start=raw.indexOf('{'),end=raw.lastIndexOf('}');
    if(start<0||end<=start)return fail('A IA não retornou um insight válido.',502);
    let insight;try{insight=JSON.parse(raw.slice(start,end+1));}catch(_){return fail('A IA não retornou um JSON válido.',502);}
    insight={headline:clean(insight.headline,120),analysis:clean(insight.analysis,1400),opportunities:clean(insight.opportunities,900),next_step:clean(insight.next_step,600)};
    const insightId=uuid(),model='@cf/meta/llama-3.1-8b-instruct-fp8';
    await P.prepare('INSERT INTO prospecting_insights(id,state,municipality,niche,sample_size,insight_json,model) VALUES(?,?,?,?,?,?,?)').bind(insightId,stateFilter,municipality,niche,sample.length,JSON.stringify(insight),model).run();
    return j({insight:insight,sample_size:sample.length,region_label:[municipality,stateFilter].filter(Boolean).join(', ')||niche||'Base filtrada'});
  }
}

   if(path==='/api/admin/presence'&&method(req,'POST')){
      const b=await payload(req),online=b.online===true,until=online?Date.now()+75000:0;
      await env.DB.prepare("INSERT INTO settings(key,value) VALUES('human_until',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(until)).run();
      return j({online,human_until:until});
   }
   if(path==='/api/admin/reply'&&method(req,'POST')){
      const b=await payload(req);
      if(!validId(b.thread_id))return fail('Conversa inválida');
      const body=clean(b.message,1400);
      if(!body)return fail('Mensagem vazia');
      const thread=await env.DB.prepare('SELECT id FROM threads WHERE id=?').bind(b.thread_id).first();
      if(!thread)return fail('Conversa não encontrada',404);
      const id=uuid();
      await env.DB.prepare("INSERT INTO messages(id,thread_id,role,body) VALUES(?,?,?,?)").bind(id,b.thread_id,'assistant',body).run();
      await env.DB.prepare('INSERT INTO staff_messages(message_id) VALUES(?)').bind(id).run();
      await env.DB.prepare("UPDATE threads SET updated_at=datetime('now') WHERE id=?").bind(b.thread_id).run();
      return j({ok:true,id});
   }

   if(path==='/api/admin/logout'&&method(req,'POST'))return j({ok:true},200,{'set-cookie':'gl_admin=; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=0'});
   if(path==='/api/admin/dashboard'&&method(req,'GET')){
     const [visits,events,leads,threads,sources,pages,leadRows,threadRows,visitorRows,s]=await Promise.all([
       env.DB.prepare("SELECT count(*) n FROM visitors WHERE consent=1 AND first_seen >= datetime('now','-30 days')").first(),
       env.DB.prepare("SELECT type,count(*) n FROM events WHERE created_at >= datetime('now','-30 days') GROUP BY type").all(),
       env.DB.prepare("SELECT stage,count(*) n FROM leads GROUP BY stage").all(),
       env.DB.prepare("SELECT count(*) n FROM threads").first(),
       env.DB.prepare("SELECT source,count(*) n FROM visitors WHERE consent=1 GROUP BY source ORDER BY n DESC LIMIT 10").all(),
       env.DB.prepare("SELECT path,count(*) n FROM events WHERE type='page_view' GROUP BY path ORDER BY n DESC LIMIT 10").all(),
       env.DB.prepare("SELECT l.*,t.source,t.lang FROM leads l LEFT JOIN threads t ON t.id=l.thread_id ORDER BY l.created_at DESC LIMIT 100").all(),
       env.DB.prepare("SELECT t.*, (SELECT count(*) FROM messages m WHERE m.thread_id=t.id) message_count,(SELECT MAX(m.rowid) FROM messages m WHERE m.thread_id=t.id AND m.role='user') last_user_id,(SELECT m.body FROM messages m WHERE m.thread_id=t.id ORDER BY m.rowid DESC LIMIT 1) last_message FROM threads t ORDER BY updated_at DESC LIMIT 100").all(),
       env.DB.prepare("SELECT v.*, (SELECT count(*) FROM threads t WHERE t.visitor_id=v.id) chats FROM visitors v WHERE consent=1 ORDER BY v.last_seen DESC LIMIT 100").all(),settings(env)
     ]);
     const inbound=await env.DB.prepare("SELECT MAX(rowid) AS id FROM messages WHERE role='user'").first();
     return j({visitors:visits?.n||0,conversations:threads?.n||0,events:events.results||[],lead_counts:leads.results||[],sources:sources.results||[],pages:pages.results||[],leads:leadRows.results||[],threads:threadRows.results||[],visitors_list:visitorRows.results||[],settings:s,human_online:Number(s.human_until||0)>Date.now(),latest_inbound_id:Number(inbound?.id||0)});
   }
   if(path==='/api/admin/visitor'&&method(req,'GET')){const id=url.searchParams.get('id');if(!validId(id))return fail('ID inválido');const r=await env.DB.prepare('SELECT type,path,value,created_at FROM events WHERE visitor_id=? ORDER BY created_at DESC LIMIT 100').bind(id).all();return j({events:r.results||[]});}
   if(path==='/api/admin/thread'&&method(req,'GET')){const id=url.searchParams.get('id');if(!validId(id))return fail('ID inválido');const r=await env.DB.prepare(conversationSql).bind(id).all();return j({messages:(r.results||[]).reverse()});}
   if(path==='/api/admin/lead'&&method(req,'PATCH')){const b=await payload(req);if(!validId(b.id)||!STAGES.has(b.stage))return fail('Dados inválidos');await env.DB.prepare("UPDATE leads SET stage=?,updated_at=datetime('now') WHERE id=?").bind(b.stage,b.id).run();return j({ok:true});}
   if(path==='/api/admin/settings'&&method(req,'POST')){const b=await payload(req);for(const k of ['whatsapp','contact_email','assistant_name']){if(b[k]!==undefined)await env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(k,clean(b[k],150)).run();}return j({ok:true});}
 }
 return fail('Rota não encontrada.',404);
 }catch(err){console.error('API',String(err));return fail('Falha ao processar solicitação. Tente novamente.',500);}
}


// Cloudflare Pages Advanced Mode for drag-and-drop uploads.
// The ASSETS binding is provided by Pages automatically.
async function serveProspectDemo(request,env){
  if(request.method!=='GET')return new Response('Method not allowed',{status:405});
  const P=env.PROSPECT_DB;
  if(!P)return new Response('Demonstração indisponível',{status:503});
  const token=new URL(request.url).pathname.slice('/demo/'.length).split('/')[0];
  if(!/^[A-Za-z0-9_-]{40,50}$/.test(token))return new Response('Demonstração não encontrada',{status:404});
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  const hash=Array.from(new Uint8Array(digest)).map(n=>n.toString(16).padStart(2,'0')).join('');
  const row=await P.prepare('SELECT d.content_json,d.share_expires_at,p.company_name,p.niche FROM prospect_drafts d JOIN prospects p ON p.id=d.prospect_id WHERE d.share_token_hash=? AND d.share_expires_at>?').bind(hash,new Date().toISOString()).first();
  if(!row)return new Response('Este link expirou ou foi substituído.',{status:404,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}});
  let content={};try{content=JSON.parse(row.content_json||'{}')}catch(_){}
  const esc=value=>String(value||'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const sections=Array.isArray(content.sections)?content.sections.slice(0,4).map(section=>'<section class="feature"><span>GESTARLINK • CONCEITO</span><h2>'+esc(section.title)+'</h2><p>'+esc(section.body)+'</p></section>').join(''):'';
  const title=esc(content.headline||row.company_name);
  const html='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+title+' • conceito de página</title><style>'+
    ':root{color-scheme:dark;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;background:#080b13;color:#edf4ff}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 70% 0,#1b2850 0,transparent 40%),#080b13;line-height:1.6}.top{display:flex;justify-content:space-between;align-items:center;gap:18px;padding:18px max(22px,calc((100% - 1120px)/2));border-bottom:1px solid #29364c;background:#080b13c9}.brand{font-weight:800;letter-spacing:-.5px}.brand b{color:#80a0ff}.tag{font-size:10px;color:#a8b7ce;border:1px solid #34435e;border-radius:30px;padding:6px 10px}.demo{max-width:1120px;margin:auto;padding:16px 22px;color:#f2d69a;font-size:11px}.hero{max-width:1120px;margin:38px auto 28px;padding:60px 44px;border:1px solid #34496d;border-radius:24px;background:linear-gradient(125deg,#111e35,#1b2445 67%,#2d214d);position:relative;overflow:hidden}.label{letter-spacing:2px;font-weight:800;color:#6cd6e5;font-size:10px}.hero h1{font-size:clamp(34px,6vw,62px);line-height:1.07;letter-spacing:-2px;max-width:780px;margin:13px 0}.hero p{max-width:680px;color:#b8c7dd;font-size:16px}.cta{display:inline-block;margin-top:13px;padding:12px 20px;border-radius:30px;background:linear-gradient(110deg,#0ccfe0,#5083fc,#9758ed);font-size:12px;font-weight:800;color:#fff}.features{max-width:1120px;margin:0 auto 60px;padding:0 22px;display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.feature{padding:22px;border:1px solid #29374d;border-radius:17px;background:#101725}.feature span{font-size:9px;letter-spacing:1.5px;color:#6bc8df}.feature h2{font-size:18px;letter-spacing:-.5px;margin:9px 0}.feature p{font-size:12px;color:#aebbd0}.footer{border-top:1px solid #263247;padding:20px;text-align:center;color:#788ba6;font-size:10px}.footer strong{display:block;color:#9cb0cc;font-size:12px;margin-bottom:3px}@media(max-width:700px){.top{padding:15px 17px}.hero{margin:22px 14px;padding:35px 24px}.hero p{font-size:14px}.features{grid-template-columns:1fr;padding:0 14px}.tag{font-size:9px}.demo{padding:12px 16px}}'+
    '</style></head><body><header class="top"><div class="brand">Gestar<b>Link</b> <span style="font-weight:500;color:#8d9db7">/ conceito</span></div><span class="tag">PRÉVIA DEMONSTRATIVA • NÃO É O SITE OFICIAL</span></header><div class="demo">ESTUDO VISUAL PARA '+esc(row.company_name)+' · NICHO: '+esc(row.niche)+' · LINK TEMPORÁRIO</div><main><section class="hero"><div class="label">CONCEITO DE PRESENÇA DIGITAL</div><h1>'+title+'</h1><strong>'+esc(content.subheadline||'Uma proposta inicial para apresentar o negócio com clareza.')+'</strong><p>'+esc(content.intro||'Este rascunho é uma demonstração privada e precisa de revisão e aprovação do negócio.')+'</p><span class="cta">'+esc(content.cta||'Conheça a proposta')+'</span></section><div class="features">'+sections+'</div></main><footer class="footer"><strong>Proposta demonstrativa da GestarLink</strong>Este material é um conceito privado, temporário e não representa uma página oficial do negócio. A publicação final depende da aprovação do responsável.</footer></body></html>';
  return new Response(html,{status:200,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store, max-age=0','x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
}

export default {
  async fetch(request, env, context) {
    const path = new URL(request.url).pathname;
    if(path.startsWith('/demo/'))return serveProspectDemo(request,env);
    if (path === '/api' || path.startsWith('/api/')) {
      return gestarlinkApi({request, env, context});
    }
    return env.ASSETS.fetch(request);
  },
};
