import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup } from 'node:sqlite';
import { promisify } from 'node:util';
import { gzip, gunzip } from 'node:zlib';
import { BlobPreconditionFailedError, get, put } from '@vercel/blob';
import { handleApi, send } from '../server/api.js';
import { Lab } from '../server/engine.js';

const world = 'ontology-lab/world.sqlite.gz';
const compress = promisify(gzip);
const decompress = promisify(gunzip);
let cache;

async function currentWorld() {
  const prior = cache;
  const entry = await get(world, { access:'private', useCache:false, ifNoneMatch:prior?.etag });
  if (!entry) return null;
  if (entry.statusCode === 304) return prior;
  const bytes = await decompress(Buffer.from(await new Response(entry.stream).arrayBuffer()));
  return cache = { bytes, etag:entry.blob.etag };
}

export default async function gateway(request, response) {
  let directory;
  let lab;
  try {
    const origin = 'https://' + request.headers.host;
    const url = new URL(request.url, origin);
    const forwarded = url.searchParams.get('__labPath');
    if (forwarded !== null) {
      if (url.pathname === '/api/gateway') url.pathname = '/api/' + forwarded;
      url.searchParams.delete('__labPath');
    }
    if (!url.pathname.startsWith('/api/') || url.pathname === '/api/gateway') return send(response, { error:'APIが見つかりません' }, 404);
    const previous = await currentWorld();
    directory = await mkdtemp(join(tmpdir(), 'ontology-lab-'));
    const file = join(directory, 'world.sqlite');
    if (previous) await writeFile(file, previous.bytes);
    lab = new Lab(file);
    await handleApi(request, response, { lab, url, origin, hosted:true, allowAi:false, onWrite:async () => {
      const target = join(directory, 'snapshot.sqlite');
      await backup(lab.db, target);
      const bytes = await readFile(target);
      const stored = await put(world, await compress(bytes), { access:'private', ifMatch:previous?.etag,
        allowOverwrite:Boolean(previous), contentType:'application/gzip' });
      cache = { bytes, etag:stored.etag };
    } });
  } catch (error) {
    if (response.headersSent) return response.destroy();
    if (error instanceof BlobPreconditionFailedError || /blob [^\n]*already exists/i.test(error.message)) {
      return send(response, { error:'別の操作が先に保存されました。最新の状態からやり直してください。' }, 409);
    }
    console.error('Ontology Lab storage or request failed:', error.name);
    return send(response, { error:'業務状態を読み書きできませんでした。少し待ってから再試行してください。' }, 503);
  } finally {
    lab?.db.close();
    if (directory) await rm(directory, { recursive:true, force:true }).catch(error => console.error('Local storage cleanup:', error.code));
  }
}
