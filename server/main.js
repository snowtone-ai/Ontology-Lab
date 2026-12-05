import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { Lab } from './engine.js';
import { handleApi, send } from './api.js';

const port = Number(process.env.LAB_PORT ?? 4173);
const lab = new Lab(process.env.LAB_DB ?? 'var/lab.sqlite');
const host = '127.0.0.1';
const origin = 'http://' + host + ':' + port;
const dist = resolve('dist');
const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png',
};
const development = process.argv.includes('--dev');
const server = createServer();
const eventStreams = new Set();
const vite = development ? await (await import('vite')).createServer({
  server: { middlewareMode: true, hmr: { server } }, appType: 'spa',
}) : null;

function publish(result) {
  const event = 'data: ' + JSON.stringify({ trace: result.trace, revision: result.revision, ok: result.status === 200 }) + '\n\n';
  for (const stream of eventStreams) stream.write(event);
}

server.on('request', async (request, response) => {
  try {
    if (request.headers.host !== host + ':' + port) return send(response, { error: '127.0.0.1からアクセスしてください' }, 403);
    const url = new URL(request.url, origin);
    if (url.pathname.startsWith('/api/')) return await handleApi(request, response, { lab, url, origin, onWrite:publish,
      events: stream => {
        stream.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        stream.write('retry: 1500\n\n');
        eventStreams.add(stream);
        stream.once('close', () => eventStreams.delete(stream));
      },
    });
    if (vite) return vite.middlewares(request, response);
    const path = resolve(dist, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!path.startsWith(dist + sep) || !(await stat(path).catch(() => null))?.isFile()) {
      return send(response, { error: 'ファイルが見つかりません。npm run build 後に起動してください' }, 404);
    }
    response.writeHead(200, { 'Content-Type': mimeTypes[extname(path)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    createReadStream(path).on('error', () => response.destroy()).pipe(response);
  } catch (error) {
    console.error('Lab request failed:', error.name);
    if (!response.headersSent) send(response, { error: 'ローカルサーバーの処理に失敗しました' }, 500);
    else response.destroy();
  }
});
server.listen(port, host, () => console.log('Ontology Lab · ' + origin));
