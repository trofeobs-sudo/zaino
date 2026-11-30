/* Zaino — controllo in background (Capacitor Background Runner).
   Gira fuori dall'app circa ogni 15 minuti: fa login su ClasseViva,
   confronta voti e agenda con quelli già visti e manda una notifica
   per ogni novità. Lo stato arriva dall'app tramite l'evento "saveState". */

const BASE = 'https://web.spaggiari.eu/rest/v1';
const H = {
  'Content-Type': 'application/json',
  'User-Agent': 'CVVS/std/4.1.7 Android/10',
  'Z-Dev-Apikey': 'Tg1NWEwNGIgIC0K'
};
const KEYS = ['cred', 'seenG', 'seenA', 'fresh', 'sess', 'done', 'mine', 'reminder', 'remDay'];

function kvGet(k) {
  try {
    const r = CapacitorKV.get(k);
    const v = r && typeof r === 'object' ? r.value : r;
    return v ? JSON.parse(v) : null;
  } catch (e) { return null; }
}
function kvSet(k, v) { CapacitorKV.set(k, JSON.stringify(v)); }
function kvDel(k) { try { CapacitorKV.remove(k); } catch (e) {} }

const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const compact = d => ymd(d).replace(/-/g, '');
const addDays = (d, n) => { const x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; };
function niceDate(s) {
  const a = new Date(s + 'T00:00:00'), b = new Date(ymd(new Date()) + 'T00:00:00');
  const d = Math.round((a - b) / 864e5);
  if (d === 0) return 'oggi';
  if (d === 1) return 'domani';
  return s.slice(8, 10) + '/' + s.slice(5, 7);
}
function kindOf(e) {
  if (e.evtCode === 'AGHW') return 'compito';
  if (/verific|interrog|compito in classe|prova|test\b|esame/i.test(e.notes || '')) return 'verifica';
  return 'nota';
}

async function readJson(r) {
  const t = await r.text();
  try { return JSON.parse(t); } catch (e) { return {}; }
}
async function postLogin(body) {
  const r = await fetch(BASE + '/auth/login', { method: 'POST', headers: H, body: JSON.stringify(body) });
  const j = await readJson(r);
  if (!r.ok && !j.choices) throw new Error('login ' + r.status);
  return j;
}
async function session(cred) {
  const s = kvGet('sess');
  if (s && s.exp > Date.now()) return s;
  let j = await postLogin({ ident: null, pass: cred.pass, uid: cred.uid });
  if (!j.token && j.choices && j.choices.length) {
    const st = j.choices.find(x => /^S/i.test(x.ident)) || j.choices[0];
    j = await postLogin({ ident: st.ident, pass: cred.pass, uid: cred.uid });
  }
  if (!j.token) throw new Error('login fallito');
  const ns = {
    token: j.token,
    id: String(j.ident).replace(/\D/g, ''),
    exp: j.expire ? new Date(j.expire).getTime() - 60000 : Date.now() + 80 * 60000
  };
  kvSet('sess', ns);
  return ns;
}
async function get(path, s) {
  const r = await fetch(BASE + path, { method: 'GET', headers: Object.assign({}, H, { 'Z-Auth-Token': s.token }) });
  if (r.status === 401) { kvDel('sess'); throw new Error('token scaduto'); }
  if (!r.ok) throw new Error('http ' + r.status);
  return readJson(r);
}

let nid = 1;
function notify(title, body) {
  CapacitorNotifications.schedule([{ id: (Date.now() % 2000000000) + (nid++), title, body }]);
}

async function check() {
  const cred = kvGet('cred');
  const seenG = kvGet('seenG'), seenA = kvGet('seenA');
  if (!cred || !seenG || !seenA) return; // l'app non ha ancora fatto il primo aggiornamento

  const s = await session(cred);
  const now = new Date();
  const g = await get('/students/' + s.id + '/grades', s);
  const a = await get('/students/' + s.id + '/agenda/all/' + compact(addDays(now, -14)) + '/' + compact(addDays(now, 45)), s);

  const grades = g.grades || [];
  const agenda = (a.agenda || []).filter(e => kindOf(e) !== 'nota');
  const sg = {}, sa = {};
  seenG.forEach(id => sg[id] = 1);
  seenA.forEach(id => sa[id] = 1);
  const ng = grades.filter(x => !sg[String(x.evtId)]);
  const na = agenda.filter(x => !sa[String(x.evtId)]);
  eveningReminder(agenda);
  if (!ng.length && !na.length) return;

  if (ng.length > 3) notify(ng.length + ' nuovi voti', 'Apri Zaino per vederli');
  else ng.forEach(x => notify('Nuovo voto in ' + (x.subjectDesc || '') + ': ' + (x.displayValue || ''), x.componentDesc || ''));
  if (na.length > 3) notify(na.length + ' nuovi compiti e verifiche', 'Apri Zaino per vederli');
  else na.forEach(x => notify(
    (kindOf(x) === 'verifica' ? 'Nuova verifica' : 'Nuovo compito') + ' per ' + niceDate(String(x.evtDatetimeBegin || '').slice(0, 10)),
    (x.subjectDesc ? x.subjectDesc + ': ' : '') + String(x.notes || '').slice(0, 140)
  ));

  const newIds = ng.map(x => String(x.evtId)).concat(na.map(x => String(x.evtId)));
  kvSet('seenG', seenG.concat(ng.map(x => String(x.evtId))).slice(-3000));
  kvSet('seenA', seenA.concat(na.map(x => String(x.evtId))).slice(-3000));
  kvSet('fresh', (kvGet('fresh') || []).concat(newIds).slice(-500));
}

/* ----- promemoria serale: cose non spuntate per il prossimo giorno di scuola ----- */
function eveningReminder(agenda) {
  if (kvGet('reminder') === false) return;
  const now = new Date(), h = now.getHours(), today = ymd(now);
  if (h < 18 || h >= 22 || kvGet('remDay') === today) return;
  let next = addDays(now, 1);
  if (next.getDay() === 0) next = addDays(next, 1);
  const day = ymd(next);
  const done = kvGet('done') || {};
  const mine = kvGet('mine') || [];
  const items = agenda
    .filter(x => String(x.evtDatetimeBegin || '').slice(0, 10) === day && kindOf(x) === 'compito' && !done[String(x.evtId)])
    .map(x => x.subjectDesc || 'Compito')
    .concat(mine.filter(m => m.date === day && m.kind !== 'verifica' && !done[m.id]).map(m => m.subj || 'Promemoria'));
  kvSet('remDay', today);
  if (!items.length) return;
  const label = next.getDay() === addDays(now, 1).getDay() ? 'domani' : 'lunedì';
  const subj = [...new Set(items.map(x => x.charAt(0) + x.slice(1).toLowerCase()))].join(', ');
  notify('Per ' + label + ' hai ancora ' + items.length + (items.length === 1 ? ' compito' : ' compiti') + ' da fare', subj);
}

/* ----- evento periodico ----- */
addEventListener('checkRegistro', async (resolve, reject, args) => {
  try { await check(); } catch (e) { console.error('Zaino check: ' + e.message); }
  resolve();
});

/* ----- comunicazione con l'app ----- */
addEventListener('saveState', (resolve, reject, args) => {
  try {
    if (args && args.cred) kvSet('cred', args.cred);
    if (args && args.seenG) kvSet('seenG', args.seenG);
    if (args && args.seenA) kvSet('seenA', args.seenA);
    if (args && args.done) kvSet('done', args.done);
    if (args && args.mine) kvSet('mine', args.mine);
    if (args && typeof args.reminder === 'boolean') kvSet('reminder', args.reminder);
    resolve({ ok: true });
  } catch (e) { reject(e); }
});
addEventListener('getState', (resolve, reject, args) => {
  try {
    const fresh = kvGet('fresh') || [];
    kvSet('fresh', []);
    resolve({ seenG: kvGet('seenG') || [], seenA: kvGet('seenA') || [], fresh });
  } catch (e) { reject(e); }
});
addEventListener('clear', (resolve, reject, args) => {
  KEYS.forEach(kvDel);
  resolve({ ok: true });
});
