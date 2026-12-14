// Data layer. Two interchangeable back ends with the same API:
//  • Firebase (Firestore + anonymous auth) when FIREBASE config is set
//  • Demo (this browser's localStorage, with sample data) when it isn't
import { TEAM, FIREBASE, DEMO } from './config.js';
import { seedDemo } from './demo-data.js';

export const COLLECTIONS = ['players', 'events', 'games', 'rsvps', 'opponents', 'settings', 'members'];
const SESSION_KEY = `wt-session-${TEAM.id}`;

// Codes are letters, numbers and dashes. Strip quotes, spaces and other characters
// that sneak in when a code is copied from the Firebase console or a message.
export const normalizeCode = (code) => String(code || '').toUpperCase()
  .replace(/[\u2010-\u2015\u2212]/g, '-')
  .replace(/[^A-Z0-9-]/g, '');

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const newId = uid;
const clean = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v === undefined ? null : v)));

// ─── Demo store ───────────────────────────────────────────────────────────
function demoStore() {
  const KEY = `wt-demo-${TEAM.id}`;
  let db = null;
  const subs = new Map(); // col -> Set(cb)
  const docSubs = new Map(); // col/id -> Set(cb)
  const chan = 'BroadcastChannel' in window ? new BroadcastChannel(KEY) : null;

  const load = () => {
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
    if (!db) { db = seedDemo(); persist(false); }
  };
  const persist = (broadcast = true) => {
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage full or blocked */ }
    if (broadcast && chan) chan.postMessage('changed');
  };
  const list = (col) => Object.entries(db[col] || {}).map(([id, d]) => ({ id, ...d }));
  const emit = (col, id) => {
    (subs.get(col) || []).forEach((cb) => cb(list(col)));
    if (id) (docSubs.get(`${col}/${id}`) || []).forEach((cb) => cb(db[col][id] ? { id, ...db[col][id] } : null));
  };
  const emitAll = () => {
    for (const col of subs.keys()) emit(col);
    for (const key of docSubs.keys()) { const [c, i] = key.split('/'); emit(c, i); }
  };
  if (chan) chan.onmessage = () => { load(); emitAll(); };

  const api = {
    mode: 'demo',
    session: null,
    async init() {
      load();
      try { api.session = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { api.session = null; }
      return api.session;
    },
    async needsSetup() { return false; },
    async join(code, profile) {
      const c = normalizeCode(code);
      const role = c === db.codes.staff.toUpperCase() ? 'staff' : c === db.codes.parent.toUpperCase() ? 'parent' : null;
      if (!role) throw new Error("That code doesn't match. Check with your coach and try again.");
      const id = uid();
      const member = { role, name: profile.name || '', players: profile.players || [], joinedAt: Date.now() };
      db.members[id] = member; persist(); emit('members', id);
      api.session = { uid: id, ...member };
      localStorage.setItem(SESSION_KEY, JSON.stringify(api.session));
      return api.session;
    },
    async updateMe(patch) {
      Object.assign(db.members[api.session.uid] ||= { ...api.session }, patch);
      Object.assign(api.session, patch);
      localStorage.setItem(SESSION_KEY, JSON.stringify(api.session));
      persist(); emit('members', api.session.uid);
    },
    async signOut() { api.session = null; localStorage.removeItem(SESSION_KEY); },
    async pushToken() { throw new Error('Notifications work once the app is connected to Firebase (not in demo mode).'); },
    async addPushToken() {},
    async removePushToken() {},
    watch(col, cb) {
      if (!subs.has(col)) subs.set(col, new Set());
      subs.get(col).add(cb); cb(list(col));
      return () => subs.get(col).delete(cb);
    },
    // Newest n docs of a collection, oldest first
    watchRecent(col, field, n, cb) {
      const wrap = (all) => cb([...all].sort((a, b) => (a[field] || 0) - (b[field] || 0)).slice(-n));
      return api.watch(col, wrap);
    },
    watchDoc(col, id, cb) {
      const k = `${col}/${id}`;
      if (!docSubs.has(k)) docSubs.set(k, new Set());
      docSubs.get(k).add(cb); cb(db[col]?.[id] ? { id, ...db[col][id] } : null);
      return () => docSubs.get(k).delete(cb);
    },
    async put(col, id, data, { merge = true } = {}) {
      db[col] ||= {};
      db[col][id] = merge ? { ...(db[col][id] || {}), ...clean(data) } : clean(data);
      persist(); emit(col, id); return id;
    },
    async add(col, data) { const id = uid(); await api.put(col, id, data, { merge: false }); return id; },
    async remove(col, id) { delete db[col]?.[id]; persist(); emit(col, id); },
    // Delete every doc in a collection that passes keep === false
    async clear(col, match = () => true) {
      let n = 0;
      for (const [id, d] of Object.entries(db[col] || {})) if (match({ id, ...d })) { delete db[col][id]; n++; }
      persist(); emit(col); return n;
    },
    async batch(ops) { for (const op of ops) { if (op.remove) delete db[op.col][op.id]; else { db[op.col] ||= {}; db[op.col][op.id] = { ...(op.merge === false ? {} : db[op.col][op.id] || {}), ...clean(op.data) }; } } persist(); emitAll(); },
    async getCodes() { return { ...db.codes }; },
    async setCodes(codes) { db.codes = { ...db.codes, ...codes }; persist(); },
    async getTeam() { return db.team || {}; },
    async resetDemo() { localStorage.removeItem(KEY); load(); emitAll(); },
  };
  return api;
}

// ─── Firebase store ───────────────────────────────────────────────────────
async function firebaseStore() {
  const V = '10.12.2';
  const [appM, authM, fsM] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
  ]);
  const app = appM.initializeApp(FIREBASE);
  const auth = authM.getAuth(app);
  let fs;
  try {
    // Offline cache: scoring keeps working on a field with weak signal and syncs when it returns.
    fs = fsM.initializeFirestore(app, { localCache: fsM.persistentLocalCache({ tabManager: fsM.persistentMultipleTabManager() }) });
  } catch { fs = fsM.getFirestore(app); }
  const T = TEAM.id;
  const colRef = (col) => fsM.collection(fs, 'teams', T, col);
  const docRef = (col, id) => fsM.doc(fs, 'teams', T, col, id);

  const user = await new Promise((res) => {
    const off = authM.onAuthStateChanged(auth, (u) => { off(); res(u); });
  });
  const ensureUser = async () => auth.currentUser || (await authM.signInAnonymously(auth)).user;
  // The calendar feed and notifications read the team's name from teamsPublic, written once at setup.
  // When a coach opens the app, bring it in line with the app's settings if they've drifted.
  const syncPublic = async () => {
    const ref = fsM.doc(fs, 'teamsPublic', T);
    const s = await fsM.getDoc(ref);
    const d = s.exists() ? s.data() : {};
    if (d.name !== TEAM.name || d.division !== TEAM.division) await fsM.setDoc(ref, { name: TEAM.name, division: TEAM.division }, { merge: true });
  };

  const api = {
    mode: 'firebase',
    session: null,
    async init() {
      if (!user) return null;
      // A weak connection at the field shouldn't sign anyone out: fall back to the saved copy.
      for (const read of [() => fsM.getDoc(docRef('members', user.uid)), () => fsM.getDocFromCache(docRef('members', user.uid))]) {
        try {
          const snap = await read();
          if (snap.exists()) { api.session = { uid: user.uid, ...snap.data() }; break; }
          if (snap.metadata && !snap.metadata.fromCache) break; // the server says: not a member
        } catch (e) { console.warn('member read', e.code || e); }
      }
      if (api.session?.role === 'staff') syncPublic().catch((e) => console.warn('team name sync', e.code || e));
      return api.session;
    },
    async needsSetup() {
      await ensureUser();
      // The setup marker is readable by nobody but staff, so check the public team doc instead.
      try {
        const s = await fsM.getDoc(fsM.doc(fs, 'teamsPublic', T));
        return !s.exists();
      } catch { return false; }
    },
    async setupTeam({ staff, parent, name }) {
      const u = await ensureUser();
      const b = fsM.writeBatch(fs);
      b.set(fsM.doc(fs, 'teams', T, 'private', 'setup'), { at: fsM.serverTimestamp(), by: u.uid });
      b.set(fsM.doc(fs, 'teams', T, 'private', 'codes'), { staff, parent });
      b.set(fsM.doc(fs, 'codes', staff), { teamId: T, role: 'staff' });
      b.set(fsM.doc(fs, 'codes', parent), { teamId: T, role: 'parent' });
      b.set(fsM.doc(fs, 'teamsPublic', T), { name: TEAM.name, division: TEAM.division });
      b.set(fsM.doc(fs, 'teams', T, 'members', u.uid), { role: 'staff', code: staff, name: name || 'Coach', players: [], joinedAt: Date.now() });
      await b.commit();
      api.session = { uid: u.uid, role: 'staff', code: staff, name: name || 'Coach', players: [] };
      return api.session;
    },
    async join(code, profile) {
      let u;
      try { u = await ensureUser(); } catch (e) {
        if (/operation-not-allowed|admin-restricted/.test(e.code || '')) throw new Error('Sign-in is turned off for this app. In Firebase, turn on Authentication → Sign-in method → Anonymous.');
        throw new Error(`Couldn't sign in (${e.code || e.message}). Check your connection and try again.`);
      }
      const c = normalizeCode(code);
      if (!c) throw new Error('Enter the team code from your coach.');
      const ref = docRef('members', u.uid);
      const errs = [];
      for (const role of ['staff', 'parent']) {
        try {
          try { await fsM.deleteDoc(ref); } catch { /* not a member yet */ }
          const data = { role, code: c, name: profile.name || '', players: profile.players || [], joinedAt: Date.now() };
          await fsM.setDoc(ref, data);
          api.session = { uid: u.uid, ...data };
          return api.session;
        } catch (e) { errs.push(e.code || e.message); }
      }
      const other = errs.find((x) => x !== 'permission-denied');
      if (other) throw new Error(`Couldn't reach the team database (${other}). Check your connection and try again.`);
      throw new Error(`"${c}" doesn't match a team code. Check with your coach and try again.`);
    },
    async updateMe(patch) {
      await fsM.updateDoc(docRef('members', api.session.uid), clean(patch));
      Object.assign(api.session, patch);
    },
    // Push notifications (Firebase Cloud Messaging)
    async pushToken(vapidKey, registration) {
      const mM = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-messaging.js`);
      if (!(await mM.isSupported())) throw new Error("This browser can't receive notifications.");
      return mM.getToken(mM.getMessaging(app), { vapidKey, serviceWorkerRegistration: registration });
    },
    async addPushToken(token) {
      await fsM.updateDoc(docRef('members', api.session.uid), { pushTokens: fsM.arrayUnion(token) });
      api.session.pushTokens = [...new Set([...(api.session.pushTokens || []), token])];
    },
    async removePushToken(token) {
      await fsM.updateDoc(docRef('members', api.session.uid), { pushTokens: fsM.arrayRemove(token) });
      api.session.pushTokens = (api.session.pushTokens || []).filter((x) => x !== token);
    },
    async signOut() {
      try { await fsM.deleteDoc(docRef('members', api.session.uid)); } catch { /* ignore */ }
      await authM.signOut(auth);
      api.session = null;
    },
    watch(col, cb) {
      return fsM.onSnapshot(colRef(col), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), (err) => console.warn(col, err.code));
    },
    watchRecent(col, field, n, cb) {
      const q = fsM.query(colRef(col), fsM.orderBy(field, 'desc'), fsM.limit(n));
      return fsM.onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse()), (err) => console.warn(col, err.code));
    },
    watchDoc(col, id, cb) {
      return fsM.onSnapshot(docRef(col, id), (d) => cb(d.exists() ? { id: d.id, ...d.data() } : null));
    },
    async put(col, id, data, { merge = true } = {}) { await fsM.setDoc(docRef(col, id), clean(data), { merge }); return id; },
    async add(col, data) { const ref = fsM.doc(colRef(col)); await fsM.setDoc(ref, clean(data)); return ref.id; },
    async remove(col, id) { await fsM.deleteDoc(docRef(col, id)); },
    async clear(col, match = () => true) {
      const snap = await fsM.getDocs(colRef(col));
      const ids = snap.docs.filter((d) => match({ id: d.id, ...d.data() })).map((d) => d.id);
      for (let i = 0; i < ids.length; i += 400) {
        const b = fsM.writeBatch(fs);
        for (const id of ids.slice(i, i + 400)) b.delete(docRef(col, id));
        await b.commit();
      }
      return ids.length;
    },
    async batch(ops) {
      for (let i = 0; i < ops.length; i += 400) {
        const b = fsM.writeBatch(fs);
        for (const op of ops.slice(i, i + 400)) {
          if (op.remove) b.delete(docRef(op.col, op.id));
          else b.set(docRef(op.col, op.id), clean(op.data), { merge: op.merge !== false });
        }
        await b.commit();
      }
    },
    async getCodes() { const s = await fsM.getDoc(fsM.doc(fs, 'teams', T, 'private', 'codes')); return s.exists() ? s.data() : {}; },
    async setCodes(next) {
      const cur = await api.getCodes();
      const b = fsM.writeBatch(fs);
      for (const role of ['staff', 'parent']) {
        if (next[role] && next[role] !== cur[role]) {
          if (cur[role]) b.delete(fsM.doc(fs, 'codes', cur[role]));
          b.set(fsM.doc(fs, 'codes', next[role]), { teamId: T, role });
        }
      }
      b.set(fsM.doc(fs, 'teams', T, 'private', 'codes'), { ...cur, ...next });
      await b.commit();
    },
  };
  return api;
}

export async function createStore() {
  if (FIREBASE && FIREBASE.apiKey && !DEMO) {
    try { return await firebaseStore(); } catch (e) { console.error('Firebase failed to load', e); throw e; }
  }
  return demoStore();
}
