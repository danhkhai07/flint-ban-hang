// npm run new -- ../ten-du-an --name "Tên cửa hàng" [--color "#0f766e"]   a clean copy for a new client
// npm run new -- ../ten-du-an --update                                  newer code into an existing copy
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('..', import.meta.url)); const stop = (message) => { console.error(message); process.exit(1); };
let args; try { args = parseArgs({ allowPositionals: true, options: { name: { type: 'string' }, color: { type: 'string' }, menu: { type: 'string' }, update: { type: 'boolean' } } }); } catch (error) { stop(error.message); }
const { values, positionals: [target] } = args;
if (!target) stop('Dùng: npm run new -- ../ten-du-an --name "Tên cửa hàng" [--color "#0f766e"] [--menu top]\n      npm run new -- ../ten-du-an --update');
if (values.color && !/^#[0-9a-f]{6}$/i.test(values.color)) stop('Màu có dạng #0f766e');
if (values.menu && !['side', 'top'].includes(values.menu)) stop('--menu là side (menu trái) hoặc top (menu ngang)');
const dir = resolve(target); if ((dir + sep).startsWith(resolve(root) + sep)) stop('Chọn thư mục nằm ngoài preset.');
const exists = existsSync(join(dir, 'module.mjs')); if (values.update && !exists) stop('Thư mục này chưa có module bán hàng.'); if (!values.update && existsSync(dir) && readdirSync(dir).length) stop('Thư mục đã có file. Muốn cập nhật mã nguồn thì thêm --update.');

const LEAVE = ['node_modules', 'dist', 'dist-static', 'dist-static-top', '.git', '.wrangler', '.env', 'backups', ...(values.update ? ['banhang.config.json', 'README.md', 'package.json', 'package-lock.json', 'public', '.gitignore'] : [])];
mkdirSync(dir, { recursive: true });
for (const name of readdirSync(root)) if (!LEAVE.includes(name) && !/\.sqlite/.test(name)) cpSync(join(root, name), join(dir, name), { recursive: true });
if (values.update) {
  const ours = JSON.parse(readFileSync(join(root, 'package.json'))); const theirs = JSON.parse(readFileSync(join(dir, 'package.json')));
  for (const k of ['dependencies', 'devDependencies', 'scripts']) theirs[k] = { ...theirs[k], ...ours[k] }; theirs.version = ours.version; writeFileSync(join(dir, 'package.json'), JSON.stringify(theirs, null, 2) + '\n');
  console.log(`Đã chép mã nguồn mới vào ${dir}. Cấu hình, logo và dữ liệu giữ nguyên.\nXem lại bằng git diff, rồi: npm install && npm test && npm run build`);
} else {
  const name = values.name?.trim() || basename(dir); const config = JSON.parse(readFileSync(join(root, 'banhang.config.json')));
  delete config.walkInCustomer; if (values.menu) config.layout = values.menu; config.brand = { ...config.brand, name, tagline: '', logo: '', ...(values.color && { accent: values.color }) };
  Object.assign(config, { company: { name, address: '', phone: '', taxCode: '', bank: '' }, transfer: { bin: '', account: '', name: '' }, customerGroups: [{ id: 'retail', label: 'Khách lẻ', discount: 0 }], salespeople: [], itemFields: [], quoteTerms: '', demo: { enabled: false, seed: 'seed/demo.json' } });
  writeFileSync(join(dir, 'banhang.config.json'), JSON.stringify(config, null, 2) + '\n');
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'))); const slug = basename(dir).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'ban-hang'; pkg.name = slug; pkg.description = `Bán hàng ${name}`; writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
  writeFileSync(join(dir, '.env'), readFileSync(join(root, '.env.example')));
  writeFileSync(join(dir, 'README.md'), `# ${name}\n\nPhần mềm bán hàng, dựng từ Flint Bán hàng ${pkg.version}.\n\n\`\`\`bash\nnpm install && npm run build\nnpm start            # lần đầu in ra mã thiết lập, mở trang để tạo tài khoản chủ\nnpm run password -- <tên đăng nhập>   # quên mật khẩu\nnpm run backup       # máy chủ cũng tự sao lưu mỗi ngày vào backups/\nnpm run restore -- backups/<file>     # dừng máy chủ trước\n\`\`\`\n\nCấu hình ban đầu ở \`banhang.config.json\` và \`.env\`. Những mục sửa trên trang Cấu hình được lưu trong dữ liệu và thắng file.\n`);
  console.log(`Đã tạo ${name} ở ${dir}\n\n  cd ${dir}\n  npm install && npm run build\n  npm start\n\nMở trang, nhập mã thiết lập được in ra, tạo tài khoản chủ rồi nhập danh sách hàng từ Excel.\nLogo tải lên ở trang Cấu hình.`);
}
