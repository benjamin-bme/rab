// Trial mode: the same calls as the online store, kept in this browser only. For people who open the shared link without the right to save.
const LocalStore = {
  KEY: 'essai',
  read() { try { return JSON.parse(localStorage.getItem(this.KEY)) || null; } catch { return null; } },
  works() { try { localStorage.setItem('essai-test', '1'); localStorage.removeItem('essai-test'); return true; } catch { return false; } },
  clear() { try { localStorage.removeItem(this.KEY); } catch {} },
  open() {
    let data = this.read() || {};
    const subs = new Set(), meta = { fromCache: false, hasPendingWrites: false }, later = f => setTimeout(f);
    const save = next => {
      try { localStorage.setItem(this.KEY, JSON.stringify(next)); } catch { throw { code: 'quota_exceeded' }; }
      data = next; subs.forEach(f => f());
    };
    save(data);
    // Another tab of the same browser changed something.
    addEventListener('storage', ev => { if (ev.key === this.KEY) { data = this.read() || {}; subs.forEach(f => f()); } });
    const copy = x => JSON.parse(JSON.stringify(x));
    const merge = (a, b) => { const out = { ...a }; for (const k in b) out[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? merge(out[k] && typeof out[k] === 'object' ? out[k] : {}, b[k]) : b[k]; return out; };
    const snap = p => ({ id: p.split('/').pop(), exists: p in data, data: () => p in data ? copy(data[p]) : undefined, metadata: meta });
    const listen = (get, next) => { const f = () => next(get()); subs.add(f); later(() => subs.has(f) && f()); return () => subs.delete(f); };
    const doc = p => ({
      get: async () => snap(p),
      set: async b => save({ ...data, [p]: copy(b) }),
      update: async b => { if (!(p in data)) throw { code: 'invalid_argument' }; save({ ...data, [p]: merge(data[p], copy(b)) }); },
      delete: async () => { const next = { ...data }; delete next[p]; save(next); },
      onSnapshot: next => listen(() => snap(p), next),
    });
    const query = (p, by, down, max) => ({
      doc: id => doc(p + '/' + id),
      orderBy: (field, dir) => query(p, field, dir === 'desc', max),
      limit: n => query(p, by, down, n),
      onSnapshot: next => listen(() => {
        let docs = Object.keys(data).filter(k => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).sort();
        if (by) docs.sort((a, b) => (data[a][by] < data[b][by] ? -1 : 1) * (down ? -1 : 1));
        return { docs: docs.slice(0, max || 1e4).map(snap), metadata: meta };
      }, next),
    });
    return { doc, collection: p => query(p) };
  },
};
