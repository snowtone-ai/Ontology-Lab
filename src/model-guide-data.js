export const bookingExample = { pathway:'RTT-00007', session:'L-017' };

export const modelObjects = [
  { name:'Patient', label:'患者', id:'P-00007', role:'1人につき1 Object', source:'Patient identity crosswalk',
    reason:'同じ患者が複数の手術を待つことがあるため、患者の識別と待機経路の状態を分けました。MRN と術前評価 ID は、元システム間を照合する属性として持ちます。',
    fields:[
      ['patients.id', 'id · 文字列 / 主キー', 'P-00007。Lab 内で患者を特定するキー。'],
      ['patients.mrn', 'mrn · 文字列', 'MRN-700006。EPR の患者参照と一致させる。'],
      ['patients.preopId', 'preopId · 文字列', 'POA-44006。術前評価が同じ患者かを確かめる。'],
    ], screen:['患者の元台帳を開く','data','patients','P-00007'] },
  { name:'RTT Pathway', label:'手術の待機経路', id:'RTT-00007', role:'1つの待機経路につき1 Object（初期設定）',
    source:'EPR → Pipeline · Pathway output',
    reason:'優先度、待機開始日、術前評価、予約状態は経路ごとに変化します。同じ経路の履歴は行IDで保存し、業務では更新時刻が最も新しい行を使います。',
    fields:[
      ['epr.id / epr.row', 'sourceId / sourceRow · 文字列', '経路IDと元の行ID。重複解決が有効なら主キー id は経路ID。無効なら行ID。'],
      ['epr.patient → patients.mrn', 'patient · 文字列 / null', 'MRN-700006 を照合し、P-00007 を保持する。照合できない場合は null。'],
      ['epr.referred + 業務日', 'referred / weeks · 日付文字列 / 整数 / null', '開始日と経過した週数。開始日の欠損は null として残す。'],
      ['epr.priority / minutes / overnight', 'priority / minutes / overnight · 文字列 / 数値 / 真偽値', 'P2〜P4、必要な手術時間、術後の病床が必要か。'],
      ['preop.pathway + 患者照合 + 更新時刻', 'preopRow / readiness / ready', 'RTT-00007 と POA-44006 を照合。初期設定では24時間以内の評価を有効とし、評価行・状態・予約判定用の真偽値を分けて持つ。'],
      ['有効な Booking または epr.status', 'session / status · 文字列 / null', '予約・実施済みなら枠と状態を参照。未予約時の状態は EPR 由来。'],
    ], screen:['待機経路を Object Explorer で開く','platform','objects','RTT-00007'] },
  { name:'Pre-op assessment', label:'術前評価', id:'CHECK-7', role:'経路につき0〜1件のソース行', source:'Pre-op assessment',
    reason:'術前評価は担当部署も更新時刻も異なります。同じ経路IDの評価を見つけた後、患者の POA ID も一致するか確認します。未照合・期限超過・未完了を区別して予約候補から外します。',
    fields:[
      ['preop.row / pathway / patient', 'preopRow への参照', 'CHECK-7 → RTT-00007。patient は POA-44006。'],
      ['preop.ready / updated', 'Pathway.ready / readiness', '経路と患者の照合、鮮度、評価完了のすべてを確認する。'],
    ], screen:['術前評価の元データを開く','data','preop','CHECK-7'] },
  { name:'Theatre Session', label:'手術セッション', id:bookingExample.session, role:'午前・午後などの手術枠ごとに1 Object',
    source:'手術枠 + ロスター・休暇 + 手術室 + 病床 + 予約台帳',
    reason:'枠を独立させると、1つの枠に複数の経路を割り当て、残り時間と病床を候補全体で計算できます。設備の稼働と担当者の勤務も枠の属性に集約します。',
    fields:[
      ['sessions.id / day / slot / minutes', 'id / date / slot / minutes', '主キーは L-017 など。固定のシミュレーション起点に day を足して日付を出し、分単位で容量を持つ。'],
      ['sessions.rosterKey → staff.rosterKey', 'staff / availability', '担当医IDと、休暇・手術室稼働・麻酔カバーを加味した稼働可否。'],
      ['sessions.theatre / bedGroup → 設備・病床の台帳', 'site / equipment / beds', '拠点、設備の一覧、病床数。'],
      ['予約台帳の Booking', 'booked / planned / usedBeds', '件数と時間は booked のみ。病床は、入院を伴う booked と completed を数える。'],
    ], screen:['手術セッションを開く','operations','sessions',bookingExample.session] },
  { name:'Booking', label:'確定予約', id:'確定時に UUID', role:'模擬予約台帳のレコード', source:'予約確定（book）の出力',
    reason:'経路と枠を別々に管理し、予約を間に置くことで、どの臨床レビューを根拠に、誰がいつどの枠を確保したかを追跡できます。Lab では模擬予約台帳に保持し、取消・実施の状態も保存します。初期配置の予約は BASE- で始まり、レビューや Trace を持ちません。',
    fields:[
      ['Pathway.sourceId + Patient.id + Session.id', 'pathway / patient / session · 文字列', '経路・患者・枠を参照する。'],
      ['臨床レビュー + 確定の実行', 'request / actor / trace / status', 'レビュー依頼ID、実行ロール、Trace ID。確定時の状態は booked。'],
      ['Pathway.minutes / overnight', 'minutes / overnight · 数値 / 真偽値', '予約時の手術時間と病床要否。'],
    ], screen:['予約台帳を開く','operations','bookings'] },
  { name:'Elective Alert', label:'待機経路の要確認事項', id:'AL- + Pathway ID', role:'要確認理由がある現行の待機・延期経路ごと',
    source:'Pathway の品質・待機条件から生成',
    reason:'長期待機、術前評価の未照合、開始日の欠損など、担当者が調べるべき複数の理由を一つの経路にまとめます。確認済みかどうかは元行と確認理由を照合します。',
    fields:[
      ['Pathway.id / reasons', 'id / pathway / reasons · 文字列 / 配列', 'アラートのID、対象の経路ID、要確認理由。'],
      ['担当者による確認記録', 'acknowledged · 真偽値', '同じ元行を確認済みで、現在の理由をすべて確認していれば true。'],
    ], screen:['Elective Alerts を開く','operations','alerts'] },
];

export const actionFlows = [
  { id:'booking', label:'手術を予約', route:['予約画面を開く','operations'],
    steps:[
      ['候補を調べる', 'CheckBookingEligibility', 'Pathway と手術枠を突き合わせ、術前評価、担当医、設備、残り時間、病床を確認する。'],
      ['臨床レビュー', 'review · 臨床担当（初期設定）', '枠を指定して候補を確認するか、枠未定の予約依頼を作る。依頼は reviewed になる。'],
      ['予約を確定', 'book · 予約担当', '最新の制約と有効なレビューを再確認。通過すると Booking を作成し、依頼を booked に更新する。'],
      ['結果を追跡', 'Booking → Inpatients / Trace', '確定は模擬予約台帳に記録され、経路の状態とセッション利用が変わる。却下の理由も Trace で追える。'],
    ] },
  { id:'correction', label:'EPRの元データを修正', route:['Change Log を開く','operations','writeback'],
    steps:[
      ['変更を申請', 'requestChange / executeActionType', '経路の修正を申請し、Change Log に requested を追加する。申請は元行を参照する。'],
      ['EPR に適用', 'apply · 品質担当', '申請を合成 EPR に反映して applied にする。'],
      ['再取込で確認', 'run · FDE', 'Pipeline が修正した行を取り込み、反映が確認できると confirmed になる。'],
    ] },
  { id:'theatre', label:'空き枠を振り替える', route:['Available Sessions を開く','operations','offers'],
    steps:[
      ['枠を募集', 'offerTheatre · 予約担当 / 運用管理者', '今後12週間の予約のない枠を振替候補にする。'],
      ['振替先を承認', 'approveTheatre · 運用管理者', '候補の担当医と診療科を選び、勤務と手術室の条件を確認する。'],
      ['枠に反映', 'applyTheatre · 予約担当 / 運用管理者', '承認済みの振替を枠に適用し、取得データへ反映される経路を追う。'],
    ] },
  { id:'tasks', label:'手術枠の課題を処理', route:['Theatre Actions を開く','operations','theatreActions'],
    steps:[
      ['課題を作成', 'createTheatreTask · 予約担当 / 運用管理者', '手術枠に課題と担当者を割り当てる。'],
      ['担当を引き継ぐ', 'updateTheatreTask · 課題担当 / 運用管理者', '未処理の課題の担当・状態を更新する。'],
      ['解決を記録', 'updateTheatreTask → Trace', '症例追加で解決する際は、対象枠の確定済み予約を照合する。'],
    ] },
];

export const buildRecipe = [
  { title:'元の履歴行に名前を付ける', fields:[
    ['表示名 / API 名', '経路履歴 / PathwayHistory'], ['データセット', 'EPR · Inpatient PTL'],
    ['主キー / タイトルキー', 'row / id'], ['残す属性の例', 'row, id, updated, priority'],
  ], reason:'RTT-00007 と RTT-00007-OLD は同じ経路の別の行です。主キーに id を選ぶと重複で拒否されます。row なら履歴行を特定でき、画面のタイトルは id で業務上の経路を読めます。', route:['Object Type の登録画面へ','platform','ontology','types'] },
  { title:'現在の経路を別の型にする', fields:[
    ['表示名 / API 名', '現在の経路 / CurrentPathway'], ['データセット', 'Pipeline · Pathway output'],
    ['主キー / タイトルキー', 'sourceId / id'], ['残す属性の例', 'sourceId, id, patient, priority, ready, status, sourceRow'],
  ], reason:'現在の判断には経路ごとに一つの Object が必要です。「最新の更新行を選択」が有効な状態で登録します。全ソース行を公開すると sourceId が重複し、この型の一意性が崩れます。', route:['Object Type の登録画面へ','platform','ontology','types'] },
  { title:'履歴と現行を Link で結ぶ', fields:[
    ['外部キー側 → 主キー側', 'PathwayHistory.id → CurrentPathway.sourceId'], ['順方向の表示名 / API 名', '現在の経路 / currentPathway'],
    ['逆方向の表示名 / API 名', '履歴行 / sourceHistory'], ['Object Explorer の確認例', 'RTT-00007-OLD → RTT-00007 → 履歴行'],
  ], reason:'履歴行を選んだ人は現在の経路に進め、現在の経路を選んだ人は複数の元行をたどれます。priority のような同じ文字列型の列でも、経路IDと意味が異なれば照合できません。', route:['Link Type の登録画面へ','platform','ontology','links'] },
  { title:'選択した履歴から変更を申請する', fields:[
    ['表示名 / API 名', '予約可能日を7日後に設定 / deferBooking'], ['対象 Object と Link', 'PathwayHistory → currentPathway'],
    ['実行ルール / 日数', '予約可能日の変更を申請 / 7日後'], ['提出条件', '臨床担当 · 有効な Pre-op が必要'],
  ], reason:'選択した履歴行から現行の待機経路を解決し、適用条件を確認して変更を申請します。結果は Change Log に残り、品質担当による EPR 適用と再取込につながります。', route:['Action Type の作成画面へ','platform','functions','action-types'] },
  { title:'Workshop で現場の操作にする', fields:[
    ['モジュール名の例', '経路履歴から可用日を確認'], ['Object Type', '経路履歴（PathwayHistory）'],
    ['選択した Object への Action', '予約可能日を7日後に設定'], ['検証する順番', '下書きを保存 → ローカル公開 → 公開版を開く'],
  ], reason:'担当者は台帳の列名を知らなくても、履歴行を選ぶと対象の現行経路を確認して申請できます。権限を切り替え、臨床担当でのみ実行できることと Trace を確かめます。', route:['Workshop で構成する','platform','workshop'] },
];
