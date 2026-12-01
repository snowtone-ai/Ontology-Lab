import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Lab } from '../server/engine.js';
import { assist } from '../server/ai.js';

function mutate(lab, role, value, status = 200) {
  const result = lab.commit({ revision: lab.revision, ...value }, role);
  assert.equal(result.status, status, result.error);
  return result;
}

test('review and booking are transactional, shared across views, and survive reopening', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ontology-lab-'));
  let lab;
  try {
    const db = join(dir, 'test.sqlite');
    lab = new Lab(db);
    const session = lab.detail('session', 'L-001');
    const id = session.suggested[0].id;
    const booking = { id, session: session.id };
    const original = lab.summary().kpis.booked;
    const denied = mutate(lab, 'observer', { ...booking, kind: 'book' }, 403);
    assert.equal(lab.detail('trace', denied.trace).ok, 0);
    mutate(lab, 'scheduler', { ...booking, kind: 'book' }, 409);
    mutate(lab, 'fde', { kind: 'design', key: 'allowSchedulerReview', value: true });
    mutate(lab, 'scheduler', { ...booking, kind: 'review' });
    mutate(lab, 'fde', { kind: 'design', key: 'allowSchedulerReview', value: false });
    assert.equal(lab.detail('session', 'L-001').requests[0].status, 'superseded');
    mutate(lab, 'scheduler', { ...booking, kind: 'book' }, 409);
    mutate(lab, 'clinician', { ...booking, kind: 'review' });
    const expectedRevision = lab.revision;
    mutate(lab, 'scheduler', { ...booking, kind: 'book' });
    mutate(lab, 'scheduler', { ...booking, kind: 'book', revision: expectedRevision }, 409);
    assert.equal(lab.summary().kpis.booked, original + 1);
    lab.db.close();
    lab = new Lab(db);
    assert.equal(lab.detail('pathway', id).status, 'booked');
    const diary = lab.diary({ week:0, site:'Riverside', specialty:'Orthopaedics', staff:session.staff });
    assert.equal(diary.dates.length, 7);
    assert.ok(diary.sessions.every(row => row.staff === session.staff && diary.dates.includes(row.date)));
    assert.equal(diary.sessions.find(row => row.id === session.id).booked, 1);
    const preop = lab.detail('pathway', id).preopRow;
    mutate(lab, 'fde', { kind:'edit', table:'preop', id:preop, value:false });
    assert.equal(lab.detail('session', session.id).bookedCases[0].readiness, '完了');
    mutate(lab, 'fde', { kind:'run' });
    assert.equal(lab.detail('session', session.id).bookedCases[0].readiness, '未完了');
    mutate(lab, 'fde', { kind:'edit', table:'preop', id:preop, value:true });
    const roster = lab.detail('session', 'L-001').staff;
    const absence = mutate(lab, 'fde', { kind: 'scenario', scenario: 'absence', id: roster });
    assert.equal(lab.detail('session', 'L-001').availability, true);
    const sync = mutate(lab, 'fde', { kind: 'run' });
    assert.equal(lab.detail('session', 'L-001').availability, false);
    assert.ok(lab.detail('trace', absence.trace).related.includes(sync.trace));
    assert.ok(lab.detail('trace', sync.trace).events.some(e => Array.isArray(e.detail) && e.detail.some(s => s.id === 'L-001')));
    assert.ok(lab.summary().kpis.held >= 1);
    mutate(lab, 'fde', { kind: 'scenario', scenario: 'absence', id: roster, enabled: false });
    mutate(lab, 'fde', { kind: 'run' });
    assert.equal(lab.detail('session', 'L-001').availability, true);
    const timed = { kind:'scenario', scenario:'leave', id:roster, date:session.date, start:'09:30', end:'10:15', status:'confirmed' };
    mutate(lab, 'observer', timed, 403);
    mutate(lab, 'fde', { ...timed, date:'2026-02-31' }, 400);
    mutate(lab, 'fde', { ...timed, start:'10:15' }, 400);
    mutate(lab, 'fde', { ...timed, status:'requested' });
    mutate(lab, 'fde', { ...timed, start:'11:30', end:'12:00' });
    mutate(lab, 'fde', { kind:'run' });
    assert.equal(lab.detail('session', session.id).availability, true);
    const confirmed = mutate(lab, 'fde', timed);
    assert.equal(lab.detail('session', session.id).availability, true);
    const rosterImport = mutate(lab, 'fde', { kind:'run' });
    assert.ok(lab.detail('trace', rosterImport.trace).related.includes(confirmed.trace));
    const unavailable = lab.view.sessions.filter(row => row.consultantLeave);
    assert.deepEqual(unavailable.map(row => row.id), [session.id]);
    assert.equal(unavailable[0].availability, false);
    assert.equal(lab.view.sessions.find(row => row.staff === roster && row.date !== session.date).availability, true);
    assert.equal(lab.detail('session', session.id).suggested.length, 0);
    assert.match(lab.exportSource('staffLeave'), /"ST-1","2026-04-02","2026-04-02T09:30","2026-04-02T10:15","confirmed"/);
    lab.db.close();
    lab = new Lab(db);
    assert.equal(lab.detail('session', session.id).consultantLeave.leave_state, 'confirmed');
    mutate(lab, 'fde', { ...timed, enabled:false });
    mutate(lab, 'fde', { kind:'run' });
    assert.equal(lab.detail('session', session.id).availability, true);
    mutate(lab, 'manager', { kind: 'advance', days: 7 });
    mutate(lab, 'manager', { kind: 'complete', id: lab.detail('session', 'L-001').bookings[0].id });
    assert.equal(lab.detail('pathway', id).status, 'completed');
    const nextSession = lab.view.sessions.find(list => list.leadDays > 0 && lab.detail('session', list.id).suggested.length);
    const next = lab.detail('session', nextSession.id).suggested[0].id;
    const review = { kind:'review', id:next, session:null, reasonCode:'長期待機', comment:'  午前を希望  ' };
    mutate(lab, 'scheduler', review, 403);
    mutate(lab, 'clinician', { ...review, comment:'x'.repeat(501) }, 400);
    const request = mutate(lab, 'clinician', review);
    const requestId = request.result.request;
    assert.equal(lab.detail('request', requestId).comment, '午前を希望');
    assert.equal(lab.detail('request', requestId).session, null);
    assert.ok(lab.bookingOptions(next).sessions.some(row => row.id === nextSession.id));
    mutate(lab, 'clinician', { ...review, session:nextSession.id }, 409);
    const confirm = { kind:'book', id:next, session:nextSession.id };
    mutate(lab, 'scheduler', confirm, 409);
    mutate(lab, 'scheduler', { ...confirm, request:'missing' }, 409);
    const assigned = mutate(lab, 'scheduler', { ...confirm, request:requestId });
    assert.equal(lab.detail('request', requestId).requestedSession, null);
    assert.equal(lab.detail('request', requestId).session, nextSession.id);
    assert.ok(lab.detail('trace', assigned.trace).related.includes(request.trace));
    const replacementSlot = lab.view.sessions.find(list => list.leadDays > 0 && lab.detail('session', list.id).suggested.length);
    const replacement = lab.detail('session', replacementSlot.id).suggested[0];
    const consultant = lab.state.raw.staff.find(member => member.id !== replacement.consultant && member.specialty.toLowerCase() === replacement.specialty);
    const stale = mutate(lab, 'clinician', { kind:'review', id:replacement.id, session:null }).result.request;
    mutate(lab, 'scheduler', { kind:'requestChange', id:replacement.id, change:'consultant', consultant:consultant.id });
    mutate(lab, 'quality', { kind:'apply', id:lab.state.writeback.at(-1).id });
    mutate(lab, 'fde', { kind:'run' });
    assert.equal(lab.detail('request', stale).authorized, false);
  } finally {
    lab?.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('writeback has requested, applied, and feed-confirmed lifecycle plus reversible design failure', () => {
  const lab = new Lab(':memory:');
  try {
    const id = 'RTT-00001';
    const wait = lab.summary().kpis.waiting;
    const pending = lab.detail('session', 'L-001').suggested.find(path => path.reasons.length);
    mutate(lab, 'fde', { kind:'save', name:'pending-removal starting point' });
    mutate(lab, 'clinician', { kind:'alert', id:pending.id, outcome:'remove' });
    assert.equal(lab.detail('session', 'L-001').suggested.some(path => path.id === pending.id), false);
    assert.equal(mutate(lab, 'observer', { kind:'function', session:'L-001', id:pending.id }).result.eligible, false);
    mutate(lab, 'fde', { kind:'restore', id:'pending-removal starting point' });
    mutate(lab, 'clinician', { kind: 'alert', id, outcome: 'remove' });
    const change = lab.state.writeback[0];
    mutate(lab, 'quality', { kind: 'apply', id: change.id });
    assert.equal(lab.state.writeback[0].status, 'applied');
    assert.equal(lab.detail('pathway', id).status, 'waiting');
    assert.equal(lab.page('raw', new URLSearchParams({ table: 'epr', q: id })).rows[0].status, 'removed');
    assert.match(lab.exportSource('epr').split('\r\n')[1], /"RTT-00001".*"removed"/);
    mutate(lab, 'fde', { kind: 'run' });
    assert.equal(lab.state.writeback[0].status, 'confirmed');
    assert.equal(lab.summary().kpis.waiting, wait - 1);
    mutate(lab, 'fde', { kind: 'save', name: 'valid model' });
    mutate(lab, 'fde', { kind: 'design', key: 'identity', value: 'direct' });
    assert.equal(lab.summary().counts.ready, 0);
    assert.equal(lab.detail('session', 'L-001').suggested.length, 0);
    mutate(lab, 'fde', { kind: 'restore', id: 'valid model' });
    assert.ok(lab.summary().counts.ready > 0);
    assert.ok(lab.detail('session', 'L-001').suggested.length > 0);
    const [before, , alternate] = lab.compare(14);
    assert.equal(before.booked, alternate.booked);
    assert.equal(before.utilization, alternate.utilization);
    assert.ok(before.manualChecks > 0);
    const candidate = lab.detail('session','L-001').suggested[0];
    mutate(lab, 'scheduler', { kind:'requestChange', id:candidate.id, change:'availability', days:28 });
    assert.ok(!lab.detail('session','L-001').suggested.some(row => row.id === candidate.id));
    mutate(lab, 'quality', { kind:'apply', id:lab.state.writeback.at(-1).id });
    mutate(lab, 'fde', { kind:'run' });
    assert.equal(lab.state.writeback.at(-1).status, 'confirmed');
    assert.equal(lab.detail('pathway', candidate.id).pendingUntil, 28);
    const withHistory = 'RTT-00007';
    const historical = lab.detail('pathway', withHistory).source.find(row => row.row.endsWith('-OLD'));
    if (lab.detail('pathway', withHistory).status === 'waiting') {
      mutate(lab, 'clinician', { kind:'alert', id:withHistory, outcome:'priority', priority:'P2' });
      mutate(lab, 'quality', { kind:'apply', id:lab.state.writeback.at(-1).id });
      mutate(lab, 'fde', { kind:'run' });
      assert.deepEqual(lab.detail('pathway', withHistory).source.find(row => row.row.endsWith('-OLD')), historical);
      assert.equal(lab.detail('pathway', withHistory).priority, 'P2');
    }
    const obsoleteTarget = 'RTT-00334';
    const changeRequest = { kind:'requestChange', id:obsoleteTarget, change:'availability', days:14 };
    const original = mutate(lab, 'scheduler', changeRequest);
    mutate(lab, 'fde', { kind:'edit', table:'epr', id:obsoleteTarget + '-OLD', value:'P2' });
    mutate(lab, 'quality', { kind:'apply', id:original.result.writeback }, 409);
    const reconciliation = mutate(lab, 'fde', { kind:'run' });
    assert.equal(lab.state.writeback.find(row => row.id === original.result.writeback).status, 'obsolete');
    assert.ok(lab.detail('trace', reconciliation.trace).related.includes(original.trace));
    const retry = mutate(lab, 'scheduler', changeRequest).result.writeback;
    assert.equal(lab.state.writeback.find(row => row.id === retry).sourceRow, obsoleteTarget + '-OLD');
  } finally {
    lab.db.close();
  }
});

test('theatre offers reserve a slot, validate a new consultant and take effect after source reconciliation', () => {
  const lab = new Lab(':memory:');
  try {
    const id = 'L-001';
    const candidate = lab.detail('session', id).suggested[0];
    mutate(lab, 'clinician', { kind:'review', id:candidate.id, session:id });
    mutate(lab, 'observer', { kind:'offerTheatre', id, scope:'same' }, 403);
    const same = mutate(lab, 'scheduler', { kind:'offerTheatre', id, scope:'same' }).result.offer;
    assert.ok(lab.detail('offer', same).consultants.every(member => member.specialty === 'Orthopaedics'));
    assert.equal(lab.detail('session', id).allocationStatus, 'On Offer');
    assert.equal(lab.detail('session', id).suggested.length, 0);
    assert.equal(mutate(lab, 'observer', { kind:'function', id:candidate.id, session:id }).result.eligible, false);
    mutate(lab, 'scheduler', { kind:'book', id:candidate.id, session:id }, 409);
    mutate(lab, 'manager', { kind:'approveTheatre', id:same, consultant:'ST-6' }, 409);
    mutate(lab, 'scheduler', { kind:'approveTheatre', id:same, consultant:'ST-2' }, 403);
    mutate(lab, 'manager', { kind:'approveTheatre', id:same, consultant:'ST-2' });
    mutate(lab, 'fde', { kind:'scenario', scenario:'absence', id:'ST-2' });
    mutate(lab, 'scheduler', { kind:'applyTheatre', id:same }, 409);
    mutate(lab, 'scheduler', { kind:'dismissTheatre', id:same });
    assert.equal(lab.detail('session', id).requests[0].authorized, true);
    assert.equal(lab.detail('offer', same).status, 'dismissed');
    const opened = mutate(lab, 'scheduler', { kind:'offerTheatre', id, scope:'any' });
    const transfer = opened.result.offer;
    assert.ok(lab.detail('offer', transfer).consultants.some(member => member.id === 'ST-6'));
    assert.ok(!lab.detail('offer', transfer).consultants.some(member => member.id === 'ST-11'));
    const leave = { kind:'scenario', scenario:'leave', id:'ST-6', date:'2026-04-02', start:'08:00', end:'09:00', status:'confirmed' };
    mutate(lab, 'fde', leave);
    assert.ok(!lab.detail('offer', transfer).consultants.some(member => member.id === 'ST-6'));
    mutate(lab, 'manager', { kind:'approveTheatre', id:transfer, consultant:'ST-6' }, 409);
    mutate(lab, 'fde', { ...leave, enabled:false });
    const approved = mutate(lab, 'manager', { kind:'approveTheatre', id:transfer, consultant:'ST-6' });
    assert.ok(lab.detail('trace', approved.trace).related.includes(opened.trace));
    const applied = mutate(lab, 'scheduler', { kind:'applyTheatre', id:transfer });
    assert.equal(lab.detail('session', id).staff, 'ST-1');
    assert.equal(lab.detail('session', id).requests[0].status, 'superseded');
    assert.match(lab.exportSource('sessions').split('\r\n')[1], /"General Surgery","R-815"/);
    const imported = mutate(lab, 'fde', { kind:'run' });
    const session = lab.detail('session', id);
    assert.equal(lab.detail('offer', transfer).status, 'confirmed');
    assert.equal(session.specialty, 'General Surgery');
    assert.equal(session.staff, 'ST-6');
    assert.equal(session.allocationStatus, 'Taken - different surgeon/specialty');
    assert.equal(session.offer, undefined);
    assert.ok(session.suggested.length > 0 && session.suggested.every(path => path.consultant === 'ST-6'));
    assert.ok(!lab.capacity({ days:14 }).filter(cell => cell.key.startsWith('Orthopaedics/')).flatMap(cell => cell.sessions).some(row => row.id === id));
    const trace = lab.detail('trace', imported.trace);
    assert.ok(trace.related.includes(applied.trace));
    assert.ok(trace.events.some(event => event.title === '影響を受けた手術セッション' && event.detail.some(row => row.id === id && row.after.staff === 'ST-6')));
  } finally {
    lab.db.close();
  }
});

test('theatre tasks enforce assignment, hand off atomically and resolve against newly booked cases', () => {
  const lab = new Lab(':memory:');
  try {
    const session = 'L-001';
    const request = { kind:'createTheatreTask', id:session, type:'cases', assignee:'clinician', comment:'空き時間に追加の症例を確認' };
    mutate(lab, 'fde', { kind:'save', name:'Before tasks' });
    mutate(lab, 'observer', request, 403);
    mutate(lab, 'scheduler', { ...request, id:undefined }, 409);
    mutate(lab, 'scheduler', { ...request, type:{ toString:null, valueOf:null } }, 400);
    const created = mutate(lab, 'scheduler', request);
    const id = created.result.task;
    const update = { kind:'updateTheatreTask', id, comment:'患者は手術を希望' };
    mutate(lab, 'scheduler', { ...update, operation:'comment' }, 403);
    const commented = mutate(lab, 'clinician', { ...update, operation:'comment' });
    assert.equal(lab.detail('theatre-task', id).status, 'open');
    const followup = { type:'cases', assignee:'scheduler', comment:'適合する患者の枠を確定' };
    mutate(lab, 'clinician', { ...update, operation:'followup', followup:{ ...followup, comment:'' } }, 400);
    const handedOff = mutate(lab, 'clinician', { ...update, operation:'followup', followup });
    const next = handedOff.result.task;
    assert.equal(lab.detail('theatre-task', id).followup, next);
    assert.equal(lab.detail('theatre-task', next).parent, id);
    assert.ok(lab.detail('trace', handedOff.trace).related.includes(commented.trace));
    assert.deepEqual(lab.page('theatreActions', new URLSearchParams({filter:'assigned',role:'scheduler'})).rows.map(row => row.id), [next]);
    const resolve = { ...update, id:next, operation:'resolve' };
    mutate(lab, 'scheduler', resolve, 409);
    const path = lab.detail('session', session).suggested[0].id;
    mutate(lab, 'clinician', { kind:'review', id:path, session });
    const book = mutate(lab, 'scheduler', { kind:'book', id:path, session });
    const booking = lab.detail('session', session).bookings.find(row => row.pathway === path).id;
    const resolved = mutate(lab, 'scheduler', { ...resolve, booking });
    assert.ok(lab.detail('trace', resolved.trace).related.includes(book.trace));
    assert.equal(lab.detail('theatre-task', next).bookedPathway, path);
    assert.deepEqual(lab.detail('session', session).tasks.map(row => row.status), ['handedOff', 'resolved']);
    mutate(lab, 'scheduler', { ...resolve, booking }, 409);
    const manual = mutate(lab, 'manager', { ...request, type:'anaesthetist' }).result.task;
    mutate(lab, 'manager', { ...update, id:manual, operation:'dismiss' });
    assert.equal(lab.detail('theatre-task', manual).status, 'dismissed');
    const absence = { kind:'scenario', scenario:'anaesthetistAbsence', id:'AN-1' };
    assert.deepEqual(lab.detail('session', session).anaesthesia, { required:true, assigned:['AN-1'], covered:true });
    mutate(lab, 'manager', { ...request, id:'L-006', type:'anaesthetist' }, 409);
    assert.equal(lab.detail('session', 'L-006').anaesthesia.required, false);
    mutate(lab, 'fde', absence);
    assert.equal(lab.detail('session', session).availability, true);
    mutate(lab, 'fde', { kind:'run' });
    assert.equal(lab.detail('session', session).availability, false);
    const assess = lab.view.pathways.find(row => row.canonical && row.patient && row.weeks !== null && row.ready && row.status === 'waiting');
    assert.match(mutate(lab, 'manager', { kind:'function', id:assess.id, session }).result.problem, /麻酔担当/);
    const placement = mutate(lab, 'manager', { ...request, type:'anaesthetist' }).result.task;
    assert.deepEqual(lab.detail('theatre-task', placement).anaesthetists, ['AN-4']);
    const allocate = { ...update, id:placement, operation:'resolve', anaesthetist:'AN-4' };
    mutate(lab, 'scheduler', allocate, 403);
    mutate(lab, 'clinician', { ...allocate, anaesthetist:'AN-2' }, 409);
    mutate(lab, 'clinician', { ...allocate, anaesthetist:'AN-1' }, 409);
    const assigned = mutate(lab, 'clinician', allocate);
    assert.deepEqual(lab.detail('session', session).anaesthesia.assigned, ['AN-1']);
    assert.equal(lab.detail('theatre-task', placement).assignment.status, 'pending');
    assert.equal(lab.detail('theatre-task', placement).status, 'assignmentPending');
    mutate(lab, 'clinician', allocate, 409);
    const second = mutate(lab, 'manager', { ...request, type:'anaesthetist' }).result.task;
    mutate(lab, 'clinician', { ...allocate, id:second }, 409);
    const imported = mutate(lab, 'fde', { kind:'run' });
    assert.ok(lab.detail('trace', imported.trace).related.includes(assigned.trace));
    assert.equal(lab.detail('theatre-task', placement).assignment.status, 'confirmed');
    assert.equal(lab.detail('theatre-task', placement).status, 'resolved');
    assert.deepEqual(lab.detail('session', session).anaesthesia, { required:true, assigned:['AN-4'], covered:true });
    assert.equal(lab.detail('session', session).availability, true);
    mutate(lab, 'fde', { ...absence, enabled:false });
    mutate(lab, 'clinician', { ...allocate, id:second, anaesthetist:'AN-1' });
    mutate(lab, 'fde', absence);
    mutate(lab, 'fde', { kind:'run' });
    assert.equal(lab.detail('theatre-task', second).assignment.status, 'unavailable');
    assert.equal(lab.detail('theatre-task', second).status, 'open');
    assert.equal(lab.detail('session', session).availability, false);
    mutate(lab, 'clinician', { ...allocate, id:second });
    mutate(lab, 'fde', { kind:'run' });
    assert.equal(lab.detail('theatre-task', second).status, 'resolved');
    assert.equal(lab.detail('session', session).availability, true);
    mutate(lab, 'fde', { kind:'restore', id:'Before tasks' });
    assert.deepEqual(lab.detail('session', session).tasks, []);
    assert.equal(lab.detail('session', session).availability, true);
  } finally {
    lab.db.close();
  }
});

test('builds object and link types from datasets and audits invalid and restored keys', () => {
  const lab = new Lab(':memory:');
  try {
    const command = { kind:'createObjectType', apiName:'PathwayHistory', label:'経路履歴', source:'epr', key:'id', title:'id',
      properties:['id','row','priority','minutes'] };
    const query = new URLSearchParams({ q:'RTT-00007', limit:1 });
    mutate(lab, 'fde', { kind:'save', name:'Before types' });
    mutate(lab, 'scheduler', command, 403);
    const failed = mutate(lab, 'fde', command, 409);
    assert.equal(lab.summary().objectTypes.length, 0);
    assert.equal(lab.detail('trace', failed.trace).events.find(event => event.layer === 'dataset').detail.duplicates, 39);
    const registered = mutate(lab, 'fde', { ...command, key:'row' });
    assert.equal(registered.result.objects, 4239);
    assert.equal(lab.detail('trace', registered.trace).events.find(event => event.layer === 'ontology').detail.source, 'epr');
    mutate(lab, 'fde', { ...command, key:'row' }, 409);
    const results = lab.customObjects('PathwayHistory', null, query);
    assert.equal(results.total, 2);
    assert.equal(results.rows.length, 1);
    const old = lab.customObjects('PathwayHistory', 'RTT-00007-OLD', query);
    assert.equal(old.title, 'RTT-00007');
    assert.deepEqual(old.origin, { mode:'data', tab:'epr', id:'RTT-00007-OLD' });
    const edited = 'RTT-00116-OLD';
    mutate(lab, 'fde', { kind:'edit', table:'epr', id:edited, value:'P2' });
    assert.equal(lab.customObjects('PathwayHistory', edited, query).properties.priority, 'P4');
    const imported = mutate(lab, 'fde', { kind:'run' });
    assert.equal(lab.customObjects('PathwayHistory', edited, query).properties.priority, 'P2');
    assert.equal(lab.detail('trace', imported.trace).events.find(event => event.title === '登録した型の主キーを再評価').detail[0].indexed, 4239);
    mutate(lab, 'fde', { ...command, apiName:'CanonicalCase', source:'canonicalPathways', key:'sourceId', properties:['id','sourceId','priority'] });
    const link = { kind:'createLinkType', source:'PathwayHistory', target:'CanonicalCase', foreignKey:'id',
      forward:{ apiName:'currentPathway', label:'現在の経路' }, reverse:{ apiName:'sourceHistory', label:'履歴行' } };
    mutate(lab, 'clinician', link, 403);
    mutate(lab, 'fde', { ...link, foreignKey:'minutes' }, 400);
    const unmatched = mutate(lab, 'fde', { ...link, foreignKey:'priority' });
    assert.equal(unmatched.result.unmatched, 4239);
    const config = { label:'予約時期を確認', apiName:'deferBooking', source:'PathwayHistory', link:'currentPathway', rule:'availability',
      days:7, requireReady:true, roles:['scheduler'] };
    mutate(lab, 'scheduler', { kind:'saveActionType', config }, 403);
    const action = mutate(lab, 'fde', { kind:'saveActionType', config }).result;
    const submit = { kind:'executeActionType', id:old.id, actionType:action.id, version:action.version };
    const confirm = command => {
      const preview = lab.actionPreview(command.actionType, command.version, command.id);
      return { ...command, confirmedRevision:preview.revision, target:preview.target?.id };
    };
    assert.equal(lab.actionPreview(submit.actionType, submit.version, submit.id).target, null);
    mutate(lab, 'scheduler', confirm(submit), 409);
    const navigate = (type, id, side) => lab.customObjects(type, id, query).links.find(group => group.apiName === side);
    assert.equal(navigate('PathwayHistory', old.id, 'currentPathway').objects.length, 0);
    mutate(lab, 'fde', link, 409);
    const updatedLink = mutate(lab, 'fde', { ...link, kind:'updateLinkType', original:{ source:'PathwayHistory', apiName:'currentPathway' } });
    assert.deepEqual(updatedLink.result, { sourceRows:4239, linked:4239, unmatched:0, valid:true });
    const change = lab.detail('trace', updatedLink.trace).events.find(event => event.title === 'Link Typeを更新').detail;
    assert.equal(change.before.foreignKey, 'priority');
    assert.equal(change.after.foreignKey, 'id');
    assert.deepEqual(navigate('PathwayHistory', old.id, 'currentPathway').objects, [{ type:'CanonicalCase', id:'RTT-00007', title:'RTT-00007' }]);
    assert.deepEqual(navigate('CanonicalCase', 'RTT-00007', 'sourceHistory').objects.map(ref => ref.id), ['RTT-00007', 'RTT-00007-OLD']);
    const shared = { kind:'createInterface', apiName:'TrackedCase', label:'追跡できる経路', properties:[
      { apiName:'reference', type:'string', required:true }, { apiName:'duration', type:'number', required:false },
    ] };
    mutate(lab, 'scheduler', shared, 403);
    mutate(lab, 'fde', { ...shared, properties:[...shared.properties, shared.properties[0]] }, 400);
    const created = mutate(lab, 'fde', shared);
    mutate(lab, 'fde', { ...command, apiName:shared.apiName, key:'row' }, 409);
    const mapping = { kind:'mapInterface', apiName:shared.apiName, base:created.trace,
      objectType:'PathwayHistory', mapping:{ reference:'id', duration:'minutes' } };
    mutate(lab, 'observer', mapping, 403);
    mutate(lab, 'fde', { ...mapping, mapping:{ reference:'minutes' } }, 400);
    mutate(lab, 'fde', { ...mapping, mapping:{ duration:'minutes' } }, 400);
    const mapped = mutate(lab, 'fde', mapping);
    const mapCurrent = { ...mapping, base:mapped.trace, objectType:'CanonicalCase', mapping:{ reference:'sourceId' } };
    mutate(lab, 'fde', { kind:'design', key:'dedupe', value:false });
    assert.match(mutate(lab, 'fde', mapCurrent, 409).error, /主キーを一意にできません/);
    assert.equal(lab.summary().interfaces[0].implementations.length, 1);
    mutate(lab, 'fde', { kind:'design', key:'dedupe', value:true });
    const mappedCurrent = mutate(lab, 'fde', mapCurrent);
    assert.match(mutate(lab, 'fde', { ...mapping, base:mapped.trace, mapping:{ reference:'priority' } }, 409).error, /設定を開き直して/);
    assert.equal(lab.summary().interfaces[0].trace, mappedCurrent.trace);
    const crossType = lab.sharedObjects(shared.apiName, null, new URLSearchParams({ q:'RTT-00007', limit:30 }));
    assert.equal(crossType.total, 3);
    assert.ok(crossType.rows.every(row => row.properties.reference === 'RTT-00007'));
    assert.equal(new Set(crossType.rows.map(row => row.id)).size, 3);
    assert.equal(lab.sharedObjects(shared.apiName, 'CanonicalCase/RTT-00007', query).properties.duration, null);
    assert.ok(lab.sharedObjects(shared.apiName, 'PathwayHistory/RTT-00007-OLD', query).properties.duration > 0);
    const workshop = { name:'経路の横断検索', source:'interface:TrackedCase', filter:'all',
      layout:'split', detail:true, metric:true, action:'none' };
    mutate(lab, 'fde', { kind:'workshopDraft', config:{ ...workshop, action:action.id } }, 400);
    const sharedDraft = mutate(lab, 'fde', { kind:'workshopDraft', config:workshop }).result;
    mutate(lab, 'fde', { kind:'workshopPublish', id:sharedDraft.id, baseDraft:sharedDraft.draftRevision });
    const invalidated = mutate(lab, 'fde', { kind:'design', key:'dedupe', value:false });
    assert.equal(lab.customObjects('CanonicalCase', null, query).status, 409);
    assert.equal(lab.sharedObjects(shared.apiName, null, query).status, 409);
    assert.ok(lab.detail('trace', invalidated.trace).events.find(event => event.title === 'Interfaceの実装と索引を検証').detail.invalid.includes('CanonicalCase'));
    const typeCheck = lab.detail('trace', invalidated.trace).events.find(event => event.title === '登録した型の主キーを再評価')
      .detail.find(type => type.apiName === 'CanonicalCase');
    assert.equal(typeCheck.duplicates, 39);
    assert.equal(typeCheck.indexed, 0);
    assert.equal(navigate('PathwayHistory', old.id, 'currentPathway').valid, false);
    mutate(lab, 'fde', { kind:'design', key:'dedupe', value:true });
    const rerun = mutate(lab, 'fde', { kind:'run' });
    const checks = lab.detail('trace', rerun.trace).events.find(event => event.title === '登録した型の外部キーを照合').detail;
    assert.deepEqual(checks.map(check => check.linked), [4239]);
    assert.equal(navigate('PathwayHistory', old.id, 'currentPathway').valid, true);
    assert.equal(lab.customObjects('CanonicalCase', null, query).total, 1);
    assert.equal(lab.sharedObjects(shared.apiName, null, query).total, 3);
    assert.ok(lab.detail('trace', mapped.trace).events.some(event => event.detail.after?.mapping?.duration === 'minutes'));
    const notReady = lab.view.pathways.find(path => path.canonical && path.status === 'waiting' && !path.ready);
    mutate(lab, 'scheduler', confirm({ ...submit, id:notReady.sourceRow }), 409);
    mutate(lab, 'clinician', submit, 403);
    const newAction = mutate(lab, 'fde', { kind:'saveActionType', id:action.id, baseVersion:action.version, config:{ ...config, days:14 } }).result;
    mutate(lab, 'scheduler', submit, 409);
    const editedAction = { ...submit, version:newAction.version };
    const previousTarget = confirm(editedAction);
    mutate(lab, 'fde', { ...link, kind:'updateLinkType', foreignKey:'priority', original:{ source:'PathwayHistory', apiName:'currentPathway' } });
    const changed = mutate(lab, 'scheduler', previousTarget, 409);
    assert.match(changed.error, /確認後に状態が変わりました/);
    mutate(lab, 'fde', { ...link, kind:'updateLinkType', original:{ source:'PathwayHistory', apiName:'currentPathway' } });
    const currentTarget = confirm(editedAction);
    mutate(lab, 'scheduler', { ...currentTarget, target:'RTT-00002' }, 409);
    const draft = mutate(lab, 'fde', { kind:'workshopDraft', config:{ name:'経路履歴', source:'type:PathwayHistory', filter:'all',
      layout:'split', detail:true, metric:true, action:action.id } }).result;
    const publication = mutate(lab, 'fde', { kind:'workshopPublish', id:draft.id, baseDraft:draft.draftRevision });
    mutate(lab, 'fde', { kind:'saveActionType', id:action.id, baseVersion:newAction.version,
      config:{ ...config, source:'pathways', link:null } }, 409);
    const scheduled = mutate(lab, 'scheduler', confirm({ ...editedAction, workshop:{ id:draft.id, revision:publication.result.revision } }));
    const entry = lab.state.writeback.find(row => row.id === scheduled.result.writeback);
    assert.equal(entry.pathway, 'RTT-00007');
    assert.equal(entry.sourceRow, 'RTT-00007');
    assert.equal(entry.changes.choiceAfter, lab.state.clock + 14);
    assert.ok(lab.detail('trace', scheduled.trace).related.includes(newAction.version));
    assert.ok(lab.detail('trace', scheduled.trace).related.includes(publication.trace));
    const applied = mutate(lab, 'quality', { kind:'apply', id:entry.id });
    assert.ok(lab.detail('trace', applied.trace).related.includes(scheduled.trace));
    assert.equal(lab.detail('pathway', entry.pathway).status, 'waiting');
    mutate(lab, 'fde', { kind:'run' });
    assert.equal(lab.state.writeback.find(row => row.id === entry.id).status, 'confirmed');
    assert.equal(lab.detail('pathway', entry.pathway).status, 'deferred');
    const review = mutate(lab, 'fde', { kind:'saveActionType', config:{ label:'枠なしレビュー', apiName:'queueClinicalReview',
      source:'pathways', rule:'review', roles:['clinician','scheduler'] } }).result;
    const reviewCommand = { ...submit, id:'RTT-00004', actionType:review.id, version:review.version };
    mutate(lab, 'scheduler', confirm(reviewCommand), 403);
    const request = mutate(lab, 'clinician', confirm(reviewCommand)).result.request;
    assert.equal(lab.detail('request', request).session, null);
    assert.equal(lab.detail('request', request).pathway, reviewCommand.id);
    mutate(lab, 'fde', { kind:'restore', id:'Before types' });
    assert.deepEqual(lab.summary().linkTypes, []);
    assert.deepEqual(lab.summary().actionTypes, []);
    assert.deepEqual(lab.summary().interfaces, []);
    assert.equal(lab.sharedObjects(shared.apiName, null, query).status, 404);
    assert.equal(lab.customObjects('PathwayHistory', null, query).status, 404);
  } finally {
    lab.db.close();
  }
});

test('publishes Workshop drafts separately and runs the selected Object action through clinical authorization', () => {
  const lab = new Lab(':memory:');
  try {
    const base = { name:'予約相談', source:'pathways', filter:'waiting', layout:'split', detail:true, metric:true, action:'review' };
    mutate(lab, 'fde', { kind:'save', name:'Before Workshop' });
    mutate(lab, 'observer', { kind:'workshopDraft', config:base }, 403);
    mutate(lab, 'fde', { kind:'workshopDraft', config:{ ...base, source:'sessions', filter:'upcoming' } }, 400);
    const { id, draftRevision } = mutate(lab, 'fde', { kind:'workshopDraft', config:base }).result;
    const publish = { kind:'workshopPublish', id, baseDraft:draftRevision };
    const pathway = lab.detail('session', 'L-001').suggested[0].id;
    const review = { kind:'review', id:pathway, session:null, workshop:{ id, revision:draftRevision }, comment:'Workshopからの依頼' };
    assert.equal(lab.summary().workshopModules[0].published, null);
    mutate(lab, 'clinician', review, 409);
    mutate(lab, 'scheduler', publish, 403);
    mutate(lab, 'fde', publish);
    mutate(lab, 'fde', { kind:'save', name:'First Workshop release' });
    const updated = { ...base, name:'確認用', layout:'stack' };
    const amended = mutate(lab, 'fde', { kind:'workshopDraft', id, baseDraft:draftRevision, config:updated }).result.draftRevision;
    mutate(lab, 'fde', { kind:'workshopDraft', id, baseDraft:draftRevision, config:base }, 409);
    assert.equal(lab.summary().workshopModules[0].published.name, base.name);
    mutate(lab, 'scheduler', review, 403);
    const approval = mutate(lab, 'clinician', review);
    assert.equal(lab.detail('request', approval.result.request).comment, review.comment);
    assert.equal(lab.detail('trace', approval.trace).events.find(event => event.title === 'WorkshopのActionから起動').detail.id, id);
    mutate(lab, 'fde', publish, 409);
    const priorRelease = mutate(lab, 'fde', { ...publish, baseDraft:amended }).result;
    assert.equal(lab.summary().workshopModules[0].published.name, updated.name);
    mutate(lab, 'clinician', review, 409);
    mutate(lab, 'fde', { kind:'restore', id:'First Workshop release' });
    const replacement = mutate(lab, 'fde', { kind:'workshopDraft', id, baseDraft:draftRevision,
      config:{ ...base, name:'別の公開版' } }).result.draftRevision;
    const newRelease = mutate(lab, 'fde', { ...publish, baseDraft:replacement }).result;
    assert.equal(newRelease.version, priorRelease.version);
    assert.notEqual(newRelease.revision, priorRelease.revision);
    mutate(lab, 'fde', { kind:'workshopDraft', id, baseDraft:amended, config:base }, 409);
    const stale = mutate(lab, 'clinician', { ...review, workshop:{ id, revision:priorRelease.revision } }, 409);
    assert.match(stale.error, /公開版が変わった/);
    mutate(lab, 'clinician', { ...review, workshop:{ id, revision:newRelease.revision } });
    mutate(lab, 'fde', { kind:'restore', id:'Before Workshop' });
    assert.deepEqual(lab.summary().workshopModules, []);
  } finally {
    lab.db.close();
  }
});

test('Gemini structured tools validate candidates, trace calls, and leave approval to roles', async () => {
  const lab = new Lab(':memory:');
  try {
    const id = 'L-001';
    const pathway = lab.detail('session', id).suggested[0].id;
    const input = { revision: lab.revision, id, task:'recommend' };
    let round = 0;
    let contextCalls = 0;
    let recommendations = 0;
    const original = lab.schedulingContext.bind(lab);
    lab.schedulingContext = id => {
      contextCalls++;
      const context = original(id);
      return { session:context.session, recommend:() => { recommendations++; return context.recommend(); } };
    };
    const mock = async request => {
      round++;
      const declarations = request.config.tools?.[0].functionDeclarations;
      if (round === 1) assert.deepEqual(declarations.map(tool => tool.name), ['read_session','run_scheduling_function']);
      if (round === 2) assert.deepEqual(declarations.map(tool => tool.name), ['run_scheduling_function']);
      if (round === 3) {
        assert.equal(request.contents.at(-1).parts[0].functionResponse.response.candidates[0].id, pathway);
        assert.deepEqual(declarations.map(tool => tool.name), ['propose_clinical_review']);
        assert.equal(declarations[0].parameters.properties.pathway.enum[0], pathway);
      }
      if (round === 4) {
        assert.equal(declarations, undefined);
        return { text:'合成データに基づく候補です。' };
      }
      const calls = [[{ name:'read_session' }],[{ name:'run_scheduling_function' }],
        [{ name:'propose_clinical_review', args:{ pathway } }]][round - 1];
      return { functionCalls:calls, candidates:[{ content:{ role:'model', parts:calls.map(functionCall => ({ functionCall })) } }] };
    };
    assert.equal((await assist(lab, 'observer', input, mock)).status, 403);
    assert.equal(round, 0);
    assert.equal(contextCalls, 0);
    const beforeReset = await assist(lab, 'scheduler', input, mock);
    assert.equal(beforeReset.status, 200);
    assert.equal(recommendations, 1);
    mutate(lab, 'fde', { kind:'reset' });
    mutate(lab, 'clinician', beforeReset.proposal, 409);
    round = 0;
    const response = await assist(lab, 'scheduler', { ...input, revision:lab.revision }, mock);
    assert.equal(response.status, 200);
    assert.equal(response.proposal.kind, 'review');
    assert.equal(response.proposal.aiTrace, response.trace);
    assert.equal(lab.state.requests.length, 0);
    const events = lab.detail('trace', response.trace).events;
    assert.equal(events.find(event => event.layer === 'action').detail.candidate.id, pathway);
    assert.equal(events.find(event => event.detail.name === 'run_scheduling_function').detail.evidence.pathwayIds[0], pathway);
    mutate(lab,'scheduler',response.proposal,403);
    mutate(lab,'clinician',{ ...response.proposal, aiTrace:'missing' },409);
    const approval = mutate(lab,'clinician',response.proposal);
    assert.ok(lab.detail('trace', approval.trace).related.includes(response.trace));
    mutate(lab,'scheduler',{ kind:'declineRequest', id:approval.result.request, reason:'条件の確認が必要' });
    mutate(lab,'clinician',response.proposal,409);
    round = 0;
    const fresh = await assist(lab,'scheduler',{ ...input, revision:lab.revision },mock);
    mutate(lab,'clinician',fresh.proposal);
    mutate(lab,'scheduler',{ ...fresh.proposal, kind:'book' });
    assert.equal(lab.detail('pathway', pathway).status, 'booked');
    assert.equal(recommendations, 3);
    const call = { name:'read_session' };
    const explain = await assist(lab, 'scheduler', { id, revision:lab.revision, task:'explain' }, async request => {
      if (!request.config.tools) return { text:'セッションの状態です。' };
      assert.deepEqual(request.config.tools[0].functionDeclarations.map(tool => tool.name), ['read_session']);
      return { functionCalls:[call], candidates:[{ content:{ role:'model', parts:[{ functionCall:call }] } }] };
    });
    assert.equal(explain.status, 200);
    assert.equal(recommendations, 3);
  } finally {
    lab.db.close();
  }
});
