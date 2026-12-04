import http from 'node:http';
import { run, TOOLS } from './docs/agent.js';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type' };
const send = (res, c, o) => { res.writeHead(c, { 'content-type': 'application/json', ...CORS }); res.end(JSON.stringify(o)); };
export const handler = (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  if (u.pathname === '/health') return send(res, 200, { ok: true });
  if (u.pathname === '/tools') return send(res, 200, Object.entries(TOOLS).map(([name, t]) => ({ name, desc: t.desc })));
  if (u.pathname === '/run' && req.method === 'POST') {
    let d = '', n = 0;
    req.on('data', c => { n += c.length; if (n > 5000) { send(res, 413, { error: 'too large' }); req.destroy(); } else d += c; });
    req.on('end', async () => { if (n > 5000) return; try { const { goal } = JSON.parse(d); if (typeof goal !== 'string' || !goal.trim() || goal.length > 500) return send(res, 400, { error: 'goal (1-500 chars) required' }); send(res, 200, await run(goal)); } catch { send(res, 400, { error: 'invalid JSON' }); } });
    return;
  }
  send(res, 404, { error: 'not found' });
};
if (process.argv[1] === new URL(import.meta.url).pathname) http.createServer(handler).listen(process.env.PORT || 3000, () => console.log('listening'));
