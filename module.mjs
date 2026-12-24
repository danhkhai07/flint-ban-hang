// The whole module as one request handler for Node. server.mjs runs it on its own; an existing web app mounts it:
//   const sales = createModule({ db: 'banhang.sqlite', config, base: '/ban-hang', user: (req) => ({ id, name, role }) });
//   app.use(sales.handler);                       // Express, Connect
//   createServer((q, s) => sales.handler(q, s, next)) // plain node:http
import { readFileSync, existsSync, readdirSync, mkdirSync, rmSync, statSync, renameSync } from 'node:fs';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join, resolve, basename } from 'node:path';
import { createPlatform, HttpError, DEFAULT_ROLES } from './platform.js';

export { HttpError, DEFAULT_ROLES };
const root = new URL('./', import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, root)));
const VERSION = readJson('package.json').version;

export const passwords = {
  hash: (password) => { const salt = randomBytes(16).toString('hex'); return salt + ':' + scryptSync(password, salt, 32).toString('hex'); },
  verify: (password, stored) => { const [salt, hash] = stored.split(':'); return timingSafeEqual(scryptSync(password, salt, 32), Buffer.from(hash, 'hex')); },
};
passwords.dummy = passwords.hash(randomBytes(8).toString('hex')); // an unknown name takes as long as a wrong password

const TYPES = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', woff: 'font/woff', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', ico: 'image/x-icon', wasm: 'application/wasm' };
function loadAssets(dir, prefix = '/', out = new Map()) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const type = TYPES[entry.name.split('.').at(-1)];
    if (entry.isDirectory()) loadAssets(new URL(entry.name + '/', dir), prefix + entry.name + '/', out);
    else if (type) out.set(prefix + entry.name, { type, body: readFileSync(new URL(entry.name, dir)) });
  }
  return out;
}

export function createModule({ db = 'banhang.sqlite', config = 'banhang.config.json', seed, demo, base = '', user: hostUser = null, onEvent = null,
  backups = {}, trustProxy = false, frameAncestors = "'self'", log = console } = {}) {
  if (typeof config === 'string') config = readJson(config);
  if (base && !/^(\/[\w.-]+)+$/.test(base)) throw Error('base phải có dạng /ban-hang');
  const demoEnabled = Boolean(demo ?? config.demo?.enabled); seed ??= demoEnabled && config.demo?.seed ? readJson(config.demo.seed) : null;
  const file = typeof db === 'string' && db !== ':memory:' ? resolve(db) : null; const conn = typeof db === 'string' ? new DatabaseSync(db) : db;
  conn.exec('PRAGMA busy_timeout=5000');
  const app = createPlatform({ db: conn, config, seed, demoEnabled, imageUrls: true, passwords, onEvent });
  const { one, all, run } = app;
  if (!all('PRAGMA table_info(sessions)').some((c) => c.name === 'user_id')) conn.exec("DELETE FROM sessions; ALTER TABLE sessions ADD COLUMN user_id TEXT NOT NULL DEFAULT ''");
  app.onSignOut((id) => run('DELETE FROM sessions WHERE user_id=?', id));

  // ---------- backups ----------
  const dir = backups === false || !file ? null : resolve(backups.dir ?? join(dirname(file), 'backups')); const keep = Math.max(1, Math.floor(backups.keep) || 14); // an empty setting must not delete every copy
  const listBackups = () => dir && existsSync(dir) ? readdirSync(dir).filter((n) => /^banhang-[\d-]+\.sqlite$/.test(n)).sort().reverse().map((name) => ({ name, size: statSync(join(dir, name)).size, at: statSync(join(dir, name)).mtime.toISOString() })) : [];
  function backup() {
    if (!dir) throw new HttpError(400, 'Sao lưu đang tắt.');
    mkdirSync(dir, { recursive: true, mode: 0o700 }); const name = `banhang-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.sqlite`; const part = join(dir, name + '.part'); rmSync(part, { force: true });
    conn.prepare('VACUUM INTO ?').run(part);
    const copy = new DatabaseSync(part, { readOnly: true }); const state = copy.prepare('PRAGMA integrity_check').get().integrity_check; copy.close();
    if (state !== 'ok') { rmSync(part, { force: true }); throw Error('backup is damaged: ' + state); }
    renameSync(part, join(dir, name)); for (const old of listBackups().slice(keep)) rmSync(join(dir, old.name), { force: true });
    return name;
  }
  function daily() { try { const last = listBackups()[0]; if (dir && !demoEnabled && (!last || Date.now() - Date.parse(last.at) > 23 * 36e5)) backup(); } catch (error) { log.error('Sao lưu lỗi:', error.message); } }
  const timer = setInterval(daily, 36e5); timer.unref(); const first = setTimeout(daily, 5000); first.unref();

  // ---------- who is asking ----------
  const cookieName = 'flint_banhang'; const digest = (t) => createHash('sha256').update(t).digest('hex'); const WEEK = 7 * 864e5;
  const header = (req, name) => String(req.headers[name] ?? '').split(',')[0].trim();
  const isHttps = (req) => Boolean(req.socket?.encrypted) || (trustProxy && header(req, 'x-forwarded-proto') === 'https');
  // The proxy adds the real visitor at the end; whatever stands before it was sent by the visitor and cannot be trusted.
  const address = (req) => (trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim()) || req.socket?.remoteAddress || '';
  const tokenOf = (req) => (req.headers.cookie ?? '').split(';').map((p) => p.trim()).find((p) => p.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  const setCookie = (req, res, token, age) => res.setHeader('Set-Cookie', `${cookieName}=${token}; Path=${base || '/'}; Max-Age=${age}; HttpOnly; SameSite=Lax${isHttps(req) ? '; Secure' : ''}`);
  function startSession(req, res, id) { const token = randomBytes(32).toString('hex'); run('DELETE FROM sessions WHERE expires<?', Date.now()); run('INSERT INTO sessions(digest,expires,user_id) VALUES (?,?,?)', digest(token), Date.now() + WEEK, id); setCookie(req, res, token, WEEK / 1000); }
  async function userOf(req, res) {
    if (hostUser) { const u = await hostUser(req); if (!u) return null; const p = app.person({ id: String(u.id), name: u.name, role: u.role }); if (!p) throw new HttpError(403, `Vai trò "${u.role}" chưa được khai báo.`); return p; }
    if (demoEnabled) return app.demoUser(header(req, 'x-demo-role'));
    const token = tokenOf(req); const s = token && one('SELECT * FROM sessions WHERE digest=? AND expires>?', digest(token), Date.now()); if (!s) return null;
    if (s.expires - Date.now() < WEEK / 2) { run('UPDATE sessions SET expires=? WHERE digest=?', Date.now() + WEEK, s.digest); setCookie(req, res, token, WEEK / 1000); } // people who work every day stay signed in
    return app.getUser(s.user_id);
  }
  let setupCode = !hostUser && !demoEnabled && app.setupNeeded() ? randomBytes(4).toString('hex') : ''; let setupTries = 0;

  function reply(res, status, body, type = 'application/json; charset=utf-8') { res.statusCode = status; res.setHeader('Content-Type', type); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); }
  async function readBody(req, max) {
    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body; // a body parser of the host app was faster
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > max) throw new HttpError(413, 'Nội dung quá lớn.'); chunks.push(c); }
    if (!size) return {};
    try { const v = JSON.parse(Buffer.concat(chunks)); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* fallthrough */ }
    throw new HttpError(400, 'Dữ liệu gửi lên không hợp lệ.');
  }

  async function api(req, res, path, params) {
    const { method } = req;
    if (path === '/api/health') return reply(res, 200, { ok: one('SELECT 1 AS ok').ok === 1, version: VERSION });
    if (method !== 'GET') {
      const origin = req.headers.origin; const host = (trustProxy && header(req, 'x-forwarded-host')) || req.headers.host;
      if (origin && (origin === 'null' || new URL(origin).host !== host)) throw new HttpError(403, 'Yêu cầu không hợp lệ.');
    }
    const user = await userOf(req, res); const auth = { mode: hostUser ? 'host' : demoEnabled ? 'demo' : 'own', signedIn: Boolean(user), setup: Boolean(setupCode) };
    if (path === '/api/config' && method === 'GET') return reply(res, 200, { ...app.publicConfig(user), auth, version: VERSION, backups: Boolean(dir) && !demoEnabled });
    const body = ['POST', 'PUT', 'DELETE'].includes(method) ? await readBody(req, path.startsWith('/api/import/') ? 6e6 : 512_000) : null;
    if (auth.mode === 'own' && method === 'POST') {
      if (path === '/api/setup' && setupCode) {
        if (setupTries > 20) throw new HttpError(429, 'Sai mã quá nhiều lần, khởi động lại máy chủ để lấy mã mới.');
        if (String(body.code ?? '').trim().toLowerCase() !== setupCode) { setupTries += 1; throw new HttpError(403, 'Mã thiết lập không đúng. Mã được in ở cửa sổ chạy máy chủ.'); }
        const u = app.firstRun(body); setupCode = ''; startSession(req, res, u.id); return reply(res, 201, { ok: true });
      }
      if (path === '/api/login') { const u = app.login(body.username, body.password, address(req)); startSession(req, res, u.id); return reply(res, 200, { ok: true }); }
      if (path === '/api/logout') { const token = tokenOf(req); if (token) run('DELETE FROM sessions WHERE digest=?', digest(token)); setCookie(req, res, '', 0); return reply(res, 200, { ok: true }); }
    }
    if (!user) throw new HttpError(401, 'Đăng nhập để tiếp tục.');
    if (path === '/api/me/password' && method === 'POST' && auth.mode === 'own') { app.changePassword(user, body, address(req)); startSession(req, res, user.id); return reply(res, 200, { ok: true }); }
    if (path.startsWith('/api/backups') && user.role === 'owner' && !demoEnabled) {
      if (path === '/api/backups' && method === 'GET') return reply(res, 200, listBackups());
      if (path === '/api/backups' && method === 'POST') { const name = backup(); app.audit(user, 'Sao lưu dữ liệu', { event: 'backup', target: name }); return reply(res, 201, listBackups()); }
      const found = method === 'GET' && listBackups().find((b) => b.name === basename(path));
      if (found) { app.audit(user, 'Tải bản sao lưu', { event: 'backup', target: found.name }); res.setHeader('Content-Disposition', `attachment; filename="${found.name}"`); return reply(res, 200, readFileSync(join(dir, found.name)), 'application/octet-stream'); }
    }
    const image = method === 'GET' && /^\/api\/items\/([\w-]+)\/image$/.exec(path);
    if (image) {
      const [, type, data] = /^data:(image\/\w+);base64,(.+)$/.exec(one('SELECT data FROM item_images WHERE item_id=?', image[1])?.data ?? '') ?? [];
      if (!data) throw new HttpError(404, 'Không tìm thấy.');
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable'); // the URL carries a version
      return reply(res, 200, Buffer.from(data, 'base64'), type);
    }
    const { approve = null, ...data } = body ?? {};
    const out = app.handle({ method, path, params, body: body && data, user, key: header(req, 'idempotency-key'), approve, ip: address(req) });
    if (out.type?.startsWith('text/csv')) res.setHeader('Content-Disposition', 'attachment; filename="' + path.split('/').at(-1) + '"');
    return reply(res, out.status, out.body, out.type);
  }

  // ---------- pages ----------
  const assets = loadAssets(new URL('./dist/', root)); const index = new URL('./dist/index.html', root);
  const html = existsSync(index) ? readFileSync(index, 'utf8').replace('<base href="/"', `<base href="${base}/"`) : 'Chạy npm run build trước.';
  const csp = `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors ${frameAncestors}`;

  async function handler(req, res, next) {
    const url = new URL(req.originalUrl ?? req.url, 'http://localhost');
    if (base && url.pathname !== base && !url.pathname.startsWith(base + '/')) { if (next) return next(); return reply(res, 404, 'Không tìm thấy.', 'text/plain; charset=utf-8'); }
    const path = url.pathname.slice(base.length) || '/';
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin');
    try {
      if (path.startsWith('/api/')) { res.setHeader('Cache-Control', 'no-store'); return await api(req, res, path, url.searchParams); }
      res.setHeader('Content-Security-Policy', csp);
      const asset = assets.get(path);
      if (asset) { res.setHeader('Cache-Control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'); return reply(res, 200, asset.body, asset.type); }
      if (path.startsWith('/assets/')) return reply(res, 404, 'Không tìm thấy.', 'text/plain; charset=utf-8'); // an old page after an update must not get HTML as a script
      res.setHeader('Cache-Control', 'no-cache'); return reply(res, 200, html, 'text/html; charset=utf-8');
    } catch (error) {
      if (error instanceof HttpError) return reply(res, error.status, { error: error.message, ...(error.need && { need: error.need }) });
      log.error(error); return reply(res, 500, { error: 'Có lỗi xảy ra, hãy thử lại.' });
    }
  }
  return { handler, app, backup, listBackups, setupCode: () => setupCode, close: () => { clearInterval(timer); clearTimeout(first); if (file) conn.close(); } };
}
