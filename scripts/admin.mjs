// Work on the shop's file from the command line: npm run password | backup | restore
import { copyFileSync, existsSync, renameSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { createModule } from '../module.mjs';

const env = process.env; const [command, arg] = process.argv.slice(2); const db = resolve(env.BANHANG_DB ?? 'banhang.sqlite');
const stop = (message) => { console.error(message); process.exit(1); };
const open = () => existsSync(db) ? createModule({ db, config: env.BANHANG_CONFIG, backups: env.BANHANG_BACKUPS === 'off' ? false : { dir: env.BANHANG_BACKUPS || undefined, keep: Number(env.BANHANG_BACKUP_KEEP ?? 14) } }) : stop(`Không thấy ${db}.`);

if (command === 'password') {
  const m = open(); const users = m.app.all('SELECT id, username, name FROM users ORDER BY created_at'); const user = users.find((u) => u.username.toLowerCase() === arg?.toLowerCase());
  if (!user) { m.close(); stop(`Dùng: npm run password -- <tên đăng nhập>\n${users.map((u) => `  ${u.username}  ${u.name}`).join('\n') || 'Chưa có tài khoản nào.'}`); }
  const password = randomBytes(6).toString('base64url'); m.app.saveUser({ password, active: true }, user.id); m.app.audit({ id: 'admin', name: 'Máy chủ' }, 'Đặt lại mật khẩu', { event: 'user.changed', target: user.name }); m.close();
  console.log(`Mật khẩu mới của ${user.name}: ${password}\nĐăng nhập rồi đổi lại ngay.`);
} else if (command === 'backup') {
  const m = open(); console.log('Đã sao lưu: ' + m.backup()); m.close();
} else if (command === 'restore') {
  if (!arg || !existsSync(arg)) stop('Dùng: npm run restore -- backups/banhang-….sqlite');
  const up = await fetch(`http://${env.HOST && env.HOST !== '0.0.0.0' ? env.HOST : '127.0.0.1'}:${env.PORT ?? 5241}${env.BANHANG_BASE ?? ''}/api/health`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false); if (up) stop('Dừng máy chủ bán hàng trước khi khôi phục.');
  let good = false; try { const copy = new DatabaseSync(arg, { readOnly: true }); good = copy.prepare('PRAGMA integrity_check').get().integrity_check === 'ok' && Boolean(copy.prepare("SELECT 1 FROM sqlite_master WHERE name='sales_docs'").get()); copy.close(); } catch { /* not a database */ }
  if (!good) stop('File sao lưu bị hỏng hoặc không phải dữ liệu bán hàng. Chưa thay đổi gì.');
  let aside = '';
  if (existsSync(db)) { const now = new DatabaseSync(db); now.exec('PRAGMA wal_checkpoint(TRUNCATE)'); now.close(); aside = `${db}.truoc-khoi-phuc-${Date.now()}`; renameSync(db, aside); for (const x of ['-wal', '-shm']) if (existsSync(db + x)) renameSync(db + x, aside + x); }
  copyFileSync(arg, db); console.log(`Đã khôi phục từ ${arg}.${aside ? `\nDữ liệu cũ còn ở ${aside}` : ''}`);
} else stop('Lệnh: password, backup, restore');
