// Ескі платформадан сұрақтар банкін bank.json файлына экспорттау.
// Қолдану: ескі сайтқа әкімші ретінде кіріп, браузер консолін ашыңыз (F12 → Console),
// осы файлдың мазмұнын қойып, Enter басыңыз. bank.json жүктеледі.
(async () => {
  const st = await (await fetch('/api/state')).json();
  const seen = new Set(), groups = new Map();
  for (const t of st.tests || []) for (const q of t.questions || []) {
    const key = q.subject + '|' + q.text + '|' + JSON.stringify(q.options) + '|' + (q.context || '').slice(0, 200);
    if (seen.has(key)) continue; seen.add(key);
    const title = (t.title || 'Нұсқа').replace(/\s*·\s*Жалғастыру$/, '');
    const g = groups.get(q.subject + '|' + title) || { s: q.subject || t.subject, title, qs: [] };
    g.qs.push({ k: q.kind || q.type, t: q.text, c: q.context || '', o: q.options || [], a: q.correct || [], p: q.points, ml: q.matchingLeft, mr: q.matchingRight, img: q.image || '', ci: q.contextImages || [] });
    groups.set(q.subject + '|' + title, g);
  }
  const variants = [...groups.values()], urls = new Set();
  variants.forEach(v => v.qs.forEach(q => [q.img, ...q.ci].forEach(u => u && typeof u === 'string' && urls.add(u))));
  const images = {}; let n = 0;
  for (const u of urls) {
    try { const b = await (await fetch(u)).blob(); images[u] = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); } catch (e) {}
    if (++n % 50 === 0) console.log(`Суреттер: ${n}/${urls.size}`);
  }
  const blob = new Blob([JSON.stringify({ format: 'sinama-bank-1', variants, images })], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'bank.json'; a.click();
  console.log(`Дайын: ${variants.length} нұсқа, ${seen.size} сұрақ, ${Object.keys(images).length} сурет`);
})();
