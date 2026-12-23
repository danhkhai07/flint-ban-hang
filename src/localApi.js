// Static build (Cloudflare Pages…): runs the same engine in the browser on SQLite WASM.
// Each visitor gets their own copy of the demo data, kept in IndexedDB on their device.
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import file from '../banhang.config.json';
import seed from '../seed/demo.json';
import { createPlatform, HttpError } from '../platform.js';

// The demo with the top menu is the same build with these two values changed.
const { VITE_LAYOUT, VITE_ACCENT } = import.meta.env;
const config = { ...file, ...(VITE_LAYOUT && { layout: VITE_LAYOUT }), ...(VITE_ACCENT && { brand: { ...file.brand, accent: VITE_ACCENT } }) };
const STORE = 'flint-ban-hang:v4:' + config.brand.name;

function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(STORE, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('db');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('db', mode);
      const req = fn(tx.objectStore('db'));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    };
  });
}

// node:sqlite-like facade over sql.js
function wrap(raw) {
  const prepare = (sql) => ({
    get(...args) { const st = raw.prepare(sql); try { st.bind(args); return st.step() ? st.getAsObject() : undefined; } finally { st.free(); } },
    all(...args) { const st = raw.prepare(sql); const rows = []; try { st.bind(args); while (st.step()) rows.push(st.getAsObject()); return rows; } finally { st.free(); } },
    run(...args) { raw.run(sql, args.map((a) => a === undefined ? null : a)); return { changes: raw.getRowsModified() }; },
  });
  return { exec: (sql) => raw.exec(sql), prepare };
}

let ready;
function boot() {
  ready ??= (async () => {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    const saved = await idb('readonly', (s) => s.get('main')).catch(() => null);
    const raw = saved ? new SQL.Database(new Uint8Array(saved)) : new SQL.Database();
    const app = createPlatform({ db: wrap(raw), config, seed, demoEnabled: Boolean(config.demo?.enabled) });
    const persist = () => idb('readwrite', (s) => s.put(raw.export(), 'main')).catch(() => {});
    if (!saved) await persist();
    return { app, persist };
  })();
  return ready;
}

const busy = { last: Promise.resolve() };
export async function localCall(url, method = 'GET', data, { key = '', role = 'owner' } = {}) {
  const { pathname, searchParams } = new URL(url, 'http://local'); const { app, persist } = await boot(); const user = app.demoUser(role);
  if (pathname === '/api/config') return { status: 200, body: { ...app.publicConfig(user), demo: { enabled: true, local: true }, auth: { mode: 'demo', signedIn: true }, backups: false } };
  try {
    const { approve = null, ...body } = data ?? {};
    const out = app.handle({ method, path: pathname, params: searchParams, body, user, key, approve });
    if (method !== 'GET') await (busy.last = busy.last.then(persist)); // one save at a time, the newest copy last
    return structuredClone(out);
  } catch (error) {
    if (error instanceof HttpError) return { status: error.status, body: { error: error.message, ...(error.need && { need: error.need }) } };
    console.error(error);
    return { status: 500, body: { error: 'Có lỗi xảy ra, hãy thử lại.' } };
  }
}
