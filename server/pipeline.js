import { dateAt, initialDesign } from './data.js';
import { reservedAnaesthetists, staffAvailability } from './roster.js';
import { activeOffer } from './theatre.js';

export function currentRows(rows) {
  const latest = new Map();
  for (const row of rows) {
    const prior = latest.get(row.id);
    if (!prior || row.updated > prior.updated) latest.set(row.id, row);
  }
  return latest;
}

export function build(state, design = state.design) {
  const feed = state.feed ?? { clock: state.clock, raw: state.raw };
  const raw = feed.raw;
  const clockMinutes = state.clock * 1440;
  const date = Date.parse(dateAt(state.clock));
  const latest = currentRows(raw.epr);
  const selection = design.dedupe ? latest : new Map(raw.epr.map(row => [row.row, row]));
  const seen = new Set();
  const conflicts = new Set();
  for (const row of raw.epr) {
    if (seen.has(row.id)) conflicts.add(row.id);
    seen.add(row.id);
  }
  const patients = new Map(raw.patients.map(p => [p.mrn, p]));
  const preop = new Map(raw.preop.map(r => [r.pathway, r]));
  const committed = new Map(state.bookings.filter(b => ['booked', 'completed'].includes(b.status)).map(b => [b.pathway, b]));
  const pathways = [];
  const alerts = [];
  for (const [key, row] of selection) {
    const patient = patients.get(row.patient);
    const check = design.linkReadiness ? preop.get(row.id) : null;
    const linked = patient && check && check.patient === (design.identity === 'crosswalk' ? patient.preopId : patient.mrn);
    const weeks = row.referred ? Math.floor((date - Date.parse(row.referred)) / 604_800_000) : null;
    const stale = linked && (clockMinutes - check.updated) / 60 > design.freshness;
    const booking = committed.get(row.id);
    const reasons = [
      row.possibleCompleted && '確認：治療済みの可能性',
      conflicts.has(row.id) && 'EPRに同じPathwayの複数行',
      !patient && 'EPRと患者台帳のID不一致',
      !linked && 'Pre-opとの未照合',
      !row.referred && 'RTT開始日が欠損',
      stale && 'Pre-opの更新期限を超過',
      weeks >= design.lateThreshold && '長期待機',
    ].filter(Boolean);
    const object = {
      id: key, sourceId: row.id, patient: patient?.id ?? null, specialty: row.specialty.trim().toLowerCase(),
      consultant: row.consultant, referred: row.referred, procedure: row.procedure, priority: row.priority,
      minutes: row.minutes, overnight: row.overnight, equipment: row.equipment, weeks, ready: Boolean(linked && check.ready && !stale),
      readiness: !linked ? '未照合' : stale ? '更新期限超過' : check.ready ? '完了' : '未完了',
      preopRow: linked ? check.row : null, pendingUntil: row.choiceAfter,
      status: booking?.status ?? row.status, session: booking?.session ?? null, reasons, sourceRow: row.row,
      canonical: latest.get(row.id) === row,
    };
    pathways.push(object);
    if (object.canonical && reasons.length && ['waiting', 'deferred'].includes(object.status)) {
      const note = state.notes[row.id];
      alerts.push({ id: 'AL-' + key, pathway: key, reasons,
        acknowledged: note?.sourceRow === row.row && reasons.every(reason => note.reasons.includes(reason)) });
    }
  }
  const staff = new Map(raw.staff.map(s => [s.rosterKey, s]));
  const leaveByStaff = Map.groupBy(raw.staffLeave ?? [], row => row.care_professional_id);
  const anaesthetists = new Map((raw.anaesthetists ?? []).map(member => [member.id, member]));
  const sameDay = Map.groupBy(raw.sessions, row => row.day);
  const theatres = new Map(raw.theatres.map(r => [r.id, r]));
  const beds = new Map(raw.beds.map(b => [b.id, b]));
  const bySession = Map.groupBy(state.bookings.filter(b => b.status === 'booked'), b => b.session);
  const reservedBeds = Map.groupBy(state.bookings.filter(b => b.overnight && ['booked', 'completed'].includes(b.status)), b => b.session);
  const offers = new Map((state.offers ?? []).filter(activeOffer).map(offer => [offer.session, {id:offer.id, status:offer.status}]));
  const sessions = raw.sessions.map(s => {
    const surgeon = staff.get(s.rosterKey);
    const room = theatres.get(s.theatre);
    const bedGroup = beds.get(s.bedGroup);
    const bookings = bySession.get(s.id) ?? [];
    const usedBeds = reservedBeds.get(s.id)?.length ?? 0;
    const planned = bookings.reduce((sum, b) => sum + b.minutes, 0);
    const start = s.day - state.clock;
    const staffing = staffAvailability(surgeon, s, leaveByStaff.get(surgeon?.id));
    const assigned = s.anaesthetist_ids ?? [];
    const reserved = s.anaesthetist_required ? reservedAnaesthetists(s, sameDay.get(s.day)) : null;
    const covered = !reserved || assigned.some(id => anaesthetists.get(id)?.available && !reserved.has(id));
    const anaesthesia = { required:Boolean(s.anaesthetist_required), assigned, covered };
    const anaesthesiaIssue = !covered && (assigned.length ? '配置した麻酔担当が勤務不可または二重割当' : '必要な麻酔担当が未配置');
    const availability = Boolean(staffing.available && room?.working && covered);
    const offer = offers.get(s.id);
    return { ...s, date: dateAt(s.day), leadDays:start, staff:surgeon?.id ?? null, availability, site:room?.site ?? null, offer,
      allocationStatus:offer ? 'On Offer' : s.status ?? 'Active', consultantLeave:staffing.leave ?? null, anaesthesia,
      equipment: room?.equipment ?? [], beds: bedGroup?.capacity ?? 0, booked: bookings.length, planned,
      usedBeds, review: start < 0 ? null : start <= 14 ? 2 : start <= 28 ? 4 : start <= 42 ? 6 : null,
      issues: [!staffing.available && (staffing.leave ? '担当医がこの時間帯に不在' : '担当医不在'),
        anaesthesiaIssue, !room?.working && '設備停止', room?.working && !bedGroup?.capacity && '病床在庫なし',
        usedBeds > (bedGroup?.capacity ?? 0) && '入院予約数が病床枠を超過',
        start >= 0 && start <= 42 && planned < s.minutes * .65 && '利用時間が少ない'].filter(Boolean) };
  });
  return { pathways, alerts, sessions, feedClock: feed.clock, counts: {
    source: raw.epr.length, pathways: pathways.length, uniquePatients: new Set(pathways.map(p => p.patient).filter(Boolean)).size,
    unmatched: pathways.filter(p => !p.patient).length, incomplete: pathways.filter(p => !p.preopRow).length,
    duplicates: conflicts.size, ready: pathways.filter(p => p.ready).length,
  } };
}

export function metrics(view, state) {
  const waiting = view.pathways.filter(p => p.canonical && ['waiting', 'deferred'].includes(p.status));
  const future = view.sessions.filter(s => s.leadDays >= 0 && s.leadDays <= 84);
  const sessions = new Map(view.sessions.map(session => [session.id, session]));
  const usable = future.filter(s => s.availability).reduce((n, s) => n + s.minutes, 0);
  const booked = future.reduce((n, s) => n + (s.availability ? s.planned : 0), 0);
  return {
    waiting: waiting.length, longWait: waiting.filter(p => p.weeks >= state.design.lateThreshold).length,
    booked: view.pathways.filter(p => p.canonical && p.status === 'booked').length,
    utilization: usable ? Math.round(1000 * booked / usable) / 10 : 0,
    alerts: view.alerts.filter(a => !a.acknowledged).length,
    held: state.bookings.filter(b => b.status === 'booked' && sessions.has(b.session) && bookingIssue(b, sessions.get(b.session))).length,
    complete: state.bookings.filter(b => b.status === 'completed').length,
  };
}

export function bookingIssue(booking, session) {
  if (session?.anaesthesia?.covered === false) return '必要な麻酔担当を確保できません';
  if (!session?.availability) return '手術室または担当医が利用できません';
  if (booking.overnight && session.usedBeds > session.beds) return '入院予約数が病床枠を超えています';
  return null;
}

export function bookingPathIssue(row, state) {
  if (!row) return '対象Objectが見つかりません';
  if (!row.canonical) return 'EPRの履歴行は予約できません';
  if (!['waiting', 'deferred'].includes(row.status)) return '待機中の経路が必要です';
  const pending = state.writeback.find(r => r.pathway === row.sourceId && r.kind !== 'priority' && ['requested', 'applied'].includes(r.status));
  if (pending) {
    return pending.kind === 'remove' ? '削除申請中の経路は予約できません' : '更新申請をEPRから取り込むまで予約できません';
  }
  if (!row.patient || row.weeks === null) return '患者IDとRTT開始日の確認が必要です';
  if (!row.ready) return '有効なPre-op確認が必要です';
  return null;
}

export function constraint(row, session, reserved = [], state) {
  if (!session) return '対象Objectが見つかりません';
  const pathIssue = bookingPathIssue(row, state);
  if (pathIssue) return pathIssue;
  if (session.offer) return '振替処理中のセッションには予約できません';
  if (!session.anaesthesia.covered) return '必要な麻酔担当を確保できません';
  if (!session.availability || session.leadDays < 0 || session.leadDays > 84) return '手術室・担当医・日程の条件を満たしません';
  if (row.specialty !== session.specialty.toLowerCase() || row.consultant !== session.staff) return '診療科または担当医が一致しません';
  if (state.clock + session.leadDays < row.pendingUntil) return '患者都合による待機期間内です';
  if (!session.equipment.includes(row.equipment)) return '必要な設備がありません';
  if (row.minutes + session.planned + reserved.reduce((n, p) => n + p.minutes, 0) > session.minutes) return 'セッションの残り時間が不足しています';
  if (row.overnight && session.usedBeds + reserved.filter(p => p.overnight).length >= session.beds) return '病床が不足しています';
  const existingSessions = new Set(state.raw.sessions.filter(s => s.day === session.day).map(s => s.id));
  if (state.bookings.some(b => b.patient === row.patient && b.status === 'booked' && existingSessions.has(b.session))) return '同じ患者が同日に予約済みです';
  if (reserved.some(p => p.patient === row.patient)) return '同じ患者が候補に含まれています';
  return null;
}

export function candidates(rows, session, state, ranking = state.design.ranking) {
  return rows.filter(p => p.consultant === session?.staff).sort((a, b) =>
    (ranking === 'priority' ? a.priority.localeCompare(b.priority) : 0) ||
    (b.weeks ?? -1) - (a.weeks ?? -1) || a.id.localeCompare(b.id));
}

export function suggest(rows, session, state, ranking) {
  const offered = [];
  for (const row of candidates(rows, session, state, ranking)) {
    if (!constraint(row, session, offered, state)) offered.push(row);
  }
  return offered;
}

export function compare(state, view, days) {
  const legacy = build({ ...state, feed: null }, initialDesign);
  const options = [
    ['before', '台帳ベース', 'wait'],
    ['integrated', '統合・臨床優先', 'priority'],
    ['alternate', '統合・待機日数順', 'wait'],
  ];
  return options.map(([id, label, ranking]) => {
    const data = id === 'before' ? legacy : view;
    const sessions = data.sessions.filter(s => s.leadDays >= 0 && s.leadDays <= days && !s.offer);
    const trial = { ...state, bookings: [...state.bookings] };
    const used = new Set(state.bookings.filter(b => ['booked', 'completed'].includes(b.status)).map(b => b.pathway));
    let booked = 0;
    let minutes = 0;
    let weeks = 0;
    let over = 0;
    let priorityTwo = 0;
    let checked = 0;
    for (const session of sessions) {
      if (!session.availability) continue;
      const order = candidates(data.pathways, session, trial, ranking);
      const offered = [];
      for (const path of order) {
        if (used.has(path.sourceId)) continue;
        if (id === 'before') checked++;
        if (constraint(path, session, offered, trial)) continue;
        offered.push(path);
        used.add(path.sourceId);
        trial.bookings.push({ pathway: path.sourceId, patient: path.patient, session: session.id, status: 'booked' });
        booked++;
        minutes += path.minutes;
        weeks += path.weeks;
        over += Number(path.weeks >= state.design.lateThreshold);
        priorityTwo += Number(path.priority === 'P2');
      }
    }
    const availableMinutes = sessions.filter(s => s.availability).reduce((n, s) => n + s.minutes - s.planned, 0);
    return { id, label, booked, minutes, availableMinutes, utilization: availableMinutes ? Math.round(1000 * minutes / availableMinutes) / 10 : 0,
      averageWeeks: booked ? Math.round(weeks * 10 / booked) / 10 : null, over, priorityTwo, manualChecks: id === 'before' ? checked : null };
  });
}
