import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { bookingRequestReasons, dateAt, demoAnaesthetists, initialDesign, initialState, roleLabels, sources } from './data.js';
import { interfaceMapping, interfaceResult, interfaceShape } from './interfaces.js';
import { builtInTypes, ontologyColumns, ontologyIndex, ontologyLink, ontologyObject, ontologyRows, ontologySources } from './ontology.js';
import { bookingIssue, bookingPathIssue, build, compare, constraint, currentRows, metrics, suggest } from './pipeline.js';
import { reservedAnaesthetists } from './roster.js';
import { activeOffer, canOffer, offerConsultants, theatreTaskAssignees, theatreTaskTypes, transferredSession } from './theatre.js';

export const grants = {
  run: ['fde'], design: ['fde'], edit: ['fde', 'quality'], scenario: ['fde', 'manager'],
  advance: ['fde', 'manager'], save: ['fde', 'ds', 'manager'], restore: ['fde', 'manager'], reset: ['fde'],
  alert: ['clinician', 'quality'], requestChange: ['clinician', 'scheduler'], apply: ['quality'], review: ['clinician'], book: ['scheduler'],
  declineRequest: ['scheduler'],
  theatreReview: ['scheduler', 'manager'], offerTheatre: ['scheduler', 'manager'], approveTheatre: ['manager'],
  createTheatreTask: ['scheduler', 'manager'], updateTheatreTask: theatreTaskAssignees,
  applyTheatre: ['scheduler', 'manager'], dismissTheatre: ['scheduler', 'manager'], cancel: ['scheduler', 'manager'], complete: ['manager'],
  set: ['fde', 'ds', 'scheduler', 'quality', 'manager', 'clinician'], project: ['fde'],
  function: ['fde', 'ds', 'scheduler', 'quality', 'manager', 'clinician', 'observer'],
  decision: ['ds', 'fde'], createObjectType: ['fde'], createLinkType: ['fde'], updateLinkType: ['fde'],
  createInterface: ['fde'], mapInterface: ['fde'],
  saveActionType: ['fde'], executeActionType: ['clinician', 'scheduler'],
  workshopDraft: ['fde'], workshopPublish: ['fde'],
  ai: ['fde', 'ds', 'scheduler', 'clinician', 'quality', 'manager'],
};
const designOptions = {
  identity: ['crosswalk', 'direct'], dedupe: [true, false], ranking: ['priority', 'wait'],
  allowSchedulerReview: [true, false], automation: [true, false], linkReadiness: [true, false],
  freshness: [8, 24, 72], lateThreshold: [18, 26, 52],
};
function canReview(role, design) {
  return grants.review.includes(role) || role === 'scheduler' && design.allowSchedulerReview;
}
function activeReview(request, path, design) {
  return request.status === 'reviewed' && path && (!request.sourceRow || request.sourceRow === path.sourceRow) &&
    (!request.consultant || request.consultant === path.consultant) && canReview(request.reviewedBy, design);
}
function queueWriteback(state, path, kind, changes, role, emit, trace) {
  requireRule(!state.writeback.some(r => r.pathway === path.sourceId && ['requested', 'applied'].includes(r.status)),
    '同一の経路に処理中の申請があります');
  const id = randomUUID();
  state.writeback.push({ id, pathway: path.sourceId, sourceRow: path.sourceRow,
    status:'requested', kind, changes, requester:role, trace });
  emit('writeback', 'Change Logへ変更を申請', { id, pathway:path.sourceId, kind, changes });
  return id;
}
function requestedFields(entry) {
  return entry.changes ?? (entry.kind === 'remove' ? { status:'removed' } : { priority:entry.priority });
}

function actionSource(state, source, link) {
  const type = state.objectTypes?.find(item => item.apiName === source);
  const relationship = link ? state.linkTypes?.find(item => item.source === source && item.forward.apiName === link) : null;
  const target = relationship ? state.objectTypes.find(item => item.apiName === relationship.target) : type;
  return target?.source === 'canonicalPathways' && (!link || relationship) ? { type, target, relationship } : null;
}

function actionTarget(state, view, definition, id) {
  if (definition.source === 'pathways') return view.pathways.find(path => path.id === id);
  const source = actionSource(state, definition.source, definition.link);
  if (!source) return null;
  const index = ontologyIndex(view.pathways, source.target.key);
  if (index.missing || index.duplicates) return null;
  if (!source.relationship) return index.index.get(id);
  const match = ontologyLink(state, view, source.relationship, { type:source.type.apiName, id }).groups[0];
  return match?.valid && match.objects.length === 1 ? index.index.get(match.objects[0].id) : null;
}

function traceWorkshopAction(state, targetStatus, reference, action, source, id, emit) {
  const module = state.workshopModules?.find(item => item.id === reference?.id);
  const published = module?.published;
  requireRule(published?.action === action && published.source === source && module.publishedRevision != null &&
    module.publishedRevision === reference.revision && (published.filter === 'all' || published.filter === targetStatus),
  '公開版が変わったか、経路が現在の Object Set に含まれていません');
  emit('operations', 'WorkshopのActionから起動', { id:module.id, name:published.name, version:module.version,
    revision:module.publishedRevision, object:id, sourceTrace:module.publicationTrace });
}

function newTheatreTask(state, session, command, role, trace, parent) {
  const { type, assignee, comment } = command;
  requireRule(typeof type === 'string' && Object.hasOwn(theatreTaskTypes, type) && theatreTaskAssignees.includes(assignee),
    '課題の種類と担当を選択してください', 400);
  requireRule(type !== 'anaesthetist' || state.raw.sessions.find(row => row.id === session)?.anaesthetist_required !== false,
    '麻酔担当が不要と記録された手術枠には配置できません');
  requireRule(typeof comment === 'string' && comment.length <= 500 && comment.trim(), '依頼内容を500文字以内で入力してください', 400);
  const task = { id:randomUUID(), session, type, assignee, status:'open', initiatedOn:dateAt(state.clock), lastTrace:trace,
    history:[{ role, operation:'create', date:dateAt(state.clock), comment:comment.trim(), trace }] };
  if (parent) task.parent = parent;
  if (type === 'cases') task.priorBookings = state.bookings.filter(row => row.session === session).map(row => row.id);
  (state.theatreTasks ??= []).push(task);
  return task;
}

function addedBookings(state, task) {
  return state.bookings.filter(row => row.session === task.session && ['booked', 'completed'].includes(row.status) && !task.priorBookings.includes(row.id));
}
export const layers = {
  world: '現場', legacy: 'EPR / Roster', connection: 'Data Connection', pipeline: 'Pipeline', dataset: 'Datasets',
  ontology: 'Ontology', function: 'Functions', permission: 'Permissions', action: 'Actions',
  operations: 'Workshop / CCS', ai: 'AIP', writeback: 'Writeback', governance: 'Audit', outcomes: 'KPI',
};

class LabError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}

export function requireRule(condition, message, status) {
  if (!condition) throw new LabError(message, status);
}

function seededState(seed, size) {
  const state = initialState(seed, size);
  const base = build(state);
  const used = new Set();
  for (const session of base.sessions.slice(1, 232)) {
    const count = (session.day + Number(session.id.slice(2))) % 5;
    const offered = suggest(base.pathways.filter(path => !used.has(path.sourceId)), session, state).slice(0, count);
    for (const [i, path] of offered.entries()) {
      used.add(path.sourceId);
      state.bookings.push({ id: 'BASE-' + session.id + '-' + (i + 1), pathway: path.sourceId, patient: path.patient,
        session: session.id, minutes: path.minutes, overnight: path.overnight, status: 'booked', actor: 'synthetic' });
    }
  }
  return state;
}

function rowPatch(state, command) {
  const table = command.table;
  requireRule(['epr', 'preop', 'staff', 'anaesthetists', 'theatres', 'beds'].includes(table), '更新可能なソースを指定してください', 400);
  const row = state.raw[table]?.find(r => (r.row ?? r.id) === command.id);
  requireRule(row, 'ソース行が見つかりません', 404);
  const before = { ...row };
  switch (table) {
    case 'epr':
      requireRule(['P2', 'P3', 'P4'].includes(command.value), '優先度は P2 / P3 / P4 です', 400);
      row.priority = command.value;
      row.updated = state.clock * 1440;
      break;
    case 'preop':
      requireRule(typeof command.value === 'boolean', 'Pre-opの完了状態を指定してください', 400);
      row.ready = command.value;
      row.updated = state.clock * 1440;
      break;
    case 'staff':
    case 'anaesthetists':
    case 'theatres':
      requireRule(typeof command.value === 'boolean', '利用可否を指定してください', 400);
      row[table === 'theatres' ? 'working' : 'available'] = command.value;
      break;
    case 'beds':
      requireRule(Number.isInteger(command.value) && command.value >= 0 && command.value <= 12, '病床数は0〜12です', 400);
      row.capacity = command.value;
      break;
  }
  return { before, after: { ...row } };
}

function traceRegisteredOntology(state, view, emit) {
  const results = (state.objectTypes ?? []).map(({ apiName, source, key }) => {
    const rows = ontologyRows(state, view, source);
    const { index, missing, duplicates } = ontologyIndex(rows, key);
    return { apiName, source, key, count:rows.length, indexed:missing || duplicates ? 0 : index.size, missing, duplicates };
  });
  if (results.length) emit('ontology', '登録した型の主キーを再評価', results);
  if (state.linkTypes?.length) emit('ontology', '登録した型の外部キーを照合', state.linkTypes.map(link => ({
    ...link, ...ontologyLink(state, view, link).stats,
  })));
  for (const definition of state.interfaces ?? []) {
    const { invalid, total } = interfaceResult(state, view, definition, { limit:0 });
    emit('ontology', 'Interfaceの実装と索引を検証', { apiName:definition.apiName, invalid, total, sourceTrace:definition.trace });
  }
}

function anaesthetistOptions(state, session) {
  if (!session || session.anaesthetist_required === false || session.day < state.clock || session.day > state.clock + 84) return [];
  if (state.theatreTasks?.some(task => task.session === session.id && task.assignment?.status === 'pending')) return [];
  const reserved = reservedAnaesthetists(session, state.raw.sessions);
  return (state.raw.anaesthetists ?? []).filter(member => member.available && !reserved.has(member.id));
}

function sync(state, emit, role, traceId) {
  const prior = state.feed?.clock;
  state.feed = { clock: state.clock, raw: structuredClone(state.raw) };
  emit('connection', 'ソーススナップショット取込', { before: prior ?? null, after: state.feed.clock });
  for (const pending of state.pending) emit('connection', '前の更新をこの取込へ反映', { sourceTrace: pending });
  state.pending = [];
  const current = currentRows(state.feed.raw.epr);
  for (const entry of state.writeback.filter(item => ['requested', 'applied'].includes(item.status))) {
    const row = current.get(entry.pathway);
    const sameRow = row && (!entry.sourceRow || row.row === entry.sourceRow);
    const before = entry.status;
    if (sameRow && before === 'requested') continue;
    const matched = sameRow && Object.entries(requestedFields(entry)).every(([field, value]) => row[field] === value);
    entry.status = matched ? 'confirmed' : 'obsolete';
    if (!matched) entry.reason = sameRow ? 'EPRの現行値が申請内容と一致しません' : 'EPRの現行行が変わりました';
    emit('writeback', matched ? 'EPRの再取込で変更を照合' : 'EPRの再取込で申請を無効化',
      { id:entry.id, before, after:entry.status, originalRow:entry.sourceRow, currentRow:row?.row, reason:entry.reason, sourceTrace:entry.trace });
  }
  for (const offer of (state.offers ?? []).filter(item => item.status === 'applied')) {
    const row = state.feed.raw.sessions.find(item => item.id === offer.session);
    if (!row || row.rosterKey !== offer.assignee.rosterKey || row.specialty !== offer.assignee.specialty || row.status !== transferredSession) continue;
    offer.status = 'confirmed';
    offer.confirmedOn = dateAt(state.clock);
    emit('writeback', '手術台帳から振替の反映を照合', { id:offer.id, session:offer.session, before:'applied', after:'confirmed', sourceTrace:offer.lastTrace });
  }
  const view = build(state);
  for (const task of (state.theatreTasks ?? []).filter(row => row.assignment?.status === 'pending' ||
    row.status === 'resolved' && row.assignment?.status === 'unavailable')) {
    const { id, status, trace } = task.assignment;
    const coverage = view.sessions.find(row => row.id === task.session)?.anaesthesia;
    const confirmed = coverage?.covered && coverage.assigned.includes(id);
    task.assignment.status = confirmed ? 'confirmed' : 'unavailable';
    task.status = confirmed ? 'resolved' : 'open';
    task.lastTrace = traceId;
    const operation = confirmed ? 'confirmAssignment' : 'retryAssignment';
    task.history.push({ role, operation, date:dateAt(state.clock), comment:confirmed ? '手術台帳で配置を確認' : '勤務を再確認して配置し直してください', trace:traceId });
    emit('writeback', '再取込で麻酔担当の配置を照合', { id:task.id, session:task.session, anaesthetist:id, before:status,
      after:task.assignment.status, taskStatus:task.status, sourceTrace:trace });
  }
  emit('pipeline', '行の選択・ID照合・評価期限と勤務の照合', {
    input: state.feed.raw.epr.length, staffLeave:state.feed.raw.staffLeave?.length ?? 0,
    anaesthetists:state.feed.raw.anaesthetists?.length ?? 0, design: state.design });
  emit('dataset', '正規化済みデータセット更新', view.counts);
  emit('ontology', 'Object と Link の再構築', { pathways: view.pathways.length, sessions: view.sessions.length, alerts: view.alerts.length });
  traceRegisteredOntology(state, view, emit);
  return view;
}

function scenario(state, command, emit) {
  const { scenario: type, id } = command;
  const value = command.enabled !== false;
  state.scenarios ??= {};
  const key = type + '/' + (id ?? '');
  const active = Object.hasOwn(state.scenarios, key);
  if (type === 'anaesthesiaRoster') {
    requireRule(!state.raw.anaesthetists?.length, '麻酔担当のロスターは登録済みです');
    state.raw.anaesthetists = demoAnaesthetists();
    emit('legacy', '合成の麻酔ロスターを登録', { before:0, after:state.raw.anaesthetists.length });
    return;
  }
  if (type === 'leave') {
    const { date, start, end, status } = command;
    requireRule(state.raw.staff.some(member => member.id === id), 'スタッフを指定してください', 404);
    const time = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
    requireRule(typeof date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) &&
      Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date &&
      typeof start === 'string' && typeof end === 'string' && time.test(start) && time.test(end) && start < end &&
      ['requested', 'confirmed'].includes(status), '有効な日付・開始終了時刻・休暇の状態を指定してください', 400);
    state.raw.staffLeave ??= [];
    const leaveId = ['LEAVE', id, date, start, end].join('_');
    const before = state.raw.staffLeave.find(row => row.id === leaveId) ?? null;
    const after = value ? { id:leaveId, care_professional_id:id, date_of_leave:date, leave_start_time:date + 'T' + start,
      leave_end_time:date + 'T' + end, leave_state:status, notes:'Lab scenario' } : null;
    state.raw.staffLeave = state.raw.staffLeave.filter(row => row.id !== leaveId);
    if (after) state.raw.staffLeave.push(after);
    emit('legacy', '職員の休暇台帳 · 次の取込待ち', { before, after });
    return;
  }
  if (type === 'delay') {
    const before = state.design.automation;
    if (value && !active) state.scenarios[key] = before;
    if (!value && !active) return;
    state.design.automation = value ? false : state.scenarios[key];
    if (!value) delete state.scenarios[key];
    emit('connection', '定期取込切替', { before, after: state.design.automation });
    return;
  }
  if (type === 'surge') {
    const before = state.raw.epr.length;
    if (value) {
      requireRule(!state.raw.epr.some(r => r.id.startsWith('SURGE-')), '需要波をすでに追加しました');
      const rows = state.raw.epr.filter(r => r.status === 'waiting' && !r.row.endsWith('-OLD')).slice(0, 180);
      for (const [i, row] of rows.entries()) {
        const id = 'SURGE-' + i;
        const mrn = 'MRN-' + id;
        const preopId = 'POA-' + id;
        state.raw.patients.push({ id: 'P-' + id, mrn, preopId });
        state.raw.epr.push({ ...row, id, row: id, patient: mrn, referred: dateAt(state.clock), updated: state.clock * 1440,
          possibleCompleted: false, choiceAfter: state.clock });
        state.raw.preop.push({ row: 'CHECK-' + id, pathway: id, patient: preopId, ready: false,
          readyOn: state.clock + 3 + i % 14, updated: state.clock * 1440 });
      }
    } else {
      requireRule(!state.bookings.some(b => b.pathway.startsWith('SURGE-')) && !state.writeback.some(w => w.pathway.startsWith('SURGE-')),
        '処理履歴がある需要波は実験スナップショットから復元してください');
      state.raw.epr = state.raw.epr.filter(r => !r.id.startsWith('SURGE-'));
      state.raw.preop = state.raw.preop.filter(r => !r.pathway.startsWith('SURGE-'));
      state.raw.patients = state.raw.patients.filter(r => !r.id.startsWith('P-SURGE-'));
    }
    emit('legacy', '需要波 · EPR入力行数', { before, after: state.raw.epr.length });
    return;
  }
  if (type === 'mismatch') {
    const row = state.raw.preop.find(r => r.row === id);
    const epr = row && state.raw.epr.find(r => r.id === row.pathway);
    const patient = epr && state.raw.patients.find(p => p.mrn === epr.patient);
    requireRule(patient, '照合元があるPre-op行を指定してください', 404);
    if (!value && !active) return;
    const before = { ...row };
    if (value && !active) state.scenarios[key] = row.patient;
    row.patient = value ? 'MISMATCH-' + row.row : state.scenarios[key];
    if (!value) delete state.scenarios[key];
    row.updated = state.clock * 1440;
    emit('legacy', 'Pre-opの患者キー', { id, before, after: { ...row } });
    return;
  }
  requireRule(['absence', 'anaesthetistAbsence', 'failure', 'beds'].includes(type), 'シナリオを指定してください', 400);
  if (!value && !active) return;
  const table = { absence:'staff', anaesthetistAbsence:'anaesthetists', failure:'theatres', beds:'beds' }[type];
  const field = { absence:'available', anaesthetistAbsence:'available', failure:'working', beds:'capacity' }[type];
  const change = rowPatch(state, { table, id, value: value ? (type === 'beds' ? 0 : false) : state.scenarios[key] });
  if (value && !active) state.scenarios[key] = change.before[field];
  if (!value) delete state.scenarios[key];
  emit('legacy', '現場条件をソースに記録', change);
}

function applyCommand(state, view, command, role, emit, repository, traceId, output) {
  const { kind, id } = command;
  const path = view.pathways.find(p => p.id === id);
  const session = view.sessions.find(s => s.id === command.session || s.id === id);
  switch (kind) {
    case 'run':
      return sync(state, emit, role, traceId);
    case 'design': {
      const { key, value } = command;
      const label = ['patientLabel', 'pathwayLabel'].includes(key);
      requireRule(label ? typeof value === 'string' && value.trim().length > 0 && value.length <= 40 : designOptions[key]?.includes(value),
        '設計値が無効です', 400);
      emit('ontology', '設計変更', { key, before: state.design[key], after: value });
      state.design[key] = label ? value.trim() : value;
      if (key === 'allowSchedulerReview' && !value) {
        const invalidated = state.requests.filter(r => r.status === 'reviewed' && r.reviewedBy === 'scheduler');
        for (const request of invalidated) request.status = 'superseded';
        if (invalidated.length) emit('permission', '旧ロールの未処理レビューを無効化', { requests: invalidated.map(r => r.id) });
      }
      break;
    }
    case 'edit':
      emit('legacy', 'ソース行更新 · 次の取込待ち', rowPatch(state, command));
      state.pending.push(traceId);
      break;
    case 'scenario':
      emit('world', '実験シナリオ', { scenario: command.scenario, enabled: command.enabled !== false, id });
      scenario(state, command, emit);
      state.pending.push(traceId);
      break;
    case 'advance': {
      requireRule([1, 7, 14].includes(command.days), '進める日数が無効です', 400);
      const before = state.clock;
      state.clock += command.days;
      emit('world', 'シミュレーション時刻を進行', { before: dateAt(before), after: dateAt(state.clock) });
      for (const check of state.raw.preop) {
        if (check.readyOn <= state.clock && !check.ready) {
          check.ready = true;
          check.updated = state.clock * 1440;
        } else if (check.ready && !check.patient.startsWith('MISMATCH-') &&
           (check.readyOn !== undefined || (state.clock + Number(check.row.slice(6))) % 13 !== 0)) {
          check.updated = state.clock * 1440 - 30;
        }
      }
      if (state.design.automation) {
        for (const session of state.raw.sessions) {
          for (const week of [6, 4, 2]) {
            const due = session.day - week * 7;
            if (due < before || due >= state.clock || state.review[session.id]?.[week] ||
              state.reminders.some(r => r.session === session.id && r.week === week)) continue;
            state.reminders.push({ id: session.id + '-' + week, session: session.id, week, clock: state.clock, reason: week + '週レビューを未記録のまま期限通過' });
            emit('function', 'Automate · 未レビューの通知', { session: session.id, week, scheduled: dateAt(due) });
          }
        }
        return sync(state, emit, role, traceId);
      }
      emit('connection', '定期取込が停止中', { status: 'delayed', lastFeed: state.feed?.clock });
      break;
    }
    case 'alert': {
      requireRule(path && view.alerts.some(a => a.pathway === id), '有効なアラートを指定してください', 404);
      requireRule(['note', 'remove', 'priority'].includes(command.outcome), '検証結果を指定してください', 400);
      requireRule(command.outcome !== 'priority' || ['P2', 'P3', 'P4'].includes(command.priority), '申請する優先度が必要です', 400);
      if (command.outcome === 'remove') {
        requireRule(!state.bookings.some(b => b.pathway === path.sourceId && ['booked', 'completed'].includes(b.status)), '有効な予約がある経路は削除申請できません');
      }
      state.notes[path.sourceId] = { outcome: command.outcome, sourceRow: path.sourceRow, reasons: path.reasons };
      if (command.outcome !== 'note') {
        queueWriteback(state, path, command.outcome, command.outcome === 'remove' ? { status:'removed' } : { priority:command.priority }, role, emit, traceId);
      } else {
        emit('operations', 'Elective Alerts · 検証を記録', { pathway:path.sourceId, outcome:command.outcome });
      }
      break;
    }
    case 'requestChange': {
      requireRule(path?.canonical && ['waiting','deferred'].includes(path.status), '現行の待機経路を選んでください');
      let writeback;
      if (command.change === 'availability') {
        requireRule([0, 7, 14, 28].includes(command.days), '患者が予約可能になる日を指定してください', 400);
        writeback = queueWriteback(state, path, 'availability', { choiceAfter:state.clock + command.days,
          status:command.days ? 'deferred' : 'waiting' }, role, emit, traceId);
      } else {
        const member = state.raw.staff.find(person => person.id === command.consultant && person.specialty.toLowerCase() === path.specialty);
        requireRule(command.change === 'consultant' && member && member.id !== path.consultant, '同じ診療科の別の担当医を指定してください', 400);
        writeback = queueWriteback(state, path, 'consultant', { consultant:member.id }, role, emit, traceId);
      }
      output.result = { writeback };
      break;
    }
    case 'apply': {
      const entry = state.writeback.find(r => r.id === id);
      requireRule(entry?.status === 'requested', '未適用の申請を指定してください');
      if (entry.kind === 'remove') {
        requireRule(!state.bookings.some(b => b.pathway === entry.pathway && ['booked', 'completed'].includes(b.status)), '予約済みの経路は削除できません');
      }
      const row = currentRows(state.raw.epr).get(entry.pathway);
      requireRule(row && (!entry.sourceRow || row.row === entry.sourceRow), 'EPRの現行行が変わりました。元行を確認してください');
      entry.sourceRow = row.row;
      Object.assign(row, requestedFields(entry), { updated:state.clock * 1440 });
      entry.status = 'applied';
      emit('writeback', 'データ品質担当が模擬EPRに適用', { id, pathway: entry.pathway, before: 'requested', after: 'applied', row: row.row,
        sourceTrace:entry.trace });
      emit('legacy', 'EPR更新済み · 再取込待ち', { row: row.row });
      state.pending.push(traceId);
      break;
    }
    case 'review': {
      if (command.aiTrace !== undefined) {
        const ai = typeof command.aiTrace === 'string' ? repository.detail('trace', command.aiTrace) : null;
        const proposal = ai?.kind === 'ai' && ai.ok ? ai.events.find(event =>
          event.layer === 'action' && event.detail.id === id && event.detail.session === command.session)?.detail : null;
        requireRule(proposal, '選択した候補に一致するGemini提案がありません');
        requireRule(proposal.approvalRevision === repository.revision, '提案後に状態が変わりました。Geminiで候補を調べ直してください');
        emit('ai', 'Geminiの候補を人が確認', { sourceTrace:ai.id, pathway:id, session:command.session });
      }
      if (command.workshop !== undefined) traceWorkshopAction(state, path?.status, command.workshop, 'review', 'pathways', id, emit);
      const unassigned = command.session === null;
      const target = unassigned ? null : session?.id;
      const issue = unassigned ? bookingPathIssue(path, state) : constraint(path, session, [], state);
      emit('function', unassigned ? 'CheckPathwayReadiness' : 'CheckBookingEligibility', { pathway:id, session:target, eligible:!issue, issue });
      requireRule(!issue, issue);
      const { reasonCode, comment } = command;
      requireRule(reasonCode === undefined || bookingRequestReasons.includes(reasonCode), '予約依頼の理由を選択してください', 400);
      requireRule(comment === undefined || typeof comment === 'string' && comment.length <= 500, 'コメントは500文字以内です', 400);
      const pending = state.requests.filter(r => r.pathway === path.sourceId && r.status === 'reviewed' &&
        (unassigned || r.session === null || r.session === target));
      requireRule(!pending.some(r => activeReview(r, path, state.design)),
        'この経路に有効な予約依頼があります');
      for (const request of pending) request.status = 'superseded';
      const request = { id:randomUUID(), pathway:path.sourceId, sourceRow:path.sourceRow, consultant:path.consultant,
        session:target, requestedSession:target, reviewedBy:role, status:'reviewed', reasonCode, comment:comment?.trim(), trace:traceId };
      state.requests.push(request);
      output.result = { request:request.id };
      emit('operations', unassigned ? '枠を指定せず予約依頼を作成' : '候補を臨床レビュー',
        { id:request.id, pathway:path.sourceId, session:target, reasonCode });
      break;
    }
    case 'book': {
      const issue = constraint(path, session, [], state);
      emit('function', 'CheckBookingEligibility', { pathway: id, session: session?.id, eligible: !issue, issue });
      requireRule(!issue, issue);
      const request = state.requests.find(r => r.pathway === path.sourceId && activeReview(r, path, state.design) &&
        (command.request === undefined ? r.session === session.id : r.id === command.request && (r.session === null || r.session === session.id)));
      requireRule(request, '臨床レビューが必要です');
      requireRule(!state.bookings.some(b => b.pathway === path.sourceId && ['booked', 'completed'].includes(b.status)), '同一経路は予約済みです');
      const booking = { id: randomUUID(), pathway: path.sourceId, patient: path.patient, session: session.id, minutes: path.minutes,
        overnight: path.overnight, status: 'booked', actor: role, request:request.id, trace:traceId };
      request.session = session.id;
      request.status = 'booked';
      request.resolvedBy = role;
      state.bookings.push(booking);
      emit('writeback', '予約を模擬予約台帳に記録', booking);
      for (const other of state.requests) {
        if (other.pathway === path.sourceId && other.status === 'reviewed') other.status = 'superseded';
      }
      if (request.trace) emit('operations', '予約依頼と確定した枠を関連付け', { request:request.id, session:session.id, sourceTrace:request.trace });
      emit('operations', 'Inpatients の予約とセッション利用を更新', { before: path.status, after: 'booked', pathway: path.id });
      break;
    }
    case 'declineRequest': {
      const request = state.requests.find(r => r.id === id && r.status === 'reviewed');
      requireRule(request, '処理待ちの予約依頼を指定してください');
      const reason = command.reason;
      requireRule(['利用不可になった', '条件の確認が必要', '患者の希望時期が変わった'].includes(reason), '理由を選択してください', 400);
      request.status = 'declined';
      request.reason = reason;
      request.resolvedBy = role;
      emit('operations', 'Scheduling Requests · 予約依頼を差し戻し', { id, reason, before:'reviewed', after:'declined', sourceTrace:request.trace });
      break;
    }
    case 'theatreReview':
      requireRule(session?.review, '6-4-2の対象セッションを選択してください');
      state.review[id] ??= {};
      state.review[id][session.review] = { role, clock: state.clock, issues: session.issues };
      emit('operations', 'Theatre Actions · レビューを記録', state.review[id][session.review]);
      break;
    case 'createTheatreTask': {
      requireRule(session && session.id === id && session.leadDays >= 0 && session.leadDays <= 84, '今後12週間の手術セッションを選択してください');
      const task = newTheatreTask(state, id, command, role, traceId);
      output.result = { task:task.id };
      emit('operations', 'Theatre Actions · 手術枠の課題を作成', { id:task.id, session:id, type:task.type, assignee:task.assignee });
      break;
    }
    case 'updateTheatreTask': {
      const task = state.theatreTasks?.find(row => row.id === id);
      requireRule(task?.status === 'open', '未処理の手術枠の課題を選択してください');
      const assigned = role === task.assignee || role === 'manager';
      emit('permission', '手術枠の課題の担当を確認', { id, role, assignee:task.assignee, allowed:assigned });
      requireRule(assigned, '課題の担当または運用管理者に操作を依頼してください', 403);
      const { operation, comment } = command;
      const assigning = operation === 'resolve' && task.type === 'anaesthetist';
      requireRule(['comment', 'resolve', 'dismiss', 'followup'].includes(operation), '課題に行う操作を選択してください', 400);
      requireRule(typeof comment === 'string' && comment.length <= 500 && comment.trim(), '対応内容を500文字以内で入力してください', 400);
      if (operation === 'resolve' && task.type === 'cases') {
        const booking = addedBookings(state, task).find(row => row.id === command.booking);
        requireRule(booking, 'この課題の作成後に確定した予約を選択してください');
        task.booking = booking.id;
        emit('writeback', '追加した症例を予約台帳で確認', { id:booking.id, pathway:booking.pathway, session:task.session, sourceTrace:booking.trace });
      }
      if (assigning) {
        const source = state.raw.sessions.find(row => row.id === task.session);
        const member = anaesthetistOptions(state, source).find(row => row.id === command.anaesthetist);
        requireRule(member, '勤務可能で他の枠に入っていない麻酔担当を選択してください');
        const before = { required:source.anaesthetist_required ?? null, assigned:source.anaesthetist_ids ?? [] };
        source.anaesthetist_required = true;
        source.anaesthetist_ids = [member.id];
        task.assignment = { id:member.id, status:'pending', trace:traceId };
        state.pending.push(traceId);
        emit('writeback', '模擬手術台帳に麻酔担当を配置', { id:task.id, session:task.session, before,
          after:{ required:true, assigned:source.anaesthetist_ids } });
      }
      if (operation === 'followup') {
        requireRule(command.followup && typeof command.followup === 'object', 'フォローアップの内容を入力してください', 400);
        const followup = newTheatreTask(state, task.session, command.followup, role, traceId, id);
        task.followup = followup.id;
        output.result = { task:followup.id };
      }
      const sourceTrace = task.lastTrace;
      task.status = assigning ? 'assignmentPending' : { comment:'open', resolve:'resolved', dismiss:'dismissed', followup:'handedOff' }[operation];
      task.lastTrace = traceId;
      task.history.push({ role, operation, date:dateAt(state.clock), comment:comment.trim(), trace:traceId });
      emit('operations', 'Theatre Actions · 手術枠の課題を更新',
        { id, session:task.session, before:'open', after:task.status, followup:task.followup, sourceTrace });
      break;
    }
    case 'offerTheatre': {
      const record = state.raw.sessions.find(row => row.id === id);
      requireRule(canOffer(state, record), '今後12週間の予約のないセッションを選択してください');
      const { scope, comment } = command;
      requireRule(['same', 'any'].includes(scope), '振替先の範囲を選んでください', 400);
      requireRule(comment === undefined || typeof comment === 'string' && comment.length <= 500, 'コメントは500文字以内です', 400);
      state.offers ??= [];
      requireRule(!state.offers.some(offer => offer.session === id && activeOffer(offer)), '処理中の振替依頼があります');
      const offer = { id:randomUUID(), session:id, scope, specialty:record.specialty, rosterKey:record.rosterKey,
        status:'offered', actor:role, initiatedOn:dateAt(state.clock), comment:comment?.trim(), lastTrace:traceId };
      state.offers.push(offer);
      output.result = { offer:offer.id };
      emit('operations', '振替依頼を Available Sessions に公開', { id:offer.id, session:id, scope, specialty:offer.specialty });
      break;
    }
    case 'approveTheatre':
    case 'applyTheatre':
    case 'dismissTheatre': {
      const offer = state.offers?.find(row => row.id === id);
      const before = offer?.status;
      const expected = kind === 'approveTheatre' ? ['offered'] : kind === 'applyTheatre' ? ['approved'] : ['offered', 'approved'];
      requireRule(expected.includes(before), 'この状態の振替依頼には操作できません');
      const sourceTrace = offer.lastTrace;
      if (kind === 'dismissTheatre') {
        offer.status = 'dismissed';
      } else {
        const record = state.raw.sessions.find(row => row.id === offer.session);
        requireRule(record?.rosterKey === offer.rosterKey && record.specialty === offer.specialty, '元の手術台帳が変わりました');
        const consultant = kind === 'approveTheatre' ? command.consultant : offer.assignee.id;
        const staff = offerConsultants(state, record, offer).find(member => member.id === consultant);
        emit('function', '利用可能な振替先を検証', { session:record.id, consultant, eligible:Boolean(staff) });
        requireRule(staff, '担当医・診療科・手術室の現在の条件で振替できません');
        if (kind === 'approveTheatre') {
          offer.assignee = { id:staff.id, specialty:staff.specialty, rosterKey:staff.rosterKey };
          offer.status = 'approved';
        } else {
          const original = { specialty:record.specialty, rosterKey:record.rosterKey, status:record.status ?? 'Active' };
          const changes = { specialty:staff.specialty, rosterKey:staff.rosterKey, status:transferredSession };
          Object.assign(record, changes);
          offer.status = 'applied';
          state.pending.push(traceId);
          for (const request of state.requests) {
            if (request.session === record.id && request.status === 'reviewed') request.status = 'superseded';
          }
          emit('writeback', '模擬手術台帳に新しい配分を適用', { session:record.id, before:original, after:changes });
          emit('legacy', '手術台帳更新済み · 再取込待ち', { session:record.id });
        }
      }
      offer.lastTrace = traceId;
      offer.updatedBy = role;
      emit('operations', '手術枠の振替状態を更新', { id, session:offer.session, before, after:offer.status, sourceTrace });
      break;
    }
    case 'cancel':
    case 'complete': {
      const booking = state.bookings.find(b => b.id === id && b.status === 'booked');
      requireRule(booking, '有効な予約を指定してください');
      const matched = view.sessions.find(s => s.id === booking.session);
      if (kind === 'complete') {
        requireRule(matched?.leadDays <= 0, '実施日を迎えたセッションが必要です');
        const issue = bookingIssue(booking, matched);
        requireRule(!issue, issue);
      }
      booking.status = kind === 'cancel' ? 'cancelled' : 'completed';
      booking.updatedBy = role;
      emit('writeback', '予約台帳を更新', { id, before: 'booked', after: booking.status });
      break;
    }
    case 'set': {
      const name = String(command.name ?? '').trim();
      requireRule(name.length > 0 && name.length <= 40 && ['all', 'waiting', 'booked', 'deferred', 'removed', 'completed'].includes(command.filter), 'Object Setの名前または条件が無効です', 400);
      state.sets = { ...state.sets, [name]: command.filter };
      emit('ontology', 'Object Setの条件を保存', { name, filter: command.filter });
      break;
    }
    case 'function': {
      requireRule(session && id, 'セッションと経路を指定してください', 400);
      const problem = constraint(path, session, [], state);
      output.result = { pathway: id, session: session.id, eligible: !problem, problem };
      emit('ontology', 'Pathway と TheatreSession を照会', { pathway: id, session: session.id });
      emit('function', 'CheckBookingEligibility', output.result);
      break;
    }
    case 'decision':
      requireRule(['Shared queue', 'Service worklists'].includes(command.value), '検証する業務を選択してください', 400);
      emit('operations', '導入時のインターフェース判断', { before: state.preferences.workflow, after: command.value });
      state.preferences.workflow = command.value;
      break;
    case 'saveActionType': {
      const { label, apiName, source, link, rule, roles, days, requireReady } = command.config ?? {};
      requireRule(typeof source === 'string' && (link == null || typeof link === 'string') &&
        (source === 'pathways' && !link || actionSource(state, source, link)),
        'Pathway または Pathway に結び付く Object Type を指定してください', 400);
      requireRule(typeof label === 'string' && label.trim().length >= 1 && label.trim().length <= 60 &&
        typeof apiName === 'string' && /^[a-z][a-zA-Z0-9]{1,39}$/.test(apiName), '表示名と英数字のAPI名を入力してください', 400);
      requireRule(Array.isArray(roles) && roles.length > 0 && roles.every(role => grants.executeActionType.includes(role)) &&
        (rule === 'review' || rule === 'availability' && [0,7,14,28].includes(days) && typeof requireReady === 'boolean'),
      'ルール、日数、提出条件、実行ロールを確認してください', 400);
      const types = state.actionTypes ??= [];
      const previous = types.findIndex(type => type.id === id);
      const before = types[previous];
      requireRule(id == null || before, 'Action Type が見つかりません', 404);
      requireRule(!before || before.version === command.baseVersion, '編集中に定義が変わりました。開き直してください');
      requireRule(!before || before.apiName === apiName, '作成済みのAPI名は変更できません', 400);
      requireRule(!before || before.source === source || !state.workshopModules?.some(module =>
        module.draft.action === id || module.published?.action === id), 'Workshopで参照している間は対象の Object Type を変更できません');
      requireRule(!Object.hasOwn(grants, apiName) && !types.some(type => type.id !== id && type.apiName === apiName), '同じAPI名のAction Typeがあります');
      const definition = { id:before?.id ?? randomUUID(), version:traceId, label:label.trim(), apiName, source, link:link || null,
        rule, roles:[...new Set(roles)], days:rule === 'availability' ? days : null, requireReady:rule === 'availability' && requireReady };
      if (before) types[previous] = definition;
      else types.push(definition);
      output.result = { id:definition.id, version:definition.version };
      emit('ontology', before ? 'Action Type を更新' : 'Action Type を登録', { before:before ?? null, after:definition });
      return view;
    }
    case 'executeActionType': {
      const definition = state.actionTypes?.find(type => type.id === command.actionType);
      requireRule(definition, 'Action Type が見つかりません', 404);
      requireRule(definition.version === command.version, 'Action Type の定義が変わりました。開き直してください');
      const operation = definition.rule === 'review' ? 'review' : 'requestChange';
      const allowed = definition.roles.includes(role) && (operation === 'review' ? canReview(role, state.design) : grants.requestChange.includes(role));
      emit('permission', '定義と業務のロールを照合', { apiName:definition.apiName, role, allowed });
      requireRule(allowed, 'この Action Type の提出権限がありません', 403);
      requireRule(command.confirmedRevision === repository.revision, '確認後に状態が変わりました。対象を確認し直してください');
      const target = actionTarget(state, view, definition, id);
      requireRule(target?.id === command.target, '確認した待機経路と一致しません');
      if (command.workshop !== undefined) traceWorkshopAction(state, target?.status, command.workshop, definition.id,
        definition.source === 'pathways' ? 'pathways' : 'type:' + definition.source, id, emit);
      const valid = Boolean(target?.canonical && ['waiting','deferred'].includes(target.status) && (!definition.requireReady || target.ready));
      emit('action', 'Action Type の提出条件を評価', { apiName:definition.apiName, objectType:definition.source, object:id,
        link:definition.link, target:target?.id, requireReady:definition.requireReady, valid, sourceTrace:definition.version });
      requireRule(valid, '現行の待機経路に結び付く Object と有効な提出条件を確認してください');
      return applyCommand(state, view, operation === 'review' ? { kind:operation, id:target.id, session:null } :
        { kind:operation, id:target.id, change:'availability', days:definition.days }, role, emit, repository, traceId, output);
    }
    case 'workshopDraft': {
      const { name, source, filter, layout, detail, metric, action } = command.config ?? {};
      const custom = state.objectTypes?.some(type => source === 'type:' + type.apiName);
      const shared = state.interfaces?.some(definition => source === 'interface:' + definition.apiName);
      const filters = source === 'pathways' ? ['all', 'waiting', 'deferred', 'booked', 'completed', 'removed'] :
        source === 'sessions' ? ['upcoming', 'all'] : ['all'];
      const attached = state.actionTypes?.find(definition => definition.id === action);
      const sameSource = attached && source === (attached.source === 'pathways' ? 'pathways' : 'type:' + attached.source);
      requireRule(typeof name === 'string' && name.trim() && name.trim().length <= 60, 'モジュール名は1〜60文字です', 400);
      requireRule((custom || shared || ['pathways', 'sessions'].includes(source)) && filters.includes(filter) && ['split','stack'].includes(layout) &&
        typeof detail === 'boolean' && typeof metric === 'boolean' && (action === 'none' || detail && (sameSource || action === 'review' && source === 'pathways')),
      'Object Set・ウィジェット・Actionの組み合わせを確認してください', 400);
      state.workshopModules ??= [];
      let module = state.workshopModules.find(item => item.id === id);
      requireRule(id == null || module, 'モジュールが見つかりません', 404);
      requireRule(!module || module.draftRevision === command.baseDraft, '編集中に下書きが更新されました。開き直してください');
      requireRule(!state.workshopModules.some(item => item.id !== id && item.draft.name === name.trim()), '同名のモジュールがあります');
      if (!module) {
        module = { id:randomUUID(), version:0, published:null };
        state.workshopModules.push(module);
      }
      const before = module.draft ?? null;
      module.draft = { name:name.trim(), source, filter, layout, detail, metric, action };
      module.draftRevision = traceId;
      output.result = { id:module.id, draftRevision:module.draftRevision };
      emit('operations', 'Workshopの下書きを保存', { ...output.result, before, after:module.draft });
      return view;
    }
    case 'workshopPublish': {
      const module = state.workshopModules?.find(item => item.id === id);
      requireRule(module, 'モジュールが見つかりません', 404);
      requireRule(module.draftRevision === command.baseDraft, '公開前に下書きが更新されました。開き直してください');
      requireRule(module.publishedRevision !== module.draftRevision, 'この下書きは公開済みです');
      requireRule(!state.workshopModules.some(item => item.id !== id && item.published?.name === module.draft.name), '同名の公開モジュールがあります');
      const before = module.published;
      module.published = structuredClone(module.draft);
      module.publishedRevision = module.draftRevision;
      module.publicationTrace = traceId;
      module.version++;
      output.result = { id, version:module.version, revision:module.publishedRevision };
      emit('operations', 'Workshopのローカル公開版を更新', { ...output.result, before, after:module.published });
      return view;
    }
    case 'project':
      if (command.resource) {
        requireRule(['connection','datasets','lineage','pipeline','ontology','objects','functions','workshop','developer','security','ai','analytics'].includes(command.resource) &&
          ['sources', 'products', 'operations', ''].includes(command.folder), 'リソースまたはフォルダーが無効です', 400);
        state.folders ??= {};
        emit('governance', 'プロジェクト内でリソースを整理',
          { resource: command.resource, before: state.folders[command.resource] ?? null, after: command.folder });
        state.folders[command.resource] = command.folder;
        break;
      }
      requireRule(typeof command.name === 'string' && command.name.trim().length <= 60 && command.name.trim().length > 0, 'プロジェクト名が無効です', 400);
      emit('governance', 'プロジェクト名更新', { before: state.project, after: command.name.trim() });
      state.project = command.name.trim();
      break;
    case 'createObjectType': {
      const { apiName, label, source, key, title, properties } = command;
      requireRule(typeof apiName === 'string' && /^[A-Z][A-Za-z0-9]{0,99}$/.test(apiName) &&
        typeof label === 'string' && label.trim() && label.length <= 100, '表示名と英数字のAPI名を入力してください。API名は大文字で始めます', 400);
      state.objectTypes ??= [];
      requireRule(!builtInTypes.includes(apiName) && !state.objectTypes.some(type => type.apiName === apiName) &&
        !state.interfaces?.some(type => type.apiName === apiName), '同じAPI名の型があります');
      requireRule(typeof source === 'string' && Object.hasOwn(ontologySources, source), '取込済みのデータセットを選択してください', 400);
      const rows = ontologyRows(state, view, source);
      const columns = ontologyColumns(rows);
      requireRule(Array.isArray(properties) && properties.length <= columns.length &&
        properties.every(name => columns.some(column => column.name === name)) && properties.includes(key) && properties.includes(title) &&
        [key, title].every(name => columns.some(column => column.name === name && column.keyEligible)),
        '主キーとタイトルを含む有効なプロパティを選択してください', 400);
      const { index, missing, duplicates } = ontologyIndex(rows, key);
      emit('dataset', 'Object Typeのデータセットと主キーを検証', { source, key, count:rows.length, missing, duplicates });
      requireRule(!missing && !duplicates, `主キーを一意にできません（欠損 ${missing}件、重複 ${duplicates}件）`);
      const definition = { apiName, label:label.trim(), source, key, title, properties:[...new Set(properties)] };
      state.objectTypes.push(definition);
      output.result = { apiName, objects:index.size };
      emit('ontology', 'Object Typeを登録', { ...definition, objects:index.size });
      return view;
    }
    case 'createInterface': {
      const { apiName, label, properties } = command;
      requireRule(typeof apiName === 'string' && /^[A-Z][A-Za-z0-9]{0,99}$/.test(apiName) &&
        typeof label === 'string' && label.trim() && label.length <= 100 && interfaceShape(properties),
      '表示名、API名、型を指定した重複のない共通プロパティを入力してください', 400);
      state.interfaces ??= [];
      requireRule(!builtInTypes.includes(apiName) && !state.objectTypes?.some(type => type.apiName === apiName) &&
        !state.interfaces.some(type => type.apiName === apiName), '同じAPI名の型があります');
      const definition = { apiName, label:label.trim(), properties:properties.map(({apiName, type, required}) => ({apiName, type, required})),
        implementations:[], trace:traceId };
      state.interfaces.push(definition);
      output.result = { apiName };
      emit('ontology', 'Interfaceを登録', definition);
      return view;
    }
    case 'mapInterface': {
      const { apiName, objectType } = command;
      const definition = state.interfaces?.find(item => item.apiName === apiName);
      const type = state.objectTypes?.find(item => item.apiName === objectType);
      requireRule(definition && type, 'Interfaceと登録したObject Typeを選択してください', 404);
      requireRule(command.base !== undefined && definition.trace === command.base, '編集中にInterfaceが更新されました。設定を開き直してください');
      const { missing, duplicates } = ontologyIndex(ontologyRows(state, view, type.source), type.key);
      requireRule(!missing && !duplicates, `実装する型の主キーを一意にできません（欠損 ${missing}件、重複 ${duplicates}件）`);
      const mapping = interfaceMapping(state, view, definition, type, command.mapping);
      requireRule(mapping, '必須プロパティには互換性のある型の列を割り当ててください', 400);
      const position = definition.implementations.findIndex(item => item.objectType === objectType);
      const before = definition.implementations[position];
      const after = { objectType, mapping };
      if (before) definition.implementations[position] = after;
      else definition.implementations.push(after);
      emit('ontology', 'Object TypeのInterfaceマッピングを保存', { apiName, before:before ?? null, after, sourceTrace:definition.trace });
      definition.trace = traceId;
      output.result = { apiName, objectType };
      return view;
    }
    case 'createLinkType':
    case 'updateLinkType': {
      const { source, target, foreignKey, forward, reverse, original } = command;
      const from = state.objectTypes?.find(type => type.apiName === source);
      const to = state.objectTypes?.find(type => type.apiName === target);
      requireRule(from && to, '登録した Object Type を外部キー側と主キー側に選択してください', 400);
      const sides = [{ type:source, side:forward }, { type:target, side:reverse }];
      requireRule(sides.every(({ side }) => typeof side?.apiName === 'string' && /^[a-z][A-Za-z0-9]{0,99}$/.test(side.apiName) &&
        typeof side.label === 'string' && side.label.trim() && side.label.length <= 100), '両方向の表示名と、小文字で始まるAPI名を入力してください', 400);
      state.linkTypes ??= [];
      const editIndex = kind === 'updateLinkType' ? state.linkTypes.findIndex(link =>
        link.source === original?.source && link.forward.apiName === original?.apiName) : -1;
      requireRule(kind === 'createLinkType' || editIndex >= 0, '更新対象のLink Typeが見つかりません', 404);
      requireRule(source !== target || forward.apiName !== reverse.apiName, '同じ型では方向ごとに異なるAPI名を指定してください');
      const conflict = sides.some(({ type, side }) => state.linkTypes.some((link, index) => index !== editIndex &&
        ((link.source === type && link.forward.apiName === side.apiName) || (link.target === type && link.reverse.apiName === side.apiName))));
      requireRule(!conflict, 'この型に同じAPI名のLinkがあります');
      const foreign = ontologyColumns(ontologyRows(state, view, from.source)).find(column => column.name === foreignKey);
      const primary = ontologyColumns(ontologyRows(state, view, to.source)).find(column => column.name === to.key);
      requireRule(from.properties.includes(foreignKey) && foreign?.keyEligible && primary?.keyEligible && foreign.type === primary.type,
        '主キーと同じデータ型の外部キープロパティを指定してください', 400);
      const definition = { source, target, foreignKey,
        forward:{ label:forward.label.trim(), apiName:forward.apiName }, reverse:{ label:reverse.label.trim(), apiName:reverse.apiName } };
      const { stats } = ontologyLink(state, view, definition);
      emit('ontology', '外部キーと主キーの照合結果', { ...definition, ...stats });
      requireRule(stats.valid, '両方の Object Type で一意な主キーが必要です');
      const before = state.linkTypes[editIndex];
      if (before) state.linkTypes[editIndex] = definition;
      else state.linkTypes.push(definition);
      emit('ontology', before ? 'Link Typeを更新' : 'Link Typeを登録', { before:before ?? null, after:definition });
      output.result = stats;
      return view;
    }
    case 'save': {
      const name = String(command.name ?? '').trim();
      requireRule(name.length > 0 && name.length <= 50, 'スナップショットの名前は1〜50文字です', 400);
      repository.save(name, state);
      emit('governance', '実験スナップショットを保存', { name });
      break;
    }
    case 'restore': {
      const snapshot = repository.snapshot(id);
      requireRule(snapshot, '保存済み実験が見つかりません', 404);
      Object.assign(state, snapshot);
      state.offers = snapshot.offers ?? [];
      state.theatreTasks = snapshot.theatreTasks ?? [];
      state.objectTypes = snapshot.objectTypes ?? [];
      state.linkTypes = snapshot.linkTypes ?? [];
      state.actionTypes = snapshot.actionTypes ?? [];
      state.interfaces = snapshot.interfaces ?? [];
      state.workshopModules = snapshot.workshopModules ?? [];
      emit('governance', '実験スナップショットを復元', { name: id });
      break;
    }
    case 'reset':
      Object.assign(state, seededState(state.seed, state.size));
      emit('world', '同じシードと規模で実験を初期化', { seed: state.seed, size: state.size });
      return sync(state, emit, role, traceId);
  }
  const updated = build(state);
  if (kind === 'design') {
    emit('dataset', '現在の取込データで設計を再評価', updated.counts);
    traceRegisteredOntology(state, updated, emit);
  }
  return updated;
}

export class Lab {
  constructor(path, seed = 642, size = 4200) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS world (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS trace (seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, role TEXT NOT NULL, at TEXT NOT NULL, ok INTEGER NOT NULL, events TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS snapshot (name TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    const row = this.db.prepare('SELECT revision, value FROM world WHERE id = 1').get();
    this.state = row ? JSON.parse(row.value) : seededState(seed, size);
    this.revision = row?.revision ?? 0;
    this.view = build(this.state);
    if (!row) this.commit({ kind: 'run', revision: 0 }, 'fde');
  }

  refresh() {
    const row = this.db.prepare('SELECT revision, CASE WHEN revision <> ? THEN value END AS value FROM world WHERE id = 1').get(this.revision);
    if (!row?.value) return;
    this.state = JSON.parse(row.value);
    this.revision = row.revision;
    this.view = build(this.state);
  }

  save(name, state) {
    this.db.prepare('INSERT INTO snapshot(name, value) VALUES(?, ?) ON CONFLICT(name) DO UPDATE SET value=excluded.value').run(name, JSON.stringify(state));
  }

  snapshot(name) {
    const row = this.db.prepare('SELECT value FROM snapshot WHERE name = ?').get(name);
    return row && JSON.parse(row.value);
  }

  commit(command, role) {
    const output = {};
    const result = this.transact(command.kind, role, (state, emit, traceId) => {
      requireRule(command.revision === this.revision, '他の操作が反映されました。最新状態からやり直してください');
      if (['alert','requestChange','apply','review','book','declineRequest','theatreReview','createTheatreTask','updateTheatreTask',
        'offerTheatre','approveTheatre','applyTheatre','dismissTheatre','cancel','complete'].includes(command.kind)) {
        emit('action', 'Actionの適用条件を評価', { kind: command.kind, id: command.id, session: command.session });
      }
      const view = applyCommand(state, this.view, command, role, emit, this, traceId, output);
      if (['run', 'advance'].includes(command.kind)) {
        const before = new Map(this.view.sessions.map(session => [session.id, session]));
        const allocation = ({ availability, beds, staff, specialty, offer, consultantLeave, anaesthesia }) =>
          ({ availability, beds, staff, specialty, offer:offer?.status ?? null, leave:consultantLeave?.id ?? null, anaesthesia });
        const changes = view.sessions.flatMap(session => {
          const prior = before.get(session.id);
          return prior && (prior.availability !== session.availability || prior.beds !== session.beds ||
            prior.staff !== session.staff || prior.specialty !== session.specialty || prior.offer?.status !== session.offer?.status ||
            prior.consultantLeave?.id !== session.consultantLeave?.id || prior.anaesthesia.required !== session.anaesthesia.required ||
            prior.anaesthesia.covered !== session.anaesthesia.covered || prior.anaesthesia.assigned.join() !== session.anaesthesia.assigned.join()) ?
            [{ id:session.id, before:allocation(prior), after:allocation(session) }] : [];
        });
        if (changes.length) emit('operations', '影響を受けた手術セッション', changes);
      }
      return view;
    });
    return { ...result, ...(result.status === 200 ? output : {}) };
  }

  transact(kind, role, operation) {
    role = Object.hasOwn(roleLabels, role) ? role : 'unknown';
    const trace = { id: randomUUID(), kind, role, at: new Date().toISOString(), ok: true, events: [] };
    const emit = (layer, title, detail = {}) => trace.events.push({ layer, title, detail, at: new Date().toISOString() });
    let error;
    let next;
    let nextView;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.refresh();
      const prior = metrics(this.view, this.state);
      const allowed = kind === 'review' ? canReview(role, this.state.design) : Boolean(grants[kind]?.includes(role));
      emit('permission', allowed ? '許可' : '権限拒否', { kind, role, allowed });
      requireRule(allowed, 'この視点には操作権限がありません', 403);
      // An explicit import replaces the previous feed and only reads its clock.
      next = structuredClone(kind === 'run' && this.state.feed ? { ...this.state, feed:{ clock:this.state.feed.clock } } : this.state);
      nextView = operation(next, emit, trace.id) ?? this.view;
      emit('outcomes', 'KPIの変化', { date: dateAt(next.clock), before: prior, after: metrics(nextView, next) });
      emit('governance', '操作完了', { revision: this.revision + 1 });
    } catch (caught) {
      this.db.exec('ROLLBACK');
      if (!(caught instanceof LabError)) throw caught;
      error = caught;
      trace.ok = false;
      for (const event of trace.events) event.rolledBack = true;
      emit('governance', '操作失敗 · 状態を保持', { message: caught.message });
    }
    try {
      if (!error) {
        this.db.prepare('INSERT INTO world VALUES(1, ?, ?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, value=excluded.value')
          .run(this.revision + 1, JSON.stringify(next));
      }
      this.db.prepare('INSERT INTO trace(id, kind, role, at, ok, events) VALUES(?, ?, ?, ?, ?, ?)')
        .run(trace.id, kind, role, trace.at, Number(trace.ok), JSON.stringify(trace.events));
      if (!error) this.db.exec('COMMIT');
    } catch (caught) {
      if (!error) this.db.exec('ROLLBACK');
      throw caught;
    }
    if (!error) {
      this.state = next;
      this.view = nextView;
      this.revision++;
    }
    return { trace: trace.id, revision: this.revision, error: error?.message, status: error?.status ?? 200 };
  }

  summary() {
    const { state, view } = this;
    return { revision: this.revision, date: dateAt(state.clock), feedDate: state.feed ? dateAt(state.feed.clock) : null,
      seed: state.seed, size: state.size, design: state.design, defaults: initialDesign, preferences: state.preferences, roles: roleLabels,
      counts: view.counts, kpis: metrics(view, state), project: state.project, folders: state.folders ?? {},
      snapshots: this.db.prepare('SELECT name FROM snapshot ORDER BY name').all().map(s => s.name),
      stages: Object.fromEntries(Object.keys(sources).map(table => [table, { ...sources[table], rows: state.raw[table]?.length ?? 0 }])),
      availableRoles: { ...grants, review: Object.keys(roleLabels).filter(role => canReview(role, state.design)) },
      sets: state.sets, reminders: state.reminders, objectTypes:state.objectTypes ?? [], linkTypes:state.linkTypes ?? [], ontologySources,
      actionTypes:state.actionTypes ?? [], workshopModules:state.workshopModules ?? [], interfaces:state.interfaces ?? [], layers };
  }

  objectTypeColumns(source) {
    return typeof source === 'string' && Object.hasOwn(ontologySources, source) ? ontologyColumns(ontologyRows(this.state, this.view, source)) : null;
  }

  actionPreview(action, version, id) {
    const definition = this.state.actionTypes?.find(item => item.id === action && item.version === version);
    const target = definition && actionTarget(this.state, this.view, definition, id);
    return { revision:this.revision, target:target ? { id:target.id, procedure:target.procedure, status:target.status } : null };
  }

  customObjects(apiName, id, query) {
    const definition = this.state.objectTypes?.find(type => type.apiName === apiName);
    if (!definition) return { status:404, error:'Object Typeが見つかりません' };
    const { index, missing, duplicates } = ontologyIndex(ontologyRows(this.state, this.view, definition.source), definition.key);
    if (missing || duplicates) return { status:409, error:`現在の主キーを一意にできません（欠損 ${missing}件、重複 ${duplicates}件）` };
    if (id !== null) {
      const row = index.get(id);
      if (!row) return { status:404, error:'Objectが見つかりません' };
      const links = (this.state.linkTypes ?? []).filter(link => link.source === apiName || link.target === apiName)
        .flatMap(link => ontologyLink(this.state, this.view, link, { type:apiName, id }).groups);
      return { ...ontologyObject(definition, id, row), links };
    }
    const term = (query.get('q') ?? '').toLowerCase().slice(0, 70);
    const offset = Math.min(1_000_000, Math.max(0, Math.floor(Number(query.get('offset')) || 0)));
    const limit = Math.min(100, Math.max(1, Math.floor(Number(query.get('limit')) || 25)));
    const matches = [...index].filter(([, row]) => !term || definition.properties.some(key =>
      String(row[key] ?? '').toLowerCase().includes(term)));
    return { total:matches.length, rows:matches.slice(offset, offset + limit).map(([key, row]) => ontologyObject(definition, key, row)) };
  }

  sharedObjects(apiName, id, query) {
    const definition = this.state.interfaces?.find(item => item.apiName === apiName);
    if (!definition) return { status:404, error:'Interfaceが見つかりません' };
    const limit = Math.min(100, Math.max(1, Math.floor(Number(query.get('limit')) || 25)));
    const offset = Math.min(1_000_000, Math.max(0, Math.floor(Number(query.get('offset')) || 0)));
    const result = interfaceResult(this.state, this.view, definition, id === null ?
      { q:(query.get('q') ?? '').slice(0,70), offset, limit } : { onlyId:id, limit:1 });
    if (result.invalid.length) return { status:409, error:'Interfaceを照合できない型があります · ' + result.invalid.join(' / ') };
    if (id !== null) return result.rows[0] ?? { status:404, error:'Objectが見つかりません' };
    return { total:result.total, rows:result.rows };
  }

  page(kind, query) {
    const { state, view } = this;
    const limit = Math.min(100, Math.max(1, Math.floor(Number(query.get('limit')) || 25)));
    const offset = Math.min(1_000_000, Math.max(0, Math.floor(Number(query.get('offset')) || 0)));
    const filter = query.get('filter');
    const term = (query.get('q') ?? '').toLowerCase().slice(0, 70);
    let rows;
    switch (kind) {
      case 'raw':
        rows = state.raw[query.get('table')] ?? [];
        if (!Array.isArray(rows)) rows = [];
        break;
      case 'pathways':
        rows = view.pathways.filter(p => (!filter || filter === 'all' || p.status === filter) &&
          (!query.get('poa') || !p.ready && ['waiting', 'deferred'].includes(p.status)) &&
          (!query.get('staff') || p.consultant === query.get('staff')) &&
          (query.get('specialty') ? p.specialty === query.get('specialty') : true));
        break;
      case 'alerts':
        rows = view.alerts.filter(a => filter === 'all' || !a.acknowledged);
        break;
      case 'sessions':
        rows = view.sessions.filter(s => (filter === 'all' || (s.leadDays >= 0 && s.leadDays <= 84)) &&
          (!query.get('site') || s.site === query.get('site')) && (!query.get('specialty') || s.specialty.toLowerCase() === query.get('specialty')) &&
          (!query.get('staff') || s.staff === query.get('staff')));
        break;
      case 'staff':
      case 'beds':
      case 'theatres':
      case 'patients':
        rows = state.raw[kind];
        break;
      case 'writeback':
      case 'bookings':
        rows = state[kind].slice().reverse();
        break;
      case 'requests':
        rows = state.requests.slice().reverse().map(request => this.requestView(request));
        break;
      case 'offers':
        rows = (state.offers ?? []).slice().reverse().filter(offer => filter === 'all' || activeOffer(offer))
          .map(offer => ({ ...offer, proposedSpecialty:offer.assignee?.specialty }));
        break;
      case 'theatreActions':
        rows = [
          ...(state.theatreTasks ?? []).slice().reverse().map(({ id, session, type, status, assignee, initiatedOn }) =>
            ({ id, session, type:theatreTaskTypes[type], status, assignee, role:roleLabels[assignee], initiatedOn, kind:'task',
              selectionLabel:`${session} ${theatreTaskTypes[type]}を開く` })),
          ...(state.offers ?? []).slice().reverse().map(offer => ({ ...offer, type:'振替依頼', role:offer.actor, kind:'offer' })),
          ...Object.entries(state.review).flatMap(([session, reviews]) => Object.entries(reviews)
            .map(([week, entry]) => ({ id:session + '-' + week, session, week, type:'6-4-2レビュー', ...entry }))),
        ].filter(row => filter !== 'assigned' || row.kind === 'task' && row.status === 'open' && row.assignee === query.get('role'));
        break;
      case 'traces': {
        const onlyFailed = filter === 'failure';
        const params = onlyFailed ? [0] : [];
        const where = onlyFailed ? 'WHERE ok = ?' : '';
        const total = this.db.prepare('SELECT COUNT(*) AS n FROM trace ' + where).get(...params).n;
        return { total, rows: this.db.prepare('SELECT id, kind, role, at, ok FROM trace ' + where + ' ORDER BY seq DESC LIMIT ? OFFSET ?')
          .all(...params, limit, offset) };
      }
      default:
        return { total: 0, rows: [] };
    }
    if (term) rows = rows.filter(row => Object.values(row).some(value => String(value ?? '').toLowerCase().includes(term)));
    return { total: rows.length, rows: rows.slice(offset, offset + limit) };
  }

  detail(kind, id) {
    if (kind === 'theatre-task') {
      const task = this.state.theatreTasks?.find(row => row.id === id);
      if (!task) return null;
      const bookings = task.type !== 'cases' ? [] : addedBookings(this.state, task);
      const linked = task.booking && this.state.bookings.find(row => row.id === task.booking);
      const source = this.state.raw.sessions.find(row => row.id === task.session);
      const anaesthetists = task.type === 'anaesthetist' && task.status === 'open' ?
        anaesthetistOptions(this.state, source) : [];
      return { ...task, bookedPathway:linked?.pathway, bookings:bookings.map(({ id, pathway }) => ({ id, pathway })),
        allowAnaesthetist:source?.anaesthetist_required !== false, anaesthetists:anaesthetists.map(row => row.id) };
    }
    if (kind === 'offer') {
      const offer = this.state.offers?.find(row => row.id === id);
      if (!offer) return null;
      const session = this.view.sessions.find(row => row.id === offer.session);
      const source = this.state.raw.sessions.find(row => row.id === offer.session);
      const staff = offer.status === 'offered' ? offerConsultants(this.state, source, offer) : [];
      return { ...offer, currentStaff:session.staff, currentSpecialty:session.specialty, date:session.date, theatre:session.theatre,
        consultants:staff.map(({ id, specialty }) => ({ id, specialty })) };
    }
    if (kind === 'request') {
      const request = this.state.requests.find(row => row.id === id);
      return request && this.requestView(request);
    }
    if (kind === 'trace') {
      const row = this.db.prepare('SELECT * FROM trace WHERE id = ?').get(id);
      if (!row) return null;
      const events = JSON.parse(row.events);
      const downstream = this.db.prepare(`SELECT trace.id FROM trace, json_each(trace.events) AS event
        WHERE json_extract(event.value, '$.detail.sourceTrace') = ? ORDER BY seq DESC`).all(id).map(t => t.id);
      return { ...row, events, related: [...new Set([...events.map(e => e.detail?.sourceTrace).filter(Boolean), ...downstream])] };
    }
    if (kind === 'session') {
      const context = this.schedulingContext(id);
      if (!context) return null;
      const { session:s, recommend } = context;
      const bookings = this.state.bookings.filter(b => b.session === id);
      const bookedCases = bookings.filter(row => row.status === 'booked').map(({ id, pathway, minutes }) => {
        const path = this.view.pathways.find(row => row.sourceId === pathway && row.canonical);
        return { id, pathway, objectId:path?.id, minutes, readiness:path?.readiness ?? '未照合' };
      });
      return { ...s, canOffer:canOffer(this.state, s) && !s.offer, suggested:recommend(),
        reviews: this.state.review[id] ?? {}, bookings, bookedCases,
        tasks: (this.state.theatreTasks ?? []).filter(row => row.session === id)
          .map(({ id, type, status }) => ({ id, type, status })),
        requests: this.state.requests.filter(r => r.session === id).map(r => this.requestView(r)) };
    }
    const row = this.view.pathways.find(p => p.id === id);
    if (!row) return null;
    const patient = this.state.raw.patients.find(p => p.id === row.patient);
    const preop = this.state.raw.preop.find(p => p.row === row.preopRow);
    return { ...row, links: { patient, preop, session: row.session }, source: this.state.raw.epr.filter(r => r.id === row.sourceId) };
  }

  schedulingContext(id) {
    const { state, view } = this;
    const session = view.sessions.find(row => row.id === id);
    return session && { session, recommend:() => suggest(view.pathways, session, state) };
  }

  compare(days) {
    return compare(this.state, this.view, [14, 28, 42, 84].includes(days) ? days : 14);
  }

  diary({ week, site, staff, specialty }) {
    const offset = Number.isInteger(week) && week >= 0 && week < 12 ? week * 7 : 0;
    const start = this.state.clock + offset;
    const dates = Array.from({ length:7 }, (_, index) => dateAt(start + index));
    const sessions = this.view.sessions.filter(row => row.day >= start && row.day < start + dates.length &&
      (!site || site === row.site) && (!staff || staff === row.staff) && (!specialty || specialty === row.specialty))
      .map(({ id, date, slot, site, theatre, specialty, staff, minutes, planned, booked, availability, allocationStatus }) =>
        ({ id, date, slot, site, theatre, specialty, staff, minutes, planned, booked, availability, allocationStatus }));
    return { dates, sessions };
  }

  capacity({ days, site, staff }) {
    const horizon = [14,28,42,84].includes(days) ? days : 42;
    const sessions = this.view.sessions.filter(row => row.leadDays >= 0 && row.leadDays < horizon &&
      (!site || site === row.site) && (!staff || staff === row.staff));
    const groups = Map.groupBy(sessions, row => row.specialty + '/' + Math.floor(row.leadDays / 7));
    return [...groups].map(([key, rows]) => {
      const available = rows.filter(row => row.availability);
      const capacity = available.reduce((sum, row) => sum + row.minutes, 0);
      const planned = available.reduce((sum, row) => sum + row.planned, 0);
      return { key, capacity, planned, percent:capacity ? Math.round(100 * planned / capacity) : null,
        sessions:rows.map(({ id, date, site, theatre, staff, planned, minutes, availability }) =>
          ({ id, date, site, theatre, staff, planned, minutes, availability })) };
    });
  }

  requestView(request) {
    const path = this.view.pathways.find(row => row.sourceId === request.pathway && row.canonical);
    return { ...request, objectId: path?.id, authorized: Boolean(activeReview(request, path, this.state.design)) };
  }

  bookingOptions(id) {
    const path = this.view.pathways.find(row => row.id === id);
    const issue = bookingPathIssue(path, this.state);
    const sessions = issue ? [] : this.view.sessions.filter(session => session.staff === path.consultant && !constraint(path, session, [], this.state))
      .map(({ id, date, slot, theatre }) => ({ id, date, slot, theatre }));
    return { issue, sessions };
  }

  history() {
    const recent = this.db.prepare('SELECT id, kind, events FROM trace WHERE ok = 1 ORDER BY seq DESC LIMIT 40').all();
    return recent.reverse().flatMap(({ id, kind, events }) => {
      const outcome = JSON.parse(events).find(event => event.layer === 'outcomes');
      return outcome ? [{ id, kind, date: outcome.detail.date, ...outcome.detail.after }] : [];
    });
  }

  exportSource(table) {
    if (!Object.hasOwn(sources, table)) return null;
    const rows = this.state.raw[table] ?? [];
    const columns = [...new Set(rows.flatMap(Object.keys))];
    const cell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
    return '\uFEFF' + [columns.map(cell).join(','), ...rows.map(row => columns.map(key => cell(row[key])).join(','))].join('\r\n');
  }

  preview(stage) {
    const raw = this.state.feed.raw;
    const paths = this.view.pathways;
    const stages = {
      input: () => raw.epr,
      preop: () => raw.preop,
      roster: () => raw.staff,
      staffLeave: () => raw.staffLeave ?? [],
      canonical: () => {
        const source = new Map(raw.epr.map(row => [row.row, row]));
        return paths.map(path => source.get(path.sourceRow));
      },
      identity: () => paths.map(({ id, sourceRow, patient, preopRow, ready, readiness }) => ({ id, sourceRow, patient, preopRow, ready, readiness })),
      output: () => paths,
      theatre: () => this.view.sessions.map(({ id, date, staff, theatre, beds, anaesthesia, availability, issues }) =>
        ({ id, date, staff, theatre, beds, anaesthetists:anaesthesia.assigned.join(' / '), availability, issues })),
    };
    const rows = Object.hasOwn(stages, stage) ? stages[stage]() : [];
    return { count: rows.length, rows: rows.slice(0, 7), feed: dateAt(this.state.feed.clock) };
  }
}
