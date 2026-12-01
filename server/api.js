import { grants } from './engine.js';
import { aiEnabled, assist, model } from './ai.js';

export function send(response, value, status = 200) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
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

export async function handleApi(request, response, { lab, url, origin, onWrite, events, allowAi = aiEnabled, hosted = false }) {
  const [, , route, value, objectKey] = url.pathname.split('/');
  lab.refresh();
  if (request.method === 'POST') {
    if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
      return send(response, { error: '同じ画面から操作してください' }, 403);
    }
    const data = await form(request);
    if (!data) return send(response, { error: '入力が無効です' }, 400);
    if (route === 'ai') {
      if (!allowAi) return send(response, { error:'Gemini はこの環境では無効です' }, 403);
      const result = await assist(lab, data.role, data);
      await onWrite(result);
      return send(response, result, result.status);
    }
    if (route !== 'command' || !Object.hasOwn(grants, data.kind) || data.kind === 'ai') {
      return send(response, { error: '操作が見つかりません' }, 404);
    }
    const result = lab.commit(data, data.role);
    await onWrite(result);
    return send(response, result, result.status);
  }
  if (request.method !== 'GET') return send(response, { error: '未対応のメソッド' }, 405);
  if (route === 'events' && events) return events(response);
  if (route === 'summary') return send(response, { ...lab.summary(), hosted, ai: { enabled: allowAi, model } });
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
