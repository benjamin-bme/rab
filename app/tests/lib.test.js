const test = require('node:test'), assert = require('node:assert/strict');
const J = require('../lib.js');
require('../phrase.js'); require('../muscles.js'); require('../pantry.js');
const riz = { id: '1', n: 'Riz blanc, cuit', k: 145, p: 3, c: 32, f: 0.5 };

test('num accepts commas and refuses bad weights', () => {
  assert.equal(J.num('62,5'), 62.5);
  assert.equal(J.num(' 150 '), 150);
  for (const s of ['', '-5', 'abc', '1e3', '12g', '1,2,3']) assert.equal(J.num(s), null, s);
  assert.equal(J.num('0'), 0);
});
test('days follow the local clock across month ends and DST', () => {
  assert.equal(J.dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(J.shiftDay('2026-12-31', 1), '2027-01-01');
  assert.equal(J.shiftDay('2028-03-01', -1), '2028-02-29');
  assert.equal(J.shiftDay('2026-03-29', 1), '2026-03-30');
  assert.equal(J.shiftDay('2026-10-25', 1), '2026-10-26');
});
test('macros scale by weight and keep unknowns unknown', () => {
  assert.deepEqual(J.macros(riz, 200), { k: 290, p: 6, c: 64, f: 1 });
  assert.equal(J.macros({ ...riz, k: null }, 200).k, null);
});
test('total sums and counts foods with an unknown value', () => {
  assert.deepEqual(J.total([{ ...riz, g: 100 }, { ...riz, k: null, g: 100 }]), { k: 145, p: 6, c: 64, f: 1, missing: 1 });
  assert.deepEqual(J.total([]), { k: 0, p: 0, c: 0, f: 0, missing: 0 });
});
test('search ignores accents, case, ligatures and word order', () => {
  const l = [riz, { n: 'Œuf, dur' }, { n: 'Pâtes sèches, cuites' }, { n: 'Curry au riz et poulet' }].map(J.index);
  assert.deepEqual(J.search(l, 'oeuf', 9).map(f => f.n), ['Œuf, dur']);
  assert.deepEqual(J.search(l, 'cuites PATES', 9).map(f => f.n), ['Pâtes sèches, cuites']);
  assert.deepEqual(J.search(l, 'riz', 9).map(f => f.n), ['Riz blanc, cuit', 'Curry au riz et poulet']);
  assert.deepEqual(J.search(l, '  ', 9), []);
  assert.equal(J.search(l, 'riz', 1).length, 1);
});
test('recents: one per food, newest first, last weight', () => {
  const r = J.recents([{ id: '1', g: 100, at: 1 }, { id: '2', g: 50, at: 2 }, { id: '1', g: 180, at: 3 }], 9);
  assert.deepEqual(r.map(e => [e.id, e.g]), [['1', 180], ['2', 50]]);
});

test('slot: kept when set, else from the hour', () => {
  const at = h => new Date(2026, 5, 1, h).getTime();
  assert.deepEqual([8, 12, 16, 20].map(h => J.slotOf({ at: at(h) })), ['m', 'd', 'c', 's']);
  assert.equal(J.slotOf({ at: at(8), s: 's' }), 's');
});
test('dish: per 100 g of the cooked weight', () => {
  const d = J.dish([{ ...riz, g: 100 }, { ...riz, g: 100 }], 400);
  assert.deepEqual(d, { k: 72.5, p: 1.5, c: 16, f: 0.25 });
  assert.equal(J.dish([{ ...riz, k: null, g: 100 }], 100).k, null);
});
test('goals: every macro moves with calories, training and pace', () => {
  // At rest 10*80 + 6.25*180 - 5*30 + 5 = 1780 ; usual day x1.55 = 2759
  const b = { sex: 'h', age: 30, cm: 180, kg: 80, act: 1.55, pace: 0 };
  assert.deepEqual(J.goals(b), { k: 2760, p: 150, c: 385, f: 70 });
  assert.deepEqual(J.goals({ ...b, pace: -0.5 }), { k: 2210, p: 170, c: 235, f: 65 });
  const gain = J.goals({ ...b, kg: 57, cm: 172, age: 20, pace: 0.25 });
  assert.ok(gain.f >= 55 && gain.f <= 60, 'about 1 g per kg to gain: ' + gain.f);
  assert.ok(J.goals({ ...b, kg: 57, act: 1.725, pace: 0.5 }).f <= 57 * 1.2 + 2.5);
  const less = J.goals({ ...b, act: 1.2 }), more = J.goals({ ...b, act: 1.725 });
  for (const m of ['k', 'p', 'c']) assert.ok(less[m] < more[m], m);
  assert.ok(J.goals({ ...b, pace: -0.5 }).f < J.goals(b).f && J.goals(b).f < J.goals({ ...b, pace: 0.25 }).f);
});
test('goals never go below energy at rest', () => {
  const b = { sex: 'f', age: 60, cm: 150, kg: 45, act: 1.2, pace: -0.75 };
  assert.ok(J.goals(b).k >= J.rest(b) - 5);
});
test('weekly change for a calorie target', () => {
  const b = { sex: 'h', age: 30, cm: 180, kg: 80, act: 1.55 };
  assert.equal(Math.round(J.weekly(b, 2209)), -500);
  assert.equal(Math.round(J.weekly(b, 2759)), 0);
});
test('average counts only the days noted', () => {
  assert.deepEqual(J.average([{ k: 2000, p: 100, c: 0, f: 0, n: 3 }, { k: 0, p: 0, c: 0, f: 0, n: 0 }, { k: 1000, p: 50, c: 0, f: 0, n: 1 }]), { days: 2, k: 1500, p: 75, c: 0, f: 0 });
  assert.equal(J.average([]).days, 0);
});
test('brands: name, brand or barcode, popular first, no twins', async () => {
  const b = J.brands();
  await b.load(['11111111\tFlocons d\'avoine\tBjorg\t362\t11\t58\t7.1\t60', '22222222\tFlocons d\'avoine\tBjorg\t362\t11\t58\t7.1\t60', '33333333\tBarre avoine\tX\t400\t9\t60\t12\t', ''].join('\n'));
  assert.equal(b.count(), 3);
  const r = b.search('avoine bjorg', 9);
  assert.equal(r.hits.length, 1);
  assert.deepEqual({ ...r.hits[0], key: 0 }, { id: 'b11111111', n: "Flocons d'avoine", b: 'Bjorg', k: 362, p: 11, c: 58, f: 7.1, u: 60, key: 0 });
  assert.equal(b.search('avoine', 9).hits.length, 2);
  assert.equal(b.search('22222222', 9).hits[0].id, 'b22222222');
  assert.equal(b.search('33333333', 9).hits[0].u, undefined);
  assert.equal(b.search('avoine', 1).more, true);
});

test('guess: a range that holds the real sauce', () => {
  const g = J.guess(['curry', 'mais', 'eaucoco'], 2);
  // light: 5 % paste, 3 % cornstarch, 92 % coconut water ; rich: 15 %, 5 %, 80 %
  assert.deepEqual(g.r, [27.8, 45.7]);
  assert.ok(g.k > g.r[0] && g.k < g.r[1]);
  assert.ok(J.guess(['curry', 'mais', 'laitcoco'], 2).k > 4 * g.k);
  assert.ok(J.guess(['mais', 'eau'], 2).k > J.guess(['mais', 'eau'], 0).k);
  assert.ok(J.guess(['mais']).k > 0);
  for (const keys of [Object.keys(J.SAUCE), ['laitcoco', 'mais', 'oignon'], ['eau', 'creme']]) for (const t of [0, 1, 2]) {
    const x = J.guess(keys, t);
    assert.ok(x.r[0] <= x.k && x.k <= x.r[1] && x.p + x.c + x.f <= 100, keys + t);
  }
});

test('seen: keeps sound rows of a photo reading only', () => {
  const ok = { n: ' Riz cuit ', g: 200, min: 150, max: 260, k: 145, p: 3, c: 32, f: 0.5 };
  assert.deepEqual(J.seen([ok]), [{ n: 'Riz cuit', g: 200, k: 145, p: 3, c: 32, f: 0.5, r: [108.8, 188.5] }]);
  assert.deepEqual(J.seen([{ ...ok, min: undefined, max: 5 }])[0].r, [101.5, 188.5]);
  for (const bad of [{ ...ok, g: 0 }, { ...ok, k: 2000 }, { ...ok, p: '3' }, { ...ok, n: '' }, { ...ok, c: 99 }, null, 'x']) assert.deepEqual(J.seen([bad]), []);
  assert.deepEqual(J.seen({ a: 1 }), []);
});

test('learn: real expenditure from food and weight, moved goals', () => {
  const t = '2026-12-24', b = { sex: 'h', age: 22, cm: 172, kg: 60, act: 1.55, pace: 0.25 }, formula = J.rest(b) * b.act;
  const days = Array.from({ length: 28 }, (_, i) => ({ day: J.shiftDay(t, -i), k: i ? 2500 : 300, n: 4, missing: 0 }));
  const daily = g => Array.from({ length: 28 }, (_, i) => ({ day: J.shiftDay(t, i - 27), kg: 60 + g * i / 7000 }));
  // Stable while eating 2 500: the truth is 2 500. The measure gets most of the say, never all.
  const l = J.learn(b, daily(0), days, t);
  assert.ok(Math.abs(l.real - 2500) < Math.abs(formula - 2500) * 0.4, JSON.stringify(l)); assert.equal(Math.round(l.eaten), 2500);
  const up = J.learn(b, daily(250), days, t); assert.equal(Math.round(up.week), 250); assert.ok(up.real < l.real);
  // Few weighings weigh less than many.
  const few = J.learn(b, daily(0).filter((_, i) => [10, 15, 20, 25].includes(i)), days, t);
  assert.ok(Math.abs(few.fix) < Math.abs(l.fix));
  assert.equal(J.learn(b, daily(0).slice(-10), days, t).real, undefined);
  assert.equal(J.learn(b, daily(0), days.slice(0, 8), t).real, undefined);
  assert.equal(J.learn(b, daily(0), days.map(d => ({ ...d, k: 400 })), t).days, 0);
  assert.deepEqual(J.learn(b, [], days, t), { weighings: 0, span: 0, days: 0 });
  assert.equal(J.steady([{ day: '2026-12-01', kg: 50 }, { day: '2026-12-20', kg: 58 }, { day: t, kg: 59 }]), 58.5); assert.equal(J.steady([]), null);
  const G = J.goals(b), heavier = { ...b, kg: 64 };
  assert.deepEqual(J.move(G, b, heavier), J.goals(heavier));
  assert.equal(J.move({ ...G, k: G.k + 100 }, b, heavier).k, J.goals(heavier).k + 100);
  assert.equal(J.ageNow({ age: 22, at: '2025-12-20' }, t), 23); assert.equal(J.ageNow({ age: 22 }, t), 22);
});

test('workouts: counts, streak, next session, last weight', () => {
  const t = '2026-12-24'; // a Thursday
  assert.equal(J.monday(t), '2026-12-21'); assert.equal(J.monday('2026-12-27'), '2026-12-21'); assert.equal(J.monday('2026-12-21'), '2026-12-21');
  assert.deepEqual(J.tally(['2026-12-24', '2026-12-22', '2026-12-19', '2026-12-15', '2026-12-01', '2025-12-24'], t, 2), { week: 2, month: 5, year: 5, streak: 2 });
  assert.equal(J.tally(['2026-12-24', '2026-12-19', '2026-12-15'], t, 2).streak, 1); assert.equal(J.tally([], t, 1).streak, 0);
  const legs = { id: 'l', wd: 6 }, arms = { id: 'a', wd: 5 }, back = { id: 'b', wd: 1 }, all = [legs, arms, back];
  const s = (day, rid, ex = []) => ({ day, rid, ex });
  assert.equal(J.nextRoutine(all, [], '2026-12-25'), arms);
  // Legs moved from Saturday to Thursday: on Saturday the arms are left.
  assert.equal(J.nextRoutine(all, [s(t, 'l'), s('2026-12-21', 'b')], '2026-12-26'), arms);
  assert.equal(J.nextRoutine(all, [s('2026-12-24', 'l'), s('2026-12-23', 'a'), s('2026-12-21', 'b')], '2026-12-26'), back);
  assert.equal(J.nextRoutine([], [], t), null);
  const log = [s(t, 'l', [{ n: 'Presse', kg: 120, reps: [8, 8, 8] }]), s('2026-12-19', 'l', [{ n: 'presse', kg: 110, reps: [8, 8, 6] }])];
  assert.equal(J.lastOf(log, 'PRESSE').kg, 120); assert.equal(J.lastOf(log, 'Presse', t).kg, 110); assert.equal(J.lastOf(log, 'Squat'), null);
  assert.equal(J.nextKg(J.lastOf(log, 'Presse'), 3, 8), 122.5); assert.equal(J.nextKg(J.lastOf(log, 'Presse', t), 3, 8), null);
  assert.equal(J.nextKg({ kg: 8, reps: [8, 8, 8] }, 3, 8), 9); assert.equal(J.nextKg({ kg: null, reps: [8, 8, 8] }, 3, 8), null); assert.equal(J.nextKg({ kg: 8, reps: [8, 8] }, 3, 8), null);
});

test('barcode: last digit checked', () => { assert.ok(J.ean('3229820019307')); assert.ok(!J.ean('3229820019308')); assert.ok(!J.ean('3229820091307')); });

test('more: fibre, sugars, salt, with the foods that have no value', () => {
  assert.deepEqual(J.more([{ g: 200, fi: 3, su: 0 }, { g: 100, fi: 1 }]), { fi: { v: 7, no: 0 }, su: { v: 0, no: 1 }, sa: { v: 0, no: 2 } });
  const d = J.dish([{ g: 100, k: 100, p: 1, c: 1, f: 1, fi: 4, su: 2 }, { g: 100, k: 100, p: 1, c: 1, f: 1, fi: 2 }], 300);
  assert.equal(d.fi, 2); assert.equal(d.su, undefined);
});
test('finish: covers the protein within the calories left', () => {
  const chicken = { id: 'a', n: 'Poulet', k: 110, p: 23.4, c: 0, f: 1.5, kind: 'p', max: 300 }, rice = { id: 'b', n: 'Riz', k: 350, p: 7.4, c: 77.5, f: 1, kind: 'c', max: 120 };
  const skyr = { id: 'c', n: 'Skyr', k: 57, p: 9.5, c: 3.6, f: 0.5, kind: 'p', sweet: true, max: 300 }, all = [skyr, rice, chicken];
  const [best] = J.finish({ k: 300, p: 50, f: 20 }, all);
  assert.deepEqual(best.items.map(e => [e.id, e.g]), [['a', 210]]);
  assert.deepEqual(J.finish({ k: 550, p: 45, f: 20 }, all)[0].items.map(e => e.id), ['a', 'b']);
  for (const k of [60, 120, 300, 550, 900]) for (const p of [0, 4, 20, 50, 90]) for (const x of J.finish({ k, p, f: 5 }, all)) { assert.ok(x.k <= k + 0.01, k + ' ' + p); assert.ok(x.items.every(e => e.g > 0 && e.g <= e.max)); }
  assert.deepEqual(J.finish({ k: 300, p: 50, f: 5 }, []), []);
});
test('phrase: amounts, units, pieces, dictation without commas', () => {
  const said = s => J.phrase(s).map(x => [x.words, x.g, x.sure]);
  assert.deepEqual(said("60 g d'avoine, 10 g de miel, 200 ml de lait"), [['avoine', 60, true], ['miel', 10, true], ['lait', 200, true]]);
  assert.deepEqual(said("60 grammes de flocons d'avoine 10 grammes de miel 200 millilitres de lait").map(x => x[1]), [60, 10, 200]);
  assert.deepEqual(said('Avoine 60 g miel 10 g'), [['avoine', 60, true], ['miel', 10, true]]);
  assert.deepEqual(said('riz 62,5 g, poulet 150g'), [['riz', 62.5, true], ['poulet', 150, true]]);
  assert.deepEqual(said('Deux œufs et une demi-banane'), [['oeuf', 110, false], ['banane', 60, false]]);
  assert.deepEqual(said("une cuillère à soupe d'huile d'olive, 2 c. à c. de miel"), [['huile olive', 10, false], ['miel', 16, false]]);
  assert.deepEqual(said('2 steaks hachés 5 % de 125 g'), [['steak hache 5%', 250, true]]);
  assert.deepEqual(said('lait demi-écrémé 20 cl'), [['lait demi ecreme', 200, true]]);
  assert.deepEqual(said('deux cents grammes de riz cuit et cent cinquante grammes de poulet'), [['riz cuit', 200, true], ['poulet', 150, true]]);
  assert.deepEqual(said(''), []); assert.deepEqual(said('0 g de riz'), []);
});
test('record: more weight, or more repetitions at the best weight; never the first time', () => {
  const s = [{ day: '2026-12-10', ex: [{ n: 'Squat', kg: 60, reps: [8, 8, 7] }] }, { day: '2026-12-03', ex: [{ n: 'squat', kg: 62.5, reps: [5] }, { n: 'Pompes', kg: null, reps: [20] }] }], t = '2026-12-24';
  const r = (n, kg, reps, day = t) => J.record(s, { n, kg, reps }, day);
  assert.deepEqual(r('Squat', 65, [3]), { kind: 'kg', now: 65, was: 62.5 }); assert.equal(r('Squat', 60, [12]), null);
  assert.deepEqual(r('Squat', 62.5, [6, 4]), { kind: 'reps', now: 6, was: 5, kg: 62.5 }); assert.equal(r('Squat', 62.5, [5]), null);
  assert.equal(r('Curl', 20, [8]), null); assert.equal(r('Squat', 80, [0]), null); assert.equal(r('Squat', 60, [8], '2026-12-03'), null);
  assert.deepEqual(r('Pompes', null, [22]), { kind: 'reps', now: 22, was: 20, kg: 0 });
});
test('spread: gives back evenly, never more than the room', () => {
  const sum = o => Object.values(o).reduce((a, x) => a + x, 0), six = max => Array.from({ length: 6 }, (_, i) => ['d' + i, max]);
  const a = J.spread(700, six(250)); assert.equal(sum(a), 700); assert.ok(Math.max(...Object.values(a)) - Math.min(...Object.values(a)) <= 10);
  assert.equal(sum(J.spread(2000, six(155))), 900); assert.deepEqual(J.spread(500, six(0)), {}); assert.deepEqual(J.spread(500, [['x', -40], ['y', 100]]), { y: 100 });
});
test('usual: the meal most days look like, with the latest amounts', () => {
  const e = (n, g) => ({ n, g }), oats = g => [e('Avoine', g), e('Lait', 200), e('Miel', 10)];
  const u = J.usual([[e('Croissant', 60)], oats(70), [...oats(60), e('Banane', 100)], oats(60)]);
  assert.equal(u.n, 3); assert.deepEqual(u.items, [e('Avoine', 70), e('Lait', 200), e('Miel', 10)]);
  assert.equal(J.usual([oats(60), oats(60)]), null); assert.equal(J.usual([]), null); assert.equal(J.usual([[e('a', 1)], [e('b', 1)], [e('c', 1)], [e('d', 1)]]), null);
});
test('pack: barcode, table, kJ, and what is refused', () => {
  const r = { code: '3229820019307', n: ' Skyr ', k: 57, p: 9.5, c: 3.6, f: 0.2, fi: null, su: 3.6, sa: 0.1 };
  assert.deepEqual(J.pack(r), { code: '3229820019307', food: { n: 'Skyr', k: 57, p: 9.5, c: 3.6, f: 0.2, su: 3.6, sa: 0.1 }, odd: false });
  assert.equal(J.pack({ ...r, code: '3229820019308' }).code, ''); assert.equal(J.pack({ ...r, k: null, kj: 242 }).food.k, 58);
  assert.equal(J.pack({ ...r, p: null }).food, null); assert.equal(J.pack({ ...r, k: 242 }).odd, true); assert.equal(J.pack(null).food, null); assert.equal(J.pack([]).food, null);
});
test('volume: main muscles count one, helpers half, unknown names are given back', () => {
  const s = [{ ex: [{ n: 'Développé couché', reps: [8, 8, 8] }, { n: 'Curl haltères', reps: [8, 0, 8] }, { n: 'Machine bleue', reps: [8] }] }], v = J.volume(s);
  assert.equal(v.sets.pecs, 3); assert.equal(v.sets.triceps, 1.5); assert.equal(v.sets.biceps, 2); assert.equal(v.sets.dos, 0); assert.deepEqual(v.unknown, ['Machine bleue']);
  const w = J.volume(s, { 'machine bleue': 'dos' }); assert.equal(w.sets.dos, 1); assert.deepEqual(w.unknown, []);
  for (const [n, m] of [['Leg curl', 'ischios'], ['Curl biceps', 'biceps'], ['Développé couché prise serrée', 'triceps'], ['Presse à cuisses', 'quadri'], ['Extension mollets', 'mollets'], ['Rowing', 'dos']]) assert.equal(J.works(n).main[0], m, n);
});
test('brands: one letter wrong is put right', async () => {
  const b = J.brands(); await b.load(Array.from({ length: 6 }, (_, i) => `${i}\tFlocons d'avoine ${i}\tBjorg\t362\t11\t58\t7`).join('\n'));
  assert.equal(b.fix("flocons d'avoine jorg"), 'flocons d avoine bjorg'); assert.equal(b.fix('bjork'), 'bjorg'); assert.equal(b.fix('zzqx'), ''); assert.equal(b.fix('bjorg'), '');
  assert.ok(J.near('jorg', 'bjorg') && J.near('danon', 'danone') && !J.near('auchan', 'aldi') && !J.near('lait', 'latte'));
});
test('phrase: a dish and its ingredients in one breath, each food once', () => {
  const said = s => J.phrase(s).map(x => x.words + (x.g ? ' ' + x.g : '')).join(', '), all = 'riz 80, escalope 150, maizena, pate curry, eau coco';
  assert.equal(said('riz curry riz 80 g escalope 150 g maïzena pâte de curry eau de coco'), all);
  assert.equal(said('Requery, ma dose de riz 80 g, escalope 150 g, maïzena, pâte de curry, eau de coco'), all);
  assert.equal(said('riz riz escalope riz'), 'riz, escalope'); assert.equal(said('riz cuit 200 g, riz basmati'), 'riz basmati 200');
  assert.equal(said('lait de coco 100 g, lait 200 ml'), 'lait coco 100, lait 200'); assert.equal(said('riz 80 g de poulet 150 g'), 'riz 80, poulet 150');
  assert.equal(said('un yaourt fraise et jus de pomme'), 'yaourt fraise 125, jus pomme'); assert.ok(J.phrase('riz 80 g, riz 100 g')[0].twice);
});
test('phrase: portions and grams in one breath', () => {
  const said = s => J.phrase(s).map(x => [x.words, x.g, x.count || 0, x.unit || '']);
  assert.deepEqual(said('3 galettes de riz 21g beurre de cacahuète 2 tranches de pain de mies harrys complet 15g de confiture sans sucre gerble 10g d’amande 1 carré de chocolat 85% de caco lindt'),
    [['galette riz', 22.5, 3, ''], ['beurre cacahuete', 21, 0, ''], ['pain mie harry complet', 56, 2, 'tranche'], ['confiture sans sucre gerble', 15, 0, ''], ['amande', 10, 0, ''], ['chocolat 85% caco lindt', 10, 1, 'carre']]);
  assert.deepEqual(said('2 portions de riz'), [['riz', 160, 2, 'portion']]); assert.deepEqual(said('3 galettes de riz 21 g'), [['galette riz', 21, 0, '']]);
  assert.deepEqual(said('2 steaks de 125 g'), [['steak', 250, 0, '']]); assert.deepEqual(said('une canette de coca, 4 petits beurres'), [['coca', 330, 1, 'canette'], ['petit beurre', 32, 4, '']]);
});
test('phrase: a workout in one sentence', () => {
  const known = [{ n: 'Développé couché', count: 3, mine: 1 }, { n: 'Dips', count: 3, mine: 1 }, { n: 'Squat' }, { n: 'Presse à cuisses' }, { n: 'Curl marteau' }, { n: 'Curl haltères' }];
  const said = s => J.workout(s, known).map(x => `${x.n} ${x.kg} ${x.reps}`).join(' | ');
  assert.equal(said('développé couché 60 kg 8 8 7, dips 10 9 8'), 'Développé couché 60 8,8,7 | Dips null 10,9,8');
  assert.equal(said('Développer couché soixante-deux kilos et demi 3 séries de 8 dips 3x10'), 'Développé couché 62.5 8,8,8 | Dips null 10,10,10');
  assert.equal(said('couché 62,5 kg 8,8,7'), 'Développé couché 62.5 8,8,7'); assert.equal(said('squat 80 3x8, presse 3 fois 10 à 120 kg'), 'Squat 80 8,8,8 | Presse à cuisses 120 10,10,10');
  assert.equal(said('dips 887'), 'Dips null 8,8,7'); assert.equal(said("j'ai fait 60 kg au développé couché 8 8 7"), 'Développé couché 60 8,8,7');
  assert.equal(said('Curl marteau 12 kg par haltère 10 10 9'), 'Curl marteau 12 10,10,9'); assert.ok(J.workout('squat 100 kg 5 110 kg 3', known)[0].mixed);
  const x = J.workout('Tirage à genoux 30 kg 12 12', known)[0]; assert.equal(x.known, false); assert.equal(x.n, 'Tirage genoux');
});
test('phrase: portions of a food', () => {
  const p = f => J.portions({ id: '1', ...f }).map(x => x.u + ' ' + x.g).join(', ');
  assert.equal(p({ n: 'Pain de mie complet' }), 'tranche 28'); assert.equal(p({ n: 'Pain de mie american sandwich', b: 'Harrys', u: 42.9 }), 'tranche 42.9'); assert.equal(p({ n: 'Barre protéinée', b: 'X', u: 60 }), 'portion 60');
  assert.equal(p({ id: '13005', n: 'Banane, crue' }), ' 120'); assert.equal(p({ n: 'Lait demi-écrémé, UHT' }), 'verre 200'); assert.equal(p({ id: '9100', n: 'Riz blanc, cru' }), ''); assert.equal(p({ n: 'Pain au chocolat' }), '');
});
test('pantry: goes down with what is eaten, raw or cooked, by the piece, oldest first', () => {
  const rice = { id: '9100', n: 'Riz blanc, cru', k: 350, g: 1000, at: 10, day: '2026-01-01', kind: '9100' }, eat = (id, n, k, g, at = 20, day = '2026-01-02') => ({ id, n, k, g, at, day }), left = (items, eaten) => J.stock(items, eaten).map(x => x.left);
  assert.deepEqual(left([rice], [eat('9100', 'Riz blanc, cru', 350, 80)]), [920]);
  assert.deepEqual(left([rice], [eat('9104', 'Riz blanc, cuit', 140, 200)]), [920]); // 200 g cooked
  assert.deepEqual(left([rice], [eat('b1', 'Riz basmati', 350, 80)]), [920]); // another brand
  assert.deepEqual(left([rice], [eat('b2', 'Galettes de riz', 380, 80), eat('b3', 'Riz au lait', 120, 80), eat('9100', 'Riz blanc, cru', 350, 80, 5), eat('9100', 'Riz blanc, cru', 350, 80, 20, '2025-12-30')]), [1000]);
  assert.deepEqual(left([{ ...rice, g: 50 }, { ...rice, id: 'b9', n: 'Riz thaï', at: 12, g: 500 }], [eat('x', 'Riz', 350, 80)]), [0, 470]); assert.deepEqual(left([{ ...rice, g: 50 }], [eat('9100', 'Riz blanc, cru', 350, 80)]), [0]);
});
test('pantry: what a sentence of groceries weighs, what a meal lacks, what a photo says', () => {
  const f = { 'riz': { id: '9100', n: 'Riz blanc, cru' }, 'lait': { id: '19041', n: 'Lait demi-écrémé' }, 'oeuf': { id: '22000', n: 'Oeuf cru' }, 'miel': { id: '31008', n: 'Miel' }, 'yaourt': { id: '19593', n: 'Yaourt nature' } }, g = s => J.phrase(s).map(x => J.bought(x, f[x.words], x.g));
  assert.deepEqual(g('1,5 kg de riz, 2 bouteilles de lait, 6 oeufs, un pot de miel, 4 pots de yaourt, riz'), [1500, 2000, 330, 500, 500]); assert.deepEqual(g('riz, 2 paquets de riz'), [2000]); assert.deepEqual(g('riz'), [1000]);
  assert.equal(J.packOf({ id: 'b', n: 'Pain de mie complet 600g' }), 600);
  const have = [{ id: '9100', n: 'Riz blanc, cru', k: 350, kind: '9100', left: 200 }];
  assert.deepEqual(J.lacks([{ id: '9100', n: 'Riz blanc, cru', k: 350, g: 80 }, { id: '17270', n: 'Huile d\'olive', k: 900, g: 10 }, { id: '36017', n: 'Poulet, filet', k: 110, g: 150 }], have), ['Poulet, filet']); assert.deepEqual(J.lacks([{ id: '9100', n: 'Riz blanc, cru', k: 350, g: 400 }], have), ['Riz blanc, cru']);
  assert.equal(J.shopping([{ nom: 'riz basmati', marque: 'Taureau', grammes: 1000 }, { nom: 'oeufs', nombre: 6 }, { nom: 'pâtes', paquets: 2 }, { nom: 'mâche, 12 €' }, { nom: '' }, null]), '1000 g de riz basmati Taureau, 6 oeufs, 2 paquets de pâtes, mâche €');
});
