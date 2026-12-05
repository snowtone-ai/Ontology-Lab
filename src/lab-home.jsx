import { Icon } from '@blueprintjs/core';

const stages = [
  ['現場を知る', 'globe', '予約担当が、患者の準備状況と手術室の空きをどう確かめていたかを見る。', [
    ['導入前の現場', '#world'], ['分断されたデータ', '#data'],
  ]],
  ['仕組みを組み立てる', 'diagram-tree', '元データの列を、患者や手術枠を表す Object・Link・Action に変える。', [
    ['Ontology の構築手順', '#platform/model-guide/build'], ['導入プロジェクト', '#deployment'], ['製品マップ', '#platform/home'],
  ]],
  ['操作して結果を追う', 'flows', '手術の予約や変更を試し、業務データへの反映を実行履歴で確かめる。', [
    ['入院患者の調整', '#operations'], ['実行履歴', '#explorer'],
  ]],
];

export function LabHome() {
  return <div className="case-home">
    <header className="case-hero">
      <div className="case-hero-copy">
        <p className="case-kicker">NHS England <span aria-hidden="true">/</span> Inpatients CCS</p>
        <h1>手術予約の現場から<br />Ontology を学ぶ</h1>
        <p>患者の待機リスト、術前評価、手術室の予定。別々の情報をつなぎ、予約を判断できる仕組みをたどります。</p>
        <div className="case-actions">
          <a className="case-start" href="#world">導入前の現場を見る <Icon icon="arrow-right" size={18} /></a>
          <a href="#operations">業務画面を開く <Icon icon="chevron-right" size={16} /></a>
        </div>
      </div>
      <div className="case-route">
        <h2>手術予約に使う情報</h2>
        <ul>
          <li><Icon icon="list" size={18} /> 待機リスト</li>
          <li><Icon icon="clipboard" size={18} /> 術前評価</li>
          <li><Icon icon="calendar" size={18} /> 手術室の予定</li>
        </ul>
        <p><Icon icon="arrow-down" size={16} /> つなぐと、予約候補を判断できる</p>
      </div>
    </header>
    <section className="case-journey" aria-labelledby="journey-title">
      <h2 id="journey-title">学習の流れ</h2>
      <ol>{stages.map(([title, icon, description, links], index) => <li key={title}>
        <h3><span className="stage-number">{index + 1}</span>{title}<Icon icon={icon} size={19} /></h3>
        <p>{description}</p>
        <ul>{links.map(([label, href]) => <li key={href}><a href={href}>{label}<Icon icon="chevron-right" size={16} /></a></li>)}</ul>
      </li>)}</ol>
    </section>
  </div>;
}
