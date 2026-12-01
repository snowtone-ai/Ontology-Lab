import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogBody, DialogFooter, HTMLSelect, InputGroup, Tag } from '@blueprintjs/core';
import { ObjectActions } from './action-types.jsx';
import { interfaceColumns } from './interfaces.jsx';
import { PathwayDetail } from './operations.jsx';
import { DataTable, EvidenceButton, Json, Loading, PagedTable, pathwayColumns, statusLabels, useApi } from './ui.jsx';

const filters = {
  pathways:['all','waiting','deferred','booked','completed','removed'],
  sessions:['upcoming','all'],
};
const sessionColumns = [['id','セッション'],['date','日付'],['specialty','診療科'],['staff','担当医'],['planned','予約分']];
const defaultConfig = { name:'', source:'pathways', filter:'waiting', layout:'split', detail:true, metric:true, action:'none' };

export function Workshop({ ctx }) {
  const [editing, setEditing] = useState(null);
  const modules = ctx.summary.workshopModules ?? [];
  const editable = ctx.summary.availableRoles.workshopDraft.includes(ctx.role);
  const active = ctx.target && modules.find(module => module.id === ctx.target.replace(/^draft:/, ''));
  const preview = ctx.target?.startsWith('draft:');
  const config = preview ? (editable ? active?.draft : null) : active?.published;
  const close = () => ctx.navigate('platform','workshop');
  const go = target => ctx.navigate('platform', 'workshop', target);
  if (ctx.target) return <div className="stack">
    <section className="panel detail">
      <div className="section-title"><h2>{config?.name ?? 'モジュールを開けません'}</h2>
        {config && <Tag minimal intent={preview ? 'warning' : 'success'}>{preview ? '下書きプレビュー' : '公開版 ' + active.version}</Tag>}
      </div>
      <Button icon="chevron-left" onClick={close}>Workshopへ戻る</Button>
    </section>
    {config && <WorkshopModule key={ctx.target + ':' + (preview ? active.draftRevision : active.publishedRevision)}
      ctx={ctx} config={config} workshop={preview ? undefined : { id:active.id, revision:active.publishedRevision }} />}
  </div>;
  return <div className="stack">
    <section className="panel detail"><h2>Inpatient Care Coordination</h2><p>使用中の画面構成 · {ctx.summary.preferences.workflow}</p>
      <div className="actions"><Button intent="primary" onClick={() => ctx.navigate('operations')}>業務アプリを開く</Button>
        <Button onClick={() => ctx.navigate('deployment','interface')}>構成を選ぶ</Button></div></section>
    <section className="panel detail">
      <div className="section-title"><h2>Workshop モジュール</h2>
        <Button icon="add" disabled={!editable} onClick={() => setEditing({ draft:defaultConfig })}>モジュールを作成</Button></div>
      <DataTable rows={modules.filter(module => editable || module.published).map(module => ({ ...module,
        displayName:editable ? module.draft.name : module.published.name }))} empty="モジュールはありません"
        columns={[[ 'displayName','名前' ],['version','公開版', row => row.version || '未公開'],['actions','操作', row =>
          <div className="actions">
            {row.published && <Button small onClick={() => go(row.id)}>公開版を開く</Button>}
            {editable && <><Button small onClick={() => setEditing(row)}>編集</Button><Button small onClick={() => go('draft:' + row.id)}>プレビュー</Button>
              <Button small intent="primary" disabled={ctx.busy || row.publishedRevision === row.draftRevision}
                onClick={() => ctx.act({ kind:'workshopPublish', id:row.id, baseDraft:row.draftRevision })}>ローカル公開</Button></>}
          </div>]]} />
    </section>
    {editing && <ModuleForm ctx={ctx} module={editing} close={() => setEditing(null)} />}
  </div>;
}

function ModuleForm({ ctx, module, close }) {
  const [config, setConfig] = useState(module.draft);
  const [error, setError] = useState('');
  const sources = [{value:'pathways',label:'Pathway'}, {value:'sessions',label:'TheatreSession'},
    ...ctx.summary.objectTypes.map(({apiName, label}) => ({value:'type:' + apiName,label})),
    ...ctx.summary.interfaces.map(({apiName, label}) => ({value:'interface:' + apiName,label:label + ' · Interface'}))];
  const actions = [{value:'none',label:'なし'}];
  if (config.source === 'pathways') actions.push({value:'review',label:'臨床レビュー・予約依頼'});
  actions.push(...ctx.summary.actionTypes.filter(item => item.source === config.source.replace(/^type:/, ''))
    .map(item => ({value:item.id,label:item.label})));
  return <Dialog title={module.id ? 'Workshop モジュールを編集' : 'Workshop モジュールを作成'} isOpen onClose={close}>
    <DialogBody>
      <label className="field">モジュール名<InputGroup value={config.name} maxLength={60}
        onChange={event => setConfig({ ...config, name:event.target.value })} /></label>
      <fieldset><legend>Object Set 変数</legend><div className="setting-grid">
        <label className="field">Object Type<HTMLSelect fill aria-label="Object Type" options={sources} value={config.source} onChange={event => {
          const source = event.target.value;
          setConfig({ ...config, source, filter:filters[source]?.[0] ?? 'all', action:'none' });
        }} /></label>
        <label className="field">集合フィルター<HTMLSelect fill aria-label="集合フィルター" value={config.filter}
          options={(filters[config.source] ?? ['all']).map(value => ({ value, label:({all:'すべて',upcoming:'今後12週間'})[value] ?? statusLabels[value] }))}
          onChange={event => setConfig({ ...config, filter:event.target.value })} /></label>
      </div></fieldset>
      <fieldset><legend>ウィジェット</legend>
        <Checkbox label="Object Table" checked disabled />
        <Checkbox label="Object View" checked={config.detail} onChange={event => setConfig({ ...config,
          detail:event.target.checked, action:event.target.checked ? config.action : 'none' })} />
        <Checkbox label="Metric Card · 件数" checked={config.metric} onChange={event => setConfig({ ...config, metric:event.target.checked })} />
        <label className="field">レイアウト<HTMLSelect fill aria-label="レイアウト" value={config.layout}
          options={[{value:'split',label:'一覧と詳細を横に並べる'}, {value:'stack',label:'一覧と詳細を縦に並べる'}]}
          onChange={event => setConfig({ ...config, layout:event.target.value })} /></label>
      </fieldset>
      <label className="field">選択した Object への Action<HTMLSelect fill aria-label="選択した Object への Action" value={config.action}
        disabled={actions.length === 1 || !config.detail} options={actions}
        onChange={event => setConfig({ ...config, action:event.target.value })} /></label>
      {error && <p className="detail-issue" role="status">{error}</p>}
    </DialogBody>
    <DialogFooter actions={<><EvidenceButton id="workshopVersions" open={ctx.openEvidence} /><Button onClick={close}>閉じる</Button>
      <Button intent="primary" disabled={ctx.busy || !config.name.trim()} onClick={async () => {
        setError('');
        const result = await ctx.act({ kind:'workshopDraft', id:module.id, baseDraft:module.draftRevision, config },
          'command', failure => setError(failure.message));
        if (result) close();
      }}>下書きを保存</Button></>} />
  </Dialog>;
}

function WorkshopModule({ ctx, config, workshop }) {
  const [selected, setSelected] = useState(null);
  const [q, setQuery] = useState('');
  const type = ctx.summary.objectTypes.find(type => config.source === 'type:' + type.apiName);
  const shared = ctx.summary.interfaces.find(item => config.source === 'interface:' + item.apiName);
  const route = shared ? 'interface-objects/' + encodeURIComponent(shared.apiName) :
    type ? 'custom-objects/' + encodeURIComponent(type.apiName) : config.source;
  const columns = shared ? interfaceColumns(shared) :
    type ? [['id','主キー'],['title','タイトル']] : config.source === 'pathways' ? pathwayColumns : sessionColumns;
  const query = { filter:config.filter, q };
  const metric = useApi(config.metric ? route + '?' + new URLSearchParams({ ...query, limit:1 }) : null, ctx.version);
  const detail = useApi(config.detail && selected && (type || shared ? route + '/' + encodeURIComponent(selected) :
    config.source === 'sessions' ? 'session/' + encodeURIComponent(selected) : null), ctx.version);
  const canReview = Boolean(workshop && config.action === 'review' && ctx.summary.availableRoles.review.includes(ctx.role));
  const configured = workshop && !['review','none'].includes(config.action);
  const row = detail.data;
  return <div className="stack">
    {config.metric && <section className="panel detail"><h3>Object Set の件数</h3>
      {metric.data ? <strong className="mono">{metric.data.total.toLocaleString()}件</strong> : <Loading error={metric.error} />}</section>}
    <div className={config.detail && config.layout === 'split' ? 'split' : 'stack'}>
      <section className="panel"><div className="panel-header"><h3>Object Table</h3></div>
        <div className="filters"><InputGroup type="search" aria-label="モジュールの Object を検索" value={q} onChange={event => {
          setQuery(event.target.value); setSelected(null);
        }} /></div>
        <PagedTable route={route} query={query} version={ctx.version} columns={columns} selected={selected} onSelect={row => setSelected(row.id)} />
      </section>
      {config.detail && <section className="panel detail" aria-label="選択した Object">
        <h3>Object View</h3>
        {config.source === 'pathways' ? <PathwayDetail id={selected} raw={false} canRequest={canReview} canChange={false} workshop={workshop} ctx={ctx} /> :
          !selected ? <p className="muted">一覧から Object を選択してください。</p> : row ? <>
            <h2>{row.title ?? row.id}</h2>
            <Json value={type || shared ? row.properties : { date:row.date, slot:row.slot, theatre:row.theatre, specialty:row.specialty,
              staff:row.staff, booked:row.booked, planned:row.planned, issues:row.issues }} />
            <Button onClick={() => shared ? ctx.navigate('platform','objects','type:' + row.objectType + ':' + row.objectId) :
              type ? ctx.navigate('platform','objects',`${config.source}:${selected}`) : ctx.navigate('operations','sessions',selected)}>Object を開く</Button>
          </> : <Loading error={detail.error} />}
        {configured && <ObjectActions key={selected} id={type ? row?.id : selected} source={type?.apiName}
          ctx={ctx} workshop={workshop} actionId={config.action} />}
      </section>}
    </div>
  </div>;
}
