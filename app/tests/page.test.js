// Drives the real page in headless Chromium with an in-memory store.
// Run: PW=<folder holding playwright-core> CHROME=<chromium binary> node --test tests/page.test.js
const test = require('node:test'), assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require(path.join(process.env.PW, 'node_modules/playwright-core'));
const root = path.join(__dirname, '..');

function fakeClaude() {
  const data = JSON.parse(localStorage.store || '{}'), subs = new Set();
  const merge = (a, b) => { for (const k in b) if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) merge(a[k] = a[k] || {}, b[k]); else a[k] = b[k]; };
  const wait = () => new Promise((ok, no) => setTimeout(() => window.failWrites ? no({ code: 'unavailable' }) : ok(), 15));
  const saved = () => { localStorage.store = JSON.stringify(data); subs.forEach(f => f()); };
  const meta = { fromCache: false, hasPendingWrites: false };
  const snap = p => ({ id: p.split('/').pop(), exists: p in data, data: () => data[p] && structuredClone(data[p]), metadata: meta });
  const listen = (get, next) => { const f = () => next(get()); subs.add(f); setTimeout(f, 10); return () => subs.delete(f); };
  const doc = p => ({ get: async () => { await new Promise(r => setTimeout(r, 5)); return snap(p); },
    set: async b => { await wait(); data[p] = structuredClone(b); saved(); },
    update: async b => { await wait(); if (!data[p]) throw { code: 'invalid_argument' }; merge(data[p], structuredClone(b)); saved(); },
    delete: async () => { await wait(); delete data[p]; saved(); }, onSnapshot: next => listen(() => snap(p), next) });
  const sample = { limits: async () => ({ images: { maxCount: 5, mediaTypes: ['image/jpeg', 'image/png'] } }),
    json: async (prompt, o) => { window.asked = { prompt, type: o.images.type }; await new Promise(r => setTimeout(r, 40)); if (window.photoFails) throw { code: window.photoFails }; return window.photoSays || []; } };
  const collection = p => { const c = { doc: id => doc(p + '/' + id), orderBy: () => c, limit: () => c,
    onSnapshot: next => listen(() => ({ docs: Object.keys(data).filter(k => k.startsWith(p + '/')).sort().reverse().map(snap), metadata: meta }), next) }; return c; };
  window.claude = { use: async n => window.signedOut ? null : n === 'db' ? { collection, doc } : n === 'sample' ? (window.noPhoto ? null : sample) : n === 'assets' ? { upload: async b => { window.sent = [b.type, b.size]; return { id: 'photo1', url: '/_blob/photo1' }; } } : { id: async () => 'moi', ...(window.guest ? { isOwner: async () => false, canEdit: async () => false, can: async () => false } : {}) } };
}

let server, browser, url;
test.before(async () => {
  server = http.createServer((q, r) => {
    const f = path.join(root, q.url === '/' ? 'index.html' : q.url.startsWith('/_blob/') ? 'photos/curry.jpg' : path.normalize(q.url));
    if (!fs.existsSync(f)) return r.writeHead(404).end();
    r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.csv': 'text/csv', '.jpg': 'image/jpeg' }[path.extname(f)]);
    r.end(fs.readFileSync(f));
  }).listen(0);
  url = 'http://localhost:' + server.address().port + '/';
  browser = await chromium.launch({ executablePath: process.env.CHROME });
});
test.after(async () => { await browser.close(); server.close(); });

async function page(opts = {}) {
  const ctx = await browser.newContext({ hasTouch: !!opts.phone, isMobile: !!opts.phone, viewport: { width: opts.width || 720, height: 900 }, colorScheme: opts.dark ? 'dark' : 'light', reducedMotion: 'reduce', deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
  // FONTS: a folder with manrope-<weight>.woff2, to see the real letters in the screenshots.
  const face = w => `@font-face{font-family:Manrope;font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(process.env.FONTS, 'manrope-latin-' + w + '-normal.woff2'), 'base64')})}`;
  await ctx.route(/fonts\.g/, r => process.env.FONTS ? r.fulfill({ contentType: 'text/css', body: [500, 600, 700, 800].map(face).join('') }) : r.abort());
  const p = await ctx.newPage();
  p.setDefaultTimeout(5000);
  p.errors = [];
  p.on('pageerror', e => p.errors.push(String(e)));
  if (opts.signedOut) await p.addInitScript(() => { window.signedOut = true; });
  if (opts.guest) await p.addInitScript(() => { window.guest = true; });
  if (opts.hour != null) await p.clock.setFixedTime(new Date(new Date().setHours(opts.hour, 5, 0, 0)));
  // fresh: a person who has not said yet which parts of the app they want.
  if (!opts.signedOut && !opts.guest) await p.addInitScript(d => { localStorage.store = localStorage.store || JSON.stringify(d); }, { ...(opts.fresh ? {} : { 'data/users/moi/lists/profile/parts': opts.parts || { food: true, gym: true, cook: true } }), ...opts.store });
  await p.addInitScript(fakeClaude);
  await p.goto(url);
  if (!opts.home) await p.click('#tojournal');
  return p;
}
const text = (p, s) => p.locator(s).innerText();
const int = t => parseInt(t.replace(/\D/g, '') || '0');
const kcal = async p => int(await text(p, '#kcal'));
const lines = p => p.locator('#journal li').count();
const until = (p, n) => p.waitForFunction(n => document.querySelectorAll('#journal li').length === n, n);
// Reaches a page the way a person does, from anywhere the bar is shown.
async function tab(p, t) {
  const way = { journal: ['accueil', '#tojournal'], objectifs: ['profil', '.menu [data-to=objectifs]'], infos: ['profil', '#editme'], seance: ['profil', '.menu [data-to=seance]'] }[t] || [t];
  await p.click(`#dock [data-tab=${way[0]}]`);
  if (way[1]) await p.click(way[1]);
}
const page2 = (p, v) => p.click('#page-' + v);
const leave = p => p.click('#back');
// Unfolds every meal of the day.
async function unfold(p) { for (const b of await p.$$('[data-do=fold][aria-expanded=false]')) await p.click('#' + await b.getAttribute('id')); }
async function find(p, q, hit = 0) {
  await p.waitForSelector('#q'); await p.fill('#q', q);
  await p.waitForSelector('#found h3'); await p.waitForTimeout(200); await p.click('#hit' + hit);
}
async function add(p, slot, ...foods) {
  await p.click('#add-' + slot);
  for (const [q, g] of foods) { await find(p, q); await p.fill('#g', String(g)); await p.click('#ok'); await p.waitForTimeout(60); }
  await p.click('#done');
}
const chicken = ['filet sans peau cru', 200], rice = ['riz blanc cru', 80]; // 110 and 350 kcal per 100 g
const shot = async (p, n) => { if (process.env.SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); } };
const clean = p => assert.deepEqual(p.errors, []);

test('add in two meals, move, edit, delete, undo, reload', async () => {
  const p = await page();
  await add(p, 'd', chicken, rice); await add(p, 'm', ['flocons d avoine', '62,5']);
  const all = Math.round(220 + 280 + 369 * .625);
  assert.equal(await kcal(p), all); assert.match(await text(p, '#slot-d'), /500 kcal/);
  await p.click('#slot-d li button >> nth=0'); await p.fill('#g', '100'); await p.selectOption('#sl', 's'); await p.click('#ok');
  await p.waitForSelector('#slot-s li'); assert.match(await text(p, '#slot-s'), /110 kcal/);
  await p.click('#slot-s [data-do=del]'); await until(p, 2); await p.click('#undo'); await until(p, 3);
  await p.waitForTimeout(100); await p.reload(); await p.click('#tojournal'); await until(p, 3);
  assert.equal(await kcal(p), all - 110); clean(p);
});
test('brands: by name, brand and barcode, with the serving', async () => {
  const p = await page();
  await p.click('#add-m'); await p.fill('#q', "flocons d'avoine bjorg");
  await p.waitForFunction(() => /Marques[\s\S]*Bjorg/.test(document.querySelector('#found').innerText));
  await p.locator('#found li button', { hasText: /portion 60/ }).first().click();
  await p.click('[data-c="1"]'); assert.match(await text(p, '#live'), /217 kcal/); await p.click('#ok');
  await p.waitForFunction(() => /1 aliment/.test(document.querySelector('#sofar')?.innerText));
  await p.fill('#q', '3229820019307'); await p.waitForFunction(() => document.querySelectorAll('#found li').length === 1);
  assert.match(await text(p, '#found'), /Bjorg/); clean(p);
});
test('refuses bad weights', async () => {
  const p = await page();
  await p.click('#add-d'); await find(p, 'riz blanc');
  for (const bad of ['', '0', '-5', 'abc', '99999']) { await p.fill('#g', bad); await p.click('#ok'); assert.match(await text(p, '#err'), /poids/, bad); }
});
test('copy a day or one meal, then replace one dish only', async () => {
  const p = await page();
  await p.click('#prev'); await add(p, 'd', chicken, rice); await add(p, 's', ['banane crue', 120]);
  await p.click('#next'); await p.click('#again-d'); await until(p, 2);
  await p.click('#undo'); await until(p, 0); await p.click('#copy'); await p.waitForSelector('#fold-s'); await unfold(p); await until(p, 3);
  assert.match(await text(p, '#slot-s'), /Banane/);
  await p.click('#slot-d li button >> nth=0'); await p.click('#swapfood');
  await find(p, 'steak hache 5% cru'); await p.fill('#g', '125'); await p.click('#ok');
  await p.waitForFunction(() => /steak haché 5%[\s\S]*Riz blanc/.test(document.querySelector('#slot-d').innerText));
  assert.doesNotMatch(await text(p, '#journal'), /Poulet/); assert.equal(await lines(p), 3);
  await p.click('#prev'); assert.match(await text(p, '#journal'), /Poulet/);
  await p.click('#tocopy'); await p.waitForFunction(() => document.querySelector('#dayname').innerText === "Aujourd'hui"); await p.waitForTimeout(80); await unfold(p); await until(p, 6); assert.equal(await text(p, '#dayname'), "Aujourd'hui"); clean(p);
});
test('build a whole meal, then log it, a cooked share, and edit it', async () => {
  const p = await page();
  await tab(p, 'repas'); await p.click('#build'); await p.fill('#mn', 'Poulet riz');
  await p.click('#additem'); await find(p, chicken[0]); await p.fill('#g', '200'); await p.click('#ok');
  await find(p, rice[0]); await p.fill('#g', '100'); await p.click('#ok'); await p.click('#done');
  assert.equal(await p.inputValue('#mn'), 'Poulet riz'); assert.match(await text(p, '#mtot'), /570 kcal/);
  await p.click('[data-do=dcat][data-v=d]'); await p.click('#coverbtn'); await shot(p, 'photo-recette'); await p.click('.pics [data-img=curry]'); assert.equal(await p.inputValue('#mn'), 'Poulet riz');
  await p.click('#savemeal'); await p.waitForSelector('text=Poulet riz'); await p.waitForTimeout(80);
  await tab(p, 'journal'); await p.click('#add-d'); await p.click('#seg-recette'); await p.click('#found [data-do=meal]');
  await p.click('[data-x="2"]'); assert.match(await text(p, '#live'), /1\s?140 kcal/);
  await p.click('#ok'); await p.click('#done'); await until(p, 2); assert.equal(await kcal(p), 1140);
  await tab(p, 'repas'); await p.click('.mine .open'); await p.click('[data-do=editmeal]'); assert.equal(await p.getAttribute('[data-do=dcat][data-v=d]', 'aria-pressed'), 'true'); await p.fill('#cooked', '400'); await p.click('#savemeal'); await p.waitForTimeout(80);
  await p.click('.mine .open'); await p.waitForFunction(() => /Plat cuit/.test(document.querySelector('#recette').innerText));
  await p.click('#use'); await p.fill('#g', '200'); await p.selectOption('#sl', 's'); await p.click('#ok'); await leave(p);
  await tab(p, 'journal'); await until(p, 3); assert.equal(await kcal(p), 1140 + 285); clean(p);
});
test('save a meal from the journal', async () => {
  const p = await page();
  await add(p, 'd', chicken, rice); await p.click('#keep-d'); await p.fill('#mn', 'Midi'); await p.click('#savemeal');
  await p.waitForSelector('.mine >> text=Midi'); assert.match(await text(p, '#repas'), /Midi[\s\S]*500 kcal/); clean(p);
});
const fillMe = async (p, age, cm, kg, pace) => { await p.fill('#bage', age); await p.fill('#bcm', cm); await p.fill('#bkg', kg); if (pace) await p.selectOption('#bpace', pace); };
test('goals: estimate, save, see what is left', async () => {
  const p = await page();
  await tab(p, 'infos'); await p.click('#saveme'); assert.match(await text(p, '#berr'), /âge/);
  await fillMe(p, '30', '180', '80,1'); await p.fill('#bkg', '80'); assert.match(await text(p, '#gweek'), /2.760 kcal[\s\S]*stable/);
  await p.selectOption('#bpace', '-0.5'); assert.match(await text(p, '#gweek'), /2.210 kcal[\s\S]*500 g perdus/);
  await p.fill('#bkg', '50'); await p.click('#saveme'); assert.match(await text(p, '#berr'), /médecin/);
  await p.fill('#bkg', '80'); await p.selectOption('#bpace', '0'); await p.click('#saveme'); await p.waitForSelector('#now'); assert.match(await text(p, '#now'), /2.760/);
  await p.click('#aim-modifier'); assert.equal(await p.inputValue('#gk'), '2760');
  const macros = () => p.$$eval('#gp,#gc,#gf', l => l.map(e => +e.value)), before = await macros(), pace = v => p.click(`.paces [data-v="${v}"]`);
  await pace(-0.5); assert.equal(await p.inputValue('#gk'), '2210'); assert.match(await text(p, '#gweek'), /500 g perdus/);
  (await macros()).forEach((v, i) => assert.notEqual(v, before[i]));
  for (const [v, g] of [['0.1', 100], ['0.25', 250], ['0.5', 500]]) { await pace(v); assert.match(await text(p, '#gweek'), new RegExp(g + ' g pris')); }
  assert.match(await text(p, '#gweek'), /rapide[\s\S]*400 g/);
  await pace(-0.5); await p.fill('#gk', '1500'); assert.match(await text(p, '#gweek'), /trop bas/);
  assert.match(await text(p, '#rules'), /1,8 à 2,2 g par kilo[\s\S]*80 kg : 144 à 176 g/);
  await p.fill('#gk', '2500'); await p.click('#savegoals'); await p.waitForSelector('#now'); assert.match(await text(p, '#objectifs'), /Perte de poids[\s\S]*−250 g/); await shot(p, 'objectifs-perte');
  await tab(p, 'journal'); assert.match(await text(p, '#left'), /2.500 kcal restantes/);
  await add(p, 'd', chicken); assert.match(await text(p, '#left'), /2.280 kcal restantes/); assert.equal(await kcal(p), 220);
  await tab(p, 'infos'); assert.equal(await p.inputValue('#bpace'), '-0.5'); clean(p);
});
test('profile: typed once, kept, weight updated, goals follow', async () => {
  const p = await page(), goal = async () => { await tab(p, 'objectifs'); await p.waitForSelector('#now'); return int((await text(p, '#now')).split('kcal')[0]); };
  await tab(p, 'infos'); await p.fill('#bname', 'Zoé <b>'); await fillMe(p, '22', '172', '57', '0.25'); await p.click('#saveme');
  await p.waitForSelector('#now'); await tab(p, 'profil'); assert.match(await text(p, '#profil'), /Zoé <b>[\s\S]*Prise de masse[\s\S]*57 kg[\s\S]*1,72 m[\s\S]*22 ans/);
  const k = await goal(); await p.reload(); assert.equal(await text(p, '#accueil .face'), 'Z'); await p.waitForSelector('.pct'); assert.equal(await goal(), k);
  await tab(p, 'profil'); await p.click('#me'); await p.fill('#kg', '60'); await p.click('#ok'); await p.waitForFunction(() => /60 kg/.test(document.querySelector('#me').innerText));
  await tab(p, 'objectifs'); assert.match(await text(p, '#review'), /de 57 à 60 kg/); await shot(p, 'proposition');
  await tab(p, 'accueil'); await p.click('#apply'); await p.waitForSelector('#review', { state: 'detached' }); assert.ok(await goal() > k);
  await tab(p, 'infos'); assert.equal(await p.inputValue('#bkg'), '60'); assert.equal(await p.inputValue('#bage'), '22'); await p.click('#cancelme');
  await p.click('#me'); await p.fill('#kg', '62'); await p.click('#ok'); await tab(p, 'accueil'); await p.click('#keepgoals'); await p.waitForSelector('#review', { state: 'detached' });
  await p.reload(); await p.waitForSelector('.pct'); await p.waitForTimeout(80); assert.equal(await p.locator('#review').count(), 0); clean(p);
});
test('weekly adjustment from food and weight', async () => {
  const J = require('../lib.js'), base = 'data/users/moi/lists/', store = {}, t = J.dayKey ? J.dayKey(new Date()) : null;
  const b = { sex: 'h', age: 22, cm: 172, kg: 60, act: 1.55, pace: 0.25 };
  for (let i = 1; i < 25; i++) { const day = J.shiftDay(t, -i); store[base + 'days/' + day] = { day, entries: { a: { id: '1', n: 'Riz', k: 100, p: 5, c: 15, f: 2, g: 2900, at: 1, s: 'd' } } }; store[base + 'weights/' + day] = { day, kg: 60 }; }
  store[base + 'profile/goals'] = { ...J.goals(b), body: b, at: J.shiftDay(t, -20) };
  const p = await page({ store, home: true }), before = J.goals(b).k;
  await p.waitForSelector('#review'); assert.match(await text(p, '#review'), /2.900 kcal par jour en moyenne et ton poids est stable/); await shot(p, 'ajustement');
  await p.click('#apply'); await p.waitForSelector('#review', { state: 'detached' });
  await tab(p, 'objectifs'); await p.click('#aim-modifier'); const after = +await p.inputValue('#gk'); assert.ok(after >= before + 50 && after <= before + 250, before + ' ' + after);
  await tab(p, 'suivi'); await p.click('#tab-poids'); assert.match(await text(p, '#suivi'), /Maintien mesuré[\s\S]*Ma dépense réelle[\s\S]*24 pesées/); clean(p);
});
test('favourites and recents add in one click', async () => {
  const p = await page();
  await p.click('#add-d'); await find(p, chicken[0]); await p.fill('#g', '150'); await p.click('#fav');
  await p.waitForSelector('#fav[aria-pressed=true]'); await p.click('#ok');
  await p.waitForFunction(() => /Favoris[\s\S]*Récents/.test(document.querySelector('#found').innerText));
  await p.click('#plus0'); await p.waitForTimeout(80); await p.click('#plus1'); await p.waitForTimeout(80); await p.click('#done');
  await until(p, 3); assert.equal(await kcal(p), 495); clean(p);
});
test('own product: checked, shown as text, history unchanged by an edit', async () => {
  const p = await page();
  await p.click('#add-c'); await p.fill('#q', 'Zzz <b>x</b>'); await p.click('#newfood');
  await p.fill('#pk', '260'); await p.fill('#pp', '60'); await p.fill('#pc', '50'); await p.fill('#pf', '0');
  await p.click('#ok'); assert.match(await text(p, '#err'), /100 g/);
  await p.fill('#pk', '60'); await p.fill('#pp', '10,5'); await p.fill('#pc', '4'); await p.click('#ok');
  await p.fill('#g', '200'); await p.click('#ok'); await p.waitForSelector('#sofar');
  await find(p, 'zzz'); await p.click('#editfood'); await p.fill('#pk', '70'); await p.click('#ok'); await p.waitForSelector('text=Produit modifié');
  await p.fill('#q', ''); await p.waitForFunction(() => /140 kcal/.test(document.querySelector('#found').innerText));
  await p.click('#done'); assert.match(await text(p, '#journal'), /Zzz <b>x<\/b>/); assert.equal(await kcal(p), 120); clean(p);
});
test('progress: average of noted days, open a day, weight curve', async () => {
  const p = await page();
  await add(p, 'd', chicken); await p.click('#prev'); await add(p, 'd', ['riz blanc cru', 100]);
  await tab(p, 'suivi'); await p.click('#tab-poids'); await p.click('#weigh'); await p.fill('#kg', '80,5'); await p.click('#ok'); await p.waitForSelector('#suivi li');
  await p.click('#tab-repas'); assert.equal(await p.locator('.plot button').count(), 7); await p.click('#span-30'); assert.equal(await p.locator('.plot button').count(), 30);
  assert.match(await text(p, '#suivi'), /sur 1 jour noté, sans aujourd'hui[\s\S]*Protéines[\s\S]*En clair/); const avg = int(await text(p, '#avg'));
  await p.click('.plot button >> nth=28'); assert.match(await text(p, '.picked'), new RegExp(avg + ' kcal')); await p.click('#openday'); assert.equal(await text(p, '#dayname'), 'Hier');
  await p.click('#dock [data-tab=accueil]'); assert.equal(await p.locator('#accueil .minis').count(), 0); await p.click('#toreview'); assert.match(await text(p, '.say'), /En clair/); await p.click('#pw'); await p.click('#nw'); clean(p);
});
test('periods: 90 days and all, by week', async () => {
  const J = require('../lib.js'), base = 'data/users/moi/lists/', store = {}, t = J.dayKey(new Date());
  for (let i = 0; i < 100; i++) { const day = J.shiftDay(t, -i); store[base + 'days/' + day] = { day, entries: { a: { id: '1', n: 'Riz', k: 100, p: 5, c: 15, f: 2, g: 2000 + (i < 50 ? 100 : 0), at: 1, s: 'd' } } }; }
  const p = await page({ store, home: true }); await tab(p, 'suivi'); await p.click('#span-90'); await p.waitForFunction(() => /89 jours not/.test(document.querySelector('#suivi').innerText));
  const n = await p.locator('.plot button').count(); assert.ok(n >= 13 && n <= 14, String(n)); assert.match(await text(p, '.picked'), /Semaine du[\s\S]*Moyenne/);
  await p.click('#span-0'); await p.waitForFunction(() => /99 jours not/.test(document.querySelector('#suivi').innerText)); assert.equal(await text(p, '#avg'), (2049).toLocaleString('fr-FR')); clean(p);
});
test('recipes: ideas, favourites, filter, sort, copy to mine with an own photo', async () => {
  const p = await page(), names = () => p.$$eval('.dish b', l => l.map(e => e.innerText));
  await tab(p, 'repas'); await p.click('#shelf-ideas'); assert.equal((await names()).length, 12);
  await p.fill('#find', 'saumon'); await p.waitForFunction(() => document.querySelectorAll('.dish').length === 1); await p.click('.dish .heart'); await p.fill('#find', '');
  await p.click('#cat-fav'); assert.equal((await names()).length, 1); await p.click('#cat-m'); assert.ok((await names()).includes('Omelette aux herbes'));
  await p.click('#cat-'); await p.click('#sort'); await p.check('[name=by][value=k]'); await p.click('#ok'); const l = await p.$$eval('.dish button small', x => x.map(e => parseInt(e.innerText))); assert.deepEqual(l, [...l].sort((a, b) => a - b));
  await p.click('#dish-r-curry'); assert.match(await text(p, '#recette'), /CC BY 2\.0/); await p.click('#editdish'); await p.click('#coverbtn');
  await p.setInputFiles('#cover', require('node:path').join(root, 'photos/paella.jpg')); await p.waitForFunction(() => /_blob\/photo1/.test(document.querySelector('.shape img').src));
  assert.deepEqual(await p.evaluate(() => window.sent[0]), 'image/jpeg'); await p.fill('#mn', 'Mon curry'); await p.click('#savemeal'); await p.waitForSelector('text=Mon curry');
  await p.reload(); await tab(p, 'repas'); await p.waitForSelector('.mine >> text=Mon curry'); await p.click('#shelf-ideas'); await p.waitForFunction(() => document.querySelectorAll('.dish').length === 12); await p.click('#cat-fav'); assert.equal((await names()).length, 1); clean(p);
});
// Drags the ruler: dx < 0 pulls it to the left, towards a higher weight.
async function drag(p, dx, touch) {
  const b = await p.locator('.ruler').boundingBox(), x = b.x + b.width / 2, y = b.y + 25;
  if (touch) {
    const c = await p.context().newCDPSession(p), send = (type, at) => c.send('Input.dispatchTouchEvent', { type, touchPoints: at == null ? [] : [{ x: at, y }] });
    await send('touchStart', x); for (let i = 1; i <= 10; i++) { await send('touchMove', x + dx * i / 10); await p.waitForTimeout(16); } await p.waitForTimeout(150); await send('touchEnd');
  } else { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y, { steps: 10 }); await p.waitForTimeout(150); await p.mouse.up(); }
}
for (const touch of [false, true]) test('weight: the ruler follows ' + (touch ? 'the finger' : 'the mouse'), async () => {
  const J = require('../lib.js'), y = J.shiftDay(J.dayKey(new Date()), -1), p = await page({ width: 390, home: true, store: { ['data/users/moi/lists/weights/' + y]: { day: y, kg: 57.3 } } });
  await p.waitForSelector('.kgtile b'); await p.click('.kgtile'); await p.click('#weigh'); await p.waitForTimeout(100);
  await drag(p, -50, touch); assert.equal(await p.inputValue('#kg'), '57,8');
  await drag(p, 120, touch); assert.equal(await p.inputValue('#kg'), '56,6');
  await shot(p, 'regle' + (touch ? 'doigt' : ''));
  await p.fill('#kg', '60'); await drag(p, -30, touch); assert.equal(await p.inputValue('#kg'), '60,3', 'starts from what was typed');
  await p.click('#ok'); await p.waitForFunction(() => /60,3/.test(document.querySelector('#suivi').innerText)); clean(p); await p.context().close();
});
test('keyboard: on a phone it waits for a field to be touched', async () => {
  const J = require('../lib.js'), y = J.dayKey(new Date()), base = 'data/users/moi/lists/', body = { sex: 'm', born: 2000, age: 26, cm: 175, kg: 57, act: 1.55 };
  const p = await page({ width: 390, home: true, phone: true, store: { [base + 'weights/' + y]: { day: y, kg: 57.3 }, [base + 'days/' + y]: { day: y, entries: { a: { id: 'x', n: 'Riz', k: 100, p: 6, c: 18, f: 0.5, g: 200, at: 1, s: 'm' } } }, [base + 'profile/goals']: { k: 2300, p: 115, c: 325, f: 60 } } });
  const typing = () => p.evaluate(() => /INPUT|TEXTAREA/.test(document.activeElement.tagName) && !/radio|checkbox/.test(document.activeElement.type)), seen = [];
  const quiet = async name => { await p.waitForTimeout(80); seen.push(name); assert.equal(await typing(), false, name); };
  await p.waitForSelector('.pct');
  // Every action that opens a sheet or a page, called the way its button does.
  const act = d => p.evaluate(d => { if (document.querySelector('dialog').open) document.querySelector('#cancel').click(); const b = document.createElement('button'); Object.assign(b.dataset, d); document.querySelector('main').append(b); b.click(); b.remove(); }, d);
  for (const [name, d] of Object.entries({ scan: {}, weigh: {}, new: {}, guess: {}, sort: {}, build: {}, cover: {}, additem: {}, add: { s: 'd' }, plan: {}, addexo: {}, edit: { k: 'a' }, objectifs: { do: 'nav', to: 'objectifs' }, infos: { do: 'nav', to: 'infos' } })) {
    await act({ do: name, ...d }); await quiet(name); if (/scan|edit/.test(name)) await shot(p, 'clavier-' + name);
  }
  await act({ do: 'scan' }); const y1 = (await p.locator('#ean').boundingBox()).y; await p.tap('#ean'); assert.equal(await typing(), true, 'a touched field'); assert.equal((await p.locator('#ean').boundingBox()).y, y1); await shot(p, 'scan-clavier');
  await p.fill('#ean', '12'); await p.tap('#ok'); await quiet('a touched button'); assert.match(await text(p, '#err'), /8 à 14 chiffres/); await p.tap('#cancel');
  await act({ do: 'edit', k: 'a' }); await p.tap('#g'); await p.waitForTimeout(100); await shot(p, 'clavier-dose'); await p.keyboard.type('150'); assert.equal(await p.inputValue('#g'), '150', 'typing replaces the old amount');
  clean(p); await p.context().close();
});
test('keyboard: the sheet stays above it, and Annuler closes it', async () => {
  const y = require('../lib.js').dayKey(new Date()), p = await page({ width: 390, home: true, phone: true, store: { ['data/users/moi/lists/weights/' + y]: { day: y, kg: 57.3 } } });
  await p.waitForSelector('.kgtile b'); await p.tap('.kgtile'); await p.tap('#weigh'); await p.waitForTimeout(100); const y0 = (await p.locator('#kg').boundingBox()).y;
  await p.tap('#kg'); await p.fill('#kg', '58,1'); await p.waitForTimeout(100); await shot(p, 'poids-clavier'); assert.equal((await p.locator('#kg').boundingBox()).y, y0, 'nothing moves when the keyboard comes');
  // An iPhone number pad leaves the top 60 % or so of the screen.
  for (const s of ['#kg', '.ruler', '#drop', '#ok']) { const b = await p.locator(s).boundingBox(); assert.ok(b.y >= 0 && b.y + b.height < 900 * 0.62, s + ' ' + JSON.stringify(b)); }
  await p.tap('#drop'); await p.waitForFunction(() => !document.querySelector('dialog').open); assert.match(await text(p, '#suivi'), /57,3/); await p.tap('#weigh'); await p.fill('#kg', '58,1');
  await p.tap('#ok'); await p.waitForFunction(() => /58,1/.test(document.querySelector('#suivi').innerText)); await p.waitForTimeout(50);
  clean(p); await p.context().close();
});
test('keyboard: leaving the barcode or the list goes back to where one was', async () => {
  const p = await page({ width: 390, home: true, phone: true }), seen = v => p.waitForFunction(v => !document.querySelector('dialog').open && document.querySelector('#' + v).innerText.trim() && !document.querySelector('#' + v).hidden && document.querySelector('#pick').hidden, v);
  for (const v of ['accueil', 'suivi', 'profil', 'repas']) {
    await p.tap(`#dock [data-tab=${v}]`); await seen(v);
    await p.tap('#plus'); await p.tap('#to-scan'); await p.tap('#cancel'); await seen(v);
    await p.tap('#plus'); await p.tap('#to-food'); await p.tap('#back'); await seen(v);
    await p.tap('#plus'); await p.tap('#to-scan'); await p.fill('#ean', '3229820019307'); await p.tap('#ok'); await p.waitForSelector('#pickhead h2'); assert.equal(await p.inputValue('#q'), '3229820019307'); await p.tap('#back'); await seen(v);
  }
  clean(p); await p.context().close();
});
test('weight: a flick keeps going, then stops on a tenth', async () => {
  const y = require('../lib.js').dayKey(new Date()), p = await page({ width: 390, home: true, store: { ['data/users/moi/lists/weights/' + y]: { day: y, kg: 57.3 } } });
  await p.emulateMedia({ reducedMotion: 'no-preference' }); await p.waitForSelector('.kgtile b'); await p.click('.kgtile'); await p.click('#weigh'); await p.waitForTimeout(600);
  const b = await p.locator('.ruler').boundingBox(); await p.mouse.move(b.x + 250, b.y + 20); await p.mouse.down(); await p.mouse.move(b.x + 150, b.y + 20, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(1800); const v = await p.inputValue('#kg'), kg = Number(v.replace(',', '.')); assert.ok(kg > 58.3 && kg < 66, v);
  await p.waitForTimeout(200); assert.equal(await p.inputValue('#kg'), v); clean(p); await p.context().close();
});
test('a whole meal: pulled to the left, moved, deleted, undone', async () => {
  const D = require('../lib.js').dayKey(new Date()), e = (n, s, i) => ({ id: n, n, k: 100, p: 6, c: 18, f: 0.5, g: 100, at: i, s });
  const p = await page({ width: 390, home: true, phone: true, store: { ['data/users/moi/lists/days/' + D]: { day: D, entries: Object.fromEntries([...Array.from({ length: 8 }, (_, i) => ['x' + i, e('Essai ' + i, 's', i)]), ['m1', e('Skyr', 'm', 0)]]) }, 'data/users/moi/lists/profile/goals': { k: 2300, p: 115, c: 325, f: 60 } } });
  const c = await p.context().newCDPSession(p), send = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y }] });
  const pull = async (sel, dx) => { await p.locator(sel).scrollIntoViewIfNeeded(); await p.waitForTimeout(80); const b = await p.locator(sel).boundingBox(), x = b.x + b.width - 60, y = b.y + 30; await send('touchStart', x, y); for (let i = 1; i <= 8; i++) { await send('touchMove', x + dx * i / 8, y); await p.waitForTimeout(12); } await p.waitForTimeout(120); await send('touchEnd'); await p.waitForTimeout(60); };
  const kc = n => p.waitForFunction(n => document.querySelector('#hk,#kcal')?.innerText.replace(/\D/g, '') === n, String(n)), dinner = '#accueil [data-slip=s]';
  await kc(900); await pull(dinner, -20); await p.waitForTimeout(350); assert.equal(await p.locator('.under').count(), 0, 'a small move does nothing');
  await pull(dinner, -120); await p.waitForSelector('.under'); await shot(p, 'glisser'); assert.equal(await p.isVisible('#accueil'), true);
  await p.tap('.under [data-do=dropmeal]'); await kc(100); await p.waitForSelector('#undo'); assert.match(await text(p, '#toast'), /Dîner supprimé/); await p.tap('#undo'); await kc(900);
  await pull(dinner, -330); await kc(100); await p.tap('#undo'); await kc(900);
  await pull(dinner, -120); await p.tap('.under [data-do=movemeal]'); await shot(p, 'deplacer'); await p.tap('[data-to=d]'); await p.waitForSelector('#accueil [data-slip=d]'); await kc(900); assert.equal(await p.locator(dinner).count(), 0); await p.waitForSelector('#undo'); assert.match(await text(p, '#toast'), /Dîner déplacé vers déjeuner/);
  await p.tap('#undo'); await p.waitForSelector(dinner); assert.equal(await p.locator('#accueil [data-slip=d]').count(), 0);
  await p.tap(dinner + ' .open'); await p.waitForSelector('#slot-s li'); assert.equal(await p.locator('#slot-s li').count(), 8);
  await p.locator('#slot-s [data-do=dropmeal]').scrollIntoViewIfNeeded(); await shot(p, 'repas-ouvert'); await p.tap('#slot-s [data-do=dropmeal]'); await p.waitForSelector('#slot-s.empty'); await p.tap('#undo'); await p.waitForSelector('#slot-s.full');
  await p.waitForTimeout(400); await p.evaluate(() => { window.failWrites = true; }); await pull('#slot-s .open', -300); await p.waitForTimeout(700); assert.equal(await p.locator('#slot-s.full').count(), 1); assert.equal(await p.locator('.slipped').count(), 0);
  clean(p); await p.context().close();
});
test('home: the arc, one stretch per meal, in every state of the day', async () => {
  const J = require('../lib.js'), base = 'data/users/moi/lists/', t = J.dayKey(new Date()), e = (g, s) => ({ id: s, n: 'Riz', k: 100, p: 6, c: 18, f: 0.5, g, at: 1, s });
  for (const [name, entries, says, plates] of [['vide', {}, /La journée commence/, 0], ['moitie', { a: e(500, 'm'), b: e(700, 'd') }, /Encore 1.100.kcal/, 2], ['pleine', { a: e(500, 'm'), b: e(900, 'd'), c: e(250, 'c'), d: e(650, 's') }, /Le compte est bon/, 4], ['rab', { a: e(500, 'm'), b: e(900, 'd'), c: e(250, 'c'), d: e(950, 's') }, /300 kcal de rab/, 4]]) {
    const p = await page({ width: 390, home: true, store: { [base + 'days/' + t]: { day: t, entries }, [base + 'profile/goals']: { k: 2300, p: 115, c: 325, f: 60 } } });
    await p.waitForFunction(s => new RegExp(s).test(document.querySelector('.hello').innerText), says.source); assert.equal(await p.locator('.part').count(), plates);
    await shot(p, 'arc-' + name); if (plates) { await p.locator('.part').nth(1).dispatchEvent('click'); await p.waitForSelector('#slot-d li'); await shot(p, 'journal-' + name); } clean(p); await p.context().close();
  }
});
test('home: day strip, add from the bar, barcode by photo', async () => {
  const p = await page({ home: true }), png = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('x') };
  await p.click('#plus'); await p.click('[data-slot=s]'); await p.click('#to-scan'); await p.fill('#ean', '12'); await p.click('#ok'); assert.match(await text(p, '#err'), /chiffres/);
  await p.evaluate(() => { window.photoSays = { code: '3229820019308' }; }); await p.setInputFiles('#code', png); await p.waitForFunction(() => /arrive pas/.test(document.querySelector('#err').innerText));
  await p.evaluate(() => { window.photoSays = { code: '3229820019307' }; }); await p.setInputFiles('#code', png);
  await p.waitForFunction(() => /Bjorg/.test(document.querySelector('#found').innerText)); await p.click('#hit0'); await p.fill('#g', '60'); await p.click('#ok'); await p.selectOption('#into', 'd'); await p.waitForFunction(() => !document.querySelector('#done')); await p.selectOption('#into', 's'); await p.click('#done');
  await p.waitForFunction(() => /217 kcal/.test(document.querySelector('#accueil .meal:last-child').innerText)); assert.equal(int(await text(p, '#hk')), 217);
  await p.click('.strip button >> nth=0'); await p.click('#dock [data-tab=accueil]'); await p.click('#plus'); await p.click('#to-kg'); await p.fill('#kg', '57,2'); await p.click('#ok'); await p.waitForFunction(() => /57,2 kg/.test(document.querySelector('.kgtile').innerText));
  await p.click('#plus'); await p.waitForTimeout(100); await p.$eval('.sheet', () => 0).catch(() => {}); await p.click('#cancel'); clean(p);
});
test('data from the first version still loads', async () => {
  const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
  const riz = { id: '1', n: 'Riz', k: 100, p: 1, c: 20, f: 0, g: 200 }, base = 'data/users/moi/lists/';
  const p = await page({ store: { [base + 'days/' + day]: { day, entries: { a: { ...riz, at: d.setHours(12) }, b: null } }, [base + 'meals/m1']: { n: 'Ancien', items: [riz] } } });
  await p.click('#fold-d'); assert.equal(await lines(p), 1); assert.equal(await kcal(p), 200);
  await tab(p, 'repas'); assert.match(await text(p, '#repas'), /Ancien/); clean(p);
});
test('a dish with unknown amounts: range, reuse, then the real recipe', async () => {
  const p = await page();
  await p.click('#add-d'); await p.click('#newguess'); await p.fill('#xn', 'Sauce curry'); await p.fill('#xg', '150');
  await p.click('#ok'); assert.match(await text(p, '#err'), /ingrédient/);
  for (const k of ['curry', 'eaucoco']) await p.check('#x-' + k);
  assert.equal(await text(p, '#err'), ''); assert.equal(await p.isVisible('#xt'), false); await p.check('#x-mais'); await p.selectOption('#xt', '2');
  assert.match(await text(p, '#live'), /≈ 55 kcal, entre 42 et 69/); await shot(p, 'apeupres'); await p.click('#ok'); await p.waitForSelector('#sofar'); await p.click('#done');
  assert.match(await text(p, '#slot-d'), /Sauce curry[\s\S]*entre 42 et 69 kcal[\s\S]*≈ 55/); await shot(p, 'apeupres-journal');
  await p.waitForTimeout(80); await p.click('#add-s'); await find(p, 'sauce curry'); await p.click('#editfood');
  assert.equal(await p.isChecked('#x-mais'), true); assert.equal(await p.inputValue('#xt'), '2');
  await p.click('#real'); await p.fill('#ig0', '60'); await p.fill('#ig1', '20'); await p.fill('#ig2', '400');
  await p.click('#savemeal'); assert.match(await text(p, '#merr'), /cuit/); await p.fill('#cooked', '400'); await p.click('#savemeal');
  await p.waitForSelector('.mine >> text=Sauce curry'); await p.waitForTimeout(120); await p.click('.mine >> text=Sauce curry'); assert.match(await text(p, '#recette'), /Plat cuit/); await leave(p);
  assert.ok(!(await p.evaluate(() => localStorage.store)).includes('"thick"'));
  await tab(p, 'journal'); assert.equal(await kcal(p), 55); clean(p);
});
test('photo: read, correct, add, and every way it can fail', async () => {
  const p = await page(), png = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
  await p.click('#add-d'); await p.waitForSelector('#photo'); await p.setInputFiles('#shot', png);
  await p.click('#ok'); await p.waitForFunction(() => /reconnais pas/.test(document.querySelector('#err').innerText));
  await p.evaluate(() => { window.photoFails = 'rate_limited'; }); await p.click('#ok'); await p.waitForFunction(() => /limite/.test(document.querySelector('#err').innerText));
  await p.evaluate(() => { window.photoFails = null; window.photoSays = [{ n: 'Riz <i>cuit</i>', g: 200, min: 150, max: 260, k: 145, p: 3, c: 32, f: 0.5 }, { n: 'Poulet', g: 150, min: 120, max: 180, k: 140, p: 30, c: 0, f: 2 }, { n: 'Huile', g: 10, min: 5, max: 15, k: 899, p: 0, c: 0, f: 99.9 }]; });
  await p.fill('#hint', 'sans huile'); await p.click('#ok'); await p.waitForSelector('#v2'); await shot(p, 'photo');
  assert.match(await p.evaluate(() => window.asked.prompt), /sans huile/);
  await p.fill('#v2', '0'); await p.fill('#v1', '180'); assert.match(await text(p, '#live'), /542 kcal/); await p.click('#ok');
  await p.waitForSelector('#sofar'); await p.click('#done'); const d = await text(p, '#slot-d');
  assert.match(d, /Riz <i>cuit<\/i>[\s\S]*entre 218 et 377 kcal[\s\S]*≈ 290/); assert.match(d, /Poulet[\s\S]*\n252/); assert.doesNotMatch(d, /Huile/);
  await p.click('#add-s'); await p.setInputFiles('#shot', png); await p.click('#ok'); await p.click('#cancel'); await p.waitForTimeout(80); clean(p);
});
test('snacks on demand', async () => {
  const p = await page(), snack = async g => { await p.click('#snack'); await find(p, 'banane crue'); await p.fill('#g', String(g)); await p.click('#ok'); await p.waitForTimeout(60); await p.click('#done'); };
  const titles = () => p.$$eval('#journal h2', l => l.map(e => e.innerText).slice(1));
  assert.deepEqual(await titles(), ['Petit-déjeuner', 'Déjeuner', 'Collation', 'Dîner']);
  await snack(100); assert.equal((await titles()).length, 4);
  await p.click('#snack'); assert.match(await p.$eval('#into', e => e.selectedOptions[0].innerText), /Collation 2/); await leave(p);
  assert.equal((await titles()).length, 4); // left empty: no card stays
  await snack(120); await snack(130);
  assert.deepEqual(await titles(), ['Petit-déjeuner', 'Déjeuner', 'Collation 1', 'Collation 2', 'Collation 3', 'Dîner']);
  await p.click('#slot-e li button >> nth=0'); assert.match(await text(p, '#sl'), /Nouvelle collation/); await p.selectOption('#sl', 'c4'); await p.click('#ok');
  await p.waitForSelector('#slot-c4 li');
  await p.click('#slot-c4 [data-do=del]'); await p.waitForFunction(() => !document.querySelector('#slot-c4'));
  await p.click('#next'); await p.click('#copy'); await p.waitForFunction(() => document.querySelectorAll('#journal .meal.full').length === 2); assert.equal((await titles()).length, 5); clean(p);
});
test('colour: tried live, closed without keeping, kept after a reload', async () => {
  const base = 'data/users/moi/lists/profile/look', p = await page({ home: true, store: { [base]: { look: 'nuit' } } }), hot = () => p.evaluate(() => getComputedStyle(document.querySelector('#plus')).backgroundColor);
  await p.waitForTimeout(80); const first = await hot(); assert.equal(first, 'rgb(255, 120, 73)'); // a colour of the earlier version
  await tab(p, 'profil'); await p.click('#look'); await p.click('.looks [data-look=sauge]'); assert.notEqual(await hot(), first);
  assert.equal(new Set(await p.$$eval('.looks i', l => l.map(e => getComputedStyle(e).backgroundColor))).size, 4);
  await p.click('#cancel'); assert.equal(await hot(), first);
  await p.click('#look'); await p.click('.looks [data-look=violet]'); await p.click('#ok'); await p.waitForTimeout(80);
  const kept = await hot(); assert.notEqual(kept, first);
  await p.evaluate(() => { delete localStorage.look; }); await p.reload(); await p.waitForTimeout(150);
  assert.equal(await hot(), kept); clean(p);
});
test('unknown values are flagged', async () => {
  const p = await page();
  await add(p, 'c', ['banane jaune martinique', 100]); assert.match(await text(p, '#sum'), /Total incomplet/);
});
test('a failed save is said and not shown as saved', async () => {
  const p = await page();
  await p.evaluate(() => { window.failWrites = true; });
  await p.click('#add-d'); await find(p, rice[0]); await p.fill('#g', '80'); await p.click('#ok'); await p.waitForSelector('#note p'); await leave(p);
  assert.match(await text(p, '#note'), /pas pu être enregistré/); assert.equal(await lines(p), 0);
});
test('signed out: says so', async () => {
  const p = await page({ signedOut: true });
  await p.waitForSelector('#trynow'); assert.match(await text(p, '#note'), /depuis ton compte Claude/);
});
const gym = async p => { await tab(p, 'seance'); await p.waitForSelector('#today'); };
test('workout: own programme, log with last weights, progress', async () => {
  const p = await page(); await gym(p); await p.click('#plan');
  await p.click('#saveplan'); assert.match(await text(p, '#rerr'), /nom/);
  await p.fill('#rn', 'Jambes <b>'); await p.selectOption('#rwd', '6'); await p.fill('#xn0', 'Presse'); await p.click('#addexo'); await p.fill('#xn1', 'Mollets'); await p.fill('#xr1', '0'); await p.click('#saveplan'); assert.match(await text(p, '#rerr'), /répétitions/);
  await p.fill('#xr1', '12'); await p.click('#saveplan'); await p.waitForSelector('#seances .plan'); assert.match(await text(p, '#seances'), /samedi[\s\S]*Jambes <b>[\s\S]*Presse[\s\S]*3 x 8[\s\S]*3 x 12/);
  await page2(p, 'seance'); await p.click('#log'); await p.click('#endlog'); assert.match(await text(p, '#week'), /^0/);
  await p.click('#log'); await p.fill('#kg0', 'abc'); await p.click('#mark0'); assert.match(await text(p, '#xerr0'), /poids/);
  await p.fill('#kg0', '120'); await p.click('#mark0'); await p.waitForSelector('#ex0.done'); await p.click('#carnet [data-do=plus]'); assert.equal(await p.inputValue('#kg0'), '122,5');
  await p.fill('#rep0-2', '6'); await p.click('#mark1'); await p.fill('#newexo', 'Leg curl assis'); await p.click('#logexo'); await p.waitForSelector('#ex2'); await p.waitForSelector('text=Juste aujourd');
  await p.click('#endlog'); assert.match(await text(p, '#week'), /^1 \/ 1/); assert.match(await text(p, '#today'), /Jambes <b>, c'est fait[\s\S]*2 exercices/);
  await p.reload(); await gym(p); await p.waitForSelector('#untick'); await p.click('#log'); assert.equal(await p.inputValue('#kg0'), '122,5'); assert.equal(await p.inputValue('#rep0-2'), '6'); assert.equal(await p.inputValue('#kg1'), ''); assert.ok(await p.isVisible('#ex2')); await leave(p);
  await page2(p, 'progres'); assert.match(await text(p, '#progres'), /122,5 kg[\s\S]*record/);
  await page2(p, 'seances'); await p.click('#seances .plan [data-do=plan]'); await p.click('#delplan'); await p.waitForSelector('text=supprimée'); await p.click('#undo'); await p.waitForSelector('#seances .plan'); clean(p);
});
test('workout: tick, undo, another day, goal, failed save', async () => {
  const p = await page(); await gym(p);
  await p.click('#tick'); await p.waitForSelector('#untick'); assert.match(await text(p, '#nyear'), /1/); await p.click('#undo'); await p.waitForSelector('#tick');
  await p.click('#pm'); await p.click('#cal3'); await p.click('#ok'); await p.waitForSelector('#cal3.on'); await p.click('#cal3'); await p.click('#sdel'); await p.waitForSelector('#cal3:not(.on)');
  await page2(p, 'seances'); await p.selectOption('#goal', '4'); await p.waitForSelector('text=But enregistré'); await page2(p, 'seance'); assert.match(await text(p, '#week'), /0 \/ 4/);
  await p.evaluate(() => { window.failWrites = true; }); await p.click('#tick'); await p.waitForFunction(() => /pas pu/.test(document.querySelector('#note').innerText)); assert.ok(await p.isVisible('#tick'));
  await tab(p, 'journal'); assert.ok(await p.isVisible('#add-m')); clean(p);
});
for (const [width, dark] of [[360, true], [390, false], [1100, false]]) test('every view fits at ' + width, async () => {
  const key = n => { const d = new Date(); d.setDate(d.getDate() - n); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
  const base = 'data/users/moi/lists/', f = (n, k, p, c, f, g, s) => ({ id: n, n, k, p, c, f, g, s, at: 1 }), store = {};
  for (let i = 0; i < 6; i++) store[base + 'days/' + key(i)] = { day: key(i), entries: { a: f("Flocons d'avoine", 362, 11, 58, 7.1, 80, 'm'), b: { ...f('Skyr nature 0%', 57, 10, 4, 0, 200, 'm'), b: 'Yoplait' }, c: f('Poulet, filet sans peau cru', 110, 23.4, 0, 1.5, 200 + 40 * i, 'd'), d: f('Riz blanc, cru', 350, 7, 78, 1, 100, 'd'), ...(i ? { e: f('Pâtes sèches, standard, cuites, sans sel ajouté', 167, 5.8, 33, 0.7, 300, 's') } : {}) } };
  for (let i = 0; i < 9; i++) store[base + 'weights/' + key(i * 3)] = { day: key(i * 3), kg: 80 + i * .25 };
  store[base + 'meals/m1'] = { n: 'Poulet riz', cooked: 420, items: [f('Poulet, filet sans peau cru', 110, 23.4, 0, 1.5, 200), f('Riz blanc, cru', 350, 7, 78, 1, 100)] };
  store[base + 'profile/me'] = { name: 'Alex', sex: 'h', age: 30, cm: 180, kg: 80, act: 1.55, pace: 0.25 };
  store[base + 'profile/goals'] = { k: 2500, p: 150, c: 300, f: 75, body: { sex: 'h', age: 30, cm: 180, kg: 80, act: 1.55, aim: -0.15 } };
  const lift = (n, kg) => ({ n, kg, reps: [8, 8, 8] });
  store[base + 'routines/l'] = { n: 'Jambes', wd: 6, ex: ['Presse à cuisses', 'Leg extension', 'Mollets debout'].map(n => ({ n, s: 3, r: 8 })) };
  store[base + 'routines/b'] = { n: 'Pecs et épaules', wd: 1, ex: [{ n: 'Développé couché haltères', s: 3, r: 8 }] };
  for (let i = 0; i < 9; i++) store[base + 'sessions/' + key(i * 4 + 1)] = { day: key(i * 4 + 1), rid: i % 2 ? 'b' : 'l', n: i % 2 ? 'Pecs et épaules' : 'Jambes', at: 1, ex: i % 2 ? [] : [lift('Presse à cuisses', 130 - 5 * i), lift('Leg extension', 60)] };
  const p = await page({ width, dark, store, home: true });
  const fits = async n => {
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, n);
    if (!process.env.SHOTS) return;
    await p.waitForTimeout(250); await p.screenshot({ path: `${process.env.SHOTS}/${n}${width}.png` });
    if (width !== 390) return;
    const h = await p.evaluate(() => document.documentElement.scrollHeight);
    if (h > 950 && !await p.isVisible('dialog')) { await p.setViewportSize({ width, height: Math.min(3200, h) }); await p.waitForTimeout(150); await p.screenshot({ path: `${process.env.SHOTS}/${n}-long.png` }); await p.setViewportSize({ width, height: 900 }); }
  };
  await p.waitForSelector('.pct'); await fits('accueil');
  await p.click('#plus'); await fits('plus'); await p.click('#to-dish'); await fits('ajout-recette'); await leave(p);
  await tab(p, 'journal'); await fits('journal'); await p.click('#fold-d'); await until(p, 2); await fits('journal-ouvert');
  await p.click('#add-s'); await fits('ajout'); await p.click('#scan'); await fits('code'); await p.click('#cancel'); await p.fill('#q', 'skyr danone'); await p.waitForSelector('text=portion'); await fits('recherche');
  await p.locator('#hit0').click(); await fits('poids'); await p.click('#ok'); await p.waitForSelector('#done'); await fits('panier'); await p.click('#done');
  await tab(p, 'repas'); await fits('repas'); await p.click('#shelf-ideas'); await fits('repas-idees'); await p.click('#dish-r-curry'); await fits('recette'); await leave(p); await p.click('#shelf-mine'); await p.click('#dish-m1'); await p.click('[data-do=editmeal]'); await fits('creer'); await leave(p);
  await tab(p, 'suivi'); await p.click('#tab-poids'); await p.waitForSelector('#curve path'); await fits('suivi'); await p.click('#tab-repas'); await fits('calories'); await p.click('#span-30'); await fits('calories30');
  await tab(p, 'profil'); await fits('profil'); await p.click('#mydata'); await fits('donnees'); await p.click('#cancel'); await p.click('#look'); await fits('theme'); await p.click('#cancel'); await p.click('#me'); await p.waitForTimeout(100); await fits('pesee'); await p.click('#cancel');
  await tab(p, 'objectifs'); await fits('objectifs'); await p.click('#aim-modifier'); await fits('objectifs-modifier'); await tab(p, 'infos'); await fits('infos'); await p.click('#cancelme');
  await gym(p); await fits('seance'); await p.click('#rl'); await p.click('#log'); await fits('carnet'); await p.click('#endlog');
  await page2(p, 'seances'); await fits('seances'); await p.click('#pl'); await fits('programme'); await leave(p); await page2(p, 'progres'); await p.waitForSelector('#excurve circle'); await fits('progres'); clean(p);
});
const day0 = () => { const d = new Date(), two = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
test('fibre: shown in the journal, completed for old lines, unknown said', async () => {
  const at = Date.now(), L = 'data/users/moi/lists/';
  const p = await page({ width: 390, store: { [L + 'days/' + day0()]: { day: day0(), entries: {
    e1: { id: '32140', n: "Flocons d'avoine", k: 369, p: 11.4, c: 57.7, f: 7.82, g: 100, s: 'm', at }, e2: { id: 'uX', n: 'Truc maison', k: 100, p: 5, c: 10, f: 2, g: 100, s: 'd', at } } } } });
  await p.waitForFunction(() => /Fibres ≥/.test(document.querySelector('#detail')?.innerText.replace(/\u00a0/g, ' ')));
  await shot(p, 'fibres-journal'); await p.click('#detail'); assert.match(await text(p, '#more3'), /Surtout : Flocons d'avoine[\s\S]*1 aliment sans valeur/); await shot(p, 'fibres-detail'); await p.click('#cancel');
  await p.click('#add-s'); await p.click('#newfood'); await p.fill('#pn', 'Barre'); for (const [k, v] of [['k', 200], ['p', 10], ['c', 20], ['f', 5], ['su', 30]]) await p.fill('#p' + k, String(v));
  await p.click('#ok'); assert.match(await text(p, '#err'), /sucres/); await p.fill('#psu', '8'); await p.fill('#pfi', '6'); await shot(p, 'fibres-produit'); await p.click('#ok');
  await p.waitForSelector('#g'); await p.fill('#g', '50'); assert.match((await text(p, '#livemore')).replace(/\u00a0/g, ' '), /Fibres 3 g · Sucres 4 g · Sel \?/); await shot(p, 'fibres-aliment'); await p.click('#ok');
  await p.click('#done'); await tab(p, 'suivi'); await p.waitForSelector('#more3'); await p.locator('#more3').scrollIntoViewIfNeeded(); await shot(p, 'fibres-suivi'); clean(p);
});
test('finish: ideas for what is left, added in two taps', async () => {
  const at = Date.now(), L = 'data/users/moi/lists/';
  const p = await page({ home: true, width: 390, store: { [L + 'profile/goals']: { k: 2300, p: 115, c: 315, f: 60 }, [L + 'days/' + day0()]: { day: day0(), entries: { e1: { id: 'uX', n: 'Riz curry', k: 200, p: 6.5, c: 30, f: 4, g: 1000, s: 'd', at } } } } });
  await p.waitForSelector('#finish li'); assert.equal(await p.locator('#finish li').count(), 3);
  for (const t of await p.locator('#finish small').allInnerTexts()) assert.ok(int(t.split('kcal')[0]) <= 300, t);
  assert.match(await text(p, '#finish'), /4\d g de prot|50 g de prot/);
  await p.locator('#finish').scrollIntoViewIfNeeded(); await shot(p, 'finir');
  const first = await text(p, '#end0'); await p.click('#tip'); assert.notEqual(await text(p, '#end0'), first);
  await p.click('#tip'); await p.click('#end0'); await p.click('#ok'); await p.waitForFunction(() => parseInt(document.querySelector('#hk').innerText.replace(/\D/g, '')) > 2000); clean(p);
});
test('finish: the ideas fit at every width', async () => {
  const at = Date.now(), L = 'data/users/moi/lists/';
  for (const width of [360, 1100]) {
    const p = await page({ home: true, width, store: { [L + 'profile/goals']: { k: 2300, p: 115, c: 315, f: 60 }, [L + 'days/' + day0()]: { day: day0(), entries: { e1: { id: 'uX', n: 'Riz curry', k: 160, p: 6.5, c: 30, f: 4, g: 1000, s: 'd', at } } } } });
    await p.waitForSelector('#finish li'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/finir' + width + '.png', fullPage: true });
    clean(p);
  }
});
test('meals: long press, right click and dots, delete and bring back', async () => {
  const L = 'data/users/moi/lists/', it = [{ id: '9100', n: 'Riz blanc, cru', k: 350, p: 7, c: 77, f: 1, g: 100 }], at = Date.now();
  const p = await page({ home: true, width: 390, store: { [L + 'meals/m1']: { n: 'Riz du midi', items: it }, [L + 'meals/m2']: { n: 'Bol du soir', items: it }, [L + 'days/' + day0()]: { day: day0(), entries: { e1: { ...it[0], s: 'd', at } } } } });
  const hold = async s => { const b = await p.locator(s).boundingBox(); await p.mouse.move(b.x + 100, b.y + 30); await p.mouse.down(); await p.waitForSelector('dialog[open] .acts'); await p.mouse.up(); await p.waitForTimeout(60); };
  await p.waitForSelector('#first'); await p.waitForTimeout(100); await p.locator('[data-slip=d]').scrollIntoViewIfNeeded(); await hold('[data-slip=d]'); await shot(p, 'appui-jour'); assert.match(await text(p, '#dlg'), /Déjeuner[\s\S]*Déplacer[\s\S]*Supprimer/); await p.click('#cancel'); assert.equal(await p.locator('#accueil').isVisible(), true);
  await tab(p, 'repas'); await p.waitForSelector('.mine'); await shot(p, 'mes-repas'); assert.equal(await p.locator('#finder').isVisible(), false);
  await hold('[data-hold=m1]'); await shot(p, 'appui-repas'); await p.click('.acts .danger'); await p.waitForFunction(() => document.querySelectorAll('.mine').length === 1); await p.click('#undo'); await p.waitForFunction(() => document.querySelectorAll('.mine').length === 2);
  await p.click('[data-hold=m2]', { button: 'right' }); await p.click('[data-act=meal]'); await p.click('#ok'); await p.waitForTimeout(80);
  await p.click('#dish-m2'); await p.click('#dropdish'); await p.waitForFunction(() => document.querySelectorAll('.mine').length === 1);
  await p.click('#shelf-ideas'); await shot(p, 'idees'); await p.click('[data-hold=r-curry] .dots'); await p.click('.acts .danger'); await p.waitForFunction(() => document.querySelectorAll('.dish').length === 11);
  await p.waitForTimeout(80); await p.reload(); await tab(p, 'repas'); await p.click('#shelf-ideas'); await p.waitForFunction(() => document.querySelectorAll('.dish').length === 11); await p.click('#unhide'); await p.waitForFunction(() => document.querySelectorAll('.dish').length === 12); clean(p);
});
test('meals: nothing saved yet', async () => { const p = await page({ home: true, width: 390 }); await tab(p, 'repas'); await p.waitForSelector('.blank'); await shot(p, 'repas-vide'); assert.match(await text(p, '#repas'), /Aucun repas enregistré/); clean(p); });
test('meals: a saved one pulled to the left, a bit then all the way', async () => {
  const L = 'data/users/moi/lists/', it = [{ id: '9100', n: 'Riz blanc, cru', k: 350, p: 7, c: 77, f: 1, g: 100 }];
  const p = await page({ home: true, width: 390, store: { [L + 'meals/m1']: { n: 'Riz du midi', items: it }, [L + 'meals/m2']: { n: 'Bol du soir', items: it } } }), left = n => p.waitForFunction(n => document.querySelectorAll('.mine').length === n, n);
  const pull = async (id, dx) => { const b = await p.locator(`[data-swipe=${id}]`).boundingBox(), x = b.x + b.width - 60, y = b.y + 20; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x - dx / 2, y, { steps: 4 }); await p.mouse.move(x - dx, y, { steps: 4 }); await p.waitForTimeout(120); await p.mouse.up(); await p.waitForTimeout(80); };
  await tab(p, 'repas'); await left(2); await pull('m1', 120); assert.equal(await p.locator('dialog[open]').count(), 0); await shot(p, 'glisse-repas');
  await p.click('.under [data-do=dropsaved]'); await left(1); await p.click('#undo'); await left(2);
  await pull('m2', 310); await left(1); assert.match(await text(p, '#repas'), /Riz du midi/); await p.click('#undo'); await left(2);
  await pull('m1', 120); await p.click('.under [data-do=editmeal]'); assert.equal(await p.inputValue('#mn'), 'Riz du midi'); clean(p);
});
test('first steps: shown to someone new, gone once done', async () => {
  const p = await page({ home: true, width: 390 });
  await p.waitForSelector('#first'); assert.equal(await p.locator('.arc').count(), 0); await p.click('#firstmeal'); await find(p, 'banane crue'); await p.fill('#g', '120'); await p.click('#ok'); await p.click('#done');
  await tab(p, 'accueil'); await p.waitForSelector('#first li.done'); assert.equal(await p.locator('.arc').count(), 1); await p.click('#goals'); await p.fill('#bage', '22'); await p.fill('#bcm', '172'); await p.fill('#bkg', '57'); await p.click('[data-do=saveme]'); await p.waitForTimeout(200);
  await tab(p, 'accueil'); await p.waitForSelector('#left, .pct'); assert.equal(await p.locator('#first').count(), 0);
  await p.click('#plus'); await p.click('#to-food'); await p.fill('#q', 'banane'); await p.waitForFunction(() => /Tu en manges déjà/.test(document.querySelector('#found h3')?.innerText)); await p.click('#plus0'); await p.waitForFunction(() => /ajouté/.test(document.querySelector('#toast')?.innerText)); clean(p);
});
test('trial: without an account, kept in this browser, wiped on demand', async () => {
  const p = await page({ home: true, width: 390, signedOut: true });
  await p.waitForSelector('#trynow'); await shot(p, 'essai'); await p.click('#trynow'); await p.click('#part-gym'); await p.click('#part-cook'); await p.click('#begin'); await p.waitForSelector('#first'); await p.click('#firstmeal'); await find(p, 'banane crue'); await p.fill('#g', '100'); await p.click('#ok'); await p.click('#done'); await tab(p, 'accueil');
  await p.waitForSelector('#hk'); await shot(p, 'essai1'); assert.equal(await text(p, '#hk'), '132'); await p.reload(); await p.waitForFunction(() => document.querySelector('#hk')?.innerText === '132'); assert.equal(await p.locator('#trynow').count(), 0); await shot(p, 'essai2');
  await p.click('#goals'); await p.fill('#bage', '22'); await p.fill('#bcm', '172'); await p.fill('#bkg', '57'); await p.click('[data-do=saveme]'); await p.waitForTimeout(150); await tab(p, 'journal'); await p.waitForSelector('#left');
  await unfold(p); await p.click('[data-do=del]'); await until(p, 0); await p.click('#undo'); await p.waitForFunction(() => document.querySelector('#kcal').innerText === '132');
  await tab(p, 'profil'); await p.click('[data-do=data]'); await p.click('#wipe'); await p.click('#wipe'); await p.waitForSelector('#trynow'); clean(p);
});
test('trial: signed in without the right to save, workouts and weight too', async () => {
  const p = await page({ home: true, width: 390, guest: true });
  await p.click('#trynow'); await p.click('#part-gym'); await p.click('#part-cook'); await p.click('#begin'); await p.waitForSelector('#first');
  await gym(p); await shot(p, 'essai3');
  assert.equal(await p.evaluate(() => localStorage.store), undefined); assert.ok(await p.evaluate(() => localStorage.essai)); clean(p);
});
const GOALS = { k: 2200, p: 115, c: 300, f: 60 };
test('phrase: read, corrected, added, undone', async () => {
  const p = await page({ width: 390 }), said = i => text(p, '#w' + i);
  await p.click('#add-m'); await p.waitForSelector('#say'); await p.click('#say'); await p.click('#ok'); assert.match(await text(p, '#err'), /au moins un aliment/);
  await p.waitForFunction(() => performance.getEntriesByType('resource').some(r => /brands-2/.test(r.name) && r.responseEnd)); await p.waitForTimeout(2500);
  await p.fill('#told', "60 g d'avoine, 10 g de miel, une banane et du zzqx"); await p.click('#ok'); await p.waitForSelector('#w0');
  assert.match(await said(0), /Flocons d'avoine/); assert.match(await said(1), /^Miel/); assert.match(await said(2), /^Banane, chair/); assert.match(await said(3), /zzqx/); assert.match(await text(p, '#p2'), /≈ 120 g/); await shot(p, 'say2');
  await p.click('#z3'); await p.fill('#v2', ''); await p.click('#ok'); assert.match(await text(p, '#err'), /manque un poids/); await p.fill('#v2', '100');
  // Another brand: searched in the sheet, one letter wrong, then remembered for these words.
  await p.click('#w0'); await p.fill('#wq', "flocons d'avoine jorg"); await p.waitForSelector('#wl [data-w]'); await shot(p, 'say3'); assert.match(await text(p, '#wl li >> nth=0'), /Bjorg/); await p.click('#wl [data-w="0"]'); assert.match(await said(0), /Bjorg/); assert.equal(await p.inputValue('#v0'), '60'); assert.equal(await p.inputValue('#v2'), '100');
  await p.click('#ok'); await p.click('#done'); await until(p, 3); assert.equal(await kcal(p), Math.round(362 * 0.6 + 33.1 + 87.6)); await p.click('#undo'); await until(p, 0);
  await p.click('#add-d'); await p.fill('#q', 'riz 80 g, avoine 50 g'); await p.click('#say'); await p.waitForSelector('#w1'); assert.match(await said(0), /cru/); assert.match(await said(1), /Bjorg/); await p.click('#w0'); await p.click('#wback'); await p.click('#cancel');
  await p.fill('#q', 'flocons avoine jorg'); await p.waitForFunction(() => /Résultats pour « flocons avoine bjorg »/.test(document.querySelector('#found').innerText)); await p.fill('#q', "60 g de flocons d'avoine Jorg"); await p.click('#say'); await p.waitForSelector('#w0'); assert.match(await said(0), /Bjorg/); await p.click('#ok'); await p.click('#done'); await until(p, 1); clean(p);
});
test('phrase: rice curry dictated without commas keeps every food, once', async () => {
  const p = await page({ width: 390, phone: true }), read = async s => { await p.fill('#told', s); await p.click('#ok'); await p.waitForSelector('#w0'); return (await p.locator('.saidrow .kind').allInnerTexts()).map(x => x.split('\n')[0]); };
  await p.waitForFunction(() => performance.getEntriesByType('resource').some(r => /brands-2/.test(r.name) && r.responseEnd)); await p.waitForTimeout(2500);
  await p.click('#add-d'); await p.click('#say');
  const got = await read('requery ma dose de riz 80 g riz escalope 150 g maïzena pâte de curry eau de coco'); await p.waitForTimeout(400); await shot(p, 'curry');
  assert.equal(got.length, 5, got.join(' | ')); ['Riz', 'Poulet', 'Amidon|Ma.zena', 'Pâte de curry', 'Eau de coco'].forEach((w, i) => assert.match(got[i], new RegExp(w)));
  assert.equal(await p.inputValue('#v0'), '80'); assert.equal(await p.inputValue('#v1'), '150');
  await p.click('#resay'); const two = await read('riz 80 g dorade riz basmati'); assert.equal(two.length, 2, two.join(' | ')); assert.match(two[1], /Dorade/);
  await p.click('#resay'); assert.equal((await read('yaourt nature, poulet rôti, lait demi écrémé, petits pois')).length, 4); await p.click('#ok'); await p.click('#done'); await until(p, 4); clean(p);
});
test('phrase: portions kept as portions, brands found, one piece learned', async () => {
  const p = await page({ width: 390, phone: true }), mine = '3 galettes de riz 21g beurre de cacahuète 2 tranches de pain de mies harrys complet 15g de confiture sans sucre gerble 10g d’amande 1 carré de chocolat 85% de caco lindt';
  await p.waitForFunction(() => performance.getEntriesByType('resource').some(r => /brands-2/.test(r.name) && r.responseEnd)); await p.waitForTimeout(2500);
  await p.click('#add-m'); await p.click('#say'); await p.fill('#told', mine); await p.click('#ok'); await p.waitForSelector('#w5'); await p.waitForTimeout(400); await shot(p, 'portions'); await p.evaluate(() => { document.querySelector('#dlg').scrollTop = 999; }); await shot(p, 'portions2');
  const row = async i => [(await text(p, '#w' + i)).replace(/\n/g, ' '), await p.inputValue('#v' + i)], all = []; for (let i = 0; i < 6; i++) all.push(await row(i));
  console.log(JSON.stringify(all)); [[/Galette de riz/, '3'], [/cacahuète/, '21'], [/Harrys/, '2'], [/Gerblé/, '15'], [/Amande/, '10'], [/85.*Lindt/, '1']].forEach(([n, v], i) => { assert.match(all[i][0], n); assert.equal(all[i][1], v); });
  assert.equal(await text(p, '#n0'), 'galettes'); assert.equal(await text(p, '#n2'), 'tranches'); assert.match(await text(p, '#p0'), /22,5 g/); assert.equal(await text(p, '#n5'), 'carré');
  assert.match(await text(p, '#p2'), /85,8 g/); await p.fill('#v0', '4'); assert.match(await text(p, '#p0'), /30 g/); await p.click('#p2'); await p.fill('#v2', '57'); await shot(p, 'portions3'); await p.click('#p2'); assert.equal(await p.inputValue('#v2'), '2');
  await p.click('#ok'); await p.click('#done'); await until(p, 6);
  await p.click('#add-d'); await p.click('#say'); await p.fill('#told', '3 tranches de pain de mies harrys complet, 2 madeleines, 5 zzqx'); await p.click('#ok'); await p.waitForSelector('#w2'); assert.match(await text(p, '#p0'), /85,5 g/); assert.equal(await text(p, '#n1'), 'madeleines'); clean(p);
});
test('phrase: a count and its weight, one under the other', async () => {
  const p = await page({ width: 390, phone: true }); await p.setViewportSize({ width: 390, height: 844 });
  await p.click('#add-d'); await p.click('#say'); await p.fill('#told', '12 crevettes, 80 g de riz, 2 cuillères à soupe d\'huile d\'olive'); await p.click('#ok'); await p.waitForSelector('#w2'); await p.waitForTimeout(400); await shot(p, 'crev');
  const a = await p.locator('#n0').boundingBox(), b = await p.locator('#p0').boundingBox(); assert.ok(b.y >= a.y + a.height && b.height >= 34); assert.match(await text(p, '#p0'), /≈ 96 g/);
  await p.click('#p0'); assert.equal(await p.inputValue('#v0'), '96'); assert.match(await text(p, '#p0'), /12 crevettes/); await shot(p, 'crev2'); await p.fill('#v0', '120'); await p.click('#p0'); assert.equal(await p.inputValue('#v0'), '12'); assert.match(await text(p, '#p0'), /^120 g/); clean(p);
});
test('phrase: a food in portions, by bubbles', async () => {
  const p = await page({ width: 390, phone: true }), last = () => p.click('#fold-m').catch(() => {});
  await p.click('#add-m'); await find(p, 'pain de mie complet'); await p.waitForTimeout(300); await shot(p, 'bulles');
  await p.click('[data-u=tranche][data-c="2"]'); assert.match(await text(p, '#pg'), /56 g/); assert.equal(await text(p, '#punit'), 'tranches'); await shot(p, 'bulles2');
  await p.click('[data-n="3"]'); assert.match(await text(p, '#pg'), /84 g/); await p.fill('#one', '42'); await p.fill('#pn', '2'); assert.match(await text(p, '#pg'), /84 g/); await p.click('#ok'); await p.click('#done'); await until(p, 1);
  assert.match(await text(p, '#slot-m li'), /2 tranches, 84 g/); await shot(p, 'bulles3');
  // Opened again: still by the slice. In grams: the slices go.
  await p.click('#slot-m li button >> nth=0'); assert.equal(await p.inputValue('#pn'), '2'); await p.click('#ing'); assert.equal(await p.inputValue('#g'), '84'); await p.fill('#g', '50'); await p.click('#ok'); await p.waitForFunction(() => /50 g/.test(document.querySelector('#slot-m li').innerText)); assert.doesNotMatch(await text(p, '#slot-m li'), /tranche/); await p.click('#undo'); await p.waitForFunction(() => /2 tranches/.test(document.querySelector('#slot-m li').innerText));
  // The weight of one is remembered, and a meal keeps its portions.
  await p.click('#add-d'); await find(p, 'pain de mie complet'); if (await p.locator('#ing').count()) await p.click('#ing'); assert.match(await text(p, '[data-u=tranche][data-c="1"]'), /42 g/); await p.click('[data-u=tranche][data-c="1"]'); await p.click('#ok'); await p.click('#done'); await until(p, 2);
  clean(p);
});
test('phrase: a meal of mine takes portions', async () => {
  const p = await page({ width: 390 }); await tab(p, 'repas'); await p.click('[data-do=build] >> nth=0'); await p.fill('#mn', 'Tartines'); await p.click('#additem'); await find(p, 'pain de mie complet'); await p.fill('#g', '50'); await p.click('#ok'); await p.click('#done');
  await p.click('#it0'); await p.click('[data-u=tranche][data-c="2"]'); await p.click('#ok'); await p.waitForFunction(() => document.querySelector('#ig0').value === '56'); assert.match(await text(p, '#ip0'), /2 tranches/); await shot(p, 'bulles4'); clean(p);
});
test('phrase: a workout written, checked, filled in, undone', async () => {
  const at = 'data/users/moi/lists/', p = await page({ home: true, width: 390, store: { [at + 'routines/r1']: { n: 'Pecs', wd: null, ex: [{ n: 'Développé couché', s: 3, r: 8 }, { n: 'Dips', s: 3, r: 8 }] }, [at + 'routines/r2']: { n: 'Jambes', wd: null, ex: [{ n: 'Squat', s: 3, r: 8 }] } } });
  await gym(p); await shot(p, 'seance-dire'); await p.click('#dictate'); await p.click('#ok'); assert.match(await text(p, '#err'), /au moins un exercice/);
  await p.fill('#wtold', 'développé couché 60 kg 8 8 7, dips 10 9 8, tirage bizarre 30 kg 12 12'); await p.click('#ok'); await p.waitForSelector('#wn2'); await shot(p, 'seance-lue');
  assert.match(await text(p, '#wread'), /60 kg · 8, 8, 7[\s\S]*10, 9, 8[\s\S]*30 kg · 12, 12[\s\S]*Nouvel exercice/); await p.click('#ok'); await p.waitForSelector('#ex2.done'); await shot(p, 'seance-remplie');
  assert.equal(await p.inputValue('#kg0'), '60'); assert.equal(await p.inputValue('#rep0-2'), '7'); assert.match(await text(p, '.bar #endlog'), /3 \/ 3/);
  await p.click('#undo'); await p.waitForSelector('#tick'); await p.click('#dictate'); await p.fill('#wtold', 'squat 80 kg 3 séries de 8'); await p.click('#ok'); await p.waitForSelector('#wn0'); await p.click('#ok'); await p.waitForSelector('#ex0.done'); assert.match(await text(p, '#carnet h2'), /Jambes/); clean(p);
});
test('phrase: on a phone the button is always in sight', async () => {
  for (const height of [844, 667]) {
    const p = await page({ width: 390, phone: true }); await p.setViewportSize({ width: 390, height });
    const seen = async (s, max = height) => { const b = await p.locator(s).boundingBox(); assert.ok(b && b.y >= 0 && b.y + b.height <= max, `${s} ${height} ${JSON.stringify(b)}`); };
    await p.tap('#add-m'); await p.tap('#say'); await seen('#ok'); await p.tap('#told'); await seen('#ok', height * 0.62);
    await p.fill('#told', "60 g d'avoine, 10 g de miel, 200 ml de lait, une banane, 100 g de riz, 150 g de poulet, un yaourt, 20 g d'amandes"); await p.tap('#ok'); await p.waitForSelector('#w7'); await p.waitForTimeout(500);
    await seen('#ok'); await seen('#sayh'); await shot(p, 'tel' + height); await p.tap('#w0'); await p.waitForTimeout(50); await seen('#wq'); await p.tap('#wq'); await seen('#wq', height * 0.62); await seen('#drop', height * 0.62); await p.tap('#drop'); await p.waitForSelector('#w7'); await seen('#ok'); await p.tap('#ok'); await p.waitForFunction(() => !document.querySelector('dialog').open);
    // The other long sheets.
    await p.tap('#newfood'); await p.waitForTimeout(450); await seen('#ok'); await p.tap('#cancel'); await shot(p, 'bas'); await p.locator('#newguess').dispatchEvent('click'); await p.waitForTimeout(450); await seen('#ok'); clean(p); await p.context().close();
  }
});
test('outing: more that day, less around it, removed', async () => {
  const p = await page({ home: true, width: 390, store: { 'data/users/moi/lists/profile/goals': GOALS } });
  await p.waitForSelector('.pct'); await p.click('#plus'); await shot(p, 'plus2'); await p.click('#to-out'); await shot(p, 'outing');
  await p.fill('#ok2', '5'); await p.click('#ok'); assert.match(await text(p, '#err'), /entre 100/); await p.click('[data-k="1000"]'); assert.match(await text(p, '#live'), /3.200 kcal/);
  await p.click('#ok'); await p.waitForSelector('.outing'); assert.match(await text(p, '.outing'), /Resto demain/); await shot(p, 'outing2');
  await p.click('#tojournal'); await p.click('#next'); await p.waitForFunction(() => /3.200/.test(document.querySelector('#eaten')?.innerText)); await p.click('#next'); await p.waitForFunction(() => /2.0[3-4]0/.test(document.querySelector('#eaten')?.innerText)); assert.match(await text(p, '.outing'), /de moins, pour Resto/);
  await p.click('.outing'); await p.click('#delout'); await p.waitForFunction(() => /2.200/.test(document.querySelector('#eaten')?.innerText)); await p.click('#undo'); await p.waitForSelector('.outing'); clean(p);
});
test('record: celebrated when beaten, kept in progress', async () => {
  const day = n => { const d = new Date(Date.now() - n * 864e5), z = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
  const at = 'data/users/moi/lists/', old = day(7), p = await page({ home: true, width: 390, store: { [at + 'routines/r1']: { n: 'Pecs', wd: null, ex: [{ n: 'Développé couché', s: 3, r: 8 }, { n: 'Dips', s: 3, r: 8 }] }, [at + 'sessions/' + old]: { day: old, rid: 'r1', n: 'Pecs', at: 1, ex: [{ n: 'Développé couché', kg: 60, reps: [8, 8, 8] }, { n: 'Dips', kg: null, reps: [10, 9, 8] }] } } });
  await gym(p); await p.click('#log'); await p.click('#mark0'); assert.equal(await p.locator('.record').count(), 0);
  await p.click('#try0'); await p.waitForSelector('.record'); assert.match(await text(p, '.record'), /62,5 kg/); await p.click('#mark0'); await p.click('#mark0'); await shot(p, 'record'); await p.fill('#kg0', '55'); await p.press('#kg0', 'Tab'); await p.waitForFunction(() => !document.querySelector('.record')); await p.fill('#kg0', '65'); await p.press('#kg0', 'Tab'); await p.waitForSelector('.record');
  await p.click('.pill#endlog, .bar #endlog'); await p.waitForSelector('#today .won'); await shot(p, 'record2'); await p.click('[data-v=progres]'); await p.waitForSelector('.grow .won'); await shot(p, 'record3'); assert.match(await text(p, '#progres'), /Tous mes records/); clean(p);
});
const dayAgo = n => { const d = new Date(Date.now() - n * 864e5), z = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
const eaten = list => Object.fromEntries(list.map(([id, n, g, s, k = 100], i) => ['k' + i, { id, n, g, s, k, p: 5, c: 10, f: 2, at: i + 1 }]));
test('habit: the usual meal of the hour, noted in one tap', async () => {
  const at = 'data/users/moi/lists/', store = { [at + 'profile/goals']: GOALS };
  for (const n of [1, 2, 3, 4]) store[at + 'days/' + dayAgo(n)] = { day: dayAgo(n), entries: eaten([['32140', 'Flocons d\'avoine', 60, 'm'], ['31008', 'Miel', 10, 'm'], ['9100', n > 1 ? 'Riz ' + n : 'Riz blanc, cru', 80, 'd'], ...(n === 2 ? [['13005', 'Banane', 120, 'c']] : [])]) };
  let p = await page({ home: true, width: 390, hour: 10, store });
  await p.waitForSelector('#habit'); assert.match(await text(p, '#habit'), /Petit-déjeuner[\s\S]*habituel[\s\S]*avoine 60 g[\s\S]*Miel 10 g/); await shot(p, 'habit');
  await p.click('#tune'); await p.waitForSelector('#g0'); await p.click('#cancel'); await p.click('#same'); await p.waitForFunction(() => !document.querySelector('#habit') && document.querySelector('#hk').innerText === '70');
  await p.click('#undo'); await p.waitForSelector('#habit'); await p.click('#skip'); await p.waitForFunction(() => !document.querySelector('#habit')); await p.reload(); await p.waitForSelector('.pct'); assert.equal(await p.locator('#habit').count(), 0); clean(p);
  p = await page({ home: true, hour: 13, store }); await p.waitForSelector('#habit'); assert.match(await text(p, '#habit'), /Déjeuner[\s\S]*Comme hier[\s\S]*Riz blanc 80 g/);
  p = await page({ home: true, hour: 16, store }); await p.waitForSelector('#habit'); assert.match(await text(p, '#habit'), /Collation[\s\S]*Banane 120 g/); await p.click('#same'); await p.waitForFunction(() => !document.querySelector('#habit')); clean(p);
  p = await page({ home: true, hour: 3, store }); await p.waitForSelector('.pct'); assert.equal(await p.locator('#habit').count(), 0);
});
test('pack: a photo finds the product or creates it', async () => {
  const p = await page({ width: 390 }), png = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
  const says = r => p.evaluate(x => { window.photoSays = x; }, r), table = { n: 'Barre <b>maison</b>', k: 400, p: 20, c: 45, f: 15, fi: 5, su: 10, sa: 0.3 };
  await p.click('#add-m'); await p.waitForSelector('#photo'); await p.click('#scan'); await shot(p, 'pack0'); await says({}); await p.setInputFiles('#code', png); await p.waitForFunction(() => /arrive pas/.test(document.querySelector('#err').innerText));
  await says({ code: null, ...table, k: 900 }); await p.setInputFiles('#code', png); await p.waitForSelector('#pn'); assert.match(await text(p, '.warn'), /relis/);
  await says({ code: null, ...table }); await p.setInputFiles('#code', png); await p.waitForFunction(() => document.querySelector('#pk')?.value === '400'); assert.equal(await p.inputValue('#pn'), 'Barre <b>maison</b>'); await shot(p, 'pack1');
  await p.click('#cancel'); await p.waitForTimeout(1500);
  await p.fill('#q', '2000000000008'); await p.click('#newcode'); assert.match(await text(p, '#howto'), /pas dans la liste/); await says(table); await p.setInputFiles('#code', png); await p.waitForFunction(() => document.querySelector('#pk')?.value === '400');
  await p.click('#ok'); await p.waitForSelector('#g'); await p.fill('#g', '50'); await p.click('#ok'); await p.click('#done'); await until(p, 1); assert.equal(await kcal(p), 200);
  await p.click('#add-m'); await p.fill('#q', '2000000000008'); await p.waitForFunction(() => /Barre/.test(document.querySelector('#found').innerText)); clean(p);
});
test('muscles: sets of the week, what is forgotten, a name to place', async () => {
  const at = 'data/users/moi/lists/', ex = (n, c) => ({ n, kg: 20, reps: Array(c).fill(8) });
  const p = await page({ home: true, width: 390, store: { [at + 'routines/r1']: { n: 'Jambes', wd: null, ex: [{ n: 'Squat', s: 4, r: 8 }] }, [at + 'sessions/' + dayAgo(1)]: { day: dayAgo(1), rid: 'r1', n: 'Jambes', at: 1, ex: [] }, [at + 'sessions/' + dayAgo(3)]: { day: dayAgo(3), rid: null, n: '', at: 1, ex: [ex('Développé couché', 6), ex('Pec deck', 6), ex('Machine bleue', 3)] }, [at + 'profile/gym']: { goal: 4 } } });
  await gym(p); await p.click('[data-v=muscles]'); await p.waitForSelector('.vol'); const row = n => p.$$eval('.vol', (l, n) => l[n].innerText.replace(/\s+/g, ' '), n);
  assert.match(await row(0), /Pectoraux 12 bien/); assert.match(await row(5), /Quadriceps 4 peu/); assert.match(await row(8), /Mollets 0 rien/); assert.match(await text(p, '#muscles'), /d'après ton programme/); await shot(p, 'muscles'); await p.setViewportSize({ width: 360, height: 800 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= 360)); await shot(p, 'muscles360');
  await p.selectOption('#which0', 'mollets'); await p.waitForFunction(() => /3/.test(document.querySelectorAll('.vol')[8].innerText)); assert.equal(await p.locator('#which0').count(), 0);
  await p.click('[data-v=seances]'); await p.selectOption('#goal', '5'); await p.click('[data-v=muscles]'); await p.click('[data-v="28"]'); assert.match(await row(8), /3/); clean(p);
});

test('pantry: groceries put away, lowered by the journal, corrected, bought again', async () => {
  const p = await page({ width: 390, phone: true }), png = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }, has = re => p.waitForFunction(s => new RegExp(s).test(document.querySelector('#dishes').innerText.replace(/\s/g, ' ')), re.source);
  await p.waitForFunction(() => performance.getEntriesByType('resource').some(r => /brands-2/.test(r.name) && r.responseEnd)); await p.waitForTimeout(1500);
  await tab(p, 'repas'); await p.click('[data-do=shelf][data-v=stock]'); await shot(p, 'placard0'); await p.click('#shop'); await p.waitForSelector('#snapbags'); await p.waitForTimeout(300); await shot(p, 'placard1');
  await p.setInputFiles('#bags', png); await p.waitForFunction(() => /reconnais pas/.test(document.querySelector('#err').innerText));
  await p.evaluate(() => { window.photoSays = [{ nom: 'riz', grammes: 1000 }, { nom: 'oeufs', nombre: 6 }, { nom: 'blanc de poulet', grammes: 500 }, { nom: 'lait', paquets: 2 }, { nom: 'banane', nombre: 5 }, { nom: 'miel' }]; });
  await p.setInputFiles('#bags', png); await p.waitForSelector('#w5'); await p.waitForTimeout(400); await shot(p, 'placard2'); assert.equal(await p.inputValue('#v0'), '1000'); assert.match(await text(p, '#p3'), /2000 g/);
  await p.click('#ok'); await has(/Il te reste/); await has(/1 kg/); await has(/2 L/); await has(/6 oeufs/); await has(/500 g/); await shot(p, 'placard3');
  // Eating lowers it, taking the line away puts it back.
  await tab(p, 'journal'); await p.click('#add-d'); await p.click('#say'); await p.fill('#told', '80 g de riz, 450 g de poulet, 2 oeufs'); await p.click('#ok'); await p.click('#ok'); await p.click('#done'); await until(p, 3);
  await tab(p, 'repas'); await has(/920 g/); await has(/4 oeufs/); await has(/Poulet.*50 g/); await p.waitForTimeout(600); await shot(p, 'placard4'); assert.equal(await p.locator('.buy').count(), 1); assert.match(await text(p, '.buy'), /Poulet\s+Il en reste 50 g\s+500 g/);
  await tab(p, 'journal'); if (!await p.locator('#slot-d [data-do=del]').count()) await p.click('#fold-d'); await p.click('#slot-d [data-do=del] >> nth=0'); await until(p, 2); await tab(p, 'repas'); await has(/1 kg/);
  await p.locator('#st-9100').dispatchEvent('click'); await p.waitForTimeout(300); await shot(p, 'placard5'); await p.click('[data-r="0"]'); await p.click('#ok'); await has(/À acheter.*Riz blanc Fini/); await p.locator('#rf-9100').dispatchEvent('click'); await has(/Il te reste.*Riz blanc.*1 kg/);
  await p.locator('#st-9100').dispatchEvent('click'); await p.click('#sout'); await p.waitForFunction(() => !document.querySelector('#st-9100')); await p.click('#undo'); await p.waitForSelector('#st-9100');
  await p.click('#shop'); await p.fill('#told', 'riz 500 g'); await p.click('#ok'); await p.click('#ok'); await has(/1,5 kg/);
  await p.click('[data-do=shelf][data-v=ideas]'); await p.waitForSelector('.lack'); await p.waitForTimeout(300); await shot(p, 'placard6'); clean(p);
});

test('parts: someone new picks one thing, and sees only it', async () => {
  let p = await page({ home: true, fresh: true, width: 390, phone: true }); await p.waitForSelector('#begin'); await shot(p, 'choix'); assert.equal(await p.locator('#dock').isVisible(), false);
  await p.click('#part-food'); assert.ok(await p.locator('#begin').isDisabled()); await p.click('#part-cook'); assert.equal(await p.getAttribute('#part-food', 'aria-checked'), 'true'); await p.click('#part-cook'); await p.click('#begin'); await p.waitForSelector('#first');
  assert.equal(await p.locator('#togym, .gymtile, .dishtile').count(), 0); assert.match(await text(p, '#dock'), /Accueil\s+Journal\s+Suivi\s+Profil/); await shot(p, 'seul1');
  await p.click('#plus'); assert.equal(await p.locator('#to-gym, #to-dish').count(), 0); await shot(p, 'seul2'); await p.click('#to-food'); await p.waitForSelector('#q'); assert.equal(await p.locator('[data-do=seg]').count(), 0); await leave(p);
  await p.reload(); await p.waitForSelector('#first'); assert.equal(await p.locator('#begin').count(), 0);
  // Sessions turned on in the profile, then alone.
  await p.click('#dock [data-tab=profil]'); assert.match(await text(p, '#myparts'), /1 sur 3/); await p.click('#myparts'); await p.click('#part-gym'); await p.waitForTimeout(350); await shot(p, 'parties'); await p.click('#ok'); await p.waitForFunction(() => /Séances/.test(document.querySelector('#dock').innerText));
  await p.click('#dock [data-tab=seance]'); await p.waitForSelector('#today'); await shot(p, 'deux'); await p.click('#dock [data-tab=profil]'); await p.click('#myparts'); await p.click('#part-gym'); await p.click('#part-food'); await p.click('#ok'); assert.match(await text(p, '#err'), /au moins une/); await p.click('#part-gym'); await p.click('#ok');
  await p.waitForFunction(() => /Séances\s+Progrès\s+Poids\s+Profil/.test(document.querySelector('#dock').innerText)); assert.doesNotMatch(await text(p, '#profil'), /objectifs/); await p.waitForFunction(() => JSON.parse(localStorage.store)['data/users/moi/lists/profile/parts'].food === false); await p.reload(); await p.waitForSelector('#today'); await shot(p, 'sport1');
  await p.click('#dock [data-tab=progres]'); await p.click('#dock [data-tab=suivi]'); assert.equal(await p.locator('[data-do=tab]').count(), 0); await shot(p, 'sport2'); await p.click('#plus'); await shot(p, 'sport3'); await p.click('#to-tellgym'); await p.waitForSelector('#wtold'); clean(p);
});
test('parts: who already has something noted keeps everything', async () => {
  const p = await page({ home: true, fresh: true, width: 390, store: { 'data/users/moi/lists/profile/goals': GOALS } }); await p.waitForSelector('.pct'); assert.equal(await p.locator('#begin').count(), 0); assert.match(await text(p, '#dock'), /Repas/); await p.waitForSelector('#togym'); await shot(p, 'tout'); clean(p);
});

test('safe: code kept in place of a text or a number is never run or drawn', async () => {
  const D = require('../lib.js').dayKey(new Date()), X = '8"><img src=x onerror="window.pwn=1">', L = 'data/users/moi/lists/', f = { n: X, b: X, k: X, p: X, c: X, f: X };
  const p = await page({ home: true, width: 390, store: { [L + 'days/' + D]: { day: D, entries: { a: { ...f, id: X, g: X, s: 'm', at: 1 } } }, [L + 'weights/' + D]: { day: D, kg: X }, [L + 'foods/f1']: f, [L + 'pantry/p1']: { ...f, g: 5, full: 5, at: 1, day: D },
    [L + 'routines/r1']: { n: X, wd: 1, ex: [{ n: X, s: X, r: X }] }, [L + 'sessions/' + D]: { day: D, rid: 'r1', n: X, at: 1, ex: [{ n: X, kg: X, reps: [X] }] } } });
  const safe = async () => assert.deepEqual(await p.evaluate(() => [window.pwn || 0, document.querySelectorAll('img[src="x"]').length]), [0, 0]);
  await p.waitForSelector('#togym'); await safe(); await p.click('#plus'); await safe(); await p.keyboard.press('Escape'); await tab(p, 'journal'); await safe(); await tab(p, 'repas'); await safe();
  await tab(p, 'suivi'); await safe(); await p.click('#tab-poids'); await safe(); await tab(p, 'seance'); await safe();
  for (const v of ['seances', 'muscles', 'progres']) { await page2(p, v); await safe(); } clean(p);
});
