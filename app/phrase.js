// Reads a meal written or dictated in French: "60 g d'avoine, une banane et 200 ml de lait".
// J.phrase gives [{words, g, sure}]: what to look for, the grams, and whether the person gave a weight. Adds to J, after lib.js.
(J => {
  // Everyday words, the food they mean (id in foods.json) and what one piece weighs in grams, edible part (usual sizes, to be checked by the person).
  // Raw is meant for what one weighs before cooking; the cooked one has its own words. Two ids: the second is offered next.
  // Usual helpings of foods that are not counted in pieces, in grams or ml. Shown as 'to be checked'.
  const USUAL = { 32140: 60, 19041: 200, 19023: 200, 19050: 200, 31008: 10, 31024: 20, 31032: 20, 15202: 15, 9100: 80, 9104: 200, 9810: 80, 9811: 200, 9610: 70, 9683: 180, 9340: 70, 9341: 180, 20359: 70, 20587: 200, 20532: 130, 20524: 130, 4030: 150, 20904: 100, 32004: 60, 16400: 10, 17270: 10, 19417: 30, 11054: 15, 11008: 15, 12120: 15, 12066: 50, 13002: 150, 20057: 150, 20304: 150, 20030: 150, 20037: 150, 20027: 150, 25604: 50, 20066: 80, 18066: 250, 18071: 80, 18020: 200, 2013: 200, 5001: 330, 5214: 125, 5215: 125, 18011: 100, 18041: 100 };
  const EVERYDAY = [
    ['avoine|flocon avoine|porridge', '32140'], ['oeuf|oeuf cru|oeuf entier', '22000', 55], ['oeuf dur', '22010', 55], ['oeuf au plat|oeuf plat', '22505', 50], ['omelette', '22500', 120],
    ['lait|lait demi ecreme', '19041'], ['lait entier', '19023'], ['lait ecreme', '19050'], ['skyr|skyr nature', 'b3329770077003', 140], ['fromage blanc', '19644', 100], ['yaourt|yaourt nature', '19593', 125], ['yaourt grec|yaourt a la grecque|yaourt la grecque', '19860', 125],
    ['miel', '31008'], ['sucre', '31016', 5], ['confiture', '31024'], ['pate a tartiner|pate tartiner', '31032'], ['beurre cacahuete', '15202'], ['chocolat|chocolat noir', '31005', 10],
    ['riz|riz blanc|riz cru|riz basmati', '9100 9104'], ['riz cuit|riz blanc cuit|riz basmati cuit', '9104'], ['pate|pate crue|spaghetti|coquillette', '9810 9811'], ['pate cuite|spaghetti cuit', '9811'], ['semoule', '9610 9683'], ['semoule cuite', '9683'], ['quinoa', '9340 9341'], ['quinoa cuit', '9341'], ['lentille', '20359 20587'], ['lentille cuite', '20587'], ['pois chiche', '20532'], ['haricot rouge', '20524'],
    ['pomme terre|patate', '4008 4048', 100], ['pomme terre cuite|patate cuite', '4048', 100], ['patate douce', '4101 4102', 200], ['patate douce cuite', '4102', 200], ['frite', '4030'],
    ['poulet|poulet cru|blanc poulet|filet poulet|escalope poulet', '36017 36018', 130], ['poulet cuit|poulet grille|blanc poulet cuit|filet poulet cuit', '36018', 110], ['dinde|escalope dinde|filet dinde', '36304 36306', 120], ['dinde cuite|escalope dinde cuite', '36306', 100],
    ['steak hache|steak hache 5%', '6250 6251', 100], ['steak hache cuit', '6251', 85], ['steak hache 15%', '6254', 100], ['steak|boeuf', '6201', 130], ['jambon|jambon blanc|jambon cuit', '28906', 40], ['saumon|pave saumon|filet saumon', '26036 26229', 130], ['saumon cuit', '26229', 120], ['thon|thon naturel|thon au naturel', '26039', 100], ['cabillaud', '26043', 130], ['crevette', '10007', 8], ['tofu', '20904'],
    ['pain|baguette', '7001', 50], ['pain complet', '7110', 40], ['pain mie', '7200', 28], ['pain mie complet', '7111', 28], ['biscotte', '7300', 8], ['croissant', '7615', 60], ['pain chocolat|pain au chocolat|chocolatine', '7730', 70], ['pizza', '25516', 400], ['muesli', '32004'],
    ['beurre', '16400'], ['huile|huile olive', '17270'], ['creme|creme fraiche|creme liquide', '19417'], ['mayonnaise|mayo', '11054'], ['ketchup', '11008'], ['emmental|gruyere|fromage rape', '12115', 30], ['mozzarella|mozza', '19590', 125], ['parmesan', '12120'], ['feta', '12066'], ['comte', '12110', 30], ['camembert', '12001', 30],
    ['banane', '13005', 120], ['pomme', '13039', 150], ['poire', '13037', 150], ['orange', '13034', 150], ['clementine|mandarine', '13024', 60], ['kiwi', '13021', 75], ['fraise', '13014', 12], ['framboise', '13015', 4], ['myrtille', '13028', 1.5], ['raisin', '13395', 5], ['ananas', '13002'], ['mangue', '13025', 200], ['peche', '13043', 130], ['avocat', '13004', 140],
    ['tomate', '20276', 110], ['tomate cerise', '20172', 12], ['carotte', '20009', 80], ['courgette', '20020 20021', 200], ['brocoli', '20057 20304'], ['brocoli cuit', '20304'], ['haricot vert', '20030 20061'], ['petit pois', '20037'], ['epinard', '20027'], ['poivron', '20087', 150], ['concombre', '20019', 300], ['champignon', '20010', 15], ['oignon', '20034', 90], ['salade|salade verte', '25604'], ['mais', '20066'],
    ['amande', '15000', 1.2], ['noix', '15005', 5], ['noix cajou', '15054', 1.5], ['cacahuete', '15001', 1],
    ['eau', '18066'], ['cafe', '18071'], ['the', '18020'], ['jus orange', '2013'], ['biere', '5001'], ['vin rouge|vin', '5214'], ['vin blanc', '5215'], ['eau coco', '18011'], ['lait coco', '18041'],
    // For cooking. x-curry: the middle value of curry pastes, from SAUCE.
    ['maizena|fecule mais', '9510', 0, 10], ['farine', '9436', 0, 20], ['pate curry', 'x-curry', 0, 20], ['curry|poudre curry|curry poudre', '11005', 0, 3], ['sauce soja|soja', '11104', 0, 10], ['coulis tomate|sauce tomate', '20260', 0, 80], ['moutarde', '11013', 0, 10], ['vinaigre', '11018', 0, 10], ['paprika', '11049', 0, 2], ['gingembre', '11074', 0, 5], ['ail', '11000', 4, 4], ['echalote', '20097', 25], ['bouillon', '25930', 0, 200], ['sel', '11017', 0, 1], ['poivre', '11015', 0, 1], ['cannelle', '11025', 0, 2],
    ['galette riz|galette riz complet|galette riz souffle', '7352', 7.5], ['galette mais', '7354', 7.5], ['galette sarrasin', '23801', 60], ['petit beurre', '24015', 8], ['madeleine', '24632', 25], ['cookie', '24684', 20], ['crepe', '23799', 50], ['gaufre', '23851', 45], ['datte', '13011', 8], ['abricot', '13000', 45], ['prune', '13100', 30], ['figue', '13012', 50], ['nugget', '36027', 20], ['saumon fume', '26037', 0, 70], ['saucisson', '30300', 5], ['brioche', '7746', 35], ['pain grille', '7400', 10],
    ['escalope', '36017 36304', 130], ['lardon', '28720', 0, 60], ['sardine', '26040', 25], ['surimi', '26046', 17], ['gnocchi', '25510', 0, 200], ['chip', '4004', 0, 30], ['compote|compote pomme', '13038', 100], ['cornichon', '11004', 8], ['olive', '13184', 4], ['betterave', '20003', 0, 100], ['radis|radi', '20045', 10], ['coca|cola', '18018', 0, 330], ['soupe', '25969', 0, 300],
  ].flatMap(([names, ids, one, usual]) => names.split('|').map(n => [n, { ids: ids.split(' '), one, usual: usual || one || USUAL[ids.split(' ')[0]] }]));
  const DAILY = new Map(EVERYDAY);
  const NUM = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, quinze: 15, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100 };
  // Grams of a household measure; some foods are lighter or heavier than water.
  const MEASURE = { cas: 15, cac: 5, tranche: 30, verre: 200, bol: 250, tasse: 150, poignee: 30, pot: 125, assiette: 250, carre: 10, barre: 25, canette: 330, bouteille: 500, brique: 200, boule: 50, sachet: 25, part: 120, rondelle: 8, gousse: 4, morceau: 20, carreau: 10, paquet: 100, boite: 140, barquette: 250, plaquette: 200 };
  const SPECIAL = { huile: { cas: 10, cac: 4 }, miel: { cas: 20, cac: 8 }, 'pain mie': { tranche: 28 }, jambon: { tranche: 40 }, 'pain complet': { tranche: 40 }, brioche: { tranche: 35 }, saucisson: { tranche: 5, rondelle: 5 }, bacon: { tranche: 10 }, saumon: { tranche: 35 }, comte: { tranche: 20 }, emmental: { tranche: 20 }, fromage: { tranche: 20 }, cheddar: { tranche: 20 }, ananas: { tranche: 80 }, avoine: { cas: 8, cac: 3, bol: 60 }, vin: { verre: 125 }, amande: { poignee: 25 }, sucre: { cas: 12, cac: 5, morceau: 5, sachet: 5 }, pizza: { part: 100 }, chocolat: { carre: 10, barre: 20 } };
  const EMPTY = new Set('de d du des la le les l au aux a en et mon ma mes un une ou petit petite gros grosse grand grande bon bonne marque chez dose portion chacun chacune chaque fois peu voir puis alors aussi comme rajoute ajoute ajoute mis mettre'.split(' '));
  const one = w => w.length > 3 && /s$/.test(w) && !/(ss|ois|ais|ras|nas)$/.test(w) || /(eau|eu)x$/.test(w) ? w.slice(0, -1) : w;
  const Q = /(?<![\d.a-z])(\d+(?:\.\d+)?)(?![\d.]|\s*%)\s*(?:(kg|kilos?|grammes?|grs?|g|millilitres?|centilitres?|ml|cl|litres?|l|cas|cac|tranches?|verres?|bols?|tasses?|poignees?|pots?|portions?|assiettes?|carres?|carreaux?|barres?(?= de choc)|canettes?|bouteilles?|briques?|boules?|sachets?|parts?|rondelles?|gousses?|morceaux?|paquets?|boites?|barquettes?|plaquettes?)(?![a-z']))?/g;

  // Words that take the next food as their flavour: 'yaourt fraise' is one food, 'riz escalope' are two.
  const CARRIER = /^(yaourt|skyr|compote|tarte|jus|pizza|glace|salade|sandwich|soupe|boisson|barre|gateau|biscuit|cookie|puree|sauce|confiture|sirop|the|sorbet|smoothie|whey|creme|fromage|muesli|cereale|galette|crepe|gaufre|mousse|flan|sable|lait|beurre)$/;
  const FLAVOUR = /^(banane|pomme|poire|orange|clementine|kiwi|fraise|framboise|myrtille|raisin|ananas|mangue|peche|chocolat|amande|noix|noisette|cacahuete|vanille|coco|cafe|citron|tomate|avoine)$/;
  // The foods of a run of words said without a pause: 'maizena pate de curry eau de coco' gives three.
  function foodsIn(raw) {
    const list = [];
    let link = false, skipped = false;
    // 'de', "d'", 'au', 'a la' tie a word to the food before it.
    for (const word of raw.replace(/(\d)\s*%/g, '$1%').replace(/\b(a|de) l(a\b|')/g, (_, a) => a === 'a' ? ' au ' : ' de ').replace(/[^a-z0-9%]+/g, ' ').trim().split(' ')) {
      if (!word) continue;
      if (/^(de|d|au|aux|en)$/.test(word)) { link = !skipped; continue; }
      if (word === 'sans') { list.push({ w: word, link: true }); link = true; skipped = false; continue; }
      if (EMPTY.has(word) && !(word === 'petit' && /petits? (pois|beurre|suisse)/.test(raw))) { link = false; skipped = true; continue; }
      if (word === 'petits' && !/petits? (pois|beurre|suisse)/.test(raw)) continue;
      list.push({ w: one(word), link }); link = skipped = false;
    }
    const out = [], longest = i => { for (let n = Math.min(4, list.length - i); n; n--) if (DAILY.has(list.slice(i, i + n).map(x => x.w).join(' '))) return n; return 0; };
    let cur = [];
    for (let i = 0; i < list.length;) {
      const n = longest(i), flavour = cur.length && CARRIER.test(cur[0]) && FLAVOUR.test(list[i].w) && n === 1;
      if (n && cur.length && !list[i].link && !flavour) { out.push(cur.join(' ')); cur = []; }
      for (let k = 0; k < Math.max(1, n); k++) cur.push(list[i++].w);
    }
    if (cur.length) out.push(cur.join(' '));
    return out;
  }
  // The same food said twice: 'riz', 'riz basmati' and 'riz cuit' are one, 'lait' and 'lait coco' are two.
  const family = w => /^(fromage|blanc oeuf|vin|pain|chocolat|farine)/.test(w) ? w : w.split(' ').filter(x => !/^(blanc|cru|crue|cuit|cuite|basmati|thai|long|grain|complet|nature|entier|demi|ecreme|grille|escalope|filet|pave|bio|\d+%)$/.test(x)).join(' ') || w;
  const tokens = w => family(w).split(' ');
  // items: from J.phrase. One line per food: the weight given last wins. A dish named, then detailed ('riz curry, 80 g de riz, pate de curry'), goes.
  J.once = items => {
    const out = [];
    for (const x of items) {
      const k = out.findIndex(o => family(o.words) === family(x.words));
      if (k < 0) { out.push(x); continue; }
      const o = out[k], keep = x.g != null && (x.sure || !o.sure) ? x : o, words = o.words.length >= x.words.length ? o.words : x.words;
      out[k] = { ...keep, words, twice: o.twice || o.sure && x.sure && o.g !== x.g };
    }
    return out.filter(x => {
      if (x.g != null) return true;
      const rest = new Set(out.filter(o => o !== x).flatMap(o => tokens(o.words)));
      return !((x.words === 'curry' || !DAILY.has(x.words) && tokens(x.words).length > 1) && tokens(x.words).every(w => rest.has(w)));
    });
  };

  // What one word group means every day: {ids, one} or null.
  J.daily = words => DAILY.get(words) || DAILY.get(words.replace(/ (cru|crue|nature|bio|frais|fraiche)$/, '')) || null;
  J.phrase = text => {
    let t = ' ' + String(text).toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'") + ' ';
    t = t.replace(/(\d),(\d)/g, '$1.$2')
      .replace(/cuill?[eè]?re?e?s? *a? *(soupe|cafe|the)|c\.? ?a\.? ?(s|c)\b\.?/g, (_, a, b) => a === 'soupe' || b === 's' ? 'cas' : 'cac').replace(/cuill?eres?|cuillerees?/g, 'cas')
      .replace(/\b(j'ai (mange|pris|bu)|je (mange|prends|bois)|ce (matin|midi|soir)|a midi|au (petit[- ]dej(euner)?|dejeuner|diner|gouter)|environ|a peu pres|un peu (de|d')|quelques)/g, ' ')
      .replace(/\b(?:une? |la )?(?:demie?|moitie)[ -]+(?:de |d'|une? )*(?!-?ecreme|-?sel)(?=[a-z])/g, (m, at, all) => /^(ecreme|sel)/.test(all.slice(at + m.length)) ? m : ' 0.5 ')
      .replace(/\b[a-z]+\b/g, w => NUM[w] || w)
      .replace(/\b(\d) (?:cents?|100)\b/g, (_, n) => n * 100).replace(/\b(\d?00) (\d\d)\b/g, (_, a, b) => +a + +b).replace(/\b([2-6]0) (\d)\b(?= ?(?:g|m|c))/g, (_, a, b) => +a + +b)
      .replace(/\b(\d+) ([a-z' ]+?) et demie?\b/g, '$1.5 $2');
    t = t.replace(/\b(?:re?que?r+[iy]|ri(?:z|s|t)? ?(?:cur+[iy]|curie))\b/g, 'riz curry'); // how a phone hears 'riz curry'
    const out = [], near = w => { for (const ws = w.split(' '); ws.length; ws.pop()) { const daily = J.daily(ws.join(' ')); if (daily) return daily; } return null; };
    const make = w => { const daily = near(w), item = { words: w, g: null, sure: false, n: 0 }; if (daily && daily.usual) item.one = daily.usual; return item; };
    const free = x => x && x.g == null && !x.n;
    // count and unit: what the person said when it is not a weight (3 galettes, 2 tranches).
    const give = (item, q, each) => {
      const daily = near(item.words), key = Object.keys(SPECIAL).find(k => (' ' + item.words + ' ').includes(' ' + k + ' '));
      if (q.g) { item.g = (each && item.count || 1) * q.g; item.sure = true; item.n = 0; delete item.count; delete item.unit; }
      else {
        item.count = q.n; item.unit = q.unit;
        if (MEASURE[q.unit]) item.g = q.n * (key && SPECIAL[key][q.unit] || MEASURE[q.unit]);
        else { item.n = q.n; if (daily && (daily.one || q.unit && daily.usual)) item.g = q.n * (daily.one || daily.usual); }
      }
      if (item.g) item.g = Math.round(item.g * 10) / 10;
    };
    const amount = m => {
      const n = Number(m[1]), u = m[2] === 'cas' ? 'cas' : (m[2] || '').replace(/(eau)x$/, '$1').replace(/s$/, '');
      const g = { kg: 1000, kilo: 1000, gramme: 1, gr: 1, g: 1, ml: 1, millilitre: 1, cl: 10, centilitre: 10, litre: 1000, l: 1000 }[u];
      return g ? { g: n * g, unit: 'g' } : { n, unit: u };
    };
    for (const part of t.split(/[,;\n+:!?]|\.(?!\d)|\b(?:et|avec|puis|plus)\b/)) {
      if (/(^| )0 (?!%)/.test(part)) continue;
      const q = [...part.matchAll(Q)].filter(m => Number(m[1]) > 0), end = m => m.index + m[0].length, from = out.length, last = () => out[out.length - 1];
      // 'riz 80 g de poulet 150 g': begins with a food and ends with an amount, so each amount goes with the food before it.
      const first = q.length && !foodsIn(part.slice(0, q[0].index)).length;
      const after = q.length > 1 && foodsIn(part.slice(0, q[0].index)).length && !foodsIn(part.slice(end(q[q.length - 1]))).length;
      let hold = null;
      const text = raw => foodsIn(raw).forEach(w => { const item = make(w); if (hold) { give(item, hold); hold = null; } out.push(item); });
      text(part.slice(0, q.length ? q[0].index : undefined));
      q.forEach((m, i) => {
        const next = part.slice(end(m), q[i + 1] ? q[i + 1].index : undefined), x = amount(m), some = foodsIn(next).length, ofNext = !after && some && (first || /^\s*(de |d'|du |des )/.test(next));
        // '2 steaks de 125 g' is 250 g, '3 galettes de riz 21 g' is 21 g.
        const each = /\b(de|d')\s*$/.test(part.slice(0, m.index)) || /^\s*(chacun|chaque|piece)/.test(next);
        // The amount follows its food ('riz 80 g escalope 150 g') or comes before it ('80 g de riz').
        const mine = out.length > from ? last() : some ? null : last();
        if (hold && free(mine)) { give(mine, hold); hold = null; }
        if (mine && !ofNext && (free(mine) && (x.unit || !some) || mine.count && x.g && (each || !some))) give(mine, x, each); else hold = x;
        text(next);
      });
      if (hold && free(last())) give(last(), hold);
    }
    return J.once(out).slice(0, 40);
  };

  // What a food is, brand and cooking aside: the id of the everyday food, or null. 'Riz basmati long grain' and 'Riz blanc, cuit' are both rice.
  const ROOT = new Map();
  for (const [, d] of EVERYDAY) for (const id of d.ids) if (!ROOT.has(id)) ROOT.set(id, ROOT.get(d.ids[0]) || d.ids[0]);
  const PLAIN = /^(basmati|thai|long|grain|complet|complete|blanc|nature|bio|entier|entiere|demi|ecreme|cru|crue|cuit|cuite|grille|frai|frais|extra|fin|vierge|sans|sucre|ajoute|sel|peau|os|uht|brique|pack|surgele|france|francais|plein|air|calibre|moyen|sachet|kg|ml|cl|g|l|\d.*)$/;
  J.kind = (f, words) => {
    if (ROOT.has(f.id)) return ROOT.get(f.id);
    for (const text of [f.n, words]) {
      const groups = text ? foodsIn(J.fold(text)) : [], ws = groups.length === 1 ? groups[0].split(' ') : [];
      for (let n = Math.min(4, ws.length); n; n--) { const d = DAILY.get(ws.slice(0, n).join(' ')); if (d) { if (ws.slice(n).every(w => PLAIN.test(w))) return ROOT.get(d.ids[0]); break; } }
    }
    return null;
  };

  // ---------- Portions of one food ----------
  // Foods taken by the slice, square, spoon... [words of the folded name, unit, grams of one, next unit, its grams]. First match wins, null: weighed.
  const BY = [
    [/pain (au|aux) (chocolat|lait|raisin)|croissant|sandwich (pain|jambon|thon|poulet|fromage)/, null], [/huile d |^huile/, 'cas', 10, 'cac', 4], [/miel/, 'cas', 20, 'cac', 8], [/^confiture|^marmelade|^gelee/, 'cas', 20, 'cac', 8], [/beurre de cacahuete|pate a tartiner|puree d (amande|noisette)|nutella|peanut butter/, 'cas', 15, 'cac', 5],
    [/pain de mie|american sandwich|100% mie|extra moelleux/, 'tranche', 28], [/galette.*(riz|mais|souffl)/, '', 7.5], [/pain grille|biscotte|cracotte/, '', 10], [/^pain|baguette/, 'tranche', 40], [/^brioche/, 'tranche', 35],
    [/saumon fume|truite fumee/, 'tranche', 35], [/jambon|blanc de (poulet|dinde)/, 'tranche', 40], [/^saucisson|^chorizo/, 'tranche', 5], [/^bacon/, 'tranche', 10], [/^(emmental|comte|gouda|cheddar|raclette|edam|mimolette|gruyere)(?!.*rape)/, 'tranche', 20],
    [/barre|biscuit|cookie|gateau|poudre|boisson|cereale|glace|mousse|dessert|\bcreme|muesli/, null], [/chocolat|excellence/, 'carre', 10], [/skyr|yaourt|yogourt|petits? suisse/, 'pot', 125], [/^(lait|jus|boisson|eau|cola|the)( |,|$)/, 'verre', 200], [/^flocons? d avoine|^avoine/, 'cas', 8, 'bol', 60], [/^(amande|noix|noisette|cacahuete|pistache)/, 'poignee', 25],
    [/^(sucre)/, 'cac', 5], [/creme fraiche|creme liquide|mayonnaise|ketchup|parmesan/, 'cas', 15, 'cac', 5], [/^beurre/, 'cac', 5],
  ];
  const PIECES = new Map(EVERYDAY.filter(([, d]) => d.one).flatMap(([, d]) => d.ids.map(id => [id, d.one])));
  // The portions a food is usually taken in: [{u: 'tranche', g: 28}]. u '' is one piece of it ('galette', 'banane'). Nothing for what is weighed.
  J.portions = f => {
    if (/^m/.test(f.id) || f.r) return [];
    const n = J.fold(f.n), rule = BY.find(x => x[0].test(n)), out = [];
    if (rule && rule[1] != null) for (let i = 1; i < rule.length; i += 2) out.push({ u: rule[i], g: rule[i + 1] });
    // One piece of a basic food, except what is really weighed (meat, fish, cheese).
    else if (!rule && PIECES.has(f.id) && !/poulet|dinde|boeuf|saumon|cabillaud|thon|pomme de terre|patate|pizza|fromage|emmental|comte|camembert|mozza|surimi/.test(n)) out.push({ u: '', g: PIECES.get(f.id) });
    if (f.u) {
      const p = out[0], one = p && J.packPiece(f, p.u, p.g);
      if (one) p.g = one; else out.unshift({ u: 'portion', g: f.u });
    }
    return out;
  };
  // The slice, pot or square of this brand, read from the serving on its pack. usual: what one weighs in general.
  // A serving close to the usual weight is one piece; a bigger one is several (50 g of thin bread is two slices).
  J.packPiece = (f, unit, usual) => {
    if (!f || !f.b || !f.u || !usual || !/^(|tranche|carre|carreau|barre|pot|canette|brique|boule|sachet)$/.test(unit)) return null;
    const n = f.u / usual > 1.7 ? Math.round(f.u / usual) : 1, one = f.u / n;
    return n <= 4 && one >= usual / 2 ? Math.round(one * 10) / 10 : null;
  };

  // ---------- A workout in one sentence ----------
  const SKIP = new Set('a au aux de du des la le les l d et puis ensuite avec j ai fait x en pour sur series serie repetition repetitions rep reps kg kilo kilos fois echec chaque par mon ma mes apres enfin'.split(' '));
  const TENS = { vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100 };
  // 'developpe couche 60 kg 8 8 7, dips 10 9 8' gives [{n, kg, reps, said, known, mixed}]. known: [{n, count}], what the person does first. kg null: body weight or not said.
  J.workout = (text, known) => {
    const flat = s => String(s).toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'");
    // Back to the accents as typed, for an exercise that is not in the lists.
    const typed = new Map(String(text).split(/[^\p{L}\p{M}]+/u).filter(Boolean).map(w => [flat(w), w.toLowerCase()]));
    const t = flat(text).replace(/(\d),(\d)/g, (m, a, b, i, all) => /^,\d(?!\d)/.test(all.slice(i + 1, i + 4)) && !/^5\b/.test(b + (all[i + 3] || '')) ? a + ' , ' + b : a + '.' + b)
      .replace(/\b(cent |vingt|trente|quarante|cinquante|soixante|cent)[ -](?:et[ -])?(un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|vingt|trente|quarante|cinquante|soixante)\b/g, (_, a, b) => TENS[a.trim()] + (TENS[b] || NUM[b]))
      .replace(/\b[a-z]+\b/g, w => NUM[w] || w).replace(/(\d)( ?(?:kg|kilos?))? et demie?\b/g, '$1.5$2')
      .replace(/\b(?:de |par |a )?(?:chaque|par) (?:haltere|cote|bras|main|jambe)s?\b/g, ' ').replace(/\b(poids du corps|poids de corps|pdc|sans poids)\b/g, ' ');
    const out = [];
    let cur = null;
    const words = s => s.split(/[^a-z]+/).filter(Boolean);
    const start = s => { cur = { said: words(s).filter(w => !SKIP.has(w)), sets: [{ kg: null, reps: [] }], bare: [] }; if (cur.said.length) out.push(cur); else cur = out[out.length - 1] || null; };
    const N = '(\\d+(?:\\.\\d+)?)';
    const re = new RegExp(`${N}\\s*(?:series?|fois|x|\\*)\\s*(?:de|d'|a|x)?\\s*${N}(?!\\s*(?:kg|kilo))|${N}\\s*(?:kg|kilos?|kilogrammes?)\\b|${N}(?:\\s*(?:repetitions?|reps?|fois)\\b)?|([a-z][a-z' -]*)|[,;.\\n]`, 'g');
    // 'ahead': the sentence begins with numbers, so they come before the name: '3 series de 8 de squat'.
    let cut = true, ahead = null, lead = false;
    const put = m => {
      cur.used = true;
      const last = cur.sets[cur.sets.length - 1];
      if (m[1]) last.reps.push(...Array(Math.min(10, +m[1])).fill(+m[2]));
      else if (m[3]) { if (last.kg == null) last.kg = +m[3]; else cur.sets.push({ kg: +m[3], reps: [] }); }
      // '887' is how a phone writes 8, 8, 7.
      else if (+m[4] > 200 && /^\d{3,8}$/.test(m[4])) last.reps.push(...m[4].match(/[12]\d|\d/g).map(Number));
      else { last.reps.push(+m[4]); if (last === cur.sets[0]) cur.bare.push(last.reps.length - 1); }
    };
    for (const m of t.matchAll(re)) {
      if (m[5]) {
        if (!words(m[5]).some(w => !SKIP.has(w))) continue;
        // A name goes on until numbers or a comma.
        if (cur && !cut && !cur.used && !ahead) cur.said.push(...words(m[5]).filter(w => !SKIP.has(w))); else start(m[5]);
        cut = false;
        if (ahead && cur) { ahead.forEach(put); cur.used = false; ahead = null; }
        continue;
      }
      if (!m[1] && !m[3] && !m[4]) { cut = true; continue; }
      if (!out.length) lead = true;
      if (!out.length || lead && cut && (m[1] || m[3]) || ahead) { (ahead = ahead || []).push(m); continue; }
      put(m); cut = false;
    }
    if (ahead && cur) ahead.forEach(put);
    return out.map(x => {
      const hit = exercise(x.said, known), first = x.sets[0], r = first.reps, count = hit && hit.count || 3;
      // No 'kg' said: the first number is the weight when it stands out, or when there is one too many.
      if (first.kg == null && x.sets.length === 1 && x.bare.length && r.length > 1) {
        const at = x.bare[0], rest = r.filter((_, i) => i !== at), alone = x.bare.length === 1 && r.length > 2;
        if (alone || at === 0 && (r[0] % 1 || r[0] >= 1.5 * r[1] || r.length === count + 1)) { first.kg = r[at]; first.reps = rest; }
      }
      const full = x.sets.filter(s => s.reps.length), best = full.reduce((a, s) => !a || (s.kg || 0) > (a.kg || 0) ? s : a, null) || first, name = x.said.map(w => typed.get(w) || w).join(' ');
      return { n: hit ? hit.n : name[0].toUpperCase() + name.slice(1), said: name, known: !!hit, sure: !!hit && hit.sure, kg: best.kg, reps: best.reps.filter(v => Number.isInteger(v) && v <= 200).slice(0, 10), mixed: full.length > 1 };
    });
  };
  // The exercise these words name: all the words first, then most of them; the person's own come first in known.
  function exercise(said, known) {
    const like = (a, b) => a === b || a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a) || J.near(a, b));
    let top = null;
    known.forEach((k, i) => {
      const w = J.fold(k.n).split(' ').filter(x => !SKIP.has(x)), hits = said.filter(a => w.some(b => like(a.replace(/s$/, ''), b.replace(/s$/, '')))).length, part = hits / said.length;
      if (part < 0.6) return;
      const score = part * 10 + hits / w.length * 2 + (k.mine ? 1.5 : 0) - i / 1000;
      if (!top || score > top.score) top = { ...k, score, sure: part === 1 };
    });
    return top;
  }
})(typeof module !== 'undefined' ? require('./lib.js') : J);
