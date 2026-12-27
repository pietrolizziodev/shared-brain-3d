// Static file server with no dependencies. /data/brains.json is the map
// you asked for, the demo otherwise.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

export function createApp({ web, map, lan = false }) {
  return createServer(async (req, res) => {
    const send = (status, text) => { res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }); res.end(text); };
    // Without this check a website could point its own domain at 127.0.0.1 and read your notes.
    const host = (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
    if (!LOCAL.has(host) && !(lan && /^\d+\.\d+\.\d+\.\d+$/.test(host))) return send(403, 'Forbidden host');
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method not allowed');
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { return send(400, 'Bad request'); }
    if (path.endsWith('/')) path += 'index.html';
    let file = normalize(join(web, path));
    if (!file.startsWith(web + sep) || path.includes('\0')) return send(404, 'Not found');
    if (path === '/data/brains.json' && map) file = map;
    const info = await stat(file).catch(() => null);
    if (!info || !info.isFile()) return send(404, 'Not found');
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] || 'application/octet-stream', 'content-length': info.size,
      'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
      'cross-origin-resource-policy': 'same-origin',
      'content-security-policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}
