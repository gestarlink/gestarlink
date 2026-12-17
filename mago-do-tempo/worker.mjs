// Cloudflare Worker • Mago do Tempo 0.1.0
const html=`<!doctype html><html lang="pt-BR"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta name=theme-color content="#4e35ca"><title>Mago do Tempo • Acre</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#e6e4fc;color:#221952;font:16px system-ui,sans-serif}main{max-width:510px;margin:auto;background:#f6f5ff;min-height:100dvh;padding-bottom:95px}header{background:radial-gradient(circle at 75% 43%,#9073fc,transparent 39%),linear-gradient(142deg,#653fee,#32239f);border-radius:0 0 38px 38px;color:white;padding:22px 5% 24px}strong{font-size:20px;letter-spacing:-.8px}button,select{font:inherit;font-weight:700;cursor:pointer;border:0;color:inherit;background:none}select{width:100%;font-size:21px;margin-top:17px}option{color:#231858}#score{float:right;background:#ffdf57;color:#30205c;padding:5px 12px;border-radius:24px;font-weight:bold;font-size:14px}.stage,.row,nav{display:flex;align-items:center;justify-content:space-between}.stage{min-height:205px}.stage div{width:45%}#temp{display:block;font-size:clamp(62px,17vw,86px);letter-spacing:-6px;line-height:1.2}#mage{width:55%;overflow:visible;animation:float 3s ease-in-out infinite}#eyes,#arm,#mouth{transform-box:fill-box;transform-origin:center}#eyes{animation:blink 4s infinite}#arm{transform-origin:bottom right;animation:wave 3s infinite}.talk #mouth{animation:say .24s alternate infinite}
@keyframes float{50%{transform:translateY(-6px) rotate(2deg)}}@keyframes blink{46%,51%{transform:scaleY(1)}48%{transform:scaleY(.05)}}@keyframes wave{15%,35%{transform:rotate(-14deg)}25%,45%{transform:rotate(7deg)}}@keyframes say{to{transform:scaleY(2.3)}}
#read,.card,.answer{display:flex;align-items:center;gap:14px;background:white;color:#261b55;border-radius:21px;padding:16px;width:100%;text-align:left;box-shadow:0 4px #22165c10}#play{background:#ffdc51;padding:12px 16px;border-radius:50%}#brief{font-size:15px}section{padding:0 5%}h2{font-size:19px}nav{position:fixed;bottom:0;max-width:510px;width:100%;background:white;padding:10px 3px calc(10px + env(safe-area-inset-bottom));box-shadow:0 -6px 25px #25136b09}nav button{flex:1;padding:14px 0;font-size:14px;border-radius:16px;color:#665f86}nav .on{color:#512bda;background:#eeeaff}.hour{background:white;text-align:center;width:23%;border-radius:23px;padding:15px 0;font-size:14px}.hour:first-child{background:#ffdf57}.hour b{display:block;font-size:22px;margin:10px 0}.card,.answer{margin:10px 0;justify-content:space-between}.answer:hover{background:#ffe66b}small,footer{font-size:12px;color:#686483}footer{text-align:center;padding:18px}footer button,a{color:#5335cc}#detail{line-height:1.65} @media(prefers-reduced-motion:reduce){*{animation:none!important}}
</style><main><header><span id=score></span><strong>✦ Mago do Tempo</strong><select aria-label="Município do Acre" id=city></select>
<div class=stage><div><b id=temp>—</b><b id=sky>Consultando…</b><p id=range></p></div>
<svg id=mage viewBox="0 0 240 245" aria-label="Mago de barba branca e chapéu estrelado">
<g fill="#ffdf56"><path id=s d="M31 35l4 11 11 4-11 4-4 11-4-11-11-4 11-4z"/><use href="#s" x="172" y="18"/><use href="#s" x="176" y="123"/></g>
<path fill="#1b185f" d="M85 142Q76 190 49 217Q121 245 194 217L151 141Z"/>
<g id=arm><path stroke="#271e80" stroke-width="28" d="M85 176L41 154"/><path d="M44 157Q23 164 16 138Q14 129 21 131L28 140L23 124Q24 114 31 121L38 137L38 123Q42 116 46 125L47 141Q58 131 60 140Z" fill="#ffbf86"/></g>
<path fill="#e4edff" d="M54 100Q25 125 61 151Q45 168 84 173Q126 246 165 170Q201 168 184 148Q215 129 185 98Z"/>
<rect x="62" y="82" width="117" height="75" rx="37" fill="#ffbc80"/>
<g id=eyes fill="white"><rect x="75" y="104" width="40" height="44" rx="19"/><rect x="126" y="104" width="40" height="44" rx="19"/><g fill="#251b51"><circle cx="98" cy="126" r="12"/><circle cx="143" cy="126" r="12"/></g><circle cx="102" cy="121" r="4"/><circle cx="147" cy="121" r="4"/></g>
<ellipse id=mouth cx="120" cy="165" rx="11" ry="5" fill="#772843"/>
<path fill="white" d="M120 145Q95 132 78 159Q100 170 120 156Q140 170 162 159Q145 132 120 145"/>
<ellipse cx="120" cy="144" rx="12" ry="9" fill="#f49357"/>
<path fill="#2b237c" d="M55 89Q82 25 168 12Q121 52 186 89Z"/><path stroke="#ffd951" stroke-width="12" d="M65 80H173"/><rect x="34" y="83" width="173" height="20" rx="10" fill="#18165b"/><use href="#s" x="83" y="5" fill="#ffe05a"/><circle cx="120" cy="204" r="11" fill="#ffdc4d"/></svg></div>
<button id=read disabled><span id=play>▶</span><span id=brief>Buscando a previsão…</span></button></header>
<section id=panel aria-live=polite></section><footer><span id=status></span> <button id=refresh>Atualizar</button><br>Dados de <a href="https://open-meteo.com/">Open-Meteo</a> · GestarLink</footer>
<nav><button>Hoje</button><button>Tempo</button><button>Semana</button><button>Desafio</button></nav></main><script>
const $=id=>document.getElementById(id), cities={'Rio Branco':[-9.975,-67.81],'Acrelândia':[-9.83,-66.88],'Assis Brasil':[-10.94,-69.57],'Brasiléia':[-11.01,-68.75],'Bujari':[-9.83,-67.95],'Capixaba':[-10.57,-67.68],'Cruzeiro do Sul':[-7.63,-72.67],'Epitaciolândia':[-11.03,-68.74],'Feijó':[-8.16,-70.35],'Jordão':[-9.19,-71.95],'Mâncio Lima':[-7.61,-72.9],'Manoel Urbano':[-8.84,-69.26],'Marechal Thaumaturgo':[-8.94,-72.79],'Plácido de Castro':[-10.34,-67.19],'Porto Acre':[-9.59,-67.54],'Porto Walter':[-8.27,-72.74],'Rodrigues Alves':[-7.74,-72.65],'Santa Rosa do Purus':[-9.43,-70.49],'Sena Madureira':[-9.07,-68.66],'Senador Guiomard':[-10.15,-67.74],'Tarauacá':[-8.16,-70.77],'Xapuri':[-10.65,-68.5]}
for(let name in cities)$('city').add(new Option(name,name))
if(Object.hasOwn(cities,localStorage.city))$('city').value=localStorage.city
let data,page=0,seq=0,voice
const deg=n=>Math.round(n)+'°',sky=n=>n===0?'Céu limpo':n<3?'Sol e nuvens':n===3?'Nublado':n<50?'Neblina':n<60?'Garoa':n<80?'Chuva':n<95?'Pancadas':'Trovoadas'
const questions=[['O que caracteriza a friagem no Acre?','Queda da temperatura','Calor intenso','Entrada de ar frio pode derrubar a temperatura em poucas horas.'],['O que mede o pluviômetro?','O volume de chuva','A força do vento','Cada milímetro de chuva equivale a um litro por metro quadrado.'],['Qual instrumento mede a velocidade do vento?','Anemômetro','Termômetro','O termômetro mede a temperatura.']]
function show(n){
 page=n;document.querySelectorAll('nav button').forEach((b,i)=>b.classList.toggle('on',i===n))
 const p=$('panel');$('score').textContent=(+localStorage.xp||0)+' XP'
 if(n===3){
 let day=new Date(Date.now()-18000000).toISOString().slice(0,10),idx=Date.parse(day)/86400000,q=questions[idx%3]
 p.innerHTML='<h2>Desafio do dia · +20 XP</h2><b>'+q[0]+'</b>'
 if(localStorage.win===day){p.innerHTML+='<p class=card>✓ '+q[1]+'. '+q[3]+'</p>Volte amanhã para o próximo desafio.';return}
 for(let j of idx%2?[2,1]:[1,2]){let b=document.createElement('button');b.className='answer';b.textContent=q[j];p.append(b);b.onclick=()=>{if(j===2){b.textContent='Tente outra vez';b.disabled=true;return}if(localStorage.win!==day){localStorage.win=day;localStorage.xp=(+localStorage.xp||0)+20;$('mage').animate([{transform:'translateY(-26px) rotate(9deg)'},{transform:'none'}],500)}show(3)}}return}
 if(!data){p.textContent='';return}
 let {daily:d,hourly:h,current:c}=data,k=h.time.indexOf(c.time.slice(0,13)+':00')
 if(n===0)p.innerHTML='<h2>Próximas horas</h2><div class=row>'+[0,1,2,3].map(j=>'<div class=hour>'+(j?h.time[k+j].slice(11,13)+'h':'Agora')+'<b>'+deg(j?h.temperature_2m[k+j]:c.temperature_2m)+'</b>'+h.precipitation_probability[k+j]+'%</div>').join('')+'</div><p><small>Percentuais indicam a chance de chuva em cada hora.</small></p>'
 if(n===1)p.innerHTML='<h2>Condições atuais</h2>'+[['Sensação térmica',deg(c.apparent_temperature)],['Umidade',c.relative_humidity_2m+'%'],['Vento',c.wind_speed_10m+' km/h'],['Chance de chuva hoje',d.precipitation_probability_max[0]+'%']].map(a=>'<div class=card>'+a[0]+'<b>'+a[1]+'</b></div>').join('')
 if(n===2)p.innerHTML='<h2>Previsão de cinco dias</h2>'+d.time.map((v,j)=>'<div class=card><b>'+(j?new Date(v+'T12:00').toLocaleDateString('pt-BR',{weekday:'short'}):'Hoje')+'</b>'+sky(d.weather_code[j])+'<b>'+deg(d.temperature_2m_min[j])+' / '+deg(d.temperature_2m_max[j])+'</b></div>').join('')
}
function stop(){voice=null;window.speechSynthesis?.cancel();$('mage').classList.remove('talk');$('play').textContent='▶'}
$('read').onclick=()=>{if(voice)return stop();if(!window.speechSynthesis)return alert('Narração indisponível neste navegador.')
let u=voice=new SpeechSynthesisUtterance('Olá, meu povo! Em '+$('city').value+', agora faz '+Math.round(data.current.temperature_2m)+' graus. '+$('brief').textContent);u.lang='pt-BR';u.pitch=.82;u.rate=.95;u.onstart=()=>{if(voice===u){$('mage').classList.add('talk');$('play').textContent='Ⅱ'}};u.onend=u.onerror=()=>{if(voice===u)stop()};speechSynthesis.speak(u)}
async function load(){
 stop();let id=++seq,name=$('city').value,[latitude,longitude]=cities[name];localStorage.city=name;data=null;show(page);$('temp').textContent='—';$('sky').textContent='Consultando…';$('brief').textContent='Buscando previsão…';$('read').disabled=true;$('range').textContent=$('status').textContent=''
 let params=new URLSearchParams({latitude,longitude,timezone:'America/Rio_Branco',forecast_days:5,current:'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,apparent_temperature',hourly:'temperature_2m,precipitation_probability',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'})
 try{let r=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal:AbortSignal.timeout(13000)});if(!r.ok)throw Error();let obj=await r.json();if(id!==seq)return
 let {current:c,daily:d}=obj;if(c.temperature_2m==null||!d.time.length)throw Error()
 data=obj;$('temp').textContent=deg(c.temperature_2m);$('sky').textContent=sky(c.weather_code);$('range').textContent='↓ '+deg(d.temperature_2m_min[0])+'   ↑ '+deg(d.temperature_2m_max[0]);let prob=d.precipitation_probability_max[0];$('brief').textContent='Hoje, '+prob+'% de chance de chuva. '+(prob>=60?'Leve o guarda-chuva!':'Máxima de '+Math.round(d.temperature_2m_max[0])+' graus.');$('read').disabled=false;$('status').textContent='Horário do Acre · '+c.time.slice(11);show(page)
 }catch{if(id!==seq)return;data=null;$('sky').textContent='Sem previsão';$('brief').textContent='Confira a conexão e toque em Atualizar.';show(page)}}
document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>show(i));$('city').onchange=$('refresh').onclick=load;load();setInterval(()=>{if(!document.hidden)load()},1800000)
</script></html>`
export default {
  async fetch(request) {
    if (new URL(request.url).pathname !== '/') return new Response('Não encontrado',{status:404})
    return new Response(html,{headers:{'content-type':'text/html;charset=UTF-8','cache-control':'no-cache','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}})
  }
}