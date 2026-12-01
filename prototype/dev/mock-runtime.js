/*
 * Lendina local preview runtime.
 *
 * In production the app runs inside Claude, which provides `window.claude.use()`
 * with a shared database (`db`), the signed-in user (`user`), Claude itself
 * (`sample`) and file downloads (`downloads`).
 *
 * This file stands in for that runtime so the app can be opened locally:
 *  - db: an in-memory store seeded from dev/seed.json and saved to localStorage
 *  - user: a single local admin
 *  - downloads: saves files through the browser
 *  - sample: not provided, so the AI features stay hidden
 *
 * It is for development only. Real lender data needs the production backend
 * described in docs/ai-architecture.md.
 */
(function () {
  const KEY = 'lendina.preview.db';
  let store = new Map();
  const listeners = new Set();

  function load(seed) {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) { store = new Map(Object.entries(JSON.parse(saved))); return; }
    } catch (e) { /* ignore */ }
    store = new Map(Object.entries(seed || {}));
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(store))); } catch (e) { /* ignore */ }
  }
  function fire() { save(); listeners.forEach(f => f()); }
  const snap = p => ({ id: p.split('/').pop(), exists: store.has(p), data: () => store.get(p), metadata: { fromCache: false, hasPendingWrites: false } });
  const newId = () => Math.random().toString(36).slice(2, 12);

  function docRef(p) {
    return {
      id: p.split('/').pop(), path: p,
      get: async () => snap(p),
      set: async d => { store.set(p, JSON.parse(JSON.stringify(d))); fire(); },
      update: async d => {
        if (!store.has(p)) throw { code: 'invalid_argument', message: 'Document does not exist' };
        store.set(p, { ...store.get(p), ...JSON.parse(JSON.stringify(d)) }); fire();
      },
      delete: async () => { store.delete(p); fire(); },
      onSnapshot: (next) => { const f = () => next(snap(p)); listeners.add(f); setTimeout(f, 0); return () => listeners.delete(f); },
      collection: c => collRef(p + '/' + c)
    };
  }
  function collRef(c, q = {}) {
    const depth = c.split('/').length + 1;
    const run = () => {
      let docs = [...store.keys()].filter(k => k.startsWith(c + '/') && k.split('/').length === depth).map(snap);
      for (const [f, op, v] of (q.where || [])) docs = docs.filter(d => {
        const x = d.data()[f];
        return op === '==' ? x === v : op === '!=' ? x !== v : op === '<' ? x < v : op === '<=' ? x <= v : op === '>' ? x > v : op === '>=' ? x >= v : op === 'in' ? v.includes(x) : true;
      });
      if (q.order) { const [f, dir] = q.order; docs.sort((a, b) => ((a.data()[f] > b.data()[f]) - (a.data()[f] < b.data()[f])) * (dir === 'desc' ? -1 : 1)); }
      if (q.limit) docs = docs.slice(0, q.limit);
      return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] };
    };
    return {
      path: c,
      where: (f, op, v) => collRef(c, { ...q, where: [...(q.where || []), [f, op, v]] }),
      orderBy: (f, dir = 'asc') => collRef(c, { ...q, order: [f, dir] }),
      limit: n => collRef(c, { ...q, limit: n }),
      get: async () => run(),
      onSnapshot: (next) => { const f = () => next(run()); listeners.add(f); setTimeout(f, 0); return () => listeners.delete(f); },
      doc: id => docRef(c + '/' + (id || newId())),
      add: async d => { const r = docRef(c + '/' + newId()); await r.set(d); return r; }
    };
  }

  const db = { doc: docRef, collection: c => collRef(c) };
  const user = {
    id: async () => 'local-admin',
    me: async () => ({ id: 'local-admin', name: 'Local admin' }),
    isOwner: async () => true,
    canEdit: async () => true,
    can: async () => true,
    profiles: async ids => Object.fromEntries(ids.map(i => [i, { id: i, name: i === 'local-admin' ? 'Local admin' : 'Staff member' }])),
    search: async () => []
  };
  const downloads = {
    save: async ({ filename, data, mimeType }) => {
      const url = URL.createObjectURL(new Blob([data], { type: mimeType || 'application/octet-stream' }));
      const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const ready = fetch('dev/seed.json').then(r => r.json()).catch(() => ({})).then(load);
  window.claude = {
    use: async name => {
      await ready;
      return name === 'db' ? db : name === 'user' ? user : name === 'downloads' ? downloads : null;
    }
  };
  window.lendinaResetPreview = () => { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); };
})();
