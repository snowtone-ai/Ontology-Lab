import { useEffect, useRef, useState } from 'react';
import { AnchorButton, Button, Callout, HTMLSelect, Icon, InputGroup, Tag } from '@blueprintjs/core';
import { evidence } from './evidence.js';
import { CompactPicker, Confirm, DataTable, EvidenceBody, EvidenceButton, focusOnCompact, Heading, Json, Loading, PagedTable, Subnav, useApi } from './ui.jsx';

const worldTabs = [['workflow','導入前の業務'], ['staff','組織・人員'], ['theatres','手術室・設備'], ['beds','病床'], ['compare','導入前後を比較']];
const fieldWork = {
  access: { name:'待機リスト担当', decides:'EPRの現行行を確認し、手術を待つ経路と臨床優先度を抽出する。',
    bottleneck:'旧行が紛れたり重複したりすると、待機件数や候補の優先順位が変わる。', sources:['patients','epr'], evidence:'dpia', route:['operations','pathways'] },
  preop: { name:'術前評価担当', decides:'手術に必要な術前評価が揃ったかを確認し、次の判断に使える状態を伝える。',
    bottleneck:'術前評価とEPRで患者IDの体系が異なると、評価済みでも経路に結び付かない。', sources:['preop'], evidence:'perioperative', route:['operations','poa'] },
  theatre: { name:'手術室・勤務担当', decides:'担当医の勤務と休暇、手術室、機器、病床の予定を確認する。',
    bottleneck:'空き枠があっても、必要な人員・設備・病床の一つが不足すれば計画を立て直す。', sources:['staff','staffLeave','anaesthetists','theatres','beds'], evidence:'northampton', route:['operations','diary'] },
  scheduler: { name:'予約担当', decides:'候補の手術時間と術前評価を、担当医と施設の空き枠に突き合わせる。予約・取消を手術台帳に記録する。',
    bottleneck:'メールと別々の表で日時を調整すると、回答待ちの間に空き時間や勤務の予定が変わり得る。', sources:['sessions'], evidence:'kingston', route:['operations','requests'] },
  quality: { name:'データ品質担当', decides:'待機リストの修正内容を確認し、元のEPRへ適用する。',
    bottleneck:'共有表だけ直すと、次のEPR抽出で古い値が戻る。修正後の元データまで確かめる必要がある。', sources:['epr'], evidence:'dpia', route:['operations','writeback'] },
};
const scenarioTypes = [
  ['absence', '医師の欠勤', 'staff'], ['leave', '時間帯を指定した休暇', 'staff'], ['anaesthetistAbsence', '麻酔担当の欠勤', 'anaesthetists'],
  ['failure', '設備故障', 'theatres'], ['beds', '病床不足', 'beds'],
  ['surge', '需要増', null], ['mismatch', '患者IDの照合失敗', 'preop'], ['delay', '取込遅延', null],
];

export function World({ ctx }) {
  const current = worldTabs.some(([id]) => id === ctx.tab) ? ctx.tab : 'workflow';
  const columns = {
    staff: [['id','職員ID'], ['specialty','診療科'], ['rosterKey','勤務表ID'], ['available','勤務状態', r => r.available ? '勤務可' : '欠勤']],
    theatres: [['id','手術室'], ['site','拠点'], ['equipment','設備', r => r.equipment.join(' / ')], ['working','状態', r => r.working ? '稼働可' : '停止中']],
    beds: [['id','病床グループ'], ['site','拠点'], ['capacity','確保可能な病床']],
  };
  return <>
    <Heading eyebrow="BEFORE / FIELD OPERATIONS" title="導入前の現場" description="一つの予約を決めるまでに、誰がどの資料を見ていたか。">
      <AnchorButton href="#data" icon="database" intent="primary">元データを調べる</AnchorButton>
      <EvidenceButton id="kingston" open={ctx.openEvidence} />
    </Heading>
    <Subnav tabs={worldTabs} current={current} change={tab => ctx.navigate('world', tab)} label="現場" />
    {current === 'workflow' ? <div className="split">
      <WorldHandoffs ctx={ctx} />
      <div className="stack">
        <section className="panel detail"><div className="detail-caption"><span className="eyebrow">NHS 組織</span><Tag minimal>FACT</Tag></div>
          <dl className="world-governance">
            <div><dt>NHS England</dt><dd>共通基盤を調達し、導入する組織向けにDPIAのひな型を作成。</dd></div>
            <div><dt>Hospital Trust</dt><dd>Inpatients CCS のデータ管理者。院内の処理とアクセスを決定。</dd></div>
            <div><dt>Integrated Care Board</dt><dd>FDP全体では、地域のICBも自組織のインスタンスとアクセスを管理。</dd></div>
          </dl>
          <div className="actions"><Button icon="people" onClick={() => ctx.navigate('world', 'staff')}>診療科・担当医</Button><EvidenceButton id="governance" open={ctx.openEvidence} /></div>
        </section>
        <section className="panel detail"><h3>導入のタイムライン</h3>
          <ol className="workflow">
            <li><div><strong>2023年4月 · Kingston Hospital</strong><p>待機リストと手術計画のために導入。</p><EvidenceButton id="kingston" open={ctx.openEvidence} /></div></li>
            <li><div><strong>2023年11月 · NHS England</strong><p>全国のFDP-ASを調達。既存プログラムは移行対象。</p><EvidenceButton id="contract" open={ctx.openEvidence} /></div></li>
            <li><div><strong>2025年3月 · University Hospitals Sussex</strong><p>患者リスト、手術セッション、予約依頼の研修資料を公開。</p><EvidenceButton id="sussex" open={ctx.openEvidence} /></div></li>
          </ol>
        </section>
        <Scenario ctx={ctx} />
      </div>
    </div> : current === 'compare' ? <Comparison ctx={ctx} /> : <div className="split">
      <div className="panel"><div className="panel-header"><h2>{worldTabs.find(([id]) => id === current)[1]}</h2><Tag minimal>SYNTHETIC</Tag></div>
        <PagedTable key={current} route={current} version={ctx.version} columns={columns[current]}
          onSelect={row => ctx.navigate('data', current, row.id)} /></div><Scenario ctx={ctx} />
    </div>}
  </>;
}

function WorldHandoffs({ ctx }) {
  const [selected, select] = useState('scheduler');
  const team = fieldWork[selected];
  const teamButton = (id, handoff) => <button type="button" aria-pressed={selected === id} onClick={() => select(id)}>
    <strong>{fieldWork[id].name}</strong><span>{handoff}</span>
  </button>;
  return <section className="panel">
    <div className="panel-header"><div><h2>選択的手術の分担と受け渡し</h2><small>関係図の担当を選び、判断と元台帳を確認できます。</small></div><Tag minimal>RECONSTRUCTED</Tag></div>
    <div className="world-handoffs" role="group" aria-label="Trust内の担当と受け渡し">
      <div className="world-inputs">
        {teamButton('access', '待機経路と優先度')}
        {teamButton('preop', '術前評価の結果')}
        {teamButton('theatre', '勤務と施設の空き')}
      </div>
      <div className="world-handoff-label"><Icon icon="arrow-down" size={15} /> 予約判断へ</div>
      {teamButton('scheduler', '3つの入力を照合し、手術台帳に確定を記録')}
      <div className="world-handoff-label">待機リストの誤りは別ルートで修正</div>
      {teamButton('quality', '待機リスト担当から修正内容を受け、元のEPRに戻す')}
    </div>
    <div className="detail world-team" aria-live="polite">
      <h3>{team.name}の判断</h3><p>{team.decides}</p>
      <p><strong>確認が止まる条件</strong> {team.bottleneck}</p>
      <div className="actions" aria-label="現在の合成台帳">
        {team.sources.map(id => {
          const source = ctx.summary.stages[id];
          return <Button key={id} size="small" icon="database" onClick={() => ctx.navigate('data', id)}>{source.name} · {source.rows.toLocaleString()} 行</Button>;
        })}
      </div>
      <div className="actions"><Button variant="minimal" icon="arrow-right" onClick={() => ctx.navigate(...team.route)}>導入後の業務を見る</Button>
        <EvidenceButton id={team.evidence} open={ctx.openEvidence} /></div>
    </div>
  </section>;
}

export function Scenario({ ctx }) {
  const [type, setType] = useState('absence');
  const [picked, setPicked] = useState(null);
  const [date, setDate] = useState(ctx.summary.date);
  const [start, setStart] = useState('08:00');
  const [end, setEnd] = useState('12:00');
  const [status, setStatus] = useState('confirmed');
  const table = scenarioTypes.find(([id]) => id === type)[2];
  const { data } = useApi(table ? 'raw?table=' + table + '&limit=30' : null, ctx.version);
  const id = picked ?? data?.rows?.[0]?.row ?? data?.rows?.[0]?.id;
  const timed = type === 'leave';
  const disabled = ctx.busy || Boolean(table && !id) || timed && (!date || !start || !end || start >= end);
  const command = { kind:'scenario', scenario:type, id, ...(timed && { date, start, end, status }) };
  return <section className="panel detail">
    <div className="section-title"><h2>現場条件を変える</h2><EvidenceButton id="synthetic" open={ctx.openEvidence} /></div>
    <label className="field">シナリオ<Html label="シナリオ" value={type} values={scenarioTypes} change={v => {setType(v);setPicked(null);}} /></label>
    {table && <label className="field">対象ID<Html label="対象ID" value={id ?? ''} values={data?.rows.map(r => [r.row ?? r.id, (r.row ?? r.id) + (r.specialty ? ' · ' + r.specialty : '')]) ?? []} change={setPicked} /></label>}
    {timed && <>
      <label className="field">休暇日<InputGroup type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      <div className="filters">
        <label className="field">開始時刻<InputGroup type="time" value={start} onChange={e => setStart(e.target.value)} /></label>
        <label className="field">終了時刻<InputGroup type="time" value={end} onChange={e => setEnd(e.target.value)} /></label>
      </div>
      <label className="field">休暇の状態<Html label="休暇の状態" value={status} values={[[ 'confirmed','確定' ],[ 'requested','申請中' ]]} change={setStatus} /></label>
      <div className="actions"><EvidenceButton id="staffLeave" open={ctx.openEvidence} />
        <Button variant="minimal" icon="database" onClick={() => ctx.navigate('data', 'staffLeave')}>休暇台帳を開く</Button></div>
    </>}
    {type === 'anaesthetistAbsence' && !ctx.summary.stages.anaesthetists.rows && <>
      <p className="small muted">この台帳には麻酔担当が登録されていません。</p>
      <Button icon="add" disabled={ctx.busy || !ctx.summary.availableRoles.scenario.includes(ctx.role)}
        onClick={() => ctx.act({ kind:'scenario', scenario:'anaesthesiaRoster' })}>合成の麻酔ロスターを登録</Button>
    </>}
    <p className="small muted">元システムを更新します。手動取込または定期取込でOntologyへ反映されます。</p>
    <div className="actions"><Button intent="primary" icon="lightning" disabled={disabled} onClick={() => ctx.act(command)}>適用</Button>
      <Button disabled={disabled} onClick={() => ctx.act({ ...command, enabled:false })}>解除</Button>
      <Button icon="refresh" disabled={ctx.busy} onClick={() => ctx.act({ kind:'run' })}>取込</Button></div>
  </section>;
}

function Html({ value, values, change, label }) {
  return <HTMLSelect fill aria-label={label} value={value} options={values.map(([value, label]) => ({ value, label }))}
    onChange={event => change(event.target.value)} />;
}

export function Comparison({ ctx }) {
  const [days, setDays] = useState(14);
  const { data, error } = useApi('compare?days=' + days, ctx.version);
  return <div className="split">
    <section className="panel"><div className="panel-header"><div><h2>同一入力で予約計画を比較</h2><small>現在の患者・日程・人員・設備・病床を使用</small></div>
      <HTMLSelect aria-label="比較期間" value={days} options={[14, 28, 42, 84].map(n => ({value:n,label:n + '日'}))} onChange={event => setDays(Number(event.target.value))} /></div>
      {data ? <><div className="bars" aria-label="予約が埋めた空き時間の割合">
        {data.map(row => <div key={row.id}><span>{row.label}</span><meter min="0" max="100" value={row.utilization} /><strong>{row.utilization}%</strong></div>)}
      </div><DataTable rows={data} columns={[
        ['label','運用'],['booked','計画件数'],['minutes','充足分'],['over','長期待機対象'],['priorityTwo','P2件数'],['averageWeeks','平均RTT週'],
        ['manualChecks','個別照合回数'],
      ]} /></> : <Loading error={error} />}
    </section>
    <section className="panel detail"><h2>比較の前提</h2>
      <p>台帳ベースでは現行のソースを待機期間順に並べ、候補ごとにデータを照合します。統合版は取込済みデータを同じ予約制約で評価します。取込と設計が同じ条件なら、待機期間順の予約数は一致します。</p>
      <p>充足率は、これから予約できる時間に対して計画が埋めた割合です。計画件数は手術完了数と区別します。</p>
      <div className="actions"><EvidenceButton id="osr" open={ctx.openEvidence} />
        <Button variant="minimal" icon="citation" onClick={() => ctx.openEvidence('evaluation')}>手術室稼働の実測研究</Button></div>
    </section>
  </div>;
}

export function DataMode({ ctx, plain = false }) {
  const stages = ctx.summary.stages;
  const table = Object.hasOwn(stages, ctx.tab) ? ctx.tab : 'epr';
  const [selected, setSelected] = useState(ctx.target ?? null);
  const [filter, setFilter] = useState('');
  const [lastRoute, setLastRoute] = useState([table, ctx.target]);
  if (lastRoute[0] !== table || lastRoute[1] !== ctx.target) {
    setLastRoute([table, ctx.target]);
    setSelected(ctx.target ?? null);
    setFilter('');
  }
  const dataList = useRef(null);
  const record = useRef(null);
  useEffect(() => {
    if (ctx.target) focusOnCompact(record);
  }, [ctx.target]);
  const result = useApi(selected && 'raw?table=' + table + '&q=' + encodeURIComponent(selected), ctx.version);
  const row = result.data?.rows.find(item => (item.row ?? item.id) === selected);
  const edit = {
    epr: ['優先度', [['P2','P2'],['P3','P3'],['P4','P4']], row?.priority],
    preop: ['評価', [[true,'済'],[false,'未完了']], row?.ready],
    staff: ['勤務状態', [[true,'勤務可'],[false,'欠勤']], row?.available],
    anaesthetists: ['勤務状態', [[true,'勤務可'],[false,'欠勤']], row?.available],
    theatres: ['設備状態', [[true,'稼働'],[false,'停止']], row?.working],
    beds: ['病床枠', Array.from({ length: 13 }, (_, i) => [i, i + '床']), row?.capacity],
  }[table];
  const preview = useApi('raw?table=' + table + '&limit=1', ctx.version).data?.rows[0];
  const columns = preview ? Object.keys(preview).slice(0, 9).map(key => [key, key]) : [];
  const chooseSource = key => {
    if (key !== table || ctx.target) return ctx.navigate('data', key);
    setSelected(null);
    setFilter('');
  };
  return <>
    {!plain && <Heading eyebrow="BEFORE / DATA FRAGMENTATION" title="分断されたデータ" description="ソースの主キー、更新頻度、履歴と不整合を調べる。"><EvidenceButton id="dpia" open={ctx.openEvidence} /></Heading>}
    <CompactPicker label="元データを選ぶ" current={table} change={chooseSource}
      options={Object.entries(stages).map(([key, source]) => [key, source.name])} />
    <div className="data-split split">
      <section className="panel source-list"><div className="panel-header"><h2>ソース</h2></div>
      {Object.entries(stages).map(([key, source]) => <button key={key} className={key === table ? 'selected' : ''} aria-current={key === table ? 'page' : undefined}
        onClick={() => chooseSource(key)}><Icon icon="database" size={15} /><span>{source.name}<small>{source.rows.toLocaleString()} 行</small></span></button>)}</section>
      <section className="panel" ref={dataList} tabIndex={-1}><div className="panel-header"><div><h2>{stages[table].name}</h2><small>{stages[table].owner} · {stages[table].cadence}</small></div><Tag minimal>SYNTHETIC</Tag></div>
        <div className="filters"><InputGroup type="search" aria-label="ソースを検索" leftIcon="search" placeholder="ID・値を検索" value={filter} onChange={e => setFilter(e.target.value)} />
          <Tag minimal>主キー {stages[table].key}</Tag>
          <AnchorButton icon="download" href={'/api/export?table=' + table} download>CSV</AnchorButton></div>
        <PagedTable key={table} route="raw" query={{ table, q:filter }} version={ctx.version} columns={columns}
          selected={selected} onSelect={item => { setSelected(item.row ?? item.id); focusOnCompact(record); }} /></section>
      <aside className="panel detail" ref={record} tabIndex={-1} aria-label="元レコード">
        <Button className="detail-jump" variant="minimal" icon="arrow-up" onClick={() => focusOnCompact(dataList)}>一覧に戻る</Button>
        <h2>元レコード</h2>
        {row ? <><Json value={row} />{edit && <label className="field">{edit[0]}<Html value={String(edit[2])}
          values={edit[1].map(([value,label]) => [String(value),label])}
          change={v => ctx.act({ kind:'edit', table, id:selected, value:edit[1].find(([value]) => String(value) === v)[0] })} /></label>}</>
          : <p className="muted">探索する行を選択してください。</p>}
        <div className="actions"><Button icon="cloud-download" onClick={() => ctx.act({ kind:'run' })}>パイプライン取込</Button>
          <EvidenceButton id={table === 'staffLeave' ? 'staffLeave' : table === 'anaesthetists' ? 'careProfessional' :
            table === 'sessions' || table === 'staff' ? 'inputSpec' : 'synthetic'} open={ctx.openEvidence} /></div>
      </aside>
    </div>
  </>;
}

const deploymentSteps = [
  ['observation','現場調査','事実と課題を整理','Excelの更新待ちや術前評価の一致を確認し、誤予約を避けるうえで支障となる箇所を特定する。','kingston','data','epr'],
  ['requirements','要件と優先順位','検証可能な判断を定義','予約担当には空き時間、臨床担当には術前評価と優先度、品質担当には変更申請と照合状態が必要。','dpia','operations','alerts'],
  ['model','Object Model','患者と経路を分ける','1人の複数経路と、1経路の複数ソース行は別。Patient・Pathway・TheatreSession・Change Requestに分割し、多対1のLinkを定義する。','design','platform','ontology'],
  ['lifecycle','Lifecycle','変更の段階を表す','アラートの確認、Change Logへの申請、元EPRへの適用、取込の確認は別段階。臨床レビューと予約確定にも担当を分ける。','dpia','operations','writeback'],
  ['enrichment','Enrichments','候補の根拠を計算する','術前評価の照合、RTT週、6-4-2のレビュー時点、利用可能時間を計算する。キーを壊した時の失敗と修正を追う。','aviation','platform','pipeline'],
  ['interface','Interface','共有リストと診療科別キュー','共有リストはまとめて調べやすい。診療科別では担当の案件を絞り込める。選択すると実際の待機リストが変わる。','design','operations','pathways'],
  ['validate','現場検証と成果','統合後の判断を試す','同じ現場条件で別の優先順位を実行する。件数と待機長の交換条件を観察し、KPIと失敗のTraceを調べる。','osr','world','compare'],
];

export function Deployment({ ctx }) {
  const step = deploymentSteps.find(([id]) => id === ctx.tab) ?? deploymentSteps[0];
  const [id, label, title, detail, evidenceId, mode, tab] = step;
  return <>
    <Heading eyebrow="DEPLOYMENT / USE CASE LIFECYCLE" title="現場理解から業務設計へ" description="Deployment Strategist と FDE の視点で、一連の判断を実装と検証につなぐ。">
      <EvidenceButton id="roles" open={ctx.openEvidence} />
    </Heading>
    <CompactPicker label="導入の段階を選ぶ" current={id} change={key => ctx.navigate('deployment', key)}
      options={deploymentSteps.map(([key, name], index) => [key, (index + 1) + '. ' + name])} />
    <div className="split"><section className="panel step-index">
      <div className="panel-header"><h2>導入プロジェクト</h2><Tag minimal>RECONSTRUCTED</Tag></div>
      <ol className="workflow selectable">{deploymentSteps.map(([key, name, task], index) => <li key={key} className={id === key ? 'active' : ''}>
        <span>{index + 1}</span><button type="button" aria-current={id === key ? 'step' : undefined} onClick={() => ctx.navigate('deployment', key)}><strong>{name}</strong><small>{task}</small></button>
      </li>)}</ol></section>
      <section className="panel detail"><div className="detail-caption"><span className="eyebrow">{label}</span><EvidenceButton id={evidenceId} open={ctx.openEvidence} /></div>
        <h2>{title}</h2><p>{detail}</p>
        {id === 'interface' && <Callout title="採用する構成">
          <label className="field">業務画面<Html label="業務画面" value={ctx.summary.preferences.workflow}
            values={[['Shared queue','共有リスト'],['Service worklists','診療科別の作業リスト']]}
            change={v => ctx.act({ kind:'decision', value:v })} /></label>
        </Callout>}
        {id === 'model' && <dl className="facts"><div><dt>Patient → RTT Pathway</dt><dd>1 : N</dd></div><div><dt>RTT Pathway → Pre-op</dt><dd>0 : 1</dd></div>
          <div><dt>Theatre Session → Booking</dt><dd>1 : N</dd></div><div><dt>Pathway → Change Log</dt><dd>1 : N</dd></div></dl>}
        <div className="actions"><Button intent="primary" icon="arrow-right" onClick={() => ctx.navigate(mode, tab)}>この段階を操作する</Button>
          {id === 'model' && <Button icon="diagram-tree" onClick={() => ctx.navigate('platform','model-guide','build')}>Ontology の構築手順を開く</Button>}</div>
        <details><summary>判断の根拠と出典を見る</summary><EvidenceBody entry={evidence[evidenceId]} open={ctx.openEvidence} /></details>
      </section>
    </div>
  </>;
}

export function Experiments({ ctx }) {
  const [name, setName] = useState('');
  return <section className="panel detail"><h2>実験状態</h2>
    <p className="muted">同じデータ・ルールと時刻を保存し、別の判断を同じ初期条件で試します。</p>
    <div className="actions"><InputGroup aria-label="実験名" placeholder="実験名" maxLength={50} value={name} onChange={e => setName(e.target.value)} />
      <Button icon="floppy-disk" disabled={!name.trim()} onClick={() => ctx.act({ kind:'save', name })}>保存</Button></div>
    {ctx.summary.snapshots.map(id => <div key={id} className="experiment-row"><strong>{id}</strong>
      <Confirm message={'「' + id + '」の状態に戻しますか？'} action={() => ctx.act({ kind:'restore', id })} icon="history">復元</Confirm></div>)}
    <div className="actions">{[1, 7, 14].map(days => <Button key={days} onClick={() => ctx.act({ kind:'advance', days })}>+{days}日</Button>)}
      <Confirm icon="reset" intent="warning" variant="minimal" message="現在の実験を合成データの初期状態に戻しますか？"
        action={() => ctx.act({ kind:'reset' })}>初期化</Confirm></div>
  </section>;
}
