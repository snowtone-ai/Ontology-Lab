import { useEffect, useState } from 'react';
import { Button, Callout, HTMLSelect, Icon, InputGroup, Tag } from '@blueprintjs/core';
import { ActionTypeManager, ObjectActions } from './action-types.jsx';
import { Comparison } from './discovery.jsx';
import { evidence, products } from './evidence.js';
import { InterfaceObjects, RegisteredInterfaces } from './interfaces.jsx';
import { bookingExample } from './model-guide-data.js';
import { ModelGuide, ProductMap } from './model-guide.jsx';
import { PathwayDetail } from './operations.jsx';
import { RegisteredLinks, RegisteredObjects, RegisteredTypes } from './ontology.jsx';
import { CompactPicker, DataTable, EvidenceButton, Heading, Json, Loading, PagedTable, pathwayColumns, useApi } from './ui.jsx';
import { Workshop } from './workshop.jsx';

const settings = {
  identity: ['患者キー照合', [['crosswalk','Crosswalk · MRN → POA ID'],['direct','直接照合 · MRN = POA ID']]],
  dedupe: ['Pathwayの履歴', [[true,'最新の更新行を選択'],[false,'全ソース行を公開']]],
  freshness: ['Pre-op 鮮度', [[8,'8時間'],[24,'24時間'],[72,'72時間']]],
  lateThreshold: ['長期待機の基準', [[18,'18週'],[26,'26週'],[52,'52週']]],
  ranking: ['候補ランキング', [['priority','臨床優先度 → RTT'],['wait','待機期間順']]],
  linkReadiness: ['Pathway → Pre-op Link', [[true,'有効'],[false,'切断']]],
  allowSchedulerReview: ['予約担当のレビュー権限', [[false,'臨床担当に限定'],[true,'予約担当にも許可']]],
  automation: ['定期取込と通知', [[true,'有効'],[false,'停止']]],
};

const instructions = {
  home: ['Foundry Home', 'Aviation の Project Catalog に沿って、同じ業務データを参照するリソースを管理する。', 'aviationStructure'],
  connection: ['Data Connection', 'ローカルソースの取得状態と取り込みを管理する。', 'dpia'],
  datasets: ['Datasets', '生データとOntologyの元になる正規化済み行を調べる。', 'aviation'],
  lineage: ['Data Lineage', '取得、変換、Object、業務結果までの依存関係をたどる。', 'aviationStructure'],
  pipeline: ['Pipeline Builder', 'キー、重複、鮮度と派生値の変換を実行する。', 'pipelineDesign'],
  ontology: ['Ontology Manager', 'Object Type、Properties、Link、Interface、Action Type の構成を調べる。', 'ontology'],
  'model-guide': ['Ontology の構築図', '元データの列から、Object の名前・属性・Link・Action を決める過程をたどる。', 'design'],
  objects: ['Object Explorer', 'フィルターでObjectを探索し、関連するソースやLinkをたどる。', 'ontology'],
  functions: ['Functions & Action Types', '同じサーバー関数で、経路が選んだ手術室に適合するか検証する。', 'actions'],
  workshop: ['Workshop', '同じOntologyを操作するローカル業務アプリを作成・起動する。', 'workshop'],
  developer: ['Developer Console', 'ローカルのJSON APIと取得したObjectを調べる。', 'oss'],
  security: ['Permissions & Governance', '模擬ロールの権限、監査と拒否の記録を調べる。', 'dpia'],
  ai: ['AIP Logic', 'Ontologyの読み取り、適合性関数、臨床レビュー提案をつなぐ。', 'google'],
  analytics: ['Contour, Quiver & Automate', '予約シミュレーションと時刻に連動した通知を調べる。', 'platform'],
};

function Setting({ name, ctx }) {
  const [label, values] = settings[name];
  return <label className="field setting">{label}<HTMLSelect fill value={String(ctx.summary.design[name])}
    options={values.map(([value,label]) => ({ value:String(value), label }))}
    onChange={e => ctx.act({ kind:'design', key:name, value:values.find(([v]) => String(v) === e.target.value)[0] })} /></label>;
}

function Project({ ctx }) {
  const [name, setName] = useState(ctx.summary.project);
  const [folder, selectFolder] = useState('all');
  const [resource, selectResource] = useState('pipeline');
  const folders = [{value:'',label:'直下'}, {value:'sources',label:'ソース'}, {value:'products',label:'設計'}, {value:'operations',label:'運用'}];
  return <section className="panel detail">
    <h2>プロジェクト</h2><label className="field">プロジェクト名<InputGroup value={name} maxLength={60} onChange={e => setName(e.target.value)} /></label>
    <Button disabled={!name.trim() || name === ctx.summary.project} onClick={() => ctx.act({ kind:'project', name })}>名称を更新</Button>
    <div className="section-title"><h3>リソースの整理</h3></div>
    <div className="setting-grid">
      <label className="field">リソース<HTMLSelect fill value={resource} options={products.slice(1).map(([,label,,value]) => ({value,label}))}
        onChange={e => selectResource(e.target.value)} /></label>
      <label className="field">保存先<HTMLSelect fill value={ctx.summary.folders[resource] ?? ''} options={folders}
        onChange={e => ctx.act({ kind:'project', resource, folder:e.target.value })} /></label>
    </div>
    <div className="section-title"><h3>製品対応表</h3><EvidenceButton id="platform" open={ctx.openEvidence} /></div>
    <ProductMap ctx={ctx} />
    <label className="field">表示フォルダー<HTMLSelect value={folder} options={[{value:'all',label:'すべて'}, ...folders]}
      onChange={e => selectFolder(e.target.value)} /></label>
    <DataTable rows={products.filter(([, , , id]) => folder === 'all' || (ctx.summary.folders[id] ?? '') === folder)
      .map(([status, name, functionality, id]) => ({ id, status, name, functionality }))}
      columns={[[ 'name','製品' ],['status','対応'],['functionality','Labの動作']]} onSelect={row => ctx.navigate('platform',row.id)} />
  </section>;
}

function Connections({ ctx, datasets }) {
  const rows = Object.entries(ctx.summary.stages).map(([id, item]) => ({ id, ...item }));
  return <section className="panel detail">
    <div className="section-title"><h2>{datasets ? 'Source Datasets' : '接続ソース'}</h2>
      <Button icon="cloud-download" intent="primary" onClick={() => ctx.act({ kind:'run' })}>取込を実行</Button></div>
    <p>業務日 {ctx.summary.date} · 取込日 {ctx.summary.feedDate}</p>
    <DataTable rows={rows} columns={[[ 'name','ソース' ],['owner','担当'],['cadence','更新頻度'],['rows','行数']]}
      onSelect={row => ctx.navigate('data', row.id)} />
    {datasets && <div className="actions"><Button icon="cube" onClick={() => ctx.navigate('platform','objects')}>正規化済み Pathways データセット</Button></div>}
    {!datasets && <Setting name="automation" ctx={ctx} />}
  </section>;
}

function Pipeline({ ctx }) {
  const { counts } = ctx.summary;
  const [stage, setStage] = useState('identity');
  const preview = useApi('pipeline?stage=' + stage, ctx.version);
  const nodes = [
    [['input','EPR input','database'], ['canonical','Resolve Pathway rows','filter'], ['identity','Join Pre-op / Patient','link'], ['output','Pathway output','cube']],
    [['preop','Pre-op input','database'], ['roster','Staff roster','database'], ['staffLeave','Staff absence diary','database'], ['theatre','Theatre Sessions','cube']],
  ];
  const labels = Object.fromEntries(nodes.flat().map(([id, label]) => [id,label]));
  return <section className="panel detail"><div className="section-title"><h2>Inpatients source integration</h2>
    <Button intent="primary" icon="play" onClick={() => ctx.act({ kind:'run' })}>実行して取込</Button></div>
    <div className="trace-canvas pipeline-canvas" aria-label="パイプラインの処理ノード">
      {nodes.map((group, i) => <div className="trace-nodes" key={i}>{group.map(([key,title,icon], index) =>
        <div className="trace-unit" key={key}>{index > 0 && (i === 0 || key === 'theatre') && <span className="edge"><Icon icon="arrow-right" /></span>}
          <button type="button" aria-pressed={stage === key} className={'node ' + (stage === key ? 'current' : '')}
            onClick={() => setStage(key)}><Icon icon={icon} /><span>{title}</span>
            {key === 'preop' && <small>Join Pre-op / Patient へ入力</small>}
            {key === 'theatre' && <small>Roster · Absence · Theatre · Beds</small>}
          </button></div>)}</div>)}
    </div>
    <div className="section-title"><h3>{labels[stage]} · データプレビュー</h3><Tag minimal>{preview.data ? preview.data.count.toLocaleString() + '行 · ' + preview.data.feed : '読込中'}</Tag></div>
    {preview.data ? <DataTable rows={preview.data.rows} columns={Object.keys(preview.data.rows[0] ?? {}).slice(0,8).map(key => [key,key])}/> : <Loading error={preview.error} />}
    <div className="setting-grid">{['identity','dedupe','freshness','lateThreshold','ranking','automation'].map(name => <Setting key={name} name={name} ctx={ctx} />)}</div>
    <dl className="facts"><div><dt>重複したPathway ID</dt><dd>{counts.duplicates.toLocaleString()}</dd></div>
      <div><dt>患者IDが未照合</dt><dd>{counts.unmatched.toLocaleString()}</dd></div>
      <div><dt>Pre-opが未照合</dt><dd>{counts.incomplete.toLocaleString()}</dd></div>
      <div><dt>Pre-opが有効</dt><dd>{counts.ready.toLocaleString()}</dd></div></dl>
    <div className="actions"><Button icon="th" onClick={() => ctx.navigate('data','epr')}>入力を検査</Button>
      <Button icon="cube" onClick={() => ctx.navigate('platform','objects')}>出力を検査</Button>
      <Button icon="flows" onClick={() => ctx.navigate('explorer')}>実行履歴</Button></div>
  </section>;
}

function Ontology({ ctx }) {
  const [patient, setPatient] = useState(ctx.summary.design.patientLabel);
  const [pathway, setPathway] = useState(ctx.summary.design.pathwayLabel);
  return <section className="panel detail">
    <div className="section-title"><h2>Ontology workspace</h2>
      <Button icon="diagram-tree" onClick={() => ctx.navigate('platform','model-guide')}>Ontology の構築図</Button></div>
    <div className="setting-grid">
      <label className="field">Patient Object Type<InputGroup value={patient} maxLength={40} onChange={e => setPatient(e.target.value)} />
        <Button disabled={!patient.trim() || patient === ctx.summary.design.patientLabel} onClick={() => ctx.act({ kind:'design', key:'patientLabel', value:patient })}>名称を更新</Button></label>
      <label className="field">Pathway Object Type<InputGroup value={pathway} maxLength={40} onChange={e => setPathway(e.target.value)} />
        <Button disabled={!pathway.trim() || pathway === ctx.summary.design.pathwayLabel} onClick={() => ctx.act({ kind:'design', key:'pathwayLabel', value:pathway })}>名称を更新</Button></label>
    </div>
    <DataTable rows={[
      {id:'patient', label:ctx.summary.design.patientLabel, origin:'Patient identity crosswalk', properties:'id, mrn, preopId'},
      {id:'pathway', label:ctx.summary.design.pathwayLabel, origin:'Canonical Pathway', properties:'id, patient, referred, weeks, priority, ready, status'},
      {id:'session', label:'Theatre Session', origin:'Session + Staff + Theatre', properties:'id, date, staff, availability, equipment, beds'},
      {id:'alert', label:'Elective Alert', origin:'Derived flags', properties:'id, pathway, reasons, acknowledged'},
    ]} columns={[[ 'label','Object Type' ],['origin','Datasource'],['properties','Properties']]} />
    <div className="setting-grid"><Setting name="linkReadiness" ctx={ctx} /><Setting name="allowSchedulerReview" ctx={ctx} /></div>
    <div id="platform-types"><RegisteredTypes ctx={ctx} /></div>
    <div id="platform-links"><RegisteredLinks ctx={ctx} /></div>
    <div id="platform-interfaces"><RegisteredInterfaces ctx={ctx} /></div>
  </section>;
}

function Objects({ ctx }) {
  const customTarget = ctx.target?.match(/^type:([^:]+)(?::(.*))?$/);
  const [filter, setFilter] = useState('all');
  const [type, setType] = useState(customTarget ? 'type:' + customTarget[1] :
    ctx.target?.startsWith('interface:') ? ctx.target : 'pathways');
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [id, setId] = useState(ctx.target);
  const registered = ctx.summary.objectTypes.find(item => 'type:' + item.apiName === type);
  const shared = ctx.summary.interfaces.find(item => 'interface:' + item.apiName === type);
  const builtIn = !type.includes(':');
  const preview = useApi(builtIn && type !== 'pathways' && type + '?limit=1', ctx.version).data?.rows[0];
  const detail = useApi(builtIn && !['pathways', 'sessions'].includes(type) && id ? type + '?q=' + encodeURIComponent(id) : null, ctx.version);
  const session = useApi(type === 'sessions' && id ? 'session/' + encodeURIComponent(id) : null, ctx.version);
  const columns = type === 'pathways' ? pathwayColumns : Object.keys(preview ?? {}).slice(0, 7).map(key => [key,key]);
  const options = ['pathways','patients','sessions','alerts'].map(value => ({value,label:value}));
  options.push(...ctx.summary.objectTypes.map(({ apiName, label }) => ({value:'type:' + apiName,label})));
  options.push(...ctx.summary.interfaces.map(({ apiName, label }) => ({value:'interface:' + apiName,label:label + ' · Interface'})));
  if (!builtIn && !registered && !shared) options.push({value:type,label:'型が見つかりません'});
  return <div className="stack"><section className="panel">
    <div className="panel-header"><h2>Object Sets</h2><HTMLSelect aria-label="Object Type" value={type} options={options}
      onChange={e => { setType(e.target.value);setId(null);setQ(''); }} /></div>
    {shared ? <InterfaceObjects key={type} ctx={ctx} definition={shared} /> :
      registered ? <RegisteredObjects key={type} definition={registered} ctx={ctx} initialId={type === 'type:' + customTarget?.[1] ? customTarget[2] : null} /> :
        !builtIn ? <p className="detail muted">型が見つかりません。</p> : <>
    <div className="filters"><InputGroup aria-label="Objectを検索" type="search" leftIcon="search" placeholder="Objectを検索" value={q} onChange={e => setQ(e.target.value)} />
      {type === 'pathways' && <HTMLSelect aria-label="Object Set条件" value={filter} options={['all','waiting','booked','deferred','completed','removed']} onChange={e => setFilter(e.target.value)} />}</div>
    <PagedTable key={type} route={type} query={{ q, ...(type === 'pathways' ? { filter } : {}) }} version={ctx.version} columns={columns}
      selected={id} onSelect={item => setId(item.id)} />
    </>}
  </section>
  {builtIn && <section className="panel detail">
    {type === 'pathways' ? <><PathwayDetail id={id} ctx={ctx} />
      <ObjectActions key={id} id={id} ctx={ctx} />
      <div className="actions"><InputGroup aria-label="Object Set名" placeholder="Object Set名" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
        <Button icon="floppy-disk" disabled={!name.trim()} onClick={() => ctx.act({ kind:'set', name, filter })}>条件を保存</Button></div>
      <div className="actions">{Object.entries(ctx.summary.sets).map(([name, value]) => <Button key={name} onClick={() => setFilter(value)}>{name}</Button>)}</div>
    </> : id ? <Json value={type === 'sessions' ? session.data ?? {} : detail.data?.rows.find(r => r.id === id) ?? {}} /> : <p className="muted">Objectを選択してください。</p>}
  </section>}</div>;
}

function Functions({ ctx }) {
  const showExample = ctx.target === 'booking-example';
  const [session, setSession] = useState(showExample ? bookingExample.session : 'L-001');
  const [id, setId] = useState(showExample ? bookingExample.pathway : 'RTT-00001');
  const [result, setResult] = useState(null);
  return <div className="stack"><section className="panel detail">
    <h2>CheckBookingEligibility</h2><p>予約確定で使用する制約判定を、Object IDを指定して呼び出します。</p>
    <div className="setting-grid"><label className="field">TheatreSession ID<InputGroup value={session} onChange={e => setSession(e.target.value)} /></label>
      <label className="field">Pathway ID<InputGroup value={id} onChange={e => setId(e.target.value)} /></label></div>
    <Button icon="function" intent="primary" onClick={async () => setResult((await ctx.act({ kind:'function', id, session }))?.result ?? null)}>関数を実行</Button>
    {result && <Json value={result} />}
    <div className="section-title"><h3>業務 Action Types</h3><EvidenceButton id="actions" open={ctx.openEvidence} /></div>
    <DataTable rows={[
      {id:'alert', label:'Validate Alert', policy:'臨床・品質担当', trigger:'対象が待機中でアラートがある'},
      {id:'review', label:'Clinical Review / Booking Request', policy:'臨床担当', trigger:'経路を確認。希望枠がある場合は制約を評価'},
      {id:'book', label:'Commit Booking', policy:'予約担当', trigger:'臨床レビュー済みで制約を再評価'},
      {id:'apply', label:'Apply EPR Correction', policy:'品質担当', trigger:'対象申請が処理待ち'},
      {id:'offerTheatre', label:'Offer Out', policy:'予約担当・運用管理者', trigger:'今後12週間の予約のない枠を募集'},
      {id:'createTheatreTask', label:'Create Theatre Action', policy:'予約担当・運用管理者', trigger:'今後12週間の手術枠に課題と担当を割り当て'},
      {id:'updateTheatreTask', label:'Update Theatre Action', policy:'課題担当・運用管理者', trigger:'未処理の課題を更新。症例追加の解決では確定済み予約を照合'},
      {id:'approveTheatre', label:'Approve / Apply Theatre Offer', policy:'運用管理者が承認、予約担当または運用管理者が適用', trigger:'診療科、担当医の空き、手術室の条件を確認'},
    ]} columns={[[ 'label','Action Type' ],['policy','実行権限'],['trigger','適用条件']]} />
    <div className="actions"><Button onClick={() => ctx.navigate('operations')}>業務アプリで実行</Button>
      <Button onClick={() => ctx.navigate('explorer')}>Action Log</Button></div>
  </section><div id="platform-action-types"><ActionTypeManager ctx={ctx} /></div></div>;
}

function AI({ ctx }) {
  const [id, setId] = useState(ctx.target ?? 'L-001');
  const [task, setTask] = useState('recommend');
  const [result, setResult] = useState(null);
  return <section className="panel detail"><div className="section-title"><h2>Gemini 業務支援</h2>
    <Tag intent={ctx.summary.ai.enabled ? 'success' : 'warning'} minimal>{ctx.summary.ai.enabled ? '接続設定済み' : 'この起動では無効'}</Tag></div>
    <p>{ctx.summary.ai.model} · 合成業務データを構造化ツールで取得します。</p>
    {!ctx.summary.ai.enabled && <Callout intent="warning">Google AI Studioで無料枠と課金未接続を確認すると、ローカル設定から有効化できます。</Callout>}
    <div className="setting-grid"><label className="field">TheatreSession ID<InputGroup value={id} disabled={ctx.busy} onChange={e => { setId(e.target.value);setResult(null); }} /></label>
      <label className="field">業務質問<HTMLSelect fill value={task} disabled={ctx.busy} options={[{value:'recommend',label:'予約候補を調べ、レビューを提案'}, {value:'explain',label:'セッションの制約を説明'}]}
        onChange={e => { setTask(e.target.value);setResult(null); }} /></label></div>
    <Button intent="primary" icon="lightbulb" disabled={!ctx.summary.ai.enabled || ctx.busy}
      onClick={async () => setResult(await ctx.act({ id, task }, 'ai'))}>Geminiで調べる</Button>
    {result?.proposal && <Callout title={'臨床レビュー提案 ' + result.proposal.id}>
      <p>対象枠 {result.proposal.session}。臨床担当が内容を判断し、承認すると予約担当へ渡ります。</p>
      <Button intent="primary" onClick={() => ctx.act(result.proposal)}>判断してレビューを承認</Button>
    </Callout>}
    {result?.text && <p className="ai-output">{result.text}</p>}
  </section>;
}

function Developer({ ctx }) {
  const [path, setPath] = useState('pathways?limit=3');
  const result = useApi(path, ctx.version);
  return <section className="panel detail"><h2>ローカル API</h2>
    <p>ブラウザと同じ API を直接呼び出し、Object と dataset のレスポンスを確認できます。</p>
    <label className="field">GET /api/<HTMLSelect fill value={path} onChange={e => setPath(e.target.value)}
      options={['pathways?limit=3','session/L-001','raw?table=epr&limit=3','summary','traces?limit=3']} /></label>
    {result.data ? <Json value={result.data} /> : <Loading error={result.error} />}
    <h3>Node.js クライアント</h3>
    <pre className="json">{`import { labClient } from './sdk/client.js';
const lab = labClient('http://127.0.0.1:4173');
const session = await lab.object('session', 'L-001');
if (session.suggested.length) {
  const { result } = await lab.action('observer', {
    kind: 'function', id: session.suggested[0].id, session: session.id
  });
  console.log(result);
}`}</pre>
    <EvidenceButton id="oss" open={ctx.openEvidence} />
  </section>;
}

function Analytics({ ctx }) {
  const [metric, setMetric] = useState('utilization');
  const { data, error } = useApi('history', ctx.version);
  const names = { utilization: 'セッション稼働率（%）', waiting: '待機経路数', held: '保留予約数' };
  const points = data?.slice(-12) ?? [];
  const max = metric === 'utilization' ? 100 : Math.max(1, ...points.map(point => point[metric]));
  return <div className="stack">
    <Comparison ctx={ctx} />
    <section className="panel detail"><h2>Quiver · 操作ごとの推移</h2>
      <label className="field">指標<HTMLSelect value={metric} options={Object.entries(names).map(([value,label]) => ({value,label}))}
        onChange={event => setMetric(event.target.value)} /></label>
      {data ? <div className="bars" aria-label={names[metric]}>
        {points.map(({ id, kind, date, ...counts }) => <div key={id}>
          <button className="text-button" onClick={() => ctx.navigate('explorer', 'all', id)}>{date ?? '旧形式の記録'} · {kind}</button>
          <meter aria-label={names[metric]} min="0" max={max} value={counts[metric]} /><strong>{counts[metric].toLocaleString()}</strong>
        </div>)}
      </div> : <Loading error={error} />}
    </section>
    <section className="panel detail"><h2>Automate · 通知</h2><Setting name="automation" ctx={ctx} />
      <DataTable rows={ctx.summary.reminders} columns={[[ 'session','セッション' ],['clock','経過日' ],['reason','通知']]} />
    </section>
  </div>;
}

export function Platform({ ctx }) {
  const tab = Object.hasOwn(instructions, ctx.tab) ? ctx.tab : 'home';
  const [title, description, root] = instructions[tab];
  const section = (tab === 'ontology' && ['types','links','interfaces'].includes(ctx.target) ||
    tab === 'functions' && ctx.target === 'action-types') ? ctx.target : null;
  const scrollToTop = tab === 'model-guide' ? tab : tab === 'functions' && ctx.target === 'booking-example' ? ctx.target : null;
  useEffect(() => {
    if (section) document.getElementById('platform-' + section)?.scrollIntoView({ block:'start' });
  }, [section]);
  useEffect(() => {
    if (scrollToTop) window.scrollTo(0, 0);
  }, [scrollToTop]);
  const selections = {
    home: <Project ctx={ctx} />, connection: <Connections ctx={ctx} />, datasets: <Connections ctx={ctx} datasets />,
    lineage: <section className="panel detail"><h2>ソースから業務結果まで</h2><p>EPR、術前評価、ロスターを一つのパイプラインに入力します。取込と書き込みの因果を Explorer で調べられます。</p>
      <Button icon="flows" intent="primary" onClick={() => ctx.navigate('explorer')}>Data Lineageを開く</Button></section>,
    pipeline: <Pipeline ctx={ctx} />, ontology: <Ontology ctx={ctx} />, objects: <Objects key={ctx.target} ctx={ctx} />, functions: <Functions key={ctx.target} ctx={ctx} />,
    'model-guide': <ModelGuide ctx={ctx} />, workshop: <Workshop key={ctx.target} ctx={ctx} />,
    developer: <Developer ctx={ctx} />,
    security: <section className="panel detail"><h2>Action 権限</h2><p>選んだ視点 · {ctx.summary.roles[ctx.role]}。共有Lab内でサーバーが役割と適用条件を確認します。</p>
      <DataTable rows={Object.entries(ctx.summary.availableRoles).map(([id, roles]) => ({ id, roles:roles.map(r => ctx.summary.roles[r]).join(' / ') }))}
        columns={[[ 'id','Action' ],['roles','ロール']]} /><div className="actions"><Button onClick={() => ctx.navigate('explorer','failed')}>権限拒否の履歴</Button></div></section>,
    ai: <AI key={ctx.target} ctx={ctx} />,
    analytics: <Analytics ctx={ctx} />,
  };
  return <>
    <Heading eyebrow="PLATFORM / FOUNDRY REFERENCE PROJECT" title={title} description={description}>
      {tab !== 'model-guide' && <EvidenceButton id={root} open={ctx.openEvidence} />}{tab === 'ai' && <EvidenceButton id="aipDesign" open={ctx.openEvidence} />}
    </Heading>
    <details className="compact-resources">
      <summary>別の製品・ガイドを開く</summary>
      <CompactPicker label="構築ガイド・製品を選ぶ" current={tab} change={id => ctx.navigate('platform', id)}
        options={[[ 'model-guide','Ontology の構築図' ], ...products.map(([,name,,id]) => [id,name])]} />
    </details>
    <div className="platform-grid split">
      <aside className="panel source-list"><div className="panel-header"><h2>リソース</h2></div>
        <div><button className={tab === 'model-guide' ? 'selected' : ''} aria-current={tab === 'model-guide' ? 'page' : undefined} onClick={() => ctx.navigate('platform','model-guide')}>
          <Icon icon="diagram-tree" size={14} /><span>Ontology の構築図</span>
        </button></div>
        {products.map(([state, name, , id, source]) => <div key={id}>
          <button className={id === tab ? 'selected' : ''} aria-current={id === tab ? 'page' : undefined} onClick={() => ctx.navigate('platform',id)}>
            <Icon icon={['pipeline','connection','lineage'].includes(id) ? 'flows' : id === 'ai' ? 'flash' : 'application'} size={14} />
            <span>{name}{state === '部分' && <small title={evidence[source].title}>部分対応</small>}</span>
          </button>
        </div>)}</aside>
      <div>{selections[tab]}</div>
    </div>
  </>;
}
