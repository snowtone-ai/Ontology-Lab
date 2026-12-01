import { useState } from 'react';
import { Button, Callout, Dialog, DialogBody, DialogFooter, HTMLSelect, Tag, TextArea } from '@blueprintjs/core';
import { theatreTaskAssignees, theatreTaskTypes } from '../server/theatre.js';
import { EvidenceButton, Loading, Status, useApi } from './ui.jsx';

const scopeLabels = { same:'同じ診療科', any:'全診療科' };
const offerStatus = offer => offer.status === 'applied' ? '手術台帳更新済み' : <Status value={offer.status} />;
const taskInitial = { type:'cases', assignee:'scheduler', comment:'' };
const taskOperations = { comment:'コメントを追加', resolve:'解決して閉じる', dismiss:'却下して閉じる', followup:'閉じてフォローアップ' };
const assignmentStatuses = { pending:'取込待ち', confirmed:'取込照合済み', unavailable:'取込時に勤務不可' };
const historyLabels = { ...taskOperations, create:'課題の作成', confirmAssignment:'取込で配置を照合', retryAssignment:'取込で再対応が必要' };

export function TaskStatus({ status }) {
  if (status === 'assignmentPending') return <Tag minimal intent="warning">配置の取込待ち</Tag>;
  return status === 'dismissed' ? <Tag minimal>却下済み</Tag> : <Status value={status} />;
}

function TaskFields({ task, change, roles, allowAnaesthetist }) {
  return <>
    <label className="field">課題の種類<HTMLSelect fill aria-label="課題の種類" value={task.type} onChange={e => change({ ...task, type:e.target.value })}
      options={Object.entries(theatreTaskTypes).filter(([value]) => value !== 'anaesthetist' || allowAnaesthetist)
        .map(([value,label]) => ({value,label}))} /></label>
    <label className="field">課題の担当<HTMLSelect fill value={task.assignee} onChange={e => change({ ...task, assignee:e.target.value })}
      options={theatreTaskAssignees.map(value => ({value,label:roles[value]}))} /></label>
    <label className="field">依頼内容<TextArea fill value={task.comment} maxLength={500} onChange={e => change({ ...task, comment:e.target.value })} /></label>
  </>;
}

export function TaskControls({ session, ctx }) {
  const [open, setOpen] = useState(false);
  const [task, setTask] = useState(taskInitial);
  const canCreate = ctx.summary.availableRoles.createTheatreTask.includes(ctx.role) && session.leadDays >= 0 && session.leadDays <= 84;
  return <>
    {canCreate && <div className="actions"><Button icon="add" onClick={() => { setTask(taskInitial); setOpen(true); }}>手術枠の課題を追加</Button></div>}
    <Dialog title="手術枠の課題を追加" isOpen={open} onClose={() => setOpen(false)}>
      <DialogBody><p>{session.id} · {session.date} · {session.theatre}</p>
        <TaskFields task={task} change={setTask} roles={ctx.summary.roles} allowAnaesthetist={session.anaesthetist_required !== false} /></DialogBody>
      <DialogFooter actions={<>
        <Button onClick={() => setOpen(false)}>閉じる</Button>
        <Button intent="primary" disabled={!task.comment.trim() || ctx.busy} onClick={async () => {
          const result = await ctx.act({ kind:'createTheatreTask', id:session.id, ...task });
          if (result) ctx.navigate('operations', 'theatreActions', result.result.task);
        }}>課題を割り当てる</Button>
      </>} />
    </Dialog>
    {session.tasks.length > 0 && <details><summary>このセッションの課題（{session.tasks.length}件）</summary>
      {session.tasks.map(({ id,type,status }) => <div className="inline gap" key={id}>
        <Button size="small" variant="minimal" onClick={() => ctx.navigate('operations', 'theatreActions', id)}>{theatreTaskTypes[type]}</Button>
        <TaskStatus status={status} />
      </div>)}
    </details>}
  </>;
}

export function TaskDetail({ id, ctx }) {
  const { data:task, error } = useApi('theatre-task/' + encodeURIComponent(id), ctx.version);
  const [operation, setOperation] = useState('comment');
  const [comment, setComment] = useState('');
  const [booking, setBooking] = useState('');
  const [anaesthetist, setAnaesthetist] = useState('');
  const [followup, setFollowup] = useState(taskInitial);
  if (!task) return <Loading error={error} />;
  const roles = ctx.summary.roles;
  const canUpdate = ctx.role === task.assignee || ctx.role === 'manager';
  const needsBooking = task.type === 'cases' && operation === 'resolve';
  const needsAnaesthetist = task.type === 'anaesthetist' && operation === 'resolve';
  const validBooking = task.bookings.some(row => row.id === booking);
  const validAnaesthetist = task.anaesthetists.includes(anaesthetist);
  return <>
    <div className="detail-caption"><span className="eyebrow">Theatre Actions</span><TaskStatus status={task.status} /></div>
    <h2>{theatreTaskTypes[task.type]}</h2>
    <dl className="facts">
      <div><dt>手術枠</dt><dd>{task.session}</dd></div><div><dt>担当</dt><dd>{roles[task.assignee]}</dd></div>
      <div><dt>作成日</dt><dd>{task.initiatedOn}</dd></div>
      {task.bookedPathway && <div><dt>追加した症例</dt><dd>{task.bookedPathway}</dd></div>}
      {task.assignment && <div><dt>麻酔担当</dt><dd>{task.assignment.id} · {assignmentStatuses[task.assignment.status]}</dd></div>}
    </dl>
    <div className="section-title"><h3>対応履歴</h3></div>
    <ul className="history-list">{task.history.map(({ role, operation, date, comment, trace }) => <li key={trace}>
      <strong>{historyLabels[operation]}</strong>
      <p className="muted small">{date} · {roles[role]}</p><p>{comment}</p>
      <Button size="small" variant="minimal" onClick={() => ctx.navigate('explorer', 'all', trace)}>対応のTrace</Button>
    </li>)}</ul>
    {task.status === 'open' && (canUpdate ? <>
      <label className="field">課題の操作<HTMLSelect fill value={operation} onChange={e => setOperation(e.target.value)}
        options={Object.entries(taskOperations).map(([value,label]) => ({value,label}))} /></label>
      <label className="field">対応コメント<TextArea fill value={comment} maxLength={500} onChange={e => setComment(e.target.value)} /></label>
      {needsBooking && (task.bookings.length ? <label className="field">追加した症例<HTMLSelect fill value={validBooking ? booking : ''}
        options={[{value:'',label:'選択…'}, ...task.bookings.map(({ id, pathway }) => ({value:id,label:pathway}))]}
        onChange={e => setBooking(e.target.value)} /></label> : <p className="muted">解決するには、セッションから症例を予約してください。</p>)}
      {needsAnaesthetist && (task.anaesthetists.length ? <label className="field">配置する麻酔担当
        <HTMLSelect fill aria-label="配置する麻酔担当" value={validAnaesthetist ? anaesthetist : ''}
          options={[{value:'',label:'選択…'}, ...task.anaesthetists.map(value => ({value,label:value}))]}
          onChange={e => setAnaesthetist(e.target.value)} /></label> :
        !ctx.summary.stages.anaesthetists.rows ? <div className="actions">
          <p className="muted">麻酔担当のロスターが必要です。</p>
          <Button disabled={ctx.busy || !ctx.summary.availableRoles.scenario.includes(ctx.role)}
            onClick={() => ctx.act({ kind:'scenario', scenario:'anaesthesiaRoster' })}>合成の麻酔ロスターを登録</Button>
        </div> : <p className="muted">現在選べる麻酔担当はいません。</p>)}
      {operation === 'followup' && <fieldset><legend>フォローアップ先</legend>
        <TaskFields task={followup} change={setFollowup} roles={roles} allowAnaesthetist={task.allowAnaesthetist} /></fieldset>}
      <div className="actions"><Button intent="primary" disabled={ctx.busy || !comment.trim() || needsBooking && !validBooking ||
        needsAnaesthetist && !validAnaesthetist || operation === 'followup' && !followup.comment.trim()}
        onClick={async () => {
          const result = await ctx.act({ kind:'updateTheatreTask', id, operation, comment, booking, anaesthetist, followup });
          if (!result) return;
          setComment(current => current === comment ? '' : current);
          if (result.result?.task) ctx.navigate('operations', 'theatreActions', result.result.task);
        }}>{needsAnaesthetist ? '配置して取込を待つ' : taskOperations[operation]}</Button></div>
    </> : <p className="muted">更新できる担当は {roles[task.assignee]} と運用管理者です。</p>)}
    <div className="detail-foot">
      <Button size="small" variant="minimal" onClick={() => ctx.navigate('operations', 'sessions', task.session)}>セッションを開く</Button>
      {task.assignment && <Button size="small" variant="minimal" icon="database" onClick={() => ctx.navigate('data', 'sessions', task.session)}>元の手術台帳</Button>}
      {task.parent && <Button size="small" variant="minimal" onClick={() => ctx.navigate('operations', 'theatreActions', task.parent)}>元の課題を開く</Button>}
      {task.followup && <Button size="small" variant="minimal" onClick={() => ctx.navigate('operations', 'theatreActions', task.followup)}>フォローアップを開く</Button>}
      <EvidenceButton id="theatreSop" open={ctx.openEvidence} />
    </div>
  </>;
}

export const offerColumns = [
  ['session','リストID'], ['specialty','元の診療科'], ['scope','募集範囲', row => scopeLabels[row.scope]],
  ['proposedSpecialty','引き受け先'], ['status','状態', offerStatus],
];

export function OfferControls({ session, ctx }) {
  const [isOpen, setOpen] = useState(false);
  const [scope, setScope] = useState('same');
  const [comment, setComment] = useState('');
  if (session.offer) return <Callout intent="warning">
    <div className="inline gap">振替処理中のため新規予約を保留しています。
      <Button size="small" onClick={() => ctx.navigate('operations', 'offers', session.offer.id)}>振替依頼を開く</Button></div>
  </Callout>;
  if (!session.canOffer) return null;
  return <>
    <Button variant="minimal" size="small" icon="exchange" onClick={() => { setScope('same'); setComment(''); setOpen(true); }}>振替先を募集</Button>
    <Dialog title="手術枠の振替先を募集" isOpen={isOpen} onClose={() => setOpen(false)}>
      <DialogBody>
        <p>{session.id} · {session.date} · {session.slot} · {session.specialty}</p>
        <label className="field">募集範囲<HTMLSelect aria-label="募集範囲" fill value={scope}
          options={Object.entries(scopeLabels).map(([value,label]) => ({value,label}))} onChange={e => setScope(e.target.value)} /></label>
        <label className="field">募集のコメント（任意）<TextArea fill value={comment} maxLength={500} onChange={e => setComment(e.target.value)} /></label>
      </DialogBody>
      <DialogFooter actions={<>
        <Button onClick={() => setOpen(false)}>閉じる</Button>
        <Button intent="primary" disabled={ctx.busy} onClick={async () => {
          const result = await ctx.act({ kind:'offerTheatre', id:session.id, scope, comment });
          if (result) ctx.navigate('operations', 'offers', result.result.offer);
        }}>募集を公開</Button>
      </>} />
    </Dialog>
  </>;
}

export function OfferDetail({ id, ctx }) {
  const { data:offer, error } = useApi(id ? 'offer/' + encodeURIComponent(id) : null, ctx.version);
  const [consultant, setConsultant] = useState('');
  if (!id) return <div className="empty muted">振替依頼を選択してください。</div>;
  if (!offer) return <Loading error={error} />;
  const valid = offer.consultants.some(member => member.id === consultant);
  return <>
    <div className="detail-caption"><span className="eyebrow">Available Sessions</span><span>{offerStatus(offer)}</span></div>
    <h2>{offer.session}</h2><p>{offer.date} · {offer.theatre}</p>
    <dl className="facts">
      <div><dt>元の診療科</dt><dd>{offer.specialty}</dd></div>
      <div><dt>募集範囲</dt><dd>{scopeLabels[offer.scope]}</dd></div>
      <div><dt>取込データの現在の担当</dt><dd>{offer.currentSpecialty} · {offer.currentStaff ?? '未照合'}</dd></div>
      {offer.assignee && <div><dt>振替先</dt><dd>{offer.assignee.specialty} · {offer.assignee.id}</dd></div>}
      {offer.comment && <div><dt>募集コメント</dt><dd>{offer.comment}</dd></div>}
      {offer.confirmedOn && <div><dt>取込照合日</dt><dd>{offer.confirmedOn}</dd></div>}
    </dl>
    {offer.status === 'offered' && <>
      {offer.consultants.length ? <label className="field">引き受ける担当医<HTMLSelect aria-label="引き受ける担当医" fill value={valid ? consultant : ''}
        options={[{value:'',label:'選択…'}, ...offer.consultants.map(member => ({value:member.id,label:member.id + ' · ' + member.specialty}))]}
        onChange={e => setConsultant(e.target.value)} /></label> : <Callout intent="warning">現在の条件では引き受けられる担当医がいません。</Callout>}
      <Button intent="primary" disabled={!valid || ctx.busy} onClick={() => ctx.act({ kind:'approveTheatre', id, consultant })}>振替を承認</Button>
    </>}
    {offer.status === 'approved' && <Button intent="primary" disabled={ctx.busy} onClick={() => ctx.act({ kind:'applyTheatre', id })}>手術台帳に適用</Button>}
    {offer.status === 'applied' && <Button icon="cloud-download" disabled={ctx.busy} onClick={() => ctx.act({ kind:'run' })}>再取込して振替を照合</Button>}
    {['offered','approved'].includes(offer.status) && <div className="actions"><Button disabled={ctx.busy}
      onClick={() => ctx.act({ kind:'dismissTheatre', id })}>募集を取り下げる</Button></div>}
    <div className="detail-foot">
      <Button variant="minimal" size="small" onClick={() => ctx.navigate('operations', 'sessions', offer.session)}>セッションを開く</Button>
      <Button variant="minimal" size="small" onClick={() => ctx.navigate('data', 'sessions', offer.session)}>元の手術台帳を開く</Button>
      <Button variant="minimal" size="small" onClick={() => ctx.navigate('explorer', 'all', offer.lastTrace)}>振替のTrace</Button>
      <EvidenceButton id="theatreSop" open={ctx.openEvidence} />
    </div>
  </>;
}
