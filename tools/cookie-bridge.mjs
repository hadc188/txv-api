// 一次性辅助：在浏览器（v.qq.com）里把 document.cookie POST 到本机，落盘给本地 API 服务使用。
// 仅监听 127.0.0.1，写完即退出。不会上传任何地方。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '.data');
fs.mkdirSync(dataDir, { recursive: true });
const outFile = path.join(dataDir, 'cookie.txt');
const PORT = Number(process.env.PORT || 8790);

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  if (req.method === 'POST' && req.url === '/cookie') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const cookie = Buffer.concat(chunks).toString('utf8').trim();
      if (!cookie || cookie.length > 20000) { res.writeHead(400); res.end('bad cookie'); return; }
      fs.writeFileSync(outFile, cookie, { encoding: 'utf8', mode: 0o600 });
      console.log('[cookie-bridge] saved', cookie.length, 'chars ->', outFile);
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('saved ' + cookie.length);
      setTimeout(() => server.close(() => process.exit(0)), 200);
    });
    return;
  }
  res.writeHead(404); res.end('not found');
});
server.listen(PORT, '127.0.0.1', () => console.log('[cookie-bridge] listening on http://127.0.0.1:' + PORT + '/cookie'));
