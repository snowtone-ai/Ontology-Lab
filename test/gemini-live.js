import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { labClient } from '../sdk/client.js';

assert.equal(process.env.LAB_GEMINI_FREE_VERIFIED, '1', 'Confirm Free tier and disconnected Cloud Billing before this check.');
assert.ok(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY, 'Set the private API key in the server environment.');
const probe = createServer();
probe.listen(0, '127.0.0.1');
await once(probe, 'listening');
const { port } = probe.address();
probe.close();
await once(probe, 'close');

await mkdir('output/playwright', { recursive:true });
const directory = await mkdtemp(resolve('output/playwright/live-gemini-'));
const origin = 'http://127.0.0.1:' + port;
const environment = { ...process.env, LAB_PORT:String(port), LAB_DB:resolve(directory,'lab.sqlite') };
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;
const server = spawn(process.execPath, ['server/main.js'], { env:environment, windowsHide:true, stdio:'ignore' });
const client = labClient(origin);
let browser;
try {
  let summary;
  for (let retry = 0; retry < 50 && !summary && server.exitCode === null; retry++) {
    summary = await client.request('summary').catch(() => null);
    if (!summary) await setTimeout(200);
  }
  assert.equal(summary?.ai.enabled, true);
  const countRequests = async () => (await client.read('requests', { filter:'all' })).total;
  const before = await countRequests();
  const refused = await client.request('ai', { id:'L-001', task:'recommend', revision:summary.revision, role:'observer' })
    .catch(error => error);
  assert.equal(refused.status, 403);
  const refusedTrace = await client.object('trace', refused.trace);
  assert.equal(refusedTrace.events.some(event => event.layer === 'function' || event.layer === 'ai'), false);

  const candidates = (await client.object('session', 'L-001')).suggested;
  assert.ok(candidates.length);
  browser = await chromium.launch({ channel:process.env.LAB_BROWSER ?? 'chrome' });
  const page = await browser.newPage({ viewport:{ width:1440,height:960 }, reducedMotion:'reduce' });
  await page.goto(origin + '/#platform/ai');
  const role = page.getByLabel('視点（ロール）');
  await role.selectOption('scheduler');
  const submit = async (endpoint, label) => {
    const pending = page.waitForResponse(response => response.url() === origin + '/api/' + endpoint &&
      response.request().method() === 'POST', { timeout:75000 });
    await page.getByRole('button', { name:label, exact:true }).click();
    return pending;
  };
  const generated = await submit('ai', 'Geminiで調べる');
  const reply = await generated.json();
  const trace = await client.object('trace', reply.trace);
  const tools = trace.events.filter(event => event.layer === 'function').map(event => event.detail);
  const result = { model:summary.ai.model, browser:browser.version(), generatedStatus:generated.status(), tools,
    providerStatus:trace.events.find(event => event.title === 'Gemini API応答エラー')?.detail.status,
    proposal:reply.proposal ?? null, textLength:reply.text?.length ?? 0, aiTrace:reply.trace, permissionRefused:refused.status };
  const record = () => writeFile(resolve(directory, 'result.json'), JSON.stringify(result, null, 2));
  await record();
  if (generated.status() !== 200) console.log(JSON.stringify({ ...result, evidenceDirectory:directory }));
  assert.equal(generated.status(), 200, 'Gemini or the structured tool sequence failed.');
  assert.ok(reply.text?.trim());
  const round = name => tools.find(tool => tool.name === name && tool.ok)?.round;
  assert.ok(round('read_session') < round('propose_clinical_review'));
  assert.ok(round('run_scheduling_function') < round('propose_clinical_review'));
  assert.ok(candidates.some(item => item.id === reply.proposal?.id));
  assert.equal(await countRequests(), before);
  await expect(page.getByRole('button', { name:'判断してレビューを承認', exact:true })).toBeVisible();
  await page.screenshot({ path:resolve(directory,'aip-live.png'), fullPage:true });

  const denied = await submit('command', '判断してレビューを承認');
  assert.equal(denied.status(), 403);
  await expect(page.getByRole('alert')).toContainText('操作権限がありません');
  result.approvalRefused = { status:403, trace:(await denied.json()).trace };
  assert.equal(await countRequests(), before);
  await role.selectOption('clinician');
  const approval = await submit('command', '判断してレビューを承認');
  assert.equal(approval.status(), 200);
  const approved = await approval.json();
  const request = await client.object('request', approved.result.request);
  assert.equal(request.status, 'reviewed');
  assert.equal(request.pathway, reply.proposal.id);
  assert.equal(request.reviewedBy, 'clinician');
  assert.equal(await countRequests(), before + 1);
  assert.ok((await client.object('trace', approved.trace)).related.includes(reply.trace));
  const book = await client.action('scheduler', { kind:'book', id:request.pathway, session:'L-001', request:request.id });
  assert.equal((await client.object('pathway', request.pathway)).status, 'booked');
  result.clinicianApproval = { status:200, trace:approved.trace };
  result.schedulerBooking = { status:200, trace:book.trace };
  await record();
  console.log(JSON.stringify({ ...result, evidenceDirectory:directory }));
} finally {
  await browser?.close();
  server.kill();
}
