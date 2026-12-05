import { useEffect, useState } from 'react';
import { Button, Callout, HTMLSelect, Icon, NonIdealState, Spinner, Tag } from '@blueprintjs/core';
import { labClient } from '../sdk/client.js';
import { evidence } from './evidence.js';

export const api = labClient().request;

export function useApi(path, version) {
  const [result, setResult] = useState({});
  useEffect(() => {
    if (!path) return;
    let current = true;
    api(path).then(data => { if (current) setResult({ path, data }); })
      .catch(error => { if (current) setResult({ path, error }); });
    return () => { current = false; };
  }, [path, version]);
  return result.path === path ? result : {};
}

export const statusLabels = {
  waiting: '待機中', deferred: '保留', booked: '予約済み', completed: '実施済み', removed: '削除済み',
  requested: '申請済み', applied: 'EPR更新済み', confirmed: '取込照合済み', obsolete: '申請無効', cancelled: '取消済み',
  reviewed: '臨床レビュー済み', declined: '差し戻し済み', superseded: 'レビュー無効',
  offered: '募集を公開', approved: '承認済み', dismissed: '取下げ済み',
  open: '対応待ち', resolved: '解決済み', handedOff: '引継ぎ済み',
};
export function Status({ value }) {
  const intent = ['booked', 'completed', 'confirmed', 'reviewed', 'resolved'].includes(value) ? 'success' :
    ['deferred', 'requested', 'applied', 'offered', 'approved', 'open'].includes(value) ? 'warning' : 'none';
  return <Tag minimal intent={intent}>{statusLabels[value] ?? value}</Tag>;
}

export function Loading({ error }) {
  return <div className="empty">{error ? <Callout intent="danger">{error.message}</Callout> : <Spinner size={28} />}</div>;
}

export function EvidenceButton({ id, open }) {
  return <Button size="small" variant="minimal" icon="citation" onClick={() => open(id)}>根拠</Button>;
}

export function EvidenceBody({ entry, open }) {
  return <>
    <div className="inline gap"><Tag minimal intent={entry.type === 'FACT' ? 'primary' : entry.type === 'REAL DATA' ? 'success' : 'none'}>{entry.type}</Tag><small>{entry.scope}</small></div>
    <h3>{entry.title}</h3>
    <p>{entry.summary}</p>
    {entry.data && <dl className="facts">{entry.data.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    {entry.url && <a className="source-link" href={entry.url} target="_blank" rel="noreferrer">原典を開く <Icon icon="share" size={12} /></a>}
    {entry.extra && <a className="source-link" href={entry.extra} target="_blank" rel="noreferrer">関連公式資料 <Icon icon="share" size={12} /></a>}
    {entry.basis && <div className="evidence-links">{entry.basis.map(id => <Button key={id} variant="minimal" size="small" icon="citation" onClick={() => open(id)}>{evidence[id].title}</Button>)}</div>}
  </>;
}

export function Heading({ eyebrow, title, description, children }) {
  return <header className="workspace-heading"><div>
    <div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}
  </div>{children && <div className="heading-actions">{children}</div>}</header>;
}

export function CompactPicker({ label, options, current, change }) {
  return <label className="compact-field">{label}
    <HTMLSelect fill value={current} options={options.map(([value, label]) => ({ value, label }))} onChange={event => change(event.target.value)} />
  </label>;
}

export function Subnav({ tabs, current, change, label, compact }) {
  return <>
    {compact && <CompactPicker label={label} options={compact} current={current} change={change} />}
    <nav className={compact ? 'subnav subnav-wide' : 'subnav'} aria-label={label}>{tabs.map(([id, name]) =>
      <button type="button" key={id} className={current === id ? 'selected' : ''} aria-current={current === id ? 'page' : undefined} onClick={() => change(id)}>{name}</button>)}</nav>
  </>;
}

export function focusOnCompact(ref) {
  if (window.matchMedia('(max-width: 930px)').matches) {
    requestAnimationFrame(() => {
      ref.current?.focus({ preventScroll:true });
      ref.current?.scrollIntoView({ block:'start' });
    });
  }
}

export function Json({ value }) {
  return <pre className="json">{JSON.stringify(value, null, 2)}</pre>;
}

export function DataTable({ rows, columns, selected, onSelect, empty = '該当する行はありません' }) {
  if (!rows.length) return <NonIdealState icon="search" title={empty} layout="horizontal" />;
  return <div className="table-scroll"><table>
    <thead><tr>{columns.map(([key, label]) => <th key={key}>{label}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => {
      const id = row.row ?? row.id ?? index;
      return <tr key={id} className={selected === id ? 'is-selected' : ''} onClick={onSelect ? () => onSelect(row) : undefined}>
        {columns.map(([key, label, render], column) => {
          const value = render ? render(row) : String(row[key] ?? '—');
          return <td key={key} title={typeof value === 'string' ? value : undefined}>
            {column === 0 && onSelect ? <button type="button" className="table-select" aria-label={row.selectionLabel ?? label + ' ' + id} aria-pressed={selected === id} onClick={event => { event.stopPropagation(); onSelect(row); }}>{value}</button> : value}
          </td>;
        })}
      </tr>;
    })}</tbody>
  </table></div>;
}

export function Pager({ offset, total, setOffset, limit = 20 }) {
  const start = Math.min(offset + 1, total);
  return <div className="pagination"><span>{start.toLocaleString()}–{Math.min(offset + limit, total).toLocaleString()} / {total.toLocaleString()}件</span>
    <div className="inline gap"><Button variant="minimal" icon="chevron-left" aria-label="前のページ" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - limit))} />
      <Button variant="minimal" icon="chevron-right" aria-label="次のページ" disabled={offset + limit >= total} onClick={() => setOffset(offset + limit)} /></div>
  </div>;
}

export const pathwayColumns = [
  ['id', '経路ID'], ['specialty', '診療科'], ['procedure', '予定手術'], ['weeks', 'RTT', p => p.weeks === null ? '—' : p.weeks + '週'],
  ['priority', '優先度', p => <Tag minimal intent={p.priority === 'P2' ? 'warning' : 'none'}>{p.priority}</Tag>],
  ['readiness', 'Pre-op', p => <span className={p.ready ? 'good' : 'muted'}>{p.readiness}</span>],
  ['status', '状態', p => <Status value={p.status} />],
];

export function PagedTable({ route, query = {}, version, columns, selected, onSelect }) {
  const [offset, setOffset] = useState(0);
  const identity = JSON.stringify(query);
  const [last, setLast] = useState(identity);
  if (last !== identity) {
    setLast(identity);
    setOffset(0);
  }
  const limit = 20;
  const params = new URLSearchParams({ ...query, offset, limit });
  const { data, error } = useApi(route + '?' + params, version);
  if (!data) return <Loading error={error} />;
  return <><DataTable rows={data.rows} columns={columns} selected={selected} onSelect={onSelect} />
    <Pager offset={offset} total={data.total} setOffset={setOffset} limit={limit} /></>;
}

export function Kpis({ summary }) {
  const { kpis, design } = summary;
  const entries = [
    ['people', '待機経路', kpis.waiting.toLocaleString(), '入院待機リスト', 'teal'],
    ['time', design.lateThreshold + '週以上の待機', kpis.longWait.toLocaleString(), 'Lab の長期待機条件', 'orange'],
    ['calendar', '予約済み', kpis.booked.toLocaleString(), kpis.held + '件がリソース停止の影響下', 'blue'],
    ['timeline-bar-chart', '計画稼働率', kpis.utilization.toFixed(1) + '%', '利用可能な手術時間のうち予約済み', 'teal'],
  ];
  return <section className="kpis" aria-label="業務指標">{entries.map(([icon, label, value, note, colour]) =>
    <article key={label}><div className="kpi-title"><Icon icon={icon} className={colour} size={16} /> {label}</div><strong>{value}</strong><small>{note}</small></article>)}</section>;
}

export function Confirm({ children, message, action, ...props }) {
  return <Button {...props} onClick={() => { if (window.confirm(message)) action(); }}>{children}</Button>;
}
