{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
// Always a number: a text kept in place of one is never shown as code.
const nf = (x, d = 0) => x == null || !Number.isFinite(+x) ? '?' : (+x).toLocaleString('fr-FR', { maximumFractionDigits: d });
const fr = x => x == null ? '' : String(x).replace('.', ',');
const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const today = () => J.dayKey(new Date());
// One snack is always offered; the next ones exist on a day once something is noted in them.
const SNACKS = ['c', 'e', 'c3', 'c4', 'c5', 'c6'];
// also: a slot to include even if it is still empty.
function slots(day, also) {
  const used = new Set(['c', also, ...entriesOf(day).map(J.slotOf)]), on = SNACKS.filter(s => used.has(s));
  return [['m', 'Petit-déjeuner'], ['d', 'Déjeuner'], ...on.map(s => [s, on.length > 1 ? 'Collation ' + (SNACKS.indexOf(s) + 1) : 'Collation']), ['s', 'Dîner']];
}
const slotName = (s, day) => slots(day, s).find(x => x[0] === s)[1];
const freeSnack = day => SNACKS.find(s => !slotOf(day, s).length);
// The meal of this moment: breakfast until noon, lunch until 3 pm, a snack until 6 pm, then dinner.
const nowSlot = () => { const h = new Date().getHours(); return h < 12 ? 'm' : h < 15 ? 'd' : h < 18 ? 'c' : 's'; };
const MACROS = [['p', 'Protéines'], ['c', 'Glucides'], ['f', 'Lipides']];
// Known for most foods, not all. Marks for an adult: fibre 25 to 30 g (Afssa), sugars 100 g at most without those of milk (Anses), salt 5 g at most (Santé.fr).
const MORE = [['fi', 'Fibres', 25, '25 à 30 g', 0], ['su', 'Sucres', 100, '100 g au plus', 0], ['sa', 'Sel', 5, '5 g au plus', 1]];
// Accents. A choice saved by an earlier version (ardoise, foret, nuit, taupe) falls back to the first.
const LOOKS = [['corail', 'Corail'], ['sauge', 'Sauge'], ['violet', 'Violet'], ['soleil', 'Soleil']];
const VIEWS = ['accueil', 'journal', 'pick', 'repas', 'recette', 'creer', 'suivi', 'objectifs', 'infos', 'profil', 'seance', 'seances', 'muscles', 'programme', 'carnet', 'progres'];
const MAX_G = 5000;
// A food as it is stored: identity, values per 100 g, optional brand (b), serving in grams (u)
// for an estimate, the range of its kcal (r), and fibre, sugars and salt when they are known (fi, su, sa).
const pick = (f, g) => {
  const o = { id: f.id, n: f.n, k: f.k, p: f.p, c: f.c, f: f.f };
  if (f.b) o.b = f.b;
  if (f.u) o.u = f.u;
  if (f.r) o.r = f.r;
  for (const m of J.MORE) if (f[m] != null) o[m] = f[m];
  if (g != null) o.g = g;
  if (g != null && f.po && poOf(f, Number(g))) o.po = f.po;
  return o;
};

const S = { view: 'accueil', day: today(), follow: true, db: null, base: '', ciqual: null, brands: J.brands(), mb: 0,
  foods: [], meals: [], tip: 0, favs: [], weights: [], goals: null, outings: [], words: {}, pieces: {}, pantry: [], parts: { food: true, gym: true, cook: true }, partsReady: false, partsSet: false, me: null, typed: false, days: new Map(), ready: new Set(), pending: [],
  target: null, // what the search adds to: {for:'day',day,slot} | {for:'swap',day,key,old} | {for:'meal'}
  draft: null, dlg: null, more: false,
  seg: 'aliment', only: '', // search: foods or recipes, and the list shown before typing
  open: new Set(), // meals unfolded in the journal, as day + slot
  find: '', cat: '', sort: '', shelf: 'mine', loved: [], hidden: [], dish: null, from: 'repas', // recipes; from: where the open recipe leads back
  tab: 'repas', span: 7, bar: null, week: null, aim: 'actuel' };
let subs = [], watched = null;

// ---------- Storage: one document per day, saved meal, own product, favourite and weighing ----------
const col = name => S.db.collection(S.base + '/lists/' + name);
const queue = {};
const inOrder = (key, job) => queue[key] = (queue[key] || Promise.resolve()).then(job, job);
const offline = () => { note("Ton journal n'est pas connecté : rien n'a été enregistré."); return false; };
const fails = e => {
  note(e && e.code === 'quota_exceeded' ? "La sauvegarde est pleine : le dernier changement n'est pas enregistré."
    : "Le dernier changement n'a pas pu être enregistré. Vérifie ta connexion et recommence.");
  return false;
};
function entriesOf(day) {
  const all = { ...S.days.get(day) };
  for (const p of S.pending) if (p.day === day) Object.assign(all, p.patch);
  return Object.entries(all).filter(x => x[1]).map(([key, e]) => ({ key, ...e })).sort((a, b) => a.at - b.at);
}
const slotOf = (day, slot) => entriesOf(day).filter(e => J.slotOf(e) === slot);
// patch: {entryKey: entry, or null to delete}. Shown at once, withdrawn if saving fails.
async function saveDay(day, patch) {
  if (!S.db) return offline();
  const p = { day, patch };
  S.pending.push(p); render();
  try {
    await inOrder('day' + day, async () => {
      const ref = col('days').doc(day), snap = await ref.get();
      await (snap.exists ? ref.update({ entries: patch }) : ref.set({ day, entries: patch }));
      S.days.set(day, { ...S.days.get(day), ...patch });
    });
    if ($('note').dataset.k === 'save') note('');
    return true;
  } catch (e) { return fails(e); }
  finally { S.pending = S.pending.filter(x => x !== p); render(); }
}
async function saveDoc(name, id, body) {
  if (!S.db) return offline();
  try {
    await inOrder(name + id, () => body ? col(name).doc(id).set(body) : col(name).doc(id).delete());
    if ($('note').dataset.k === 'save') note('');
    return true;
  } catch (e) { return fails(e); }
}
function note(text, kind = 'save') {
  $('note').dataset.k = kind;
  $('note').innerHTML = text && '<p>' + esc(text) + '</p>';
}

// ---------- Shared pieces ----------
// On a phone the keyboard hides half the screen: it opens only when a field is touched, and leaves when a button is.
const MOUSE = matchMedia('(hover:hover) and (pointer:fine)').matches;
const TEXT = 'textarea,input:not([type=checkbox],[type=radio],[type=file])';
const ready = id => { if (MOUSE) $(id).focus(); };
if (!MOUSE) {
  const field = 'input,textarea,select,label';
  let from = null;
  document.addEventListener('pointerdown', ev => { from = ev.target; }, true);
  // Where the touch began counts: the sheet may move under the finger when a field takes the focus.
  document.addEventListener('click', ev => {
    const on = document.activeElement, t = ev.detail && from || ev.target;
    if (on && on.matches('input,textarea') && !t.closest(field)) on.blur();
  }, true);
}
const put = (el, html) => {
  if (el.last === html) return;
  const id = el.contains(document.activeElement) && document.activeElement.id;
  el.innerHTML = el.last = html;
  if (id && $(id)) $(id).focus();
};
const own = id => S.foods.find(f => f.id === id);
// Lines noted before fibre, sugars and salt existed get them from the food lists, by id.
const known = new Map();
function base(id) {
  if (id === 'x-curry') { const { n, k, p, c, f } = J.SAUCE.curry; return J.index({ id, n, k, p, c, f }); }
  const brand = /^b\d/.test(id), old = known.get(id), at = S.brands.count();
  if (old && (old.f || !brand || old.at === at)) return old.f;
  const f = brand ? S.brands.byCode(id.slice(1)) : S.byId && S.byId.get(id) || null;
  if (brand || S.byId) known.set(id, { f, at });
  return f;
}
function full(e) {
  if (J.MORE.every(m => e[m] != null)) return e;
  const b = own(e.id) || (/^b?\d/.test(e.id) ? base(e.id) : null), out = { ...e };
  if (b) for (const m of J.MORE) if (out[m] == null && b[m] != null) out[m] = b[m];
  return out;
}
const fresh = e => { const o = own(e.id); return o ? { ...e, ...pick(o, e.g) } : full(e); };
// '≥' when some of the foods have no value: the real figure is higher.
const amount = (x, n, d) => x.no >= n ? '?' : (x.no ? '≥\u00a0' : '') + nf(x.v, d) + '\u00a0g';
const moreLine = list => { const l = list.filter(e => e.g).map(full), t = J.more(l); return MORE.map(([m, n, , , d]) => `${n}\u00a0${amount(t[m], l.length, d)}`).join(' · '); };
const kcal = e => (e.r ? '≈ ' : '') + nf(J.macros(e, e.g).k) + ' kcal';
const range = e => e.r ? `entre ${nf(e.r[0] * e.g / 100)} et ${nf(e.r[1] * e.g / 100)} kcal` : '';
const line = m => `P\u00a0${nf(m.p, 1)}\u00a0g · G\u00a0${nf(m.c, 1)}\u00a0g · L\u00a0${nf(m.f, 1)}\u00a0g`;
const name = f => esc(f.n) + (f.b ? ` <span class="soft">${esc(f.b)}</span>` : '');
const per100 = f => `100 g : ${f.k == null ? 'calories inconnues' : (f.r ? '≈ ' : '') + nf(f.k) + ' kcal'} · P\u00a0${nf(f.p, 1)} · G\u00a0${nf(f.c, 1)} · L\u00a0${nf(f.f, 1)}`;
const btn = (act, text, data = '', cls = '', id = '') => `<button type="button" data-do="${act}" ${data} ${cls && `class="${cls}"`} ${id && `id="${id}"`}>${text}</button>`;
const mealTotal = m => J.total(m.items.map(fresh));
// A meal with a cooked weight is also a food, weighed on the plate.
const mealFood = m => ({ id: m.id, n: m.n, ...J.dish(m.items.map(fresh), m.cooked) });
function dayName(key, short) {
  const t = today();
  if (key === t) return "Aujourd'hui";
  if (key === J.shiftDay(t, -1)) return 'Hier';
  if (key === J.shiftDay(t, 1)) return 'Demain';
  return J.toDate(key).toLocaleDateString('fr-FR', short ? { weekday: 'short', day: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'long' });
}

// ---------- Pieces of the look ----------
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
// A food photo chosen from the words of a name: the word found first wins, then the longest.
const WORDS = THUMBS.flatMap(([key, words]) => words.split('|').map(w => [w, key])).sort((a, b) => b[0].length - a[0].length);
const seenThumbs = new Map();
function thumb(n) {
  if (!seenThumbs.has(n)) {
    const text = ' ' + J.fold(n);
    let best = null, at = 1e9;
    for (const [w, key] of WORDS) { const i = text.indexOf(' ' + w); if (i >= 0 && i < at) { at = i; best = key; } }
    seenThumbs.set(n, best);
  }
  return seenThumbs.get(n);
}
const heavy = items => [...items].sort((a, b) => (J.macros(b, b.g).k || 0) - (J.macros(a, a.g).k || 0));
const image = (src, cls) => `<img class="${cls}" src="${src}" alt="" loading="lazy" decoding="async">`;
const pic = n => { const t = thumb(n); return t ? image(`photos/t-${t}.jpg`, 'pic') : `<span class="pic none">${ic('food')}</span>`; };
const picOf = items => { const e = heavy(items).find(x => thumb(x.n)); return e ? pic(e.n) : `<span class="pic none">${ic('food')}</span>`; };
const libPhoto = key => RECIPES.find(r => r.img === key);
// The photo of a meal: chosen in the library, sent by the person (a:<id>), or the one of its main food.
function cover(m, cls = 'cover') {
  if (m.img && m.img.startsWith('a:')) return image('/_blob/' + encodeURIComponent(m.img.slice(2)), cls);
  if (m.img && libPhoto(m.img)) return image(`photos/${m.img}.jpg`, cls);
  const e = heavy(m.items).find(x => thumb(x.n));
  return e ? image(`photos/t-${thumb(e.n)}.jpg`, cls) : `<span class="${cls} none">${esc((m.n || '?').trim()[0] || '?').toUpperCase()}</span>`;
}
const brief = n => n.split(/\s*[,(]/)[0];
const contents = items => { const l = [...new Set(heavy(items).map(e => brief(e.n)))]; return esc(l.slice(0, 3).join(', ')) + (l.length > 3 ? '…' : ''); };
const share = (v, max) => max ? Math.min(100, Math.max(0, v / max * 100)) : 0;
const seg = (act, list, on) => `<div class="seg seg-${act}" style="--n:${list.length};--i:${Math.max(0, list.findIndex(x => x[0] === on))}">${list.map(([k, t]) => btn(act, t, `data-v="${k}" aria-pressed="${k === on}"`, '', act + '-' + k)).join('')}</div>`;
// back: the page the arrow leads to.
const head = (title, { back, right = '', sub = '' } = {}) => `<header class="head">${back ? btn('nav', ic('left'), `data-to="${back}" aria-label="Retour"`, 'round', 'back') : ''}<div><h2>${title}</h2>${sub && `<p class="soft">${sub}</p>`}</div>${right}</header>`;
const menu = list => `<div class="menu">${list.filter(Boolean).map(([act, icon, title, info = '', data = '']) => btn(act, `${ic(icon)}<span>${title}</span>${info && `<em>${info}</em>`}${ic('right')}`, data)).join('')}</div>`;
const cap = s => s[0].toUpperCase() + s.slice(1);
const when = (key, o) => J.toDate(key).toLocaleDateString('fr-FR', o);
const LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const weekOf = day => Array.from({ length: 7 }, (_, i) => J.shiftDay(J.monday(day), i));
const totals = days => days.map(day => { const e = entriesOf(day); return { day, ...J.total(e), n: e.length }; });
const span = (n, to = today()) => totals(Array.from({ length: n }, (_, i) => J.shiftDay(to, i - n + 1)));

// ---------- Views ----------
const HOME = { accueil: 'accueil', journal: 'accueil', repas: 'repas', suivi: 'suivi', profil: 'profil', infos: 'profil', objectifs: 'profil', seance: 'profil', seances: 'profil', muscles: 'profil', progres: 'profil' };
// ---------- The three parts of the app, each on or off (Profil, "Ce que j'utilise") ----------
const PARTS = [['food', 'food', 'Nutrition', 'Noter ce que je mange, voir mes calories'], ['gym', 'gym', 'Séance', 'Noter mes entraînements et mes progrès'], ['cook', 'cart', 'Repas et courses', 'Enregistrer mes repas, voir ce qu\'il me reste']];
const has = k => !!S.parts[k];
const first = () => has('food') ? 'accueil' : 'seance';
const GYM_VIEWS = ['seance', 'seances', 'muscles', 'programme', 'carnet', 'progres'], COOK_VIEWS = ['repas', 'recette', 'creer'];
const opened = v => GYM_VIEWS.includes(v) ? has('gym') : COOK_VIEWS.includes(v) ? has('cook') : ['accueil', 'journal', 'pick', 'objectifs'].includes(v) ? has('food') : true;
// The bar holds what is used: the free place goes to the sessions, or to the journal.
const dock = () => has('food') ? [['accueil', 'home', 'Accueil'], has('cook') ? ['repas', 'food', 'Repas'] : has('gym') ? ['seance', 'gym', 'Séances'] : ['journal', 'food', 'Journal'], null, ['suivi', 'bars', 'Suivi'], ['profil', 'user', 'Profil']]
  : [['seance', 'gym', 'Séances'], ['progres', 'trend', 'Progrès'], null, ['suivi', 'kg', 'Poids'], ['profil', 'user', 'Profil']];
const tabOf = v => { const l = dock().map(t => t && t[0]); return l.includes(v) ? v : GYM_VIEWS.includes(v) && l.includes('seance') ? 'seance' : HOME[v]; };
// Someone new says first what the app is for. Those who already have something noted keep everything.
const choosing = () => !!S.db && S.partsReady && !S.partsSet && S.goalsReady && S.gymReady && S.mealsReady && S.ready.has(S.day) && !S.goals && !S.me && !S.meals.length && !S.sessions.length && !S.routines.length && !S.weights.length && ![...S.days.values()].some(e => e && Object.values(e).some(Boolean));
const switches = on => `<div class="parts3">${PARTS.map(([k, icon, t, sub]) => `<button type="button" role="switch" data-part="${k}" id="part-${k}" aria-checked="${!!on[k]}">${ic(icon)}<span><b>${t}</b><small>${sub}</small></span><i></i></button>`).join('')}</div>`;
// Meals and groceries live from the journal: turning them on turns Nutrition on, turning Nutrition off turns them off.
const flip = (on, k) => { const x = { ...on, [k]: !on[k] }; if (k === 'cook' && x.cook) x.food = true; if (k === 'food' && !x.food) x.cook = false; return x; };
async function saveParts(on) {
  const old = [S.parts, S.partsSet];
  S.parts = { food: !!on.food, gym: !!on.gym, cook: !!on.cook }; S.partsSet = true;
  if (!opened(S.view) || S.view === 'accueil') show(opened(S.view) ? S.view : first()); else render();
  if (await saveDoc('profile', 'parts', S.parts)) return true;
  [S.parts, S.partsSet] = old; render(); return false;
}
function render() {
  // A page of a part that is off, after a change of settings or an old link: the first page there is.
  if (!opened(S.view)) return show(first());
  for (const v of VIEWS) $(v).hidden = v !== S.view;
  put($('dock'), dock().map(t => t ? `<button type="button" data-tab="${t[0]}" ${tabOf(S.view) === t[0] ? 'aria-current="page"' : ''}>${ic(t[1])}${t[2]}</button>` : `<button type="button" id="plus" aria-label="Ajouter">${ic('plus')}</button>`).join(''));
  document.body.classList.toggle('nodock', !HOME[S.view] || choosing());
  ({ accueil: drawHome, journal: drawJournal, pick: drawPick, repas: drawMeals, recette: drawDish, suivi: drawProgress, profil: drawMe, ...gym.views })[S.view]?.();
}
let entering;
function enter() {
  const el = $(S.view);
  clearTimeout(entering);
  for (const v of VIEWS) $(v).classList.remove('enter');
  void el.offsetWidth;
  el.classList.add('enter');
  entering = setTimeout(() => el.classList.remove('enter'), 1100);
}
function show(view) {
  // Only the page on screen stays in the document, so that ids stay unique.
  for (const v of VIEWS) if (v !== view) for (const el of v === 'pick' ? ['pickhead', 'found', 'pickfoot'].map($) : [$(v)]) { el.innerHTML = ''; el.last = null; }
  S.view = view;
  if (view === 'creer') drawBuilder();
  if (view === 'infos') drawInfos();
  if (gym.typed[view]) { gym.typed[view](); if (S.view !== view) return; }
  if (view === 'objectifs') drawGoals();
  render(); enter();
  scrollTo(0, 0);
}

// ---------- Home ----------
// ---------- Outings: a bigger meal foreseen, given back by the days around it. {id, day, n, k, cuts: {day: kcal}} ----------
const outingsOn = day => S.outings.filter(p => p.day === day || p.cuts[day]);
// The targets of one day: protein stays, carbs (and fat for the outing) follow the calories.
function goalOn(day) {
  const G = S.goals, k = S.outings.reduce((a, p) => a + (p.day === day ? p.k : -(p.cuts[day] || 0)), 0);
  if (!G || !k) return G;
  return { ...G, k: G.k + k, c: Math.max(0, Math.round(G.c + (k > 0 ? k / 2 : k) / 4)), f: Math.round(G.f + (k > 0 ? k / 2 / 9 : 0)) };
}
// Who should not eat less: no day goes down for someone already thin.
const lean = () => { const me = profile(); return !!me && thin({ ...me, kg: lastKg() }); };
// What each of the next days can give back: at most 250 kcal and 15 % of the goal, never under what the body spends at rest.
function shareOut(day, k, old) {
  const G = S.goals, b = G.body && { ...G.body, kg: lastKg() }, others = S.outings.filter(p => p !== old), t = today(), kept = {};
  // Days already lived with a lower goal stay as they were.
  for (const d in old ? old.cuts : {}) if (d <= t && d !== day) kept[d] = old.cuts[d];
  const cap = lean() ? 0 : Math.min(250, G.k * (b ? 0.15 : 0.1), b ? G.k - J.rest(b) : Infinity);
  const days = [], last = J.shiftDay(day, 6);
  for (let d = J.shiftDay(t, 1); d <= last && days.length < 6; d = J.shiftDay(d, 1)) if (d !== day && !others.some(p => p.day === d)) days.push([d, cap - others.reduce((a, p) => a + (p.cuts[d] || 0), 0)]);
  return { ...kept, ...J.spread(k - Object.values(kept).reduce((a, x) => a + x, 0), days) };
}
const saveOutings = list => { const old = S.outings; S.outings = list; render(); return saveDoc('profile', 'outings', { list: list.slice(-60) }).then(ok => { if (!ok) { S.outings = old; render(); } return ok; }); };
// 'vendredi', 'ce soir' style day names for the next week.
const soon = d => d === today() ? 'aujourd\'hui' : d === J.shiftDay(today(), 1) ? 'demain' : when(d, d <= J.shiftDay(today(), 6) && d > today() ? { weekday: 'long' } : { weekday: 'long', day: 'numeric' });
const outingLine = day => outingsOn(day).map(p => btn('outing', `${ic('cal')}<span>${p.day === day ? `<b>${esc(p.n)}</b> : ${nf(p.k)} kcal de plus prévues` : `${nf(p.cuts[day])} kcal de moins, pour <b>${esc(p.n)}</b> (${soon(p.day)})`}</span>${ic('right')}`, `data-id="${esc(p.id)}"`, 'outing')).join('')
  + (day !== today() ? '' : S.outings.filter(p => p.day > day && !p.cuts[day]).map(p => btn('outing', `${ic('cal')}<span><b>${esc(p.n)}</b> ${soon(p.day)}, c'est prévu</span>${ic('right')}`, `data-id="${esc(p.id)}"`, 'outing')).join(''));
const left = (t, day = S.day) => S.goals ? Math.round(goalOn(day).k - t.k) : null;
const leftPill = n => n == null ? '' : `<span class="pill-s ${n < 0 ? 'over' : ''}" id="left">${nf(Math.abs(n))} kcal ${n < 0 ? 'de rab' : 'restantes'}</span>`;
const initial = () => { const n = S.me && S.me.name; return n ? esc(n.trim()[0].toUpperCase()) : ic('user'); };
function strip() {
  return `<div class="strip">${weekOf(S.day).map((d, i) => btn('pickday', `<small>${LETTERS[i]}</small>${Number(d.slice(8))}<i class="${entriesOf(d).length ? 'on' : ''}"></i>`, `data-day="${d}" ${d === S.day ? 'aria-current="date"' : ''} aria-label="${when(d, { weekday: 'long', day: 'numeric', month: 'long' })}"`, d === today() ? 'now' : '')).join('')}</div>`;
}
// Recipes that fit in what is left today, those of this moment of the day first, then the richest in protein.
function idea(t) {
  const slot = SNACKS.includes(nowSlot()) ? 'c' : nowSlot(), max = S.goals ? left(t) : 700;
  const fits = allMeals().map(m => ({ m, t: mealTotal(m) })).filter(x => x.t.k > 0 && x.t.k <= max).sort((a, b) => (catOf(b.m).includes(slot) - catOf(a.m).includes(slot)) || b.t.p - a.t.p);
  return fits.length ? fits[J.toDate(today()).getDate() % Math.min(3, fits.length)] : null;
}
// Foods to end a day with: Ciqual ids, names as one says them, the most that makes sense at once, and the time they fit.
const ENDS = [['36017', 'Filet de poulet cru', 'p', 300, 'ds'], ['36304', 'Escalope de dinde crue', 'p', 300, 'ds'], ['26043', 'Cabillaud cru', 'p', 300, 'ds'], ['26039', 'Thon au naturel, égoutté', 'p', 200, 'ds'], ['10007', 'Crevettes cuites', 'p', 200, 'ds'], ['6250', 'Steak haché 5 % cru', 'p', 250, 'ds'], ['28906', 'Jambon dégraissé', 'p', 120, 'mdcs'], ['22001', 'Blancs d\'œufs crus', 'p', 200, 'ms'], ['20904', 'Tofu nature', 'p', 200, 'ds'],
  ['b3329770077003', 'Skyr nature 0 %', 'p', 300, 'mc', 1], ['19644', 'Fromage blanc 0 %', 'p', 300, 'mcs', 1], ['19663', 'Petits-suisses 0 %', 'p', 240, 'mc', 1],
  ['9100', 'Riz blanc cru', 'c', 120, 'ds'], ['4008', 'Pommes de terre crues', 'c', 450, 'ds'], ['9810', 'Pâtes crues', 'c', 120, 'ds'], ['9610', 'Semoule crue', 'c', 100, 'ds'], ['20587', 'Lentilles cuites', 'c', 300, 'ds'], ['7110', 'Pain complet', 'c', 100, 'mdcs'],
  ['32140', 'Flocons d\'avoine', 'c', 90, 'mc', 1], ['13005', 'Banane', 'c', 240, 'mc', 1], ['13039', 'Pomme', 'c', 300, 'mc', 1], ['13014', 'Fraises', 'c', 300, 'mc', 1]];
const SWEET = /skyr|yaourt|yogourt|fromage blanc|petits? suisse|whey|proteine en poudre|avoine|muesli|banane|pomme(?! de terre)|fruit|fraise|framboise|cereale|lait /;
const NOT_ALONE = /jus|soda|cola|boisson|sirop|sucre|miel|confiture|chocolat|bonbon|biscuit|sauce|bouillon|farine|maizena/;
// The foods a phrase item can mean, best first: what the person eats, the everyday sense of the words, then the lists. x: from J.phrase.
const PLAIN = /\b(nature|entier|cru|crue|cuit|cuite|bio|blanc|complet|flocons?|d|0|mg|demi|ecreme|uht|a|la)\b/g;
let common = null;
function commonWords() {
  if (!common || common.of !== S.ciqual) { common = new Set((S.ciqual || []).flatMap(f => f.key.split(' ')).concat('bio', 'light', 'maison')); common.of = S.ciqual; }
  return common;
}
const unitKey = x => x.words + '|' + x.unit;
// ---------- Portions ----------
// A line eaten by the piece keeps po: 'count|unit|grams', shown as '2 tranches, 86 g'. It stops counting once the grams are changed elsewhere.
const UNITS = { tranche: 'tranche', carre: 'carré', carreau: 'carré', cas: 'c. à soupe', cac: 'c. à café', boite: 'boîte', poignee: 'poignée' };
// The word for a unit, with the accents of the food's name when it is one piece of it.
function unitWord(u, f, n) {
  const first = f ? f.n.toLowerCase().split(/[ ,]/)[0] : '', w = UNITS[u] || u || (f && f.said && J.fold(first).replace(/s$/, '') !== f.said ? 'pièce' : first.replace(/s$/, '') || 'pièce');
  return n >= 2 && !/^c\./.test(w) ? w + (/eau$/.test(w) ? 'x' : 's') : w;
}
const poOf = (e, g = e.g) => { const [n, u, was] = String(e.po || '').split('|'); return Number(n) > 0 && Math.abs(Number(was) - g) < 0.06 ? { n: Number(n), u, g: g / n } : null; };
const poText = (n, u, g) => `${n}|${u}|${g}`;
const dose = e => { const p = poOf(e); return (p ? `${nf(p.n, 2)} ${unitWord(p.u, e, p.n)}, ` : '') + nf(e.g, 1) + ' g'; };
// The person's own weight for one comes before the pack and the usual one.
const portionsOf = f => J.portions(f).map(p => ({ ...p, g: S.pieces[`#${f.id}|${p.u}`] || p.g }));
const keepWords = (words, pieces) => {
  const last = (old, more) => Object.fromEntries([...Object.entries(old).filter(([k]) => !(k in more)), ...Object.entries(more)].slice(-200));
  S.words = last(S.words, words); S.pieces = last(S.pieces, pieces);
  return saveDoc('profile', 'words', { map: S.words, pieces: S.pieces });
};
function meant(x) {
  const daily = J.daily(x.words), day = daily ? daily.ids.map(base).filter(Boolean) : [], bare = s => J.fold(s).replace(PLAIN, ' ').replace(/s\b/g, '').replace(/ +/g, ' ').trim();
  const mine = J.recents([...S.days.keys()].flatMap(entriesOf), 1e4).map(e => J.index(fresh(e))), known = [...mine, ...S.favs.map(f => J.index(fresh(f))), ...S.foods, ...S.meals.filter(m => m.cooked).map(m => J.index(mealFood(m)))];
  const cooked = /\b(cuit|cuite|grille)\b/.test(x.words), key = bare(x.words.replace(/%/g, ''));
  // Same thing under the same name, raw or cooked as said.
  const same = known.filter(f => daily && daily.ids.includes(f.id) || key && (bare(f.n.split(',')[0]) === key || bare(f.n) === key) && (!cooked || /\b(cuit|cuite|grille)/.test(f.key)));
  let words = x.words.replace(/%/g, ''), exact = true, lists = [];
  // No food with all the words: fewer words, and the person is told.
  for (;;) {
    lists = [...J.search(known, words, 4), ...(S.ciqual ? J.search(S.ciqual, words, 6) : []), ...S.brands.search(words, 5).hits];
    if (lists.length || day.length || same.length) break;
    const branded = exact && words.includes(' ') && S.brands.best(words, commonWords());
    if (branded) { lists = [branded]; exact = false; break; }
    const put = S.brands.fix(words);
    if (put) { lists = S.brands.search(put, 5).hits; exact = false; break; }
    if (!words.includes(' ')) break;
    words = words.split(' ').slice(0, -1).join(' '); exact = false;
  }
  const seen = new Set(), told = S.words[x.words], found = [...(told ? [own(told.id) || told] : []), ...same, ...day, ...lists].filter(f => f.k != null && !seen.has(f.id) && seen.add(f.id)).slice(0, 1).map(f => pick(f));
  // Without a weight: what this person takes of it, then the usual piece, then the serving on the pack.
  const f = found[0], n = x.count, daily1 = n && !x.unit && !daily && f && f.b && f.u;
  // Said in pieces: the weight this person gave to one, the everyday one, the serving on the pack, then what most packs say.
  const g = n ? n * (S.pieces[unitKey(x)] || f && S.pieces[`#${f.id}|${x.unit}`] || daily1 || J.packPiece(f, x.unit, x.g / n) || x.g / n || f && f.b && f.u || S.brands.piece(words) || 0) || null : x.g || f && (lastG(f.id) || x.one || f.u) || null;
  return { found, exact, g: g ? Math.round(g * 10) / 10 : null, rest: told ? '' : x.words.replace(/%/g, '').slice(words.length).trim() };
}
// Every food of a sentence, once. Words left over that name another food ('riz dorade') get their own line.
function understood(text) {
  const out = [], put = (x, deep) => {
    const m = meant(x), f = m.found[0] || null;
    let other = null;
    if (deep && f && !m.exact && m.rest && !HOW.test(m.rest)) {
      const [y] = J.phrase(m.rest), o = y && meant(y).found[0];
      if (o && !o.b && J.fold(o.n).startsWith(y.words.split(' ')[0])) other = y;
    }
    const v = m.g, line = { ...x, by: x.count && v ? 'n' : 'g', c: x.count ? fr(x.count) : '', per: x.count && v ? v / x.count : null, words: other ? x.words.slice(0, -m.rest.length).trim() : x.words, exact: m.exact || !!other, f, v: fr(m.g) }, same = f && out.find(o => o.f && o.f.id === f.id);
    if (!same) out.push(line);
    else if (x.g != null && (x.sure || !same.sure)) Object.assign(same, { v: line.v, sure: x.sure, by: line.by, c: line.c, per: line.per, count: x.count, unit: x.unit, twice: same.sure && same.v !== line.v });
    if (other) put(other, false);
  };
  J.phrase(text).forEach(x => put(x, true));
  return out;
}
const HOW = /^(roti|grille|frit|fume|pane|hache|nature|maison|frais|chaud|froid|bio|cuit|cru|leger|light|sale|sucre|saute|vapeur|poele)/;
// Every list at once for a few words: what the person eats, basic foods, brands. x: the phrase item the search is for.
function lookup(q, x) {
  q = J.fold(q);
  if (!q) return [];
  const mine = [...J.recents([...S.days.keys()].flatMap(entriesOf), 1e4).map(e => J.index(fresh(e))), ...S.foods], seen = new Set(), put = S.brands.search(q, 25).hits;
  const daily = J.daily(x.words), first = daily && J.daily(q) === daily ? daily.ids.map(base).filter(Boolean) : [];
  const all = [...J.search(mine, q, 4), ...first, ...(S.ciqual ? J.search(S.ciqual, q, 4) : []), ...put], near = all.length ? '' : S.brands.fix(q);
  return (near ? S.brands.search(near, 25).hits : all).filter(f => f.k != null && !seen.has(f.id) && seen.add(f.id));
}
// The list above and what the person already eats, in the amounts they are used to.
function enders() {
  const slot = SNACKS.includes(nowSlot()) ? 'c' : nowSlot(), most = new Map(), since = J.shiftDay(today(), -60);
  for (const day of S.days.keys()) if (day >= since) for (const e of entriesOf(day)) if (!e.r && !String(e.id).startsWith('m')) { const o = most.get(e.id); most.set(e.id, { e, g: Math.max(e.g, o ? o.g : 0) }); }
  const out = ENDS.flatMap(([id, t, kind, max, at, sweet]) => {
    const f = base(id), had = most.get(id);
    most.delete(id);
    return f ? [{ ...pick(f), t, kind, sweet: !!sweet, max: had ? Math.max(max, had.g) : max, mine: !!had, now: at.includes(slot) }] : [];
  });
  for (const { e, g } of most.values()) {
    const f = fresh(e), key = J.fold(f.n) + ' ';
    if (!(f.k > 25) || f.p == null || f.c == null || f.f == null || f.su > 40 || NOT_ALONE.test(key)) continue;
    const kind = f.p * 4 / f.k >= 0.45 ? 'p' : f.c * 4 / f.k >= 0.6 ? 'c' : '';
    const sweet = SWEET.test(key);
    if (kind) out.push({ ...pick(f), t: brief(f.n), kind, sweet, max: Math.min(400, Math.max(100, g * 1.5)), mine: true, now: sweet === (slot === 'm' || slot === 'c') });
  }
  return out;
}
// Shown once what is left is about one meal: before that, any food fits.
function finishing(t) {
  const G = goalOn(S.day), k = left(t);
  if (!G || k < 60 || k > Math.max(900, G.k * 0.4)) return S.ends = '';
  const p = Math.max(0, G.p - t.p), all = J.finish({ k, p, f: Math.max(0, G.f - t.f) }, enders());
  if (!all.length) return S.ends = '';
  const at = S.tip * 3 % all.length, three = [...all, ...all].slice(at, at + Math.min(3, all.length)), best = Math.max(...all.map(x => x.p));
  S.ends = three;
  return `<section id="finish"><div class="between2"><span class="hint">${ic('spark')} Suggestions</span>${all.length > 3 ? btn('tip', `${ic('again')} Autres idées`, '', 'txt', 'tip') : ''}</div>
    <h3>Pour finir la journée</h3><p class="soft">Rien n'est noté tant que tu n'en ajoutes pas une.</p>
    ${p > 5 && best < p * 0.9 ? `<p class="soft">Avec ${nf(k)} kcal, tu ne peux pas rattraper les ${nf(p)} g de protéines : au mieux ${nf(best)} g.</p>` : ''}
    <ul>${three.map((x, i) => `<li>${btn('end', `<span class="pics2">${x.items.map(e => pic(e.t)).join('')}</span><span>${x.items.map(e => `${nf(e.g)} g · ${esc(e.t)}`).join('<br>')}<small>${nf(x.k)} kcal · ${nf(x.p)} g de protéines</small></span>`, `data-i="${i}"`, 'food', 'end' + i)}${btn('end', ic('plus'), `data-i="${i}" aria-label="Ajouter : ${esc(x.items.map(e => e.t).join(' et '))}"`, 'add')}</li>`).join('')}</ul></section>`;
}
// The meal this person usually takes at this hour, ready to note. Until a habit shows, the latest one of the last week.
const skipped = () => { try { return localStorage.skip; } catch { return S.skip; } };
function habit() {
  const slot = nowSlot(), t = today(), same = s => slot === 'c' ? SNACKS.includes(s) : s === slot;
  if (!S.db || !S.ready.has(t) || new Date().getHours() < 5 || skipped() === t + slot || entriesOf(t).some(e => same(J.slotOf(e)))) return null;
  const past = Array.from({ length: 42 }, (_, i) => J.shiftDay(t, -1 - i)).map(day => ({ day, l: entriesOf(day).filter(e => same(J.slotOf(e))) })).filter(x => x.l.length);
  if (!past.length) return null;
  const u = J.usual(past.map(x => x.l)), last = past[0];
  if (!u && last.day < J.shiftDay(t, -7)) return null;
  const items = (u ? u.items : last.l).map(fresh);
  return { slot, items, title: u ? `Ton ${{ m: 'petit-déjeuner', d: 'déjeuner', c: 'en-cas', s: 'dîner' }[slot]} habituel` : `Comme ${last.day === J.shiftDay(t, -1) ? 'hier' : when(last.day, { weekday: 'long' })} ?`, name: slotName(slot, t) };
}
function habitCard(h) {
  const t = J.total(h.items);
  return `<section id="habit"><div class="between2"><span class="hint">${ic('spark')} ${h.name}</span>${btn('skip', ic('x'), 'aria-label="Ne pas proposer maintenant"', 'round', 'skip')}</div>
    <div class="fh">${picOf(h.items)}<div><h3>${h.title}</h3><p>${heavy(h.items).slice(0, 5).map(e => `${esc(brief(e.n))} ${nf(e.g)} g`).join(' · ')}${h.items.length > 5 ? '…' : ''}</p></div></div>
    <div class="end"><b>${nf(t.k)} kcal<small>${nf(t.p)} g de protéines</small></b>${btn('tune', 'Ajuster', '', 'txt', 'tune')}${btn('same', `${ic('plus')} Noter`, '', 'pill small', 'same')}</div></section>`;
}
// The mark: a weight plate, seen as food. Someone had a bite.
const LOGO = '<svg class="logo" viewBox="0 0 40 40" aria-hidden="true"><mask id="bite"><rect width="40" height="40" fill="#fff"/><circle cx="20" cy="20" r="4.6" fill="#000"/><circle cx="33" cy="6" r="8" fill="#000"/><circle cx="23.5" cy="0.5" r="5" fill="#000"/><circle cx="39.5" cy="17" r="5" fill="#000"/></mask><g mask="url(#bite)"><circle cx="20" cy="20" r="19"/><circle class="rim" cx="20" cy="20" r="11.5"/></g></svg>';
// The day as an open arc on the page: one stretch per meal, as long as its calories. The right end is the goal.
function arc(list, t, inside) {
  const G = goalOn(S.day), full = Math.max(G ? G.k : 2000, t.k, 1), R = 150, r = 134, q = 4, pt = (rad, a) => `${(160 - rad * Math.cos(a)).toFixed(1)} ${(160 - rad * Math.sin(a)).toFixed(1)}`;
  // A stretch from a to b (0 to 1), with soft corners: drawn q smaller, then outlined by q.
  const part = (a, b) => { const gap = (q + 1.2) / 142, u = a * Math.PI + gap, v = Math.max(u + 0.004, b * Math.PI - gap); return `M${pt(R - q, u)}A${R - q} ${R - q} 0 0 1 ${pt(R - q, v)}L${pt(r + q, v)}A${r + q} ${r + q} 0 0 0 ${pt(r + q, u)}Z`; };
  const meals = slots(S.day).map(([s, title]) => ({ s, title, k: J.total(list.filter(e => J.slotOf(e) === s)).k })).filter(x => x.k > 0);
  let at = 0;
  const parts = meals.map((x, i) => `<path class="part d-${SNACKS.includes(x.s) ? 'c' : x.s}" data-do="slot" data-s="${x.s}" style="--i:${i}" d="${part(at / full, (at += x.k) / full)}"><title>${x.title} : ${nf(x.k)} kcal</title></path>`).join('');
  const goal = G && t.k > G.k * 1.01 ? G.k / full * Math.PI : 0;
  return `<div class="arc"><svg viewBox="0 0 320 166" role="img" aria-label="${meals.length ? meals.map(x => `${x.title} : ${nf(x.k)} kcal`).join(', ') : 'Aucun repas noté'}">${at / full < 0.985 ? `<path class="rest" d="${part(at / full, 1)}"/>` : ''}${parts}${goal ? `<path class="goal" d="M${pt(R + 5, goal)}L${pt(r - 5, goal)}"/>` : ''}</svg><div>${inside}</div></div>`;
}
// The day in one sentence, from the numbers.
function headline(t, n, now) {
  const G = goalOn(S.day), l = left(t);
  if (S.db && !S.ready.has(S.day)) return ['Un instant.', 'Je charge ta journée.'];
  if (!n) return now ? ['La journée commence.', 'Note ton premier repas quand tu veux.'] : ['Page blanche.', 'Aucun repas noté ce jour-là.'];
  if (!G) return ['C\'est noté.', 'Fixe tes objectifs pour savoir ce qu\'il te reste.'];
  const p = Math.round(G.p - t.p), prot = p > 5 ? `${nf(p)} g de protéines` : '';
  if (l > G.k * 0.05) return now ? [`Encore ${nf(l)}\u00a0kcal à\u00a0manger.`, prot ? `Dont ${prot}.` : 'Tes protéines sont déjà là.'] : [`Il manquait ${nf(l)} kcal.`, prot ? `Et ${prot}.` : 'Les protéines y étaient.'];
  if (l >= -G.k * 0.05) return ['Le compte est bon.', prot ? `Objectif de calories atteint. Il manque ${prot}.` : 'Calories et protéines, tout y est.'];
  return [`${nf(-l)} kcal de rab.`, prot ? `Au-dessus de l'objectif, avec ${prot} en moins.` : 'Au-dessus de l\'objectif, protéines comprises.'];
}
// For someone new: the two things that make the page useful, until they are done.
function firstSteps() {
  if (!S.db || !S.goalsReady || !S.ready.has(S.day) || S.day !== today()) return '';
  const ate = [...S.days.values()].some(e => e && Object.values(e).some(Boolean)), aim = !!S.goals;
  if (ate && aim) return '';
  const step = (done, n, act, title, sub, data = '') => `<li class="${done ? 'done' : ''}">${done ? `<span class="num">${ic('check')}</span><span><b>${title}</b></span>` : btn(act, `<span class="num">${n}</span><span><b>${title}</b><small>${sub}</small></span>${ic('right')}`, data, '', act === 'goals' ? 'goals' : 'firstmeal')}</li>`;
  return `<section id="first"><h3>Pour commencer</h3><ol>${step(aim, 1, 'goals', 'Choisis ton but', 'Âge, taille, poids : je calcule tes calories')}${step(ate, 2, 'add', 'Note un repas', 'Cherche un aliment, ou prends une photo', `data-s="${nowSlot()}"`)}</ol></section>`;
}
function drawHome() {
  if (choosing()) {
    S.wish = S.wish || { food: true, gym: false, cook: false };
    const any = S.wish.food || S.wish.gym;
    return put($('accueil'), `<header class="brand"><b>${LOGO}du rab</b></header><div class="hello"><h2>Tu veux suivre quoi ?</h2><p class="soft">Prends juste ce qu'il te faut. Tu peux changer quand tu veux dans ton profil.</p></div>${switches(S.wish)}${btn('begin', 'C\'est parti', any ? '' : 'disabled', 'pill create', 'begin')}`);
  }
  const list = entriesOf(S.day), t = J.total(list), G = goalOn(S.day), before = entriesOf(J.shiftDay(S.day, -1)), now = S.day === today();
  const w = S.weights, last = w[w.length - 1], first = w.find(x => x.day >= J.shiftDay(today(), -30)), diff = last && first && last !== first ? last.kg - first.kg : null;
  const g = gym.now(), fin = now && list.length ? finishing(t) : '', usual = now && !(fin && nowSlot() === 's') && (S.usual = habit()), intro = firstSteps(), dish = now && !fin && has('cook') && idea(t), say = headline(t, list.length, now);
  put($('accueil'), `<header class="brand"><b>${LOGO}du rab</b>${has('gym') && has('cook') ? btn('nav', ic('gym'), 'data-to="seance" aria-label="Mes séances"', 'round', 'togym') : ''}<button type="button" class="face" data-do="nav" data-to="profil" aria-label="Mon profil">${initial()}</button></header>
    <div class="hello"><p class="caps">${when(S.day, { weekday: 'long', day: 'numeric', month: 'long' })}</p><h2>${say[0]}</h2><p class="soft">${say[1]}</p></div>${strip()}${outingLine(S.day)}${S.trial ? '<p class="fine trial">Mode essai : ton journal reste dans ce navigateur.</p>' : ''}
    ${usual ? habitCard(usual) : ''}<div class="bento">${now ? proposal() : ''}${intro}
    ${intro && !list.length && !G ? '' : `<section class="day">${arc(list, t, `<p class="huge"><b id="hk">${nf(t.k)}</b></p><p class="of">${G ? 'sur ' + nf(G.k) + ' ' : ''}kcal</p>${G ? `<b class="pct">${nf(t.k / G.k * 100)} %</b>` : intro ? '' : btn('goals', 'Fixer mes objectifs', '', 'pill-s', 'goals')}`)}</section>
    ${MACROS.map(([m, n]) => `<section class="tile mac-${m}">${ic(m)}<h3>${n}</h3><b>${nf(t[m])} g</b><small>${G ? '/ ' + nf(G[m]) + ' g' : 'aujourd\'hui'}</small>${G ? `<u><i style="width:${share(t[m], G[m])}%"></i></u>` : ''}</section>`).join('')}`}${fin}</div>
    <div class="title"><h2>Repas du jour</h2>${btn('nav', 'Mon journal ' + ic('go'), 'data-to="journal"', 'more', 'tojournal')}</div>
    <div class="meals">${slots(S.day).map(([s, title]) => {
      const mine = list.filter(e => J.slotOf(e) === s), old = before.filter(e => J.slotOf(e) === s);
      return `<div class="meal" ${mine.length ? `data-slip="${s}"` : ''}><button type="button" class="open" data-do="slot" data-s="${s}">${picOf(mine.length ? mine : old)}<span><b>${title}${mine.length ? `<i class="d-${SNACKS.includes(s) ? 'c' : s}"></i>` : ''}</b><small>${mine.length ? contents(mine) : old.length ? 'La veille : ' + contents(old) : 'Rien de noté'}</small>${mine.length ? `<em>${nf(J.total(mine).k)} kcal</em>` : ''}</span></button>${btn('add', ic('plus'), `data-s="${s}" aria-label="Ajouter : ${title}"`, 'add')}</div>`;
    }).join('')}</div>
    <div class="title"><h2>Ma semaine</h2>${btn('review', 'Mon suivi ' + ic('go'), '', 'more', 'toreview')}</div>
    <div class="bento two">
      ${has('gym') ? `<button type="button" class="tile gymtile" data-do="nav" data-to="seance"><h3>Séances</h3><p class="huge"><b>${g.week}</b> / ${g.goal}</p><span class="dots">${Array.from({ length: g.goal }, (_, i) => `<i class="${i < g.week ? 'on' : ''}"></i>`).join('')}</span><small>${g.done ? `${ic('check')} ${esc(g.done)}, fait` : g.next ? 'Prochaine : ' + esc(g.next) : 'Coche ta première séance'}</small></button>` : ''}
      <button type="button" class="tile kgtile" data-do="${last ? 'nav' : 'weigh'}" data-to="suivi"><h3>Poids</h3>${last ? `<b>${nf(last.kg, 1)} kg</b><small>${diff == null ? dayName(last.day) : sign(diff, 1) + ' kg sur 30 jours'}</small>${spark(w.slice(-20))}` : '<small>Note ton poids pour voir la tendance</small>' + ic('kg')}</button>
      ${dish ? `<button type="button" class="tile dishtile" data-do="dish" data-id="${esc(dish.m.id)}">${cover(dish.m)}<span><small>${G ? `Rentre dans tes ${nf(left(t))} kcal restantes` : 'Une idée pour aujourd\'hui'}</small><b>${esc(dish.m.n)}</b><small>${nf(dish.t.k)} kcal · ${nf(dish.t.p)} g de protéines</small></span></button>` : ''}
    </div>`);
}
function spark(w) {
  if (w.length < 2) return '';
  const v = w.map(x => x.kg), lo = Math.min(...v), hi = Math.max(...v), t = w.map(x => J.toDate(x.day).getTime());
  const pt = w.map((x, i) => [4 + (t[i] - t[0]) / (t[t.length - 1] - t[0]) * 112, hi === lo ? 20 : 36 - (x.kg - lo) / (hi - lo) * 32]);
  return `<svg class="spark" viewBox="0 0 120 40" aria-hidden="true"><path pathLength="1" d="${smooth(pt)}"/><circle cx="${pt[pt.length - 1][0]}" cy="${pt[pt.length - 1][1]}" r="4"/></svg>`;
}

// ---------- Journal ----------
const isOpen = s => S.open.has(S.day + s);
// What can be done with a whole meal: at the bottom when it is open, or under the finger when it is pulled to the left.
const mealTools = s => btn('movemeal', `${ic('move')} Déplacer`, `data-s="${s}"`, 'txt') + btn('dropmeal', `${ic('bin')} Supprimer le repas`, `data-s="${s}"`, 'txt danger');
function drawJournal() {
  const list = entriesOf(S.day), t = J.total(list), G = goalOn(S.day);
  const prev = J.shiftDay(S.day, -1), before = entriesOf(prev), loading = S.db && !S.ready.has(S.day), ref = S.day === today() ? 'd\'hier' : 'de la veille';
  put($('journal'), head('Journal alimentaire') +
    `<div class="when">${btn('prev', ic('left'), 'aria-label="Jour précédent"', 'round', 'prev')}<strong id="dayname">${dayName(S.day)}</strong>${btn('next', ic('right'), 'aria-label="Jour suivant"', 'round', 'next')}<label class="round date" aria-label="Choisir une date">${ic('cal')}<input type="date" id="date" value="${S.day}" aria-label="Choisir une date"></label></div>
    ${outingLine(S.day)}<section id="sum"><div><p><b id="kcal">${nf(t.k)}</b> <span id="eaten">${G ? `/ ${nf(G.k)} ` : ''}kcal</span></p>${G ? leftPill(left(t)) : btn('goals', 'Fixer mes objectifs', '', 'pill-s')}</div><p class="soft">${line(t)}</p>
      ${list.length ? btn('detail', `${moreLine(list)} ${ic('right')}`, '', 'more soft', 'detail') : ''}
      ${t.missing ? `<p class="warn">${ic('info')} Total incomplet : ${t.missing > 1 ? t.missing + ' aliments ont' : '1 aliment a'} une valeur inconnue (?).</p>` : ''}</section>
    <div class="tags">${S.day >= today() && S.day <= J.shiftDay(today(), 14) && G && !outingsOn(S.day).length ? btn('outing', `${ic('cal')} Prévoir une sortie`, `data-day="${S.day}"`, 'tag', 'foresee') : ''}${before.length ? btn('copyday', `${ic('copy')} Copier la journée ${ref}`, '', 'tag', 'copy') : ''}${S.day < today() && list.length ? btn('totoday', `${ic('copy')} Copier vers aujourd'hui`, '', 'tag', 'tocopy') : ''}</div>` +
    (loading ? '<p class="soft">Chargement de ta journée…</p>' : '') +
    '<div class="meals">' + slots(S.day).map(([s, title]) => {
      const mine = list.filter(e => J.slotOf(e) === s), st = J.total(mine), old = before.filter(e => J.slotOf(e) === s), on = mine.length && isOpen(s);
      if (!mine.length) return `<section class="meal empty" id="slot-${s}">${picOf(old)}<span><h2>${title}</h2>${old.length ? btn('again', `${ic('again')} Reprendre ${S.day === today() ? 'hier' : 'la veille'} · ${nf(J.total(old).k)} kcal`, `data-s="${s}"`, 'txt', 'again-' + s) : '<small>Rien de noté</small>'}</span>${btn('add', ic('plus'), `data-s="${s}" aria-label="Ajouter : ${title}"`, 'add', 'add-' + s)}</section>`;
      return `<section class="meal full ${on ? 'on' : ''}" id="slot-${s}" data-slip="${s}"><button type="button" class="open" data-do="fold" data-s="${s}" id="fold-${s}" aria-expanded="${!!on}">${picOf(mine)}<span><h2>${title}</h2><small>${contents(mine)}</small></span><b>${nf(st.k)} kcal</b>${ic('right')}</button>` +
        (on ? `<div class="inside"><ul>${mine.map(e => {
          const m = J.macros(e, e.g);
          return `<li>${btn('edit', `${name(e)}<small>${dose(e)} · ${line(m)}${e.r ? ' · ' + range(e) : ''}</small>`, `data-k="${esc(e.key)}"`, '', 'e' + esc(e.key))}<span class="val">${e.r ? '≈ ' : ''}${nf(m.k)}</span>${btn('del', ic('x'), `data-k="${esc(e.key)}" aria-label="Supprimer ${esc(e.n)}"`, 'x')}</li>`;
        }).join('')}</ul><p class="soft">${line(st)}</p><div class="end">${has('cook') ? btn('keep', `${ic('book')} Enregistrer ce repas`, `data-s="${s}"`, 'txt', 'keep-' + s) : '<span></span>'}${btn('add', `${ic('plus')} Ajouter`, `data-s="${s}"`, 'pill small', 'add-' + s)}</div><div class="end low">${mealTools(s)}</div></div>` : '') + '</section>';
    }).join('') + '</div>' + (freeSnack(S.day) ? btn('snack', `${ic('plus')} Ajouter une collation`, '', 'wide', 'snack') : ''));
}

// ---------- Search. Each row points into S.rows ----------
function rows(foods, info) {
  return '<ul class="card">' + foods.map(f => {
    const i = S.rows.push(f) - 1;
    return `<li>${btn('hit', `${pic(f.n)}<span>${name(f)}<small>${info(f)}</small></span>`, `data-i="${i}"`, 'food', 'hit' + i)}` +
      (f.g ? btn('quick', ic('plus'), `data-i="${i}" aria-label="Ajouter ${esc(f.n)}, ${nf(f.g, 1)} g"`, 'add', 'plus' + i) : btn('hit', ic('plus'), `data-i="${i}" aria-label="Choisir le poids de ${esc(f.n)}"`, 'add')) + '</li>';
  }).join('') + '</ul>';
}
const mealRows = list => '<ul class="card">' + list.map(m => `<li>${btn('meal', `${cover(m, 'pic')}<span>${esc(m.n)}<small>${plural(m.items.length, 'aliment')} · ${nf(mealTotal(m).k)} kcal</small></span>`, `data-id="${esc(m.id)}"`, 'food', 'pm' + esc(m.id))}${btn('meal', ic('plus'), `data-id="${esc(m.id)}" aria-label="Ajouter ${esc(m.n)}"`, 'add')}</li>`).join('') + '</ul>';
const START = ['32140', '22000', '36017', '9100', '4008', '13005'];
function drawPick() {
  const t = S.target, q = $('q').value.trim(), withG = f => `${dose(f)} · ${kcal(f)}`, day = t.for === 'day';
  const now = day ? slotOf(t.day, t.slot) : t.for === 'meal' ? S.draft.items : [], recipes = day && has('cook') && S.seg === 'recette';
  put($('pickhead'), `<header class="head col">${btn('done', ic('left'), 'aria-label="Retour"', 'round', 'back')}<h2>${t.for === 'swap' ? 'Remplacer ' + esc(brief(t.old.n)) : t.for === 'meal' ? 'Ajouter un ingrédient' : 'Ajouter un aliment'}</h2>
    ${day ? `<p class="soft">Dans <select id="into" aria-label="Repas">${opts(slotList(t.slot, t.day), t.slot)}</select>${t.day === today() ? '' : ', ' + dayName(t.day).toLowerCase()}</p>` : ''}</header>${day && has('cook') ? seg('seg', [['aliment', 'Aliment'], ['recette', 'Mes repas']], S.seg) : ''}`);
  $('q').placeholder = recipes ? 'Rechercher un repas…' : 'Rechercher un aliment…';
  S.rows = [];
  let h = '';
  const sect = (title, foods, info) => { if (foods.length) h += `<h3>${title}</h3>` + rows(foods, info); };
  if (recipes) {
    const has = m => !q || J.fold(m.n + ' ' + m.items.map(e => e.n).join(' ')).includes(J.fold(q)), mine = S.meals.filter(has), sugg = ideas().filter(has);
    if (mine.length) h += '<h3>Mes repas</h3>' + mealRows(mine);
    if (sugg.length) h += '<h3>Idées</h3>' + mealRows(sugg);
    if (!h) h = '<p class="soft">Aucun repas avec ces mots.</p>';
    put($('found'), h);
    return finish();
  }
  if (!q) {
    const tile = (act, icon, text, id, on) => btn(act, ic(icon) + text, on == null ? '' : `data-v="${id}" aria-pressed="${on}"`, '', id);
    h = (t.for === 'swap' ? '' : btn('say', `${ic('talk')}<span>Écrire ou dicter mon repas<small>60 g d'avoine, 10 g de miel, 200 ml de lait</small></span>${ic('right')}`, '', 'tell', 'say')) + `<div class="ways">${S.photo && t.for !== 'swap' ? tile('photo', 'camera', 'Photo du repas', 'photo') : ''}${tile('scan', 'code', S.photo ? 'Scanner un produit' : 'Code-barres', 'scan')}${tile('only', 'heart', 'Favoris', 'favs', S.only === 'favs')}${tile('only', 'past', 'Historique', 'past', S.only === 'past')}</div>`;
    const recent = J.recents([...S.days.keys()].flatMap(entriesOf), 40).map(fresh), favs = S.favs.map(fresh);
    if (S.only === 'favs') { sect('Favoris', favs, withG); if (!favs.length) h += '<h3>Favoris</h3><p class="soft">Ouvre un aliment et touche le cœur : il restera ici, avec sa quantité.</p>'; }
    else if (S.only === 'past') { sect('Historique', recent, withG); if (!recent.length) h += '<h3>Historique</h3><p class="soft">Les aliments que tu notes arrivent ici.</p>'; }
    else {
      sect('Favoris', favs.slice(0, 5), withG);
      sect('Récents', recent.slice(0, 10), withG);
      if (!favs.length && !recent.length && S.ciqual) sect('Suggestions', START.map(base).filter(Boolean), per100);
    }
  } else {
    const bmax = S.more ? 100 : 25, brand = S.brands.search(q, bmax);
    const base = S.ciqual ? J.search(S.ciqual, q, S.more ? 60 : 6) : [], meals = day && has('cook') ? S.meals.filter(m => J.fold(m.n).includes(J.fold(q))) : [];
    const said = t.for === 'swap' ? [] : J.phrase(q);
    if (said.length > 1 || said.some(x => x.g && /\d/.test(q) && !/^\d{8,14}$/.test(q))) h += btn('say', `${ic('talk')}<span>${said.length > 1 ? `Ajouter ces ${said.length} aliments` : 'Ajouter avec cette quantité'}<small>${esc(said.map(x => x.words).join(', '))}</small></span>${ic('right')}`, '', 'tell', 'say');
    if (meals.length) h += '<h3>Mes repas</h3>' + mealRows(meals);
    const had = J.search(J.recents([...S.days.keys()].flatMap(entriesOf), 1e4).map(e => J.index(fresh(e))), q, 4), not = l => l.filter(f => !had.some(h => h.id === f.id));
    sect('Tu en manges déjà', had, withG);
    const digits = /^\d{8,14}$/.test(q);
    sect('Mes produits', digits ? S.foods.filter(f => f.code === q) : not(J.search(S.foods, q, 20)), per100);
    // Words that only brands match come first by themselves: the basic list is then empty.
    sect('Aliments de base', not(base), per100);
    sect('Marques', not(brand.hits), f => per100(f) + (f.u ? ` · portion ${nf(f.u, 1)}\u00a0g` : ''));
    if (S.loadError) h += '<p class="soft">Une partie des aliments ne s\'est pas chargée. Recharge la page.</p>';
    else if (S.mb < 15 && !S.allBrands) h += `<p class="soft">Les marques se chargent : ${nf(S.mb)} Mo sur 15.</p>`;
    else if (!S.rows.length && digits) h += `<p class="soft">Ce code-barres n'est pas dans la liste.</p>` + btn('new', `${ic('camera')} ${S.photo ? 'Créer le produit en photo' : 'Créer ce produit'}`, '', 'pill create', 'newcode');
    else if (!S.rows.length) h += '<p class="soft">Rien trouvé. Essaie moins de mots, ou recopie l\'étiquette une fois.</p>';
    const put = !S.rows.length && !digits && S.allBrands ? S.brands.fix(q) : '';
    if (put) { h = ''; sect(`Résultats pour « ${esc(put)} »`, S.brands.search(put, 25).hits, per100); }
    if (!S.more && (brand.more || base.length === 6)) h += btn('more', 'Voir plus de résultats', '', 'wide', 'more');
  }
  put($('found'), h + `<h3>Pas dans la liste ?</h3><div class="menu">${btn('new', `${ic('box')}<span>Créer mon produit<small>${S.photo ? 'en photographiant l\'étiquette' : 'avec les valeurs de l\'étiquette'}</small></span>${ic('right')}`, '', '', 'newfood')}${btn('guess', `${ic('pot')}<span>Plat à peu près<small>une sauce dont tu ne connais pas les doses</small></span>${ic('right')}`, '', '', 'newguess')}</div>`);
  finish();
  function finish() { put($('pickfoot'), now.length ? btn('done', `<span id="sofar">${plural(now.length, 'aliment')} · ${nf(J.total(now).k)} kcal</span> Terminé`, '', 'pill', 'done') : ''); }
}

// ---------- Recipes ----------
const CATS = [['m', 'Petit-déj.'], ['d', 'Déjeuner'], ['s', 'Dîner'], ['c', 'Collation']];
const IDEA_CATS = { pancakes: 'mc', omelette: 'ms', tartine: 'mc', saumon: 'ds', avocat: 'dc', betterave: 'dsc' };
// ---------- Placard ----------
// What was eaten, one line per ingredient: a share of a dish cooked ahead counts for its ingredients.
function eatenFrom(day) {
  return [...S.days].filter(([d]) => d >= day).flatMap(([d]) => entriesOf(d).flatMap(e => {
    const m = String(e.id).startsWith('m') && S.meals.find(x => x.id === e.id), whole = m && (Number(m.cooked) || m.items.reduce((s, i) => s + Number(i.g), 0));
    return whole ? m.items.map(i => ({ ...i, g: i.g * e.g / whole, at: e.at, day: d })) : [{ ...e, day: d }];
  }));
}
const stock = () => S.pantry.length ? J.stock(S.pantry, eatenFrom(S.pantry.reduce((a, x) => x.day < a ? x.day : a, '9'))) : [];
const heft = (g, n = '') => { const wet = /^(lait|jus|eau|cola|soda|boisson|biere|vin|huile)\b/.test(J.fold(n)); return g >= 1000 ? nf(g / 1000, 2) + (wet ? ' L' : ' kg') : nf(g) + (wet ? ' ml' : ' g'); };
const LOW = 0.2;
// '≈ 4 oeufs' beside the grams, for what one counts.
const pieces = it => { const p = portionsOf(it).find(p => /^(|pot|tranche|carre)$/.test(p.u)), n = p && Math.round(it.left / p.g); return n ? `≈ ${n} ${unitWord(p.u, it, n)}` : ''; };
function lackLine(m, have) {
  if (!have.length) return '';
  const l = J.lacks(m.items, have);
  return l.length ? l.length < m.items.length ? `<em class="lack">Il manque ${l.length > 2 ? l.length + ' ingrédients' : l.map(n => esc(brief(n).toLowerCase())).join(' et ')}</em>` : '' : `<em class="lack all">${ic('check')} Tu as tout</em>`;
}
function drawStock() {
  const all = stock(), rate = x => x.left / x.full, there = all.filter(x => x.left > 0), byName = (a, b) => a.n.localeCompare(b.n, 'fr'), rest = there.filter(x => rate(x) > LOW).sort(byName), buy = all.filter(x => rate(x) <= LOW).sort(byName);
  const row = x => `<li><button type="button" class="stk" data-do="stockitem" data-id="${esc(x.id)}" id="st-${esc(x.id)}">${pic(x.n)}<span><b>${esc(brief(x.n))}</b>${x.b ? `<small>${esc(x.b)}</small>` : ''}<u><i style="width:${Math.min(100, rate(x) * 100)}%"></i></u></span><span class="left"><b>${heft(x.left, x.n)}</b><small>${pieces(x) || 'sur ' + heft(x.full, x.n)}</small></span></button></li>`;
  const meals = there.length ? allMeals().map(m => ({ m, l: J.lacks(m.items, there) })).filter(x => x.m.items.length && x.l.length <= 1 && x.l.length < x.m.items.length).sort((a, b) => a.l.length - b.l.length).slice(0, 4) : [];
  return btn('shop', `${ic('cart')}<span>Ajouter mes courses<small>${S.photo ? 'en photo, ou en les écrivant' : 'écris ou dicte ce que tu as acheté'}</small></span>${ic('right')}`, '', 'tell', 'shop') +
    (!all.length ? `<div class="blank big">${ic('box')}<p>Ajoute ce que tu viens d\'acheter. Quand tu notes un repas, les quantités baissent toutes seules, et tu vois ce qu\'il te reste.</p></div>` : '') +
    (meals.length ? `<h3>À cuisiner avec ce que tu as</h3><div class="meals">${meals.map(({ m }) => `<article class="meal mine">${btn('dish', `${cover(m, 'pic')}<span><b>${esc(m.n)}</b><small>${lackLine(m, there)}</small></span>`, `data-id="${esc(m.id)}"`, 'open', 'can-' + esc(m.id))}${btn('meal', ic('plus'), `data-id="${esc(m.id)}" aria-label="Ajouter au journal : ${esc(m.n)}"`, 'add')}</article>`).join('')}</div>` : '') +
    (buy.length ? `<h3>À acheter</h3><ul class="card stock">${buy.map(x => `<li class="buy"><button type="button" class="got" data-do="refill" data-id="${esc(x.id)}" id="rf-${esc(x.id)}" aria-label="Acheté : ${esc(x.n)}"></button><button type="button" class="buywhat" data-do="stockitem" data-id="${esc(x.id)}" id="st-${esc(x.id)}"><b>${esc(brief(x.n))}</b><small>${x.left > 0 ? `Il en reste ${heft(x.left, x.n)}` : 'Fini'}</small></button><span>${heft(x.full, x.n)}</span></li>`).join('')}</ul><p class="fine">Coche ce que tu viens d'acheter.</p>` : '') +
    (rest.length ? `<h3>Il te reste</h3><ul class="card stock">${rest.map(row).join('')}</ul><p class="fine">Un chiffre est faux ? Touche l'aliment pour le corriger.</p>` : '');
}
// Writes several items at once; one tap puts the former ones back. body null: taken away.
async function savePantry(list, label) {
  const old = list.map(({ id }) => { const x = S.pantry.find(p => p.id === id); if (!x) return { id, body: null }; const { id: _, ...body } = x; return { id, body }; });
  const write = l => Promise.all(l.map(x => saveDoc('pantry', x.id, x.body))).then(r => r.every(Boolean));
  if (await write(list)) toast(label, () => write(old));
}
const shelfItem = (f, g, full) => ({ ...pick(f), g, full: Math.max(full, g), at: Date.now(), day: today(), kind: f.kind || J.kind(f) || null });
const catOf = m => m.cat || (m.idea ? IDEA_CATS[m.img] || 'ds' : '');
const ideas = () => RECIPES.filter(r => !S.hidden.includes(r.id));
const allMeals = () => [...S.meals, ...ideas()];
const loved = id => S.loved.includes(id);
const heartOf = m => btn('love', ic('heart'), `data-id="${esc(m.id)}" aria-pressed="${loved(m.id)}" aria-label="Favori : ${esc(m.n)}"`, 'heart');
const SORTS = [['', 'Par nom'], ['p', 'Les plus riches en protéines'], ['k', 'Les moins caloriques'], ['fit', 'Seulement ce qui rentre dans mes calories restantes']];
// Two shelves: what the person saved, as a list to act on, and the ideas of the page, as pictures to look through.
function drawMeals() {
  const q = J.fold(S.find), rest = left(J.total(entriesOf(today())), today()), mine = S.shelf !== 'ideas', all = mine ? S.meals : ideas();
  const keep = m => (!q || J.fold(m.n + ' ' + m.items.map(e => e.n).join(' ')).includes(q)) && (S.cat === '' || (S.cat === 'fav' ? loved(m.id) : catOf(m).includes(S.cat)));
  let list = all.filter(keep).map(m => ({ m, t: mealTotal(m) }));
  if (S.sort === 'p') list.sort((a, b) => b.t.p - a.t.p);
  if (S.sort === 'k') list.sort((a, b) => a.t.k - b.t.k);
  if (S.sort === 'fit') list = list.filter(x => rest == null || x.t.k <= rest);
  const id = m => `data-id="${esc(m.id)}"`, dots = m => btn('mealmenu', ic('dots'), `${id(m)} aria-label="Options : ${esc(m.n)}"`, 'dots');
  const row = ({ m, t }) => `<article class="meal mine" data-hold="${esc(m.id)}" data-swipe="${esc(m.id)}">${btn('dish', `${cover(m, 'pic')}<span><b>${esc(m.n)}</b><small>${nf(t.k)} kcal · ${nf(t.p)} g de protéines${lackLine(m, have)}</small></span>`, id(m), 'open', 'dish-' + esc(m.id))}${dots(m)}${btn('meal', ic('plus'), `${id(m)} aria-label="Ajouter au journal : ${esc(m.n)}"`, 'add')}</article>`;
  const card = ({ m, t }) => `<article class="dish" data-hold="${esc(m.id)}">${btn('dish', `${cover(m)}<b>${esc(m.n)}</b><small>${nf(t.k)} kcal · ${nf(t.p)} g prot.${lackLine(m, have)}</small>`, id(m), '', 'dish-' + esc(m.id))}<div>${dots(m)}${heartOf(m)}</div></article>`;
  // The search field stays in place while its results change.
  if (!$('find')) { $('repas').innerHTML = head('Mes repas') + `<div id="shelves"></div><div class="finder" id="finder"><label class="search">${ic('search')}<input id="find" type="search" autocomplete="off" placeholder="Rechercher un repas…" aria-label="Rechercher un repas"></label>${btn('sort', ic('sort'), 'aria-label="Trier les repas"', 'round', 'sort')}</div><div id="dishes"></div>${btn('build', `${ic('plus')} Créer un repas`, '', 'pill create', 'build')}`; $('find').value = S.find; }
  put($('shelves'), seg('shelf', [['mine', 'Enregistrés' + (S.meals.length ? ` (${S.meals.length})` : '')], ['ideas', 'Idées'], ['stock', 'Mes courses']], S.shelf) + (S.shelf === 'stock' ? '' : `<p class="soft note">${mine ? 'Enregistre un repas une fois, puis ajoute-le à ta journée avec +.' : 'Des repas tout prêts pour t\'inspirer. Ouvre-en un pour l\'ajouter ou le copier.'}</p>`));
  if (S.shelf === 'stock') { $('finder').hidden = $('build').hidden = true; put($('dishes'), drawStock()); return; }
  const have = stock();
  // A short list needs no search.
  const tools = all.length > 5 || S.find || S.cat || S.sort;
  $('finder').hidden = !tools; $('build').hidden = !mine;
  $('sort').setAttribute('aria-pressed', !!S.sort);
  const loading = mine && S.db && !S.mealsReady;
  put($('dishes'), (tools ? `<div class="tags">${[['', 'Tous'], ['fav', 'Favoris'], ...CATS].map(([k, n]) => btn('cat', n, `data-v="${k}" aria-pressed="${S.cat === k}"`, 'tag', 'cat-' + k)).join('')}</div>` : '<div class="gap"></div>') +
    (S.sort === 'fit' ? `<p class="soft note">${rest == null ? 'Fixe tes objectifs pour utiliser ce tri.' : `Il te reste ${nf(rest)} kcal aujourd'hui.`}</p>` : '') +
    (list.length ? mine ? `<div class="meals">${list.map(row).join('')}</div><p class="fine">Glisse un repas vers la gauche pour le supprimer. Reste appuyé, ou touche ⋯, pour toutes les options.</p>` : `<div class="dishes">${list.map(card).join('')}</div>`
      : loading ? '<p class="soft">Chargement…</p>'
      : mine && !S.meals.length ? `<div class="blank big">${ic('food')}<p>Aucun repas enregistré. Crée ton premier, par exemple ton poulet riz du midi.</p></div>`
      : `<p class="blank">${S.cat === 'fav' ? 'Touche le cœur d\'un repas pour le garder ici.' : S.find ? 'Aucun repas avec ces mots.' : S.sort === 'fit' ? 'Aucun repas ne rentre dans ce qu\'il te reste.' : 'Aucun repas ici pour le moment.'}</p>`) +
    (!mine && S.hidden.length ? btn('unhide', `${ic('again')} Remettre ${S.hidden.length > 1 ? `les ${S.hidden.length} idées supprimées` : 'l\'idée supprimée'}`, '', 'wide', 'unhide') : ''));
}
// Takes a saved meal away, or an idea out of the list. One tap brings it back.
async function dropMeal(id) {
  const m = allMeals().find(x => x.id === id);
  if (!m) return;
  if (m.idea) { if (await saveTaste({ hidden: [...S.hidden, id] })) toast('Idée supprimée', () => saveTaste({ hidden: S.hidden.filter(x => x !== id) })); return; }
  const { id: _, ...body } = m;
  if (await saveDoc('meals', id, null)) toast(m.n + ' supprimé', () => saveDoc('meals', id, body));
}
// Favourites and hidden ideas share one document. Shown at once, withdrawn if saving fails.
async function saveTaste(next) {
  const old = { loved: S.loved, hidden: S.hidden };
  Object.assign(S, next); render();
  if (await saveDoc('profile', 'recipes', { fav: S.loved, hide: S.hidden })) return true;
  Object.assign(S, old); render(); return false;
}
function drawDish() {
  const m = allMeals().find(x => x.id === S.dish);
  if (!m) { if (!S.db || S.mealsReady) return show('repas'); return put($('recette'), '<p class="soft">Chargement…</p>'); }
  const t = mealTotal(m), lib = m.img && libPhoto(m.img), max = Math.max(...m.items.map(e => J.macros(e, e.g).k || 0), 1), items = m.items.map(fresh);
  put($('recette'), `<div class="hero">${cover(m)}${btn('leave', ic('left'), 'aria-label="Retour"', 'round', 'back')}${heartOf(m)}</div>
    <div class="sheet"><h2>${esc(m.n)}</h2><p class="soft">${plural(m.items.length, 'ingrédient')}${catOf(m) ? ' · ' + CATS.filter(c => catOf(m).includes(c[0])).map(c => c[1]).join(', ') : ''}</p>
    <div class="facts"><div><b>${nf(t.k)}</b><small>kcal</small></div>${MACROS.map(([k, n]) => `<div class="m-${k}"><b>${nf(t[k])} g</b><small><i></i>${n}</small></div>`).join('')}</div>
    <p class="soft note" id="dishmore">${moreLine(m.items)}</p>
    <h3>Ingrédients</h3><ul class="parts">${items.map(e => `<li>${pic(e.n)}<span>${name(e)}<u><i style="width:${(J.macros(e, e.g).k || 0) / max * 100}%"></i></u></span><b>${dose(e)}<small>${kcal(e)}</small></b></li>`).join('')}</ul>
    ${m.cooked ? `<p class="soft">Plat cuit : ${nf(m.cooked)} g, soit ${nf(mealFood(m).k)} kcal pour 100 g.</p>` : ''}
    ${m.steps && m.steps.length ? `<h3>Préparation</h3><ol class="steps">${m.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
    ${lib ? `<p class="fine">Photo : <a href="${esc(lib.src)}" target="_blank" rel="noopener">${esc(lib.by)}</a>, CC BY 2.0, recadrée.</p>` : ''}
    ${btn('dropdish', `${ic('bin')} Supprimer ${m.idea ? 'cette idée' : 'ce repas'}`, `data-id="${esc(m.id)}"`, 'txt danger', 'dropdish')}</div>
    <div class="bar">${btn('editmeal', ic(m.idea ? 'book' : 'edit'), `data-id="${esc(m.id)}" aria-label="${m.idea ? 'Copier dans mes repas et modifier' : 'Modifier'}"`, 'round', 'editdish')}${btn('meal', 'Ajouter au journal', `data-id="${esc(m.id)}"`, 'pill', 'use')}</div>`);
}

// The builder and the forms keep what is typed, so snapshots never redraw them.
function drawBuilder() {
  const d = S.draft;
  $('creer').innerHTML = `<header class="head col">${btn('quitbuild', ic('left'), 'aria-label="Fermer sans enregistrer"', 'round', 'back')}<h2>${d.id ? 'Modifier le repas' : 'Créer un repas'}</h2></header>
    <div class="shape"><button type="button" data-do="cover" id="coverbtn" aria-label="Choisir la photo">${cover(d)}<span>${ic('camera')}</span></button><label>Nom<input id="mn" maxlength="80" autocomplete="off" placeholder="Poulet riz" value="${esc(d.n)}"></label></div>
    <div class="tags" role="group" aria-label="Moment">${CATS.map(([k, n]) => btn('dcat', n, `data-v="${k}" aria-pressed="${(d.cat || '').includes(k)}"`, 'tag')).join('')}</div>
    <h3>Ingrédients</h3>${d.items.length ? '<div class="card">' + d.items.map((e, i) => `<div class="ing">${pic(e.n)}<span><button type="button" class="itm" data-do="portion" data-i="${i}" id="it${i}">${name(e)}<small id="ip${i}"></small></button><u><i id="ib${i}"></i></u></span><label class="gin"><input id="ig${i}" data-i="${i}" inputmode="decimal" autocomplete="off" aria-label="Grammes de ${esc(e.n)}" value="${esc(fr(e.g))}">g</label>${btn('dropitem', ic('x'), `data-i="${i}" aria-label="Retirer ${esc(e.n)}"`, 'x')}</div>`).join('') + '</div>' : ''}
    ${btn('additem', `${ic('plus')} Ajouter un ingrédient`, '', 'wide', 'additem')}
    <label>Poids total une fois cuit, en grammes${d.from ? '' : ' (facultatif)'}<input id="cooked" inputmode="decimal" autocomplete="off" value="${esc(fr(d.cooked))}"></label>
    <p class="fine">Utile si tu cuisines pour plusieurs jours : pèse le plat cuit, puis note seulement ce que tu manges.</p>
    <label>Préparation, une étape par ligne (facultatif)<textarea id="msteps" rows="3" maxlength="2000">${esc((d.steps || []).join('\n'))}</textarea></label>
    ${d.id ? btn('delmeal', `${ic('bin')} Supprimer ce repas`, '', 'txt danger', 'delmeal') : ''}
    <p class="err" id="merr" role="alert"></p><div class="bar total"><p id="mtot"></p>${btn('savemeal', 'Enregistrer', '', 'pill', 'savemeal')}</div>`;
  const sync = () => {
    d.n = $('mn').value; d.cooked = $('cooked').value; d.steps = $('msteps').value.split('\n').map(s => s.trim()).filter(Boolean);
    d.items.forEach((e, i) => { e.g = $('ig' + i).value; });
    const parts = d.items.map(e => ({ ...e, g: J.num(e.g) || 0 })), t = J.total(parts);
    parts.forEach((e, i) => { $('ib' + i).style.width = share(J.macros(e, e.g).k || 0, t.k) + '%'; const p = poOf(e); $('ip' + i).textContent = p ? `${nf(p.n, 2)} ${unitWord(p.u, e, p.n)}` : J.portions(e).length ? 'choisir une portion' : ''; });
    $('mtot').innerHTML = `<b>${nf(t.k)} kcal</b>${line(t)}`;
  };
  $('creer').oninput = sync; sync();
}
function saveMeal() {
  const d = S.draft, n = d.n.trim(), err = t => { $('merr').textContent = t; $('merr').scrollIntoView({ block: 'center' }); };
  if (!n) return err('Donne un nom au repas.');
  if (!d.items.length) return err('Ajoute au moins un ingrédient.');
  const items = d.items.map(e => ({ ...e, g: weight(e.g) }));
  if (items.some(e => !e.g)) return err(badG);
  const cooked = String(d.cooked || '').trim() ? weight(d.cooked, 20000) : null;
  if (d.from && !cooked) return err('Pèse aussi le plat une fois cuit : sans ce poids, je ne peux pas calculer ta part.');
  if (cooked === undefined) return err('Le poids cuit doit être un nombre de grammes, ou rester vide.');
  const body = { n, items: items.map(e => pick(e, e.g)) };
  if (cooked) body.cooked = cooked;
  if (d.img) body.img = d.img;
  if (d.cat) body.cat = d.cat;
  if (d.steps && d.steps.length) body.steps = d.steps;
  S.draft = null; S.cat = S.find = S.sort = ''; S.shelf = 'mine'; show('repas');
  saveDoc('meals', d.id || uid('m'), body).then(ok => {
    if (!ok) return;
    toast('« ' + n + ' » enregistrée');
    if (d.from) saveDoc('foods', d.from, null); // the real recipe replaces the estimate
  });
}

// ---------- Follow-up ----------
const SPANS = [[7, '7 j'], [30, '30 j'], [90, '90 j'], [0, 'Total']];
const sign = (x, d = 0) => (x > 0 ? '+' : x < 0 ? '−' : '') + nf(Math.abs(x), d);
const upkeepNow = () => { const b = S.goals && S.goals.body; if (!b) return null; const l = J.learn({ ...b, kg: lastKg() }, S.weights, week(), today()); return { k: l.real || J.upkeep({ ...b, kg: lastKg() }), real: !!l.real }; };
function firstDay() { const all = [...S.days].filter(([, e]) => e && Object.values(e).some(Boolean)).map(x => x[0]).sort(); return all[0] || today(); }
const spanDays = () => S.span || Math.max(7, Math.round((J.toDate(today()) - J.toDate(firstDay())) / 864e5) + 1);
// Bars to tap. Over 30 days, one bar is the average of a week.
function groups(list) {
  if (list.length <= 31) return list.map(d => ({ ...d, id: d.day, title: cap(when(d.day, { weekday: 'long', day: 'numeric', month: 'long' })) }));
  const out = new Map();
  for (const d of list) { const m = J.monday(d.day); if (!out.has(m)) out.set(m, []); out.get(m).push(d); }
  return [...out].map(([m, l]) => ({ ...J.average(l), n: l.filter(d => d.n).length, id: m, week: true, title: 'Semaine du ' + when(m, { day: 'numeric', month: 'long' }) }));
}
function bars(list) {
  const G = S.goals, all = groups(list), top = Math.max(1, G ? G.k * 1.12 : 0, ...all.map(d => d.k)) * 1.04, on = all.find(d => d.id === S.bar) || [...all].reverse().find(d => d.n);
  const tick = (d, i) => all.length <= 7 ? LETTERS[(J.toDate(d.id).getDay() + 6) % 7] : i % Math.ceil(all.length / 6) === 0 ? when(d.id, { day: 'numeric', month: 'numeric' }) : '';
  return `<div class="bars ${all.length > 7 ? 'many' : ''}"><div class="plot">${G ? `<div class="aim" style="bottom:${G.k / top * 100}%"><span>${nf(G.k)}</span></div>` : ''}${all.map(d =>
    btn('bar', d.n ? `<i style="height:${d.k / top * 100}%"></i>` : '<i class="none"></i>', `data-v="${d.id}" aria-pressed="${on === d}" aria-label="${d.title} : ${d.n ? nf(d.k) + ' kcal' : 'rien de noté'}"`)).join('')}</div>
    <div class="ticks-x" aria-hidden="true">${all.map((d, i) => `<small class="${on === d ? 'on' : ''}">${tick(d, i)}</small>`).join('')}</div></div>
    ${on ? `<div class="picked"><p><b>${on.title}</b><br><span class="soft">${on.n ? `${on.week ? 'Moyenne : ' : ''}${nf(on.k)} kcal · ${line(on)}` : 'Rien de noté'}</span></p>${on.week ? '' : btn('open', 'Ouvrir', `data-day="${on.id}"`, 'txt', 'openday')}</div>` : ''}`;
}
const stat = (icon, title, value, sub = '') => `<div class="stat">${icon ? ic(icon) : ''}<p><small>${title}</small><b>${value}</b>${sub && `<small>${sub}</small>`}</p></div>`;
// Two questions, one view each: what do I eat on average, and where is my weight going? The day itself is on the home page.
function drawProgress() {
  const n = spanDays(), eats = has('food') && S.tab !== 'poids', label = S.span ? `sur ${S.span} jours` : 'depuis le début';
  const periods = seg('span', SPANS.map(([k, t]) => [String(k), eats && k === 7 ? 'Semaine' : t]), String(S.span));
  let h = has('food') ? head('Mon suivi') + seg('tab', [['repas', 'Alimentation'], ['poids', 'Poids']], eats ? 'repas' : 'poids') : head('Mon poids');
  if (eats) h += periods + drawAverage(n);
  else {
    const all = S.weights, w = S.span ? all.filter(x => x.day >= J.shiftDay(today(), -S.span)) : all, last = all[all.length - 1], diff = w.length > 1 ? w[w.length - 1].kg - w[0].kg : null;
    const m = upkeepNow(), eaten = J.average(totals(Array.from({ length: Math.min(n, 90) }, (_, i) => J.shiftDay(today(), -1 - i))));
    h += (last ? `<div class="top"><div><p class="huge"><b>${nf(last.kg, 1)}</b> kg</p><p class="soft">${last.day === today() ? 'Pesé aujourd\'hui' : 'Pesé le ' + when(last.day, { day: 'numeric', month: 'long' })}</p></div>${diff == null ? '' : `<span class="pill-s">${ic(diff > 0 ? 'up' : diff < 0 ? 'dn' : 'right')}${sign(diff, 1)} kg ${label}</span>`}</div>` : `<div class="blank big">${ic('kg')}<p>Note ton poids de temps en temps pour voir la tendance.</p></div>`) +
      (w.length > 1 ? '<div class="chart"><svg id="curve" tabindex="0" role="img" aria-label="Courbe de mon poids, liste des pesées plus bas"></svg></div>' : last ? '<p class="soft note">La courbe apparaît à partir de deux pesées sur la période.</p>' : '') + periods +
      (m && has('food') ? `<div class="stats">${stat('flame', m.real ? 'Maintien mesuré' : 'Maintien estimé', nf(Math.round(m.k / 10) * 10) + ' kcal/j')}${stat('bolt', eaten.days && eaten.k < m.k ? 'Déficit moyen' : 'Surplus moyen', eaten.days ? sign(Math.round((eaten.k - m.k) / 10) * 10) + ' kcal/j' : '–', eaten.days ? plural(eaten.days, 'jour') + ' noté' + (eaten.days > 1 ? 's' : '') : 'aucun jour noté')}</div>` : '') +
      btn('weigh', `${ic('plus')} Noter mon poids`, '', 'pill', 'weigh') + (has('food') ? spending() : '') +
      (last ? '<h3>Mes pesées</h3><ul class="card">' + all.slice(-8).reverse().map(x => `<li>${btn('weigh', cap(dayName(x.day)), `data-day="${x.day}"`)}<span class="val">${nf(x.kg, 1)} kg</span></li>`).join('') + '</ul>' : '');
  }
  put($('suivi'), h);
  drawCurve();
}
function drawAverage(n) {
  const G = S.goals, from = J.monday(S.week || today()), days = weekOf(from), list = S.span === 7 ? totals(days) : span(n), last = from === J.monday(today());
  // Today is not finished: it stays out of the average as soon as there is another day.
  const past = list.filter(d => d.n && d.day < today()), a = J.average(past.length ? past : list), same = days[0].slice(0, 7) === days[6].slice(0, 7);
  const when7 = S.span === 7 ? `<div class="when">${btn('week', ic('left'), 'data-n="-7" aria-label="Semaine précédente"', 'round', 'pw')}<strong>${when(days[0], same ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${when(days[6], { day: 'numeric', month: 'long' })}</strong>${btn('week', ic('right'), `data-n="7" aria-label="Semaine suivante" ${last ? 'disabled' : ''}`, 'round', 'nw')}</div>` : '';
  if (!a.days) return when7 + `<div class="blank big">${ic('bars')}<p>Rien de noté sur cette période. Tes moyennes apparaîtront ici.</p></div>` + (last || S.span !== 7 ? btn('add', `${ic('plus')} Noter un repas`, `data-s="${nowSlot()}"`, 'pill', 'firstmeal') : '');
  const gap = G ? Math.round(a.k - G.k) : 0;
  return when7 + `<div class="top"><div><p class="huge"><b id="avg">${nf(a.k)}</b> kcal par jour</p><p class="soft">En moyenne, sur ${plural(a.days, 'jour')} noté${a.days > 1 ? 's' : ''}${past.length && list.some(d => d.n && d.day === today()) ? ', sans aujourd\'hui' : ''}.</p></div></div>` + bars(list) +
    `<h3>${G ? 'Par jour, face à tes objectifs' : 'Par jour'}</h3><div class="card pad">${MACROS.map(([m, t]) => `<div class="versus m-${m}"><p><b>${t}</b><span>${nf(a[m])}${G ? ' / ' + nf(G[m]) : ''} g</span></p>${G ? `<u><i style="width:${share(a[m], G[m])}%"></i></u>` : ''}</div>`).join('')}</div>` + moreCard((past.length ? past : list.filter(d => d.n)).map(d => d.day)) +
    `<section class="say">${ic('spark')}<div><h3>En clair</h3><p>${analysis(past, a, gap)}</p></div></section>`;
}
// Fibre, sugars and salt over days, next to their marks. One day: the sheet of the journal.
function moreRows(days) {
  const all = days.flatMap(entriesOf).map(full), t = J.more(all), n = days.length;
  return MORE.map(([m, name, mark, text, d]) => {
    const x = { v: t[m].v / n, no: t[m].no }, top = [...all].sort((a, b) => (b[m] || 0) * b.g - (a[m] || 0) * a.g)[0], most = top && top[m] ? top[m] * top.g / 100 : 0;
    return `<div class="versus"><p><b>${name}</b><span>${amount(x, all.length, d)} · repère ${text}</span></p><u><i style="width:${share(x.v, mark)}%"></i></u>${n === 1 && most > 0.05 ? `<small>Surtout : ${esc(brief(top.n))}, ${nf(most, 1)} g${t[m].no ? ` · ${plural(t[m].no, 'aliment')} sans valeur` : ''}</small>` : t[m].no ? `<small>${t[m].no} ${t[m].no > 1 ? 'aliments' : 'aliment'} sur ${all.length} sans valeur</small>` : ''}</div>`;
  }).join('');
}
const MARKS = 'Repères pour un adulte. Les sucres du lait sont comptés ici, alors que le repère ne les compte pas. Le sel que tu ajoutes en cuisine ne compte que si tu le notes.';
const moreCard = days => `<h3>Fibres, sucres et sel</h3><div class="card pad" id="more3">${moreRows(days)}<p class="fine">${MARKS}</p></div>`;
// What the period says, in plain numbers. on: its finished days, a: their average, gap: kcal from the goal.
function analysis(on, a, gap) {
  const G = S.goals;
  if (!on.length) return 'Pas encore de journée complète ici. L\'analyse arrive demain.';
  if (!G) return 'Fixe tes objectifs pour savoir où tu en es.';
  const near = on.filter(d => Math.abs(d.k - G.k) <= G.k * 0.1).length, p = Math.round(a.p - G.p);
  return `${Math.abs(gap) < G.k * 0.03 ? 'Tu es sur ton objectif de calories.' : `Tu manges ${nf(Math.abs(gap))} kcal ${gap < 0 ? 'de moins' : 'de plus'} que ton objectif par jour.`} ${near || 'Aucune'} ${near > 1 ? 'journées' : 'journée'} sur ${on.length} ${near > 1 ? 'en sont' : 'en est'} à moins de 10 %. ` +
    (p < -5 ? `Il te manque ${nf(-p)} g de protéines par jour, soit environ ${nf(-p / 0.234)} g de poulet cru.` : 'Tes protéines sont au niveau.') + (on.length < 3 ? ' Avec si peu de jours notés, c\'est à prendre avec prudence.' : '');
}
const drawCurve = () => curve($('curve'), S.weights.filter(x => !S.span || x.day >= J.shiftDay(today(), -S.span)).slice(-400).map(x => ({ day: x.day, v: x.kg })), 'kg');
// A line through the points that never goes past them.
function smooth(p) {
  let d = 'M' + p[0].map(x => x.toFixed(1));
  const s = p.slice(1).map((b, i) => (b[1] - p[i][1]) / (b[0] - p[i][0] || 1)), m = p.map((_, i) => !i ? s[0] : i === p.length - 1 ? s[i - 1] : s[i - 1] * s[i] <= 0 ? 0 : 2 * s[i - 1] * s[i] / (s[i - 1] + s[i]));
  for (let i = 1; i < p.length; i++) { const h = (p[i][0] - p[i - 1][0]) / 3; d += `C${[p[i - 1][0] + h, p[i - 1][1] + m[i - 1] * h, p[i][0] - h, p[i][1] - m[i] * h, ...p[i]].map(x => x.toFixed(1))}`; }
  return d;
}
// w: at least two points {day, v}, by day. A finger or the arrow keys move along the line.
function curve(svg, w, unit) {
  if (!svg || !svg.clientWidth || w.length < 2) return;
  const all = w.map(x => x.v), W = svg.clientWidth, H = svg.clientHeight, x0 = 38, x1 = W - 10, y0 = 34, y1 = H - 30;
  const raw = Math.max((Math.max(...all) - Math.min(...all)) / 4, unit === 'kg' && Math.max(...all) > 30 ? 0.5 : 0.25), unit10 = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(x => x * unit10).find(x => x >= raw);
  const lo = Math.floor(Math.min(...all) / step) * step, hi = Math.max(lo + step, Math.ceil(Math.max(...all) / step) * step), t = w.map(x => J.toDate(x.day).getTime());
  const X = i => x0 + (t[i] - t[0]) / (t[t.length - 1] - t[0]) * (x1 - x0), Y = v => y0 + (hi - v) / (hi - lo) * (y1 - y0), p = w.map((x, i) => [X(i), Y(x.v)]);
  const date = i => when(w[i].day, { day: 'numeric', month: 'short' }), rows = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step), end = p.length - 1, mid = t.reduce((b, x, i) => Math.abs(x - (t[0] + t[end]) / 2) < Math.abs(t[b] - (t[0] + t[end]) / 2) ? i : b, 0);
  put(svg, rows.map(v => `<line x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}"/><text x="0" y="${Y(v) + 4}">${nf(v, 2)}</text>`).join('') +
    `<path class="area" d="${smooth(p)}L${x1},${y1}L${x0},${y1}Z"/><path class="stroke" pathLength="1" d="${smooth(p)}"/>` +
    `<text x="${x0}" y="${H - 6}">${date(0)}</text>${X(mid) > x0 + 70 && X(mid) < x1 - 70 ? `<text x="${X(mid)}" y="${H - 6}" text-anchor="middle">${date(mid)}</text>` : ''}<text x="${x1}" y="${H - 6}" text-anchor="end">${date(end)}</text>
    <g class="cursor"><line y1="${y0}" y2="${y1}"/><circle r="6"/><text class="tip" y="16"></text></g>`);
  const g = svg.querySelector('.cursor'), tip = g.querySelector('.tip');
  let at = end;
  const to = (i, quiet) => {
    at = i; const [x, y] = p[i];
    g.querySelector('line').setAttribute('x1', x); g.querySelector('line').setAttribute('x2', x); g.querySelector('line').style.opacity = quiet ? 0 : 1;
    g.querySelector('circle').setAttribute('cx', x); g.querySelector('circle').setAttribute('cy', y);
    tip.textContent = quiet ? '' : `${date(i)} : ${nf(w[i].v, 2)} ${unit}`; tip.setAttribute('x', Math.max(x0 + 60, Math.min(x1 - 60, x))); tip.setAttribute('text-anchor', 'middle');
  };
  to(end, true);
  svg.onpointerdown = svg.onpointermove = ev => { if (ev.type === 'pointermove' && ev.pointerType !== 'mouse' && !ev.buttons) return; const x = ev.clientX - svg.getBoundingClientRect().left; to(p.reduce((b, q, i) => Math.abs(q[0] - x) < Math.abs(p[b][0] - x) ? i : b, 0)); };
  svg.onpointerleave = () => to(end, true);
  svg.onkeydown = ev => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d) { ev.preventDefault(); to(Math.max(0, Math.min(end, at + d))); } };
}

// ---------- Goals and profile ----------
const opts = (list, v) => list.map(([x, t]) => `<option value="${x}" ${String(x) === String(v) ? 'selected' : ''}>${t}</option>`).join('');
// Profiles saved by an earlier version hold aim (-0.15, 0, 0.1) in place of pace.
const paceOf = b => (b.pace === 0.125 ? 0.1 : b.pace) ?? (b.aim < 0 ? -0.5 : b.aim > 0 ? 0.25 : 0);
const PACES = [[-0.75, 'Perdre 750 g par semaine'], [-0.5, 'Perdre 500 g par semaine'], [-0.25, 'Perdre 250 g par semaine'], [0, 'Garder mon poids'], [0.1, 'Prendre 100 g par semaine'], [0.25, 'Prendre 250 g par semaine'], [0.5, 'Prendre 500 g par semaine']];
// What k kcal a day does to the weight, in words. Rounded: it is an estimate.
function effect(b, k) {
  const g = Math.round(J.weekly(b, k) / 50) * 50;
  return Math.abs(g) < 100 ? 'poids à peu près stable' : `environ ${nf(Math.abs(g))} g ${g < 0 ? 'perdus' : 'pris'} par semaine`;
}
// The saved profile. Before it had its own document, it was kept with the goals.
const profile = () => S.me || (S.goals && S.goals.body) || null;
const lastKg = () => { const w = S.weights[S.weights.length - 1], me = profile(); return w && !(me && me.at > w.day) ? w.kg : me ? me.kg : w && w.kg; };
const week = () => Array.from({ length: 29 }, (_, i) => { const day = J.shiftDay(today(), -i), e = entriesOf(day); return { day, ...J.total(e), n: e.length }; });
// New targets when the weight moved by 1 kg or the real expenditure is off by 50 kcal or more, or null.
function review() {
  const G = S.goals, t = today();
  if (!G || !G.body || (G.asked && G.asked > J.shiftDay(t, -7))) return null;
  const was = { ...G.body, pace: paceOf(G.body) }, b = { ...was }, why = [];
  const kg = J.steady(S.weights, G.at);
  if (kg && Math.abs(kg - was.kg) >= 1) { b.kg = kg; why.push(`Ton poids est passé de ${nf(was.kg, 1)} à ${nf(kg, 1)} kg.`); }
  const l = !G.at || G.at <= J.shiftDay(t, -7) ? J.learn(b, S.weights, week(), t) : {};
  if (l.real) {
    const fix = Math.max((was.fix || 0) - 250, Math.min((was.fix || 0) + 250, l.fix));
    if (Math.abs(fix - (was.fix || 0)) >= 50) { b.fix = fix; why.push(`Tu manges ${nf(l.eaten)} kcal par jour en moyenne et ton poids ${Math.abs(l.week) < 50 ? 'est stable' : `${l.week < 0 ? 'baisse' : 'monte'} d'environ ${nf(Math.abs(Math.round(l.week / 10) * 10))} g par semaine`} : tu dépenses ${fix > (was.fix || 0) ? 'plus' : 'moins'} que ce que je pensais. Je corrige de ${nf(Math.abs(fix - (was.fix || 0)))} kcal, par prudence, et je revérifie dans une semaine.`); }
  }
  if (!why.length) return null;
  if (b.pace < 0 && thin(b)) { b.pace = 0; why.push('Ton poids devient bas pour ta taille, donc je vise de le garder.'); }
  const g = J.move(G, was, b);
  return ['k', 'p', 'c', 'f'].some(m => g[m] !== G[m]) ? { g, b, why } : null;
}
function proposal() {
  const r = review();
  return r ? `<section id="review"><h3>Nouveaux objectifs proposés</h3><p>${r.why.join(' ')}</p>
    <p class="tot">${nf(S.goals.k)} → ${nf(r.g.k)} kcal<small>${line(r.g)}</small></p><div class="end">${btn('keepgoals', 'Garder les miens', '', 'txt', 'keepgoals')}${btn('apply', 'Appliquer', '', 'pill small', 'apply')}</div></section>` : '';
}
function spending() {
  const me = S.goals && S.goals.body;
  if (!me) return '';
  const l = J.learn({ ...me, kg: lastKg() }, S.weights, week(), today());
  return '<section class="card pad"><h3>Ma dépense réelle</h3>' + (l.real ? `<p class="huge"><b>${nf(Math.round(l.real / 10) * 10)} kcal</b> par jour, environ</p><p class="soft">Calculée avec ${l.weighings} pesées et ${l.days} jours notés sur les 4 dernières semaines. Je te propose d'ajuster tes objectifs au plus une fois par semaine.</p>`
    : `<p class="soft" id="need">Je la calcule avec ce que tu manges et ton poids, puis je te propose d'ajuster tes objectifs. Il me faut 4 pesées sur au moins 14 jours, et 10 jours bien notés entre la première et la dernière. Pour l'instant : ${plural(l.weighings, 'pesée')} sur ${plural(l.span, 'jour')}, ${plural(l.days, 'jour')} noté${l.days > 1 ? 's' : ''}.</p>`) + '</section>';
}
const ACTS = [[1.2, 'Presque pas de sport'], [1.375, '1 à 3 séances par semaine'], [1.55, '3 à 5 séances par semaine'], [1.725, '6 séances ou plus par semaine']];
const aimName = p => p < 0 ? 'Perte de poids' : p > 0 ? 'Prise de masse' : 'Maintien';
// What these calories really do, even when they were typed by hand.
const paceText = (b, k) => { const g = Math.round(J.weekly(b, k) / 50) * 50; return Math.abs(g) < 100 ? 'Poids à peu près stable' : `${sign(g)} g / semaine`; };
function drawGoals() {
  const G = S.goals || {}, me = profile(), tab = S.aim;
  S.typed = false;
  $('objectifs').oninput = null;
  const top = head('Mes objectifs', { back: 'profil' }) + seg('aim', [['actuel', 'Actuel'], ['modifier', 'Modifier']], tab) + proposal();
  const why = `<section class="why">${ic('info')}<div><h3>Pourquoi ces valeurs ?</h3><ul id="rules"></ul><p class="fine">Estimation de départ pour un adulte (formule de Mifflin-St Jeor), corrigée ensuite avec ton poids réel. Ce n'est pas un avis médical.</p></div></section>`;
  if (tab === 'actuel') {
    const pace = me ? paceOf(S.goals && S.goals.body || me) : 0, e = S.goals ? { p: G.p * 4, c: G.c * 4, f: G.f * 9 } : {}, sum = e.p + e.c + e.f || 1;
    $('objectifs').innerHTML = top + (S.goals ? `<section class="aimcard">${ic('gym')}<div><h3>${me ? aimName(body() && Math.abs(J.weekly(body(), G.k)) < 100 ? 0 : pace) : 'Mes objectifs'}</h3><p>${me && body() ? paceText(body(), G.k) : 'Saisis à la main'}</p></div></section>
      <ul class="card lines" id="now"><li><b>Calories</b><span><b>${nf(G.k)}</b> kcal / jour</span><em></em></li>${MACROS.map(([m, n]) => `<li class="m-${m}"><b><i></i>${n}</b><span><b>${nf(G[m])}</b> g / jour</span><em>${nf(e[m] / sum * 100)} %</em></li>`).join('')}</ul>${me ? '<p class="soft note" id="gweek"></p>' + why : ''}`
      : `<div class="blank big">${ic('target')}<p>Avec ton âge, ta taille et ton poids, je calcule tes calories et tes macros.</p>${btn('nav', 'Remplir mon profil', 'data-to="infos"', 'pill')}</div>`);
  } else {
    const pace = me ? paceOf(S.goals && S.goals.body || me) : 0;
    $('objectifs').innerHTML = top + (me ? `<h3>Mon rythme</h3><div class="paces" role="group" aria-label="Rythme">${PACES.map(([v, t]) => `<button type="button" data-do="pace" data-v="${v}" aria-pressed="${v === pace}" aria-label="${t}"><i style="height:${Math.abs(v) / 0.75 * 42}%" class="${v < 0 ? 'down' : v ? 'up' : ''}"></i><span>${v ? sign(v * 1000) : '0'}</span></button>`).join('')}</div><p class="fine">Grammes par semaine.</p><input type="hidden" id="bpace" value="${pace}">` : `<p class="soft note">Remplis ton profil pour un calcul automatique, ou entre tes valeurs.</p>`) +
      `<label class="kfield">Calories par jour<input id="gk" inputmode="numeric" autocomplete="off" placeholder="2000" value="${esc(fr(G.k))}"></label><p class="tot" id="gweek"></p>
      <div class="m3">${MACROS.map(([m, n]) => `<label class="mac-${m}">${n}<input id="g${m}" inputmode="numeric" autocomplete="off" placeholder="0" value="${esc(fr(G[m]))}"><small>g</small></label>`).join('')}</div><p class="soft note" id="gsum"></p>
      <p class="err" id="gerr" role="alert"></p>${btn('savegoals', 'Enregistrer mes objectifs', '', 'pill', 'savegoals')}` + (me ? why : '');
    $('objectifs').oninput = () => { S.typed = true; goalSum(); };
  }
  goalSum();
}
function drawInfos() {
  const me = profile(), b = me ? { ...me, age: J.ageNow(me, today()), kg: lastKg() } : { kg: lastKg() };
  S.typed = false;
  $('infos').innerHTML = `<header class="head col">${btn('nav', ic('left'), 'data-to="profil" aria-label="Retour sans enregistrer"', 'round', 'cancelme')}<h2>Mes informations</h2><p class="soft">À remplir une seule fois. Ensuite, tu actualises juste ton poids.</p></header>
    <label>Prénom (facultatif)<input id="bname" maxlength="40" autocomplete="given-name" value="${esc(b.name || '')}"></label><div class="two">
    <label>Sexe<select id="bsex">${opts([['h', 'Homme'], ['f', 'Femme']], b.sex)}</select></label>
    <label>Âge<input id="bage" inputmode="numeric" autocomplete="off" value="${esc(fr(b.age))}"></label>
    <label>Taille (cm)<input id="bcm" inputmode="numeric" autocomplete="off" value="${esc(fr(b.cm))}"></label>
    <label>Poids (kg)<input id="bkg" inputmode="decimal" autocomplete="off" value="${esc(fr(b.kg))}"></label></div>
    <label>Activité<select id="bact">${opts(ACTS, b.act || 1.55)}</select></label>
    <label>But<select id="bpace">${opts(PACES, me ? paceOf(b) : 0)}</select></label>
    <p class="tot" id="gweek" hidden></p><p class="err" id="berr" role="alert"></p>${btn('saveme', 'Enregistrer mon profil', '', 'pill', 'saveme')}<p class="fine">Enregistrer recalcule tes objectifs.</p>`;
  $('infos').oninput = () => {
    S.typed = true; $('berr').textContent = '';
    const b = body(), g = b && !(b.pace < 0 && thin(b)) && J.goals(b);
    $('gweek').hidden = !g;
    if (g) $('gweek').innerHTML = `<b>${nf(g.k)} kcal par jour</b> · ${line(g)}<br>${effect(b, g.k)}`;
  };
}
const freshGoals = () => {
  if (S.view === 'objectifs' && !S.typed) drawGoals();
  if (S.view === 'infos' && !S.typed) drawInfos();
};
const thin = b => b.kg / (b.cm / 100) ** 2 < 18.5;
function goalSum() {
  const b = body(), typed = $('gk'), G = S.goals || {};
  const [k, p, c, f] = ['k', 'p', 'c', 'f'].map(m => typed ? J.num($('g' + m).value) || 0 : G[m] || 0), sum = 4 * p + 4 * c + 9 * f;
  if ($('gsum')) $('gsum').textContent = sum ? `Ces macros font environ ${nf(sum)} kcal.` : '';
  if (!b) { if (typed) $('gweek').textContent = ''; return; }
  const forMe = (lo, hi) => ` Pour ${nf(b.kg, 1)} kg : ${nf(lo * b.kg)} à ${nf(hi * b.kg)} g.`;
  if ($('rules')) put($('rules'), [['Protéines', '1,8 à 2,2 g par kilo de poids de corps si tu fais du sport, le haut quand tu perds du poids. Sans sport : 1,4 à 1,6 g.' + (b.act < 1.3 ? forMe(1.4, 1.6) : forMe(1.8, 2.2))],
    ['Lipides', '0,8 g par kilo pour perdre du poids, 1 g pour en prendre, 1,2 g au plus.' + forMe(0.8, 1.2)],
    ['Glucides', 'le reste des calories, ton carburant à l\'entraînement.']].map(([t, x]) => `<li><b>${t} :</b> ${x}</li>`).join(''));
  if ($('gweek')) $('gweek').textContent = !k ? '' :
    `${nf(k)} kcal par jour : ${effect(b, k)}.` + (k < J.rest(b) - 5 ? ' C\'est moins que ce que ton corps dépense au repos : trop bas pour tenir sans suivi médical.'
      : b.pace < 0 && J.weekly(b, k) / 1000 > b.pace + 0.1 && k <= J.rest(b) + 5 ? ' Je ne descends pas plus bas : c\'est ce que ton corps dépense au repos.'
      : J.weekly(b, k) > b.kg * 5 + 50 ? ` C\'est rapide pour ton poids : au-delà d\'environ ${nf(Math.round(b.kg * 0.5) * 10)} g par semaine, tu risques de prendre plus de gras.` : '');
}
// The person as typed on this page, completed by the saved profile. Null if something is missing or out of range.
function body() {
  const me = profile(), was = me ? { ...me, age: J.ageNow(me, today()), kg: lastKg(), pace: paceOf(S.goals && S.goals.body || me) } : {};
  const v = (id, k) => $(id) ? J.num($(id).value) : was[k];
  const b = { sex: $('bsex') ? $('bsex').value : was.sex, age: v('bage', 'age'), cm: v('bcm', 'cm'), kg: v('bkg', 'kg'), act: $('bact') ? Number($('bact').value) : was.act, pace: $('bpace') ? Number($('bpace').value) : was.pace };
  const old = S.goals && S.goals.body;
  if (old && old.fix && old.act === b.act) b.fix = old.fix;
  return b.age >= 18 && b.age <= 100 && b.cm >= 120 && b.cm <= 230 && b.kg >= 35 && b.kg <= 250 ? b : null;
}
function drawMe() {
  const me = profile(), kg = lastKg(), g = gym.now();
  put($('profil'), `<header class="me"><span class="face big">${initial()}</span><h2>${me && me.name ? esc(me.name) : 'Mon profil'}</h2>${me ? `<p class="soft">${aimName(paceOf(S.goals && S.goals.body || me))}</p>` : ''}</header>` +
    (me ? `<button type="button" class="trio" id="me" data-do="weigh" aria-label="Mettre mon poids à jour"><span><b>${nf(kg, 1)} <small>kg</small></b>Poids actuel</span><span><b>${fr((me.cm / 100).toFixed(2))} <small>m</small></b>Taille</span><span><b>${J.ageNow(me, today())} <small>ans</small></b>Âge</span></button>` : !has('food') ? '' : `<div class="blank"><p>Âge, taille, poids : deux minutes, une seule fois, et tes objectifs se calculent.</p>${btn('nav', 'Remplir mon profil', 'data-to="infos"', 'pill', 'fill')}</div>`) +
    menu([...(has('food') ? [['nav', 'target', 'Mes objectifs', S.goals ? nf(S.goals.k) + ' kcal' : '', 'data-to="objectifs"']] : []), ...(has('gym') ? [['nav', 'gym', 'Mes séances', `${g.week} / ${g.goal}`, 'data-to="seance"']] : []), ['nav', 'card', 'Mes informations', '', 'data-to="infos" id="editme"'], ['data', 'data', 'Mes données', '', 'id="mydata"']]) +
    menu([['parts', 'sort', 'Ce que j\'utilise', PARTS.filter(p => has(p[0])).length + ' sur 3', 'id="myparts"'], ['look', 'look', 'Thème', (LOOKS.find(x => x[0] === lookNow()) || LOOKS[0])[1], 'id="look"']]));
}

// ---------- Actions ----------
let toastTimer;
function toast(text, undo, label = 'Annuler') {
  clearTimeout(toastTimer);
  $('toast').innerHTML = '<span>' + esc(text) + '</span>' + (undo ? `<button id="undo">${label}</button>` : '');
  $('toast').hidden = false;
  if (undo) $('undo').onclick = () => { $('toast').hidden = true; undo(); };
  $('toast').classList.toggle('passing', !undo); // nothing to press: taps go through
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 6000 : 2500);
}
const unfold = (day, slot) => { S.open.add(day + slot); try { sessionStorage.open = [...S.open].join(' '); } catch {} };
// Without a slot, each food keeps the meal of the day it came from.
async function addItems(items, label, day = S.day, slot) {
  const patch = {}, at = Date.now();
  items.forEach((e, i) => { patch[uid('e')] = { ...pick(e, e.g), s: slot || J.slotOf(e), at: at + i }; });
  if (slot) unfold(day, slot);
  if (await saveDay(day, patch))
    toast(label, () => saveDay(day, Object.fromEntries(Object.keys(patch).map(k => [k, null]))));
}
const stored = e => e && { ...pick(e, e.g), b: e.b || null, u: e.u || null, r: e.r || null, po: e.po && poOf(e) ? e.po : null, fi: e.fi ?? null, su: e.su ?? null, sa: e.sa ?? null, s: J.slotOf(e), at: e.at };
// A whole meal goes away (to is null) or to another slot of the day, in one write that one tap undoes.
async function changeMeal(day, slot, to) {
  const list = slotOf(day, slot), from = slotName(slot, day), all = f => Object.fromEntries(list.map(e => [e.key, f(e)])), old = all(stored);
  if (!list.length) return;
  const label = to ? `${from} déplacé${SNACKS.includes(slot) ? 'e' : ''} vers ${slotName(to, day).toLowerCase()}` : `${from} supprimé${SNACKS.includes(slot) ? 'e' : ''}`;
  if (to) unfold(day, to);
  if (await saveDay(day, all(e => to ? { ...stored(e), s: to } : null))) toast(label, () => saveDay(day, old));
}
async function change(day, key, before, after, label) {
  if (await saveDay(day, { [key]: stored(after) })) toast(label, () => saveDay(day, { [key]: stored(before) }));
}
// Puts a weighed food where the search was opened from.
function place(e) {
  const t = S.target;
  $('q').value = ''; S.more = false;
  if (t.for === 'meal') { S.draft.items.push(pick(e, e.g)); toast(e.n + ' ajouté'); }
  else if (t.for === 'swap') { change(t.day, t.key, t.old, { ...pick(e, e.g), s: J.slotOf(t.old), at: t.old.at }, t.old.n + ' remplacé'); show('journal'); }
  else addItems([e], e.n + ' ajouté', t.day, t.slot);
  render();
}
async function dropFood({ id, key, own, ...body }) {
  if (await saveDoc('foods', id, null)) toast(body.n + ' supprimé', () => saveDoc('foods', id, body));
}
const weight = (s, max = MAX_G) => { const g = J.num(s); return g && g <= max ? g : undefined; };
const badG = 'Entre un poids en grammes entre 0 et ' + MAX_G + ', par exemple 150 ou 62,5.';
const lastE = id => J.recents([...S.days.keys()].flatMap(entriesOf), 1e4).find(x => x.id === id);
const lastG = id => { const e = lastE(id); return e && e.g; };
function slotList(v, day) {
  const list = slots(day, v), free = freeSnack(day);
  if (free && !list.some(x => x[0] === free)) list.splice(-1, 0, [free, 'Nouvelle collation']);
  return list;
}
const slotSelect = (v, day) => `<label>Repas<select id="sl">${opts(slotList(v, day), v)}</select></label>`;

const PHOTO = `Voici la photo d'un repas. Estime ce qu'il contient, pour un journal alimentaire.
Sépare chaque aliment visible (féculent, viande, légumes, sauce, boisson). Compte l'huile ou le beurre de cuisson s'ils sont probables.
Juge les quantités avec l'assiette et les couverts. Donne le poids tel que servi, avec des valeurs nutritionnelles pour 100 g dans cet état (cuit si c'est cuit).
Réponds uniquement par un tableau JSON, sans autre texte. Une ligne par aliment :
[{"n": "Riz blanc cuit", "g": 180, "min": 140, "max": 230, "k": 145, "p": 3, "c": 32, "f": 0.5, "fi": 0.5, "su": 0.1, "sa": 0.3}]
n : nom court en français ; g : grammes les plus probables ; min et max : grammes plausibles ; k, p, c, f : kcal, protéines, glucides et lipides pour 100 g ; fi, su, sa : fibres, sucres et sel en grammes pour 100 g.
S'il n'y a pas de nourriture, réponds [].`;
const PACK = `Voici la photo d'un emballage alimentaire. Lis ce qui est imprimé, sans rien deviner.
Réponds uniquement par un objet JSON, sans autre texte :
{"code": "3229820019307", "n": "Skyr nature", "k": 57, "kj": 242, "p": 9.5, "c": 3.6, "f": 0.2, "fi": null, "su": 3.6, "sa": 0.1}
code : tous les chiffres imprimés sous le code-barres ; n : nom du produit, avec la marque si elle est visible ; k : énergie en kcal, kj : énergie en kJ ; p, c, f : protéines, glucides et matières grasses ; fi : fibres ; su : dont sucres ; sa : sel.
Toutes les valeurs sont pour 100 g ou 100 ml, jamais par portion. Si la photo ne donne que la portion, et son poids, ramène à 100 g. Mets null pour tout ce qui n'est pas lisible.`;
const BAGS = `Voici une photo de courses alimentaires : un ticket de caisse, une liste écrite, ou les produits eux-mêmes. Liste chaque aliment ou boisson. Ignore ce qui ne se mange pas, les prix, les remises et les totaux.
Réponds uniquement par un tableau JSON, sans autre texte :
[{"nom": "riz basmati", "marque": "Taureau Ailé", "grammes": 1000, "nombre": null, "paquets": 1}, {"nom": "oeufs", "marque": null, "grammes": null, "nombre": 6, "paquets": 1}]
nom : le nom courant de l'aliment en français, en entier (écris « blanc de poulet » pour « BLC PLT »), sans la marque ni le poids ; marque : seulement si elle est lisible, sinon null ; grammes : le poids total acheté en grammes (ou en ml), seulement s'il est écrit, sinon null ; nombre : le nombre de pièces pour ce qui se compte (oeufs, fruits, yaourts), sinon null ; paquets : le nombre de paquets achetés.
Regroupe les lignes d'un même produit. N'invente aucun poids. S'il n'y a pas d'aliment, réponds [].`;
const snap = () => { $('code').value = ''; $('code').click(); };
// A product by its barcode: the person's own first, then the brands.
const byCode = code => S.foods.find(f => f.code === code) || S.brands.search(code, 1).hits[0] || null;
// Each form draws the dialog and returns its submit: a string is an error, null keeps it open, a function runs once closed.
const forms = {
  // d: {food, g, hint?, day?, slot?, key?}. key: edits that line. day without key: adds there, not to the search target.
  food(d) {
    const f = d.food, faved = S.favs.some(x => x.id === f.id), portions = portionsOf(f), last = lastE(f.id), was = d.g ? poOf(f, d.g) || last && poOf(last, d.g) : null;
    // By the piece: {u, g}, one unit and what it weighs. Else in grams.
    let by = was, taught = false;
    const n0 = was && fr(was.n), big = (v, unit, label) => `<label class="dose"><input id="${unit === 'g' ? 'g' : 'pn'}" inputmode="decimal" autocomplete="off" aria-label="${label}" value="${esc(v)}"><span id="punit">${unit}</span></label>`;
    dialog(`<div class="fh">${pic(f.n)}<div><h2>${name(f)}</h2><p class="soft">${per100(f)}</p></div></div><div id="dosing"></div>
      ${d.day ? slotSelect(d.slot, d.day) : ''}<p class="tot" id="live"></p>`, d.key ? 'Enregistrer' : 'Ajouter',
      (d.key ? '<button type="button" class="txt" id="swapfood">Remplacer</button>' : '') + (own(f.id) ? '<button type="button" class="txt" id="editfood">Modifier le produit</button>' : '') +
      (d.item != null || S.meals.some(m => m.id === f.id) ? '' : `<button type="button" class="round heart" id="fav" aria-label="Favori" aria-pressed="${faved}">${ic('heart')}</button>`));
    const count = () => weight($('pn').value), grams = () => { if (!by) return weight($('g').value); const n = count(); return n && by.g ? weight(String(Math.round(n * by.g * 10) / 10)) : undefined; };
    const line2 = () => { const g = grams(); return { ...f, g, po: by && g ? poText(count(), by.u, g) : undefined }; };
    const live = () => {
      const e = { ...f, g: grams() || 0 };
      if (by) { $('punit').textContent = unitWord(by.u, f, count() || 0); $('pg').textContent = e.g ? nf(e.g, 1) + ' g' : ''; $('dosing').querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.n) === count())); }
      $('live').innerHTML = `<b>${kcal(e)}</b>${line(J.macros(e, e.g))}${e.r ? '<br>' + range(e) : ''}${e.g && MORE.some(([m]) => full(e)[m] != null) ? `<br><span id="livemore">${moreLine([e])}</span>` : ''}`;
    };
    const bubble = (p, n) => `<button type="button" class="tag by" data-u="${p.u}" data-c="${n}">${n} ${unitWord(p.u, f, n)}<small>${nf(p.g * n, 0)} g</small></button>`;
    const draw = v => {
      const others = portions.filter(p => !by || p.u !== by.u);
      if (by) $('dosing').innerHTML = big(v, esc(unitWord(by.u, f, J.num(v) || 0)), 'Nombre de portions') + `<p class="soft pone"><b id="pg"></b> · 1 ${unitWord(by.u, f, 1)} pèse <input id="one" inputmode="decimal" autocomplete="off" aria-label="Poids d'une portion en grammes" value="${esc(fr(Math.round(by.g * 10) / 10))}"> g</p>
        <div class="quick">${[0.5, 1, 2, 3, 4].map(n => `<button type="button" class="tag" data-n="${n}">${n === 0.5 ? '½' : n}</button>`).join('')}${others.map(p => bubble(p, 1)).join('')}<button type="button" class="tag" id="ing">En grammes</button></div>`;
      else {
        const chips = [...new Set([d.hint, 50, 100, 150, 200].filter(Boolean))];
        $('dosing').innerHTML = big(v, 'g', 'Poids en grammes') + `<div class="quick">${portions.slice(0, 2).flatMap((p, i) => (i || portions.length > 1 ? [1] : [1, 2]).map(n => bubble(p, n))).join('')}${chips.map(c => `<button type="button" class="tag" data-g="${c}">${c === d.hint ? 'Tout : ' : ''}${nf(c, 1)} g</button>`).join('')}</div>`;
      }
      const main = by ? 'pn' : 'g';
      $(main).oninput = live; $(main).onfocus = () => setTimeout(() => $(main) && $(main).select()); if (MOUSE) { $(main).focus(); $(main).select(); }
      $('dosing').querySelectorAll('[data-g]').forEach(b => { b.onclick = () => { $('g').value = fr(b.dataset.g); live(); }; });
      $('dosing').querySelectorAll('[data-n]').forEach(b => { b.onclick = () => { $('pn').value = fr(b.dataset.n); live(); }; });
      $('dosing').querySelectorAll('[data-u]').forEach(b => { b.onclick = () => { by = { ...portions.find(p => p.u === b.dataset.u) }; taught = false; draw(b.dataset.c); }; });
      if (by) {
        $('one').oninput = () => { by.g = weight($('one').value) || 0; taught = !!by.g; live(); };
        $('ing').onclick = () => { const g = grams(); by = null; draw(fr(g)); };
      }
      live();
    };
    draw(was ? n0 : fr(d.g));
    if ($('fav')) $('fav').onclick = async () => {
      const on = S.favs.some(x => x.id === f.id), e = line2();
      if (await saveDoc('favs', f.id, on ? null : pick(e, e.g || f.u || 100)) && $('fav')) $('fav').setAttribute('aria-pressed', !on);
    };
    if ($('editfood')) $('editfood').onclick = () => open(own(f.id).ing ? 'guess' : 'product', { food: own(f.id) });
    if ($('swapfood')) $('swapfood').onclick = () => {
      const old = entriesOf(d.day).find(e => e.key === d.key);
      close();
      if (old) search({ for: 'swap', day: d.day, key: d.key, old });
    };
    return () => {
      const e = line2(), g = e.g;
      if (!g) return by ? 'Mets un nombre de portions, par exemple 2.' : badG;
      if (by && taught) keepWords({}, { [`#${f.id}|${by.u}`]: by.g });
      if (d.item != null) { S.draft.items[d.item] = pick(e, g); drawBuilder(); }
      else if (d.key) { const old = entriesOf(d.day).find(e => e.key === d.key); if (old) { unfold(d.day, $('sl').value); change(d.day, d.key, old, { ...old, g, po: e.po, s: $('sl').value }, 'Modifié'); } }
      else if (d.day) addItems([e], f.n + ' ajouté', d.day, $('sl').value);
      else place(e);
    };
  },
  // A whole meal in one sentence. d: {text, now?}; now: read it at once.
  say(d) {
    let foods = null;
    const t = S.target, title = d.stock ? 'Ajouter mes courses' : 'Écrire mon repas', kilos = v => weight(v, d.stock ? 20000 : MAX_G);
    dialog(`<h2 id="sayh">${title}</h2><div id="saying">${d.stock && S.photo ? `<button type="button" class="wide" id="snapbags">${ic('camera')} Prendre en photo</button><p class="soft">Ton ticket, ta liste ou tes courses sur la table. La photo est envoyée à Claude et compte dans ton utilisation.</p>` : ''}<p class="soft">${d.stock && S.photo ? 'Ou tape' : 'Tape'} ta phrase, ou touche le micro de ton clavier pour la dicter.</p><textarea id="told" rows="3" maxlength="${d.stock ? 3000 : 600}" aria-label="${d.stock ? 'Mes courses' : 'Mon repas'} en une phrase" placeholder="${d.stock ? '1 kg de riz, 6 œufs, 500 g de poulet, 2 bouteilles de lait' : '3 galettes de riz, 20 g de beurre de cacahuète, 2 tranches de pain de mie et une banane'}">${esc(d.text)}</textarea></div><div id="read"></div><div id="choose" hidden></div>`, 'Lire ma phrase');
    $('told').oninput = () => { d.text = $('told').value; };
    if ($('snapbags')) $('snapbags').onclick = () => { $('bags').value = ''; $('bags').click(); };
    d.read = () => { const bad = read(); if (bad) $('err').textContent = bad; };
    const unit = x => unitWord(x.unit, x.f && { n: x.f.n, said: x.words.split(' ')[0] }, J.num(x.c));
    const got = () => foods.filter(x => x.f && kilos(x.v)).map(x => ({ ...x.f, g: kilos(x.v), po: x.by === 'n' && weight(x.c) ? poText(weight(x.c), x.unit || '', kilos(x.v)) : undefined }));
    const live = () => {
      foods.forEach((x, i) => { if ($('p' + i)) { $('p' + i).innerHTML = `<span>${x.by === 'n' ? `${x.learn ? '' : '≈ '}${esc(x.v || 0)} g` : `${esc(x.c || fr(x.count))} ${esc(unit(x))}`}</span>${x.by === 'n' ? ic('move') : ''}`; $('p' + i).setAttribute('aria-label', x.by === 'n' ? `${x.v || 0} grammes, passer en grammes` : `Compter en ${unit({ ...x, c: 2 })}`); } if ($('n' + i)) $('n' + i).textContent = unit(x); if ($('u' + i)) $('u' + i).textContent = !d.stock && x.f && kilos(x.v) ? kcal({ ...x.f, g: kilos(x.v) }) : ''; });
      const l = J.total(got());
      $('live').innerHTML = d.stock ? `<b>${plural(got().length, 'aliment')}</b>à ajouter à tes courses` : `<b>${nf(l.k)} kcal</b>${line(l)}`;
    };
    const list = () => {
      $('read').innerHTML = `<p class="soft">Touche un aliment pour changer de marque${foods.some(x => x.f && x.count && x.per) ? ', ou un poids ≈ pour le corriger' : ''}.</p>` + foods.map((x, i) => `<div class="saidrow ${x.f ? '' : 'none'}"><button type="button" class="kind" id="w${i}">${x.f ? pic(x.f.n) : `<span class="pic none">${ic('search')}</span>`}<span>${x.f ? esc(x.f.n) : esc(x.words)}<small>${x.f ? (x.f.b ? esc(x.f.b) : 'Choisir la marque') : 'Pas trouvé, touche pour chercher'}</small></span>${ic('right')}</button>
        ${x.f && x.count ? '<div class="qty">' : ''}${x.f ? x.by === 'n' ? `<label class="grams count"><input id="v${i}" inputmode="decimal" autocomplete="off" aria-label="Combien : ${esc(x.f.n)}" value="${esc(x.c)}"><span id="n${i}"></span></label>` : `<label class="grams ${x.count ? 'count' : ''}"><input id="v${i}" inputmode="decimal" autocomplete="off" aria-label="Grammes de ${esc(x.f.n)}" value="${esc(x.v)}">${x.count ? '<span>grammes</span>' : ' g'}</label>` : '<span></span>'}${x.f && x.count ? `<button type="button" class="per" id="p${i}" ${x.per ? '' : 'hidden'}></button></div>` : ''}<button type="button" class="x" id="z${i}" aria-label="Retirer ${esc(x.f ? x.f.n : x.words)}">${ic('x')}</button>
        ${x.f ? `<small class="info"><span id="u${i}"></span>${x.sure || x.count && x.v ? '' : `<i>${x.v ? 'poids estimé, à vérifier' : 'mets un poids'}</i>`}${x.twice ? '<i>dit deux fois, dernier poids gardé</i>' : ''}${x.exact ? '' : `<i>pour « ${esc(x.words)} »</i>`}</small>` : ''}</div>`).join('') + '<p class="tot" id="live"></p><button type="button" class="txt" id="resay">Changer ma phrase</button>';
      foods.forEach((x, i) => {
        $('w' + i).onclick = () => choose(x);
        $('z' + i).onclick = () => { foods.splice(i, 1); $('err').textContent = ''; if (foods.length) list(); else again(); };
        if ($('v' + i)) $('v' + i).oninput = () => {
          const said = $('v' + i).value;
          if (x.by === 'n') { const n = kilos(said); x.c = said; x.v = n ? fr(Math.round(n * x.per * 10) / 10) : ''; }
          else { x.v = said; x.sure = true; const g = kilos(said), n = weight(x.c); if (x.count && g && n) { x.per = g / n; x.learn = true; $('p' + i).hidden = false; } }
          live();
        };
        // '100' typed for bananas: grams were meant.
        if ($('v' + i) && x.by === 'n') $('v' + i).onchange = () => { if (d.stock) return; const n = weight(x.c); if (n >= 20 && n * x.per > 1500) { x.by = 'g'; x.v = x.c; x.c = fr(x.count); x.sure = true; setTimeout(() => { if (foods && $('read') && !$('read').hidden) list(); }, 300); } };
        // Between pieces and grams. Grams typed for 3 pieces teach what one weighs.
        if ($('p' + i)) $('p' + i).onclick = () => { if (x.by === 'g' && !x.per) { ready('v' + i); return; } if (!weight(x.c)) x.c = fr(x.count); if (x.by === 'g' && !kilos(x.v)) x.v = fr(Math.round(weight(x.c) * x.per * 10) / 10); x.by = x.by === 'n' ? 'g' : 'n'; list(); ready('v' + i); };
      });
      $('resay').onclick = again;
      live(); settle();
    };
    const again = () => { foods = null; $('read').innerHTML = ''; $('saying').hidden = false; $('ok').textContent = 'Lire ma phrase'; $('err').textContent = ''; settle(); ready('told'); };
    // Another food or brand for one line: a search in the same sheet.
    const choose = x => {
      const back = () => { $('choose').hidden = true; $('choose').innerHTML = ''; $('read').hidden = false; $('ok').hidden = false; $('sayh').textContent = title; $('drop').onclick = () => $('cancel').click(); list(); };
      let hits = [];
      $('read').hidden = true; $('ok').hidden = true; $('err').textContent = ''; $('choose').hidden = false; $('sayh').textContent = 'Quel aliment ?';
      $('choose').innerHTML = `<label>Aliment et marque<input id="wq" autocomplete="off" enterkeyhint="search" value="${esc(x.f ? brief(x.f.n) : x.words)}"></label><ul id="wl"></ul><button type="button" class="txt" id="wback">${ic('left')} Retour à la liste</button>`;
      const look = () => {
        hits = lookup($('wq').value, x);
        $('wl').innerHTML = hits.length ? hits.map((f, i) => `<li><button type="button" class="food" data-w="${i}">${pic(f.n)}<span>${name(f)}<small>${per100(f)}</small></span></button></li>`).join('') : `<li><p class="soft">${$('wq').value.trim() ? 'Rien trouvé. Essaie juste la marque, ou moins de mots.' : 'Écris un aliment ou une marque.'}</p></li>`;
        $('wl').querySelectorAll('[data-w]').forEach(b => { b.onclick = () => { const f = pick(hits[b.dataset.w]); x.f = f; x.exact = true; x.taught = true; const one = x.count && !x.learn && (x.unit ? J.packPiece(f, x.unit, x.g / x.count) : f.b && f.u); if (one) { x.per = one; x.by = 'n'; x.v = fr(Math.round((weight(x.c) || x.count) * one * 10) / 10); } if (!x.v) x.v = fr(d.stock ? J.packOf(f, x.words) || '' : lastG(f.id) || f.u || ''); back(); }; });
      };
      $('wq').oninput = look; $('wq').onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('wq').blur(); } };
      $('wback').onclick = $('drop').onclick = back;
      look(); settle(true); $('dlg').scrollTop = 0; ready('wq');
    };
    const read = () => {
      const l = understood($('told').value);
      if (!l.length) return 'Écris au moins un aliment, par exemple : 60 g d\'avoine et une banane.';
      if (!S.ciqual && !l.some(x => x.f)) return 'Les aliments se chargent encore. Réessaie dans un instant.';
      // Bought, not eaten: a pack when no weight is said.
      if (d.stock) for (const x of l) if (x.f) { const g = J.bought(x, x.f, x.v ? kilos(x.v) : null); x.v = fr(g); if (x.count && g) { x.per = g / x.count; x.by = 'n'; } if (!x.count) x.sure = x.g != null; }
      foods = l; $('saying').hidden = true; $('ok').textContent = 'Ajouter';
      list(); $('dlg').scrollTop = 0;
      return null;
    };
    if (d.now) { d.now = 0; const bad = read(); if (bad) $('err').textContent = bad; } else ready('told');
    return () => {
      if (!$('choose').hidden) return null;
      if (!foods) return read();
      const out = got();
      if (foods.some(x => x.f && !kilos(x.v) && J.num(x.v) !== 0)) return 'Il manque un poids. Touche la croix pour retirer un aliment.';
      if (!out.length) return 'Garde au moins un aliment.';
      // The food chosen for these words comes first next time.
      const taught = foods.filter(x => x.taught && x.f);
      const pieces = foods.filter(x => !d.stock && x.learn && x.f && x.per);
      if (taught.length || pieces.length) keepWords(Object.fromEntries(taught.map(x => [x.words, pick(x.f)])), Object.fromEntries(pieces.flatMap(x => [unitKey(x), `#${x.f.id}|${x.unit || ''}`].map(k => [k, Math.round(x.per * 100) / 100]))));
      if (d.stock) {
        // More of the same: added to what is left.
        const now = stock(), sum = new Map();
        for (const x of foods) if (x.f && kilos(x.v)) { const o = sum.get(x.f.id); sum.set(x.f.id, { f: { ...x.f, kind: J.kind(x.f, x.words) }, g: (o ? o.g : 0) + kilos(x.v) }); }
        const items = [...sum.values()].map(({ f, g }) => { const o = now.find(y => y.id === f.id), all = Math.round((g + (o ? o.left : 0)) * 10) / 10; return { id: f.id, body: shelfItem(f, all, all) }; });
        return () => { savePantry(items, `${plural(items.length, 'aliment')} ajouté${items.length > 1 ? 's' : ''} à tes courses`); };
      }
      $('q').value = '';
      if (t.for === 'meal') { S.draft.items.push(...out.map(e => pick(e, e.g))); toast('Ingrédients ajoutés'); }
      else addItems(out, out.length > 1 ? `${out.length} aliments ajoutés` : out[0].n + ' ajouté', t.day, t.slot);
    };
  },
  // What is left of one food, put right by hand. d: {id}
  stockitem(d) {
    const x = stock().find(p => p.id === d.id);
    if (!x) return dialog('<p class="soft">Cet aliment n\'est plus dans tes courses.</p>', 'Fermer'), () => {};
    dialog(`<div class="fh">${pic(x.n)}<div><h2>${name(x)}</h2><p class="soft">${heft(x.full, x.n)} au dernier achat</p></div></div><h3 class="mid">Il me reste</h3><label class="dose"><input id="sg" inputmode="decimal" autocomplete="off" aria-label="Ce qu'il reste en grammes" value="${esc(fr(Math.round(x.left)))}"><span>g</span></label>
      <div class="quick">${[[1, 'Plein'], [0.5, 'La moitié'], [0.15, 'Presque fini'], [0, 'Fini']].map(([r, t]) => `<button type="button" class="tag" data-r="${r}">${t}</button>`).join('')}</div>`, 'Enregistrer', '<button type="button" class="txt danger" id="sout">Retirer</button>');
    $('dlg').querySelectorAll('[data-r]').forEach(b => { b.onclick = () => { $('sg').value = fr(Math.round(x.full * b.dataset.r)); }; });
    $('sout').onclick = () => { close(); actions.unstock({ id: x.id }); };
    return () => {
      const zero = J.num($('sg').value) === 0, g = zero ? 0 : weight($('sg').value, 20000);
      if (g == null) return 'Entre ce qu\'il te reste en grammes, ou 0.';
      return () => { savePantry([{ id: x.id, body: shelfItem(x, g, x.full) }], 'Corrigé'); };
    };
  },
  // d: {id?, day?}
  outing(d) {
    const old = S.outings.find(p => p.id === d.id), t = today(), G = S.goals, names = ['Resto', 'Soirée', 'Repas de famille'], sizes = [[400, 'Un peu plus'], [700, 'Gros repas'], [1000, 'Grosse soirée']];
    const days = Array.from({ length: 15 }, (_, i) => J.shiftDay(t, i)).filter(x => !S.outings.some(p => p !== old && p.day === x));
    if (old && !days.includes(old.day)) days.unshift(old.day);
    let n = old ? old.n : 'Resto';
    dialog(`<h2>${old ? esc(old.n) : 'Prévoir une sortie'}</h2><p class="soft">Tu manges plus ce jour-là, et un peu moins les autres jours : ta moyenne reste la même.</p>
      <div class="quick left" role="group" aria-label="Quoi">${names.map(x => `<button type="button" class="tag" data-n="${x}" aria-pressed="${x === n}">${x}</button>`).join('')}</div>
      <label>Quel jour ?<select id="oday">${opts(days.map(x => [x, x === t ? 'Aujourd\'hui' : x === J.shiftDay(t, 1) ? 'Demain' : when(x, { weekday: 'long', day: 'numeric', month: 'long' })]), old ? old.day : d.day || days.find(x => x > t))}</select></label>
      <h3>Combien en plus ?</h3><div class="sizes" role="group" aria-label="Combien en plus">${sizes.map(([k, x]) => `<button type="button" data-k="${k}">${x}<b>+${nf(k)}</b></button>`).join('')}</div>
      <label class="row"><span>Kcal en plus de ton objectif</span><input id="ok2" inputmode="numeric" autocomplete="off" value="${old ? +old.k || 0 : 700}"></label><div class="plan2" id="live"></div>`, old ? 'Enregistrer' : 'Prévoir', old ? '<button type="button" class="txt danger" id="delout">Supprimer</button>' : '');
    const extra = () => { const k = J.num($('ok2').value); return k && k >= 100 && k <= 2000 ? Math.round(k / 10) * 10 : null; };
    const live = () => {
      const k = extra(), day = $('oday').value;
      $('dlg').querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.k) === k));
      if (!k) { $('live').innerHTML = ''; return; }
      const cuts = shareOut(day, k, old), list = Object.entries(cuts), sum = list.reduce((a, x) => a + x[1], 0), most = Math.max(0, ...list.map(x => x[1])), cap = s => s[0].toUpperCase() + s.slice(1);
      $('live').innerHTML = `<p><b>${cap(soon(day))}</b><span><b>${nf(G.k + k)} kcal</b> au lieu de ${nf(G.k)}</span></p>` + (list.length ? `<p><b>${plural(list.length, 'autre')} jour${list.length > 1 ? 's' : ''}</b><span><b>${nf(G.k - most)} kcal</b>, soit ${nf(most)} de moins</span></p><p class="fine">Tes protéines ne bougent pas : je baisse surtout les glucides.${sum < k - 20 ? ` Je m'arrête là pour que tu ne te prives pas trop : ta semaine finira ${nf(k - sum)} kcal au-dessus, ce n'est pas grave.` : ''}</p>`
        : `<p class="fine">${lean() ? 'Ton poids est déjà bas pour ta taille : je ne baisse pas les autres jours. Profite de ta sortie.' : 'Je ne baisse pas les autres jours : tes objectifs sont déjà proches du minimum.'}</p>`);
    };
    $('dlg').querySelectorAll('[data-n]').forEach((b, _, all) => { b.onclick = () => { n = b.dataset.n; all.forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
    $('dlg').querySelectorAll('[data-k]').forEach(b => { b.onclick = () => { $('ok2').value = b.dataset.k; live(); }; });
    $('form').oninput = live; $('oday').onchange = live; live();
    if (old) $('delout').onclick = () => { const was = S.outings; close(); saveOutings(was.filter(p => p !== old)).then(ok => ok && toast(old.n + ' supprimé, objectifs remis', () => saveOutings(was))); };
    return () => {
      const k = extra(), day = $('oday').value, was = S.outings;
      if (!k) return 'Mets entre 100 et 2 000 kcal en plus.';
      const p = { id: old ? old.id : uid('o'), day, n, k, cuts: shareOut(day, k, old) };
      saveOutings([...was.filter(x => x !== old), p].sort((a, b) => a.day < b.day ? -1 : 1)).then(ok => ok && toast(`${n} prévu${n === 'Soirée' ? 'e' : ''} ${soon(day)}`, () => saveOutings(was)));
    };
  },
  // d: {food?, name?}
  product(d) {
    const f = d.food, v = f || d.read || {};
    dialog(`<h2>${f ? 'Modifier le produit' : 'Mon produit'}</h2><p id="howto">${d.read ? 'Lu sur ta photo. Vérifie avec l\'étiquette avant d\'enregistrer.' : d.code ? 'Ce produit n\'est pas dans la liste. Tu ne le remplis qu\'une fois.' : 'Recopie les valeurs de l\'étiquette pour 100 g.'}</p>${d.odd ? `<p class="warn">${ic('info')} Les calories ne collent pas avec les macros : relis bien les chiffres.</p>` : ''}${S.photo && !f ? `<button type="button" class="wide snap" id="snapcode">${ic('camera')} ${d.read ? 'Reprendre la photo' : 'Photographier le tableau nutritionnel'}</button>` : ''}<label>Nom<input id="pn" maxlength="120" autocomplete="off" value="${esc(v.n || d.name || '')}"></label><div class="two">` +
      [['k', 'Calories (kcal)'], ['p', 'Protéines (g)'], ['c', 'Glucides (g)'], ['f', 'Lipides (g)'], ['fi', 'Fibres (g), facultatif'], ['su', 'Dont sucres (g), facultatif'], ['sa', 'Sel (g), facultatif'], ['u', 'Une portion (g), facultatif']]
        .map(([m, t]) => `<label>${t}<input id="p${m}" inputmode="decimal" autocomplete="off" value="${esc(fr(v[m]))}"></label>`).join('') + '</div>',
      'Enregistrer', f ? '<button type="button" class="txt danger" id="delfood">Supprimer</button>' : '');
    if ($('snapcode')) $('snapcode').onclick = snap;
    if (f) $('delfood').onclick = () => { close(); dropFood(f); };
    return () => {
      const n = $('pn').value.trim(), b = {}, u = $('pu').value.trim();
      if (!n) return 'Donne un nom au produit.';
      for (const m of ['k', 'p', 'c', 'f']) if ((b[m] = J.num($('p' + m).value)) == null) return "Remplis les quatre valeurs avec des nombres. Mets 0 s'il n'y en a pas.";
      if (b.k > 950) return 'Les calories semblent trop hautes pour 100 g. Vérifie que ce ne sont pas des kJ.';
      if (b.p + b.c + b.f > 100.5) return 'Protéines, glucides et lipides dépassent 100 g pour 100 g.';
      for (const [m, t] of MORE) { const v = $('p' + m).value.trim(); if (v && ((b[m] = J.num(v)) == null || b[m] > 100)) return `${t} : mets un nombre de grammes pour 100 g, ou laisse vide.`; }
      if (b.su > b.c + 0.5) return 'Les sucres font partie des glucides : ils ne peuvent pas les dépasser.';
      if (u && !(b.u = weight(u))) return 'La portion doit être un nombre de grammes, ou rester vide.';
      const id = f ? f.id : uid('u'), code = f ? f.code : d.code, food = { id, n, ...b };
      saveDoc('foods', id, { n, ...b, ...(code ? { code } : {}) }).then(ok => ok && f && toast('Produit modifié'));
      if (!f) return () => open('food', { food, g: b.u });
    };
  },
  // Claude reads a photo of the plate, on the account of the person looking. d: {file}
  photo(d) {
    let foods = null, busy = null;
    const url = URL.createObjectURL(d.file);
    dialog(`<h2>Photo du repas</h2><img id="shown" alt="Ta photo"><label id="about">Précise ce qui ne se voit pas (facultatif)<input id="hint" maxlength="300" autocomplete="off" placeholder="Sauce à l'eau de coco, cuisson sans huile"></label><div id="read"></div>
      <p class="soft" id="wait">La photo est envoyée à Claude et compte dans ton utilisation. Elle n'est pas gardée dans le journal.</p>`, 'Analyser');
    $('shown').src = url;
    $('dlg').addEventListener('close', () => { URL.revokeObjectURL(url); if (busy) busy.abort(); }, { once: true });
    const picked = () => foods.flatMap((e, i) => {
      const raw = $('v' + i).value.trim(), g = weight(raw);
      if (raw === '' || J.num(raw) === 0) return [];
      // A weight typed by hand is a weighing: its range goes.
      return [{ ...e, g, r: g === e.g ? e.r : null, id: e.id }];
    });
    const live = () => { if (foods) { const l = picked().filter(e => e.g); $('live').textContent = `Total : ≈ ${nf(J.total(l).k)} kcal · ${line(J.total(l))}`; } };
    $('form').oninput = live;
    return () => {
      if (foods) {
        const out = picked();
        if (out.some(e => !e.g)) return badG;
        if (!out.length) return 'Garde au moins un aliment.';
        const t = S.target;
        if (t.for === 'meal') { S.draft.items.push(...out.map(e => pick(e, e.g))); toast('Ingrédients ajoutés'); }
        else addItems(out, 'Repas ajouté', t.day, t.slot);
        return;
      }
      if (busy) return null;
      busy = new AbortController();
      const mine = busy;
      $('ok').disabled = true; $('ok').textContent = 'Analyse en cours…';
      $('wait').textContent = 'Ça prend en général moins d\'une minute.';
      S.sample.json(PHOTO + ($('hint').value.trim() ? '\n\nPrécisions de la personne : ' + $('hint').value.trim() : ''), { images: d.file, signal: mine.signal }).then(l => {
        if (mine.signal.aborted) return;
        foods = J.seen(l).map(e => ({ id: uid('p'), ...e }));
        if (!foods.length) { foods = null; throw { code: 'nothing' }; }
        $('about').hidden = true; $('ok').textContent = 'Ajouter';
        $('wait').textContent = 'C\'est une estimation. Corrige les poids, surtout si tu as pesé. Mets 0 pour retirer un aliment.';
        $('read').innerHTML = foods.map((e, i) => `<label class="row"><span>${esc(e.n)}<br><small class="soft">${kcal(e)}, ${range(e)}</small></span><input id="v${i}" inputmode="decimal" autocomplete="off" value="${esc(e.g)}"> g</label>`).join('') + '<p class="tot" id="live"></p>';
        live(); settle();
      }).catch(e => {
        if (mine.signal.aborted) return;
        $('err').textContent = { nothing: 'Je ne reconnais pas de repas sur cette photo. Essaie de plus près, vue du dessus.', image_rejected: 'Cette image ne passe pas. Essaie une photo JPEG ou PNG.', rate_limited: 'Tu as atteint la limite d\'utilisation de Claude pour le moment. Réessaie plus tard.',
          not_granted: 'Tu n\'as pas autorisé la page à utiliser Claude. Recharge-la pour qu\'elle te le redemande.', images_unavailable: 'Les photos ne marchent pas ici. Essaie dans un navigateur.' }[e.code] || 'L\'analyse n\'a pas marché. Réessaie dans un instant.';
        $('wait').textContent = ''; $('ok').textContent = 'Réessayer';
      }).finally(() => { if (busy === mine) busy = null; if ($('ok') && !mine.signal.aborted) $('ok').disabled = false; });
      return null;
    };
  },
  // A sauce someone else cooked: ticked ingredients give a range. d: {food?, name?}
  guess(d) {
    const f = d.food, on = f ? f.ing : [];
    dialog(`<h2>${f ? 'Modifier le plat à peu près' : 'Plat à peu près'}</h2><p class="soft">Pour une sauce dont tu ne connais pas les doses. Pèse à part ce que tu peux trier (riz, viande) et note-le normalement.</p>
      <label>Nom<input id="xn" maxlength="80" autocomplete="off" placeholder="Sauce curry de maman" value="${esc(f ? f.n : d.name || '')}"></label><h3>Qu'est-ce qu'il y a dedans ?</h3><div class="ticks">` +
      Object.entries(J.SAUCE).map(([k, x]) => `<label><input type="checkbox" id="x-${k}" ${on.includes(k) ? 'checked' : ''}>${x.n}</label>`).join('') +
      `</div><label id="xthick">La sauce est<select id="xt">${opts([[0, 'Claire'], [1, 'Normale'], [2, 'Épaisse']], f ? f.thick : 1)}</select></label>` +
      (f ? '' : '<label>Sauce dans mon assiette, en grammes<input id="xg" inputmode="decimal" autocomplete="off"></label>') +
      '<p class="tot" id="live"></p>', f ? 'Enregistrer' : 'Ajouter', f ? '<button type="button" class="txt" id="real">J\'ai pesé la recette</button><button type="button" class="txt" id="delfood">Supprimer</button>' : '');
    const keys = () => Object.keys(J.SAUCE).filter(k => $('x-' + k).checked);
    const live = () => {
      const ing = keys(), g = f ? 100 : weight($('xg').value) || 100;
      $('xthick').hidden = !ing.some(k => J.SAUCE[k].thick);
      const e = ing.length && { ...J.guess(ing, Number($('xt').value)), g };
      $('live').textContent = e ? `${nf(g, 1)} g : ${kcal(e)}, ${range(e)}` : 'Coche au moins un ingrédient.';
    };
    $('form').oninput = live; live();
    if (f) {
      $('delfood').onclick = () => { close(); dropFood(f); };
      $('real').onclick = () => {
        close();
        S.draft = { n: f.n, from: f.id, cooked: '', items: f.ing.map(k => { const x = J.SAUCE[k]; return { id: x.id || 'x-' + k, n: x.n, k: x.k, p: x.p, c: x.c, f: x.f, g: '' }; }) };
        show('creer');
      };
    }
    return () => {
      const n = $('xn').value.trim(), ing = keys(), thick = Number($('xt').value), g = f ? 0 : weight($('xg').value);
      if (!n) return 'Donne un nom au plat.';
      if (!ing.length) return 'Coche au moins un ingrédient.';
      if (!f && !g) return badG;
      const id = f ? f.id : uid('u'), body = { n, ing, thick, ...J.guess(ing, thick) };
      saveDoc('foods', id, body).then(ok => ok && f && toast('Plat modifié'));
      if (!f) place({ id, ...body, g });
    };
  },
  // d: {meal, day, slot}: adjust the weights, then add to the day.
  meal(d) {
    const m = d.meal, items = m.items.map(fresh);
    dialog(`<div class="fh">${cover(m, 'pic')}<h2>${esc(m.n)}</h2></div><div class="quick">${[[0.5, 'La moitié'], [1, '1 fois'], [1.5, '1,5 fois'], [2, '2 fois']].map(([x, t]) => `<button type="button" class="tag" data-x="${x}">${t}</button>`).join('')}</div><p class="soft">Ajuste les poids si besoin. Vide ou 0 : l'aliment n'est pas ajouté.</p>` +
      items.map((e, i) => `<label class="row">${pic(e.n)}<span>${name(e)}</span><input id="g${i}" inputmode="decimal" autocomplete="off" value="${esc(fr(e.g))}"> g</label>`).join('') +
      slotSelect(d.slot, d.day) + '<p class="tot" id="live"></p>', 'Ajouter');
    const live = () => { const t = J.total(items.map((e, i) => ({ ...e, g: weight($('g' + i).value) || 0 }))); $('live').innerHTML = `<b>${nf(t.k)} kcal</b>${line(t)}`; };
    $('form').oninput = live; live();
    $('dlg').querySelectorAll('[data-x]').forEach(b => { b.onclick = () => { items.forEach((e, i) => { $('g' + i).value = fr(Math.round(e.g * b.dataset.x * 10) / 10); }); live(); }; });
    return () => {
      const out = [];
      for (const [i, e] of items.entries()) {
        const raw = $('g' + i).value.trim(), g = weight(raw);
        if (raw === '' || J.num(raw) === 0) continue;
        if (!g) return badG;
        out.push({ ...e, g });
      }
      if (!out.length) return 'Mets un poids à au moins un aliment.';
      addItems(out, m.n + ' ajouté', d.day, $('sl').value);
    };
  },
  parts() {
    let on = { ...S.parts };
    dialog(`<h2>Ce que j'utilise</h2><p class="soft">Ce que tu coupes disparaît de l'app. Tes données restent, tu les retrouves en le rallumant.</p><div id="sw"></div>`, 'Enregistrer');
    const draw = () => { $('sw').innerHTML = switches(on); $('sw').querySelectorAll('[data-part]').forEach(b => { b.onclick = () => { on = flip(on, b.dataset.part); $('err').textContent = ''; draw(); $('part-' + b.dataset.part).focus(); }; }); };
    draw();
    return () => on.food || on.gym ? () => { saveParts(on).then(ok => ok && toast('C\'est changé')); } : 'Garde au moins une partie.';
  },
  // What the '+' of the bar opens. d: {slot}
  plus(d) {
    const food = has('food'), last = S.weights[S.weights.length - 1], way = (id, cls, icon, title, sub = '') => `<button type="button" class="${cls}" id="${id}">${ic(icon)}<span>${title}${sub && `<small>${sub}</small>`}</span></button>`;
    dialog(`<h2>Ajouter</h2>${food ? `<div class="tags" role="group" aria-label="Repas">${slots(today(), d.slot).map(([s, t]) => `<button type="button" class="tag" data-slot="${s}" aria-pressed="${s === d.slot}">${t.replace('Petit-déjeuner', 'Petit-déj.')}</button>`).join('')}</div>` : ''}
      <div class="plus">${food ? way('to-food', 'w1', 'search', 'Un aliment', 'ou une marque') + way('to-say', 'w7', 'talk', 'Écrire ou dicter mon repas') + (S.photo ? way('to-photo', 'w2', 'camera', 'Photo du repas') : '') + (has('cook') ? way('to-dish', 'w3', 'book', 'Un de mes repas') : '') + way('to-scan', 'w4', 'code', S.photo ? 'Scanner un produit' : 'Code-barres') : ''}${way('to-kg', 'w5', 'kg', 'Mon poids', last ? nf(last.kg, 1) + ' kg' : '')}${has('gym') ? way('to-gym', 'w6', 'gym', 'Ma séance') + (food ? '' : way('to-tellgym', 'w7', 'talk', 'Écrire ou dicter ma séance')) : ''}${food ? way('to-out', 'w8', 'cal', 'Prévoir un resto ou une soirée') : ''}</div>`, '');
    $('ok').remove();
    let slot = d.slot;
    $('dlg').querySelectorAll('[data-slot]').forEach((b, _, all) => { b.onclick = () => { slot = d.slot = b.dataset.slot; all.forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
    const target = () => ({ for: 'day', day: today(), slot }), into = then => () => { close(); search(target(), then); };
    const on = (id, f) => { if ($(id)) $(id).onclick = f; };
    on('to-food', into()); on('to-dish', into('recette'));
    // The list opens only once there is a code or a photo: giving up leaves the person where they were.
    on('to-scan', () => { close(); open('scan', { target: target() }); });
    if ($('to-photo')) $('to-photo').onclick = () => { const t = target(); close(); actions.photo(); S.later = t; };
    on('to-say', () => { const t = target(); close(); search(t); open('say', { text: '' }); });
    on('to-out', () => { close(); actions.outing({}); });
    on('to-kg', () => { close(); open('weigh', { day: today() }); });
    on('to-gym', () => { close(); show('seance'); });
    on('to-tellgym', () => { close(); open('workout', { day: today(), text: '' }); });
    return () => null;
  },
  // A barcode typed, or read by Claude on a photo: a page cannot open the camera live here.
  // d.target: where the product goes, when the list is not open yet.
  scan(d = {}) {
    dialog(`<div class="codeart" aria-hidden="true">${Array.from({ length: 34 }, (_, i) => `<i style="width:${1 + (i * 7 + i % 3) % 4}px"></i>`).join('')}</div><h2>${S.photo ? 'Scanner un produit' : 'Code-barres'}</h2><p class="soft">${S.photo ? 'Prends en photo le code-barres ou le tableau nutritionnel. Ou tape les chiffres.' : 'Tape les chiffres sous les barres.'}</p>
      ${S.photo ? `<button type="button" class="wide snap" id="snapcode">${ic('camera')} Photo du produit</button>` : ''}<label>Chiffres du code-barres<input id="ean" inputmode="numeric" autocomplete="off" maxlength="14" placeholder="3229820019307"></label>`, 'Chercher');
    if (S.photo) $('snapcode').onclick = snap;
    ready('ean');
    return () => {
      const v = $('ean').value.replace(/\s/g, '');
      if (!/^\d{8,14}$/.test(v)) return 'Entre les 8 à 14 chiffres du code.';
      return () => { if (d.target) search(d.target); S.seg = 'aliment'; $('q').value = v; render(); };
    };
  },
  // d: {day}
  detail(d) {
    dialog(`<h2>Fibres, sucres et sel</h2><p class="soft">${dayName(d.day)}</p><div id="more3">${moreRows([d.day])}</div><p class="fine">${MARKS} Sources : <a href="https://www.anses.fr/fr/content/sucres-dans-lalimentation" target="_blank" rel="noopener">Anses</a> (sucres), <a href="https://www.anses.fr/fr/system/files/PASER-Fi-Fibres.pdf" target="_blank" rel="noopener">Afssa</a> (fibres), <a href="https://www.sante.fr/limiter-les-produits-sales-et-le-sel-pour-preserver-sa-sante" target="_blank" rel="noopener">Santé.fr</a> (sel).</p>`, '');
    $('ok').remove();
    return () => null;
  },
  // What can be done with a saved meal or an idea: long press, or the three dots. d: {id}
  mealmenu(d) {
    const m = allMeals().find(x => x.id === d.id);
    if (!m) return () => undefined;
    const row = (act, icon, title, cls = '') => `<button type="button" data-act="${act}" class="${cls}">${ic(icon)}<span>${title}</span></button>`;
    dialog(`<div class="fh">${cover(m, 'pic')}<h2>${esc(m.n)}</h2></div><div class="menu acts">${row('meal', 'plus', 'Ajouter à ma journée')}${row('editmeal', 'edit', m.idea ? 'Copier dans mes repas et modifier' : 'Modifier')}${row('love', 'heart', loved(m.id) ? 'Retirer des favoris' : 'Mettre en favori')}${row('drop', 'bin', 'Supprimer', 'danger')}</div>`, '');
    $('ok').remove();
    $('dlg').querySelectorAll('[data-act]').forEach(b => { b.onclick = () => { close(); b.dataset.act === 'drop' ? dropMeal(m.id) : actions[b.dataset.act]({ id: m.id }); }; });
    return () => null;
  },
  // The same for a meal of the day. d: {slot, day}
  slotmenu(d) {
    const row = (act, icon, title, cls = '') => `<button type="button" data-act="${act}" class="${cls}">${ic(icon)}<span>${title}</span></button>`;
    dialog(`<div class="fh">${picOf(slotOf(d.day, d.slot))}<div><h2>${slotName(d.slot, d.day)}</h2><p class="soft">${contents(slotOf(d.day, d.slot))}</p></div></div><div class="menu acts">${row('move', 'move', 'Déplacer')}${row('keep', 'book', 'Enregistrer dans mes repas')}${row('drop', 'bin', 'Supprimer', 'danger')}</div>`, '');
    $('ok').remove();
    $('dlg').querySelectorAll('[data-act]').forEach(b => { b.onclick = () => { const a = b.dataset.act; close(); if (a === 'move') open('move', d); else if (a === 'keep') actions.keep({ s: d.slot }); else changeMeal(d.day, d.slot, null); }; });
    return () => null;
  },
  // d: {slot, day}: the meal was written in the wrong place.
  move(d) {
    const free = freeSnack(d.day), list = slots(d.day, free).filter(([s]) => s !== d.slot);
    dialog(`<h2>Déplacer : ${slotName(d.slot, d.day).toLowerCase()}</h2><p class="soft">${contents(slotOf(d.day, d.slot))}</p><div class="menu">${list.map(([s, t]) => { const n = slotOf(d.day, s); return `<button type="button" data-to="${s}"><span>${t}<small>${n.length ? 'S\'ajoute à ' + contents(n) : 'Vide'}</small></span>${ic('right')}</button>`; }).join('')}</div>`, '');
    $('ok').remove();
    $('dlg').querySelectorAll('[data-to]').forEach(b => { b.onclick = () => { close(); changeMeal(d.day, d.slot, b.dataset.to); }; });
    return () => null;
  },
  sort() {
    dialog('<h2>Trier</h2><div class="picks">' + SORTS.map(([k, t]) => `<label><input type="radio" name="by" value="${k}" ${S.sort === k ? 'checked' : ''}>${t}</label>`).join('') + '</div>', 'Appliquer');
    return () => { S.sort = $('form').elements.by.value; };
  },
  // The photo of the recipe being written.
  cover() {
    const d = S.draft, set = img => { d.img = img; close(); drawBuilder(); };
    dialog(`<h2>Photo du repas</h2><div class="pics">${S.assets ? `<button type="button" class="own" id="mypic">${ic('camera')}Ma photo</button>` : ''}<button type="button" class="own auto" data-img="">${ic('spark')}Choisie d'après les ingrédients</button>${RECIPES.map(r => `<button type="button" data-img="${r.img}" aria-pressed="${d.img === r.img}" aria-label="${esc(r.n)}">${image(`photos/${r.img}.jpg`, '')}</button>`).join('')}</div>`, '');
    $('ok').remove();
    $('dlg').querySelectorAll('[data-img]').forEach(b => { b.onclick = () => set(b.dataset.img); });
    if (S.assets) $('mypic').onclick = () => { $('cover').value = ''; $('cover').click(); };
    return () => null;
  },
  data() {
    const people = { ...THUMBS_BY, ...Object.fromEntries(RECIPES.map(r => [r.by, r.src])) };
    dialog(`<h2>Mes données</h2><div class="trio">${[[S.days.size, 'jours lus'], [S.meals.length, 'repas enregistrés'], [S.weights.length, 'pesées']].map(([n, t]) => `<span><b>${nf(n)}</b>${t}</span>`).join('')}</div>
      <p>${S.trial ? 'Mode essai : ton journal est gardé seulement dans ce navigateur. Il peut disparaître (données du navigateur effacées, app pas ouverte pendant longtemps) et ne suit pas sur un autre appareil.' : 'Ton journal, tes repas, tes pesées et tes séances sont enregistrés dans ton compte Claude, liés à cette page. Toi seul y as accès.'}</p>${S.trial ? '<button type="button" class="txt danger" id="wipe">' + ic('bin') + ' Tout effacer</button>' : ''}
      <h3>D'où viennent les aliments</h3><p class="soft">3 479 aliments de base : table Ciqual de l'Anses. Plus de 206 000 produits vendus en France : <a href="https://fr.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a>, licence ODbL, copie du 24 décembre 2026. Fibres, sucres et sel : connus pour la plupart, pas pour tous.</p>
      <h3>Photos</h3><p class="soft">Licence CC BY 2.0, recadrées, par ${Object.entries(people).map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join(', ')}. Icônes : Lucide.</p>`, '');
    $('ok').remove();
    if (S.trial) $('wipe').onclick = () => { const b = $('wipe'); if (b.dataset.sure) { LocalStore.clear(); location.reload(); } else { b.dataset.sure = 1; b.textContent = 'Toucher encore pour tout effacer'; } };
    return () => null;
  },
  look() {
    const now = lookNow;
    dialog('<h2>Thème</h2><p class="soft">La couleur de l\'anneau, du bouton d\'ajout et des repères.</p><div class="looks">' + LOOKS.map(([k, t]) => `<button type="button" data-look="${k}" aria-pressed="${k === now()}"><i></i>${t}</button>`).join('') + '</div>', 'Garder');
    const before = now(), all = $('dlg').querySelectorAll('[data-look]');
    all.forEach(b => { b.onclick = () => { wear(b.dataset.look); all.forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
    $('cancel').onclick = () => { wear(before); close(); };
    return () => { saveDoc('profile', 'look', { look: now() }); };
  },
  weigh(d) {
    const old = S.weights.find(x => x.day === d.day);
    const last = old || S.weights.filter(x => x.day < d.day).pop();
    dialog(`<h2>Mon poids, ${dayName(d.day).toLowerCase()}</h2><label class="dose"><input id="kg" inputmode="decimal" autocomplete="off" aria-label="Poids en kg" value="${last ? esc(fr(last.kg)) : ''}"><span>kg</span></label><div class="ruler" aria-hidden="true"></div>`, 'Enregistrer', old ? '<button type="button" class="txt danger" id="delkg">Supprimer</button>' : '');
    ruler($('dlg').querySelector('.ruler'), $('kg'), last ? last.kg : lastKg() || 70);
    if (old) $('delkg').onclick = async () => { close(); if (await saveDoc('weights', d.day, null)) toast('Pesée supprimée', () => saveDoc('weights', d.day, old)); };
    return () => {
      const kg = J.num($('kg').value);
      if (!kg || kg < 20 || kg > 400) return 'Entre ton poids en kg, par exemple 78,4.';
      saveDoc('weights', d.day, { day: d.day, kg }).then(ok => ok && toast('Poids noté'));
    };
  },
};
// The colour follows the account; this browser also remembers it, to avoid a flash at load.
const lookNow = () => document.documentElement.dataset.look || LOOKS[0][0];
function wear(look) {
  if (!LOOKS.some(x => x[0] === look)) return;
  document.documentElement.dataset.look = look;
  try { localStorage.look = look; } catch {}
}
// A ruler to drag under a weight field: 10 px for 0.1 kg. Pointer events, so a finger and a mouse do the same.
function ruler(el, input, v) {
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, bound = x => Math.min(400, Math.max(20, x));
  let from = null, speed = 0, frame = 0;
  const draw = () => {
    const mid = el.clientWidth / 2, n = Math.ceil(mid / 100) + 1, kg = Math.round(v);
    el.style.setProperty('--x', mid - v * 100 % 100 - 1 + 'px');
    el.innerHTML = Array.from({ length: 2 * n + 1 }, (_, i) => kg - n + i).map(k => `<span style="left:${mid + (k - v) * 100}px">${k}</span>`).join('');
  };
  const move = x => { v = bound(x); draw(); input.value = fr(Math.round(v * 10) / 10); $('err').textContent = ''; };
  const rest = () => { if (from) return; move(Math.round(v * 10) / 10); };
  // After a quick flick the ruler keeps going and slows down.
  const glide = () => { if (!el.isConnected) return; speed *= 0.94; if (Math.abs(speed) < 0.004) return rest(); move(v + speed); frame = requestAnimationFrame(glide); };
  el.onpointerdown = ev => { if (ev.button) return; ev.preventDefault(); cancelAnimationFrame(frame); speed = 0; from = { x: ev.clientX, v, last: ev.clientX, at: ev.timeStamp }; el.setPointerCapture(ev.pointerId); };
  el.onpointermove = ev => {
    if (!from) return;
    if (document.activeElement === input) input.blur();
    const dt = ev.timeStamp - from.at;
    if (dt > 0) { speed = (from.last - ev.clientX) / 100 * Math.min(1, 16 / dt); from.last = ev.clientX; from.at = ev.timeStamp; }
    move(from.v + (from.x - ev.clientX) / 100);
  };
  el.onpointerup = el.onpointercancel = ev => {
    if (!from) return;
    const moved = v !== from.v, held = ev.timeStamp - from.at > 80; from = null;
    if (moved) calm || held ? rest() : glide();
  };
  input.addEventListener('input', () => { const kg = J.num(input.value); cancelAnimationFrame(frame); if (kg >= 20 && kg <= 400) { v = kg; draw(); } });
  draw();
}
function dialog(html, ok, extra = '') {
  $('dlg').innerHTML = `<form id="form" novalidate>${html}<p class="err" id="err" role="alert"></p><div class="end">${extra}<button type="button" class="txt" id="drop">Annuler</button><button class="pill" id="ok">${ok}</button></div><button type="button" class="round" id="cancel" aria-label="Fermer">${ic('x')}</button></form>`;
  // Opening a sheet puts the focus on its first field, so it stays inert for that moment on a phone.
  // A sheet with a field to type in sits above the place of the keyboard from the start, so nothing moves when it comes.
  $('dlg').classList.toggle('up', !MOUSE && !!$('form').querySelector(TEXT)); $('dlg').classList.remove('typing');
  $('form').inert = !MOUSE;
  if (!$('dlg').open) $('dlg').showModal();
  $('form').inert = false;
  if (!MOUSE) $('dlg').focus();
  $('cancel').onclick = close; $('drop').onclick = () => $('cancel').click();
}
// As low as the keyboard allows: it takes a bit more than the bottom third. Again when the content of a sheet changes.
// high: right at the top, for a list that grows and shrinks while one types.
function settle(high) {
  if ($('dlg').matches('.up')) $('dlg').style.setProperty('--top', (high ? 14 : Math.max(14, Math.round(innerHeight * 0.62 - $('form').offsetHeight - 48))) + 'px');
}
function open(type, data) {
  S.dlg = { type, data };
  const submit = forms[type](data);
  settle();
  $('form').onsubmit = ev => {
    ev.preventDefault();
    const r = submit();
    if (r === null) return;
    if (typeof r === 'string') { $('err').textContent = r; return; }
    close(); render();
    if (r) r();
  };
}
// While someone types, the other buttons of the sheet make room for 'Annuler'.
if (!MOUSE) {
  // The bottom buttons keep the field focused until the click, or they would change under the finger.
  $('dlg').addEventListener('mousedown', ev => { if (ev.target.closest('.end')) ev.preventDefault(); });
  $('dlg').addEventListener('focusin', ev => { if (ev.target.matches(TEXT)) $('dlg').classList.add('typing'); });
  $('dlg').addEventListener('focusout', ev => { if (!(ev.relatedTarget && ev.relatedTarget.matches(TEXT))) $('dlg').classList.remove('typing'); });
}
function close() { S.dlg = null; $('dlg').close(); }
$('dlg').addEventListener('input', () => { $('err').textContent = ''; });
$('dlg').addEventListener('close', () => { if (!$('dlg').open) S.dlg = null; });

// then: 'recette', to open the list on the recipes.
function search(target, then) {
  if (target.for === 'day' && target.day !== S.day) { S.day = target.day; S.follow = target.day === today(); watchDay(); }
  S.target = target; S.more = false; S.only = ''; S.seg = then || 'aliment'; $('q').value = '';
  if (S.view !== 'pick') S.pickFrom = target.for === 'meal' ? 'creer' : S.view;
  show('pick');
  if (target.for !== 'day') ready('q');
}
function go(day, view = 'journal') {
  S.day = day; S.follow = day === today();
  S.week = null; S.bar = null; watchDay(); show(view);
}
function openMeal(m, day, slot) {
  if (m.cooked) open('food', { food: mealFood(m), hint: m.cooked, day, slot });
  else open('meal', { meal: m, day, slot });
}
const actions = {
  prev: () => go(J.shiftDay(S.day, -1)),
  next: () => go(J.shiftDay(S.day, 1)),
  nav: d => { if (d.to === 'suivi') S.tab = 'poids'; if (d.to === 'seance' && S.log) return show('carnet'); show(d.to); },
  goals: () => { S.aim = 'actuel'; show(profile() || S.goals ? 'objectifs' : 'infos'); },
  pickday: d => { S.day = d.day; S.follow = d.day === today(); watchDay(); render(); },
  slot: d => { if (slotOf(S.day, d.s).length) { unfold(S.day, d.s); show('journal'); $('slot-' + d.s).scrollIntoView({ block: 'center' }); } else actions.add(d); },
  fold: d => { const k = S.day + d.s; if (S.open.has(k)) { S.open.delete(k); unfold(S.day, ''); } else unfold(S.day, d.s); render(); },
  review: () => { S.tab = 'repas'; S.span = 7; S.week = S.bar = null; show('suivi'); },
  tab: d => { S.tab = d.v; S.bar = null; render(); enter(); },
  week: d => { S.week = J.shiftDay(S.week || today(), Number(d.n)); S.bar = null; render(); enter(); },
  bar: d => { S.bar = d.v; render(); },
  aim: d => { S.aim = d.v; drawGoals(); enter(); },
  pace: d => {
    $('bpace').value = d.v; S.typed = true;
    for (const b of $('objectifs').querySelectorAll('.paces button')) b.setAttribute('aria-pressed', b.dataset.v === d.v);
    const b = body();
    if (b && b.pace < 0 && thin(b)) { $('gerr').textContent = 'Ton poids est déjà bas pour ta taille : je ne calcule pas de perte. Parles-en à un médecin.'; return; }
    $('gerr').textContent = '';
    if (b) { const g = J.goals(b); for (const m in g) $('g' + m).value = g[m]; }
    goalSum();
  },
  data: () => open('data'),
  look: () => open('look'),
  seg: d => { S.seg = d.v; render(); },
  only: d => { S.only = S.only === d.v ? '' : d.v; render(); },
  scan: () => open('scan'),
  cat: d => { S.cat = d.v; render(); },
  sort: () => open('sort'),
  cover: () => open('cover'),
  dcat: d => { const c = S.draft.cat || ''; S.draft.cat = c.includes(d.v) ? c.replace(d.v, '') : c + d.v; for (const b of $('creer').querySelectorAll('[data-do=dcat]')) b.setAttribute('aria-pressed', S.draft.cat.includes(b.dataset.v)); },
  dish: d => { S.dish = d.id; S.from = S.view === 'accueil' ? 'accueil' : 'repas'; show('recette'); },
  leave: () => show(S.from),
  love: d => saveTaste({ loved: loved(d.id) ? S.loved.filter(x => x !== d.id) : [...S.loved, d.id] }),
  parts: () => open('parts', {}),
  begin: () => { const w = S.wish; S.wish = null; saveParts(w); },
  shop: () => open('say', { text: '', stock: 1 }),
  stockitem: d => open('stockitem', { id: d.id }),
  refill: d => { const x = S.pantry.find(p => p.id === d.id); if (x) { const now = stock().find(p => p.id === d.id), g = x.full + now.left; savePantry([{ id: x.id, body: { ...shelfItem(x, g, g), full: x.full } }], brief(x.n) + ' : acheté'); } },
  unstock: d => { const x = S.pantry.find(p => p.id === d.id); if (x) savePantry([{ id: x.id, body: null }], brief(x.n) + ' retiré'); },
  shelf: d => { S.shelf = d.v; S.cat = S.sort = S.find = $('find').value = ''; render(); enter(); },
  mealmenu: d => open('mealmenu', { id: d.id }),
  unhide: () => saveTaste({ hidden: [] }),
  dropsaved: d => dropMeal(d.id),
  dropdish: d => { show(S.from); dropMeal(d.id); },
  add: d => search({ for: 'day', day: S.day, slot: d.s }),
  snack: () => search({ for: 'day', day: S.day, slot: freeSnack(S.day) }),
  edit: d => { const e = entriesOf(S.day).find(x => x.key === d.k); if (e) open('food', { food: e, g: e.g, day: S.day, slot: J.slotOf(e), key: d.k }); },
  dropmeal: d => changeMeal(S.day, d.s, null),
  movemeal: d => { slipBack(); open('move', { day: S.day, slot: d.s }); },
  del: d => { const e = entriesOf(S.day).find(x => x.key === d.k); if (e) change(S.day, d.k, e, null, e.n + ' supprimé'); },
  again: d => addItems(slotOf(J.shiftDay(S.day, -1), d.s), slotName(d.s, S.day) + ' repris', S.day, d.s),
  copyday: () => addItems(entriesOf(J.shiftDay(S.day, -1)), 'Journée copiée'),
  totoday: () => { const items = entriesOf(S.day); go(today()); addItems(items, 'Journée copiée'); },
  keep: d => { S.draft = { n: '', items: slotOf(S.day, d.s).map(e => pick(e, e.g)), cooked: '', cat: SNACKS.includes(d.s) ? 'c' : d.s }; show('creer'); ready('mn'); },
  hit: d => { const f = S.rows[d.i]; open('food', { food: pick(f, f.g), g: f.g || lastG(f.id) || f.u }); },
  quick: d => place(S.rows[d.i]),
  more: () => { S.more = true; render(); },
  new: () => { const q = $('q').value.trim(); open('product', /^\d{8,14}$/.test(q) ? { code: q } : { name: q }); },
  photo: () => { S.later = null; $('shot').value = ''; $('shot').click(); },
  say: d => open('say', { text: $('q').value.trim(), now: $('q').value.trim() ? 1 : 0 }),
  outing: d => { if (!S.goals) { toast('Choisis d\'abord ton but'); return actions.goals(); } open('outing', { id: d.id, day: d.day }); },
  guess: () => open('guess', { name: $('q').value.trim() }),
  done: () => show(S.pickFrom || 'journal'),
  meal: d => { const m = allMeals().find(x => x.id === d.id), t = S.view === 'pick' && S.target; if (m) openMeal(m, t ? t.day : today(), t ? t.slot : nowSlot()); },
  build: () => { S.draft = { n: '', items: [], cooked: '' }; show('creer'); ready('mn'); },
  // An idea is copied: the original stays.
  editmeal: d => { const m = allMeals().find(x => x.id === d.id); if (m) { S.draft = { id: m.idea ? undefined : m.id, n: m.n, items: m.items.map(e => ({ ...fresh(e) })), cooked: m.cooked || '', img: m.img, cat: catOf(m), steps: m.steps }; show('creer'); } },
  additem: () => search({ for: 'meal' }),
  portion: d => { const e = S.draft.items[d.i], g = weight(e.g); open('food', { food: pick(e, g), g, item: Number(d.i) }); },
  dropitem: d => { S.draft.items.splice(d.i, 1); drawBuilder(); },
  quitbuild: () => { S.draft = null; show('repas'); },
  savemeal: saveMeal,
  detail: () => open('detail', { day: S.day }),
  tip: () => { S.tip++; render(); },
  same: () => { const h = S.usual; if (h) addItems(h.items, h.name + (h.slot === 'c' ? ' notée' : ' noté'), today(), h.slot); },
  tune: () => { const h = S.usual; if (h) open('meal', { meal: { n: h.name, items: h.items }, day: today(), slot: h.slot }); },
  skip: () => { S.skip = today() + nowSlot(); try { localStorage.skip = S.skip; } catch {} render(); },
  // One food: its weight can still change. Two: the sheet of a meal.
  end: d => {
    const x = S.ends && S.ends[d.i];
    if (!x) return;
    if (x.items.length === 1) return open('food', { food: pick(x.items[0], x.items[0].g), g: x.items[0].g, day: today(), slot: nowSlot() });
    open('meal', { meal: { n: x.items.map(e => e.t).join(' et '), items: x.items.map(e => pick(e, e.g)) }, day: today(), slot: nowSlot() });
  },
  delmeal: () => { const { id } = S.draft; S.draft = null; show('repas'); dropMeal(id); },
  span: d => { S.span = Number(d.v); S.bar = S.week = null; if (S.span === 90 || !S.span) allDays(); render(); },
  open: d => go(d.day),
  weigh: d => open('weigh', { day: d.day || today() }),
  keepgoals: async () => { const g = { ...S.goals, asked: today() }; if (await saveDoc('profile', 'goals', g)) { S.goals = g; freshGoals(); render(); toast('Objectifs gardés. J\'en reparle dans une semaine.'); } },
  apply: async () => {
    const r = review(), old = S.goals;
    if (!r) return render();
    const g = { ...r.g, body: r.b, at: today() };
    const put = async x => { if (await saveDoc('profile', 'goals', x)) { S.goals = x; S.typed = false; freshGoals(); render(); return true; } };
    if (await put(g)) toast('Objectifs mis à jour', () => put(old));
  },
  saveme: async () => {
    const b = body();
    $('berr').textContent = b ? '' : 'Vérifie ton âge (18 ans ou plus), ta taille en cm et ton poids en kg.';
    if (!b) return;
    if (b.pace < 0 && thin(b)) { $('berr').textContent = 'Ton poids est déjà bas pour ta taille : je ne calcule pas de perte. Parles-en à un médecin.'; return; }
    const { fix, ...me } = b, at = today(), kg = lastKg(), called = $('bname').value.trim();
    if (called) me.name = called;
    const g = { ...J.goals(b), body: b, at };
    if (!await saveDoc('profile', 'me', { ...me, at }) || !await saveDoc('profile', 'goals', g)) return;
    S.me = { ...me, at }; S.goals = g;
    if (b.kg !== kg || !S.weights.length) { if (!await saveDoc('weights', at, { day: at, kg: b.kg })) return; S.weights = [...S.weights.filter(x => x.day !== at), { day: at, kg: b.kg }]; }
    S.typed = false; S.aim = 'actuel';
    if (S.view === 'infos') show('objectifs');
    toast('Profil enregistré, objectifs calculés');
  },
  savegoals: async () => {
    const g = {};
    for (const m of ['k', 'p', 'c', 'f']) g[m] = J.num($('g' + m).value);
    const bad = Object.values(g).includes(null) || g.k < 800 || g.k > 10000;
    $('gerr').textContent = bad ? 'Remplis les quatre objectifs avec des nombres (au moins 800 kcal).' : '';
    if (bad) return;
    const b = body() || (S.goals && S.goals.body);
    if (b) g.body = b;
    g.at = today();
    if (!await saveDoc('profile', 'goals', g)) return;
    S.goals = g;
    // The profile keeps the same pace as the goals.
    if (S.me && b && b.pace !== S.me.pace) { const me = { ...S.me, pace: b.pace }; if (await saveDoc('profile', 'me', me)) S.me = me; }
    S.typed = false; S.aim = 'actuel';
    if (S.view === 'objectifs') show('objectifs');
    toast('Objectifs enregistrés');
  },
};
const gym = Gym({ $, S, esc, nf, fr, plural, uid, today, btn, put, saveDoc, toast, dialog, open, close, render, show, curve, ic, head, seg, ready });
Object.assign(actions, gym.actions); Object.assign(forms, gym.forms);
document.querySelector('main').addEventListener('click', ev => {
  const b = ev.target.closest('[data-do]');
  if (b) actions[b.dataset.do](b.dataset);
});
// A meal pulled to the left shows what can be done with it, like a conversation in Messages. Pulled all the way, it goes.
let slip = null, slid = false;
const slipTo = (el, x) => { el.style.transform = x ? `translateX(${x}px)` : ''; };
function slipBack() {
  const el = document.querySelector('.slipped');
  if (!el) return;
  slipTo(el, 0); el.classList.remove('slipped', 'far');
  setTimeout(() => { if (!el.classList.contains('slipped')) el.querySelector('.under')?.remove(); }, 250);
}
document.querySelector('main').addEventListener('pointerdown', ev => {
  slid = false;
  const el = ev.target.closest('[data-slip],[data-swipe]'), out = document.querySelector('.slipped');
  if (out && out !== el) slipBack();
  if (el && !ev.button && !ev.target.closest('.under,.inside')) slip = { el, x: ev.clientX, y: ev.clientY, from: el === out ? -SLIP : 0, on: false };
});
const SLIP = 176;
document.addEventListener('pointermove', ev => {
  if (!slip) return;
  const dx = ev.clientX - slip.x, dy = ev.clientY - slip.y, { el } = slip;
  if (!slip.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { slip = null; return; }
    if (Math.abs(dx) < 8 || (dx > 0 && !slip.from)) return;
    slip.on = slid = true; el.setPointerCapture(ev.pointerId); el.classList.add('slipped', 'held');
    if (!el.querySelector('.under')) el.insertAdjacentHTML('beforeend', `<div class="under">${el.dataset.swipe ? btn('editmeal', ic('edit') + 'Modifier', `data-id="${esc(el.dataset.swipe)}"`) + btn('dropsaved', ic('bin') + 'Supprimer', `data-id="${esc(el.dataset.swipe)}"`)
      : btn('movemeal', ic('move') + 'Déplacer', `data-s="${el.dataset.slip}"`) + btn('dropmeal', ic('bin') + 'Supprimer', `data-s="${el.dataset.slip}"`)}</div>`);
  }
  slip.at = Math.min(0, slip.from + dx); slipTo(el, slip.at);
  el.classList.toggle('far', -slip.at > el.offsetWidth * 0.7);
});
const slipEnd = ev => {
  const s = slip; slip = null;
  if (!s) return;
  if (!s.on) { if (s.from) { slid = true; slipBack(); } return; }
  s.el.classList.remove('held');
  if (ev.type === 'pointerup' && s.el.classList.contains('far')) { slipTo(s.el, -innerWidth); const day = S.day; setTimeout(() => (s.el.dataset.swipe ? dropMeal(s.el.dataset.swipe) : changeMeal(day, s.el.dataset.slip, null)).then(() => s.el.isConnected && slipBack()), 200); } // It leaves first, then the day changes.
  else if (s.at < (s.from ? -SLIP * 0.75 : -SLIP * 0.35)) slipTo(s.el, -SLIP);
  else slipBack();
};
document.addEventListener('pointerup', slipEnd); document.addEventListener('pointercancel', slipEnd);
// A finger that stays on a meal opens what can be done with it. A right click does the same.
let hold = 0, held = null;
const letGo = () => { clearTimeout(hold); held?.el.classList.remove('press'); held = null; };
function holdMenu(el) {
  letGo(); slip = null; slid = true; // the click that follows is not a tap
  if (S.dlg) return;
  if (el.dataset.hold) open('mealmenu', { id: el.dataset.hold }); else open('slotmenu', { day: S.day, slot: el.dataset.slip });
}
const holdable = t => t.closest('.under,.inside,.add,.dots,.heart') || t.closest('.slipped') ? null : t.closest('[data-hold],[data-slip]');
document.querySelector('main').addEventListener('pointerdown', ev => {
  letGo();
  const el = !ev.button && holdable(ev.target);
  if (!el) return;
  held = { el, x: ev.clientX, y: ev.clientY }; el.classList.add('press');
  hold = setTimeout(() => holdMenu(el), 450);
});
document.addEventListener('pointermove', ev => { if (held && Math.hypot(ev.clientX - held.x, ev.clientY - held.y) > 8) letGo(); });
document.addEventListener('pointerup', letGo); document.addEventListener('pointercancel', letGo);
document.querySelector('main').addEventListener('contextmenu', ev => { const el = holdable(ev.target); if (el) { ev.preventDefault(); holdMenu(el); } });
// The click that ends a pull is not a tap.
document.querySelector('main').addEventListener('click', ev => { if (slid) { slid = false; ev.stopPropagation(); ev.preventDefault(); } }, true);
document.querySelector('main').addEventListener('change', ev => {
  if (ev.target.id === 'date' && ev.target.value) go(ev.target.value);
  if (ev.target.id === 'into') { S.target.slot = ev.target.value; render(); }
});
$('accueil').addEventListener('click', ev => { const b = ev.target.closest('[data-part]'); if (b) { S.wish = flip(S.wish, b.dataset.part); render(); } });
$('repas').addEventListener('input', ev => { if (ev.target.id === 'find') { S.find = ev.target.value; render(); } });
$('dock').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.id === 'plus') return open('plus', { slot: nowSlot() });
  if (b.dataset.tab === 'accueil' && S.view === 'accueil' && S.day !== today()) return go(today(), 'accueil');
  show(b.dataset.tab === 'repas' && S.draft ? 'creer' : b.dataset.tab);
});
// A photo of the groceries becomes a sentence, read and checked like one that was typed.
$('bags').addEventListener('change', async () => {
  const file = $('bags').files[0], b = $('snapbags'), dlg = S.dlg, label = b && b.innerHTML, still = () => S.dlg === dlg && $('snapbags') === b;
  if (!file || !b) return;
  b.disabled = true; $('err').textContent = ''; b.textContent = 'Lecture de la photo, moins d\'une minute…';
  try {
    const said = J.shopping(await S.sample.json(BAGS, { images: file }));
    if (!still()) return;
    if (!said) $('err').textContent = 'Je ne reconnais pas d\'aliment sur cette photo. Reprends-la de plus près, bien à plat.';
    else { $('told').value = dlg.data.text = said; dlg.data.read(); }
  } catch (e) { if (still()) $('err').textContent = e && e.code === 'rate_limited' ? 'Tu as atteint la limite d\'utilisation de Claude pour le moment. Écris tes courses à la main.' : 'La lecture n\'a pas marché. Réessaie, ou écris tes courses à la main.'; }
  finally { if (still()) { b.disabled = false; b.innerHTML = label; } }
});
// One photo of a pack: the barcode finds the product, the table of values creates it.
$('code').addEventListener('change', async () => {
  const file = $('code').files[0], b = $('snapcode'), dlg = S.dlg, label = b && b.innerHTML, still = () => S.dlg === dlg && $('snapcode') === b;
  if (!file || !b) return;
  b.disabled = true; $('err').textContent = ''; b.textContent = 'Lecture de la photo…';
  try {
    const r = J.pack(await S.sample.json(PACK, { images: file }));
    if (!still()) return;
    const d = dlg.data || {}, code = r.code || d.code || '';
    if (dlg.type === 'product') {
      if (r.food) open('product', { ...d, code, read: { ...r.food, n: $('pn').value.trim() || r.food.n }, odd: r.odd });
      else $('err').textContent = 'Je ne lis pas le tableau en entier. Reprends la photo de face et de plus près, ou recopie les valeurs.';
    } else if (code && (byCode(code) || S.mb < 15 && !S.allBrands && !r.food)) { $('ean').value = code; $('form').requestSubmit(); }
    else if (code || r.food) { if (d.target) search(d.target); open('product', { code, read: r.food, odd: r.odd }); }
    else $('err').textContent = 'Je n\'arrive pas à lire cette photo. Prends de plus près le code-barres ou le tableau, ou tape les chiffres.';
  } catch (e) { if (still()) $('err').textContent = e && e.code === 'rate_limited' ? 'Tu as atteint la limite d\'utilisation de Claude pour le moment. Remplis à la main.' : 'La lecture n\'a pas marché. Réessaie, ou remplis à la main.'; }
  finally { if (still()) { b.disabled = false; b.innerHTML = label; } }
});
$('cover').addEventListener('change', async () => {
  const file = $('cover').files[0];
  if (!file || !S.draft) return;
  const d = S.draft;
  $('mypic').disabled = true; $('mypic').textContent = 'Envoi…';
  try {
    // A phone photo is several MB: a 1000 px square is enough.
    const img = await createImageBitmap(file), side = Math.min(img.width, img.height), c = document.createElement('canvas');
    c.width = c.height = Math.min(1000, side);
    c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, c.width, c.height);
    d.img = 'a:' + (await S.assets.upload(await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82)))).id;
    if (S.dlg && S.dlg.type === 'cover') close();
    if (S.view === 'creer' && S.draft === d) drawBuilder();
  } catch { if ($('mypic')) { $('mypic').disabled = false; $('mypic').textContent = 'Réessayer'; $('err').textContent = 'La photo n\'a pas pu être envoyée.'; } }
});
$('shot').addEventListener('change', () => { const file = $('shot').files[0]; if (!file) return; if (S.later) search(S.later); S.later = null; open('photo', { file }); });
$('qbox').insertAdjacentHTML('afterbegin', ic('search'));
let typing;
$('q').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { S.more = false; render(); }, 120); });
$('q').addEventListener('keydown', ev => { if (ev.key === 'Enter') { clearTimeout(typing); render(); if ($('q').value.trim() && $('hit0')) $('hit0').click(); ev.preventDefault(); } });
// A page left open overnight moves to the new day by itself.
const roll = () => { if (S.follow && !S.dlg && ['accueil', 'journal'].includes(S.view) && S.day !== today()) go(today(), S.view); else render(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) roll(); });
setInterval(roll, 60000);
addEventListener('resize', () => { if (S.view === 'suivi') { const c = $('curve'); if (c) { c.last = null; drawCurve(); } } if (S.view === 'progres') { $('progres').last = null; render(); } });

// ---------- Loading ----------
const lost = () => note('La connexion à ton journal est coupée. Recharge la page.', 'load');
function watchDay() {
  if (!S.db || watched === S.day) return;
  watched = S.day;
  subs.forEach(stop => stop());
  subs = [S.day, J.shiftDay(S.day, -1)].map(day => col('days').doc(day).onSnapshot(s => {
    S.days.set(day, s.exists ? s.data().entries : {});
    if (s.exists || !s.metadata.fromCache) { const first = !S.ready.size; S.ready.add(day); if (first && ['accueil', 'journal'].includes(S.view)) enter(); }
    if (!s.metadata.fromCache && $('note').dataset.k === 'load') note('');
    render();
  }, lost));
}
// The page follows the last 120 days; the long periods read the rest once.
function allDays() {
  if (S.whole || !S.db) return;
  S.whole = true;
  let stop = () => {};
  stop = col('days').orderBy('day', 'desc').limit(1000).onSnapshot(s => { for (const d of s.docs) if (!S.days.has(d.id)) S.days.set(d.id, d.data().entries); render(); setTimeout(() => stop()); }, () => { S.whole = false; });
}
async function loadFoods() {
  try {
    const r = await fetch('foods.json');
    if (!r.ok) throw r.status;
    S.ciqual = (await r.json()).map(J.index); S.byId = new Map(S.ciqual.map(f => [f.id, f])); render();
    let done = 0;
    for (const file of ['brands-1.csv', 'brands-2.csv']) {
      const res = await fetch(file);
      if (!res.ok) throw res.status;
      const reader = res.body.getReader(), text = new TextDecoder();
      let all = '';
      for (let part; !(part = await reader.read()).done;) {
        all += text.decode(part.value, { stream: true }); done += part.value.length;
        const mb = Math.floor(done / 1e6);
        if (mb !== S.mb) { S.mb = mb; if (S.view === 'pick') render(); }
      }
      await S.brands.load(all + text.decode());
      if (S.view === 'pick') render();
    }
    S.allBrands = true;
  } catch { S.loadError = true; }
  render();
}
const KEPT = ['view', 'target', 'pickFrom', 'draft', 'span', 'tab', 'bar', 'week', 'aim', 'seg', 'only', 'find', 'cat', 'sort', 'shelf', 'dish', 'from'];
async function start(kept) {
  // Known from the last visit, so that the first page does not change under the finger.
  try { if (localStorage.parts) Object.assign(S.parts, JSON.parse(localStorage.parts)); } catch {}
  try { wear(localStorage.look); S.open = new Set((sessionStorage.open || '').split(' ')); } catch {}
  if (kept.view) {
    for (const k of KEPT) if (kept[k] !== undefined) S[k] = kept[k];
    Object.assign(S, { view: VIEWS.includes(kept.view) ? kept.view : 'accueil', log: kept.log || null, plan: kept.plan || null, follow: kept.follow, day: kept.follow ? today() : kept.day });
    if ((S.view === 'pick' && !S.target) || (S.view === 'creer' && !S.draft)) S.view = 'accueil';
    $('q').value = kept.q;
  }
  show(S.view);
  if (kept.view) {
    if (kept.dlg) open(kept.dlg.type, kept.dlg.data);
    for (const [id, v] of kept.fields) if ($(id)) $(id)[typeof v === 'boolean' ? 'checked' : 'value'] = v;
    for (const id of ['mn', 'gk', 'bage', 'g', 'g0', 'xn']) if ($(id)) $(id).dispatchEvent(new Event('input', { bubbles: true }));
  }
  loadFoods();
  const slow = setTimeout(() => note('Ton journal met du temps à répondre.', 'load'), 10000);
  const use = n => window.claude && window.claude.use ? window.claude.use(n) : null;
  Promise.resolve(use('sample')).then(async sample => {
    const images = sample && (await sample.limits()).images;
    if (!images) return;
    S.sample = sample; S.photo = true; $('shot').accept = $('code').accept = $('bags').accept = images.mediaTypes.join(',');
    render();
  }).catch(() => {});
  Promise.resolve(use('assets')).then(a => { if (!S.trial) S.assets = a; }).catch(() => {});
  const [db, user] = await Promise.all([use('db'), use('user')]);
  const id = db && user && await user.id();
  // Told no, or not told while being neither the owner nor an editor: a save would be refused.
  const may = !id || !user.can || await user.isOwner() || await user.canEdit() || await user.can('data.write') === true;
  clearTimeout(slow);
  if (id && may) return connect(db, 'data/users/' + id);
  // Someone who opened the shared link cannot save online. Their own browser can keep the journal, if they choose so.
  if (LocalStore.read()) return connect(LocalStore.open(), 'moi', true);
  note("Ton journal n'est pas connecté : ouvre cette page depuis ton compte Claude pour enregistrer tes repas.", 'off');
  if (!LocalStore.works()) return;
  $('note').innerHTML = `<div class="try"><b>Tu découvres l'app ?</b><p>Essaie-la sans compte : ton journal reste dans ce navigateur, personne d'autre ne le voit.</p><button type="button" class="pill small" id="trynow">Essayer</button><p class="fine">Cette page est à toi ? Ouvre-la depuis ton compte Claude pour retrouver ton journal.</p></div>`;
  $('trynow').onclick = () => connect(LocalStore.open(), 'moi', true);
}
function connect(db, at, trial) {
  note('');
  S.trial = !!trial; S.db = db; S.base = at; S.assets = trial ? null : S.assets;
  setTimeout(() => { if (!S.ready.has(S.day)) note('Ton journal met du temps à répondre.', 'load'); }, 10000);
  watchDay();
  const list = (name, use) => col(name).onSnapshot(s => { use(s.docs.map(d => ({ ...d.data(), id: d.id }))); render(); }, lost);
  col('days').orderBy('day', 'desc').limit(120).onSnapshot(s => { for (const d of s.docs) S.days.set(d.id, d.data().entries); render(); }, lost);
  gym.listen(col, list, lost);
  list('foods', l => { S.foods = l.map(f => J.index({ ...f, own: true })); });
  list('meals', l => { S.mealsReady = true; S.meals = l.sort((a, b) => a.n.localeCompare(b.n, 'fr')); });
  list('pantry', l => { S.pantry = l; });
  list('favs', l => { S.favs = l.sort((a, b) => a.n.localeCompare(b.n, 'fr')); });
  list('weights', l => { S.weights = l.map(x => ({ day: x.day, kg: +x.kg })).filter(x => x.kg > 0).sort((a, b) => a.day < b.day ? -1 : 1); freshGoals(); });
  col('profile').doc('me').onSnapshot(s => { S.me = s.exists ? s.data() : null; freshGoals(); render(); }, lost);
  col('profile').doc('recipes').onSnapshot(s => { S.loved = s.exists && s.data().fav || []; S.hidden = s.exists && s.data().hide || []; render(); }, lost);
  col('profile').doc('words').onSnapshot(s => { S.words = s.exists && s.data().map || {}; S.pieces = s.exists && s.data().pieces || {}; }, lost);
  col('profile').doc('parts').onSnapshot(s => { S.partsReady = true; S.partsSet = s.exists; if (s.exists) S.parts = { food: false, gym: false, cook: false, ...s.data() }; try { localStorage.parts = s.exists ? JSON.stringify(S.parts) : ''; } catch {} render(); }, lost);
  col('profile').doc('outings').onSnapshot(s => { S.outings = s.exists && s.data().list || []; render(); }, lost);
  col('profile').doc('look').onSnapshot(s => { if (s.exists && !(S.dlg && S.dlg.type === 'look')) wear(s.data().look); }, lost);
  col('profile').doc('goals').onSnapshot(s => {
    S.goals = s.exists ? s.data() : null; S.goalsReady = true;
    freshGoals();
    render();
  }, lost);
}
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ ...Object.fromEntries(KEPT.map(k => [k, S[k]])), day: S.day, follow: S.follow, log: S.log, plan: S.plan, q: $('q').value, dlg: S.dlg && S.dlg.type !== 'photo' ? S.dlg : null, // a file cannot be kept
 
  fields: [...document.querySelectorAll('#creer input,#creer textarea,#objectifs input,#infos input,#infos select,#dlg input,#dlg select')].filter(e => e.id).map(e => [e.id, e.type === 'checkbox' ? e.checked : e.value]) }));
if (hot && hot.ready) hot.ready(d => start(d || {})); else start((hot && hot.data) || {});
}
