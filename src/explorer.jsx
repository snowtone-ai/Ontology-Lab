import { useEffect, useRef, useState } from 'react';
import { Button, HTMLSelect, Icon, Tag } from '@blueprintjs/core';
import { Experiments } from './discovery.jsx';
import { EvidenceButton, focusOnCompact, Heading, Json, Loading, PagedTable, Subnav, useApi } from './ui.jsx';

const traceTabs = [['all','すべての実行'], ['failed','失敗と権限拒否'], ['experiments','実験の保存・復元']];
const mapped = {
  world:'Trust・現場条件', legacy:'外部EPR / CSV / 部門台帳', connection:'Data Connection',
  pipeline:'Pipeline Builder', dataset:'Datasets', ontology:'Ontology Manager / Object Set Service',
  function:'Functions', permission:'Resource & Action permissions', action:'Action Types', operations:'Workshop',
  ai:'AIP Logic', writeback:'Object edits / local EPR process', governance:'Audit Logs', outcomes:'Analytics',
};
const icons = {
  world:'office', legacy:'database', connection:'cloud-download', pipeline:'flows', dataset:'th-list', ontology:'cube',
  function:'function', permission:'shield', action:'lightning', operations:'application', ai:'flash', writeback:'export',
  governance:'history', outcomes:'chart',
};

function Replay({ trace, ctx }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [speed, setSpeed] = useState(700);
  const [edge, setEdge] = useState(false);
  const [mask, setMask] = useState('all');
  const max = trace.events.length - 1;
  useEffect(() => {
    if (!playing || step >= max) return;
    const timer = setTimeout(() => {
      setStep(step + 1);
      if (step + 1 >= max) setPlaying(false);
    }, speed);
    return () => clearTimeout(timer);
  }, [playing, speed, step, max]);
  const selected = trace.events[step];
  const prior = trace.events[step - 1];
  const choose = (index, isEdge = false) => { setStep(index);setEdge(isEdge);setPlaying(false); };
  return <>
    <div className="panel-header"><div><h2>{trace.kind} · {ctx.summary.roles[trace.role]}</h2><small className="mono">{trace.id}</small></div>
      <Tag minimal intent={trace.ok ? 'success' : 'danger'}>{trace.ok ? '成功' : '失敗'}</Tag></div>
    <div className="trace-controls filters">
      <Button icon={playing ? 'pause' : 'play'} onClick={() => {
        if (!playing && step === max) setStep(0);
        setEdge(false);
        setPlaying(!playing);
      }}>{playing ? '一時停止' : '再生'}</Button>
      <Button icon="step-backward" aria-label="前の処理" disabled={step <= 0} onClick={() => choose(step - 1)} />
      <Button icon="step-forward" disabled={step >= max} onClick={() => choose(step + 1)}>次の処理</Button>
      <HTMLSelect aria-label="再生速度" value={speed} options={[{ value:1400, label:'0.5×' }, { value:700,label:'1×' },{ value:350,label:'2×' }]} onChange={e => setSpeed(Number(e.target.value))} />
      <Button icon="zoom-out" aria-label="縮小" disabled={zoom <= 75} onClick={() => setZoom(zoom - 25)} />
      <Button icon="zoom-in" aria-label="拡大" disabled={zoom >= 150} onClick={() => setZoom(zoom + 25)} />
    </div>
    <div className="trace-canvas">
      <div className="trace-nodes" style={{ '--node-scale': zoom / 100 }}>
        {trace.events.map((event, index) => <div className="trace-unit" key={index}>
          {index > 0 && <button type="button" className={'edge ' + (index === step && edge ? 'current' : '')} aria-label={'処理の接続 ' + index + ' → ' + (index + 1)} onClick={() => choose(index, true)}><Icon icon="arrow-right" /></button>}
          <button type="button" className={['node', index === step && !edge ? 'current' : '', index <= step ? 'reached' : '', event.rolledBack ? 'rolled-back' : ''].join(' ')}
            onClick={() => choose(index)} aria-pressed={index === step && !edge}>
            <Icon icon={icons[event.layer] ?? 'dot'} /><span>{ctx.summary.layers[event.layer]}</span><small>{event.title}</small>
          </button>
        </div>)}
      </div>
    </div>
    <label className="trace-range">イベント {step + 1} / {max + 1}<input type="range" min="0" max={max} value={step} onChange={e => choose(Number(e.target.value))} /></label>
    <div className="trace-details">
      <div className="trace-index">
        <HTMLSelect fill aria-label="レイヤーを絞り込む" value={mask} onChange={e => setMask(e.target.value)}
          options={[{value:'all',label:'すべてのレイヤー'}, ...[...new Set(trace.events.map(e => e.layer))].map(value => ({value,label:ctx.summary.layers[value]}))]} />
        {trace.events.map((event, index) => (mask === 'all' || event.layer === mask) &&
          <button type="button" className={step === index ? 'selected' : ''} key={index} onClick={() => choose(index)}>
            <span>{index + 1}</span>{event.title}
          </button>)}
      </div>
      <section className="detail event-detail">
        <div className="detail-caption"><span className="eyebrow">{ctx.summary.layers[selected.layer]}</span><small className="mono">{selected.at.slice(11,23)} UTC</small></div>
        <h3>{edge ? prior.title + ' → ' + selected.title : selected.title}</h3>
        <p className="muted">製品上の対応 · {mapped[selected.layer]}</p>
        {selected.rolledBack && <Tag intent="danger" minimal>ロールバックされた処理</Tag>}
        <Json value={edge ? { preceding:prior.detail, following:selected.detail } : selected.detail} />
      </section>
    </div>
    {trace.related.length > 0 && <div className="detail trace-related"><h3>関連トレース</h3><div className="actions">{trace.related.map(id =>
      <Button key={id} icon="link" onClick={() => ctx.navigate('explorer','all',id)}>{id.slice(0, 8)}</Button>)}</div></div>}
  </>;
}

export function Explorer({ ctx }) {
  const tab = traceTabs.some(([id]) => id === ctx.tab) ? ctx.tab : 'all';
  const [selected, setSelected] = useState(null);
  const runs = useRef(null);
  const replay = useRef(null);
  useEffect(() => {
    if (ctx.target) focusOnCompact(replay);
  }, [ctx.target]);
  const latest = useApi('traces?limit=1' + (tab === 'failed' ? '&filter=failure' : ''), ctx.version);
  const id = ctx.target ?? selected ?? latest.data?.rows[0]?.id;
  const { data:trace, error } = useApi(id ? 'trace/' + id : null, ctx.version);
  return <>
    <Heading eyebrow="LIVE ARCHITECTURE / EVENT EXPLORER" title="System Explorer"
      description="操作に紐づく処理と、取込をまたいだデータの変化を実際の記録からたどる。">
      <EvidenceButton id="aviationStructure" open={ctx.openEvidence} />
    </Heading>
    <Subnav tabs={traceTabs} current={tab} label="システム追跡" change={v => {setSelected(null);ctx.navigate('explorer',v);}} />
    {tab === 'experiments' ? <Experiments ctx={ctx} /> : <div className="explorer-grid split">
      <section className="panel" ref={runs} tabIndex={-1}><div className="panel-header"><div><h2>実行履歴</h2><small>確認する実行を選ぶと処理の流れを表示します。</small></div></div>
        <PagedTable route="traces" query={{filter:tab === 'failed' ? 'failure' : 'all'}} version={ctx.version}
          columns={[
            ['id','実行', row => <><strong>{row.kind}</strong><small className="mono trace-id">{row.id.slice(0, 8)}</small></>],
            ['ok','結果', row => <Tag minimal intent={row.ok ? 'success' : 'danger'}>{row.ok ? '成功' : '失敗'}</Tag>],
          ]} selected={id} onSelect={row => {setSelected(row.id);ctx.navigate('explorer',tab,row.id);focusOnCompact(replay);}} />
      </section>
      <section className="panel" ref={replay} tabIndex={-1} aria-label="処理の詳細">
        <Button className="detail-jump" variant="minimal" icon="arrow-up" onClick={() => focusOnCompact(runs)}>実行履歴に戻る</Button>
        {trace ? <Replay key={id} trace={trace} ctx={ctx} /> : error ? <Loading error={error} /> : <div className="empty muted">確認する処理を選択してください。</div>}
      </section>
    </div>}
  </>;
}
