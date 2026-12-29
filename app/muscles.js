// Which muscles an exercise works, and the sets each muscle got. Adds to J, after lib.js.
(J => {
  J.MUSCLES = [['pecs', 'Pectoraux', 'Développé couché, écarté poulie'], ['dos', 'Dos', 'Tirage vertical, rowing'], ['epaules', 'Épaules', 'Élévations latérales, développé militaire'], ['biceps', 'Biceps', 'Curl haltères, curl marteau'], ['triceps', 'Triceps', 'Extension à la poulie, dips'], ['quadri', 'Quadriceps', 'Presse à cuisses, leg extension'], ['ischios', 'Ischios', 'Leg curl, soulevé de terre roumain'], ['fessiers', 'Fessiers', 'Hip thrust, fentes'], ['mollets', 'Mollets', 'Mollets debout ou assis'], ['abdos', 'Abdos', 'Crunch, relevé de jambes']];
  // First match wins, so the precise names come first. [words, main muscles, helpers]: a helper counts for half a set.
  const RULES = [
    [/adducteur|abducteur|avant bras|poignet|cou\b|wrist/, 'autre'],
    [/crunch|gainage|planche|abdo|releve de (jambe|genou)|leg raise|sit ?up|russian twist|oblique/, 'abdos'], [/mollet|calf|calves/, 'mollets'],
    [/leg curl|ischio|nordic/, 'ischios'], [/leg extension|quadri|sissy/, 'quadri'], [/hip thrust|fessier|glute|kick ?back.*(jambe|fess)/, 'fessiers', 'ischios'],
    [/roumain|jambes? tendue|rdl|good morning/, 'ischios', 'fessiers dos'], [/souleve de terre|deadlift/, 'dos ischios fessiers', 'quadri'], [/squat|presse|leg press|fente|lunge|step ?up/, 'quadri', 'fessiers'],
    [/oiseau|face pull|delto|elevation|laterale|arriere d epaule|reverse fly/, 'epaules'],
    [/triceps|barre au front|pushdown|skull|kick ?back/, 'triceps'], [/couche.*serre|prise serre.*couche/, 'triceps', 'pecs'], [/curl|biceps/, 'biceps'],
    [/militaire|epaule|overhead|arnold|shoulder/, 'epaules', 'triceps'],
    [/dips/, 'pecs triceps', 'epaules'], [/pec deck|ecarte|butterfly|vis a vis|fly\b/, 'pecs'], [/developpe|couche|bench|pompe|push ?up|chest|pec\b|pecs|pectora/, 'pecs', 'triceps epaules'],
    [/pull ?over/, 'dos'], [/shrug|lombaire|hyperextension|extension.*dos/, 'dos'], [/traction|tirage|rowing|row\b|pull ?up|chin ?up|pulldown|dos\b/, 'dos', 'biceps'],
    [/cuisse|jambe/, 'quadri', 'fessiers'],
  ].map(([re, main, half = '']) => [re, main.split(' '), half.split(' ').filter(Boolean)]);
  // own: what the person chose for a name of theirs, {folded name: muscle}. Null when nothing is known.
  J.works = (n, own = {}) => {
    const k = J.fold(n), mine = own && own[k], r = mine ? null : RULES.find(x => x[0].test(k));
    return mine ? { main: [mine], half: [] } : r ? { main: r[1], half: r[2] } : null;
  };
  // Sets per muscle over sessions [{ex:[{n, reps}]}]: {sets: {muscle: number}, unknown: [names]}.
  J.volume = (sessions, own) => {
    const sets = Object.fromEntries(J.MUSCLES.map(m => [m[0], 0])), unknown = new Map();
    for (const s of sessions) for (const e of s.ex) {
      const n = e.reps.filter(x => x > 0).length, w = J.works(e.n, own);
      if (!w) { unknown.set(J.fold(e.n), e.n); continue; }
      for (const m of w.main) if (m in sets) sets[m] += n;
      for (const m of w.half) sets[m] += n / 2;
    }
    return { sets, unknown: [...unknown.values()] };
  };
})(typeof module !== 'undefined' ? require('./lib.js') : J);
