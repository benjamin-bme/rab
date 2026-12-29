// What is left of the groceries. Nothing is written when one eats: what is left is counted from the journal each time,
// so a line corrected, moved or undone puts things right by itself. Adds to J, after phrase.js.
(J => {
  // Grams of a usual pack, by everyday food. Shown as estimated.
  const PACKS = { 9100: 1000, 9810: 500, 9610: 500, 9340: 400, 20359: 500, 20532: 265, 20524: 250, 32140: 500, 32004: 500, 19041: 1000, 19023: 1000, 19050: 1000, b3329770077003: 450, 19644: 500, 19593: 500, 19860: 500, 22000: 330, 31008: 500, 31016: 1000, 31024: 370, 31032: 400, 15202: 350, 31005: 100, 16400: 250, 17270: 750, 19417: 200, 36017: 500, 36304: 400, 6250: 250, 6254: 250, 28906: 160, 26036: 250, 26039: 140, 26043: 300, 10007: 200, 20904: 250, 7001: 250, 7110: 400, 7200: 500, 7111: 500, 7300: 300, 25516: 400, 11054: 250, 11008: 500, 12115: 200, 19590: 125, 12120: 100, 12066: 200, 12110: 250, 12001: 250, 4008: 2000, 4030: 1000, 20037: 450, 20030: 450, 20057: 500, 20027: 450, 20066: 285, 20010: 250, 25604: 150, 20172: 250, 15000: 200, 15005: 200, 15054: 150, 15001: 200, 18011: 1000, 18041: 400, 9510: 400, 9436: 1000, 'x-curry': 110, 11104: 150, 20260: 500, 11013: 350, 28720: 200, 26040: 125, 26046: 200, 25510: 500, 4004: 150, 7352: 130, 18018: 1500, 2013: 1000, 25969: 1000, 26037: 120 };
  const PACKED = /^(paquet|sachet|boite|barquette|plaquette|bouteille|brique)$/, JARS = new Set(['31008', '31024', '31032', '15202', '19417']);
  // The grams of one pack: written in the product's name ('600g', '1 kg'), else the usual one.
  J.packOf = (f, words) => {
    const m = String(f.n).match(/(\d+(?:[.,]\d+)?)\s?(kg|g|l|cl|ml)\b/i), g = m && Number(m[1].replace(',', '.')) * { kg: 1000, g: 1, l: 1000, cl: 10, ml: 1 }[m[2].toLowerCase()];
    return g >= 50 && g <= 10000 ? g : PACKS[J.kind(f, words)] || null;
  };
  // Grams bought for one item of a sentence (count, unit, sure as given by J.phrase). null: to be typed.
  J.bought = (x, f, grams) => {
    if (x.sure && x.g != null) return x.g;
    const pack = J.packOf(f, x.words);
    if (!x.count) return pack;
    return PACKED.test(x.unit) || x.unit === 'pot' && JARS.has(J.kind(f, x.words)) ? pack ? Math.round(pack * x.count) : grams : grams;
  };
  const COOKED = /\b(cuit|cuite|grille|grillee|roti|rotie|poele|poelee|bouilli)/;
  // Grams of the food in stock that g grams of another form make: 200 g of cooked rice is 75 g of dry rice. By energy, which cooking keeps.
  const same = (g, e, it) => COOKED.test(J.fold(e.n)) !== COOKED.test(J.fold(it.n)) && e.k > 0 && it.k > 0 ? g * e.k / it.k : g;
  // items: [{id, n, k, g, at, day, kind}]: g grams were there at that time. eaten: [{id, n, k, g, at, day}]. Adds left to each item.
  J.stock = (items, eaten) => {
    const out = items.map(it => ({ ...it, left: it.g })), since = Math.min(...items.map(it => it.at)), kinds = new Map(), kind = e => { const k = e.id + e.n; if (!kinds.has(k)) kinds.set(k, J.kind(e)); return kinds.get(k); };
    for (const e of eaten.filter(e => e.at > since && e.g > 0).sort((a, b) => a.at - b.at)) {
      const can = out.filter(it => e.at > it.at && e.day >= it.day), exact = can.filter(it => it.id === e.id), k = !exact.length && kind(e);
      let g = e.g;
      for (const it of exact.length ? exact : k ? can.filter(it => it.kind === k).sort((a, b) => a.at - b.at) : []) {
        const need = same(g, e, it), take = Math.min(it.left, need);
        it.left = Math.round((it.left - take) * 10) / 10;
        g *= need ? 1 - take / need : 0;
        if (g < 0.5) break;
      }
    }
    return out;
  };
  // What a meal lacks: names of its ingredients that are not there, or in too small an amount. Oil, salt and spices are taken as given.
  const STAPLE = /^(huile|sel\b|poivre|epice|herbe|paprika|curry, poudre|curry poudre|cannelle|ail\b|vinaigre|moutarde|levure|eau\b(?! de coco)|persil|cibou|coriandre|basilic|thym|cumin|curcuma|gingembre|citron)/;
  J.lacks = (items, stock) => items.filter(e => {
    if (!(J.num(String(e.g)) > 0) || STAPLE.test(J.fold(e.n))) return false;
    const k = J.kind(e), have = stock.filter(it => it.id === e.id || k && it.kind === k), need = J.num(String(e.g));
    return have.reduce((s, it) => s + it.left / (same(need, e, it) || 1), 0) < 0.7;
  }).map(e => e.n);
  // What Claude read on a photo of groceries, as a sentence for J.phrase: [{nom, marque, grammes, nombre, paquets}].
  J.shopping = list => (Array.isArray(list) ? list : []).slice(0, 40).flatMap(x => {
    const plain = s => typeof s === 'string' ? s.replace(/[\d,;.:!?+()]/g, ' ').replace(/\b(et|avec|puis|plus)\b/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 50) : '', n = plain(x && x.nom), ok = (v, max) => typeof v === 'number' && v > 0 && v <= max;
    if (!n) return [];
    const what = (n + ' ' + plain(x.marque)).trim();
    return [ok(x.grammes, 20000) ? `${Math.round(x.grammes)} g de ${what}` : ok(x.nombre, 100) ? `${Math.round(x.nombre)} ${what}` : ok(x.paquets, 30) && x.paquets > 1 ? `${Math.round(x.paquets)} paquets de ${what}` : what];
  }).join(', ');
})(typeof module !== 'undefined' ? require('./lib.js') : J);
