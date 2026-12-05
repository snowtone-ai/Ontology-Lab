import { useRef, useState } from 'react';
import { Button, HTMLSelect } from '@blueprintjs/core';
import { specialties } from '../server/data.js';
import { DataTable, EvidenceButton, focusOnCompact, Loading, useApi } from './ui.jsx';

const formatDate = new Intl.DateTimeFormat('ja-JP', { month:'numeric', day:'numeric', weekday:'short', timeZone:'UTC' });
const slotLabels = { AM:'午前', PM:'午後' };
const sessionStatus = row => row.allocationStatus === 'On Offer' ? '振替処理中' : row.availability ? '稼働可' : '要対応';

export function TheatreDiary({ ctx, staffList }) {
  const [week, setWeek] = useState(0);
  const [site, setSite] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [staff, setStaff] = useState('');
  const [picked, setPicked] = useState('');
  const weekPanel = useRef(null);
  const diaryDetail = useRef(null);
  const query = new URLSearchParams({ week, site, specialty, staff });
  const { data, error } = useApi('diary?' + query, ctx.version);
  const selected = data?.sessions.find(row => row.id === picked) ?? data?.sessions[0];
  const cells = Map.groupBy(data?.sessions ?? [], row => row.date + '/' + row.slot);
  const changeWeek = value => { setWeek(value); setPicked(''); };
  return <section className="split ops-split">
    <div className="panel" ref={weekPanel} tabIndex={-1}>
      <div className="panel-header"><div><h2>Theatre Diary</h2><small>手術枠の予約、術前評価、担当医の勤務状況</small></div>
        <EvidenceButton id="diary" open={ctx.openEvidence} /></div>
      <div className="filters">
        <Button icon="chevron-left" disabled={week === 0} onClick={() => changeWeek(week - 1)}>前の7日</Button>
        <Button icon="chevron-right" disabled={week === 11} onClick={() => changeWeek(week + 1)}>次の7日</Button>
        <Button variant="minimal" disabled={week === 0} onClick={() => changeWeek(0)}>今日へ</Button>
      </div>
      <div className="filters">
        <HTMLSelect aria-label="拠点" value={site} onChange={e => setSite(e.target.value)}
          options={['', 'Riverside', 'North Annex'].map(value => ({value,label:value || '全拠点'}))} />
        <HTMLSelect aria-label="診療科" value={specialty} onChange={e => setSpecialty(e.target.value)}
          options={['', ...specialties].map(value => ({value,label:value || '全診療科'}))} />
        <HTMLSelect aria-label="担当医" value={staff} onChange={e => setStaff(e.target.value)}
          options={[{value:'',label:'全担当医'}, ...staffList.map(({ id }) => ({value:id,label:id}))]} />
      </div>
      <p className="table-hint">日程を横にスクロールして手術枠を選びます。</p>
      {data ? <div className="table-scroll" role="region" tabIndex={0} aria-label="週間日程。横にスクロールできます">
        <table className="diary" aria-label="午前・午後別の7日間の手術枠">
          <thead><tr><th scope="col">時間帯</th>{data.dates.map(date => <th scope="col" key={date}><time dateTime={date}>{formatDate.format(new Date(date))}</time></th>)}</tr></thead>
          <tbody>{Object.entries(slotLabels).map(([slot,label]) => <tr key={slot}>
            <th scope="row">{label}</th>{data.dates.map(date => <td key={date}>
              {(cells.get(date + '/' + slot) ?? []).map(row => <button key={row.id} type="button" className="diary-session"
                aria-label={`${row.id} ${row.theatre} ${row.staff ?? '担当医未照合'}`} aria-pressed={row.id === selected?.id} onClick={() => { setPicked(row.id); focusOnCompact(diaryDetail); }}>
                <strong>{row.id}</strong><span>{row.theatre} · {row.staff ?? '未照合'}</span>
                <span>{row.planned}/{row.minutes}分</span><span className={sessionStatus(row) === '稼働可' ? 'good' : 'detail-issue'}>{sessionStatus(row)}</span>
              </button>)}
            </td>)}
          </tr>)}</tbody>
        </table>
      </div> : <Loading error={error} />}
    </div>
    <aside className="panel detail" aria-label="手術日程の詳細" ref={diaryDetail} tabIndex={-1}>
      <Button className="detail-jump" variant="minimal" icon="arrow-up" onClick={() => focusOnCompact(weekPanel)}>週間日程に戻る</Button>
      {selected ? <DiaryDetail key={selected.id} id={selected.id} ctx={ctx} /> : data && <div className="empty muted">この期間と条件に合う手術枠はありません。</div>}
    </aside>
  </section>;
}

function DiaryDetail({ id, ctx }) {
  const { data:session, error } = useApi('session/' + encodeURIComponent(id), ctx.version);
  if (!session) return <Loading error={error} />;
  return <>
    <div className="detail-caption"><span className="eyebrow">Theatre Session</span><span>{sessionStatus(session)}</span></div>
    <h2>{session.id} / {session.specialty}</h2>
    <p>{session.date} · {slotLabels[session.slot]} · {session.theatre}</p>
    <dl className="facts">
      <div><dt>拠点</dt><dd>{session.site ?? '未照合'}</dd></div>
      <div><dt>担当医</dt><dd>{session.staff ?? '未照合'}</dd></div>
      {session.anaesthesia.required && <div><dt>麻酔担当</dt><dd>{session.anaesthesia.assigned.join(' / ') || '未配置'}</dd></div>}
      {session.anaesthesia.required === null && <div><dt>麻酔担当</dt><dd>要否未設定</dd></div>}
      {session.consultantLeave && <div><dt>確定した担当医の休暇</dt><dd>
        {session.consultantLeave.leave_start_time.slice(11)}–{session.consultantLeave.leave_end_time.slice(11)}
        {' '}<Button variant="minimal" size="small" icon="database"
          onClick={() => ctx.navigate('data', 'staffLeave', session.consultantLeave.id)}>元の休暇行</Button></dd></div>}
      <div><dt>予約時間</dt><dd>{session.planned}/{session.minutes}分</dd></div>
      <div><dt>取込済みの注意事項</dt><dd>{session.issues.join(' / ') || '—'}</dd></div>
    </dl>
    <div className="section-title"><h3>予約した症例</h3></div>
    {session.bookedCases.length ? <DataTable rows={session.bookedCases.map(row => ({ ...row, selectionLabel:row.pathway }))}
      columns={[[ 'pathway','経路ID' ],['readiness','Pre-op'],['minutes','予定分']]}
      onSelect={row => ctx.navigate('operations', 'pathways', row.objectId ?? row.pathway)} /> : <p className="muted">確定済みの予約はありません。</p>}
    <div className="detail-foot"><Button icon="calendar" onClick={() => ctx.navigate('operations', 'sessions', id)}>予約・レビューを開く</Button></div>
  </>;
}
