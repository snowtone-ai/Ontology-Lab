import { useState } from 'react';
import { Button, Dialog, DialogBody, DialogFooter, HTMLSelect, InputGroup } from '@blueprintjs/core';
import { DataTable, EvidenceButton, Json, Loading, PagedTable, useApi } from './ui.jsx';

export function ObjectTypeCreator({ ctx }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button icon="add" disabled={!ctx.summary.availableRoles.createObjectType.includes(ctx.role)} onClick={() => setOpen(true)}>Object Typeを作成</Button>
    {open && <ObjectTypeForm ctx={ctx} close={() => setOpen(false)} />}
  </>;
}

function ObjectTypeForm({ ctx, close }) {
  const [label, setLabel] = useState('');
  const [apiName, setApiName] = useState('');
  const [source, setSource] = useState('canonicalPathways');
  const [key, setKey] = useState('');
  const [title, setTitle] = useState('');
  const [excluded, setExcluded] = useState([]);
  const [failure, setFailure] = useState('');
  const columns = useApi('ontology-columns?source=' + encodeURIComponent(source), ctx.version);
  const properties = (columns.data ?? []).filter(column => !excluded.includes(column.name));
  const choices = [{value:'',label:'選択…'}, ...properties.filter(column => column.keyEligible)
    .map(({ name, type }) => ({value:name,label:`${name} · ${type}`}))];
  const valid = Boolean(label.trim() && /^[A-Z][A-Za-z0-9]{0,99}$/.test(apiName) && key && title &&
    choices.some(row => row.value === key) && choices.some(row => row.value === title));
  return <Dialog title="Object Typeを作成" isOpen onClose={close}>
    <DialogBody>
      <div className="setting-grid">
        <label className="field">表示名<InputGroup value={label} maxLength={100} onChange={e => setLabel(e.target.value)} /></label>
        <label className="field">API名<InputGroup value={apiName} maxLength={100} onChange={e => setApiName(e.target.value)} placeholder="例 PathwayHistory" /></label>
      </div>
      <label className="field">データセット<HTMLSelect fill value={source} options={Object.entries(ctx.summary.ontologySources).map(([value,label]) => ({value,label}))}
        onChange={e => { setSource(e.target.value); setExcluded([]); setKey(''); setTitle(''); setFailure(''); }} /></label>
      {columns.data ? <>
        <div className="setting-grid">
          <label className="field">主キー<HTMLSelect fill value={key} options={choices} onChange={e => setKey(e.target.value)} /></label>
          <label className="field">タイトルキー<HTMLSelect fill value={title} options={choices} onChange={e => setTitle(e.target.value)} /></label>
        </div>
        <details><summary>プロパティ（{properties.length}列）</summary>
          <div className="setting-grid">{columns.data.map(({ name, type }) => <label key={name}>
            <input type="checkbox" checked={!excluded.includes(name)} disabled={name === key || name === title}
              onChange={e => setExcluded(e.target.checked ? excluded.filter(column => column !== name) : [...excluded, name])} /> {name} · {type}
          </label>)}</div>
        </details>
      </> : <Loading error={columns.error} />}
      {failure && <p className="detail-issue" role="status">{failure}</p>}
    </DialogBody>
    <DialogFooter actions={<>
      <EvidenceButton id="typeCreation" open={ctx.openEvidence} />
      <Button onClick={close}>閉じる</Button>
      <Button intent="primary" disabled={!valid || ctx.busy} onClick={async () => {
        setFailure('');
        const result = await ctx.act({ kind:'createObjectType', apiName, label, source, key, title, properties:properties.map(column => column.name) },
          'command', error => setFailure(error.message));
        if (result) close();
      }}>検証して登録</Button>
    </>} />
  </Dialog>;
}

export function RegisteredTypes({ ctx }) {
  return <>
    <div className="section-title"><h3>登録した Object Types</h3><ObjectTypeCreator ctx={ctx} /></div>
    {ctx.summary.objectTypes.length ? <DataTable rows={ctx.summary.objectTypes.map(type => ({ ...type, id:type.apiName,
      dataset:ctx.summary.ontologySources[type.source], selectionLabel:type.label + 'をObject Explorerで開く' }))}
      columns={[[ 'label','Object Type' ],['apiName','API名'],['dataset','データセット'],['key','主キー'],['title','タイトル'] ]}
      onSelect={type => ctx.navigate('platform', 'objects', 'type:' + type.apiName)} /> : <p className="muted">登録した型はここから Object Explorer で開けます。</p>}
  </>;
}

export function RegisteredObjects({ definition, ctx }) {
  const [id, setId] = useState(null);
  const [search, setSearch] = useState('');
  const route = 'custom-objects/' + encodeURIComponent(definition.apiName);
  const detail = useApi(id === null ? null : route + '/' + encodeURIComponent(id), ctx.version);
  const columns = [['id', '主キー'], ['title','タイトル'], ...definition.properties.filter(key => key !== definition.key && key !== definition.title)
    .slice(0, 4).map(key => [key,key,row => String(row.properties[key] ?? '—')])];
  const row = detail.data;
  return <>
    <div className="filters"><InputGroup type="search" aria-label="Objectを検索" placeholder="Objectを検索" leftIcon="search"
      value={search} onChange={e => { setSearch(e.target.value); setId(null); }} /></div>
    <PagedTable route={route} query={{ q:search }} version={ctx.version} columns={columns} selected={id} onSelect={item => setId(item.id)} />
    {id !== null && <div className="detail">
      {row ? <>
        <h3>{row.title}</h3><p className="small muted">{definition.apiName} · {row.id}</p>
        <Json value={row.properties} />
        <Button icon="database" onClick={() => ctx.navigate(row.origin.mode, row.origin.tab, row.origin.id)}>元データを開く</Button>
      </> : <Loading error={detail.error} />}
    </div>}
  </>;
}
