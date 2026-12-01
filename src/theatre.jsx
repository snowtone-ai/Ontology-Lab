import { useState } from 'react';
import { Button, Callout, Dialog, DialogBody, DialogFooter, HTMLSelect, TextArea } from '@blueprintjs/core';
import { EvidenceButton, Loading, Status, useApi } from './ui.jsx';

const scopeLabels = { same:'同じ診療科', any:'全診療科' };
const offerStatus = offer => offer.status === 'applied' ? '手術台帳更新済み' : <Status value={offer.status} />;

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
