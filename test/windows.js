import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { chromium } from '@playwright/test';
import { labClient } from '../sdk/client.js';

const output = resolve('output/playwright');
await mkdir(output, { recursive: true });
const directory = await mkdtemp(resolve(output, 'windows-'));
const origin = 'http://127.0.0.1:4179';
const client = labClient(origin);
let server;
let browser;
const measurements = {};
const timingSamples = {};

async function start() {
  const began = performance.now();
  server = spawn(process.execPath, ['server/main.js'], {
    env: { ...process.env, LAB_PORT: '4179', LAB_DB: resolve(directory, 'lab.sqlite'), LAB_GEMINI_FREE_VERIFIED: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolveStart, rejectStart) => {
    server.once('exit', code => rejectStart(new Error('Server stopped during startup: ' + code)));
    server.once('error', rejectStart);
    server.stdout.on('data', chunk => {
      if (String(chunk).includes(origin)) resolveStart();
    });
  });
  await client.request('summary');
  return Math.round(performance.now() - began);
}

async function stop() {
  if (server?.exitCode !== null) return;
  const stopped = once(server, 'exit');
  server.kill();
  await stopped;
}

async function duration(operation) {
  const began = performance.now();
  await operation();
  return Math.round(performance.now() - began);
}

async function p95(metric, count, operation) {
  const samples = timingSamples[metric] = [];
  for (let index = 0; index < count; index++) samples.push(await duration(operation));
  return samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * .95) - 1];
}

try {
  measurements.coldStartMs = await start();
  browser = await chromium.launch({ channel:'chrome' });
  const page = await browser.newPage({ viewport:{ width:1440, height:960 }, reducedMotion:'reduce' });
  measurements.mainTableMs = await duration(async () => {
    await page.goto(origin + '/#operations');
    await page.getByRole('button', { name:'リストID L-001', exact:true }).waitFor();
    await page.getByRole('button', { name:'臨床レビュー', exact:true }).waitFor();
  });
  await page.screenshot({ path:resolve(directory, 'operations.png'), fullPage:true });
  await page.getByRole('button', { name:'稼働状況', exact:true }).click();
  await page.getByRole('table', { name:'診療科別・週別の計画稼働率' })
    .getByRole('row', { name:/Orthopaedics/ }).getByRole('button').first().click();
  await page.getByRole('button', { name:'リストID L-001', exact:true }).waitFor();
  await page.screenshot({ path:resolve(directory, 'overview.png'), fullPage:true });
  await page.getByRole('button', { name:'リストID L-001', exact:true }).click();
  const summary = await client.request('summary');
  const session = await client.object('session', 'L-001');
  const candidate = session.suggested[0].id;
  const role = page.getByLabel('視点（ロール）');
  await role.selectOption('clinician');
  await page.goto(origin + '/#operations/pathways/' + candidate);
  await page.getByRole('button', { name:'予約依頼を作成', exact:true }).click();
  const request = page.getByRole('dialog', { name:'予約依頼を作成' });
  await request.getByLabel('希望セッション').waitFor();
  await page.screenshot({ path:resolve(directory, 'request.png'), fullPage:true });
  await request.getByRole('button', { name:'閉じる', exact:true }).click();
  await page.goto(origin + '/#operations/sessions/L-001');
  await page.getByRole('button', { name:'臨床レビュー', exact:true }).click();
  await page.getByText('臨床レビュー済み', { exact:true }).waitFor();
  await role.selectOption('scheduler');
  await page.getByRole('button', { name:'予約確定', exact:true }).click();
  await page.getByRole('button', { name:'Traceを開く', exact:true }).click();
  await page.getByRole('heading', { name:'book · 予約担当' }).waitFor();
  await page.screenshot({ path:resolve(directory, 'trace.png'), fullPage:true });
  await page.goto(origin + '/#platform/pipeline');
  await page.getByRole('heading', { name:'Pipeline Builder', exact:true }).waitFor();
  await page.getByRole('columnheader', { name:'sourceRow', exact:true }).waitFor();
  await page.screenshot({ path:resolve(directory, 'pipeline.png'), fullPage:true });
  await page.goto(origin + '/#platform/ai');
  await page.getByRole('heading', { name:'AIP Logic', exact:true }).waitFor();
  await page.screenshot({ path:resolve(directory, 'aip.png'), fullPage:true });
  const mobile = await browser.newPage({ viewport:{ width:390, height:844 }, reducedMotion:'reduce' });
  await mobile.goto(origin + '/#operations');
  await mobile.getByRole('button', { name:'臨床レビュー', exact:true }).waitFor();
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'mobile body overflows');
  await mobile.screenshot({ path:resolve(directory, 'compact.png'), fullPage:true });
  await mobile.goto(origin + '/#operations/diary');
  await mobile.getByRole('table', { name:'午前・午後別の7日間の手術枠' }).waitFor();
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'diary overflows the mobile body');
  await mobile.goto(origin + '/#world');
  await mobile.getByRole('button', { name:/手術室・勤務担当/ }).click();
  await mobile.getByRole('heading', { name:'手術室・勤務担当の判断' }).waitFor();
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'world overflows the mobile body');
  await stop();
  measurements.restartMs = await start();
  await page.goto(origin + '/#operations/pathways/' + candidate);
  await page.getByRole('complementary', { name:'業務詳細' }).getByText('L-001', { exact:true }).waitFor();
  assert.equal((await client.object('pathway', candidate)).status, 'booked');
  await setTimeout(150);
  measurements.summaryP95Ms = await p95('summary', 30, () => client.request('summary'));
  measurements.importP95Ms = await p95('import', 15, () => client.action('fde', { kind:'run' }));
  measurements.comparison84DaysMs = await duration(() => client.read('compare', { days:84 }));
  const comparison = await client.read('compare', { days:14 });
  await client.action('fde', { kind:'createObjectType', apiName:'PathwayHistory', label:'経路履歴', source:'epr',
    key:'row', title:'id', properties:['row','id'] });
  await client.action('fde', { kind:'createObjectType', apiName:'CurrentPathway', label:'現行経路', source:'canonicalPathways',
    key:'sourceId', title:'id', properties:['sourceId','id'] });
  await client.action('fde', { kind:'createLinkType', source:'PathwayHistory', target:'CurrentPathway', foreignKey:'id',
    forward:{ apiName:'currentPathway', label:'現行経路' }, reverse:{ apiName:'pathwayHistory', label:'経路履歴' } });
  const shared = await client.action('fde', { kind:'createInterface', apiName:'SharedPathway', label:'経路の共通項目',
    properties:[{ apiName:'reference', type:'string', required:true }] });
  const mapped = await client.action('fde', { kind:'mapInterface', apiName:'SharedPathway', base:shared.trace,
    objectType:'PathwayHistory', mapping:{ reference:'id' } });
  await client.action('fde', { kind:'mapInterface', apiName:'SharedPathway', base:mapped.trace,
    objectType:'CurrentPathway', mapping:{ reference:'sourceId' } });
  measurements.configuredImportP95Ms = await p95('configuredImport', 15, () => client.action('fde', { kind:'run' }));
  assert.equal((await client.read('interface-objects/SharedPathway', { q:'RTT-00007' })).total, 3);
  const result = { platform:process.platform, node:process.version, browser:browser.version(), counts:summary.counts,
    kpis:summary.kpis, measurements, timingSamples, comparison, restartedBooking:candidate };
  await writeFile(resolve(directory, 'result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ ...result, evidenceDirectory:directory }, null, 2));
  for (const [metric, maximum] of Object.entries({ coldStartMs:3000, mainTableMs:3000, summaryP95Ms:250,
    importP95Ms:500, comparison84DaysMs:2000 })) {
    assert.ok(measurements[metric] <= maximum, metric + ' exceeded ' + maximum + 'ms');
  }
} finally {
  await browser?.close();
  await stop();
}
