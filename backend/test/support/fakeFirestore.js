// An in-memory stand-in for Firestore. Requiring this file puts it in place
// of the real database for whatever is loaded afterwards.
const store = new Map(); // full path -> data
const count = { reads: 0 };
let nextId = 1;
const snapOf = (path) => ({ id: path.split('/').pop(), exists: store.has(path), data: () => store.get(path), ref: docAt(path) });
const listed = (paths) => {
  const docs = paths.map(snapOf);
  return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f) };
};
function query(paths) {
  const q = {
    where: (f, op, v) => query(() => paths().filter((p) => {
      const have = store.get(p)[f];
      if (op === 'in') return v.includes(have);
      if (op === '<') return have < v;
      if (op === '>=') return have >= v;
      if (op === '<=') return have <= v;
      return op === 'array-contains' ? (have || []).includes(v) : have === v;
    })),
    orderBy: () => q, limit: () => q, select: () => q,
    get: async () => { count.reads++; return listed(paths()); },
  };
  return q;
}
function colAt(path) {
  const inCol = () => [...store.keys()].filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'));
  return {
    ...query(inCol),
    doc: (id = `auto${nextId++}`) => docAt(`${path}/${id}`),
    add: async (d) => { const ref = docAt(`${path}/auto${nextId++}`); await ref.set(d); return ref; },
  };
}
// Enough of doc.ref.parent.parent for the wine catalog.
const colRef = (docPath) => {
  const parts = docPath.split('/');
  return { parent: parts.length > 2 ? { id: parts.at(-3) } : null };
};
function docAt(path) {
  return {
    path,
    parent: colRef(path),
    id: path.split('/').pop(),
    collection: (name) => colAt(`${path}/${name}`),
    get: async () => { count.reads++; return snapOf(path); },
    set: async (d, { merge } = {}) => {
      const join = (a, b) => Object.fromEntries([...Object.entries(a || {}), ...Object.entries(b)]
        .map(([k, v]) => [k, v?.constructor === Object && merge ? join((a || {})[k], v) : v]));
      store.set(path, merge ? join(store.get(path), d) : d);
    },
    update: async (d) => {
      const next = { ...store.get(path), ...d };
      for (const [k, v] of Object.entries(d)) { // FieldValue.arrayRemove
        if (v?.constructor?.name === 'ArrayRemoveTransform') next[k] = store.get(path)[k].filter((x) => !v.elements.includes(x));
      }
      store.set(path, next);
    },
    delete: async () => { store.delete(path); },
  };
}
const db = {
  collection: colAt,
  getAll: async (...refs) => refs.map((r) => snapOf(r.path)),
  collectionGroup: (name) => query(() => [...store.keys()].filter((k) => k.split('/').at(-2) === name)),
  recursiveDelete: async (ref) => {
    for (const k of [...store.keys()]) if (k === ref.path || k.startsWith(`${ref.path}/`)) store.delete(k);
  },
  batch: () => {
    const ops = [];
    return {
      set: (r, d) => ops.push(() => r.set(d)), delete: (r) => ops.push(() => r.delete()),
      update: (r, d) => ops.push(() => r.update(d)), commit: async () => { for (const op of ops) await op(); },
    };
  },
};
const id = require.resolve('../../firebase');
require.cache[id] = { id, filename: id, loaded: true, exports: { db, admin: { firestore: require('firebase-admin').firestore }, bucket: {} } };

module.exports = { store, count };
