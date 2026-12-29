// Pure logic of the food journal. In the page: global J. In tests: require().
// What a home-made sauce holds. Values per 100 g: Ciqual, by code; curry paste is a middle value of the brands sold in France.
// share: usual % of the finished sauce (cooking estimates, not a standard). Liquids fill the rest.
const SAUCE = {
  curry: { n: 'Pâte de curry', id: '', k: 120, p: 3, c: 12, f: 5, share: [5, 15] },
  mais: { n: 'Maïzena', id: '9510', k: 365, p: 0.26, c: 90.4, f: 0.05, thick: [[0.5, 1.5], [1.5, 3], [3, 5]] },
  farine: { n: 'Farine', id: '9436', k: 350, p: 9.9, c: 73.7, f: 1, thick: [[1, 3], [3, 6], [6, 9]] },
  huile: { n: 'Huile', id: '17270', k: 899, p: 0.25, c: 0, f: 99.9, share: [2, 8] },
  beurre: { n: 'Beurre', id: '16400', k: 753, p: 0.63, c: 0.71, f: 83, share: [3, 10] },
  oignon: { n: 'Oignon', id: '20035', k: 34.6, p: 1.3, c: 6.2, f: 0.2, share: [10, 25] },
  soja: { n: 'Sauce soja', id: '11104', k: 39.9, p: 7.25, c: 1.72, f: 0.25, share: [3, 10] },
  sucre: { n: 'Sucre ou miel', id: '31016', k: 399, p: 0, c: 99.7, f: 0, share: [1, 5] },
  eaucoco: { n: 'Eau de coco', id: '18011', k: 11.8, p: 0.25, c: 3.33, f: 0.15, liquid: true },
  laitcoco: { n: 'Lait de coco', id: '18041', k: 199, p: 1.94, c: 4.29, f: 19.2, liquid: true },
  creme: { n: 'Crème 30 %', id: '19417', k: 293, p: 2.16, c: 3.69, f: 30, liquid: true },
  lait: { n: 'Lait', id: '19041', k: 47.7, p: 3.41, c: 5, f: 1.56, liquid: true },
  tomate: { n: 'Coulis de tomate', id: '20260', k: 45.5, p: 2.05, c: 7.57, f: 0.2, liquid: true },
  eau: { n: 'Eau ou bouillon', id: '25947', k: 7.19, p: 1.23, c: 0.28, f: 0.13, liquid: true },
};
const J = {
  SAUCE,
  // Checks what Claude read on a photo: [{n, g, min, max, k, p, c, f}], values per 100 g.
  // Gives foods with grams and a kcal range per 100 g of the grams kept. Bad rows are dropped.
  seen(list) {
    const ok = (x, max) => typeof x === 'number' && x >= 0 && x <= max;
    return (Array.isArray(list) ? list : []).slice(0, 15).flatMap(x => {
      if (!x || typeof x.n !== 'string' || !x.n.trim() || !ok(x.g, 3000) || !x.g) return [];
      if (!ok(x.k, 930) || !ok(x.p, 100) || !ok(x.c, 100) || !ok(x.f, 100) || x.p + x.c + x.f > 101) return [];
      const lo = ok(x.min, x.g) ? x.min : x.g * 0.7, hi = ok(x.max, 5000) && x.max >= x.g ? x.max : x.g * 1.3;
      return [{ n: x.n.trim().slice(0, 80), g: Math.round(x.g), k: x.k, p: x.p, c: x.c, f: x.f, ...Object.fromEntries(J.MORE.filter(m => ok(x[m], 100)).map(m => [m, x[m]])), r: [lo, hi].map(g => Math.round(x.k * g / x.g * 10) / 10) }];
    });
  },
  // A sauce per 100 g from its ingredients (keys of SAUCE) and thickness 0 to 2.
  // Two cases, light and rich, give the range r (kcal); the values kept are their middle.
  guess(keys, thick = 1) {
    const all = keys.map(k => SAUCE[k]), solid = all.filter(x => !x.liquid);
    const wet = all.filter(x => x.liquid).sort((a, b) => a.k - b.k);
    if (!wet.length) wet.push(SAUCE.eau);
    const mix = side => {
      const out = { k: 0, p: 0, c: 0, f: 0 };
      const add = (x, part) => { for (const m in out) out[m] += x[m] * part / 100; };
      let rest = 100;
      for (const x of solid) { const part = (x.thick ? x.thick[thick] : x.share)[side]; add(x, part); rest -= part; }
      // With several liquids, the lightest is 70 % of them in the light case, the richest in the rich case.
      const main = side ? wet[wet.length - 1] : wet[0];
      for (const x of wet) add(x, wet.length === 1 ? rest : x === main ? rest * 0.7 : rest * 0.3 / (wet.length - 1));
      return out;
    };
    const a = mix(0), b = mix(1), one = x => Math.round(x * 10) / 10, mid = {};
    for (const m in a) mid[m] = one((a[m] + b[m]) / 2);
    return { ...mid, r: [one(Math.min(a.k, b.k)), one(Math.max(a.k, b.k))] };
  },
  num(s) {
    s = String(s).trim().replace(',', '.');
    return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
  },
  // Is the last digit of a barcode the right one? Tells a misread code.
  ean(code) {
    const d = [...code].reverse().map(Number);
    return d.reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0) % 10 === 0;
  },
  dayKey(d) {
    const two = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  },
  toDate(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  },
  shiftDay(key, n) {
    const d = J.toDate(key);
    d.setDate(d.getDate() + n);
    return J.dayKey(d);
  },
  // ---------- Workouts. sessions: [{day, rid, ex:[{n, kg, reps}]}], latest first ----------
  monday: key => J.shiftDay(key, -((J.toDate(key).getDay() + 6) % 7)),
  // Sessions this week, month and year, and full weeks in a row at `goal`. The current week counts once it is full.
  tally(days, today, goal) {
    const weeks = {}, count = n => days.filter(d => d.slice(0, n) === today.slice(0, n)).length;
    for (const d of days) weeks[J.monday(d)] = (weeks[J.monday(d)] || 0) + 1;
    let at = J.monday(today), streak = 0;
    const week = weeks[at] || 0;
    if (week >= goal) streak++;
    while ((weeks[at = J.shiftDay(at, -7)] || 0) >= goal) streak++;
    return { week, month: count(7), year: count(4), streak };
  },
  // The session to offer: today's own if not done this week, else the first of the week left to do, else the one done longest ago.
  nextRoutine(routines, sessions, today) {
    const done = new Set(sessions.filter(s => J.monday(s.day) === J.monday(today)).map(s => s.rid)), wd = J.toDate(today).getDay();
    const left = routines.filter(r => !done.has(r.id)), turn = r => r.wd == null ? 9 : r.wd || 7;
    const when = r => { const s = sessions.find(x => x.rid === r.id); return s ? s.day : ''; };
    return left.find(r => r.wd === wd) || [...left].sort((a, b) => turn(a) - turn(b))[0] || [...routines].sort((a, b) => when(a) < when(b) ? -1 : 1)[0] || null;
  },
  // Latest time an exercise was noted, before `day` if given.
  lastOf(sessions, n, day) {
    const k = J.fold(n);
    for (const s of sessions) if (!day || s.day < day) { const e = s.ex.find(x => J.fold(x.n) === k); if (e) return { ...e, day: s.day }; }
    return null;
  },
  step: kg => kg < 20 ? 1 : 2.5,
  // The weight to try once every set reached its repetitions, else null.
  nextKg: (last, sets, reps) => last && last.kg && last.reps.length >= sets && last.reps.every(x => x >= reps) ? last.kg + J.step(last.kg) : null,
  // What a person usually takes at one meal. meals: the lines of that meal, one list per day, latest first.
  // The most typical of these meals, if at least 3 days look like it; else null. Amounts: the latest ones.
  usual(meals) {
    const key = e => J.fold(e.n), sets = meals.map(l => new Set(l.map(key)));
    const like = (a, b) => { const both = [...a].filter(x => b.has(x)).length; return both / (a.size + b.size - both); };
    let best = null;
    sets.forEach(a => { const near = sets.flatMap((b, i) => a.size && like(a, b) >= 0.5 ? [i] : []); if (near.length >= 3 && (!best || near.length > best.length)) best = near; });
    if (!best) return null;
    const count = new Map(), last = new Map();
    for (const i of best) { for (const k of sets[i]) count.set(k, (count.get(k) || 0) + 1); for (const e of meals[i]) if (!last.has(key(e))) last.set(key(e), e); }
    return { n: best.length, items: [...last].filter(([k]) => count.get(k) > best.length / 2).map(x => x[1]) };
  },
  // Checks what Claude read on a pack: {code, n, k, kj, p, c, f, fi, su, sa} per 100 g, null when not seen.
  // Gives {code, food, odd}; food needs the four main values; odd: they do not add up to the calories.
  pack(r) {
    const ok = (x, max) => typeof x === 'number' && x >= 0 && x <= max, out = { code: '', food: null, odd: false };
    if (!r || typeof r !== 'object') return out;
    const code = String(r.code || '').replace(/\D/g, '');
    if (/^\d{8,14}$/.test(code) && J.ean(code)) out.code = code;
    const k = ok(r.k, 950) ? r.k : ok(r.kj, 3900) ? Math.round(r.kj / 4.184) : null;
    if (k == null || !ok(r.p, 100) || !ok(r.c, 100) || !ok(r.f, 100) || r.p + r.c + r.f > 101) return out;
    out.food = { n: typeof r.n === 'string' ? r.n.trim().slice(0, 120) : '', k, p: r.p, c: r.c, f: r.f, ...Object.fromEntries(J.MORE.filter(m => ok(r[m], 100)).map(m => [m, r[m]])) };
    out.odd = Math.abs(4 * r.p + 4 * r.c + 9 * r.f + 2 * (out.food.fi || 0) - k) > 20 + k * 0.2;
    return out;
  },
  // Did this exercise beat what was noted before `day`? More weight, or more repetitions at the best weight. The first time is not a record.
  record(sessions, e, day) {
    const k = J.fold(e.n), kg = x => x.kg || 0, top = x => Math.max(0, ...x.reps);
    const before = sessions.filter(s => s.day < day).flatMap(s => s.ex.filter(x => J.fold(x.n) === k && top(x)));
    if (!before.length || !top(e)) return null;
    const best = Math.max(...before.map(kg));
    if (kg(e) > best) return { kind: 'kg', now: kg(e), was: best };
    const reps = Math.max(...before.filter(x => kg(x) === best).map(top));
    return kg(e) === best && top(e) > reps ? { kind: 'reps', now: top(e), was: reps, kg: best } : null;
  },
  // Takes `extra` kcal back from other days, evenly, 10 by 10. room: [[day, kcal that can go]]. Gives {day: kcal}.
  spread(extra, room) {
    const out = {};
    let left = Math.floor(extra / 10) * 10, open = room.filter(x => x[1] >= 10);
    while (left >= 10 && open.length) {
      const each = Math.max(10, Math.floor(left / open.length / 10) * 10);
      for (const [day, max] of open) { const x = Math.min(each, left, Math.floor(max / 10) * 10 - (out[day] || 0)); if (x > 0) { out[day] = (out[day] || 0) + x; left -= x; } }
      open = open.filter(([day, max]) => max - (out[day] || 0) >= 10);
    }
    return out;
  },
  // Values of `g` grams of a food described per 100 g. Unknown stays null.
  macros(per, g) {
    const out = {};
    for (const m of ['k', 'p', 'c', 'f']) out[m] = per[m] == null ? null : per[m] * g / 100;
    return out;
  },
  // Fibre, sugars and salt: known for part of the foods only. v: the sum of what is known, no: foods without a value.
  MORE: ['fi', 'su', 'sa'],
  more(entries) {
    const out = {};
    for (const m of J.MORE) out[m] = { v: entries.reduce((a, e) => a + (e[m] || 0) * e.g / 100, 0), no: entries.filter(e => e[m] == null).length };
    return out;
  },
  // What to eat to end the day. need: {k, p, f} left. foods: per 100 g, with kind ('p' brings protein, 'c' fills up), sweet,
  // max (grams that make sense at once), mine (the person eats it), now (fits this time of the day).
  // One idea per main food, never over the calories left, best first: [{items: [food with g], k, p}].
  finish(need, foods) {
    const prot = need.p > 5, down = g => Math.floor(g / 5 + 1e-6) * 5, out = [];
    const idea = items => {
      items = items.filter(e => e.g >= 20);
      if (!items.length) return null;
      const t = J.total(items), fat = Math.max(need.f || 0, 8);
      const lack = prot ? Math.max(0, need.p - t.p) / need.p : 0, rest = (need.k - t.k) / need.k, over = Math.max(0, t.f - fat) / fat;
      const main = items[0], bonus = (main.mine ? 0.12 : 0) + (main.now ? 0.12 : 0);
      return { items, k: t.k, p: t.p, score: lack * 1.5 + rest * 0.4 + (items.length - 1) * 0.1 + Math.min(over, 2) * 0.15 - bonus };
    };
    const cap = (f, g) => ({ ...f, g: down(Math.max(0, Math.min(g, f.max))) });
    for (const a of foods.filter(f => f.k > 0 && f.kind === (prot ? 'p' : 'c'))) {
      const alone = cap(a, Math.min(need.k / a.k, prot ? need.p / a.p : Infinity) * 100), all = [idea([alone])];
      if (prot && need.k - alone.g * a.k / 100 > 100) for (const b of foods.filter(f => f.kind === 'c' && f.k > 0 && !f.sweet === !a.sweet)) {
        // Grams x of a and y of b that give both the protein and the calories left.
        const det = a.p * b.k - b.p * a.k, y = (need.k * a.p - need.p * a.k) / det * 100;
        if (!(y > 0)) continue;
        const filler = cap(b, y), x = Math.min(need.p - filler.g * b.p / 100, a.max * a.p / 100, (need.k - filler.g * b.k / 100) * a.p / a.k) / a.p * 100;
        const one = idea([cap(a, x), filler]);
        if (one) { one.score -= b.mine ? 0.04 : 0; all.push(one); }
      }
      const best = all.filter(Boolean).sort((x, y) => x.score - y.score)[0];
      if (best) out.push(best);
    }
    return out.sort((x, y) => x.score - y.score);
  },
  total(entries) {
    const t = { k: 0, p: 0, c: 0, f: 0, missing: 0 };
    for (const e of entries) {
      const v = J.macros(e, e.g);
      if (Object.values(v).includes(null)) t.missing++;
      for (const m in v) t[m] += v[m] || 0;
    }
    return t;
  },
  fold(s) {
    return s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  },
  index(food) {
    return { ...food, key: J.fold(food.n) };
  },
  // Foods whose name has every word typed. Best: starts with the text, then shorter names.
  search(foods, q, limit) {
    const text = J.fold(q), words = text.split(' ').filter(Boolean);
    if (!words.length) return [];
    const score = f => {
      let s = f.key.length / 100;
      if (!(f.key + ' ').startsWith(text + ' ')) s += 2;
      if (!f.key.startsWith(words[0])) s += 4;
      for (const w of words) if (!(' ' + f.key + ' ').includes(' ' + w + ' ')) s += 1;
      return s;
    };
    return foods.filter(f => words.every(w => (' ' + f.key).includes(' ' + w)))
      .map(f => [score(f), f]).sort((a, b) => a[0] - b[0]).slice(0, limit).map(x => x[1]);
  },
  recents(entries, limit) {
    const seen = new Set();
    return [...entries].sort((a, b) => b.at - a.at)
      .filter(e => !seen.has(e.id) && seen.add(e.id)).slice(0, limit);
  },
  // Meal of the day a line belongs to: m, d, a snack (c, e, c3 to c6) or s. Older lines have none: use their hour.
  slotOf(e) {
    if (e.s) return e.s;
    const h = new Date(e.at).getHours();
    return h < 11 ? 'm' : h < 15 ? 'd' : h < 18 ? 'c' : 's';
  },
  // A cooked dish as a food per 100 g. A value unknown for one ingredient is unknown for the dish.
  dish(items, cooked) {
    const t = J.total(items), out = {};
    for (const m of ['k', 'p', 'c', 'f']) out[m] = items.some(e => e[m] == null) ? null : t[m] / cooked * 100;
    for (const m of J.MORE) if (items.length && items.every(e => e[m] != null)) out[m] = J.more(items)[m].v / cooked * 100;
    return out;
  },
  // Energy at rest (Mifflin-St Jeor) and on a usual day, in kcal, for an adult.
  rest: ({ sex, age, cm, kg }) => 10 * kg + 6.25 * cm - 5 * age + (sex === 'h' ? 5 : -161),
  // fix: kcal a day learned from the person's own weighings, see learn.
  upkeep: b => J.rest(b) * b.act + (b.fix || 0),
  // Grams gained (+) or lost (-) per week when eating k kcal a day, at about 7 700 kcal per kg.
  weekly: (b, k) => (k - J.upkeep(b)) * 7 / 7.7,
  // Daily targets. pace: kg per week, negative to lose. Never below energy at rest.
  // Protein is 1.8 to 2.2 g/kg with training (1.4 to 1.6 without), higher when losing; fat is 0.8 g/kg to lose, 0.9 to hold, 1 to gain,
  // raised to 20 % of calories if lower, never over 1.2 g/kg; carbs take the rest.
  goals(b) {
    const near = (x, n) => Math.round(x / n) * n;
    const k = near(Math.max(J.rest(b), J.upkeep(b) + b.pace * 1100), 10);
    const perKg = (b.act < 1.3 ? 1.4 : b.act < 1.5 ? 1.8 : b.act < 1.7 ? 1.9 : 2) + (b.pace < 0 ? 0.2 : 0);
    const p = near(b.kg * perKg, 5), fat = b.kg * (b.pace < 0 ? 0.8 : b.pace > 0 ? 1 : 0.9);
    const f = near(Math.min(b.kg * 1.2, Math.max(fat, k * 0.2 / 9)), 5);
    return { k, p, c: Math.max(0, near((k - 4 * p - 9 * f) / 4, 5)), f };
  },
  // Age today for a profile saved on day b.at.
  ageNow: (b, today) => b.age + (b.at ? Math.max(0, Math.floor((J.toDate(today) - J.toDate(b.at)) / 31557600000)) : 0),
  // Mean of the weighings of the 7 days up to the latest one, from day `since` on: one morning alone moves too much.
  steady(weights, since) {
    const l = weights.filter(x => !since || x.day >= since), last = l[l.length - 1];
    if (!last) return null;
    const near = l.filter(x => x.day > J.shiftDay(last.day, -7));
    return Math.round(near.reduce((a, x) => a + x.kg, 0) / near.length * 10) / 10;
  },
  // Real daily expenditure over the last 4 weeks: what was eaten, less what the weight trend stored (7 700 kcal per kg).
  // weights: [{day, kg}] by day; days: [{day, k, n, missing}]. Weighings vary by about 0.7 kg from water alone, so the
  // measure counts more as weighings add up, and the formula (right to about 250 kcal) keeps the rest of the say.
  learn(b, weights, days, today) {
    const from = J.shiftDay(today, -28), w = weights.filter(x => x.day >= from && x.day <= today);
    const at = x => Math.round((J.toDate(x.day) - J.toDate(from)) / 86400000);
    const first = w[0], last = w[w.length - 1], span = w.length ? at(last) - at(first) : 0;
    const whole = w.length ? days.filter(d => d.day >= first.day && d.day <= last.day && d.day < today && d.n && !d.missing && d.k >= J.rest(b) * 0.5) : [];
    const seen = { weighings: w.length, span, days: whole.length };
    if (w.length < 4 || span < 14 || whole.length < 10) return seen;
    const mid = w.reduce((a, x) => a + at(x), 0) / w.length, kg = w.reduce((a, x) => a + x.kg, 0) / w.length;
    const sxx = w.reduce((a, x) => a + (at(x) - mid) ** 2, 0), slope = w.reduce((a, x) => a + (at(x) - mid) * (x.kg - kg), 0) / sxx;
    const eaten = whole.reduce((a, d) => a + d.k, 0) / whole.length, formula = J.rest(b) * b.act;
    const trust = 250 ** 2 / (250 ** 2 + (7700 * 0.7) ** 2 / sxx);
    const fix = Math.max(-500, Math.min(500, trust * (eaten - slope * 7700 - formula)));
    return { ...seen, eaten, week: slope * 7000, fix: Math.round(fix), real: formula + fix };
  },
  // Targets G moved from the body they were made for to body b. What was changed by hand stays changed.
  move(G, was, b) {
    const old = J.goals(was), g = J.goals(b), out = {};
    for (const m of ['k', 'p', 'c', 'f']) out[m] = Math.max(0, G[m] + g[m] - old[m]);
    return out;
  },
  // days: totals with n = number of lines noted that day.
  average(days) {
    const on = days.filter(d => d.n), out = { days: on.length };
    for (const m of ['k', 'p', 'c', 'f']) out[m] = on.length ? on.reduce((a, d) => a + d[m], 0) / on.length : 0;
    return out;
  },
  // One letter added, missing or changed at most.
  near(a, b) {
    if (a.length < b.length) [a, b] = [b, a];
    if (a.length - b.length > 1) return false;
    let i = 0;
    while (i < b.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(a.length === b.length ? i + 1 : i);
  },
  // Brand products kept as text lines, most scanned first, so that a phone holds them all.
  brands() {
    const lines = [], keys = [], fixed = new Map();
    let vocab = null, seenAt = 0;
    const food = i => {
      const [code, n, b, k, p, c, f, u, fi, su, sa] = lines[i].split('\t');
      return { id: 'b' + code, n, b, k: +k, p: +p, c: +c, f: +f, ...(u ? { u: +u } : {}), ...(fi ? { fi: +fi } : {}), ...(su ? { su: +su } : {}), ...(sa ? { sa: +sa } : {}) };
    };
    return {
      count: () => keys.length,
      byCode(code) { const at = lines.findIndex(l => l.startsWith(code + '\t')); return at < 0 ? null : food(at); },
      async load(text) {
        const add = text.split('\n').filter(Boolean);
        for (let i = 0; i < add.length; i += 4000) {
          for (const l of add.slice(i, i + 4000)) {
            const t = l.split('\t', 3);
            lines.push(l); keys.push(' ' + J.fold(t[1] + ' ' + t[2]));
          }
          await new Promise(r => setTimeout(r));
        }
      },
      // A brand heard or typed with one letter wrong ('jorg' for Bjorg): the same words with the brand put right, or ''.
      fix(q) {
        if (seenAt !== lines.length) {
          const count = new Map();
          for (const l of lines) for (const w of new Set(J.fold(l.split('\t', 3)[2] || '').split(' '))) if (w.length > 3 && !/\d/.test(w)) count.set(w, (count.get(w) || 0) + 1);
          vocab = [...count].filter(x => x[1] >= 5).sort((a, b) => b[1] - a[1]).map(x => x[0]); seenAt = lines.length; fixed.clear();
        }
        const words = J.fold(q).split(' ').filter(Boolean), id = words.join(' ');
        if (!fixed.has(id)) {
          let out = '';
          for (let i = 0; i < words.length && !out; i++) if (words[i].length > 3) for (const v of vocab.filter(v => v !== words[i] && J.near(v, words[i])).slice(0, 6)) {
            const t = words.map((w, j) => j === i ? v : w).join(' ');
            if (this.search(t, 1).hits.length) { out = t; break; }
          }
          fixed.set(id, out);
        }
        return fixed.get(id);
      },
      // A brand is named but no product has all the words ('confiture sans sucre gerble'): the product of this brand that shares the most words, the first one included.
      // common: words that are foods or adjectives, never brands. pieces: what one of these weighs in most packs.
      best(q, common) {
        const words = J.fold(q).split(' ').filter(Boolean);
        let top = null;
        for (const b of words.slice(1)) if (b.length > 2 && !/\d/.test(b) && !common.has(b)) {
          for (const f of this.search(words[0] + ' ' + b, 300).hits) {
            if (!(' ' + J.fold(f.b)).includes(' ' + b)) continue;
            const key = ' ' + J.fold(f.n + ' ' + f.b), score = words.filter(w => key.includes(' ' + w)).length;
            if (!top || score > top.score) top = { f, score };
          }
        }
        return top && top.f;
      },
      piece(q) {
        const all = this.search(q, 60).hits.map(f => f.u).filter(u => u && u <= 150).sort((a, b) => a - b);
        return all.length >= 3 ? all[all.length >> 1] : null;
      },
      search(q, limit) {
        const text = J.fold(q), words = text.split(' ').filter(Boolean).map(w => ' ' + w), found = [];
        if (!words.length) return { hits: [], more: false };
        if (/^\d{8,14}$/.test(text)) {
          const at = lines.findIndex(l => l.startsWith(text + '\t') || l.startsWith(text.replace(/^0+/, '') + '\t'));
          return { hits: at < 0 ? [] : [food(at)], more: false };
        }
        for (let i = 0; i < keys.length; i++) {
          const key = keys[i];
          if (!words.every(w => key.includes(w))) continue;
          found.push([Math.log2(i + 50) + key.length / 40 - (key.startsWith(' ' + text) ? 4 : 0), i]);
        }
        found.sort((a, b) => a[0] - b[0]);
        const seen = new Set(), hits = [];
        for (const [, i] of found) {
          const twin = keys[i] + lines[i].split('\t').slice(3, 7);
          if (seen.has(twin)) continue;
          if (hits.length === limit) return { hits, more: true };
          seen.add(twin); hits.push(food(i));
        }
        return { hits, more: false };
      },
    };
  },
};
if (typeof module !== 'undefined') module.exports = J;
