import { useState } from 'react';
import { Button, Icon, Tag } from '@blueprintjs/core';
import { products } from './evidence.js';
import { actionFlows, bookingExample, buildRecipe, modelObjects } from './model-guide-data.js';
import { CompactPicker, EvidenceButton, Subnav } from './ui.jsx';

const productPhases = [
  ['取り込む', '元データ → 整形済みの行', 'database', ['connection', 'datasets', 'pipeline']],
  ['モデル化する', '行 → Object と業務ルール', 'diagram-tree', ['ontology', 'objects', 'functions']],
  ['業務で使う', 'Object → 画面と操作', 'application', ['workshop', 'developer', 'ai']],
  ['管理・検証する', '実行 → 監査と改善', 'timeline-events', ['home', 'lineage', 'security', 'analytics']],
];
const guideTabs = [['structure','構造・属性'], ['build','構築手順'], ['actions','Action の流れ']];

function OpenScreen({ ctx, route, primary = false }) {
  const [label, ...target] = route;
  return <Button icon="arrow-right" intent={primary ? 'primary' : undefined} onClick={() => ctx.navigate(...target)}>{label}</Button>;
}

export function ProductMap({ ctx }) {
  const [selected, select] = useState('ontology');
  const [, name, functionality, id, evidence] = products.find(item => item[3] === selected);
  return <section className="learning-map" aria-labelledby="product-map-title">
    <h3 id="product-map-title">製品をどの順番で使うか</h3>
    <p className="muted">EPR の情報を取り込み、待機経路を定義し、業務画面で予約します。製品を選ぶと、Lab でできる操作を確認できます。</p>
    <ol className="product-phases" aria-label="製品の工程">
      {productPhases.map(([label, output, icon, ids], index) => <li key={label}>
        <div className="phase-title"><Icon icon={icon} size={15} /><strong>{label}</strong></div>
        <small>{output}</small>
        <div className="phase-products">{ids.map(product => <button type="button" key={product} aria-pressed={selected === product}
          onClick={() => select(product)}>{products.find(item => item[3] === product)[1]}</button>)}</div>
        {index < productPhases.length - 1 && <span className="phase-arrow" aria-hidden="true"><Icon icon="arrow-right" size={14} /></span>}
      </li>)}
    </ol>
    <div className="product-selection">
      <div aria-live="polite"><strong>{name}</strong><p>{functionality}。</p></div>
      <div className="actions"><OpenScreen ctx={ctx} route={['製品画面を開く','platform',id]} />
        <EvidenceButton id={evidence} open={ctx.openEvidence} />
      </div>
    </div>
    <div className="actions">
      <OpenScreen ctx={ctx} primary route={['Ontology の構築図を開く','platform','model-guide']} />
      <OpenScreen ctx={ctx} route={['Action の流れを開く','platform','model-guide','actions']} />
    </div>
  </section>;
}

function ObjectDiagram({ ctx }) {
  const [selected, select] = useState('RTT Pathway');
  const object = modelObjects.find(item => item.name === selected);
  const node = (name) => {
    const { label, id } = modelObjects.find(item => item.name === name);
    return <button type="button" className="model-node" aria-pressed={selected === name} onClick={() => select(name)}>
      <strong>{name}</strong><span>{label}</span><code>{id}</code>
    </button>;
  };
  const connection = (label, icon = 'arrow-right') => <span className="model-edge"><small>{label}</small><Icon icon={icon} size={17} aria-hidden="true" /></span>;
  return <>
    <div className="model-diagram" aria-label="患者・経路・評価・予約の関係">
      <div className="model-chain">
        {node('Patient')}{connection('1人に複数')}{node('RTT Pathway')}{connection('評価0〜1件')}{node('Pre-op assessment')}
      </div>
      <div className="model-chain">
        {node('Elective Alert')}{connection('生成','arrow-left')}
        <span className="model-reference">RTT Pathway</span>{connection('予約履歴')}{node('Booking')}
      </div>
      <div className="model-chain model-capacity">
        <span className="model-reference">Booking</span>{connection('複数予約が同じ枠へ')}{node('Theatre Session')}
      </div>
    </div>
    <section className="model-inspector" aria-label="選択した要素の設計">
      <div aria-live="polite">
        <div className="section-title"><h3>{object.name} <span className="muted">· {object.label}</span></h3><Tag minimal>{object.role}</Tag></div>
        <p className="muted">元データ・処理　{object.source}</p>
        <p><strong>設計判断</strong>　{object.reason}</p>
        <table className="model-fields">
          <thead><tr><th scope="col">元の列・処理</th><th scope="col">Ontology の属性</th><th scope="col">業務上の意味</th></tr></thead>
          <tbody>{object.fields.map(([input, property, meaning]) => <tr key={input}><td><code>{input}</code></td><td><code>{property}</code></td><td>{meaning}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="actions"><OpenScreen ctx={ctx} route={object.screen} /></div>
    </section>
  </>;
}

function BuildSteps({ ctx, current }) {
  const setCurrent = index => ctx.navigate('platform','model-guide',index ? 'build-' + (index + 1) : 'build');
  const step = buildRecipe[current];
  return <>
    <p>EPR の履歴行から変更申請を作る5手順です。型を登録するには、視点を「FDE」に切り替えます。</p>
    <CompactPicker label="構築手順を選ぶ" current={String(current)} change={index => setCurrent(Number(index))}
      options={buildRecipe.map(({ title }, index) => [String(index), (index + 1) + ' / ' + buildRecipe.length + '　' + title])} />
    <ol className="recipe-steps step-index" aria-label="Ontology を作る順番">
      {buildRecipe.map(({title}, index) => <li key={title}>
        <button type="button" aria-current={current === index ? 'step' : undefined} onClick={() => setCurrent(index)}>
          <span>{index + 1}</span><strong>{title}</strong>
        </button>
      </li>)}
    </ol>
    <div className="model-inspector">
      <div aria-live="polite">
        <h3>{step.title}</h3>
        <dl className="recipe-values">{step.fields.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        <p><strong>設計判断</strong>　{step.reason}</p>
      </div>
      <div className="actions">
        <OpenScreen ctx={ctx} primary route={step.route} />
        {current === 1 && <OpenScreen ctx={ctx} route={['重複解決の設定を確認','platform','pipeline']} />}
        {current > 0 && <Button variant="minimal" icon="chevron-left" onClick={() => setCurrent(current - 1)}>前の手順</Button>}
        {current < buildRecipe.length - 1 && <Button onClick={() => setCurrent(current + 1)}>次の手順</Button>}
      </div>
    </div>
    <details className="model-extension">
      <summary>応用　Interface で異なる型を同じ項目で検索する</summary>
      <p>「経路の共通項目（<code>SharedPathway</code>）」に、必須の文字列 <code>reference</code> を登録します。「実装を設定」で <code>PathwayHistory.id → reference</code> と <code>CurrentPathway.sourceId → reference</code> を設定し、横断検索を開きます。どちらも経路IDという同じ意味を持つため、画面に共通列を出せます。履歴と現行をたどる関係は Link が担います。</p>
      <OpenScreen ctx={ctx} route={['Interface の登録画面へ','platform','ontology','interfaces']} />
    </details>
  </>;
}

function ActionDiagram({ ctx }) {
  const [selected, select] = useState(actionFlows[0].id);
  const flow = actionFlows.find(item => item.id === selected);
  return <>
    <Subnav tabs={actionFlows.map(({id,label}) => [id,label])} current={selected} change={select} label="業務別の Action" />
    <ol className="action-chain" aria-label={flow.label + 'の処理順'}>
      {flow.steps.map(([label, name, meaning], index) => <li key={label}>
        <div><span className="action-number">{index + 1}</span><strong>{label}</strong></div>
        <code>{name}</code><p>{meaning}</p>
        {index < flow.steps.length - 1 && <span className="phase-arrow" aria-hidden="true"><Icon icon="arrow-right" size={14} /></span>}
      </li>)}
    </ol>
    {selected === 'booking' && <p>初期データでは <code>{bookingExample.pathway}</code> の担当医は <code>ST-3</code> です。同じ担当医の <code>{bookingExample.session}</code> は予約候補になり、担当医が <code>ST-1</code> の <code>L-001</code> は制約で外れます。現在の条件は適合性関数で確認できます。</p>}
    <div className="actions"><OpenScreen ctx={ctx} primary route={flow.route} />
      {selected === 'booking' && <OpenScreen ctx={ctx} route={['この例を適合性関数で開く','platform','functions','booking-example']} />}
      <OpenScreen ctx={ctx} route={['Action Type の一覧','platform','functions']} />
      <OpenScreen ctx={ctx} route={['Trace を開く','explorer']} /></div>
  </>;
}

export function ModelGuide({ ctx }) {
  const recipeIndex = buildRecipe.findIndex((_, index) => ctx.target === 'build-' + (index + 1));
  const tab = recipeIndex >= 0 ? 'build' : guideTabs.some(([id]) => id === ctx.target) ? ctx.target : 'structure';
  return <section className="panel detail model-guide">
    <Subnav tabs={guideTabs} current={tab} change={value => ctx.navigate('platform','model-guide',value)} label="Ontology 設計図" />
    {tab === 'structure' ? <ObjectDiagram ctx={ctx} /> : tab === 'build' ? <BuildSteps ctx={ctx} current={Math.max(0,recipeIndex)} /> : <ActionDiagram ctx={ctx} />}
    <details className="model-extension">
      <summary>この構築例の範囲と出典</summary>
      <p><Tag minimal>RECONSTRUCTED</Tag> Ontology Lab の実装を、初期の合成データで説明します。NHS の公開入力仕様を参照しています。各 Trust の内部構成や設計判断は公開資料から確定できません。</p>
      <div className="actions"><EvidenceButton id="design" open={ctx.openEvidence} /><Button variant="minimal" icon="citation" onClick={() => ctx.openEvidence('inputSpec')}>公開入力仕様</Button></div>
    </details>
  </section>;
}
