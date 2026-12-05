import { useEffect, useRef, useState } from 'react';
import { Button, Callout, Dialog, DialogBody, DialogFooter, HTMLSelect, Icon, InputGroup, Tag, TextArea } from '@blueprintjs/core';
import { bookingRequestReasons } from '../server/data.js';
import { TheatreDiary } from './diary.jsx';
import { OfferControls, OfferDetail, TaskControls, TaskDetail, TaskStatus, offerColumns } from './theatre.jsx';
import { DataTable, EvidenceButton, focusOnCompact, Heading, Json, Kpis, Loading, PagedTable, Status, Subnav, pathwayColumns, useApi } from './ui.jsx';

const subnav = [
  ['sessions', '手術セッション'], ['overview', '稼働状況'], ['diary', 'Diary'], ['pathways', '待機リスト'], ['poa', 'Pre-op'],
  ['alerts', 'Elective Alerts'], ['requests', 'Scheduling Requests'],
  ['theatreActions', 'Theatre Actions'], ['offers', 'Available Sessions'], ['writeback', 'Change Log'], ['bookings', '予約台帳'],
];
const taskNames = { diary:'手術日程', poa:'術前評価', alerts:'待機リストの警告', requests:'予約依頼',
  theatreActions:'手術枠の課題', offers:'振替募集', writeback:'変更申請' };
const compactTasks = subnav.map(([id, label]) => [id, taskNames[id] ?? label]);
const serviceOptions = ['', 'orthopaedics', 'general surgery', 'urology', 'ent', 'gynaecology', 'ophthalmology'];
const sessionColumns = [
  ['id', 'リストID', s => s.id], ['date', '日時', s => s.date.slice(5).replace('-', '/') + ' · ' + s.slot],
  ['specialty', '診療科'], ['theatre', '手術室'], ['review', 'レビュー', s => s.review ? <Tag minimal>{s.review}週</Tag> : '—'],
  ['planned', '予約時間', s => <div className="capacity"><span>{s.planned}/{s.minutes}分</span><meter min="0" max={s.minutes} value={s.planned} /></div>],
  ['availability', '状態', s => <span className={'dot-label ' + (s.availability ? 'available' : 'unavailable')}>{s.availability ? '稼働可' : '要対応'}</span>],
];
const alertColumns = [
  ['pathway', '経路ID'], ['reasons', '検知された項目', a => a.reasons.join(' ／ ')],
  ['acknowledged', '検証', a => <Tag minimal intent={a.acknowledged ? 'success' : 'warning'}>{a.acknowledged ? '確認済み' : '未確認'}</Tag>],
];
const writeColumns = [
  ['pathway', '経路ID'], ['kind', '申請内容', w => ({
    remove:'待機リストからの削除', priority:'優先度を ' + (w.changes?.priority ?? w.priority) + ' に変更',
    availability:'患者の予約可能日を更新', consultant:'担当医を ' + w.changes?.consultant + ' に変更',
  })[w.kind]],
  ['requester', '申請者'], ['status', '進捗', w => <Status value={w.status} />],
];
const bookingColumns = [
  ['pathway', '経路ID'], ['session', 'セッション'], ['minutes', '予定分'], ['status', '状態', b => <Status value={b.status} />],
];
const requestColumns = [
  ['pathway', '経路ID'], ['session', 'セッション', row => row.session ?? '未割当'], ['reviewedBy', 'レビュー担当'],
  ['status', '進捗', row => <Status value={row.status} />], ['reasonCode', '依頼理由'], ['reason', '差し戻し理由'],
];
const theatreColumns = [
  ['session','リストID'], ['type','アクション'], ['week','時点', row => row.week ? row.week + '週' : row.initiatedOn], ['role','担当'],
  ['issues','課題・進捗', row => row.issues ? row.issues.join(' / ') : row.kind === 'task' ? <TaskStatus status={row.status} /> : <Status value={row.status} />],
];
const extraPathwayColumns = [['patient','患者ID'], ['consultant','担当医'], ['referred','RTT開始日']];
const viewStorage = 'lab-operational-views';

function SavedViews({ ctx, mode, fields, columns, order, updateOrder, restore }) {
  const [saved, setSaved] = useState(() => JSON.parse(localStorage.getItem(viewStorage) ?? '{}'));
  const [name, setName] = useState('');
  const key = ctx.role + '/' + mode;
  const options = saved[key] ?? {};
  return <details className="view-controls">
    <summary>表示列と保存ビュー</summary>
    <div className="setting-grid">
      <div>{columns.slice(1).map(([id, label]) => {
        const index = order.indexOf(id);
        return <div className="inline gap view-column" key={id}>
          <label><input type="checkbox" checked={index >= 0} onChange={() => updateOrder(index < 0 ? [...order,id] : order.filter(item => item !== id))} /> {label}</label>
          <Button size="small" variant="minimal" aria-label={label + 'を左へ'} icon="chevron-left" disabled={index < 2} onClick={() => {
            const next = [...order];
            [next[index - 1], next[index]] = [next[index], next[index - 1]];
            updateOrder(next);
          }} />
        </div>;
      })}</div>
      <div>
        <label className="field">保存したビュー<HTMLSelect aria-label="保存したビュー" fill value="" options={[{value:'',label:'選択…'}, ...Object.keys(options)]}
          onChange={event => restore(options[event.target.value])} /></label>
        <label className="field">ビュー名<InputGroup maxLength={40} value={name} onChange={event => setName(event.target.value)} /></label>
        <Button icon="floppy-disk" disabled={!name.trim()} onClick={() => {
          const next = { ...saved, [key]: { ...options, [name.trim()]: { ...fields, order } } };
          localStorage.setItem(viewStorage, JSON.stringify(next));
          setSaved(next);
          setName('');
        }}>表示を保存</Button>
      </div>
    </div>
  </details>;
}

export function PathwayDetail({ id, ctx, raw = true, canRequest = false, canChange = canRequest, workshop }) {
  const [bookingFor, setBookingFor] = useState(null);
  const { data: path, error } = useApi(id ? 'pathway/' + encodeURIComponent(id) : null, ctx.version);
  if (!id) return <div className="empty muted">経路を選択すると、Object・Link・ソースを検査できます。</div>;
  if (!path) return <Loading error={error} />;
  return <>
    <div className="detail-caption"><span className="eyebrow">{ctx.summary.design.pathwayLabel}</span><Status value={path.status} /></div>
    <h2>{path.id}</h2><p>{path.procedure} · {path.specialty}</p>
    <dl className="facts">
      <div><dt>{ctx.summary.design.patientLabel}</dt><dd>{path.patient ?? '未照合'}</dd></div>
      <div><dt>RTT開始日</dt><dd>{path.referred ?? '欠損'}</dd></div>
      <div><dt>優先度 / 待機</dt><dd>{path.priority} / {path.weeks ?? '—'}週</dd></div>
      <div><dt>Pre-op</dt><dd>{path.readiness}</dd></div>
      <div><dt>必要時間・設備</dt><dd>{path.minutes}分 · {path.equipment}</dd></div>
      <div><dt>医師</dt><dd>{path.consultant}</dd></div>
      <div><dt>予約先</dt><dd>{path.session ?? '—'}</dd></div>
    </dl>
    {path.reasons.map(text => <p className="detail-issue" key={text}><Icon icon="warning-sign" size={12} /> {text}</p>)}
    {canRequest && path.canonical && ['waiting','deferred'].includes(path.status) && <>
      <div className="actions"><Button icon="add" onClick={() => setBookingFor(path.id)}>予約依頼を作成</Button>
        <EvidenceButton id="bookingDemo" open={ctx.openEvidence} /></div>
      {bookingFor === path.id && <BookingRequestForm path={path} ctx={ctx} workshop={workshop} close={() => setBookingFor(null)} />}
    </>}
    {canChange && path.canonical && ['waiting','deferred'].includes(path.status) && <PathwayChanges key={path.id} path={path} ctx={ctx} />}
    {raw && <details><summary>Link とEPRソース</summary><Json value={{ links: path.links, epr: path.source }} /></details>}
    <EvidenceButton id="workflow" open={ctx.openEvidence} />
  </>;
}

const bookingSessionOptions = rows => rows.map(({ id, date, slot, theatre }) =>
  ({ value:id, label:`${id} · ${date} · ${slot} · ${theatre}` }));

function BookingRequestForm({ path, ctx, close, workshop }) {
  const options = useApi('booking-options/' + encodeURIComponent(path.id), ctx.version);
  const [session, setSession] = useState('');
  const [reasonCode, setReasonCode] = useState('');
  const [comment, setComment] = useState('');
  const choices = bookingSessionOptions(options.data?.sessions ?? []);
  const validSession = !session || choices.some(choice => choice.value === session);
  return <Dialog title="予約依頼を作成" isOpen onClose={close}>
    <DialogBody>
      <p>{path.id} · {path.consultant} · {path.minutes}分</p>
      {!options.data ? <Loading error={options.error} /> : options.data.issue ? <Callout intent="warning">{options.data.issue}</Callout> : <>
        <label className="field">希望セッション<HTMLSelect aria-label="希望セッション" fill value={session}
          options={[{value:'',label:'指定せず予約担当へ'}, ...choices,
            ...(!validSession ? [{value:session,label:session + '（利用不可）',disabled:true}] : [])]} onChange={e => setSession(e.target.value)} /></label>
        {!validSession && <Callout intent="warning">選んだ枠を使えなくなりました。希望セッションを選び直してください。</Callout>}
        <label className="field">依頼理由<HTMLSelect aria-label="依頼理由" fill value={reasonCode}
          options={[{value:'',label:'指定なし'}, ...bookingRequestReasons]} onChange={e => setReasonCode(e.target.value)} /></label>
        <label className="field">コメント（任意）<TextArea fill value={comment} maxLength={500} onChange={e => setComment(e.target.value)} /></label>
      </>}
    </DialogBody>
    <DialogFooter actions={<>
      <Button onClick={close}>閉じる</Button>
      <Button intent="primary" disabled={!options.data || Boolean(options.data.issue) || !validSession || ctx.busy} onClick={async () => {
        const result = await ctx.act({ kind:'review', id:path.id, session:session || null, reasonCode:reasonCode || undefined,
          comment:comment.trim() || undefined, workshop });
        if (!result) return;
        close();
        ctx.navigate('operations', 'requests', result.result.request);
      }}>レビューして依頼</Button>
    </>} />
  </Dialog>;
}

function PathwayChanges({ path, ctx }) {
  const [days, setDays] = useState('7');
  const [consultant, setConsultant] = useState('');
  const staff = useApi('staff?limit=50', ctx.version);
  const choices = staff.data?.rows.filter(member => member.id !== path.consultant && member.specialty.toLowerCase() === path.specialty) ?? [];
  return <details>
    <summary>待機リストの変更を申請</summary>
    <label className="field">予約可能になる時期<HTMLSelect aria-label="予約可能になる時期" fill value={days}
      options={[{value:'0',label:'今日から'}, ...[7,14,28].map(n => ({value:String(n),label:n + '日後'}))]}
      onChange={event => setDays(event.target.value)} /></label>
    <Button disabled={ctx.busy} onClick={() => ctx.act({ kind:'requestChange', id:path.id, change:'availability', days:Number(days) })}>予約可能日の変更を申請</Button>
    <label className="field">新しい担当医<HTMLSelect aria-label="新しい担当医" fill value={consultant}
      options={[{value:'',label:'選択…'}, ...choices.map(member => member.id)]}
      onChange={event => setConsultant(event.target.value)} /></label>
    <Button disabled={!consultant || ctx.busy}
      onClick={() => ctx.act({ kind:'requestChange', id:path.id, change:'consultant', consultant })}>担当医の変更を申請</Button>
  </details>;
}

function TheatreOverview({ ctx, staffList }) {
  const [days, setDays] = useState(42);
  const [site, setSite] = useState('');
  const [staff, setStaff] = useState('');
  const [cell, setCell] = useState('');
  const query = new URLSearchParams({ days, site, staff });
  const { data, error } = useApi('capacity?' + query, ctx.version);
  const cells = Object.fromEntries((data ?? []).map(row => [row.key, row]));
  const specialties = [...new Set(staffList.map(row => row.specialty))];
  const weeks = Array.from({ length:days / 7 }, (_, index) => index);
  return <section className="panel">
    <div className="panel-header"><div><h2>Theatre Sessions Overview</h2><small>利用可能な手術室時間のうち予約済みの割合</small></div>
      <EvidenceButton id="theatreDemo" open={ctx.openEvidence} /></div>
    <div className="filters">
      <HTMLSelect aria-label="表示期間" value={days} onChange={e => { setDays(Number(e.target.value)); setCell(''); }}
        options={[14,28,42,84].map(value => ({value,label:value / 7 + '週間'}))} />
      <HTMLSelect aria-label="拠点" value={site} onChange={e => { setSite(e.target.value); setCell(''); }}
        options={['','Riverside','North Annex'].map(value => ({value,label:value || '全拠点'}))} />
      <HTMLSelect aria-label="担当医" value={staff} onChange={e => { setStaff(e.target.value); setCell(''); }}
        options={[{value:'',label:'全担当医'}, ...staffList.map(row => ({value:row.id,label:row.id}))]} />
    </div>
    {data ? <div className="table-scroll"><table className="capacity-map" aria-label="診療科別・週別の計画稼働率">
      <thead><tr><th scope="col">診療科</th>{weeks.map(week => <th scope="col" key={week}>{week + 1}週目</th>)}</tr></thead>
      <tbody>{specialties.map(service => <tr key={service}><th scope="row">{service}</th>{weeks.map(week => {
        const key = service + '/' + week;
        const point = cells[key];
        return <td key={week}>{point ? <button type="button" aria-pressed={cell === key} onClick={() => setCell(key)}
          title={point.planned + ' / ' + point.capacity + ' 分'} style={{ '--cell-fill': (point.percent ?? 0) + '%' }}>
          {point.percent === null ? '停止' : point.percent + '%'}</button> : '—'}</td>;
      })}</tr>)}</tbody>
    </table></div> : <Loading error={error} />}
    {cells[cell] && <div className="detail"><h3>{cell.split('/')[0]} · セッション内訳</h3>
      <DataTable rows={cells[cell].sessions} columns={[[ 'id','リストID' ],['date','日付' ],['theatre','手術室' ],['staff','担当医' ],
        ['planned','予約分' ],['minutes','予定分' ],['availability','状態', row => row.availability ? '稼働可' : '要対応']]}
        onSelect={row => ctx.navigate('operations','sessions',row.id)} />
    </div>}
  </section>;
}

export function SessionDetail({ id, ctx, initialPath }) {
  const { data: session, error } = useApi('session/' + encodeURIComponent(id), ctx.version);
  const [picked, setPicked] = useState(initialPath ?? '');
  if (!session) return <Loading error={error} />;
  const selected = session.suggested.some(row => row.id === picked) ? picked : session.suggested[0]?.id ?? '';
  const row = session.suggested.find(p => p.id === selected);
  const reviewed = session.requests.some(r => r.objectId === selected && r.authorized);
  const canReview = ctx.summary.availableRoles.review.includes(ctx.role);
  const canBook = ctx.summary.availableRoles.book.includes(ctx.role);
  return <>
    <div className="detail-caption"><span className="eyebrow">Theatre Session</span><Tag minimal intent={session.availability ? 'success' : 'danger'}>{session.availability ? '稼働可' : '要対応'}</Tag></div>
    <h2>{session.id} <span className="detail-separator">/</span> {session.specialty}</h2>
    <p>{session.date} · {session.slot} · {session.theatre}</p>
    <dl className="facts">
      <div><dt>担当医</dt><dd>{session.staff ?? '未照合'}</dd></div>
      {session.anaesthesia.required && <div><dt>麻酔担当</dt><dd>{session.anaesthesia.assigned.join(' / ') || '未配置'}</dd></div>}
      {session.anaesthesia.required === null && <div><dt>麻酔担当</dt><dd>要否未設定</dd></div>}
      <div><dt>残り時間</dt><dd>{session.minutes - session.planned}分</dd></div>
      <div><dt>病床枠</dt><dd>{Math.max(0, session.beds - session.usedBeds)}床</dd></div>
      <div><dt>レビュー</dt><dd>{session.review ? session.review + '週' : '対象外'}</dd></div>
      <div><dt>手術枠の配分</dt><dd>{session.allocationStatus}</dd></div>
    </dl>
    {session.issues.length > 0 && <div className="issue-box"><Icon icon="warning-sign" size={14} /><div><strong>レビュー項目</strong>
      <div>{session.issues.join(' / ')}</div></div></div>}
    <div className="section-title"><h3>予約候補</h3><EvidenceButton id="dpia" open={ctx.openEvidence} /></div>
    {session.suggested.length ? <>
      <label className="field">このセッションの候補
        <HTMLSelect value={selected} onChange={event => setPicked(event.target.value)} fill
          options={session.suggested.map(p => ({ value: p.id, label: p.id + ' · ' + p.priority + ' · ' + p.minutes + '分' }))} />
      </label>
      {row && <p className="muted small">{row.procedure} · RTT {row.weeks}週 · {row.overnight ? '入院枠使用' : '日帰り'} · {row.readiness}</p>}
      {reviewed && <p className="good small">臨床レビュー済み</p>}
    </> : <p className="muted">現在の制約に合う候補はありません。</p>}
    {row && !(reviewed ? canBook : canReview) && <p className="action-context">
      {reviewed ? '予約確定は予約担当が行います。' : '臨床レビューは臨床担当が行います。'}{' '}
      <button type="button" className="text-button" onClick={() => document.getElementById('lab-role')?.focus()}>視点を切り替える</button>
    </p>}
    <div className="actions">
      <Button intent={!reviewed && canReview ? 'primary' : 'none'} icon="tick" disabled={!row || ctx.busy} onClick={() => ctx.act({ kind: 'review', id: selected, session: id })}>臨床レビュー</Button>
      <Button intent={reviewed && canBook ? 'primary' : 'none'} icon="calendar" disabled={!row || ctx.busy} onClick={() => ctx.act({ kind: 'book', id: selected, session: id })}>予約確定</Button>
    </div>
    <div className="detail-foot">
      <Button variant="minimal" size="small" icon="clipboard" disabled={!session.review || ctx.busy}
        onClick={() => ctx.act({ kind: 'theatreReview', id })}>6-4-2 レビューを記録</Button>
      <Button variant="minimal" size="small" icon="flash" onClick={() => ctx.navigate('platform', 'ai', id)}>AIPで確認</Button>
      {!session.offer && <OfferControls key={'offer/' + id} session={session} ctx={ctx} />}
    </div>
    {session.offer && <OfferControls key={'offer/' + id} session={session} ctx={ctx} />}
    <TaskControls key={'task/' + id} session={session} ctx={ctx} />
    {(session.requests.length > 0 || session.bookings.length > 0 || Object.keys(session.reviews).length > 0) &&
      <details><summary>このセッションの履歴</summary><Json value={{ reviewed: session.reviews, requests: session.requests, bookings: session.bookings }} /></details>}
  </>;
}

export function Operations({ ctx }) {
  const modeTab = subnav.some(([id]) => id === ctx.tab) ? ctx.tab : 'sessions';
  const [text, setText] = useState('');
  const [filter, setFilter] = useState('all');
  const [specialty, setSpecialty] = useState('');
  const [site, setSite] = useState('');
  const [staff, setStaff] = useState('');
  const [orders, setOrders] = useState({});
  const staffList = useApi('staff?limit=50', ctx.version).data?.rows ?? [];
  const [selected, setSelected] = useState(null);
  const [priority, setPriority] = useState('P3');
  const listPanel = useRef(null);
  const detailPanel = useRef(null);
  useEffect(() => {
    if (ctx.target) focusOnCompact(detailPanel);
  }, [modeTab, ctx.target]);
  const showServices = ctx.summary.preferences.workflow === 'Service worklists';
  const selectedId = typeof selected === 'object' ? selected?.id : selected;
  const isSessions = modeTab === 'sessions';
  const isPoa = modeTab === 'poa';
  const isPaths = modeTab === 'pathways' || isPoa;
  const isAlerts = modeTab === 'alerts';
  const isWrites = modeTab === 'writeback';
  const isRequests = modeTab === 'requests';
  const isTheatre = modeTab === 'theatreActions';
  const isOffers = modeTab === 'offers';
  const serviceQueue = isPaths && showServices;
  const selectedSpecialty = serviceQueue && !specialty ? serviceOptions[1] : specialty;
  const sessionId = ctx.target ?? 'L-001';
  const switchTab = id => {
    setSelected(null);
    setText('');
    setFilter('all');
    setSpecialty('');
    setSite('');
    setStaff('');
    ctx.navigate('operations', id);
  };
  const query = isSessions ? { q: text, site, specialty, staff } :
    isAlerts ? { q: text, filter: filter === 'showAll' ? 'all' : 'open' } :
      isPaths ? { q:text, filter, staff, specialty:selectedSpecialty, ...(isPoa ? { poa:'incomplete' } : {}) } :
        isOffers ? { q:text, filter:filter === 'showAll' ? 'all' : 'open' } :
          isTheatre ? { q:text, filter, role:ctx.role } : { q:text };
  const baseColumns = isSessions ? sessionColumns : isPaths ? pathwayColumns : isAlerts ? alertColumns : isWrites ? writeColumns :
    isRequests ? requestColumns : isTheatre ? theatreColumns : isOffers ? offerColumns : bookingColumns;
  const columnChoices = isPaths ? [...baseColumns, ...extraPathwayColumns] : baseColumns;
  const order = orders[modeTab] ?? baseColumns.map(([key]) => key);
  const updateOrder = value => setOrders(prior => ({ ...prior, [modeTab]:value }));
  return <>
    <Heading eyebrow="NHS FEDERATED DATA PLATFORM / INPATIENTS" title="Inpatient Care Coordination"
      description="待機リストを検証し、患者の準備状況と手術室の空きを一つの業務画面で確認する。">
      <Button icon="flows" onClick={() => ctx.navigate('explorer')}>処理を追跡</Button>
      <EvidenceButton id="sussex" open={ctx.openEvidence} />
    </Heading>
    <Subnav tabs={subnav} compact={compactTasks} current={modeTab} change={switchTab} label="業務を選ぶ" />
    <details className="stats-details"><summary>待機件数・予約数・稼働率を見る</summary><Kpis summary={ctx.summary} /></details>
    {modeTab === 'overview' ? <TheatreOverview ctx={ctx} staffList={staffList} /> :
      modeTab === 'diary' ? <TheatreDiary ctx={ctx} staffList={staffList} /> : <section className="split ops-split">
      <div className="panel overview-list" ref={listPanel} tabIndex={-1}>
        <div className="panel-header">
          <div><h2>{subnav.find(([key]) => key === modeTab)[1]}</h2>
            <small>{isSessions ? 'Assisted Theatre Scheduling · 最大12週間' :
              isPoa ? '術前評価が未完了・未照合の待機経路' : isPaths ? (showServices ? '診療科別の作業リスト' : '共有待機リスト') :
              isAlerts ? '検証から変更申請へ' : isWrites ? '申請、EPR適用、取込照合' : isRequests ? '臨床レビューから予約チームへ' :
                isTheatre ? '手術枠の課題、6-4-2レビュー、振替依頼' : isOffers ? '振替の募集・承認・手術台帳への適用' : '予約・取消・実施の記録'}</small>
          </div>
          <Tag minimal intent="primary">合成データ</Tag>
        </div>
        <p className="table-hint">行を選ぶと詳細が開きます。表は横にスクロールできます。</p>
        {isSessions && <div className="filters starter-jump"><Button variant="minimal" icon="arrow-down" onClick={() => focusOnCompact(detailPanel)}>
          {sessionId} の詳細へ
        </Button></div>}
        <div className="filters">
          <InputGroup type="search" aria-label="ID・診療科を検索" placeholder="ID・診療科を検索" leftIcon="search" value={text} onChange={event => setText(event.target.value)} />
          {isPaths && !isPoa && <HTMLSelect aria-label="待機状態" value={filter} onChange={event => setFilter(event.target.value)}
            options={[['all','すべて'],['waiting','待機中'],['deferred','保留'],['booked','予約済み'],['completed','実施済み'],['removed','削除済み']].map(([value,label]) => ({ value,label }))} />}
          {isSessions && <HTMLSelect aria-label="拠点" value={site} onChange={e => setSite(e.target.value)}
            options={['','Riverside','North Annex'].map(value => ({ value,label:value || '全拠点' }))} />}
          {(isSessions || isPaths) && <HTMLSelect aria-label="診療科" value={selectedSpecialty} onChange={e => setSpecialty(e.target.value)}
            options={(serviceQueue ? serviceOptions.slice(1) : serviceOptions).map(value => ({ value, label: value || '全診療科' }))} />}
          {(isSessions || isPaths) && <HTMLSelect aria-label="担当医" value={staff} onChange={e => setStaff(e.target.value)}
            options={[{value:'',label:'全担当医'}, ...staffList.map(row => ({value:row.id,label:row.id}))]} />}
          {isAlerts && <Button active={filter === 'showAll'} onClick={() => setFilter(filter === 'showAll' ? 'all' : 'showAll')}>確認済みも表示</Button>}
          {isOffers && <Button active={filter === 'showAll'} onClick={() => setFilter(filter === 'showAll' ? 'all' : 'showAll')}>処理済みも表示</Button>}
          {isTheatre && <Button aria-pressed={filter === 'assigned'} active={filter === 'assigned'}
            onClick={() => setFilter(filter === 'assigned' ? 'all' : 'assigned')}>自分の担当・対応待ち</Button>}
        </div>
        {(isSessions || isPaths) && <SavedViews key={'views/' + modeTab} ctx={ctx} mode={modeTab} columns={columnChoices} order={order} updateOrder={updateOrder}
          fields={{ text, filter, specialty, site, staff }} restore={view => {
            if (!view) return;
            setText(view.text); setFilter(view.filter); setSpecialty(view.specialty); setSite(view.site); setStaff(view.staff);
            updateOrder(view.order);
          }} />}
        <PagedTable key={'table/' + modeTab} route={isPoa ? 'pathways' : modeTab} query={query} version={ctx.version}
          columns={order.map(id => columnChoices.find(([key]) => key === id)).filter(Boolean)}
          selected={isSessions ? sessionId : isRequests || isOffers || isTheatre || isWrites ? ctx.target : selectedId}
          onSelect={row => {
            focusOnCompact(detailPanel);
            if (isRequests || isOffers || isSessions || isWrites) ctx.navigate('operations', modeTab, row.id);
            else if (isTheatre && row.kind === 'offer') ctx.navigate('operations', 'offers', row.id);
            else if (isTheatre && row.kind === 'task') ctx.navigate('operations', modeTab, row.id);
            else if (isTheatre) ctx.navigate('operations', 'sessions', row.session);
            else setSelected(isPaths ? row.id : row);
          }} />
      </div>
      <aside className="panel detail" aria-label="業務詳細" ref={detailPanel} tabIndex={-1}>
        <Button className="detail-jump" variant="minimal" icon="arrow-up" onClick={() => focusOnCompact(listPanel)}>一覧に戻る</Button>
        {isSessions ? <SessionDetail key={sessionId} id={sessionId} ctx={ctx} /> :
          isPaths ? <PathwayDetail id={selectedId ?? ctx.target} ctx={ctx} canRequest /> :
          isAlerts ? selected ? <>
            <PathwayDetail id={selected.pathway} ctx={ctx} raw={false} />
            <div className="section-title"><h3>検証結果を記録</h3></div>
            <div className="actions">
              <Button onClick={() => ctx.act({ kind: 'alert', id: selected.pathway, outcome: 'note' })}>確認のみ</Button>
              <Button intent="warning" onClick={() => ctx.act({ kind: 'alert', id: selected.pathway, outcome: 'remove' })}>削除を申請</Button>
            </div>
            <div className="actions">
              <HTMLSelect aria-label="申請する優先度" value={priority} options={['P2','P3','P4']} onChange={e => setPriority(e.target.value)} />
              <Button onClick={() => ctx.act({ kind: 'alert', id: selected.pathway, outcome: 'priority', priority })}>優先度変更を申請</Button>
            </div>
          </> : <div className="empty muted">アラートを選択してください。</div> :
          isWrites ? <WriteDetail id={ctx.target} ctx={ctx} /> :
          isRequests ? <RequestDetail key={ctx.target} id={ctx.target} ctx={ctx} /> :
          isOffers ? <OfferDetail key={ctx.target} id={ctx.target} ctx={ctx} /> :
          isTheatre ? ctx.target ? <TaskDetail key={ctx.target} id={ctx.target} ctx={ctx} /> :
            <div className="empty muted">手術枠の課題またはレビュー記録を選択してください。</div> : <BookingDetail selection={selected} ctx={ctx} />}
      </aside>
    </section>}
  </>;
}

function RequestDetail({ id, ctx }) {
  const { data:request, error } = useApi(id ? 'request/' + encodeURIComponent(id) : null, ctx.version);
  const [reason, setReason] = useState('条件の確認が必要');
  const [assignment, setAssignment] = useState('');
  const unassigned = request?.session === null;
  const options = useApi(request?.authorized ? 'booking-options/' + encodeURIComponent(request.objectId) : null, ctx.version);
  if (!id) return <div className="empty muted">予約依頼を選択してください。</div>;
  if (!request) return <Loading error={error} />;
  const choices = bookingSessionOptions(options.data?.sessions ?? []);
  const session = choices.find(choice => choice.value === (unassigned ? assignment : request.session))?.value;
  return <>
    <div className="detail-caption"><span className="eyebrow">Scheduling Request</span><Status value={request.status} /></div>
    <dl className="facts">
      <div><dt>希望セッション</dt><dd>{(request.requestedSession === undefined ? request.session : request.requestedSession) ?? '指定なし'}</dd></div>
      <div><dt>確定セッション</dt><dd>{request.status === 'booked' ? request.session : '—'}</dd></div>
      <div><dt>レビュー担当</dt><dd>{ctx.summary.roles[request.reviewedBy] ?? request.reviewedBy}</dd></div>
      {request.consultant && <div><dt>依頼時の担当医</dt><dd>{request.consultant}</dd></div>}
      {request.reasonCode && <div><dt>依頼理由</dt><dd>{request.reasonCode}</dd></div>}
      {request.comment && <div><dt>コメント</dt><dd>{request.comment}</dd></div>}
      {request.reason && <div><dt>差し戻し理由</dt><dd>{request.reason}</dd></div>}
    </dl>
    <PathwayDetail id={request.objectId} ctx={ctx} raw={false} />
    {request.status === 'reviewed' && !request.authorized && <Callout intent="warning">現在の経路・担当医・権限では、このレビューを使用できません。</Callout>}
    {request.authorized && (!options.data ? <Loading error={options.error} /> :
      unassigned && choices.length ? <label className="field">割り当てるセッション<HTMLSelect aria-label="割り当てるセッション" fill value={session ?? ''}
        options={[{value:'',label:'選択…'}, ...choices]} onChange={e => setAssignment(e.target.value)} /></label> :
      !session && <Callout intent="warning">{options.data.issue ?? (unassigned ? '現在の制約で利用できる枠がありません。' : '希望セッションは現在利用できません。')}</Callout>)}
    <Button disabled={!request.authorized || !session || ctx.busy} intent="primary" icon="calendar"
      onClick={() => ctx.act({ kind:'book', id:request.objectId, session, request:request.id })}>依頼を確定</Button>
    <label className="field">差し戻し理由<HTMLSelect fill value={reason} options={['条件の確認が必要', '利用不可になった', '患者の希望時期が変わった']}
      onChange={e => setReason(e.target.value)} /></label>
    <Button disabled={request.status !== 'reviewed' || ctx.busy} onClick={() => ctx.act({ kind:'declineRequest', id:request.id, reason })}>差し戻す</Button>
  </>;
}

function WriteDetail({ id, ctx }) {
  const { data, error } = useApi(id ? 'writeback?q=' + encodeURIComponent(id) : null, ctx.version);
  if (!id) return <div className="empty muted">処理する変更申請を選択してください。</div>;
  if (!data) return <Loading error={error} />;
  const row = data.rows.find(item => item.id === id);
  if (!row) return <div className="empty muted">変更申請が見つかりません。</div>;
  return <>
    <h2>{row.pathway}</h2><Status value={row.status} />
    <p className="muted">{row.reason ? row.reason + '。現行の経路から変更を申請し直せます。' : '品質担当が元システムで更新した後、次の取込が反映を照合します。'}</p>
    <Json value={row} /><div className="actions">
      <Button icon="edit" disabled={row.status !== 'requested' || ctx.busy} onClick={() => ctx.act({ kind: 'apply', id: row.id })}>EPRに適用</Button>
      <Button icon="cloud-download" disabled={ctx.busy} onClick={() => ctx.act({ kind: 'run' })}>再取込して照合</Button>
    </div>
  </>;
}

function BookingDetail({ selection, ctx }) {
  const result = useApi(selection ? 'bookings?q=' + selection.id : null, ctx.version);
  if (!selection) return <div className="empty muted">予約を選択してください。</div>;
  const row = result.data?.rows?.[0] ?? selection;
  return <>
    <h2>{row.pathway}</h2><Status value={row.status} /><p>{row.session} · {row.minutes}分</p>
    <Callout>予約は模擬予約台帳に保存されます。実施を記録すると、経路とKPIに反映されます。</Callout>
    <div className="actions">
      <Button disabled={row.status !== 'booked' || ctx.busy} onClick={() => ctx.act({ kind: 'cancel', id: row.id })}>予約を取消</Button>
      <Button disabled={row.status !== 'booked' || ctx.busy} intent="primary" onClick={() => ctx.act({ kind: 'complete', id: row.id })}>実施を記録</Button>
    </div>
  </>;
}
