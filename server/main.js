import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { Lab, grants } from './engine.js';
import { aiEnabled, assist, model } from './ai.js';

const port = Number(process.env.LAB_PORT ?? 4173);
const lab = new Lab(process.env.LAB_DB ?? 'var/lab.sqlite');
const host = '127.0.0.1';
const origin = 'http://' + host + ':' + port;
const dist = resolve('dist');
const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8',
};
const development = process.argv.includes('--dev');
const server = createServer();
const eventStreams = new Set();
const vite = development ? await (await import('vite')).createServer({
  server: { middlewareMode: true, hmr: { server } }, appType: 'spa',
}) : null;

function send(response, value, status = 200) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

function publish(result) {
  const event = 'data: ' + JSON.stringify({ trace: result.trace, revision: result.revision, ok: result.status === 200 }) + '\n\n';
  for (const stream of eventStreams) stream.write(event);
}

async function form(request) {
  let input = '';
  for await (const chunk of request) {
    input += chunk;
    if (input.length > 16384) return null;
  }
  try {
    const data = JSON.parse(input);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

server.on('request', async (request, response) => {
  try {
    if (request.headers.host !== host + ':' + port) return send(response, { error: '127.0.0.1からアクセスしてください' }, 403);
    const url = new URL(request.url, origin);
    const [, api, route, value, objectKey] = url.pathname.split('/');
    if (api === 'api') {
      lab.refresh();
      if (request.method === 'POST') {
        if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
          return send(response, { error: '同じローカル画面から操作してください' }, 403);
        }
        const data = await form(request);
        if (!data) return send(response, { error: '入力が無効です' }, 400);
        if (route === 'ai') {
          const result = await assist(lab, data.role, data);
          publish(result);
          return send(response, result, result.status);
        }
        if (route !== 'command' || !Object.hasOwn(grants, data.kind) || data.kind === 'ai') {
          return send(response, { error: '操作が見つかりません' }, 404);
        }
        const result = lab.commit(data, data.role);
        publish(result);
        return send(response, result, result.status);
      }
      if (request.method !== 'GET') return send(response, { error: '未対応のメソッド' }, 405);
      if (route === 'events') {
        response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        response.write('retry: 1500\n\n');
        eventStreams.add(response);
        response.once('close', () => eventStreams.delete(response));
        return;
      }
      if (route === 'summary') return send(response, { ...lab.summary(), ai: { enabled: aiEnabled, model } });
      if (route === 'compare') return send(response, lab.compare(Number(url.searchParams.get('days'))));
      if (route === 'history') return send(response, lab.history());
      if (route === 'capacity') return send(response, lab.capacity({
        days:Number(url.searchParams.get('days')), site:url.searchParams.get('site'), staff:url.searchParams.get('staff'),
      }));
      if (route === 'diary') return send(response, lab.diary({
        week:Number(url.searchParams.get('week')), site:url.searchParams.get('site'), staff:url.searchParams.get('staff'), specialty:url.searchParams.get('specialty'),
      }));
      if (route === 'export') {
        const table = url.searchParams.get('table');
        const csv = lab.exportSource(table);
        if (!csv) return send(response, { error:'対象ソースが見つかりません' }, 404);
        response.writeHead(200, { 'Content-Type':'text/csv; charset=utf-8', 'Cache-Control':'no-store',
          'Content-Disposition':'attachment; filename="' + table + '.csv"' });
        return response.end(csv);
      }
      if (route === 'pipeline') return send(response, lab.preview(url.searchParams.get('stage')));
      if (route === 'action-preview') {
        const { searchParams: query } = url;
        return send(response, lab.actionPreview(query.get('action'), query.get('version'), query.get('id')));
      }
      if (route === 'ontology-columns') {
        const columns = lab.objectTypeColumns(url.searchParams.get('source'));
        return columns ? send(response, columns) : send(response, { error:'データセットが見つかりません' }, 404);
      }
      if (route === 'custom-objects') {
        const result = lab.customObjects(decodeURIComponent(value ?? ''), objectKey === undefined ? null : decodeURIComponent(objectKey), url.searchParams);
        return send(response, result, result.status ?? 200);
      }
      if (route === 'interface-objects') {
        const result = lab.sharedObjects(decodeURIComponent(value ?? ''), objectKey === undefined ? null : decodeURIComponent(objectKey), url.searchParams);
        return send(response, result, result.status ?? 200);
      }
      if (route === 'booking-options') return send(response, lab.bookingOptions(decodeURIComponent(value ?? '')));
      if (['session', 'pathway', 'trace', 'request', 'offer', 'theatre-task'].includes(route)) {
        const result = lab.detail(route, decodeURIComponent(value ?? ''));
        return result ? send(response, result) : send(response, { error: '対象が見つかりません' }, 404);
      }
      if (['raw','pathways','alerts','sessions','staff','beds','theatres','patients','writeback','bookings','requests','offers','traces','theatreActions'].includes(route)) {
        return send(response, lab.page(route, url.searchParams));
      }
      return send(response, { error: 'APIが見つかりません' }, 404);
    }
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
