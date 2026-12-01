import { useState } from 'react';
import { Button, Dialog, DialogBody, DialogFooter, HTMLSelect, InputGroup } from '@blueprintjs/core';
import { ObjectActions } from './action-types.jsx';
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

export function RegisteredLinks({ ctx }) {
  const [editing, setEditing] = useState(null);
  const [report, setReport] = useState(null);
  const types = ctx.summary.objectTypes;
  const names = Object.fromEntries(types.map(type => [type.apiName, type.label]));
  const canEdit = ctx.summary.availableRoles.updateLinkType.includes(ctx.role);
  return <>
    <div className="section-title"><h3>登録した Link Types</h3>
      <Button icon="add" disabled={!types.length || !ctx.summary.availableRoles.createLinkType.includes(ctx.role)} onClick={() => setEditing({})}>Link Typeを作成</Button>
    </div>
    {ctx.summary.linkTypes.length > 0 && <DataTable rows={ctx.summary.linkTypes.map(link => ({
      id:link.source + ':' + link.forward.apiName,
      source:names[link.source] + ' · ' + link.foreignKey,
      target:names[link.target] + ' · ' + types.find(type => type.apiName === link.target)?.key,
      forward:link.forward.label, reverse:link.reverse.label, link,
    }))} columns={[[ 'source','外部キー側' ],['target','主キー側'],['forward','順方向'],['reverse','逆方向'],['edit','操作', row =>
      <Button small disabled={!canEdit} icon="edit" aria-label={`${row.forward}のLink Typeを編集`} onClick={() => setEditing(row.link)}>編集</Button>]]} />}
    {report && <p role="status" className="small">{report.label}の検証結果 · 照合 {report.linked.toLocaleString()}件 · 未照合 {report.unmatched.toLocaleString()}件</p>}
    {editing && <LinkTypeForm ctx={ctx} initial={editing} close={() => setEditing(null)}
      complete={(label, result) => { setReport({ label, ...result }); setEditing(null); }} />}
  </>;
}

function LinkTypeForm({ ctx, close, initial, complete }) {
  const [source, setSource] = useState(initial.source ?? '');
  const [target, setTarget] = useState(initial.target ?? '');
  const [foreignKey, setForeignKey] = useState(initial.foreignKey ?? '');
  const [forward, setForward] = useState(initial.forward ?? { label:'', apiName:'' });
  const [reverse, setReverse] = useState(initial.reverse ?? { label:'', apiName:'' });
  const [failure, setFailure] = useState('');
  const types = ctx.summary.objectTypes;
  const typeOptions = [{ value:'', label:'選択…' }, ...types.map(type => ({ value:type.apiName, label:type.label }))];
  const from = types.find(type => type.apiName === source);
  const to = types.find(type => type.apiName === target);
  const columns = useApi(from ? 'ontology-columns?source=' + encodeURIComponent(from.source) : null, ctx.version);
  const targetColumns = useApi(to ? 'ontology-columns?source=' + encodeURIComponent(to.source) : null, ctx.version);
  const primary = targetColumns.data?.find(column => column.name === to?.key);
  const candidates = columns.data?.filter(column => from?.properties.includes(column.name) && column.keyEligible && column.type === primary?.type) ?? [];
  const valid = candidates.some(column => column.name === foreignKey) && [forward, reverse].every(side =>
    side.label.trim() && /^[a-z][A-Za-z0-9]{0,99}$/.test(side.apiName));
  return <Dialog title={initial.source ? 'Link Typeを編集' : 'Link Typeを作成'} isOpen onClose={close}>
    <DialogBody>
      <div className="setting-grid">
        <label className="field">外部キー側の型<HTMLSelect fill value={source} options={typeOptions}
          onChange={e => { setSource(e.target.value); setForeignKey(''); }} /></label>
        <label className="field">主キー側の型<HTMLSelect fill value={target} options={typeOptions}
          onChange={e => { setTarget(e.target.value); setForeignKey(''); }} /></label>
        <label className="field">外部キー<HTMLSelect fill aria-label="外部キー" value={foreignKey} onChange={e => setForeignKey(e.target.value)}
          options={[{ value:'', label:'選択…' }, ...candidates.map(column => ({ value:column.name, label:`${column.name} · ${column.type}` }))]} /></label>
        <label className="field">主キー<InputGroup readOnly value={primary ? `${primary.name} · ${primary.type}` : ''} /></label>
        {[[ '順方向', forward, setForward ], [ '逆方向', reverse, setReverse ]].map(([caption, side, setSide]) => <fieldset key={caption}>
          <legend>{caption}</legend>
          <label className="field">{caption}の表示名<InputGroup value={side.label} maxLength={100} onChange={e => setSide({ ...side, label:e.target.value })} /></label>
          <label className="field">{caption}のAPI名<InputGroup value={side.apiName} maxLength={100} onChange={e => setSide({ ...side, apiName:e.target.value })} /></label>
        </fieldset>)}
      </div>
      {(columns.error || targetColumns.error) && <Loading error={columns.error ?? targetColumns.error} />}
      {from && to && primary && columns.data && !candidates.length && <p className="detail-issue" role="status">主キーと同じデータ型のプロパティがありません。</p>}
      {failure && <p className="detail-issue" role="status">{failure}</p>}
    </DialogBody>
    <DialogFooter actions={<>
      <EvidenceButton id="linkCreation" open={ctx.openEvidence} />
      <Button onClick={close}>閉じる</Button>
      <Button intent="primary" disabled={!valid || ctx.busy} onClick={async () => {
        setFailure('');
        const original = initial.source ? { source:initial.source, apiName:initial.forward.apiName } : undefined;
        const result = await ctx.act({ kind:original ? 'updateLinkType' : 'createLinkType', original, source, target, foreignKey, forward, reverse },
          'command', error => setFailure(error.message));
        if (result) complete(forward.label.trim(), result.result);
      }}>{initial.source ? '検証して更新' : '検証して登録'}</Button>
    </>} />
  </Dialog>;
}

export function RegisteredObjects({ definition, ctx, initialId = null }) {
  const [id, setId] = useState(initialId);
  const [search, setSearch] = useState(initialId ?? '');
  const route = 'custom-objects/' + encodeURIComponent(definition.apiName);
  const detail = useApi(id === null ? null : route + '/' + encodeURIComponent(id), ctx.version);
  const columns = [['id', '主キー'], ['title','タイトル'], ...definition.properties.filter(key => key !== definition.key && key !== definition.title)
    .slice(0, 4).map(key => [key,key,row => String(row.properties[key] ?? '—')])];
  const row = detail.data;
  const links = row?.links ?? [];
  return <>
    <div className="filters"><InputGroup type="search" aria-label="Objectを検索" placeholder="Objectを検索" leftIcon="search"
      value={search} onChange={e => { setSearch(e.target.value); setId(null); }} /></div>
    <PagedTable route={route} query={{ q:search }} version={ctx.version} columns={columns} selected={id} onSelect={item => setId(item.id)} />
    {id !== null && <div className="detail">
      {row ? <>
        <h3>{row.title}</h3><p className="small muted">{definition.apiName} · {row.id}</p>
        <Json value={row.properties} />
        <Button icon="database" onClick={() => ctx.navigate(row.origin.mode, row.origin.tab, row.origin.id)}>元データを開く</Button>
        {links.length > 0 && <><h4>関連 Object</h4>{links.map(link => <RelatedObjects key={link.apiName} link={link} ctx={ctx} />)}</>}
        <ObjectActions key={row.id} id={row.id} source={definition.apiName} ctx={ctx} />
      </> : <Loading error={detail.error} />}
    </div>}
  </>;
}

function RelatedObjects({ link, ctx }) {
  const [limit, setLimit] = useState(20);
  return <details open>
    <summary>{link.label}（{link.objects.length}件）</summary>
    {link.valid ? <div className="actions">{link.objects.slice(0, limit).map(object => <Button
      key={object.id} minimal icon="link" onClick={() => ctx.navigate('platform', 'objects', `type:${object.type}:${object.id}`)}>
      {object.title === object.id ? object.title : `${object.title} · ${object.id}`}
    </Button>)}
    {limit < link.objects.length && <Button onClick={() => setLimit(limit + 20)}>さらに20件を表示</Button>}
    </div> : <p className="detail-issue">関連する型の主キーを一意にできません。</p>}
  </details>;
}
