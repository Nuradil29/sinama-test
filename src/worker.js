// ҰБТ сынама тест платформасы — Cloudflare Worker + D1
const enc = new TextEncoder();
const SUBJ = ['Қазақстан тарихы','Оқу сауаттылығы','Математикалық сауаттылық','Математика','Физика','Химия','Биология','География','Информатика','Қазақ тілі','Қазақ әдебиеті','Ағылшын тілі','Орыс тілі','Орыс әдебиеті','Дүниежүзі тарихы','Құқық негіздері'];
const COMP = SUBJ.slice(0, 3), COMP_CR = SUBJ.slice(0, 2);
const SESSION_DAYS = 30, GRACE = 60000, ITER = 5000;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, role TEXT NOT NULL, lvl INTEGER DEFAULT 0, cls TEXT DEFAULT '', track TEXT DEFAULT 'main', el TEXT DEFAULT '[]', subj TEXT DEFAULT '[]', salt TEXT, hash TEXT, active INTEGER DEFAULT 1, must INTEGER DEFAULT 0, at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, uid TEXT NOT NULL, exp INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS classes (name TEXT PRIMARY KEY, at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS bank (id TEXT PRIMARY KEY, title TEXT, s TEXT, qs TEXT, n INTEGER, max INTEGER, need INTEGER DEFAULT 0, st TEXT DEFAULT 'ok', by TEXT, at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS tests (id TEXT PRIMARY KEY, title TEXT, s TEXT, qs TEXT, n INTEGER, max INTEGER, dur INTEGER, cls TEXT DEFAULT '[]', stu TEXT DEFAULT '[]', all_ INTEGER DEFAULT 0, st TEXT, round TEXT, roundName TEXT, retake TEXT DEFAULT '{}', src TEXT, by TEXT, at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS atts (id TEXT PRIMARY KEY, t TEXT NOT NULL, u TEXT NOT NULL, s INTEGER, dl INTEGER, ans TEXT DEFAULT '{}', done INTEGER DEFAULT 0, sub INTEGER, pub INTEGER DEFAULT 0, score REAL DEFAULT 0, max INTEGER DEFAULT 0, correct INTEGER DEFAULT 0, wrong INTEGER DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS atts_ut ON atts (u, t)`,
  `CREATE TABLE IF NOT EXISTS rounds (u TEXT NOT NULL, r TEXT NOT NULL, start INTEGER, PRIMARY KEY (u, r))`,
  `CREATE TABLE IF NOT EXISTS reps (id TEXT PRIMARY KEY, t TEXT, qi INTEGER, msg TEXT, u TEXT, at INTEGER, done INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, actor TEXT, role TEXT, action TEXT, target TEXT)`,
  `CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY, type TEXT, data TEXT)`,
];
let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map(s => db.prepare(s)));
  schemaReady = true;
}

/* ---------- helpers ---------- */
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const err = (s, m) => { throw new HttpError(s, m); };
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const now = () => Date.now();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rid = (n = 12) => hex(crypto.getRandomValues(new Uint8Array(n)));
const P = s => { try { return JSON.parse(s ?? 'null'); } catch { return null; } };
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
async function hashPw(pw, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: ITER }, k, 256));
}
function safeEq(a, b) { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
const rndPw = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));

/* ---------- questions & scoring ---------- */
const qMax = q => q.p || ((q.k === 'multi' || q.k === 'matching') ? 2 : 1);
function answered(q, a) { if (a == null) return false; if (Array.isArray(a)) return q.k === 'matching' ? a.some(x => x != null && x >= 0) : a.length > 0; return true; }
function qScore(q, a) {
  if (!answered(q, a)) return 0; const p = qMax(q);
  if (q.k === 'multi') { const C = new Set(q.a || []), A = new Set(a); let e = 0; A.forEach(x => { if (!C.has(x)) e++; }); C.forEach(x => { if (!A.has(x)) e++; }); return e === 0 ? p : e === 1 ? Math.max(0, p - 1) : 0; }
  if (q.k === 'matching') { let c = 0; (q.am || []).forEach((r, i) => { if (r >= 0 && a[i] === r) c++; }); return Math.min(p, c); }
  return (q.a || [])[0] === a ? p : 0;
}
function scoreAll(qs, ans) { let score = 0, correct = 0, wrong = 0; qs.forEach((q, i) => { const a = ans ? ans[i] : null, v = qScore(q, a); score += v; if (answered(q, a)) { if (v === qMax(q)) correct++; else wrong++; } }); return { score, correct, wrong }; }
const SAFE_IMG = /^\/img\/[a-f0-9]{8,64}$/;
function cleanQ(q) {
  let k = q.k || q.kind || q.type || 'single'; if (!['single', 'multi', 'matching', 'context'].includes(k)) k = 'single';
  const o = { k, t: str(q.t ?? q.text, 20000), c: str(q.c ?? q.context, 60000), o: [], a: [], p: Math.min(10, Math.max(0, Number(q.p ?? q.points) || 0)), img: '', ci: [] };
  const img = q.img ?? q.image; if (typeof img === 'string' && SAFE_IMG.test(img)) o.img = img;
  o.ci = (q.ci ?? q.contextImages ?? []).filter(x => typeof x === 'string' && SAFE_IMG.test(x)).slice(0, 20);
  if (k === 'matching') {
    o.ml = (q.ml ?? q.matchingLeft ?? []).map(x => str(x, 2000)).slice(0, 12); o.mr = (q.mr ?? q.matchingRight ?? []).map(x => str(x, 2000)).slice(0, 12);
    const R = o.mr.length, a = (q.a ?? q.correct ?? []).map(Number);
    o.am = Array.isArray(q.am) ? q.am.map(Number) : o.ml.map((_, i) => { const x = a.find(v => Math.floor(v / R) === i); return x == null ? -1 : x % R; });
    o.am = o.ml.map((_, i) => { const v = o.am[i]; return Number.isInteger(v) && v >= 0 && v < R ? v : -1; });
    if (o.am.some(x => x < 0)) o.need = true;
  } else {
    o.o = (q.o ?? q.options ?? []).map(x => str(x, 4000)).slice(0, 8);
    o.a = [...new Set((q.a ?? q.correct ?? []).map(Number).filter(x => Number.isInteger(x) && x >= 0 && x < o.o.length))].sort((x, y) => x - y);
    if (k !== 'multi' && o.a.length > 1) o.a = [o.a[0]];
    if (!o.a.length) o.need = true;
  }
  if (!o.p) o.p = (k === 'multi' || k === 'matching') ? 2 : 1;
  return o;
}
const publicQ = q => { const o = { k: q.k, t: q.t, c: q.c, p: qMax(q), img: q.img, ci: q.ci }; if (q.k === 'matching') { o.ml = q.ml; o.mr = q.mr; } else o.o = q.o; return o; };
const maxOf = qs => qs.reduce((s, q) => s + qMax(q), 0);
function cleanQs(list) { if (!Array.isArray(list)) err(400, 'Сұрақтар тізімі қате.'); if (list.length > 300) err(400, 'Бір нұсқада 300-ден көп сұрақ болмауы керек.'); return list.map(cleanQ); }

/* ---------- users ---------- */
const hasSubj = (u, s) => (u.track === 'creative' ? COMP_CR : COMP).includes(s) || (u.el || []).includes(s);
function assigned(t, u) { const stu = t.stu || []; if (stu.length) return stu.includes(u.id); return (t.cls || []).includes(u.cls) && (t.all_ || hasSubj(u, t.s)); }
const userOut = r => r && ({ id: r.id, login: r.login, name: r.name, role: r.role, lvl: r.lvl, cls: r.cls, track: r.track, el: P(r.el) || [], subj: P(r.subj) || [], active: !!r.active, must: !!r.must, at: r.at });
const testMeta = r => ({ id: r.id, title: r.title, s: r.s, n: r.n, max: r.max, dur: r.dur, cls: P(r.cls) || [], stu: P(r.stu) || [], all_: !!r.all_, st: r.st, round: r.round, roundName: r.roundName, retake: P(r.retake) || {}, at: r.at, by: r.by });
const TEST_META = 'id,title,s,n,max,dur,cls,stu,all_,st,round,roundName,retake,at,by';

async function getSession(req, db) {
  const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)sid=([a-f0-9]{48})/);
  if (!m) return null;
  const r = await db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.uid WHERE s.id = ? AND s.exp > ?').bind(m[1], now()).first();
  if (!r || !r.active) return null;
  const u = userOut(r); u.sid = m[1]; return u;
}
const cookie = (sid, maxAge) => `sid=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
async function logA(db, me, action, target) { await db.prepare('INSERT INTO log (at, actor, role, action, target) VALUES (?,?,?,?,?)').bind(now(), me ? me.name : '', me ? me.role : '', action, str(target, 300)).run(); }
async function getSettings(db) { const rows = (await db.prepare('SELECT k, v FROM settings').all()).results; const o = {}; rows.forEach(r => o[r.k] = r.v); return o; }

/* ---------- router ---------- */
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith('/img/')) return await image(url, env.DB);
      if (url.pathname.startsWith('/api/')) {
        await ensureSchema(env.DB);
        if (req.method !== 'GET' && req.headers.get('x-req') !== '1') err(403, 'Сұрау рұқсат етілмеген.');
        return await api(req, url, env.DB);
      }
      if (env.ASSETS) return env.ASSETS.fetch(req);
      return new Response('Not found', { status: 404 });
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Сервер қатесі. Қайта байқап көріңіз.' }, 500);
    }
  },
};

async function image(url, db) {
  const id = url.pathname.slice(5);
  if (!/^[a-f0-9]{8,64}$/.test(id)) return new Response('Not found', { status: 404 });
  await ensureSchema(db);
  const r = await db.prepare('SELECT type, data FROM images WHERE id = ?').bind(id).first();
  if (!r) return new Response('Not found', { status: 404 });
  const bin = atob(r.data), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Response(u, { headers: { 'content-type': r.type, 'cache-control': 'public, max-age=31536000, immutable' } });
}

async function api(req, url, db) {
  const path = url.pathname.slice(5), M = req.method;
  let body = {};
  if (M !== 'GET') { try { body = await req.json(); } catch { body = {}; } }
  const route = `${M} ${path.replace(/\/[a-f0-9]{16,64}(?=\/|$)/g, '/:id')}`;
  const pid = (path.match(/\/([a-f0-9]{16,64})(?=\/|$)/) || [])[1];

  /* public */
  if (route === 'GET status') {
    const c = await db.prepare('SELECT COUNT(*) AS n FROM users').first();
    return json({ setup: c.n > 0, settings: await getSettings(db) });
  }
  if (route === 'POST setup') {
    const c = await db.prepare('SELECT COUNT(*) AS n FROM users').first();
    if (c.n > 0) err(409, 'Платформа бапталып қойған.');
    const school = str(body.school, 200), name = str(body.name, 120), login = str(body.login, 60), pw = String(body.pw || '');
    if (!school || !name || !login || pw.length < 6) err(400, 'Барлық өрісті толтырыңыз, пароль кемінде 6 таңба.');
    const id = rid(), salt = rid(8), hash = await hashPw(pw, salt);
    await db.batch([
      db.prepare('INSERT INTO users (id, login, name, role, lvl, salt, hash, active, at) VALUES (?,?,?,?,?,?,?,1,?)').bind(id, login, name, 'admin', 2, salt, hash, now()),
      ...Object.entries({ school, year: str(body.year, 40) || '2026–2027', subtitle: '11-сынып оқушыларына арналған сынама тест платформасы', support: 'Сұрақтар бойынша мектеп әкімшілігіне хабарласыңыз.' }).map(([k, v]) => db.prepare('INSERT OR REPLACE INTO settings (k, v) VALUES (?, ?)').bind(k, v)),
    ]);
    return json({ ok: true });
  }
  if (route === 'POST login') {
    const login = str(body.login, 60), pw = String(body.pw || '');
    const r = await db.prepare('SELECT * FROM users WHERE login = ?').bind(login).first();
    const ok = r && safeEq(await hashPw(pw, r.salt || 'x'), r.hash || '');
    if (!ok) err(401, 'Логин немесе пароль қате.');
    if (!r.active) err(403, 'Бұл аккаунт өшірілген. Әкімшіге хабарласыңыз.');
    const sid = rid(24);
    await db.batch([
      db.prepare('INSERT INTO sessions (id, uid, exp) VALUES (?,?,?)').bind(sid, r.id, now() + SESSION_DAYS * 864e5),
      db.prepare('DELETE FROM sessions WHERE exp < ?').bind(now()),
      db.prepare('INSERT INTO log (at, actor, role, action, target) VALUES (?,?,?,?,?)').bind(now(), r.name, r.role, 'Жүйеге кірді', r.login),
    ]);
    return json({ ok: true, user: userOut(r) }, 200, { 'set-cookie': cookie(sid, SESSION_DAYS * 86400) });
  }

  const me = await getSession(req, db);
  if (!me) err(401, 'Жүйеге қайта кіріңіз.');
  const admin = me.role === 'admin', a2 = admin && me.lvl === 2, teacher = me.role === 'teacher', staff = admin || teacher, student = me.role === 'student';
  const need = (c, m = 'Бұл әрекетке рұқсат жоқ.') => { if (!c) err(403, m); };

  if (route === 'POST logout') { await db.prepare('DELETE FROM sessions WHERE id = ?').bind(me.sid).run(); return json({ ok: true }, 200, { 'set-cookie': cookie('x', 0) }); }
  if (route === 'POST password') {
    const r = await db.prepare('SELECT salt, hash FROM users WHERE id = ?').bind(me.id).first();
    if (!safeEq(await hashPw(String(body.old || ''), r.salt), r.hash)) err(400, 'Қазіргі пароль қате.');
    const pw = String(body.pw || ''); if (pw.length < 6) err(400, 'Жаңа пароль кемінде 6 таңба.');
    const salt = rid(8);
    await db.batch([db.prepare('UPDATE users SET salt = ?, hash = ?, must = 0 WHERE id = ?').bind(salt, await hashPw(pw, salt), me.id), db.prepare('DELETE FROM sessions WHERE uid = ? AND id != ?').bind(me.id, me.sid)]);
    return json({ ok: true });
  }

  /* ---------- state ---------- */
  if (route === 'GET state') {
    const settings = await getSettings(db), classes = (await db.prepare('SELECT name FROM classes ORDER BY name').all()).results.map(r => r.name);
    if (student) {
      const tests = (await db.prepare(`SELECT ${TEST_META} FROM tests WHERE st = 'published'`).all()).results.map(testMeta).filter(t => assigned(t, me)).map(t => { const r = t.retake[me.id]; delete t.stu; t.retake = r ? { [me.id]: r } : {}; return t; });
      const atts = (await db.prepare('SELECT id, t, u, s, dl, done, sub, pub, score, max, correct, wrong, ans FROM atts WHERE u = ?').bind(me.id).all()).results.map(a => {
        const o = { id: a.id, t: a.t, u: a.u, s: a.s, dl: a.dl, done: !!a.done || now() > a.dl + GRACE, sub: a.sub, pub: !!a.pub, nAns: Object.keys(P(a.ans) || {}).length };
        if (a.pub) Object.assign(o, { score: a.score, max: a.max, correct: a.correct, wrong: a.wrong });
        const t = tests.find(x => x.id === a.t); if (!t) o.tt = null; return o;
      });
      const tIds = [...new Set(atts.map(a => a.t))].filter(id => !tests.some(t => t.id === id));
      let extra = [];
      if (tIds.length) extra = (await db.prepare(`SELECT ${TEST_META} FROM tests WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(tIds)).all()).results.map(testMeta).map(t => ({ id: t.id, title: t.title, s: t.s, n: t.n, max: t.max, st: t.st, gone: true }));
      const rounds = {}; (await db.prepare('SELECT r, start FROM rounds WHERE u = ?').bind(me.id).all()).results.forEach(r => rounds[r.r] = r.start);
      const { sid: _s, ...meOut } = me;
      return json({ now: now(), me: meOut, settings, classes, tests: tests.concat(extra), atts, rounds });
    }
    const [users, tests, bank, atts, reps, log] = await db.batch([
      db.prepare('SELECT * FROM users ORDER BY name'),
      db.prepare(`SELECT ${TEST_META} FROM tests ORDER BY at DESC`),
      db.prepare('SELECT id, title, s, n, max, need, st, by, at FROM bank ORDER BY s, title'),
      db.prepare('SELECT id, t, u, s, dl, done, sub, pub, score, max, correct, wrong FROM atts'),
      db.prepare('SELECT * FROM reps ORDER BY at DESC LIMIT 300'),
      db.prepare(admin ? 'SELECT * FROM log ORDER BY id DESC LIMIT 300' : 'SELECT * FROM log WHERE 0'),
    ]);
    return json({
      now: now(), me: (({ sid, ...m }) => m)(me), settings, classes,
      users: users.results.map(userOut), tests: tests.results.map(testMeta),
      bank: bank.results.filter(b => admin || b.st !== 'pending' || b.by === me.id),
      atts: atts.results.map(a => ({ ...a, done: !!a.done || now() > a.dl + GRACE, pub: !!a.pub })),
      reps: admin ? reps.results : [], log: log.results,
    });
  }

  /* ---------- exam (student) ---------- */
  if (route === 'POST exam/start') {
    need(student, 'Тестті тек оқушы тапсырады.');
    const t = await db.prepare('SELECT * FROM tests WHERE id = ?').bind(str(body.tid, 64)).first();
    if (!t || t.st !== 'published') err(404, 'Тест қолжетімсіз.');
    const tm = testMeta(t); if (!assigned(tm, me)) err(403, 'Бұл тест сізге тағайындалмаған.');
    const qs = P(t.qs) || [];
    const last = await db.prepare('SELECT * FROM atts WHERE u = ? AND t = ? ORDER BY s DESC LIMIT 1').bind(me.id, t.id).first();
    const rt = tm.retake[me.id] || 0;
    if (last && !last.done && now() <= last.dl) return json({ aid: last.id, dl: last.dl, now: now(), title: t.title, s: t.s, qs: qs.map(publicQ), ans: P(last.ans) || {} });
    if (last && !(rt > last.s)) err(409, 'Бұл тест тапсырылған.');
    const rkey = t.round || t.id;
    const rr = await db.prepare('SELECT start FROM rounds WHERE u = ? AND r = ?').bind(me.id, rkey).first();
    let start = rr && rr.start; if (!start || start < rt) start = now();
    const dl = start + t.dur * 60000; if (now() > dl) err(409, 'Бұл сынаманың уақыты аяқталған.');
    const aid = rid();
    await db.batch([
      db.prepare('INSERT OR REPLACE INTO rounds (u, r, start) VALUES (?,?,?)').bind(me.id, rkey, start),
      db.prepare('INSERT INTO atts (id, t, u, s, dl, ans, done, max) VALUES (?,?,?,?,?,?,0,?)').bind(aid, t.id, me.id, now(), dl, '{}', t.max),
    ]);
    return json({ aid, dl, now: now(), title: t.title, s: t.s, qs: qs.map(publicQ), ans: {} });
  }
  if (route === 'POST exam/save' || route === 'POST exam/submit') {
    need(student);
    const a = await db.prepare('SELECT * FROM atts WHERE id = ? AND u = ?').bind(str(body.aid, 64), me.id).first();
    if (!a) err(404, 'Талпыныс табылмады.');
    if (a.done) err(409, 'Тест аяқталған.');
    const late = now() > a.dl + GRACE, fin = route.endsWith('submit') || late;
    const t = await db.prepare('SELECT qs FROM tests WHERE id = ?').bind(a.t).first();
    const qs = (t && P(t.qs)) || [];
    let ans = P(a.ans) || {};
    if (!late) { ans = {}; const inA = body.ans && typeof body.ans === 'object' ? body.ans : {}; for (const [k, v] of Object.entries(inA)) { const i = +k; if (!Number.isInteger(i) || i < 0 || i >= qs.length) continue; if (typeof v === 'number' || (Array.isArray(v) && v.length <= 12 && v.every(x => typeof x === 'number' || x === null))) ans[i] = v; } }
    const sc = scoreAll(qs, ans);
    await db.prepare('UPDATE atts SET ans = ?, score = ?, correct = ?, wrong = ?, max = ?, done = ?, sub = ? WHERE id = ?').bind(JSON.stringify(ans), sc.score, sc.correct, sc.wrong, maxOf(qs), fin ? 1 : 0, fin ? now() : null, a.id).run();
    if (fin && route.endsWith('submit')) await logA(db, me, 'Тест тапсырды', a.t);
    return json({ ok: true, done: fin, late });
  }
  if (route === 'POST report') {
    const msg = str(body.msg, 1000); if (!msg) err(400, 'Хабарламаны жазыңыз.');
    await db.prepare('INSERT INTO reps (id, t, qi, msg, u, at) VALUES (?,?,?,?,?,?)').bind(rid(), str(body.tid, 64), Math.max(0, +body.qi || 0), msg, me.id, now()).run();
    return json({ ok: true });
  }
  if (route === 'GET review/:id') {
    const a = await db.prepare('SELECT * FROM atts WHERE id = ?').bind(pid).first();
    if (!a) err(404, 'Табылмады.');
    if (!staff) need(a.u === me.id && a.pub, 'Нәтиже әлі жарияланбаған.');
    const t = await db.prepare('SELECT title, s, qs FROM tests WHERE id = ?').bind(a.t).first();
    return json({ title: t && t.title, s: t && t.s, qs: (t && P(t.qs)) || [], ans: P(a.ans) || {} });
  }

  need(staff);
  /* ---------- bank ---------- */
  if (route === 'GET bank/:id' || route === 'GET tests/:id') {
    const tbl = path.startsWith('bank') ? 'bank' : 'tests';
    const r = await db.prepare(`SELECT id, title, s, qs, st, by FROM ${tbl} WHERE id = ?`).bind(pid).first();
    if (!r) err(404, 'Табылмады.');
    return json({ ...r, qs: P(r.qs) || [] });
  }
  if (route === 'POST bank' || route === 'PUT bank/:id') {
    const qs = cleanQs(body.qs), title = str(body.title, 200) || 'Нұсқа', s = SUBJ.includes(body.s) ? body.s : str(body.s, 60) || SUBJ[0];
    if (!qs.length) err(400, 'Кемінде бір сұрақ қосыңыз.');
    if (teacher) need((me.subj || []).includes(s), 'Бұл пәнге рұқсатыңыз жоқ.');
    const n = qs.length, mx = maxOf(qs), nd = qs.filter(q => q.need).length;
    if (pid) {
      const old = await db.prepare('SELECT st, by FROM bank WHERE id = ?').bind(pid).first(); if (!old) err(404, 'Табылмады.');
      if (teacher) need(old.by === me.id && old.st === 'pending', 'Бекітілген нұсқаны тек әкімші өзгертеді.');
      await db.prepare('UPDATE bank SET title = ?, s = ?, qs = ?, n = ?, max = ?, need = ? WHERE id = ?').bind(title, s, JSON.stringify(qs), n, mx, nd, pid).run();
      await logA(db, me, 'Банк нұсқасын өзгертті', title); return json({ ok: true, id: pid });
    }
    const id = rid();
    await db.prepare('INSERT INTO bank (id, title, s, qs, n, max, need, st, by, at) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(id, title, s, JSON.stringify(qs), n, mx, nd, admin ? 'ok' : 'pending', me.id, now()).run();
    if (!body.quiet) await logA(db, me, 'Банкке нұсқа қосты', title);
    return json({ ok: true, id });
  }
  if (route === 'POST bank/delete') { need(admin); await db.prepare('DELETE FROM bank WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(body.ids || [])).run(); await logA(db, me, 'Банктен нұсқа өшірді', (body.ids || []).length + ' нұсқа'); return json({ ok: true }); }
  if (route === 'POST bank/approve') { need(admin); await db.prepare("UPDATE bank SET st = 'ok' WHERE id = ?").bind(str(body.id, 64)).run(); await logA(db, me, 'Мұғалім тапсырмасын бекітті', body.id); return json({ ok: true }); }
  if (route === 'POST images') {
    need(admin);
    const m = String(body.data || '').match(/^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) err(400, 'Сурет пішімі қолдау көрсетілмейді.');
    if (m[2].length > 1_400_000) err(400, 'Сурет тым үлкен (1 МБ-тан аз болсын).');
    const id = rid(10); await db.prepare('INSERT INTO images (id, type, data) VALUES (?,?,?)').bind(id, m[1], m[2]).run();
    return json({ url: '/img/' + id });
  }

  /* ---------- tests ---------- */
  const common = () => ({
    dur: Math.min(600, Math.max(5, +body.dur || 240)), cls: JSON.stringify((body.cls || []).map(x => str(x, 40)).slice(0, 50)), stu: JSON.stringify((body.stu || []).map(x => str(x, 64)).slice(0, 500)),
    all_: body.all ? 1 : 0, st: ['published', 'draft', 'closed'].includes(body.st) ? body.st : 'draft', roundName: str(body.roundName, 120),
  });
  if (route === 'POST tests/from-bank') {
    need(admin); const c = common(), ids = (body.ids || []).map(x => str(x, 64));
    if (!ids.length) err(400, 'Нұсқа таңдалмаған.');
    const round = rid(8);
    await db.prepare(`INSERT INTO tests (id, title, s, qs, n, max, dur, cls, stu, all_, st, round, roundName, retake, src, by, at)
      SELECT lower(hex(randomblob(12))), title, s, qs, n, max, ?, ?, ?, ?, ?, ?, ?, '{}', id, ?, ? FROM bank WHERE id IN (SELECT value FROM json_each(?)) AND st = 'ok'`)
      .bind(c.dur, c.cls, c.stu, c.all_, c.st, round, c.roundName, me.id, now(), JSON.stringify(ids)).run();
    await logA(db, me, 'Тест құрды', `${ids.length} нұсқа · ${c.roundName}`); return json({ ok: true });
  }
  if (route === 'PUT tests/:id') {
    need(admin); const t = await db.prepare('SELECT id, round, title FROM tests WHERE id = ?').bind(pid).first(); if (!t) err(404, 'Тест табылмады.');
    if (body.qs) {
      const qs = cleanQs(body.qs); if (!qs.length) err(400, 'Кемінде бір сұрақ қосыңыз.');
      const title = str(body.title, 200) || t.title, mx = maxOf(qs);
      const atts = (await db.prepare('SELECT id, ans FROM atts WHERE t = ?').bind(pid).all()).results;
      const map = {}; atts.forEach(a => { map[a.id] = scoreAll(qs, P(a.ans) || {}); });
      await db.batch([
        db.prepare('UPDATE tests SET title = ?, qs = ?, n = ?, max = ? WHERE id = ?').bind(title, JSON.stringify(qs), qs.length, mx, pid),
        db.prepare(`UPDATE atts SET score = json_extract(?1, '$."' || id || '".score'), correct = json_extract(?1, '$."' || id || '".correct'), wrong = json_extract(?1, '$."' || id || '".wrong'), max = ?2 WHERE t = ?3`).bind(JSON.stringify(map), mx, pid),
      ]);
      await logA(db, me, 'Тест сұрақтарын өзгертті', title); return json({ ok: true });
    }
    const c = common();
    await db.prepare('UPDATE tests SET title = ?, dur = ?, cls = ?, stu = ?, all_ = ?, st = ?, roundName = ?, round = COALESCE(round, id) WHERE id = ?').bind(str(body.title, 200) || t.title, c.dur, c.cls, c.stu, c.all_, c.st, c.roundName, pid).run();
    await logA(db, me, 'Тест баптауын өзгертті', t.title); return json({ ok: true });
  }
  if (route === 'POST tests/status') {
    need(admin); const st = ['published', 'draft', 'closed'].includes(body.st) ? body.st : err(400, 'Күйі қате.');
    await db.prepare('UPDATE tests SET st = ? WHERE id IN (SELECT value FROM json_each(?))').bind(st, JSON.stringify(body.ids || [])).run();
    await logA(db, me, st === 'closed' ? 'Сынаманы аяқтады' : st === 'published' ? 'Тест жариялады' : 'Тестті жобаға қайтарды', (body.ids || []).length + ' тест'); return json({ ok: true });
  }
  if (route === 'POST tests/delete') { need(a2); await db.prepare('DELETE FROM tests WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(body.ids || [])).run(); await logA(db, me, 'Тест өшірді', (body.ids || []).length + ' тест'); return json({ ok: true }); }
  if (route === 'POST tests/retake') {
    need(admin); const tid = str(body.tid, 64), uid = str(body.uid, 64);
    await db.prepare("UPDATE tests SET retake = json_set(COALESCE(retake, '{}'), '$.\"' || ? || '\"', ?) WHERE id = ?").bind(uid, now(), tid).run();
    await logA(db, me, 'Қайта тапсыруға берді', uid); return json({ ok: true });
  }

  /* ---------- results ---------- */
  if (route === 'POST results/publish') {
    need(admin); await db.prepare('UPDATE atts SET pub = ? WHERE id IN (SELECT value FROM json_each(?))').bind(body.v ? 1 : 0, JSON.stringify(body.ids || [])).run();
    await logA(db, me, body.v ? 'Нәтижелерді жариялады' : 'Жариялауды алды', (body.ids || []).length + ' нәтиже'); return json({ ok: true });
  }
  if (route === 'POST results/delete') {
    need(admin); const pairs = JSON.stringify((body.pairs || []).map(p => `${p.u}|${p.t}`));
    await db.batch([
      db.prepare("DELETE FROM rounds WHERE (u || '|' || r) IN (SELECT a.u || '|' || COALESCE(t.round, t.id) FROM atts a JOIN tests t ON t.id = a.t WHERE (a.u || '|' || a.t) IN (SELECT value FROM json_each(?)))").bind(pairs),
      db.prepare("DELETE FROM atts WHERE (u || '|' || t) IN (SELECT value FROM json_each(?))").bind(pairs),
    ]);
    await logA(db, me, 'Нәтижелерді өшірді', (body.pairs || []).length + ' талпыныс'); return json({ ok: true });
  }
  if (route === 'POST reps/done') { need(admin); await db.prepare('UPDATE reps SET done = 1 WHERE id = ?').bind(str(body.id, 64)).run(); return json({ ok: true }); }

  /* ---------- users & classes ---------- */
  if (route === 'POST users' || route === 'PUT users/:id') {
    need(admin);
    const name = str(body.name, 120), login = str(body.login, 60), role = ['admin', 'teacher', 'student'].includes(body.role) ? body.role : 'student';
    if (!name || !login) err(400, 'Аты-жөні мен логинді толтырыңыз.');
    if (!/^[\w.\-@]+$/.test(login)) err(400, 'Логинде тек латын әріптері, сандар және . - _ болсын.');
    const lvl = role === 'admin' ? (+body.lvl === 2 ? 2 : 1) : 0;
    if (role === 'admin') need(a2, 'Әкімшіні тек 2-әкімші қосады.');
    const dupe = await db.prepare('SELECT id FROM users WHERE login = ?').bind(login).first();
    if (dupe && dupe.id !== pid) err(409, 'Бұл логин бос емес.');
    const cls = role === 'student' ? str(body.cls, 40) : '', track = body.track === 'creative' ? 'creative' : 'main';
    const el = role === 'student' && track === 'main' ? (body.el || []).filter(s => SUBJ.includes(s)).slice(0, 2) : [];
    const subj = role === 'teacher' ? (body.subj || []).filter(s => SUBJ.includes(s)) : [];
    if (cls) await db.prepare('INSERT OR IGNORE INTO classes (name, at) VALUES (?, ?)').bind(cls, now()).run();
    if (pid) {
      const old = await db.prepare('SELECT role FROM users WHERE id = ?').bind(pid).first(); if (!old) err(404, 'Табылмады.');
      if (old.role === 'admin') need(a2, 'Әкімшіні тек 2-әкімші өзгертеді.');
      if (pid === me.id && role !== 'admin') err(400, 'Өз рөліңізді өзгерте алмайсыз.');
      await db.prepare('UPDATE users SET name = ?, login = ?, role = ?, lvl = ?, cls = ?, track = ?, el = ?, subj = ?, active = ? WHERE id = ?').bind(name, login, role, lvl, cls, track, JSON.stringify(el), JSON.stringify(subj), body.active === false ? 0 : 1, pid).run();
      if (body.active === false) await db.prepare('DELETE FROM sessions WHERE uid = ?').bind(pid).run();
      await logA(db, me, 'Қолданушыны өзгертті', login); return json({ ok: true });
    }
    const pw = String(body.pw || '') || rndPw(); if (pw.length < 4) err(400, 'Пароль кемінде 4 таңба.');
    const salt = rid(8);
    await db.prepare('INSERT INTO users (id, login, name, role, lvl, cls, track, el, subj, salt, hash, active, must, at) VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,?)').bind(rid(), login, name, role, lvl, cls, track, JSON.stringify(el), JSON.stringify(subj), salt, await hashPw(pw, salt), role === 'student' ? 0 : 1, now()).run();
    if (!body.quiet) await logA(db, me, 'Қолданушы қосты', login);
    return json({ ok: true, login, pw });
  }
  if (route === 'POST users/reset') {
    need(admin); const u = await db.prepare('SELECT id, role, login FROM users WHERE id = ?').bind(str(body.id, 64)).first(); if (!u) err(404, 'Табылмады.');
    if (u.role === 'admin') need(a2);
    const pw = rndPw(), salt = rid(8);
    await db.batch([db.prepare('UPDATE users SET salt = ?, hash = ?, must = ? WHERE id = ?').bind(salt, await hashPw(pw, salt), u.role === 'student' ? 0 : 1, u.id), db.prepare('DELETE FROM sessions WHERE uid = ?').bind(u.id)]);
    await logA(db, me, 'Парольді жаңартты', u.login); return json({ ok: true, pw });
  }
  if (route === 'POST users/delete') {
    need(admin); const u = await db.prepare('SELECT id, role, login FROM users WHERE id = ?').bind(str(body.id, 64)).first(); if (!u) err(404, 'Табылмады.');
    if (u.id === me.id) err(400, 'Өз аккаунтыңызды өшіре алмайсыз.');
    if (u.role === 'admin') need(a2);
    if (a2) await db.batch([db.prepare('DELETE FROM users WHERE id = ?').bind(u.id), db.prepare('DELETE FROM sessions WHERE uid = ?').bind(u.id)]);
    else await db.batch([db.prepare('UPDATE users SET active = 0 WHERE id = ?').bind(u.id), db.prepare('DELETE FROM sessions WHERE uid = ?').bind(u.id)]);
    await logA(db, me, 'Аккаунт өшірді', u.login); return json({ ok: true });
  }
  if (route === 'POST classes') { need(admin); const n = str(body.name, 40).replace(/\s+/g, ''); if (!n) err(400, 'Сынып атауын жазыңыз.'); await db.prepare('INSERT OR IGNORE INTO classes (name, at) VALUES (?, ?)').bind(n, now()).run(); await logA(db, me, 'Сынып қосты', n); return json({ ok: true }); }
  if (route === 'POST classes/delete') { need(admin); await db.prepare('DELETE FROM classes WHERE name = ?').bind(str(body.name, 40)).run(); return json({ ok: true }); }

  /* ---------- settings ---------- */
  if (route === 'PUT settings') {
    need(a2, 'Баптауларды тек 2-әкімші өзгертеді.');
    await db.batch(['school', 'year', 'subtitle', 'support'].map(k => db.prepare('INSERT OR REPLACE INTO settings (k, v) VALUES (?, ?)').bind(k, str(body[k], 1000))));
    await logA(db, me, 'Баптауларды өзгертті', ''); return json({ ok: true });
  }
  if (route === 'POST wipe') {
    need(a2); const w = body.w;
    if (w === 'arch') await db.prepare("DELETE FROM tests WHERE st = 'closed'").run();
    else if (w === 'att') await db.batch([db.prepare('DELETE FROM atts'), db.prepare('DELETE FROM rounds')]);
    else if (w === 'log') await db.prepare('DELETE FROM log').run();
    else err(400, 'Белгісіз әрекет.');
    await logA(db, me, 'Деректерді тазалады', w); return json({ ok: true });
  }
  err(404, 'Белгісіз сұрау.');
}
