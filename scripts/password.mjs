// Usage: npm run password -- 'mat-khau'  → prints BANHANG_PASSWORD_VERIFIER=salt:hash
import { randomBytes, scryptSync } from 'node:crypto';
const password = process.argv[2];
if (!password) { console.error('Truyền mật khẩu: npm run password -- "mat-khau"'); process.exit(1); }
const salt = randomBytes(16).toString('hex');
console.log(`BANHANG_PASSWORD_VERIFIER=${salt}:${scryptSync(password, salt, 32).toString('hex')}`);
