// The Séance side: sessions ticked in a calendar, the person's own programme, a log of weights, progress per exercise.
// app.js hands over its helpers and mounts what this returns.
// Stored: routines/<id> {n, wd, ex:[{n, s, r}]}, sessions/<day> {day, rid, n, ex:[{n, kg, reps}], at}, profile/gym {goal}.
globalThis.Gym = ({ $, S, esc, nf, fr, plural, uid, today, btn, put, saveDoc, toast, dialog, open, close, render, show, curve, ic, head, seg, ready }) => {
  const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], ORDER = [1, 2, 3, 4, 5, 6, 0];
  const KNOWN = ['Développé couché', 'Développé couché haltères', 'Développé incliné', 'Développé incliné haltères', 'Pec deck', 'Écarté poulie', 'Dips', 'Pompes', 'Tractions', 'Tirage vertical', 'Tirage horizontal', 'Rowing barre', 'Rowing haltère', 'Pull-over poulie', 'Développé militaire', 'Développé épaules haltères', 'Élévations latérales', 'Oiseau', 'Face pull', 'Shrugs', 'Curl barre', 'Curl haltères', 'Curl marteau', 'Curl pupitre', 'Extension triceps poulie', 'Barre au front', 'Extension triceps nuque', 'Squat', 'Hack squat', 'Presse à cuisses', 'Leg extension', 'Leg curl allongé', 'Leg curl assis', 'Fentes', 'Soulevé de terre', 'Soulevé de terre roumain', 'Hip thrust', 'Adducteurs', 'Abducteurs', 'Mollets debout', 'Mollets assis', 'Crunch', 'Relevé de jambes', 'Gainage'];
  Object.assign(S, { sessions: [], routines: [], gym: null, gymReady: false, choice: null, month: null, log: null, plan: null, exo: null });
  const at = day => S.sessions.find(s => s.day === day);
  const goal = () => (S.gym && S.gym.goal) || Math.min(7, S.routines.length) || 3;
  const label = s => s.n || 'Séance';
  const date = day => J.toDate(day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const sets = e => (e.kg == null ? 'poids du corps' : nf(e.kg, 2) + ' kg') + ' · ' + e.reps.join(', ');
  const chosen = () => S.routines.find(r => r.id === S.choice) || J.nextRoutine(S.routines, S.sessions, today());

  const PAGES = [['seance', 'Calendrier'], ['seances', 'Programme'], ['muscles', 'Muscles'], ['progres', 'Progrès']];
  // Alone, the sessions are the first page of the app, and progress has its own place in the bar.
  const topOf = view => S.parts.food ? head('Mes séances', S.parts.cook ? { back: 'profil' } : {}) + seg('page', PAGES, view) : head(view === 'progres' ? 'Mes progrès' : 'Mes séances') + (view === 'progres' ? '' : seg('page', PAGES.filter(p => p[0] !== 'progres'), view));

  // Shown at once, put back if saving fails.
  async function keep(day, body) {
    const old = at(day), swap = s => { S.sessions = [...S.sessions.filter(x => x.day !== day), ...(s ? [s] : [])].sort((a, b) => a.day < b.day ? 1 : -1); render(); };
    swap(body);
    const ok = await saveDoc('sessions', day, body);
    if (!ok && at(day) === (body || undefined)) swap(old);
    return ok;
  }
  const blank = (day, r) => ({ day, rid: r ? r.id : null, n: r ? r.n : '', ex: [], at: Date.now() });
  async function untick(day) {
    const old = at(day);
    if (old && await keep(day, null)) toast('Séance retirée', () => keep(day, old));
  }

  // ---------- Calendar and today ----------
  function drawHome() {
    const t = today(), c = J.tally(S.sessions.map(s => s.day), t, goal()), n = goal();
    if (S.db && !S.gymReady) return put($('seance'), topOf('seance') + '<p class="soft">Chargement de tes séances…</p>');
    const s = at(t), r = chosen(), week = new Set(S.sessions.filter(x => J.monday(x.day) === J.monday(t)).map(x => x.rid));
    const when = !r || week.has(r.id) ? '' : r.wd === J.toDate(t).getDay() ? 'Prévue aujourd\'hui.' : r.wd == null ? 'Pas encore faite cette semaine.' : `Prévue le ${DAYS[r.wd]}, pas encore faite cette semaine.`;
    const won = s ? s.ex.filter(e => beat(e, t)).length : 0;
    const all = S.routines.length && S.routines.every(x => week.has(x.id));
    const month = S.month || t.slice(0, 7), first = month + '-01', last = J.shiftDay(J.monday(first), 41);
    const seven = Array.from({ length: 7 }, (_, i) => J.shiftDay(J.monday(t), i));
    let cells = '';
    for (let d = J.monday(first); d <= last; d = J.shiftDay(d, 1)) {
      if (d.slice(0, 7) !== month) { if (d > first) break; cells += '<span></span>'; continue; }
      const x = at(d), num = Number(d.slice(8));
      cells += `<button type="button" data-do="day" data-day="${d}" id="cal${num}" class="${x ? 'on' : ''}${d === t ? ' now' : ''}" ${d > t ? 'disabled' : ''} aria-label="${num}${x ? ', ' + esc(label(x)) + ' faite' : ''}">${num}<small>${x ? esc(x.n || '✓') : ''}</small></button>`;
    }
    put($('seance'), topOf('seance') + `<section class="gymtop"><div><h3>Cette semaine</h3><p class="huge" id="week"><b>${c.week}</b> / ${n}</p></div><div class="sevens">${seven.map(d => `<span class="${at(d) ? 'on' : ''}${d === t ? ' now' : ''}"><i>${at(d) ? ic('check') : ''}</i>${DAYS[J.toDate(d).getDay()][0].toUpperCase()}</span>`).join('')}</div></section>
      <section id="today" class="${s ? 'done' : ''}">` + (s ? `<h3>${ic('check')} ${esc(label(s))}, c'est fait</h3><p class="soft">${s.ex.length ? plural(s.ex.length, 'exercice') + ' noté' + (s.ex.length > 1 ? 's' : '') + '.' + (won ? ` <b class="won">${ic('cup')} ${plural(won, 'record')} battu${won > 1 ? 's' : ''}</b>` : '') : 'Tu peux aussi noter tes poids, pour les retrouver la prochaine fois.'}</p>
        <div class="end">${btn('untick', 'Retirer', `data-day="${t}"`, 'txt', 'untick')}${btn('log', s.ex.length ? 'Voir mes exercices' : 'Noter mes exercices', `data-day="${t}"`, 'pill small', 'log')}</div>`
      : `<h3>Séance du jour</h3>` + (r ? `<div class="tags" role="group" aria-label="Quelle séance">${S.routines.map(x => btn('choose', esc(x.n), `data-id="${esc(x.id)}" aria-pressed="${x === r}"`, 'tag', 'r' + esc(x.id))).join('')}</div>
        <p class="soft" id="when">${all ? 'Toutes tes séances de la semaine sont faites.' : when}</p>` : '<p class="soft">Coche ta séance pour la compter. Si tu crées tes séances, tu pourras aussi retrouver tes exercices et tes derniers poids.</p>') +
        `<div class="end">${r ? btn('log', 'Noter mes exercices', `data-day="${t}"`, 'txt', 'log') : btn('plan', 'Créer mes séances', '', 'txt', 'plan')}${btn('tick', `${ic('check')} Séance faite`, '', 'pill small', 'tick')}</div>`) + `</section>${tell(t)}
      <div class="trio"><span><b id="nmonth">${c.month}</b>Ce mois-ci</span><span><b id="nyear">${c.year}</b>Cette année</span><span><b id="streak">${c.streak}</b>Semaine${c.streak > 1 ? 's' : ''} pleine${c.streak > 1 ? 's' : ''} d'affilée</span></div>
      <section class="card pad"><div class="when"><button type="button" class="round" data-do="month" data-n="-1" id="pm" aria-label="Mois précédent">${ic('left')}</button><strong id="month">${J.toDate(first).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</strong><button type="button" class="round" data-do="month" data-n="1" id="nm" aria-label="Mois suivant" ${month >= t.slice(0, 7) ? 'disabled' : ''}>${ic('right')}</button></div>
      <div class="cal">${ORDER.map(d => `<b aria-hidden="true">${DAYS[d][0].toUpperCase()}</b>`).join('')}${cells}</div><p class="fine">Touche un jour passé pour ajouter une séance oubliée ou la modifier.</p></section>`);
  }

  // ---------- Programme ----------
  function drawList() {
    put($('seances'), topOf('seances') + `<label>Mon but par semaine<select id="goal">${[1, 2, 3, 4, 5, 6, 7].map(n => `<option value="${n}" ${n === goal() ? 'selected' : ''}>${plural(n, 'séance')}</option>`).join('')}</select></label>` +
      (S.routines.length ? S.routines.map(r => `<section class="card pad plan"><header><small>${r.wd == null ? 'jour libre' : DAYS[r.wd]}</small><h3>${esc(r.n)}</h3>${btn('plan', ic('edit'), `data-id="${esc(r.id)}" aria-label="Modifier ${esc(r.n)}"`, 'round', 'p' + esc(r.id))}</header><ul>${r.ex.map(e => {
        const l = J.lastOf(S.sessions, e.n);
        return `<li><span class="grow">${esc(e.n)}<small>${l ? sets(l) : 'pas encore noté'}</small></span><span class="val">${e.s} x ${e.r}</span></li>`;
      }).join('')}</ul></section>`).join('')
        : `<div class="blank big">${ic('gym')}<p>Donne à tes séances le nom que tu veux : Jambes, Bras, Push, Pull, Upper, Pecs et dos…</p></div>`) + btn('plan', `${ic('plus')} Créer une séance`, '', 'pill create', 'plan'));
  }
  const tell = day => btn('dictate', `${ic('talk')}<span>Écrire ou dicter ma séance<small>développé couché 60 kg 8 8 7</small></span>${ic('right')}`, `data-day="${day}"`, 'tell', 'dictate');
  const names = () => [...new Set([...S.routines.flatMap(r => r.ex.map(e => e.n)), ...S.sessions.flatMap(s => s.ex.map(e => e.n)), ...KNOWN])];
  const datalist = () => `<datalist id="exos">${names().map(n => `<option value="${esc(n)}">`).join('')}</datalist>`;
  function drawPlan() {
    const d = S.plan;
    if (!d) { show('seances'); return; }
    $('programme').innerHTML = `<header class="head col">${btn('quitplan', ic('left'), 'aria-label="Fermer sans enregistrer"', 'round', 'back')}<h2>${d.id ? 'Modifier la séance' : 'Créer une séance'}</h2></header>${datalist()}
      <div class="two"><label>Nom<input id="rn" maxlength="40" autocomplete="off" placeholder="Jambes, Push, Upper…" value="${esc(d.n)}"></label>
      <label>Jour habituel<select id="rwd"><option value="">Pas de jour fixe</option>${ORDER.map(i => `<option value="${i}" ${d.wd === i ? 'selected' : ''}>${DAYS[i]}</option>`).join('')}</select></label></div>
      <h3>Exercices</h3><div class="card pad">` + d.ex.map((e, i) => `<div class="exo"><input id="xn${i}" data-i="${i}" data-f="n" list="exos" maxlength="60" autocomplete="off" aria-label="Exercice ${i + 1}" placeholder="Nom de l'exercice" value="${esc(e.n)}">
        <div class="line2"><input id="xs${i}" data-i="${i}" data-f="s" inputmode="numeric" autocomplete="off" aria-label="Séries" value="${esc(e.s)}"> séries de <input id="xr${i}" data-i="${i}" data-f="r" inputmode="numeric" autocomplete="off" aria-label="Répétitions" value="${esc(e.r)}"><span></span>${i ? btn('upexo', ic('up'), `data-i="${i}" aria-label="Monter"`) : ''}${btn('dropexo', ic('x'), `data-i="${i}" aria-label="Retirer"`)}</div></div>`).join('') +
      `</div>${btn('addexo', `${ic('plus')} Ajouter un exercice`, '', 'wide', 'addexo')}${d.id ? btn('delplan', `${ic('bin')} Supprimer la séance`, '', 'txt danger', 'delplan') : ''}<p class="err" id="rerr" role="alert"></p>
      <div class="bar">${btn('saveplan', 'Enregistrer', '', 'pill', 'saveplan')}</div>`;
    $('programme').oninput = ev => {
      const { i, f } = ev.target.dataset;
      if (f) d.ex[i][f] = ev.target.value;
      d.n = $('rn').value; d.wd = $('rwd').value === '' ? null : Number($('rwd').value); $('rerr').textContent = '';
    };
  }
  async function savePlan() {
    const d = S.plan, whole = (x, max) => { const n = J.num(String(x)); return Number.isInteger(n) && n >= 1 && n <= max ? n : null; };
    const seen = new Set(), ex = d.ex.filter(e => e.n.trim()).map(e => ({ n: e.n.trim(), s: whole(e.s, 10), r: whole(e.r, 100) })).filter(e => !seen.has(J.fold(e.n)) && seen.add(J.fold(e.n)));
    const bad = !d.n.trim() ? 'Donne un nom à cette séance.' : ex.some(e => !e.s || !e.r) ? 'Mets de 1 à 10 séries et de 1 à 100 répétitions.' : '';
    $('rerr').textContent = bad;
    if (bad) return;
    if (await saveDoc('routines', d.id || uid('r'), { n: d.n.trim(), wd: d.wd ?? null, ex })) { S.plan = null; if (S.view === 'programme') show('seances'); toast('Séance enregistrée'); }
  }

  // ---------- Log ----------
  const fresh = (n, day) => { const last = J.lastOf(S.sessions, n, day); return { n, count: 3, goal: 8, last, up: J.nextKg(last, 3, 8), done: false, kg: fr(last && last.kg), reps: ['8', '8', '8'] }; };
  function startLog(day, r) {
    const s = at(day), done = s ? s.ex : [], has = n => done.some(e => J.fold(e.n) === J.fold(n));
    if (s) r = S.routines.find(x => x.id === s.rid);
    const row = (n, count, reps, e) => {
      const last = J.lastOf(S.sessions, n, day);
      return { n, count, goal: reps, last, up: J.nextKg(last, count, reps), done: !!e, kg: fr(e ? e.kg : last && last.kg), reps: Array.from({ length: Math.max(count, e ? e.reps.length : 0) }, (_, i) => String(e ? e.reps[i] ?? '' : reps)) };
    };
    S.log = { day, rid: r ? r.id : s ? s.rid : null, n: s ? s.n : r ? r.n : '', at: s ? s.at : Date.now(), ex: [
      ...(r ? r.ex : []).map(x => row(x.n, x.s, x.r, done.find(e => J.fold(e.n) === J.fold(x.n)))),
      ...done.filter(e => !(r && r.ex.some(x => J.fold(x.n) === J.fold(e.n)))).map(e => row(e.n, e.reps.length, 8, e))] };
    show('carnet');
  }
  function drawLog() {
    const l = S.log;
    if (!l) { show('seance'); return; }
    const done = l.ex.filter(e => e.done).length;
    $('carnet').innerHTML = `<header class="head col">${btn('endlog', ic('left'), 'aria-label="Retour"', 'round', 'back')}<h2>${esc(l.n || 'Séance')}${l.day === today() ? '' : ', ' + date(l.day)}</h2><p class="soft">Tes derniers poids sont déjà remplis. Corrige ce qui change, puis valide.</p></header>${datalist()}` + tell(l.day) +
      l.ex.map((e, i) => `<section class="exlog ${e.done ? 'done' : ''}" id="ex${i}"><header><div><h3>${esc(e.n)}</h3><p class="soft">${e.last ? `Le ${date(e.last.day)} : ${sets(e.last)}` : 'Première fois.'}</p></div>${btn('mark', ic('check'), `data-i="${i}" aria-pressed="${e.done}" aria-label="${e.done ? 'Noté' : 'Noter'} : ${esc(e.n)}"`, 'mark', 'mark' + i)}</header>
        <div class="kg">${btn('less', ic('minus'), `data-i="${i}" aria-label="Moins lourd"`, 'round')}<label><input id="kg${i}" data-i="${i}" data-f="kg" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Poids en kg, vide pour le poids du corps" value="${esc(e.kg)}">kg</label>${btn('plus', ic('plus'), `data-i="${i}" aria-label="Plus lourd"`, 'round')}</div>
        ${e.up && (J.num(e.kg) || 0) < e.up ? btn('try', `${ic('trend')} ${e.count} x ${e.goal} réussis : essaie ${nf(e.up, 2)} kg`, `data-i="${i}"`, 'wide try', 'try' + i) : ''}
        <div class="reps">${e.reps.map((x, j) => `<label>Série ${j + 1}<input id="rep${i}-${j}" data-i="${i}" data-j="${j}" data-f="reps" inputmode="numeric" autocomplete="off" value="${esc(x)}"></label>`).join('')}</div><div id="rec${i}" aria-live="polite">${recordLine(i)}</div><p class="err" id="xerr${i}" role="alert"></p></section>`).join('') +
      `<label>Autre exercice<input id="newexo" list="exos" maxlength="60" autocomplete="off" placeholder="Nom de l'exercice"></label>${btn('logexo', `${ic('plus')} Ajouter l'exercice`, '', 'wide', 'logexo')}<div class="bar">${btn('endlog', `<span>${done} / ${l.ex.length}</span> Terminé`, '', 'pill', 'endlog')}</div>`;
    $('carnet').oninput = ev => {
      const { i, j, f } = ev.target.dataset;
      if (!f) return;
      if (f === 'kg') l.ex[i].kg = ev.target.value; else l.ex[i].reps[j] = ev.target.value;
      $('xerr' + i).textContent = '';
    };
    $('carnet').onchange = ev => { const { i, f } = ev.target.dataset; if (f && l.ex[i].done && store(i)) $('rec' + i).innerHTML = recordLine(Number(i)); };
  }
  // What a row holds, or a sentence saying what is wrong.
  function read(e) {
    const kg = e.kg.trim() === '' ? null : J.num(e.kg), reps = e.reps.filter(x => x.trim() !== '').map(J.num);
    if (e.kg.trim() !== '' && (kg == null || kg < 0 || kg > 1000)) return 'Entre un poids entre 0 et 1000 kg, ou laisse vide pour le poids du corps.';
    if (!reps.length || reps.some(x => !Number.isInteger(x) || x < 0 || x > 200)) return 'Entre tes répétitions, par exemple 8, 8 et 6.';
    return { n: e.n, kg, reps };
  }
  function store(i) {
    const l = S.log, bad = i != null && read(l.ex[i]);
    if (typeof bad === 'string') { $('xerr' + i).textContent = bad; return false; }
    const ex = l.ex.filter(e => e.done).map(read).filter(e => typeof e !== 'string');
    keep(l.day, { day: l.day, rid: l.rid, n: l.n, ex, at: l.at });
    return true;
  }
  // ---------- Records ----------
  const beat = (e, day) => J.record(S.sessions, e, day);
  const sayRecord = r => r.kind === 'kg' ? `Nouveau record : ${nf(r.now, 2)} kg<small>avant : ${r.was ? nf(r.was, 2) + ' kg' : 'poids du corps'}</small>` : `Nouveau record : ${r.now} répétitions${r.kg ? ` à ${nf(r.kg, 2)} kg` : ''}<small>avant : ${r.was}</small>`;
  const recordLine = i => { const e = S.log.ex[i], x = e.done && read(e), r = x && typeof x !== 'string' && beat(x, S.log.day); return r ? `<p class="record ${S.log.party === i ? 'party' : ''}">${ic('cup')}<span>${sayRecord(r)}</span>${S.log.party === i ? '<i></i>'.repeat(12) : ''}</p>` : ''; };
  const step = (i, way) => {
    const e = S.log.ex[i], kg = J.num(e.kg) || 0;
    e.kg = fr(Math.max(0, kg + way * J.step(way < 0 ? kg - 0.1 : kg)));
    if (e.done) store(i);
    drawLog();
  };

  // ---------- Sets per muscle ----------
  // A session ticked without its exercises counts as its programme. Below LOW is little; ENOUGH is where the usual range starts.
  const LOW = 6, ENOUGH = 12;
  const lived = s => s.ex.length ? s : { ...s, plan: true, ex: (S.routines.find(r => r.id === s.rid) || { ex: [] }).ex.map(e => ({ n: e.n, reps: Array(e.s).fill(e.r) })) };
  function drawMuscles() {
    const t = today(), month = S.volume === 28, since = J.shiftDay(t, month ? -27 : -6), list = S.sessions.filter(s => s.day >= since && s.day <= t).map(lived), used = list.filter(s => s.ex.length), blind = list.length - used.length;
    const { sets, unknown } = J.volume(used, S.gym && S.gym.muscles), first = S.sessions.length ? S.sessions[S.sessions.length - 1].day : t;
    // The mean of four weeks starts at the first session: someone new is not shown a quarter of what they do.
    const weeks = month ? Math.min(4, Math.max(1, (Math.round((J.toDate(t) - J.toDate(first)) / 864e5) + 1) / 7)) : 1;
    const l = J.MUSCLES.map(([k, n, ex]) => ({ k, n, ex, v: Math.round(sets[k] / weeks * 2) / 2 })), none = l.filter(m => !m.v), low = l.filter(m => m.v && m.v < LOW), names = x => x.map(m => m.n.toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' et $1');
    const top = Math.max(20, ...l.map(m => m.v)), say = !used.length ? '' : none.length ? `Rien pour ${names(none)}.` : low.length ? `Peu de séries pour ${names(low)}.` : 'Tous tes muscles ont travaillé.';
    put($('muscles'), topOf('muscles') + seg('volume', [[7, '7 derniers jours'], [28, 'Sur 4 semaines']].map(([v, n]) => [String(v), n]), month ? '28' : '7') + (!used.length ? `<div class="blank big">${ic('gym')}<p>${blind ? 'Tes séances cochées n\'ont ni exercices ni programme : je ne peux pas compter les séries.' : 'Aucune séance sur cette période.'} Note tes exercices, ou crée ton programme, et ton tableau de bord se remplit.</p>${btn('nav', 'Aller au calendrier', 'data-to="seance"', 'pill small')}</div>`
      : `<section class="say volsay">${ic(none.length || low.length ? 'info' : 'check')}<div><h3>${say}</h3>${none.length || low.length ? `<p>Pour rééquilibrer : ${[...none, ...low].slice(0, 2).map(m => `${m.ex.toLowerCase()} (${m.n.toLowerCase()})`).join(' ; ')}.</p>` : ''}</div></section>
      <section class="card pad volume"><header><h3>Séries par muscle</h3><small>${month ? 'par semaine' : plural(used.length, 'séance')}</small></header>${l.map(m => `<div class="vol ${m.v < LOW ? 'low' : m.v < ENOUGH ? 'mid' : ''}"><span>${m.n}</span><u style="--mark:${ENOUGH / top * 100}%"><i style="width:${m.v / top * 100}%"></i></u><b>${nf(m.v, 1)}</b><em>${!m.v ? 'rien' : m.v < LOW ? 'peu' : m.v < ENOUGH ? 'correct' : 'bien'}</em></div>`).join('')}
      <p class="fine">Le trait est à 12 séries. Un muscle qui aide compte pour une demi-série : le triceps au développé couché, par exemple.</p></section>`) +
      (unknown.length ? `<section class="card pad"><h3>Quel muscle travaille ?</h3><p class="soft">Je ne reconnais pas ${unknown.length > 1 ? 'ces exercices' : 'cet exercice'}. Tu ne le dis qu'une fois.</p>${unknown.map((n, i) => `<label class="which">${esc(n)}<select data-exo="${esc(J.fold(n))}" id="which${i}"><option value="">Choisir</option>${J.MUSCLES.map(([k, m]) => `<option value="${k}">${m}</option>`).join('')}<option value="autre">Autre</option></select></label>`).join('')}</section>` : '') +
      (used.length ? `<p class="fine">${used.some(s => s.plan) ? 'Une séance cochée sans exercices notés est comptée d\'après ton programme. ' : ''}${blind ? `${plural(blind, 'séance')} sans exercices ni programme : pas comptée${blind > 1 ? 's' : ''}. ` : ''}Repère pour de jeunes hommes déjà entraînés : 12 à 20 séries par semaine et par muscle (<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8884877/" target="_blank" rel="noopener">revue d'études, 2022</a>). On progresse aussi avec moins.</p>` : ''));
  }

  // ---------- Progress ----------
  function drawExo() {
    const map = new Map();
    for (const s of S.sessions) for (const e of s.ex) { const k = J.fold(e.n); if (!map.has(k)) map.set(k, { n: e.n, l: [] }); map.get(k).l.unshift({ ...e, day: s.day }); }
    if (!map.size) return put($('progres'), topOf('progres') + `<div class="blank big">${ic('trend')}<p>Note les poids d'une séance pour voir ta courbe par exercice.</p></div>`);
    const k = map.has(S.exo) ? S.exo : map.keys().next().value, { l } = map.get(k), kg = l.some(e => e.kg != null), v = e => kg ? e.kg || 0 : Math.max(...e.reps), unit = kg ? 'kg' : 'répétitions';
    const best = Math.max(...l.map(v)), end = l[l.length - 1], diff = v(end) - v(l[0]);
    put($('progres'), topOf('progres') + `<label>Exercice<select id="exo">${[...map].map(([x, o]) => `<option value="${esc(x)}" ${x === k ? 'selected' : ''}>${esc(o.n)}</option>`).join('')}</select></label>
      <div class="top"><div><p class="huge"><b>${nf(best, 2)}</b> ${unit}</p><p class="soft">ton record</p></div>${l.length > 1 ? `<span class="pill-s">${diff > 0 ? '+' : ''}${nf(diff, 2)} ${unit} depuis le ${date(l[0].day)}</span>` : ''}</div>` +
      (l.length > 1 ? '<div class="chart"><svg id="excurve" tabindex="0" role="img" aria-label="Courbe de cet exercice"></svg></div>' : '<p class="soft note">La courbe apparaît à partir de deux séances notées.</p>') +
      '<h3>Mes dernières séances</h3><ul class="card">' + l.slice(-10).reverse().map(e => `<li><span class="grow">${date(e.day)}${beat(e, e.day) ? `<em class="won">${ic('cup')} Record</em>` : ''}</span><span class="val">${sets(e)}</span></li>`).join('') + '</ul>' +
      (map.size > 1 ? '<h3>Tous mes records</h3><ul class="card">' + [...map].map(([x, o]) => { const top = o.l.reduce((a, e) => (e.kg || 0) > (a.kg || 0) || (e.kg || 0) === (a.kg || 0) && Math.max(...e.reps) > Math.max(...a.reps) ? e : a); return `<li><button type="button" data-do="exo" data-v="${esc(x)}"><span class="grow">${esc(o.n)}<small>${date(top.day)}</small></span></button><span class="val">${top.kg ? nf(top.kg, 2) + ' kg' : Math.max(...top.reps) + ' rép.'}</span></li>`; }).join('') + '</ul>' : ''));
    curve($('excurve'), l.slice(-60).map(e => ({ day: e.day, v: v(e) })), kg ? 'kg' : 'rép.');
  }

  document.querySelector('main').addEventListener('change', async ev => {
    if (ev.target.id === 'exo') { S.exo = ev.target.value; render(); }
    if (ev.target.dataset.exo && ev.target.value) { const old = S.gym, g = { ...S.gym, muscles: { ...(S.gym && S.gym.muscles), [ev.target.dataset.exo]: ev.target.value } }; S.gym = g; render(); if (!await saveDoc('profile', 'gym', g)) { S.gym = old; render(); } else toast('C\'est retenu'); }
    if (ev.target.id === 'goal') { const g = { ...S.gym, goal: Number(ev.target.value) }, old = S.gym; S.gym = g; if (!await saveDoc('profile', 'gym', g)) { S.gym = old; render(); } else toast('But enregistré'); }
  });

  return {
    // What the home screen and the profile show.
    now() { const t = today(), s = at(t), r = chosen(); return { week: S.sessions.filter(x => J.monday(x.day) === J.monday(t)).length, goal: goal(), done: s && label(s), next: r && r.n }; },
    views: { seance: drawHome, seances: drawList, muscles: drawMuscles, progres: drawExo },
    typed: { programme: drawPlan, carnet: drawLog }, // these keep what is typed, so snapshots never redraw them
    forms: {
      // A session written or dictated in one sentence, checked, then put in the log.
      workout(d) {
        const own = (S.log && S.log.day === d.day && S.log.rid && S.routines.find(r => r.id === S.log.rid)) || at(d.day) && S.routines.find(r => r.id === at(d.day).rid) || chosen();
        const mine = [...(own ? own.ex : []), ...S.routines.flatMap(r => r.ex)].map(e => ({ n: e.n, count: e.s, mine: 1 })), all = [...mine, ...S.sessions.flatMap(s => s.ex.map(e => ({ n: e.n, mine: 1 }))), ...KNOWN.map(n => ({ n }))].filter((e, i, l) => l.findIndex(x => J.fold(x.n) === J.fold(e.n)) === i);
        let got = null;
        dialog(`<h2>Écrire ma séance</h2><div id="saying"><p class="soft">Pour chaque exercice : le nom, le poids, puis tes répétitions. Tu peux aussi toucher le micro de ton clavier pour dicter.</p><textarea id="wtold" rows="4" maxlength="800" aria-label="Ma séance en une phrase" placeholder="Développé couché 60 kg 8 8 7, dips 10 9 8, curl 3 séries de 10 à 14 kg">${esc(d.text)}</textarea></div><div id="wread"></div>`, 'Lire ma phrase');
        $('wtold').oninput = () => { d.text = $('wtold').value; };
        const again = () => { got = null; $('wread').innerHTML = ''; $('saying').hidden = false; $('ok').textContent = 'Lire ma phrase'; $('err').textContent = ''; ready('wtold'); };
        const list = () => {
          $('wread').innerHTML = '<p class="soft">Vérifie. Tu pourras encore tout corriger ensuite.</p>' + got.map((x, i) => `<div class="wrow"><div><label class="wname"><select id="wn${i}" aria-label="Exercice compris pour « ${esc(x.said)} »">${[...new Set([x.n, ...(own ? own.ex.map(e => e.n) : []), ...all.map(e => e.n)])].map(n => `<option ${n === x.n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
            <p>${x.reps.length ? x.kg == null && (J.lastOf(S.sessions, x.n, d.day) || {}).kg ? `${nf(J.lastOf(S.sessions, x.n, d.day).kg, 2)} kg, ton dernier poids · ${x.reps.join(', ')}` : sets(x) : 'Pas de répétitions comprises'}</p>${x.mixed ? '<small>Un seul poids par exercice : j\'ai gardé le plus lourd.</small>' : !x.known ? '<small>Nouvel exercice. Touche le nom pour en choisir un autre.</small>' : !x.sure ? `<small>pour « ${esc(x.said)} »</small>` : ''}</div>${btn('none', ic('x'), `aria-label="Retirer ${esc(x.n)}"`, 'x', 'wz' + i)}</div>`).join('') + '<button type="button" class="txt" id="wagain">Changer ma phrase</button>';
          got.forEach((x, i) => { $('wn' + i).onchange = () => { x.n = $('wn' + i).value; x.known = x.sure = true; list(); }; $('wz' + i).onclick = () => { got.splice(i, 1); if (got.length) list(); else again(); }; });
          $('wagain').onclick = again;
        };
        ready('wtold');
        return () => {
          if (!got) {
            const l = J.workout($('wtold').value, all);
            if (!l.length) return 'Écris au moins un exercice, par exemple : développé couché 60 kg 8 8 7.';
            // The same exercise said twice: its sets follow each other when the weight is the same.
            got = []; for (const x of l) { const o = got.find(y => J.fold(y.n) === J.fold(x.n)); if (!o) got.push(x); else if (x.reps.length && (!o.reps.length || o.kg === x.kg || x.kg == null)) o.reps = [...o.reps, ...x.reps].slice(0, 10); else if ((x.kg || 0) > (o.kg || 0)) Object.assign(o, { kg: x.kg, reps: x.reps, mixed: true }); else o.mixed = true; }
            $('saying').hidden = true; $('ok').textContent = 'Remplir ma séance'; list(); $('dlg').scrollTop = 0;
            return null;
          }
          if (!got.some(x => x.reps.length)) return 'Ajoute tes répétitions, par exemple : 8 8 7.';
          const old = at(d.day), said = got;
          return () => {
            if (!S.log || S.log.day !== d.day) {
              // The session of the programme that has the most of these exercises; the one already ticked stays.
              const n = r => r.ex.filter(e => said.some(x => J.fold(x.n) === J.fold(e.n))).length, best = [...(own ? [own] : []), ...S.routines].reduce((a, r) => n(r) > (a ? n(a) : 0) ? r : a, null);
              startLog(d.day, best);
            }
            const l = S.log;
            for (const x of said) {
              let e = l.ex.find(y => J.fold(y.n) === J.fold(x.n));
              if (!e) l.ex.push(e = fresh(x.n, l.day));
              if (!x.reps.length) continue;
              // No weight said: the last one stays filled in, to be checked.
              if (x.kg != null) e.kg = fr(x.kg);
              e.reps = x.reps.map(String); e.done = true;
            }
            store(); drawLog(); scrollTo(0, 0);
            toast('Séance remplie', async () => { S.log = null; await keep(d.day, old || null); show('seance'); });
          };
        };
      },
      session(d) {
        const s = at(d.day);
        dialog(`<h2>${J.toDate(d.day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</h2><label>Séance<select id="srid"><option value="">Sans nom</option>${S.routines.map(r => `<option value="${esc(r.id)}" ${s && s.rid === r.id ? 'selected' : ''}>${esc(r.n)}</option>`).join('')}${s && s.n && !S.routines.some(r => r.id === s.rid) ? `<option value="old" selected>${esc(s.n)}</option>` : ''}</select></label>` +
          (s && s.ex.length ? '<ul>' + s.ex.map(e => `<li><span class="grow">${esc(e.n)}</span><span class="val">${sets(e)}</span></li>`).join('') + '</ul>' : '') + '<button type="button" class="wide" id="sexos">Noter les exercices</button>',
        s ? 'Enregistrer' : 'Séance faite', s ? '<button type="button" class="txt danger" id="sdel">Retirer</button>' : '');
        const read = () => { const v = $('srid').value, r = S.routines.find(x => x.id === v); return v === 'old' ? { ...s } : { ...(s || blank(d.day)), rid: r ? r.id : null, n: r ? r.n : '' }; };
        $('sexos').onclick = () => { const x = read(), r = S.routines.find(y => y.id === x.rid); close(); if (s && x.rid !== s.rid) keep(d.day, x); startLog(d.day, r); };
        if (s) $('sdel').onclick = () => { close(); untick(d.day); };
        return () => { const x = read(); return () => { keep(d.day, x).then(ok => ok && toast(s ? 'Séance modifiée' : 'Séance ajoutée')); }; };
      },
    },
    actions: {
      dictate: d => open('workout', { day: d.day, text: '' }),
      page: d => show(d.v),
      volume: d => { S.volume = Number(d.v); render(); },
      exo: d => { S.exo = d.v; render(); scrollTo(0, 0); },
      choose: d => { S.choice = d.id; render(); },
      tick: async () => { const day = today(), r = chosen(); if (await keep(day, blank(day, r))) toast((r ? r.n + ' : s' : 'S') + 'éance faite', () => keep(day, null)); },
      untick: d => untick(d.day),
      day: d => open('session', { day: d.day }),
      month: d => { const [y, m] = (S.month || today()).split('-').map(Number); S.month = J.dayKey(new Date(y, m - 1 + Number(d.n), 1, 12)).slice(0, 7); render(); },
      log: d => startLog(d.day, chosen()),
      endlog: () => { S.log = null; show('seance'); },
      mark: d => { const e = S.log.ex[d.i]; e.done = !e.done; if (e.done ? store(d.i) : (store(), true)) { S.log.party = e.done ? Number(d.i) : null; drawLog(); S.log.party = null; $('mark' + d.i).focus(); } else e.done = false; },
      less: d => step(d.i, -1), plus: d => step(d.i, 1),
      try: d => { const e = S.log.ex[d.i]; e.kg = fr(e.up); if (e.done) store(d.i); drawLog(); },
      logexo: async () => {
        const n = $('newexo').value.trim(), l = S.log;
        if (!n || l.ex.some(e => J.fold(e.n) === J.fold(n))) { $('newexo').focus(); return; }
        const r = S.routines.find(x => x.id === l.rid);
        l.ex.push(fresh(n, l.day));
        drawLog(); $('ex' + (l.ex.length - 1)).scrollIntoView({ block: 'center' });
        if (!r) return;
        const { id, ...body } = r;
        if (await saveDoc('routines', id, { ...body, ex: [...r.ex, { n, s: 3, r: 8 }] })) toast('Ajouté aussi à ta séance ' + r.n, () => saveDoc('routines', id, body), "Juste aujourd'hui");
      },
      plan: d => {
        const r = S.routines.find(x => x.id === d.id);
        S.plan = r ? { id: r.id, n: r.n, wd: r.wd, ex: r.ex.map(e => ({ ...e })) } : { n: '', wd: null, ex: [{ n: '', s: 3, r: 8 }] };
        show('programme'); if (!r) ready('rn');
      },
      quitplan: () => { S.plan = null; show('seances'); },
      addexo: () => { const l = S.plan.ex, p = l[l.length - 1]; l.push({ n: '', s: p ? p.s : 3, r: p ? p.r : 8 }); drawPlan(); ready('xn' + (l.length - 1)); },
      dropexo: d => { S.plan.ex.splice(d.i, 1); drawPlan(); },
      upexo: d => { const l = S.plan.ex, i = Number(d.i); [l[i - 1], l[i]] = [l[i], l[i - 1]]; drawPlan(); },
      saveplan: savePlan,
      delplan: async () => {
        const r = S.routines.find(x => x.id === S.plan.id);
        S.plan = null; show('seances');
        if (!r) return;
        const { id, ...body } = r;
        if (await saveDoc('routines', id, null)) toast(r.n + ' supprimée', () => saveDoc('routines', id, body));
      },
    },
    // Numbers are made numbers as they come in, so that nothing else can be shown in their place.
    listen(col, list, lost) {
      const sure = e => ({ ...e, kg: e.kg == null ? e.kg : +e.kg || 0, reps: (e.reps || []).map(n => +n || 0) });
      list('routines', l => { S.routines = l.map(r => ({ ...r, ex: (r.ex || []).map(e => ({ ...e, s: +e.s || 3, r: +e.r || 8 })) })).sort((a, b) => ((a.wd ?? 9) || 7) - ((b.wd ?? 9) || 7) || a.n.localeCompare(b.n, 'fr')); });
      col('sessions').orderBy('day', 'desc').limit(1000).onSnapshot(s => { if (s.docs.length || !s.metadata.fromCache) S.gymReady = true; S.sessions = s.docs.map(d => d.data()).map(x => ({ ...x, ex: (x.ex || []).map(sure) })); render(); }, lost);
      col('profile').doc('gym').onSnapshot(s => { S.gym = s.exists ? s.data() : null; render(); }, lost);
    },
  };
};
