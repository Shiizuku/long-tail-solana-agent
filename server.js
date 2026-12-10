// TailCheck server — zero dependencies. `npm start`, then open the printed URL.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, chat } from './lib/agent.js';

// Minimal .env loader (no dependency).
try {
  for (const line of (await readFile(new URL('./.env', import.meta.url), 'utf8')).split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* no .env — keyless mode */ }

const root = fileURLToPath(new URL('./public', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
let lastReport = null;

const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/analyze') {
      const q = url.searchParams.get('q');
      if (!q) return json(res, 400, { error: 'Pass ?q=<symbol or Solana mint address>' });
      lastReport = await analyze(q);
      return json(res, 200, lastReport);
    }
    if (url.pathname === '/api/chat' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const { question } = JSON.parse(body || '{}');
      if (!lastReport) return json(res, 400, { error: 'Analyze a token first, then ask about it.' });
      return json(res, 200, await chat(question || '', lastReport));
    }
    if (url.pathname === '/api/health') return json(res, 200, { ok: true });
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (file.includes('..')) return json(res, 400, { error: 'bad path' });
    const data = await readFile(join(root, file));
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    json(res, e.code === 'RATE_LIMIT' ? 429 : 500, { error: e.message });
  }
}).listen(process.env.PORT || 3000, () => console.log(`TailCheck running at http://localhost:${process.env.PORT || 3000}`));
