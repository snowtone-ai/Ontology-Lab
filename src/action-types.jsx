import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogBody, DialogFooter, HTMLSelect, InputGroup } from '@blueprintjs/core';
import { DataTable, EvidenceButton, Loading, useApi } from './ui.jsx';

const rules = { availability:'予約可能日の変更を申請', review:'枠を指定せず予約依頼を作成' };
const roleKeys = ['clinician', 'scheduler'];
const defaults = { label:'', apiName:'', source:'pathways', link:null, rule:'availability', days:7, requireReady:false, roles:['clinician'] };

export function ActionTypeManager({ ctx }) {
  const [editing, setEditing] = useState(null);
  const canEdit = ctx.summary.availableRoles.saveActionType.includes(ctx.role);
  return <section className="panel detail">
    <div className="section-title"><h2>Action Type の設計</h2><EvidenceButton id="actionTypes" open={ctx.openEvidence} /></div>
    <p>対象 Object を引数に取り、適用条件を満たしたときに既存の業務処理を実行します。</p>
    <div className="actions"><Button icon="add" intent="primary" disabled={!canEdit} onClick={() => setEditing(defaults)}>Action Type を作成</Button>
      <Button onClick={() => ctx.navigate('platform', 'objects')}>Object Explorer で試す</Button></div>
    <DataTable rows={ctx.summary.actionTypes} empty="作成した Action Type はありません" columns={[
      ['label','名前'], ['apiName','API名'], ['source','Object Type', item => item.source === 'pathways' ? 'Pathway' : item.source],
      ['rule','ルール', item => rules[item.rule]],
      ['roles','提出を許可するロール', item => item.roles.map(role => ctx.summary.roles[role]).join('、')],
      ['edit','操作', item => <Button small disabled={!canEdit} onClick={() => setEditing(item)}>編集</Button>],
    ]} />
    {editing && <ActionTypeForm ctx={ctx} definition={editing} close={() => setEditing(null)} />}
  </section>;
}

function ActionTypeForm({ ctx, definition, close }) {
  const [values, setValues] = useState(definition);
  const [error, setError] = useState('');
  const change = (field, value) => setValues(current => ({ ...current, [field]:value }));
  const attached = definition.id && ctx.summary.workshopModules.some(module =>
    module.draft.action === definition.id || module.published?.action === definition.id);
  const types = ctx.summary.objectTypes;
  const targets = new Set(types.filter(type => type.source === 'canonicalPathways').map(type => type.apiName));
  const sources = [{ value:'pathways', label:'Pathway' }, ...types.filter(type => targets.has(type.apiName))
    .map(type => ({ value:type.apiName, label:type.label })), ...ctx.summary.linkTypes.filter(link => targets.has(link.target))
    .map(link => ({ value:link.source + ':' + link.forward.apiName,
      label:`${types.find(type => type.apiName === link.source)?.label} → ${link.forward.label}` }))]
    .filter(option => !attached || option.value.split(':')[0] === definition.source);
  const sourceValue = values.source + (values.link ? ':' + values.link : '');
  if (!sources.some(option => option.value === sourceValue)) sources.push({ value:sourceValue, label:'設定した Link が見つかりません' });
  return <Dialog title={definition.id ? 'Action Type を編集' : 'Action Type を作成'} isOpen onClose={close}>
    <DialogBody>
      <div className="setting-grid">
        <label className="field">表示名<InputGroup value={values.label} maxLength={60} onChange={e => change('label', e.target.value)} /></label>
        <label className="field">API名<InputGroup value={values.apiName} maxLength={40} disabled={Boolean(definition.id)} onChange={e => change('apiName', e.target.value)} /></label>
      </div>
      <label className="field">対象 Object と Link<HTMLSelect fill aria-label="対象 Object と Link" options={sources} value={sourceValue}
        onChange={event => {
          const [source, link = null] = event.target.value.split(':');
          setValues(current => ({ ...current, source, link }));
        }} /></label>
      {attached && <p className="small muted">Workshop で使用中のため、対象の Object Type は固定されています。</p>}
      <label className="field">実行ルール<HTMLSelect fill aria-label="実行ルール" value={values.rule}
        options={Object.entries(rules).map(([value, label]) => ({ value, label }))} onChange={e => change('rule', e.target.value)} /></label>
      {values.rule === 'availability' && <label className="field">予約可能になるまでの日数<HTMLSelect fill aria-label="予約可能になるまでの日数"
        value={values.days ?? 7} options={[0,7,14,28].map(value => ({ value, label:value ? `${value}日後` : '今日' }))}
        onChange={e => change('days', Number(e.target.value))} /></label>}
      <fieldset><legend>提出条件</legend>
        <p>現行の待機経路を対象にし、実行した業務の権限と制約も確認します。</p>
        {roleKeys.map(role => <Checkbox key={role} label={ctx.summary.roles[role]} checked={values.roles.includes(role)}
          onChange={event => change('roles', event.target.checked ? [...values.roles, role] : values.roles.filter(item => item !== role))} />)}
        {values.rule === 'availability' && <Checkbox label="有効な Pre-op が必要" checked={values.requireReady}
          onChange={event => change('requireReady', event.target.checked)} />}
      </fieldset>
      {error && <p className="detail-issue" role="status">{error}</p>}
    </DialogBody>
    <DialogFooter actions={<><Button onClick={close}>閉じる</Button><Button intent="primary"
      disabled={ctx.busy || !values.label.trim() || !values.apiName.trim() || !values.roles.length} onClick={async () => {
        setError('');
        const result = await ctx.act({ kind:'saveActionType', id:definition.id, baseVersion:definition.version,
          config:{ ...values, days:values.days ?? 7 } },
          'command', failure => setError(failure.message));
        if (result) close();
      }}>Action Type を保存</Button></>} />
  </Dialog>;
}

export function ObjectActions({ id, ctx, source = 'pathways', actionId, workshop }) {
  const [selected, setSelected] = useState(null);
  const actions = ctx.summary.actionTypes.filter(item => item.source === source && (!actionId || item.id === actionId));
  if (!actions.length || !id) return null;
  return <section aria-label="この Object の Action Types">
    <h3>Action Types</h3>
    <div className="actions">{actions.map(item => {
      const operation = item.rule === 'review' ? 'review' : 'requestChange';
      const allowed = item.roles.includes(ctx.role) && ctx.summary.availableRoles[operation].includes(ctx.role);
      return <Button key={item.id} icon="play" disabled={!allowed || ctx.busy} onClick={() => setSelected(item)}>{item.label}</Button>;
    })}</div>
    {selected && <ActionConfirmation id={id} definition={selected} workshop={workshop} ctx={ctx} close={() => setSelected(null)} />}
  </section>;
}

function ActionConfirmation({ id, definition, workshop, ctx, close }) {
  const query = new URLSearchParams({ id, action:definition.id, version:definition.version });
  const { data, error } = useApi('action-preview?' + query, 0);
  const stale = data && data.revision !== ctx.summary.revision;
  return <Dialog title={definition.label} isOpen onClose={close}>
    <DialogBody>
      <p>{id} · {rules[definition.rule]}{definition.rule === 'availability' && (definition.days ? `（${definition.days}日後）` : '（今日）')}</p>
      {!data ? <Loading error={error} /> : data.target ? <p>対象経路 <strong>{data.target.id}</strong> · {data.target.procedure}</p> :
        <p className="detail-issue">対象経路を特定できません。Link と主キーを確認してください。</p>}
      {stale && <p className="detail-issue">状態が更新されました。この画面を開き直してください。</p>}
      {definition.requireReady && <p>提出条件は有効な Pre-op があることです。</p>}
    </DialogBody>
    <DialogFooter actions={<><Button onClick={close}>閉じる</Button><Button intent="primary" disabled={ctx.busy || stale || !data?.target}
      onClick={async () => {
        const result = await ctx.act({ kind:'executeActionType', id, actionType:definition.id, version:definition.version,
          confirmedRevision:data.revision, target:data.target.id, workshop });
        close();
        if (result?.result?.request) ctx.navigate('operations', 'requests', result.result.request);
        if (result?.result?.writeback) ctx.navigate('operations', 'writeback', result.result.writeback);
      }}>Action を実行</Button></>} />
  </Dialog>;
}
