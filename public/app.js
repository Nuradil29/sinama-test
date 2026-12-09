{
'use strict';
/* ========== utils ========== */
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let skew=0;const now=()=>Date.now()+skew;
const pad=n=>String(n).padStart(2,'0');
const fmtD=t=>{if(!t)return '—';const d=new Date(t);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`};
const fmtDay=t=>{const d=new Date(t);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
const pct=(a,b)=>b?Math.round(a/b*1000)/10:0;
const SUBJ=['Қазақстан тарихы','Оқу сауаттылығы','Математикалық сауаттылық','Математика','Физика','Химия','Биология','География','Информатика','Қазақ тілі','Қазақ әдебиеті','Ағылшын тілі','Орыс тілі','Орыс әдебиеті','Дүниежүзі тарихы','Құқық негіздері'];
const COMP=SUBJ.slice(0,3), COMP_CR=SUBJ.slice(0,2), ELECT=SUBJ.slice(3);
const LET='ABCDEFGH';
const SCALE=[{l:'5',m:85},{l:'4',m:65},{l:'3',m:40},{l:'2',m:0}];
const grade=p=>(SCALE.find(s=>p>=s.m)||SCALE[3]).l;
const ROLE=u=>u.role==='admin'?(u.lvl===2?'2-әкімші · Платформа баптаушысы':'1-әкімші'):u.role==='teacher'?'Мұғалім':'Оқушы';
const safeImg=u=>typeof u==='string'&&/^\/img\/[a-f0-9]{8,64}$/.test(u)?u:'';
const img=(u,c='qimg')=>{const s=safeImg(u);return s?`<img class="${c}" src="${esc(s)}" alt="" loading="lazy">`:''};
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('on'),3500)}
function openModal(h){$('#mbox').innerHTML=h;$('#modal').classList.add('on');const f=$('#mbox input,#mbox select,#mbox textarea');f&&f.focus()}
function closeModal(){$('#modal').classList.remove('on');$('#mbox').innerHTML=''}
const subjOpts=sel=>SUBJ.map(s=>`<option ${s===sel?'selected':''}>${esc(s)}</option>`).join('');

/* ========== api ========== */
async function api(path,body,method){
 const r=await fetch('/api/'+path,{method:method||(body?'POST':'GET'),headers:body?{'content-type':'application/json','x-req':'1'}:{'x-req':'1'},body:body?JSON.stringify(body):undefined,credentials:'same-origin'});
 let j={};try{j=await r.json()}catch(e){}
 if(!r.ok){const e=new Error(j.error||('Қате '+r.status));e.status=r.status;if(r.status===401&&S.me&&path!=='password'){S.me=null;S.exam=null;render()}throw e}
 return j}
async function call(path,body,method){try{return await api(path,body,method)}catch(e){toast(e.message);throw e}}

/* ========== state ========== */
const S={settings:{},me:null,users:[],classes:[],tests:[],bank:[],atts:[],reps:[],log:[],rounds:{},
 view:'home',drawer:false,f:{},sel:new Set(),open:new Set(),reviews:{},exam:null,edit:null,editQ:-1,ready:false,setup:true,sig:''};
async function load(force){
 try{const d=await api('state');skew=d.now-Date.now();
  const sig=JSON.stringify([d.me,d.settings,d.classes,d.users,d.tests,d.bank,d.atts,d.reps,d.log&&d.log[0],d.rounds]);
  S.me=d.me;S.settings=d.settings;S.classes=(d.classes||[]).map(n=>({id:n}));S.users=d.users||[];S.tests=d.tests||[];S.bank=d.bank||[];S.atts=d.atts||[];S.reps=d.reps||[];S.log=d.log||[];S.rounds=d.rounds||{};S.ready=true;
  if(force||sig!==S.sig){S.sig=sig;softRender()}}
 catch(e){if(e.status===401){S.me=null;S.ready=true;render()}}}
function softRender(){if(S.exam&&S.view==='exam')return;const a=document.activeElement;if(a&&a.matches('main input:not([type=checkbox]):not([type=search]),main textarea,main select')&&!a.closest('.modal'))return;S.keepScroll=true;render()}
let poll=null;function startPoll(){clearInterval(poll);poll=setInterval(()=>{if(!document.hidden&&S.me&&!(S.exam&&S.view==='exam'))load()},S.me&&S.me.role==='student'?45000:20000)}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S.me&&!(S.exam&&S.view==='exam'))load()});

/* ========== derived ========== */
const userById=id=>S.users.find(u=>u.id===id);
const testById=id=>S.tests.find(t=>t.id===id);
const students=()=>S.users.filter(u=>u.role==='student');
const hasSubj=(u,s)=>(u.track==='creative'?COMP_CR:COMP).includes(s)||(u.el||[]).includes(s);
function assigned(t,u){if(t.stu&&t.stu.length)return t.stu.includes(u.id);return (t.cls||[]).includes(u.cls)&&(t.all_||hasSubj(u,t.s))}
function latestMap(atts){const m=new Map();for(const a of atts){const k=a.u+'|'+a.t;const p=m.get(k);if(!p||a.s>p.s)m.set(k,a)}return m}
const isDone=a=>a.done||now()>a.dl;
const res=(a,t)=>({score:a.score||0,max:a.max||(t&&t.max)||0,pct:pct(a.score||0,a.max||(t&&t.max)||0),correct:a.correct||0,wrong:a.wrong||0});
const roundsList=()=>{const m=new Map();for(const t of S.tests){if(t.st==='draft')continue;const k=t.round||t.id;if(!m.has(k))m.set(k,{id:k,name:t.roundName||t.title,at:t.at||0})}return [...m.values()].sort((a,b)=>b.at-a.at)};
const isAdmin=()=>S.me&&S.me.role==='admin', isA2=()=>isAdmin()&&S.me.lvl===2, isTeacher=()=>S.me&&S.me.role==='teacher';
const mySubj=()=>isTeacher()?(S.me.subj||[]):SUBJ;
const qMax=q=>q.p||((q.k==='multi'||q.k==='matching')?2:1);
const qsMax=qs=>qs.reduce((a,q)=>a+qMax(q),0);
function answered(q,a){if(a==null)return false;if(Array.isArray(a))return q.k==='matching'?a.some(x=>x!=null&&x>=0):a.length>0;return true}
function qScore(q,a){if(!answered(q,a))return 0;const p=qMax(q);
 if(q.k==='multi'){const C=new Set(q.a||[]),A=new Set(a);let e=0;A.forEach(x=>{if(!C.has(x))e++});C.forEach(x=>{if(!A.has(x))e++});return e===0?p:e===1?Math.max(0,p-1):0}
 if(q.k==='matching'){let c=0;(q.am||[]).forEach((r,i)=>{if(r>=0&&a[i]===r)c++});return Math.min(p,c)}
 return (q.a||[])[0]===a?p:0}
function normQ(q){let k=q.k||q.kind||q.type||'single';if(!['single','multi','matching','context'].includes(k))k='single';
 const o={k,t:String(q.t??q.text??''),c:String(q.c??q.context??''),o:(q.o??q.options??[]).map(String),a:(q.a??q.correct??[]).map(Number),p:Number(q.p??q.points??0)||0,img:q.img??q.image??'',ci:(q.ci??q.contextImages??[]).filter(x=>typeof x==='string')};
 if(k==='matching'){o.ml=(q.ml??q.matchingLeft??[]).map(String);o.mr=(q.mr??q.matchingRight??[]).map(String);const R=o.mr.length;o.am=q.am??o.ml.map((_,i)=>{const x=o.a.find(v=>Math.floor(v/R)===i);return x==null?-1:x%R});o.a=[];o.o=[]}
 if(!o.p)o.p=(k==='multi'||k==='matching')?2:1;return o}

/* ========== auth ========== */
async function boot(){
 try{const s=await api('status');S.settings=s.settings||{};S.setup=s.setup}catch(e){$('#app').innerHTML='<main><div class="card empty">Серверге қосылу мүмкін болмады. Бетті жаңартыңыз.</div></main>';return}
 if(S.setup)await load(true);else{S.ready=true;render()}
 if(S.me)startPoll();
}
async function doLogin(){const btn=$('#lform button[type=submit]');btn.disabled=true;
 try{await api('login',{login:$('#lg').value.trim(),pw:$('#pw').value});S.view='home';await load(true);startPoll();if(S.me&&S.me.must)setTimeout(()=>pwModal(true),300)}
 catch(e){$('#lerr').textContent=e.message;btn.disabled=false}}
async function doSetup(){try{await api('setup',{school:$('#su-school').value,year:$('#su-year').value,name:$('#su-name').value,login:$('#su-login').value,pw:$('#su-pw').value});S.setup=true;toast('Платформа бапталды. Енді кіріңіз.');render()}catch(e){$('#lerr').textContent=e.message}}
async function logout(){try{await api('logout',{})}catch(e){}S.me=null;S.exam=null;S.view='home';clearInterval(poll);render();toast('Жүйеден шықтыңыз')}
function pwModal(forced){openModal(`<h2>Парольді өзгерту</h2>${forced?'<p class="sub">Қауіпсіздік үшін уақытша парольді өз парольіңізге ауыстырыңыз.</p>':''}
 <label class="f">Қазіргі пароль<input type="password" id="np0" autocomplete="current-password"></label><label class="f">Жаңа пароль (кемінде 6 таңба)<input type="password" id="np1" autocomplete="new-password"></label><label class="f">Қайталаңыз<input type="password" id="np2" autocomplete="new-password"></label>
 <div id="np-err" class="small" style="color:var(--bad)"></div><div class="row"><button class="btn p" data-act="savePw">Сақтау</button><button class="btn" data-act="close">Кейінірек</button></div>`)}

/* ========== shell ========== */
const LOGO=`<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="23" fill="#2563eb"/><circle cx="24" cy="24" r="19" fill="none" stroke="#fff" stroke-opacity=".35"/><path d="M12 16c4-1.5 8-1 12 1.5V34c-4-2.5-8-3-12-1.5z" fill="#fff"/><path d="M36 16c-4-1.5-8-1-12 1.5V34c4-2.5 8-3 12-1.5z" fill="#dbe6ff"/><path d="M24 10l1.6 3.4 3.7.4-2.8 2.5.8 3.6L24 18l-3.3 1.9.8-3.6-2.8-2.5 3.7-.4z" fill="#fbbf24"/></svg>`;
const shortName=s=>{s=s||'Мектеп';const m=s.match(/№\s*\d+/);return m?'Мектеп '+m[0].replace(/\s/g,''):(s.length>28?s.slice(0,26)+'…':s)};
function menuItems(){
 const r=S.me.role,pubCount=S.tests.filter(t=>t.st==='published').length;
 if(r==='student')return [['home','Басты бет'],['mytests','Менің тесттерім'],['myres','Нәтижелерім'],['guide','Нұсқаулық']];
 if(r==='teacher')return [['home','Шолу'],['tests','Сынама тесттер',pubCount],['bank','Сұрақтар банкі'],['results','Нәтижелер'],['guide','Нұсқаулық']];
 const pend=S.bank.filter(b=>b.st==='pending').length,reps=S.reps.filter(x=>!x.done).length;
 const m=[['home','Шолу'],['tests','Сынама тесттер',pubCount],['archive','Архив'],['bank','Сұрақтар банкі'],['pending','Жаңа тапсырмалар',pend],['reports','Жіберілген олқылықтар',reps],'-',['users','Қолданушылар'],['classes','Сыныптар'],['results','Нәтижелер'],['log','Әрекеттер журналы']];
 if(isA2())m.push(['settings','Платформа баптаулары']);m.push('-',['guide','Нұсқаулық']);return m}
function frame(body){const st=S.settings,me=S.me;
 return `<div class="top">${esc(st.school||'Мектеп')} · ҰБТ сынама тест платформасы</div>
 <header class="hd"><div class="hd-in"><div class="logo">${LOGO}<span>${esc(shortName(st.school))}</span></div><button class="btn" data-act="drawer" aria-label="Мәзірді ашу">☰ Мәзір</button></div></header>
 <div class="crumb"><span>${esc(shortName(st.school))}</span><span>/</span><span>${esc(ROLE(me))}</span><div class="who"><div class="av">${esc((me.name||'?')[0])}</div><div><b>${esc(me.name)}</b><small class="muted">${esc(me.role==='student'?(me.cls||'')+' · Оқушы':ROLE(me))}</small></div><button class="btn s" data-act="logout" title="Шығу">Шығу</button></div></div>
 <div class="drawer ${S.drawer?'on':''}"><div class="sh" data-act="drawer"></div><nav aria-label="Мәзір">${menuItems().map(m=>m==='-'?'<div class="sep"></div>':`<button class="${S.view===m[0]?'on':''}" data-act="go" data-v="${m[0]}"><span>${esc(m[1])}</span>${m[2]?`<span class="cnt">${m[2]}</span>`:''}</button>`).join('')}
 <div class="sep"></div><button data-act="pw">Парольді өзгерту</button></nav></div>
 <main>${body}</main><footer><span>© ${esc(st.school||'Мектеп')}</span><span>Қауіпсіз платформа · ${esc(Intl.DateTimeFormat().resolvedOptions().timeZone||'')}</span></footer>`}
const head=(t,sub,extra='')=>`<div class="row sp"><div><div class="eyebrow">Оқу үдерісін басқару</div><h1>${esc(t)}</h1>${sub?`<p class="sub">${esc(sub)}</p>`:''}</div><div class="row">${extra}</div></div>`;

function render(){
 const app=$('#app');
 if(!S.ready){app.innerHTML='<main><div class="card empty">Платформа жүктелуде…</div></main>';return}
 if(!S.me){app.innerHTML=loginView();return}
 if(S.exam&&S.view==='exam'){app.innerHTML=examView();tick();return}
 const V={home:homeView,tests:testsView,archive:archiveView,bank:bankView,pending:pendingView,reports:reportsView,users:usersView,classes:classesView,results:resultsView,log:logView,settings:settingsView,guide:guideView,mytests:myTestsView,myres:myResView,edit:editView};
 const y=scrollY;app.innerHTML=frame((V[S.view]||homeView)());if(S.keepScroll)scrollTo(0,y);S.keepScroll=false}
function loginView(){const st=S.settings;
 if(!S.setup)return `<main style="max-width:560px"><div class="card grid"><div class="logo">${LOGO}<span>Платформаны алғаш баптау</span></div><p class="muted small">Мектеп атауын және бас әкімшінің (2-әкімші) аккаунтын енгізіңіз. Бұл бетті сайт жарияланған бойда бірден толтырыңыз.</p>
  <label class="f">Мектептің толық атауы<input type="text" id="su-school" placeholder="№… … атындағы орта мектеп"></label><label class="f">Оқу жылы<input type="text" id="su-year" value="2026–2027"></label>
  <label class="f">Әкімшінің аты-жөні<input type="text" id="su-name"></label><label class="f">Логин (латын әріптерімен)<input type="text" id="su-login" autocomplete="username" autocapitalize="off"></label><label class="f">Пароль (кемінде 6 таңба)<input type="password" id="su-pw" autocomplete="new-password"></label>
  <div id="lerr" style="color:var(--bad)" class="small"></div><button class="btn p" data-act="setup">Платформаны іске қосу</button></div></main>`;
 return `<div class="top">${esc(st.school||'Мектеп')}</div><main style="max-width:480px;padding-top:8vh"><form class="card grid" id="lform"><div class="logo">${LOGO}<span>${esc(shortName(st.school))}</span></div>
 <div><h1>Жүйеге кіру</h1><p class="sub">${esc(st.subtitle||'ҰБТ сынама тест платформасы')}</p></div>
 <label class="f">Логин<input type="text" id="lg" autocomplete="username" autocapitalize="off"></label><label class="f">Пароль<input type="password" id="pw" autocomplete="current-password"></label>
 <div id="lerr" style="color:var(--bad)" class="small" role="alert"></div><button class="btn p" type="submit">Кіру</button>
 <p class="tiny muted">Логин мен парольді мектеп әкімшісі береді. ${esc(st.support||'')}</p></form></main>`}

/* ---------- home ---------- */
const HERO=`<svg viewBox="0 0 320 220" aria-hidden="true"><circle cx="190" cy="110" r="100" fill="#fff" fill-opacity=".08"/><circle cx="190" cy="110" r="70" fill="#fff" fill-opacity=".07"/><rect x="70" y="40" width="52" height="52" rx="12" fill="#fff" fill-opacity=".14" transform="rotate(-8 96 66)"/><text x="82" y="74" fill="#fff" font-size="22" font-family="Inter" font-weight="700" transform="rotate(-8 96 66)">Aa</text><rect x="246" y="128" width="52" height="52" rx="12" fill="#fff" fill-opacity=".14" transform="rotate(8 272 154)"/><text x="257" y="162" fill="#fff" font-size="20" font-family="Inter" font-weight="700" transform="rotate(8 272 154)">√x</text>
<path d="M120 70c22-10 46-8 70 6v92c-24-14-48-16-70-6z" fill="#fff"/><path d="M260 70c-22-10-46-8-70 6v92c24-14 48-16 70-6z" fill="#dbe6ff"/><path d="M190 76v92" stroke="#1e40af" stroke-width="3"/><path d="M135 92c14-4 28-3 42 3M135 108c14-4 28-3 42 3M135 124c14-4 28-3 42 3M205 95c14-6 28-7 42-3M205 111c14-6 28-7 42-3M205 127c14-6 28-7 42-3" stroke="#93b4ff" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M262 30l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z" fill="#fff"/>
<rect x="150" y="178" width="120" height="30" rx="15" fill="#fff"/><text x="210" y="198" text-anchor="middle" fill="#1e40af" font-size="12" font-family="Inter" font-weight="600">Білім. Талап. Нәтиже.</text></svg>`;
const firstName=n=>{const p=(n||'').trim().split(/\s+/);return p.length>1?p[1]:p[0]};
function homeView(){
 if(S.me.role==='student')return studentHome();
 const st=S.settings,pubT=S.tests.filter(t=>t.st==='published');
 const ps=[...latestMap(S.atts).values()].filter(a=>a.pub).map(a=>res(a,testById(a.t)).pct);const avg=ps.length?Math.round(ps.reduce((a,b)=>a+b,0)/ps.length):0;
 const stat=(ic,v,l,s)=>`<div class="card stat"><div class="ic">${ic}</div><b>${v}</b><span>${l}</span><small>${s}</small></div>`;
 return `<div><div class="eyebrow">Оқу үдерісін басқару</div><h1>Қош келдіңіз, ${esc(firstName(S.me.name))}!</h1><p class="sub">${esc(st.school||'')} · ${esc(st.subtitle||'')}</p></div>
 <section class="hero"><div class="grid"><span class="pill" style="background:rgb(255 255 255/.16);color:#fff;width:max-content">${esc(st.year||'')} оқу жылы</span><h2>Білім сапасы —<br>ортақ жауапкершілік.</h2><p>Сынама тесттерді ұйымдастырыңыз, оқушылардың дайындығын бақылап, жетістігін бірге арттырыңыз.</p><button class="btn" data-act="go" data-v="tests" style="width:max-content">Сынама тесттерге өту →</button></div>${HERO}</section>
 <div class="grid g4">${stat('▤',S.tests.filter(t=>t.st!=='draft').length,'Сынама тест','Барлық тағайындалған тест')}${stat('◷',pubT.length,'Қолжетімді тест','Қазір тапсыруға болады')}${stat('◎',students().length,'Оқушылар','Оқу барысына қатысушылар')}${stat('▥',avg+'%','Орташа нәтиже','Жарияланған қорытынды')}</div>
 <div class="grid g2"><div class="card"><div class="row sp"><h2>Алдағы сынама тесттер</h2><button class="btn s" data-act="go" data-v="tests">Барлығын көру</button></div>${pubT.slice(0,4).map(t=>`<div class="item"><div class="t"><b>${esc(t.title)}</b><span class="small muted">${esc(t.s)} · ${t.n} сұрақ · ${t.dur} минут</span></div><span class="small muted">${fmtD(t.at)}</span><span class="pill ok">Қолжетімді</span></div>`).join('')||'<div class="empty">Әзірге жарияланған тест жоқ.</div>'}</div>
 <div class="card grid"><h2>Жұмысты неден бастаймыз?</h2><ol class="muted" style="margin:0;padding-left:20px;display:grid;gap:6px"><li>«Сыныптар» бөлімінде сыныптарды қосыңыз.</li><li>«Қолданушылар» бөлімінде оқушылар мен мұғалімдердің аккаунттарын жасаңыз.</li><li>«Сұрақтар банкі» арқылы сұрақтарды импорттаңыз немесе Word құжатын жүктеңіз.</li><li>Тест құрып, сыныптарға жариялаңыз. Нәтижелерді тексеріп, оқушыларға жариялаңыз.</li></ol>
 <div class="row small muted"><span class="pill g">Деректер серверде қауіпсіз сақталады</span><span class="pill g">Уақыт серверде бақыланады</span></div><button class="btn" data-act="go" data-v="guide" style="width:max-content">Нұсқаулықты оқу</button></div></div>`}

/* ---------- student ---------- */
const myLatest=()=>latestMap(S.atts);
const myTests=()=>S.tests.filter(t=>!t.gone&&t.st==='published');
function testState(t,lm){const a=lm.get(S.me.id+'|'+t.id),rt=(t.retake&&t.retake[S.me.id])||0;
 if(!a)return{k:'new'};if(!isDone(a))return{k:'go',a};if(rt>a.s)return{k:'new',retake:true};return{k:'done',a}}
function studentHome(){const st=S.settings,lm=myLatest(),mt=myTests(),done=mt.filter(t=>testState(t,lm).k==='done').length;
 return `<div><div class="eyebrow">${esc(S.me.cls||'')} · Оқушы кабинеті</div><h1>Қош келдіңіз, ${esc(firstName(S.me.name))}!</h1><p class="sub">${esc(st.school||'')}</p></div>
 <section class="hero"><div class="grid"><h2>Сынамаға дайынсыз ба?</h2><p>Сізге ${mt.length} тест тағайындалған, оның ${done} тапсырылды. Әр сынаманың уақыты алғашқы пәнді бастағанда басталады.</p><button class="btn" data-act="go" data-v="mytests" style="width:max-content">Тесттерге өту →</button></div>${HERO}</section>${myTestsBody(mt,lm)}`}
function myTestsView(){return `<div><div class="eyebrow">Оқушы кабинеті</div><h1>Менің тесттерім</h1><p class="sub">Тестті бастағаннан кейін уақыт тоқтамайды. Жауаптар автоматты түрде сақталады.</p></div>${myTestsBody(myTests(),myLatest())}`}
function myTestsBody(mt,lm){
 if(!mt.length)return `<div class="card empty">Әзірге сізге тағайындалған тест жоқ.</div>`;
 const groups=new Map();mt.forEach(t=>{const k=t.round||t.id;if(!groups.has(k))groups.set(k,{name:t.roundName||t.title,ts:[]});groups.get(k).ts.push(t)});
 return [...groups.entries()].map(([k,g])=>{const rs=S.rounds[k];const dl=rs?rs+Math.max(...g.ts.map(t=>t.dur))*60000:0;
  return `<div class="card"><div class="row sp"><h2>${esc(g.name)}</h2>${rs?(now()<dl?`<span class="pill w">Уақыт: ${fmtD(dl).slice(11)} дейін</span>`:'<span class="pill g">Уақыт аяқталды</span>'):`<span class="pill">${g.ts[0].dur} минут</span>`}</div>
  ${g.ts.map(t=>{const s=testState(t,lm);const r=s.a&&isDone(s.a)&&s.a.pub?res(s.a,t):null;
   return `<div class="item"><div class="t"><b>${esc(t.s)}</b><span class="small muted">${esc(t.title)} · ${t.n} сұрақ · ${t.max} ұпай</span></div>
   ${s.k==='new'?`<button class="btn p" data-act="start" data-id="${t.id}">${s.retake?'Қайта тапсыру':'Бастау'}</button>`:s.k==='go'?`<span class="small muted">${s.a.nAns||0}/${t.n}</span><button class="btn p" data-act="start" data-id="${t.id}">Жалғастыру</button>`:r?`<span class="pill ok">${r.score} / ${r.max} · ${r.pct}%</span>`:'<span class="pill g">Тапсырылды · нәтиже тексерілуде</span>'}</div>`}).join('')}</div>`}).join('')}
function myResView(){const list=S.atts.filter(a=>isDone(a)).sort((a,b)=>b.s-a.s);
 return `<div><div class="eyebrow">Оқушы кабинеті</div><h1>Нәтижелерім</h1><p class="sub">Нәтиже мұғалім тексеріп, жариялағаннан кейін көрінеді.</p></div>
 <div class="card">${list.map(a=>{const t=testById(a.t)||{title:'Өшірілген тест',s:''};const op=S.open.has('a:'+a.id);
  return `<div class="item"><div class="t"><b>${esc(t.s)}</b><span class="small muted">${esc(t.title)} · ${fmtD(a.s)}</span></div>${a.pub?`<span class="pill ok">${a.score} / ${a.max}</span><span class="pill">${pct(a.score,a.max)}% · баға ${grade(pct(a.score,a.max))}</span><button class="btn s" data-act="viewAns" data-a="${a.id}">${op?'Жабу':'Жауаптарды қарау'}</button>`:'<span class="pill g">Жарияланбаған</span>'}</div>${op?reviewHtml(a.id):''}`}).join('')||'<div class="empty">Әзірге тапсырылған тест жоқ.</div>'}</div>`}
function reviewHtml(aid){const R=S.reviews[aid];if(!R)return '<div class="empty small">Жүктелуде…</div>';
 return `<div class="grid" style="padding:10px 0 18px">${R.qs.map((q,i)=>{const v=R.ans?R.ans[i]:null,sc=qScore(q,v);
 return `<div class="qprev ${sc===qMax(q)?'':'need'}"><div class="row sp"><b>${i+1}-сұрақ</b><span class="pill ${sc===qMax(q)?'ok':sc>0?'w':'b'}">${sc} / ${qMax(q)}</span></div>${q.c?`<div class="ctx small">${esc(q.c.slice(0,600))}${q.c.length>600?'…':''}</div>`:''}<div class="qtext small">${esc(q.t)}</div>${img(q.img)}
 ${q.k==='matching'?q.ml.map((l,j)=>`<div class="small">${j+1}) ${esc(l)} → <b>${esc(q.mr[q.am[j]]??'—')}</b> ${v&&v[j]!=null&&v[j]>=0?`<span class="muted">(жауап: ${esc(q.mr[v[j]]??'—')})</span>`:''}</div>`).join(''):q.o.map((o,j)=>{const c=(q.a||[]).includes(j),ch=Array.isArray(v)?v.includes(j):v===j;return `<div class="optp ${c?'c':''}" style="${ch&&!c?'background:var(--bads);color:var(--bad)':''}"><b>${LET[j]}</b><span>${esc(o)}</span>${ch?'<span class="muted">← таңдалған</span>':''}</div>`}).join('')}</div>`}).join('')}</div>`}
async function openReview(aid){const k='a:'+aid;if(S.open.has(k)){S.open.delete(k);S.keepScroll=true;render();return}S.open.add(k);S.keepScroll=true;render();
 if(!S.reviews[aid]){try{S.reviews[aid]=await call('review/'+aid)}catch(e){S.open.delete(k)}S.keepScroll=true;render()}}

/* ---------- exam ---------- */
async function startTest(id){try{const d=await call('exam/start',{tid:id});skew=d.now-Date.now();const t=testById(id);
 S.exam={tid:id,aid:d.aid,dl:d.dl,qs:d.qs,ans:d.ans||{},idx:0,title:d.title,s:d.s};S.view='exam';render();scrollTo(0,0)}catch(e){load(true)}}
function examView(){const E=S.exam,q=E.qs[E.idx],a=E.ans[E.idx],n=E.qs.length,ac=E.qs.filter((qq,i)=>answered(qq,E.ans[i])).length;
 let body='';
 if(q.k==='matching')body=`<div class="match">${q.ml.map((l,j)=>`<div class="mr"><div class="opt" style="cursor:default"><span class="l">${j+1}</span><span>${esc(l)}</span></div><select data-ch="match" data-j="${j}"><option value="-1">— таңдаңыз —</option>${q.mr.map((r,k)=>`<option value="${k}" ${a&&a[j]===k?'selected':''}>${LET[k]}) ${esc(r)}</option>`).join('')}</select></div>`).join('')}</div>`;
 else body=q.o.map((o,j)=>{const on=q.k==='multi'?(a||[]).includes(j):a===j;return `<div class="opt ${on?'on':''}" role="${q.k==='multi'?'checkbox':'radio'}" aria-checked="${on}" tabindex="0" data-act="pick" data-j="${j}"><span class="l">${LET[j]}</span><span>${esc(o)}</span></div>`}).join('');
 return `<div class="exam-hd"><div class="hd-in" style="flex-wrap:wrap"><div class="grow"><b>${esc(E.s)}</b><div class="small muted">${esc(E.title)}</div></div><span class="small muted" id="acnt">${ac}/${n} жауап</span><span class="small muted" id="svst"></span><span class="timer" id="timer">--:--</span><button class="btn p" data-act="finish">Аяқтау</button></div></div>
 <main><div class="card qcard"><div class="row sp"><span class="pill">${E.idx+1}-сұрақ / ${n}</span><span class="row"><span class="small muted">${qMax(q)} ұпай${q.k==='multi'?' · бірнеше жауап':q.k==='matching'?' · сәйкестендіру':''}</span><button class="btn s" data-act="report">Қате бар ма?</button></span></div>
 ${q.c?`<div class="ctx">${esc(q.c)}${(q.ci||[]).map(u=>img(u)).join('')}</div>`:''}<div class="qtext">${esc(q.t)}</div>${img(q.img)}<div class="grid" style="gap:8px">${body}</div>
 <div class="row sp"><button class="btn" data-act="qnav" data-d="-1" ${E.idx?'':'disabled'}>← Алдыңғы</button><button class="btn p" data-act="qnav" data-d="1" ${E.idx<n-1?'':'disabled'}>Келесі →</button></div></div>
 <div class="card"><div class="row sp"><h3>Сұрақтар</h3><span class="small muted">Жауап берілгендері белгіленеді</span></div><div class="nav" style="margin-top:12px">${E.qs.map((qq,i)=>`<button class="${i===E.idx?'cur':answered(qq,E.ans[i])?'a':''}" data-act="qgo" data-i="${i}">${i+1}</button>`).join('')}</div></div></main>`}
let tickT=null;
function tick(){clearInterval(tickT);const f=()=>{const E=S.exam;if(!E||S.view!=='exam'){clearInterval(tickT);return}const left=Math.max(0,E.dl-now()),el=$('#timer');
 if(el){const h=Math.floor(left/3600000),m=Math.floor(left%3600000/60000),s=Math.floor(left%60000/1000);el.textContent=(h?h+':':'')+pad(m)+':'+pad(s);el.classList.toggle('low',left<300000)}
 if(left<=0){clearInterval(tickT);submitExam(true)}};f();tickT=setInterval(f,1000)}
let saveT=null,saving=Promise.resolve(),dirty=false;
function queueSave(){dirty=true;const s=$('#svst');if(s)s.textContent='сақталуда…';clearTimeout(saveT);saveT=setTimeout(saveAns,1500)}
function saveAns(){const E=S.exam;if(!E||!dirty)return saving;dirty=false;const ans={...E.ans};
 saving=saving.then(()=>api('exam/save',{aid:E.aid,ans})).then(r=>{const s=$('#svst');if(s)s.textContent='сақталды ✓';if(r&&r.done){toast('Уақыт аяқталды.');S.exam=null;S.view='mytests';load(true)}}).catch(e=>{dirty=true;const s=$('#svst');if(s)s.textContent='сақталмады, қайталанады';if(e.status===409){S.exam=null;S.view='mytests';load(true)}else{clearTimeout(saveT);saveT=setTimeout(saveAns,5000)}});return saving}
async function submitExam(auto){const E=S.exam;if(!E)return;clearTimeout(saveT);closeModal();await saving.catch(()=>{});
 try{await api('exam/submit',{aid:E.aid,ans:{...E.ans}})}catch(e){if(e.status!==409){toast('Жіберілмеді. Интернетті тексеріп, «Аяқтау» батырмасын қайта басыңыз.');if(!auto)return}}
 S.exam=null;S.view='mytests';await load(true);toast(auto?'Уақыт аяқталды, жауаптар жіберілді.':'Тест аяқталды. Жауаптарыңыз сақталды.')}

/* ---------- tests ---------- */
function testRow(t,selectable){const asg=students().filter(u=>assigned(t,u)).length;
 return `<div class="item">${selectable?`<input type="checkbox" class="chk" data-ch="sel" data-id="${t.id}" ${S.sel.has(t.id)?'checked':''} aria-label="Белгілеу">`:''}<div class="t"><b>${esc(t.title)}</b><span class="small muted">${t.n} сұрақ · ${t.max} ұпай · ${t.dur} минут${t.roundName?' · '+esc(t.roundName):''}</span><span class="small muted" style="display:block">Сыныптар: ${esc((t.cls||[]).join(', ')||'—')}${t.stu&&t.stu.length?' · Таңдалған оқушы: '+t.stu.length:''} · Тағайындалған: ${asg}</span></div>
 <span class="pill ${t.st==='published'?'ok':t.st==='draft'?'w':'g'}">${t.st==='published'?'Қолжетімді':t.st==='draft'?'Жоба':'Аяқталған'}</span>
 ${isAdmin()?`<button class="btn s" data-act="editTest" data-id="${t.id}">Баптау</button>`:''}<button class="btn s" data-act="editQs" data-kind="tests" data-id="${t.id}">Сұрақтар</button></div>`}
function testsView(){const subj=S.f.ts||'',list=S.tests.filter(t=>t.st!=='closed'&&(!subj||t.s===subj)&&mySubj().includes(t.s)),ad=isAdmin();
 const by=new Map();list.forEach(t=>{if(!by.has(t.s))by.set(t.s,[]);by.get(t.s).push(t)});
 return `${head('Сынама тесттер','Білімді бағалау, дайындықты жетілдіру.',ad?`<button class="btn p" data-act="go" data-v="bank">Тест құру</button>`:'')}
 ${ad?`<div class="card grid"><h3>Дайын Word құжатынан тест құрыңыз</h3><p class="small muted" style="margin:0">Сұрақтар банкке қосылып, тест жобасы жасалады. Нөмірленген сұрақтар, A) B) C) нұсқалары және «Жауабы: B» немесе соңындағы жауап кілті (1-A, 2-C…) танылады.</p><div><button class="btn" data-act="wordModal">Word құжатын жүктеу</button></div></div>`:''}
 <div class="card grid"><div class="row sp"><select data-ch="f" data-k="ts" style="max-width:280px"><option value="">Барлық пән</option>${mySubj().map(s=>`<option ${s===subj?'selected':''}>${esc(s)}</option>`).join('')}</select>
 ${ad?`<div class="row"><span class="small muted">Белгіленді: ${S.sel.size}</span><button class="btn s" data-act="selAll" data-ids="${list.map(t=>t.id).join(',')}">Барлығын белгілеу · ${list.length}</button><button class="btn s" data-act="bulkSt" data-st="published" ${S.sel.size?'':'disabled'}>Жариялау</button><button class="btn s" data-act="bulkSt" data-st="closed" ${S.sel.size?'':'disabled'}>Сынаманы аяқтау</button></div>`:''}</div>
 ${ad?'<p class="small muted" style="margin:0">Әр оқушыға міндетті пәндер (Қазақстан тарихы, Оқу сауаттылығы, Математикалық сауаттылық) және таңдаған бейіндік пәндері беріледі. Бір сынамаға біріктірілген тесттердің уақыты ортақ: ҰБТ негізгі бағыт 240, шығармашылық бағыт 70 минут.</p>':''}</div>
 ${[...by.entries()].map(([s,ts])=>`<div class="card"><h2>${esc(s)}</h2>${ts.map(t=>testRow(t,ad)).join('')}</div>`).join('')||'<div class="card empty">Тест жоқ. «Сұрақтар банкі» бөлімінен немесе Word құжатынан тест құрыңыз.</div>'}`}
function archiveView(){const list=S.tests.filter(t=>t.st==='closed');
 return `${head('Архив','Аяқталған сынамалар. Нәтижелері сақталады.')}<div class="card">${list.map(t=>`<div class="item"><div class="t"><b>${esc(t.title)}</b><span class="small muted">${esc(t.s)} · ${t.n} сұрақ · ${fmtD(t.at)}</span></div><button class="btn s" data-act="setSt" data-id="${t.id}" data-st="published">Қайта ашу</button>${isA2()?`<button class="btn s d" data-act="delTest" data-id="${t.id}">Өшіру</button>`:''}</div>`).join('')||'<div class="empty">Архив бос.</div>'}</div>`}
function testModal(t,fromIds){const isNew=!t;t=t||{dur:240,cls:[],stu:[],st:'published'};
 openModal(`<h2>${isNew?'Тест құру':'Тестті баптау'}</h2>${isNew?`<p class="sub">Таңдалған ${fromIds.length} нұсқадан бөлек-бөлек тест құрылады және бір сынамаға біріктіріледі.</p>`:`<label class="f">Атауы<input type="text" id="tm-title" value="${esc(t.title)}"></label>`}
 <label class="f">Сынама атауы (бірнеше пәнді біріктіреді)<input type="text" id="tm-round" value="${esc(t.roundName||(isNew?'Сынама · '+fmtDay(now()):''))}"></label>
 <div class="grid g2"><label class="f">Ұзақтығы, минут<input type="number" id="tm-dur" min="5" max="600" value="${t.dur}"></label><label class="f">Күйі<select id="tm-st"><option value="published" ${t.st==='published'?'selected':''}>Бірден жариялау</option><option value="draft" ${t.st==='draft'?'selected':''}>Жоба ретінде сақтау</option>${isNew?'':`<option value="closed" ${t.st==='closed'?'selected':''}>Аяқталған</option>`}</select></label></div>
 <div class="row small"><button class="btn s" data-act="durSet" data-v="240">ҰБТ негізгі · 240</button><button class="btn s" data-act="durSet" data-v="70">Шығармашылық · 70</button></div>
 <div class="f"><span class="small muted" style="font-weight:600">Сыныптар</span><div class="row">${S.classes.map(c=>`<label class="row small"><input type="checkbox" class="chk tm-cls" value="${esc(c.id)}" ${(t.cls||[]).includes(c.id)?'checked':''}>${esc(c.id)}</label>`).join('')||'<span class="small muted">Алдымен сынып қосыңыз.</span>'}</div></div>
 <label class="row small"><input type="checkbox" class="chk" id="tm-all" ${t.all_?'checked':''}> Сыныптағы барлық оқушыға беру (бейіндік пәнге қарамай)</label>
 <details><summary class="small" style="cursor:pointer;font-weight:600">Нақты оқушыларға беру (міндетті емес)</summary><div class="grid" style="max-height:220px;overflow:auto;margin-top:8px">${students().map(u=>`<label class="row small"><input type="checkbox" class="chk tm-stu" value="${u.id}" ${(t.stu||[]).includes(u.id)?'checked':''}>${esc(u.name)} · ${esc(u.cls||'')}</label>`).join('')}</div><p class="tiny muted">Белгіленсе, тест тек осы оқушыларға көрінеді.</p></details>
 <div class="row"><button class="btn p" data-act="saveTest" data-id="${isNew?'':t.id}" data-from="${(fromIds||[]).join(',')}">${isNew?'Тест құру':'Сақтау'}</button><button class="btn" data-act="close">Болдырмау</button></div>`)}
async function saveTest(el){const id=el.dataset.id,from=(el.dataset.from||'').split(',').filter(Boolean);el.disabled=true;
 const body={dur:+$('#tm-dur').value||240,cls:$$('.tm-cls').filter(x=>x.checked).map(x=>x.value),stu:$$('.tm-stu').filter(x=>x.checked).map(x=>x.value),all:$('#tm-all').checked,st:$('#tm-st').value,roundName:$('#tm-round').value.trim()};
 try{if(id)await call('tests/'+id,{...body,title:$('#tm-title').value.trim()},'PUT');else{await call('tests/from-bank',{...body,ids:from});S.sel.clear();S.view='tests'}closeModal();await load(true);toast('Сақталды')}catch(e){el.disabled=false}}

/* ---------- bank ---------- */
function bankView(){const subj=S.f.bs||'',q=(S.f.bq||'').toLowerCase(),ad=isAdmin();
 const list=S.bank.filter(b=>mySubj().includes(b.s)&&(!subj||b.s===subj)&&(!q||(b.title||'').toLowerCase().includes(q)));
 const total=S.bank.reduce((a,b)=>a+(b.n||0),0);
 return `${head('Сұрақтар банкі','Нұсқаларды таңдап, бірден сынама тестке айналдырыңыз.',`<button class="btn" data-act="newVar">Сұрақ қосу</button>${ad?'<button class="btn" data-act="wordModal">Word құжаты</button><button class="btn" data-act="jsonModal">Банкті импорттау</button>':''}`)}
 <div class="card grid"><div class="row"><select data-ch="f" data-k="bs" style="max-width:260px"><option value="">Барлық пән</option>${mySubj().map(s=>`<option ${s===subj?'selected':''}>${esc(s)}</option>`).join('')}</select><input type="search" placeholder="Нұсқа атауы бойынша іздеу" data-ch="f" data-k="bq" value="${esc(S.f.bq||'')}" style="max-width:320px"><span class="small muted">${S.bank.length} нұсқа · ${total} сұрақ</span></div>
 ${ad?`<div class="row"><span class="small muted">Белгіленді: ${S.sel.size}</span><button class="btn s" data-act="selAll" data-ids="${list.filter(b=>b.st!=='pending').map(b=>b.id).join(',')}">Көрсетілгеннің барлығын белгілеу · ${list.length}</button><button class="btn s p" data-act="mkTests" ${S.sel.size?'':'disabled'}>Белгіленгендерден тест құру</button><button class="btn s d" data-act="delVars" ${S.sel.size?'':'disabled'}>Өшіру</button></div><p class="tiny muted" style="margin:0">Әр нұсқадан бөлек тест құрылады. Мұғалім жіберген нұсқалар алдымен «Жаңа тапсырмалар» бөлімінде бекітіледі.</p>`:'<p class="tiny muted" style="margin:0">Сіз қосқан сұрақтар әкімші бекіткеннен кейін тестке қолданылады.</p>'}</div>
 <div class="card">${list.map(b=>`<div class="item">${ad&&b.st!=='pending'?`<input type="checkbox" class="chk" data-ch="sel" data-id="${b.id}" ${S.sel.has(b.id)?'checked':''} aria-label="Белгілеу">`:''}<div class="t"><b>${esc(b.title)}</b><span class="small muted">${esc(b.s)} · ${b.n} сұрақ · ${b.max} ұпай${b.need?` · <span style="color:var(--warn)">${b.need} сұрақтың кілтін тексеру керек</span>`:''}</span></div>${b.st==='pending'?'<span class="pill w">Бекітуді күтуде</span>':''}<button class="btn s" data-act="editQs" data-kind="bank" data-id="${b.id}">${ad||(b.by===S.me.id&&b.st==='pending')?'Ашу':'Қарау'}</button></div>`).join('')||'<div class="empty">Банк бос. «Банкті импорттау», «Word құжаты» немесе «Сұрақ қосу» арқылы толтырыңыз.</div>'}</div>`}
function pendingView(){const list=S.bank.filter(b=>b.st==='pending');
 return `${head('Жаңа тапсырмалар','Мұғалімдер жіберген сұрақтар бекітуді күтуде.')}<div class="card">${list.map(b=>`<div class="item"><div class="t"><b>${esc(b.title)}</b><span class="small muted">${esc(b.s)} · ${b.n} сұрақ · ${esc((userById(b.by)||{}).name||'')} · ${fmtD(b.at)}</span></div><button class="btn s" data-act="editQs" data-kind="bank" data-id="${b.id}">Қарау</button><button class="btn s p" data-act="approve" data-id="${b.id}">Бекіту</button><button class="btn s d" data-act="delVar" data-id="${b.id}">Қабылдамау</button></div>`).join('')||'<div class="empty">Жаңа тапсырма жоқ.</div>'}</div>`}
function reportsView(){return `${head('Жіберілген олқылықтар','Оқушылар тест кезінде хабарлаған сұрақтағы қателер.')}<div class="card">${S.reps.map(r=>{const t=testById(r.t);return `<div class="item"><div class="t"><b>${esc(t?t.title:'Өшірілген тест')} · ${r.qi+1}-сұрақ</b><span class="small" style="display:block">${esc(r.msg)}</span><span class="small muted">${esc((userById(r.u)||{}).name||'')} · ${fmtD(r.at)}</span></div>${r.done?'<span class="pill ok">Қаралды</span>':`${t?`<button class="btn s" data-act="editQs" data-kind="tests" data-id="${t.id}" data-q="${r.qi}">Сұрақты ашу</button>`:''}<button class="btn s" data-act="repDone" data-id="${esc(r.id)}">Қаралды</button>`}</div>`}).join('')||'<div class="empty">Хабарлама жоқ.</div>'}</div>`}

/* ---------- question editor ---------- */
async function openEditor(kind,id,qi){try{const d=await call(kind+'/'+id);
 S.edit={kind,id,isNew:false,doc:{title:d.title,s:d.s,qs:d.qs||[]},ro:!(isAdmin()||(kind==='bank'&&d.by===S.me.id&&d.st==='pending'))};S.editQ=-1;S.view='edit';render();scrollTo(0,0);
 if(qi!=null)setTimeout(()=>{const e=$('#q'+qi);e&&e.scrollIntoView({block:'center'})},50)}catch(e){}}
function editView(){const E=S.edit;if(!E)return homeView();const d=E.doc,ro=E.ro,need=d.qs.filter(q=>q.need).length;
 return `<div class="row sp"><div><div class="eyebrow">${E.kind==='bank'?'Сұрақтар банкі':'Сынама тест'}</div><h1>${E.isNew?'Жаңа нұсқа':esc(d.title)}</h1><p class="sub">${d.qs.length} сұрақ · ${qsMax(d.qs)} ұпай${need?` · <b style="color:var(--warn)">${need} сұрақтың дұрыс жауабы белгіленбеген</b>`:''}</p></div><div class="row">${ro?'':`<button class="btn p" data-act="saveEdit">Сақтау</button>`}<button class="btn" data-act="cancelEdit">${ro?'Артқа':'Болдырмау'}</button></div></div>
 ${E.kind==='tests'&&!ro?'<div class="card small" style="background:var(--warns);border-color:var(--warn)">Тест сұрақтарын өзгерту тапсырған оқушылардың нәтижесін қайта есептейді.</div>':''}
 <div class="card grid g2"><label class="f">Атауы<input type="text" id="ed-title" value="${esc(d.title||'')}" ${ro?'disabled':''}></label><label class="f">Пән<select id="ed-s" ${ro||E.kind==='tests'?'disabled':''}>${subjOpts(d.s)}</select></label></div>
 ${d.qs.map((q,i)=>S.editQ===i&&!ro?qForm(q,i):qCard(q,i,ro)).join('')}
 ${ro?'':`<div class="row"><button class="btn" data-act="addQ" data-k="single">+ Бір жауапты</button><button class="btn" data-act="addQ" data-k="multi">+ Бірнеше жауапты</button><button class="btn" data-act="addQ" data-k="context">+ Мәтінмен</button><button class="btn" data-act="addQ" data-k="matching">+ Сәйкестендіру</button></div>`}`}
const KN={single:'Бір жауап',multi:'Бірнеше жауап',matching:'Сәйкестендіру',context:'Мәтін'};
function qCard(q,i,ro){return `<div class="card qprev ${q.need?'need':''}" id="q${i}"><div class="row sp"><b>${i+1}. <span class="pill g">${KN[q.k]}</span> <span class="small muted">${qMax(q)} ұпай</span></b>${ro?'':`<span class="row"><button class="btn s" data-act="editQ" data-i="${i}">Өңдеу</button><button class="btn s d" data-act="delQ" data-i="${i}">Өшіру</button></span>`}</div>
 ${q.c?`<div class="ctx small">${esc(q.c.length>500?q.c.slice(0,500)+'…':q.c)}${(q.ci||[]).map(u=>img(u)).join('')}</div>`:''}<div class="qtext small">${esc(q.t)}</div>${img(q.img)}
 ${q.k==='matching'?q.ml.map((l,j)=>`<div class="small">${j+1}) ${esc(l)} → <b>${esc(q.mr[q.am[j]]??'?')}</b></div>`).join('')+`<div class="tiny muted">Нұсқалар: ${q.mr.map((r,k)=>LET[k]+') '+esc(r)).join(' · ')}</div>`:q.o.map((o,j)=>`<div class="optp ${(q.a||[]).includes(j)?'c':''}" ${ro?'':`data-act="toggleA" data-i="${i}" data-j="${j}" title="Дұрыс жауап ретінде белгілеу"`}><b>${LET[j]}</b><span>${esc(o)}</span></div>`).join('')}
 ${q.need&&!ro?'<div class="tiny" style="color:var(--warn)">Дұрыс жауапты нұсқаны басып белгілеңіз.</div>':''}</div>`}
function qForm(q,i){const m=q.k==='matching';
 return `<div class="card grid" id="q${i}" style="border-color:var(--pri)"><div class="row sp"><b>${i+1}-сұрақты өңдеу</b><select id="qf-k" style="max-width:220px">${['single','multi','context','matching'].map(k=>`<option value="${k}" ${q.k===k?'selected':''}>${{single:'Бір жауапты',multi:'Бірнеше жауапты',matching:'Сәйкестендіру',context:'Мәтінмен (контекст)'}[k]}</option>`).join('')}</select></div>
 <label class="f">Мәтін / контекст (міндетті емес)<textarea id="qf-c" style="min-height:80px">${esc(q.c)}</textarea></label><label class="f">Сұрақ<textarea id="qf-t" style="min-height:80px">${esc(q.t)}</textarea></label>
 ${m?`<div class="grid g2"><label class="f">Сол жақ (әр жол — бір элемент)<textarea id="qf-ml">${esc((q.ml||[]).join('\n'))}</textarea></label><label class="f">Оң жақ нұсқалар (A, B, C… ретімен)<textarea id="qf-mr">${esc((q.mr||[]).join('\n'))}</textarea></label></div><label class="f">Дұрыс жұптар, мысалы: 1-B, 2-D<input type="text" id="qf-am" value="${esc((q.am||[]).map((r,j)=>r>=0?(j+1)+'-'+LET[r]:'').filter(Boolean).join(', '))}"></label>`
 :`<label class="f">Жауап нұсқалары (әр жол — бір нұсқа)<textarea id="qf-o">${esc((q.o||[]).join('\n'))}</textarea></label><label class="f">Дұрыс жауап(тар), мысалы: B немесе A, C<input type="text" id="qf-a" value="${esc((q.a||[]).map(x=>LET[x]).join(', '))}"></label>`}
 <label class="f" style="max-width:160px">Ұпай<input type="number" id="qf-p" min="1" max="10" value="${qMax(q)}"></label>
 <div class="row"><button class="btn p" data-act="saveQ" data-i="${i}">Дайын</button><button class="btn" data-act="editQ" data-i="-1">Болдырмау</button></div></div>`}
const letIdx=s=>{const m={'А':0,'В':1,'С':2,'Е':4,'Б':1,'Г':3,'Д':3,'Н':7};s=s.trim().toUpperCase();if(!s)return -1;const c=s[0];if(LET.includes(c))return LET.indexOf(c);return m[c]??-1};
function readQForm(i){const q=S.edit.doc.qs[i],k=$('#qf-k').value,n={...q,k,t:$('#qf-t').value.trim(),c:$('#qf-c').value.trim(),p:Math.max(1,+$('#qf-p').value||1)};delete n.need;
 if(k==='matching'){if(!$('#qf-ml')){n.ml=['',''];n.mr=['','','',''];n.am=[-1,-1];n.o=[];n.a=[];n.need=true;return n}
  n.ml=$('#qf-ml').value.split('\n').map(s=>s.trim()).filter(Boolean);n.mr=$('#qf-mr').value.split('\n').map(s=>s.trim()).filter(Boolean);n.am=n.ml.map(()=>-1);
  $('#qf-am').value.split(/[,;]/).forEach(p=>{const m=p.trim().match(/^(\d+)\s*[-–:)]\s*(.)/);if(m){const L=+m[1]-1,R=letIdx(m[2]);if(L>=0&&L<n.ml.length&&R>=0&&R<n.mr.length)n.am[L]=R}});n.o=[];n.a=[];if(n.am.some(x=>x<0))n.need=true}
 else{n.o=$('#qf-o')?$('#qf-o').value.split('\n').map(s=>s.trim()).filter(Boolean):['','','',''];n.a=$('#qf-a')?[...new Set($('#qf-a').value.split(/[,;\s]+/).map(letIdx).filter(x=>x>=0&&x<n.o.length))]:[];if(k!=='multi'&&n.a.length>1)n.a=[n.a[0]];if(!n.a.length)n.need=true;delete n.ml;delete n.mr;delete n.am}
 return n}
async function saveEdit(el){const E=S.edit,d=E.doc;d.title=$('#ed-title').value.trim()||d.title||'Нұсқа';d.s=$('#ed-s').value;
 if(!d.qs.length){toast('Кемінде бір сұрақ қосыңыз');return}
 if(S.editQ>=0&&$('#qf-k'))d.qs[S.editQ]=readQForm(S.editQ);
 el.disabled=true;
 try{if(E.kind==='bank'){const r=await call(E.isNew?'bank':'bank/'+E.id,{title:d.title,s:d.s,qs:d.qs},E.isNew?'POST':'PUT');
   if(E.makeTest&&isAdmin()){S.edit=null;S.view='bank';await load(true);testModal(null,[r.id]);return}}
  else await call('tests/'+E.id,{title:d.title,qs:d.qs},'PUT');
  const k=E.kind;S.edit=null;S.editQ=-1;S.view=k==='bank'?'bank':'tests';await load(true);toast('Сақталды')}catch(e){el.disabled=false}}

/* ---------- word import ---------- */
function wordModal(){openModal(`<h2>Word құжатынан тест құру</h2><p class="sub">.docx немесе .txt файлын таңдаңыз. Танылған сұрақтарды сақтамас бұрын тексеріп, керек болса түзетесіз.</p>
 <label class="f">Пән<select id="wm-s">${subjOpts(SUBJ[0])}</select></label><label class="f">Нұсқа атауы<input type="text" id="wm-t" placeholder="Мысалы: Қаңтар жинағы · 01-нұсқа"></label>
 <label class="f">Файл<input type="file" id="wm-f" accept=".docx,.txt"></label><details class="small"><summary style="cursor:pointer;font-weight:600">Құжат пішімі</summary><pre style="white-space:pre-wrap;background:var(--soft);padding:10px;border-radius:10px">1. Сұрақ мәтіні
A) бірінші нұсқа
B) екінші нұсқа
C) үшінші нұсқа
D) төртінші нұсқа
Жауабы: B

немесе құжат соңында:
Жауаптар
1-B 2-A 3-C,D</pre><p class="muted">Бірнеше жолдан тұратын мәтін келесі сұрақтарға контекст ретінде алынады. Word ішіндегі суреттер алынбайды.</p></details>
 <div id="wm-err" class="small" style="color:var(--bad)"></div><div class="row"><button class="btn p" data-act="wordGo">Тануды бастау</button><button class="btn" data-act="close">Болдырмау</button></div>`)}
function loadScript(src){return new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
async function wordGo(){const f=$('#wm-f').files[0],err=m=>{$('#wm-err').textContent=m};if(!f)return err('Файлды таңдаңыз.');
 let raw='';try{if(/\.txt$/i.test(f.name))raw=await f.text();else{if(!self.mammoth){err('Құжатты оқу құралы жүктелуде…');await loadScript('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js')}const r=await mammoth.extractRawText({arrayBuffer:await f.arrayBuffer()});raw=r.value}}catch(e){return err('Файлды оқу мүмкін болмады.')}
 const qs=parseText(raw);if(!qs.length)return err('Сұрақтар табылмады. Құжат пішімін тексеріңіз.');
 S.edit={kind:'bank',isNew:true,makeTest:true,doc:{title:$('#wm-t').value.trim()||f.name.replace(/\.\w+$/,''),s:$('#wm-s').value,qs}};S.editQ=-1;closeModal();S.view='edit';render();scrollTo(0,0);toast(`${qs.length} сұрақ танылды`)}
function parseText(raw){
 const lines=raw.replace(/ /g,' ').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const qRe=/^(\d{1,3})\s*[.)]\s*(.+)$/,oRe=/^[*+]?\s*([A-HА-ЕС])\s*[).]\s*(.*)$/,aRe=/^(дұрыс жауабы|жауабы|жауап|ответ|answer|кілт)\s*[:\-–]?\s*([A-HА-ЕС](?:\s*[,;и\s]\s*[A-HА-ЕС])*)\s*\.?$/i,kh=/^(жауаптар|жауап кілті|кілттер|кілт|ответы|answers|key)\s*[:.]?$/i,kp=/(\d{1,3})\s*[-–.)]\s*([A-HА-ЕС](?:\s*[,;]?\s*[A-HА-ЕС](?![a-zа-я]))*)/g;
 const qs=[],key={};let cur=null,ctx='',pend=[],keyMode=false;
 const isKeyLine=l=>{const m=[...l.matchAll(kp)];return m.length>=2&&l.replace(kp,'').replace(/[\s,;]/g,'').length<4};
 const flush=()=>{if(pend.length){const tx=pend.join('\n');if(tx.length>=120||pend.length>1)ctx=tx;else if(cur&&cur.o.length)cur.o[cur.o.length-1]+=' '+tx;pend=[]}};
 for(const l of lines){
  if(kh.test(l)){keyMode=true;continue}
  if(keyMode||isKeyLine(l)){let any=false;for(const m of l.matchAll(kp)){any=true;key[+m[1]]=m[2].split(/[\s,;]+/).map(letIdx).filter(x=>x>=0)}if(any||keyMode)continue}
  let m=l.match(aRe);if(m&&cur){cur.a=m[2].split(/[\s,;и]+/).map(letIdx).filter(x=>x>=0);continue}
  m=l.match(oRe);if(m&&cur&&!pend.length){let txt=m[2];const mark=/^[*+]/.test(l)||/\s[(]?\+[)]?$|\s\*$/.test(txt);txt=txt.replace(/\s[(]?\+[)]?$|\s\*$/,'');if(mark)cur.mk.push(cur.o.length);cur.o.push(txt);continue}
  m=l.match(qRe);if(m&&(!cur||cur.o.length||!cur.t)){flush();cur={n:+m[1],t:m[2],o:[],a:null,mk:[],c:ctx};qs.push(cur);continue}
  if(cur&&!cur.o.length){cur.t+='\n'+l;continue}
  pend.push(l)}
 return qs.filter(q=>q.o.length>=2).map(q=>{let a=q.a||key[q.n]||(q.mk.length?q.mk:null)||[];a=a.filter(x=>x<q.o.length);const k=a.length>1?'multi':q.c?'context':'single';
  const o={k,t:q.t,c:q.c,o:q.o,a,p:k==='multi'?2:1,img:'',ci:[]};if(!a.length)o.need=true;return o})}

/* ---------- JSON bank import ---------- */
function jsonModal(){openModal(`<h2>Сұрақтар банкін импорттау</h2><p class="sub">Бұрынғы платформадан экспортталған <b>bank.json</b> файлын таңдаңыз. Суреттер серверге жүктеледі, бұл бірнеше минут алуы мүмкін. Бетті жаппаңыз.</p>
 <label class="f">Файл<input type="file" id="jm-f" accept=".json,application/json"></label><div id="jm-p" class="grid small"></div><div class="row"><button class="btn p" data-act="jsonGo">Импорттау</button><button class="btn" data-act="close">Жабу</button></div>`)}
async function jsonGo(btn){const f=$('#jm-f').files[0],P=$('#jm-p'),say=h=>{P.innerHTML=h};if(!f){say('Файлды таңдаңыз.');return}
 let data;try{data=JSON.parse(await f.text())}catch(e){say('Файлды оқу мүмкін болмады.');return}
 const vars=Array.isArray(data.variants)?data.variants:[];if(!vars.length){say('Файлда нұсқалар жоқ.');return}
 btn.disabled=true;const imgs=data.images||{},keys=Object.keys(imgs),map={};let n=0,fail=0;
 const exist=new Set(S.bank.map(b=>b.s+'|'+b.title));
 const needImgs=new Set();vars.forEach(x=>{if(exist.has(x.s+'|'+x.title))return;(x.qs||[]).forEach(q=>{[q.img||q.image,...(q.ci||q.contextImages||[])].forEach(u=>{if(u&&imgs[u])needImgs.add(u)})})});
 const todo=keys.filter(k=>needImgs.has(k));
 const worker=async()=>{while(todo.length){const k=todo.shift();for(let tr=0;tr<3;tr++){try{const r=await api('images',{data:imgs[k]});map[k]=r.url;break}catch(e){if(tr===2)fail++;await new Promise(r=>setTimeout(r,800))}}n++;if(n%5===0||!todo.length)say(`Суреттер: ${n} / ${needImgs.size}<div class="bar"><i style="width:${pct(n,needImgs.size)}%"></i></div>`)}};
 await Promise.all([worker(),worker(),worker()]);
 const fix=u=>map[u]||safeImg(u)||'';let v=0,qn=0;
 for(const x of vars){const s=SUBJ.includes(x.s)?x.s:(x.s||'Басқа'),title=String(x.title||'Нұсқа');if(exist.has(s+'|'+title)){v++;continue}
  const qs=(x.qs||[]).map(q=>{const o=normQ(q);o.img=fix(o.img);o.ci=(o.ci||[]).map(fix).filter(Boolean);return o});
  for(let i=0;i<qs.length;i+=150){const part=qs.slice(i,i+150),t=qs.length>150?`${title} (${i/150+1}-бөлік)`:title;try{await api('bank',{title:t,s,qs:part,quiet:true});qn+=part.length}catch(e){fail++}}
  v++;say(`Нұсқалар: ${v} / ${vars.length}<div class="bar"><i style="width:${pct(v,vars.length)}%"></i></div>`)}
 say(`<b style="color:var(--ok)">Дайын: ${qn} сұрақ, ${Object.keys(map).length} сурет жүктелді.</b>${fail?` <span style="color:var(--warn)">${fail} элемент жүктелмеді, импортты қайта бастасаңыз, қалғаны ғана қосылады.</span>`:''}`);btn.disabled=false;load(true)}

/* ---------- users & classes ---------- */
function usersView(){const rf=S.f.ur||'',cf=S.f.uc||'',q=(S.f.uq||'').toLowerCase();
 const list=S.users.filter(u=>(!rf||u.role===rf)&&(!cf||u.cls===cf)&&(!q||(u.name+' '+u.login).toLowerCase().includes(q)));
 return `${head('Қолданушылар','Аккаунттар, рөлдер және пәндер.','<button class="btn p" data-act="userModal">Қолданушы қосу</button><button class="btn" data-act="bulkModal">Тізіммен қосу</button>')}
 <div class="card grid"><h3>Екі әкімші аккаунты</h3><p class="small muted" style="margin:0">1-әкімші негізгі жұмысты басқарады. 2-әкімші соған қоса аккаунттарды өшіреді, архивтерді тазалайды және платформаны баптайды.</p>
 <div class="row"><select data-ch="f" data-k="ur" style="max-width:180px"><option value="">Барлық рөл</option><option value="admin" ${rf==='admin'?'selected':''}>Әкімші</option><option value="teacher" ${rf==='teacher'?'selected':''}>Мұғалім</option><option value="student" ${rf==='student'?'selected':''}>Оқушы</option></select><select data-ch="f" data-k="uc" style="max-width:150px"><option value="">Барлық сынып</option>${S.classes.map(c=>`<option ${c.id===cf?'selected':''}>${esc(c.id)}</option>`).join('')}</select><input type="search" placeholder="Аты немесе логин" data-ch="f" data-k="uq" value="${esc(S.f.uq||'')}" style="max-width:260px"><span class="small muted">${list.length} қолданушы</span></div></div>
 <div class="card scroll"><table class="stack"><thead><tr><th>Аты-жөні</th><th>Логин</th><th>Рөлі</th><th>Сыныбы / пәндері</th><th>Күйі</th><th></th></tr></thead><tbody>${list.map(u=>`<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.login)}</td><td>${esc(ROLE(u))}</td><td>${u.role==='student'?esc((u.cls||'—')+' · '+(u.track==='creative'?'Шығармашылық · 2 пән · 30 балл':((u.el||[]).join(' + ')||'Бейіндік пән таңдалмаған'))):u.role==='teacher'?esc((u.subj||[]).join(', ')||'—'):'—'}</td><td>${u.active===false?'<span class="pill g">Өшірілген</span>':'<span class="pill ok">Белсенді</span>'}</td>
 <td><div class="row">${u.id===S.me.id?'<span class="small muted">Сіз</span>':(u.role==='admin'&&!isA2())?'':`<button class="btn s" data-act="userModal" data-id="${u.id}">Өңдеу</button><button class="btn s" data-act="resetPw" data-id="${u.id}">Пароль</button><button class="btn s d" data-act="delUser" data-id="${u.id}">Өшіру</button>`}</div></td></tr>`).join('')}</tbody></table>${list.length?'':'<div class="empty">Қолданушы жоқ.</div>'}</div>`}
function userModal(id){const u=id?userById(id):{role:'student',active:true,el:[],subj:[],track:'main'};const isNew=!id;
 openModal(`<h2>${isNew?'Қолданушы қосу':'Қолданушыны өңдеу'}</h2><div class="grid g2"><label class="f">Аты-жөні<input type="text" id="um-name" value="${esc(u.name||'')}"></label><label class="f">Логин (латынша)<input type="text" id="um-login" value="${esc(u.login||'')}" autocapitalize="off"></label>
 <label class="f">Рөлі<select id="um-role" data-ch="umrole"><option value="student" ${u.role==='student'?'selected':''}>Оқушы</option><option value="teacher" ${u.role==='teacher'?'selected':''}>Мұғалім</option>${isA2()?`<option value="admin1" ${u.role==='admin'&&u.lvl!==2?'selected':''}>1-әкімші</option><option value="admin2" ${u.role==='admin'&&u.lvl===2?'selected':''}>2-әкімші</option>`:''}</select></label>
 ${isNew?`<label class="f">Пароль<input type="text" id="um-pw" value="${String(100000+Math.floor(Math.random()*900000))}"></label>`:`<label class="f">Күйі<select id="um-act"><option value="1" ${u.active!==false?'selected':''}>Белсенді</option><option value="0" ${u.active===false?'selected':''}>Өшірілген</option></select></label>`}</div>
 <div id="um-st" class="grid" ${u.role==='student'?'':'hidden'}><div class="grid g2"><label class="f">Сыныбы<select id="um-cls"><option value="">—</option>${S.classes.map(c=>`<option ${c.id===u.cls?'selected':''}>${esc(c.id)}</option>`).join('')}</select></label><label class="f">Бағыты<select id="um-tr"><option value="main" ${u.track!=='creative'?'selected':''}>Негізгі (140 балл)</option><option value="creative" ${u.track==='creative'?'selected':''}>Шығармашылық (30 балл)</option></select></label>
 <label class="f">1-бейіндік пән<select id="um-e1"><option value="">—</option>${ELECT.map(s=>`<option ${(u.el||[])[0]===s?'selected':''}>${esc(s)}</option>`).join('')}</select></label><label class="f">2-бейіндік пән<select id="um-e2"><option value="">—</option>${ELECT.map(s=>`<option ${(u.el||[])[1]===s?'selected':''}>${esc(s)}</option>`).join('')}</select></label></div></div>
 <div id="um-te" class="f" ${u.role==='teacher'?'':'hidden'}><span class="small muted" style="font-weight:600">Пәндері</span><div class="row">${SUBJ.map(s=>`<label class="row small"><input type="checkbox" class="chk um-subj" value="${esc(s)}" ${(u.subj||[]).includes(s)?'checked':''}>${esc(s)}</label>`).join('')}</div></div>
 <div id="um-err" class="small" style="color:var(--bad)"></div><div class="row"><button class="btn p" data-act="saveUser" data-id="${id||''}">Сақтау</button><button class="btn" data-act="close">Болдырмау</button></div>`)}
async function saveUser(el){const id=el.dataset.id,r=$('#um-role').value;
 const d={name:$('#um-name').value.trim(),login:$('#um-login').value.trim(),role:r.startsWith('admin')?'admin':r,lvl:r==='admin2'?2:1,cls:$('#um-cls').value,track:$('#um-tr').value,el:[$('#um-e1').value,$('#um-e2').value].filter(Boolean),subj:$$('.um-subj').filter(x=>x.checked).map(x=>x.value)};
 if(id)d.active=$('#um-act').value==='1';else d.pw=$('#um-pw').value.trim();el.disabled=true;
 try{const res=await api(id?'users/'+id:'users',d,id?'PUT':'POST');await load(true);
  if(id){closeModal();toast('Сақталды')}else openModal(`<h2>Аккаунт жасалды</h2><table><tr><th>Аты-жөні</th><td>${esc(d.name)}</td></tr><tr><th>Логин</th><td>${esc(res.login)}</td></tr><tr><th>Пароль</th><td><b>${esc(res.pw)}</b></td></tr></table><p class="small muted">Бұл парольді қазір көшіріп алыңыз, ол қайта көрсетілмейді.</p><div class="row"><button class="btn" data-act="copy" data-t="${esc(res.login+' / '+res.pw)}">Көшіру</button><button class="btn p" data-act="close">Дайын</button></div>`)}
 catch(e){$('#um-err').textContent=e.message;el.disabled=false}}
function bulkModal(){openModal(`<h2>Тізіммен қосу</h2><p class="sub">Әр жолға бір оқушы. Бөлгіш — нүктелі үтір немесе Tab (Excel-ден көшіруге болады):</p><pre class="small" style="background:var(--soft);padding:10px;border-radius:10px;white-space:pre-wrap">Аты-жөні; Сынып; 1-бейіндік пән; 2-бейіндік пән; Логин; Пароль</pre><p class="tiny muted">Сынып жоқ болса, автоматты түрде қосылады. Логин мен пароль бос болса, өзі жасалады. Бейіндік пән орнына «Шығармашылық» деп жазуға болады.</p>
 <textarea id="bm-t" style="min-height:200px" placeholder="Әлиева Айгерім; 11А; Математика; Физика"></textarea><div id="bm-err" class="small"></div><div class="row"><button class="btn p" data-act="bulkGo">Қосу</button><button class="btn" data-act="close">Болдырмау</button></div>`)}
const translit=s=>{const m={а:'a',ә:'a',б:'b',в:'v',г:'g',ғ:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'i',к:'k',қ:'q',л:'l',м:'m',н:'n',ң:'n',о:'o',ө:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ұ:'u',ү:'u',ф:'f',х:'h',һ:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sh',ы:'y',і:'i',э:'e',ю:'yu',я:'ya',ъ:'',ь:''};return s.toLowerCase().split('').map(c=>m[c]??(/[a-z0-9]/.test(c)?c:'')).join('')};
async function bulkGo(btn){const rows=$('#bm-t').value.split('\n').map(l=>l.split(/\t|;/).map(s=>s.trim())).filter(r=>r[0]);if(!rows.length)return;btn.disabled=true;
 const taken=new Set(S.users.map(u=>(u.login||'').toLowerCase())),out=[];let i=0;
 for(const r of rows){const [name,cls,e1,e2,lg,pwIn]=r;let login=lg||'';
  if(!login){const p=name.split(/\s+/);const base=translit(p[1]||p[0])||'user';login=base.charAt(0).toUpperCase()+base.slice(1);let k=login,j=2;while(taken.has(k.toLowerCase()))k=login+j++;login=k}
  taken.add(login.toLowerCase());const cr=/шығармашылық/i.test(e1||'');
  try{const res=await api('users',{name,login,role:'student',cls:cls||'',track:cr?'creative':'main',el:cr?[]:[e1,e2].filter(s=>SUBJ.includes(s)),pw:pwIn||'',quiet:true});out.push([name,res.login,res.pw,cls||''])}catch(e){out.push([name,login,'— '+e.message,cls||''])}
  $('#bm-err').textContent=`${++i} / ${rows.length}`}
 await load(true);const txt=out.map(r=>r.join('\t')).join('\n');
 openModal(`<h2>${out.filter(r=>!r[2].startsWith('—')).length} аккаунт жасалды</h2><p class="small muted">Парольдер қайта көрсетілмейді, кестені көшіріп алыңыз.</p><div class="scroll" style="max-height:50vh"><table><thead><tr><th>Аты-жөні</th><th>Логин</th><th>Пароль</th><th>Сынып</th></tr></thead><tbody>${out.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="row"><button class="btn" data-act="copy" data-t="${esc(txt)}">Кестені көшіру</button><button class="btn" data-act="dlTxt" data-t="${esc(txt)}">Файл ретінде жүктеу</button><button class="btn p" data-act="close">Дайын</button></div>`)}
function classesView(){return `${head('Сыныптар','Оқушылар сыныптарға бөлінеді, тест сыныпқа жарияланады.')}
 <div class="card row"><input type="text" id="cl-n" placeholder="Мысалы: 11А" style="max-width:200px"><button class="btn p" data-act="addCls">Сынып қосу</button></div>
 <div class="grid g4">${S.classes.map(c=>{const n=students().filter(u=>u.cls===c.id).length;return `<div class="card stat"><div class="ic">${esc(c.id.replace(/\D/g,'')||'#')}</div><b>${esc(c.id)}</b><small>${n} оқушы</small><div class="row"><button class="btn s" data-act="go" data-v="users" data-f="uc" data-fv="${esc(c.id)}">Оқушылар</button>${n?'':`<button class="btn s d" data-act="delCls" data-id="${esc(c.id)}">Өшіру</button>`}</div></div>`}).join('')||'<div class="card empty">Сынып жоқ.</div>'}</div>`}

/* ---------- results ---------- */
function resultRows(){const cf=S.f.rc||'',sf=S.f.rs||'',rf=S.f.rr||'';
 const tests=S.tests.filter(t=>t.st!=='draft'&&(!sf||t.s===sf)&&(!rf||(t.round||t.id)===rf)&&mySubj().includes(t.s)),lm=latestMap(S.atts);
 return students().filter(u=>!cf||u.cls===cf).map(u=>{const ts=tests.filter(t=>assigned(t,u)||lm.has(u.id+'|'+t.id));if(!ts.length)return null;
  let sc=0,mx=0,done=0,pubN=0,last=0;const det=ts.map(t=>{const a=lm.get(u.id+'|'+t.id);mx+=t.max;if(!a)return{t,a:null};const r=res(a,t);sc+=r.score;if(isDone(a))done++;if(a.pub)pubN++;last=Math.max(last,a.s);return{t,a,r}});
  return{u,det,sc,mx,done,att:det.filter(d=>d.a).length,n:ts.length,pubN,last,fin:done===ts.length}}).filter(Boolean)}
function resultsView(){const cf=S.f.rc||'',sf=S.f.rs||'',rf=S.f.rr||'',ad=isAdmin();let rows=resultRows();if(S.f.low)rows=rows.filter(r=>r.sc>5);rows.sort((a,b)=>b.sc-a.sc);
 return `${head('Тест нәтижелері','Нәтижелерді талдап, келесі қадамды жоспарлаңыз.','<button class="btn" data-act="csv">Excel (CSV)</button>')}
 <div class="card grid"><div class="row"><select data-ch="f" data-k="rr" style="max-width:260px"><option value="">Барлық сынама</option>${roundsList().map(r=>`<option value="${esc(r.id)}" ${r.id===rf?'selected':''}>${esc(r.name)}</option>`).join('')}</select><select data-ch="f" data-k="rc" style="max-width:150px"><option value="">Барлық сынып</option>${S.classes.map(c=>`<option ${c.id===cf?'selected':''}>${esc(c.id)}</option>`).join('')}</select><select data-ch="f" data-k="rs" style="max-width:240px"><option value="">Барлық пән</option>${mySubj().map(s=>`<option ${s===sf?'selected':''}>${esc(s)}</option>`).join('')}</select><label class="row small"><input type="checkbox" class="chk" data-ch="low" ${S.f.low?'checked':''}> Жалпы балы 0–5 нәтижелерді тізімнен алу</label></div>
 <p class="small muted" style="margin:0">Бір сынамаға тиесілі, сүзгіде көрсетілген пәндердің ұпайлары қосылады. Қайта тапсыруда әр тесттің соңғы талпынысы есептеледі. Аяқталмаған пән бар болса, нәтиже аралық болып белгіленеді. Оқушының атын басып, пәндерін қараңыз.</p>
 ${ad?`<div class="row"><button class="btn s" data-act="selAll" data-ids="${rows.map(r=>r.u.id).join(',')}">Көрсетілгеннің барлығын белгілеу · ${rows.length}</button><span class="small muted">Белгіленді: ${S.sel.size}</span><button class="btn s p" data-act="pubRes" data-v="1" ${S.sel.size?'':'disabled'}>Белгіленген нәтижелерді жариялау</button><button class="btn s" data-act="pubRes" data-v="0" ${S.sel.size?'':'disabled'}>Жариялауды алу</button><button class="btn s d" data-act="delRes" ${S.sel.size?'':'disabled'}>Белгіленген нәтижелерді өшіру</button></div>`:''}</div>
 <div class="card scroll"><table class="stack"><thead><tr>${ad?'<th>Белгілеу</th>':''}<th>Оқушы</th><th>Сынып / күні</th><th class="n">Жалпы балл</th><th>Тапсырылған пәндер</th><th></th></tr></thead><tbody>${rows.map(r=>{const p=pct(r.sc,r.mx),op=S.open.has(r.u.id);
 return `<tr>${ad?`<td><input type="checkbox" class="chk" data-ch="sel" data-id="${r.u.id}" ${S.sel.has(r.u.id)?'checked':''} aria-label="Белгілеу"></td>`:''}<td><b>${esc(r.u.name)}</b></td><td>${esc(r.u.cls||'')}<div class="tiny muted">${r.last?fmtDay(r.last):'Күні белгіленбеген'}</div></td><td class="n"><b>${r.sc} / ${r.mx}</b><div class="tiny muted">${p}% · ${r.fin?'Қорытынды':'Аралық нәтиже'}</div><div class="tiny">${r.pubN===0?'<span class="muted">Оқушыға жарияланбаған</span>':r.pubN>=r.att?'<span style="color:var(--ok)">Жарияланған</span>':'<span style="color:var(--warn)">Ішінара жарияланған</span>'}</div></td><td>${r.done} / ${r.n}<div class="tiny muted">${r.fin?'Барлық пән аяқталды':'Қалған пәндер бар'}</div></td><td><button class="btn s" data-act="toggle" data-id="${r.u.id}">${op?'Жабу':'Пәндерін қарау'}</button></td></tr>
 ${op?`<tr><td colspan="${ad?6:5}" style="background:var(--soft)">${r.det.map(d=>`<div class="item"><div class="t"><b>${esc(d.t.s)}</b><span class="small muted">${esc(d.t.title)}</span></div>${d.a?`<span class="pill ${isDone(d.a)?'ok':'w'}">${d.r.score} / ${d.r.max} · ${d.r.pct}% · баға ${grade(d.r.pct)}</span><span class="small muted">${d.r.correct} дұрыс · ${d.r.wrong} қате · ${isDone(d.a)?fmtD(d.a.sub||d.a.dl):'тапсыруда'}</span>${ad?`<button class="btn s" data-act="retake" data-t="${d.t.id}" data-u="${r.u.id}">Қайта тапсыруға беру</button>`:''}<button class="btn s" data-act="viewAns" data-a="${esc(d.a.id)}">Жауаптары</button>`:'<span class="pill g">Бастамаған</span>'}</div>${d.a&&S.open.has('a:'+d.a.id)?reviewHtml(d.a.id):''}`).join('')}</td></tr>`:''}`}).join('')}</tbody></table>${rows.length?'':'<div class="empty">Сүзгіге сай нәтиже жоқ.</div>'}</div>`}
function download(name,text,type){const b=new Blob([text],{type}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)}
function exportCsv(){const rows=resultRows(),subs=[...new Set(rows.flatMap(r=>r.det.map(d=>d.t.s)))];
 const q=v=>{v=String(v??'');return /[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
 const lines=[['Оқушы','Сынып',...subs,'Жалпы балл','Максимум','%','Күйі'].map(q).join(';')];
 rows.forEach(r=>lines.push([r.u.name,r.u.cls,...subs.map(s=>{const d=r.det.find(x=>x.t.s===s);return d&&d.a?d.r.score:''}),r.sc,r.mx,pct(r.sc,r.mx),r.fin?'Қорытынды':'Аралық'].map(q).join(';')));
 download(`natizheler-${fmtDay(now())}.csv`,'﻿'+lines.join('\r\n'),'text/csv;charset=utf-8')}

/* ---------- log, settings, guide ---------- */
function logView(){return `${head('Әрекеттер журналы','Соңғы 300 әрекет.')}<div class="card scroll"><table class="stack"><thead><tr><th>Уақыты</th><th>Кім</th><th>Әрекет</th><th>Нысан</th></tr></thead><tbody>${S.log.map(l=>`<tr><td class="n">${fmtD(l.at)}</td><td>${esc(l.actor)}</td><td>${esc(l.action)}</td><td>${esc(l.target)}</td></tr>`).join('')}</tbody></table>${S.log.length?'':'<div class="empty">Журнал бос.</div>'}</div>`}
function settingsView(){const s=S.settings;return `${head('Платформа баптаулары','Бұл бөлім 2-әкімшіге қолжетімді.')}
 <div class="card grid"><label class="f">Мектептің толық атауы<input type="text" id="st-school" value="${esc(s.school||'')}"></label><label class="f">Оқу жылы<input type="text" id="st-year" value="${esc(s.year||'')}"></label><label class="f">Басты беттегі түсіндірме<input type="text" id="st-sub" value="${esc(s.subtitle||'')}"></label><label class="f">Қолдау хабарламасы<textarea id="st-sup" style="min-height:80px">${esc(s.support||'')}</textarea></label><div><button class="btn p" data-act="saveSet">Баптауларды сақтау</button></div></div>
 <div class="card grid" style="border-color:var(--bad)"><h2>Деректерді тазалау</h2><p class="small muted" style="margin:0">Бұл әрекеттерді қайтару мүмкін емес.</p><div class="row"><button class="btn d" data-act="wipe" data-w="arch">Архивтегі тесттерді өшіру</button><button class="btn d" data-act="wipe" data-w="att">Барлық нәтижелерді өшіру</button><button class="btn d" data-act="wipe" data-w="log">Журналды тазалау</button></div></div>`}
function guideView(){const st=S.me.role==='student';return `${head('Нұсқаулық','')}<div class="card grid" style="max-width:760px">${st?`<h3>Тест тапсыру</h3><ol style="margin:0;padding-left:20px;display:grid;gap:6px"><li>«Менің тесттерім» бөлімінен пәнді таңдап, «Бастау» басыңыз.</li><li>Сынама уақыты алғашқы пәнді бастағанда басталады және барлық пәнге ортақ.</li><li>Жауаптар автоматты түрде сақталады. Интернет үзілсе, «Жалғастыру» арқылы қайта кіресіз.</li><li>Барлық сұраққа жауап беріп, «Аяқтау» басыңыз. Уақыт біткенде тест өзі жіберіледі.</li><li>Сұрақта қате байқасаңыз, «Қате бар ма?» батырмасы арқылы хабарлаңыз.</li><li>Парольді мәзірдегі «Парольді өзгерту» арқылы ауыстыра аласыз.</li></ol>`:
 `<h3>Жұмыс реті</h3><ol style="margin:0;padding-left:20px;display:grid;gap:6px"><li>Сыныптарды қосыңыз, оқушыларды «Тізіммен қосу» арқылы енгізіңіз (Excel-ден көшіруге болады).</li><li>Сұрақтар банкін импорттаңыз немесе Word құжатын жүктеңіз. Дұрыс жауабы белгіленбеген сұрақтар сарымен көрсетіледі.</li><li>Банктен нұсқаларды белгілеп, «Тест құру» басыңыз. Бір рет құрылған тесттер бір сынамаға біріктіріледі және уақыты ортақ болады.</li><li>Оқушылар тапсырған соң «Нәтижелер» бөлімінде тексеріп, оқушыларға жариялаңыз.</li><li>Сынама біткенде тестті «Сынаманы аяқтау» арқылы архивке жіберіңіз.</li></ol>
 <h3>Ұпай есептеу</h3><p class="small" style="margin:0">Бір жауапты сұрақ — 1 ұпай. Бірнеше жауапты — 2 ұпай: толық дұрыс 2, бір қате 1. Сәйкестендіру — әр дұрыс жұпқа 1 ұпай. Баға: 85%+ — 5, 65%+ — 4, 40%+ — 3.</p>
 <h3>Қауіпсіздік</h3><p class="small" style="margin:0">Жауап кілттері тек серверде сақталады, оқушыға тест кезінде жіберілмейді. Уақыт серверде бақыланады. Парольдер шифрланған түрде сақталады.</p>`}</div>`}

/* ========== actions ========== */
let pendingConfirm=null;
function confirmDo(msg,fn){pendingConfirm=fn;openModal(`<h2>Растаңыз</h2><p>${esc(msg)}</p><div class="row"><button class="btn p" data-act="confirmYes">Иә, орындау</button><button class="btn" data-act="close">Болдырмау</button></div>`)}
const A={
 drawer(){S.drawer=!S.drawer;render()},
 go(el){S.view=el.dataset.v;S.drawer=false;S.sel.clear();S.open.clear();if(el.dataset.f)S.f[el.dataset.f]=el.dataset.fv;render();scrollTo(0,0)},
 logout(){logout()},close(){closeModal()},pw(){S.drawer=false;render();pwModal(false)},
 async savePw(el){const a=$('#np1').value,b=$('#np2').value,e=m=>{$('#np-err').textContent=m};if(a.length<6)return e('Пароль кемінде 6 таңба.');if(a!==b)return e('Парольдер сәйкес емес.');
  try{await api('password',{old:$('#np0').value,pw:a});closeModal();toast('Пароль өзгертілді');load(true)}catch(x){e(x.message)}},
 setup(){doSetup()},start(el){startTest(el.dataset.id)},
 pick(el){const E=S.exam,q=E.qs[E.idx],j=+el.dataset.j;if(q.k==='multi'){const s=new Set(E.ans[E.idx]||[]);s.has(j)?s.delete(j):s.add(j);E.ans[E.idx]=[...s].sort()}else E.ans[E.idx]=j;queueSave();S.keepScroll=true;const y=scrollY;render();scrollTo(0,y)},
 qnav(el){saveAns();S.exam.idx+=+el.dataset.d;render();scrollTo(0,0)},qgo(el){saveAns();S.exam.idx=+el.dataset.i;render();scrollTo(0,0)},
 finish(){const E=S.exam,left=E.qs.filter((q,i)=>!answered(q,E.ans[i])).length;openModal(`<h2>Тестті аяқтау</h2><p>${left?`Жауап берілмеген <b>${left}</b> сұрақ бар.`:'Барлық сұраққа жауап бердіңіз.'} Аяқтағаннан кейін жауаптарды өзгерту мүмкін болмайды.</p><div class="row"><button class="btn p" data-act="submit">Аяқтау және жіберу</button><button class="btn" data-act="close">Тестке оралу</button></div>`)},
 submit(el){el.disabled=true;submitExam(false)},
 report(){openModal(`<h2>Сұрақтағы қате туралы хабарлау</h2><label class="f">Не дұрыс емес?<textarea id="rp-t" placeholder="Мысалы: дұрыс жауап нұсқалардың ішінде жоқ"></textarea></label><div class="row"><button class="btn p" data-act="sendRep">Жіберу</button><button class="btn" data-act="close">Болдырмау</button></div>`)},
 async sendRep(){const msg=$('#rp-t').value.trim();if(!msg)return;try{await call('report',{tid:S.exam.tid,qi:S.exam.idx,msg});closeModal();toast('Хабарлама жіберілді. Рақмет!')}catch(e){}},
 async repDone(el){await call('reps/done',{id:el.dataset.id});load(true)},
 toggle(el){const k=el.dataset.id;S.open.has(k)?S.open.delete(k):S.open.add(k);S.keepScroll=true;render()},
 viewAns(el){openReview(el.dataset.a)},
 selAll(el){const ids=el.dataset.ids.split(',').filter(Boolean);const all=ids.length&&ids.every(i=>S.sel.has(i));ids.forEach(i=>all?S.sel.delete(i):S.sel.add(i));S.keepScroll=true;render()},
 async bulkSt(el){await call('tests/status',{ids:[...S.sel],st:el.dataset.st});S.sel.clear();await load(true);toast('Сақталды')},
 async setSt(el){await call('tests/status',{ids:[el.dataset.id],st:el.dataset.st});await load(true);toast('Сақталды')},
 delTest(el){const t=testById(el.dataset.id);confirmDo(`«${t.title}» тесті өшіріледі. Оның нәтижелері де есептелмейді.`,()=>call('tests/delete',{ids:[t.id]}))},
 editTest(el){testModal(testById(el.dataset.id))},saveTest(el){saveTest(el)},durSet(el){$('#tm-dur').value=el.dataset.v},
 editQs(el){openEditor(el.dataset.kind,el.dataset.id,el.dataset.q!=null?+el.dataset.q:null)},
 newVar(){S.edit={kind:'bank',isNew:true,doc:{title:'',s:isTeacher()&&S.me.subj&&S.me.subj[0]||SUBJ[0],qs:[]}};S.editQ=-1;S.view='edit';render();scrollTo(0,0)},
 cancelEdit(){const k=S.edit&&S.edit.kind;S.edit=null;S.editQ=-1;S.view=k==='tests'?'tests':'bank';render()},
 saveEdit(el){saveEdit(el)},
 editQ(el){S.editQ=+el.dataset.i;S.keepScroll=true;render()},
 saveQ(el){const i=+el.dataset.i;S.edit.doc.qs[i]=readQForm(i);S.editQ=-1;S.keepScroll=true;render()},
 delQ(el){S.edit.doc.qs.splice(+el.dataset.i,1);S.editQ=-1;S.keepScroll=true;render()},
 addQ(el){const k=el.dataset.k;const q=k==='matching'?{k,t:'',c:'',ml:['',''],mr:['','','',''],am:[-1,-1],o:[],a:[],p:2,img:'',ci:[],need:true}:{k,t:'',c:'',o:['','','','',''],a:[],p:k==='multi'?2:1,img:'',ci:[],need:true};S.edit.doc.qs.push(q);S.editQ=S.edit.doc.qs.length-1;S.keepScroll=true;render();setTimeout(()=>{const e=$('#q'+S.editQ);e&&e.scrollIntoView({block:'center'})},30)},
 toggleA(el){const q=S.edit.doc.qs[+el.dataset.i],j=+el.dataset.j;let a=new Set(q.a||[]);if(q.k==='multi'){a.has(j)?a.delete(j):a.add(j)}else a=new Set([j]);q.a=[...a].sort();if(q.a.length)delete q.need;else q.need=true;S.keepScroll=true;render()},
 mkTests(){testModal(null,[...S.sel])},
 delVars(){const ids=[...S.sel];confirmDo(`${ids.length} нұсқа банктен өшіріледі. Құрылған тесттерге әсер етпейді.`,async()=>{await call('bank/delete',{ids});S.sel.clear()})},
 delVar(el){confirmDo('Бұл нұсқа өшіріледі.',()=>call('bank/delete',{ids:[el.dataset.id]}))},
 async approve(el){await call('bank/approve',{id:el.dataset.id});await load(true);toast('Бекітілді')},
 wordModal(){wordModal()},wordGo(){wordGo()},jsonModal(){jsonModal()},jsonGo(el){jsonGo(el)},
 userModal(el){userModal(el.dataset.id)},saveUser(el){saveUser(el)},bulkModal(){bulkModal()},bulkGo(el){bulkGo(el)},
 resetPw(el){const u=userById(el.dataset.id);confirmDo(`${u.name} үшін жаңа пароль жасалады.`,async()=>{const r=await call('users/reset',{id:u.id});
  setTimeout(()=>openModal(`<h2>Жаңа пароль</h2><p>${esc(u.name)} · <b>${esc(u.login)}</b></p><p style="font-size:28px;font-weight:800;margin:0">${esc(r.pw)}</p><div class="row"><button class="btn" data-act="copy" data-t="${esc(u.login+' / '+r.pw)}">Көшіру</button><button class="btn p" data-act="close">Дайын</button></div>`),60)})},
 delUser(el){const u=userById(el.dataset.id);confirmDo(isA2()?`${u.name} аккаунты толық өшіріледі.`:`${u.name} аккаунты өшірілген күйге ауысады.`,()=>call('users/delete',{id:u.id}))},
 async addCls(){const n=$('#cl-n').value.trim();if(!n)return;await call('classes',{name:n});await load(true)},
 delCls(el){confirmDo(`${el.dataset.id} сыныбы өшіріледі.`,()=>call('classes/delete',{name:el.dataset.id}))},
 async pubRes(el){const ids=[];resultRows().filter(r=>S.sel.has(r.u.id)).forEach(r=>r.det.forEach(d=>{if(d.a&&isDone(d.a))ids.push(d.a.id)}));await call('results/publish',{ids,v:el.dataset.v==='1'});S.sel.clear();await load(true);toast('Сақталды')},
 delRes(){const pairs=[];resultRows().filter(r=>S.sel.has(r.u.id)).forEach(r=>r.det.forEach(d=>{if(d.a)pairs.push({u:r.u.id,t:d.t.id})}));confirmDo(`Белгіленген оқушылардың сүзгідегі тесттер бойынша талпыныстары (${pairs.length}) өшіріледі. Олар қайта тапсыра алады.`,async()=>{await call('results/delete',{pairs});S.sel.clear()})},
 async retake(el){const u=userById(el.dataset.u);await call('tests/retake',{tid:el.dataset.t,uid:el.dataset.u});await load(true);toast(u.name+' қайта тапсыра алады')},
 csv(){exportCsv()},dlTxt(el){download('akkaunttar.txt','﻿'+el.dataset.t,'text/plain;charset=utf-8')},
 async saveSet(){await call('settings',{school:$('#st-school').value,year:$('#st-year').value,subtitle:$('#st-sub').value,support:$('#st-sup').value},'PUT');await load(true);toast('Сақталды')},
 wipe(el){const w=el.dataset.w;confirmDo({arch:'Архивтегі барлық тест өшіріледі.',att:'Барлық оқушының барлық нәтижесі өшіріледі.',log:'Журнал тазаланады.'}[w],()=>call('wipe',{w}))},
 copy(el){navigator.clipboard.writeText(el.dataset.t).then(()=>toast('Көшірілді'),()=>toast('Көшіру мүмкін болмады'))},
 async confirmYes(el){const f=pendingConfirm;pendingConfirm=null;el.disabled=true;closeModal();if(f){try{await f();await load(true);toast('Орындалды')}catch(e){}}}
};
document.addEventListener('click',e=>{const el=e.target.closest('[data-act]');if(!el||el.disabled)return;e.preventDefault();const f=A[el.dataset.act];if(f)f(el)});
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')closeModal()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if($('#modal').classList.contains('on'))closeModal();else if(S.drawer){S.drawer=false;render()}}
 if((e.key==='Enter'||e.key===' ')&&e.target.matches('.opt[data-act]')){e.preventDefault();A.pick(e.target)}});
document.addEventListener('submit',e=>{if(e.target.id==='lform'){e.preventDefault();doLogin()}});
document.addEventListener('change',e=>{const el=e.target,c=el.dataset.ch;if(!c)return;
 if(c==='f'){S.f[el.dataset.k]=el.value;S.sel.clear();if(el.type!=='search')render()}
 else if(c==='sel'){el.checked?S.sel.add(el.dataset.id):S.sel.delete(el.dataset.id);S.keepScroll=true;render()}
 else if(c==='low'){S.f.low=el.checked;S.keepScroll=true;render()}
 else if(c==='match'){const E=S.exam,q=E.qs[E.idx];const arr=(E.ans[E.idx]||q.ml.map(()=>-1)).slice();arr[+el.dataset.j]=+el.value;E.ans[E.idx]=arr;queueSave();const nav=$$('.nav button')[E.idx];nav&&nav.classList.toggle('a',answered(q,arr));const ac=$('#acnt');if(ac)ac.textContent=E.qs.filter((qq,i)=>answered(qq,E.ans[i])).length+'/'+E.qs.length+' жауап'}
 else if(c==='umrole'){$('#um-st').hidden=el.value!=='student';$('#um-te').hidden=el.value!=='teacher'}});
let sT=null;document.addEventListener('input',e=>{const el=e.target;if(S.edit&&el.id==='ed-title')S.edit.doc.title=el.value;if(S.edit&&el.id==='ed-s')S.edit.doc.s=el.value;
 if(el.dataset.ch==='f'&&el.type==='search'){S.f[el.dataset.k]=el.value;clearTimeout(sT);sT=setTimeout(()=>{const pos=el.selectionStart;render();const n=$(`[data-k="${el.dataset.k}"]`);if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(x){}}},300)}});
addEventListener('beforeunload',e=>{if(S.exam&&dirty){saveAns();e.preventDefault()}});
render();boot();
}
