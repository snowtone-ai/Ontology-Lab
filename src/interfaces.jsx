import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogBody, DialogFooter, HTMLSelect, InputGroup } from '@blueprintjs/core';
import { DataTable, EvidenceButton, PagedTable, useApi } from './ui.jsx';

const propertyTypes = ['string', 'number', 'boolean'];
const typeNames = { string:'文字列', number:'数値', boolean:'真偽値' };
const blankOption = { value:'', label:'選択…' };

export function interfaceColumns(definition) {
  return [['objectType','実装した Object Type'], ['objectId','主キー'],
    ...definition.properties.map(({apiName}) => ['property:' + apiName, apiName, row => String(row.properties[apiName] ?? '—')])];
}

export function RegisteredInterfaces({ ctx }) {
  const [editing, setEditing] = useState(null);
  const [mapping, setMapping] = useState(null);
  const interfaces = ctx.summary.interfaces;
  const canCreate = ctx.summary.availableRoles.createInterface.includes(ctx.role);
  const canMap = ctx.summary.availableRoles.mapInterface.includes(ctx.role) && ctx.summary.objectTypes.length > 0;
  return <>
    <div className="section-title"><h3>Interfaces</h3><div className="actions">
      <EvidenceButton id="interfaces" open={ctx.openEvidence} />
      <Button icon="add" disabled={!canCreate} onClick={() => setEditing(true)}>Interfaceを作成</Button>
    </div></div>
    {interfaces.length > 0 && <DataTable rows={interfaces.map(item => ({ ...item, id:item.apiName }))}
      columns={[[ 'label','Interface' ],['apiName','API名'],['properties','共通プロパティ', row =>
        row.properties.map(({apiName, required}) => apiName + (required ? '（必須）' : '')).join(' / ')],
        ['implementations','実装した型', row => row.implementations.map(({objectType}) => objectType).join(' / ') || '—'],
        ['actions','操作', row => <div className="actions">
          <Button small disabled={!canMap} aria-label={row.label + 'の実装を設定'} onClick={() => setMapping(row)}>実装を設定</Button>
          <Button small onClick={() => ctx.navigate('platform','objects','interface:' + row.apiName)}>横断検索</Button>
        </div>]]} />}
    {editing && <InterfaceForm ctx={ctx} close={() => setEditing(null)} />}
    {mapping && <ImplementationForm definition={mapping} ctx={ctx} close={() => setMapping(null)} />}
  </>;
}

function InterfaceForm({ ctx, close }) {
  const [label, setLabel] = useState('');
  const [apiName, setApiName] = useState('');
  const [properties, setProperties] = useState([{ key:0, apiName:'', type:'string', required:true }]);
  const [nextKey, setNextKey] = useState(1);
  const [error, setError] = useState('');
  const valid = label.trim() && /^[A-Z][a-zA-Z0-9]{0,99}$/.test(apiName) &&
    properties.every(property => /^[a-z][a-zA-Z0-9]{0,49}$/.test(property.apiName)) &&
    new Set(properties.map(property => property.apiName)).size === properties.length;
  const update = (key, values) => setProperties(current => current.map(property => property.key === key ? { ...property, ...values } : property));
  return <Dialog title="Interfaceを作成" isOpen onClose={close}>
    <DialogBody>
      <label className="field">表示名<InputGroup maxLength={100} value={label} onChange={event => setLabel(event.target.value)} /></label>
      <label className="field">Interface API名<InputGroup maxLength={100} value={apiName} onChange={event => setApiName(event.target.value)} /></label>
      {properties.map(({key, apiName, type, required}, index) => <fieldset key={key}><legend>共通プロパティ {index + 1}</legend>
        <div className="setting-grid">
          <label className="field">プロパティ API名<InputGroup aria-label={'プロパティ API名 ' + (index + 1)} maxLength={50}
            value={apiName} onChange={event => update(key, { apiName:event.target.value })} /></label>
          <label className="field">データ型<HTMLSelect aria-label={'データ型 ' + (index + 1)} fill
            options={propertyTypes.map(value => ({ value, label:typeNames[value] }))} value={type}
            onChange={event => update(key, { type:event.target.value })} /></label>
        </div>
        <div className="actions"><Checkbox label="マッピング必須" checked={required} onChange={event => update(key, { required:event.target.checked })} />
          {properties.length > 1 && <Button small variant="minimal" onClick={() => setProperties(current => current.filter(property => property.key !== key))}>このプロパティを除く</Button>}
        </div>
      </fieldset>)}
      <Button icon="add" disabled={properties.length >= 6} onClick={() => {
        setProperties(current => [...current, { key:nextKey, apiName:'', type:'string', required:true }]);
        setNextKey(current => current + 1);
      }}>プロパティを追加</Button>
      {error && <p role="status" className="detail-issue">{error}</p>}
    </DialogBody>
    <DialogFooter actions={<><Button onClick={close}>閉じる</Button>
      <Button intent="primary" disabled={!valid || ctx.busy} onClick={async () => {
        setError('');
        const data = properties.map(({apiName, type, required}) => ({apiName, type, required}));
        if (await ctx.act({ kind:'createInterface', apiName, label, properties:data }, 'command', issue => setError(issue.message))) close();
      }}>Interfaceを登録</Button></>} />
  </Dialog>;
}

function ImplementationForm({ definition, ctx, close }) {
  const [apiName, setApiName] = useState(definition.implementations[0]?.objectType ?? '');
  const type = ctx.summary.objectTypes.find(item => item.apiName === apiName);
  return <Dialog title={definition.label + 'の実装を設定'} isOpen onClose={close}>
    <DialogBody><label className="field">実装する Object Type<HTMLSelect aria-label="実装する Object Type" fill value={apiName}
      options={[blankOption, ...ctx.summary.objectTypes.map(item => ({ value:item.apiName, label:item.label }))]}
      onChange={event => setApiName(event.target.value)} /></label>
      {type && <PropertyMapping key={apiName} ctx={ctx} definition={definition} type={type} close={close} />}
    </DialogBody>
    <DialogFooter actions={<Button onClick={close}>閉じる</Button>} />
  </Dialog>;
}

function PropertyMapping({ ctx, definition, type, close }) {
  const [mapping, setMapping] = useState(definition.implementations.find(item => item.objectType === type.apiName)?.mapping ?? {});
  const [error, setError] = useState('');
  const { data, error:loadError } = useApi('ontology-columns?source=' + encodeURIComponent(type.source), ctx.version);
  const choices = property => (data ?? []).filter(column => column.type === property.type && type.properties.includes(column.name))
    .map(column => ({ value:column.name, label:column.name }));
  const valid = data && definition.properties.every(property => {
    const name = Object.hasOwn(mapping, property.apiName) ? mapping[property.apiName] : null;
    return name ? choices(property).some(choice => choice.value === name) : !property.required;
  });
  return <>
    {definition.properties.map(property => <label key={property.apiName} className="field">
      {property.apiName} · {typeNames[property.type]}{property.required ? '（必須）' : ''}
      <HTMLSelect aria-label={property.apiName + ' のマッピング'} fill
        value={Object.hasOwn(mapping, property.apiName) ? mapping[property.apiName] ?? '' : ''}
        options={[{value:'',label:property.required ? '選択…' : 'マッピングなし'}, ...choices(property)]}
        disabled={!data} onChange={event => setMapping({ ...mapping, [property.apiName]:event.target.value || null })} />
    </label>)}
    {(error || loadError) && <p role="status" className="detail-issue">{error || loadError.message}</p>}
    <Button intent="primary" disabled={!valid || ctx.busy} onClick={async () => {
      setError('');
      if (await ctx.act({ kind:'mapInterface', apiName:definition.apiName, base:definition.trace, objectType:type.apiName, mapping },
        'command', issue => setError(issue.message))) close();
    }}>マッピングを保存</Button>
  </>;
}

export function InterfaceObjects({ ctx, definition }) {
  const [q, setQ] = useState('');
  return <>
    <div className="filters"><InputGroup type="search" aria-label="Interfaceで検索" leftIcon="search" value={q}
      onChange={event => setQ(event.target.value)} /></div>
    <PagedTable route={'interface-objects/' + encodeURIComponent(definition.apiName)} query={{ q }} version={ctx.version}
      columns={interfaceColumns(definition)} onSelect={row => ctx.navigate('platform','objects','type:' + row.objectType + ':' + row.objectId)} />
  </>;
}
