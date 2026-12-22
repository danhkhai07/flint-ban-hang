// Runs the module on its own. Settings come from the environment or from a .env file, see .env.example.
import { createServer } from 'node:http';
import { createModule } from './module.mjs';

const env = process.env; const host = env.HOST ?? '127.0.0.1'; const port = Number(env.PORT ?? 5241); const base = env.BANHANG_BASE ?? '';
const sales = createModule({ db: env.BANHANG_DB ?? 'banhang.sqlite', config: env.BANHANG_CONFIG ?? 'banhang.config.json', ...(env.BANHANG_DEMO !== undefined && { demo: env.BANHANG_DEMO !== '0' }), base,
  backups: env.BANHANG_BACKUPS === 'off' ? false : { dir: env.BANHANG_BACKUPS || undefined, keep: Number(env.BANHANG_BACKUP_KEEP ?? 14) }, trustProxy: env.BANHANG_TRUST_PROXY === '1', frameAncestors: env.BANHANG_FRAME_ANCESTORS || "'self'" });

const server = createServer(sales.handler).listen(port, host, () => {
  console.log(`Flint Bán hàng: http://${host}:${port}${base}/`);
  if (sales.setupCode()) console.log(`Lần đầu chạy. Mở trang trên và nhập mã thiết lập: ${sales.setupCode()}`);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(() => { sales.close(); process.exit(0); }); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref(); });
