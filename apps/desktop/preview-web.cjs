const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav':'audio/wav' };
async function startPreviewWeb({ root, signalUrl, direct = false, port = 1472 }) {
  const directory = path.resolve(root);
  const html = (await readFile(path.join(directory, 'preview.html'), 'utf8')).replace(/connect-src[^;\"]*/, `connect-src 'self'${signalUrl ? ' ' + new URL(signalUrl).origin : ''}${direct ? ' ws://127.0.0.1:* https://0.peerjs.com wss://0.peerjs.com' : ''}`);
  const cache = new Map();
  let address;
  const server = createServer(async (request, response) => {
    const send = (status, body) => { response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }); response.end(body); };
    if (!address || request.headers.host !== `127.0.0.1:${address.port}`) return send(403, 'Forbidden');
    if (request.method !== 'GET' && request.method !== 'HEAD') return send(405, 'Method not allowed');
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (pathname === '/' || pathname === '/preview.html') {
        response.writeHead(200, { 'content-type': types['.html'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); return response.end(request.method === 'HEAD' ? undefined : html);
      }
      if (!/^\/(?:assets|oleaf)\/[A-Za-z0-9_./-]+$/.test(pathname)) return send(404, 'Not found');
      const file = path.resolve(directory, '.' + pathname);
      if (!file.startsWith(directory + path.sep) || !types[path.extname(file)]) return send(403, 'Forbidden');
      let bytes = cache.get(file);
      if (!bytes) { bytes = await readFile(file); if (cache.size < 80 && bytes.length < 4 * 1024 * 1024) cache.set(file, bytes); }
      response.writeHead(200, { 'content-type': types[path.extname(file)], 'cache-control': 'public,max-age=31536000,immutable', 'x-content-type-options': 'nosniff' });
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch { send(404, 'Not found'); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  address = server.address();
  return { url: `http://127.0.0.1:${address.port}/preview.html`, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); cache.clear(); }) };
}
module.exports = { startPreviewWeb };
