# 検証記録

2026年12月1日–2日（日本時間）。対象は NHS England FDP の Inpatients CCS。Palantir Foundry Reference Project Aviation は技術参照。検証は合成環境で実施した。

## 一次資料と設計判断

| 資料 | Lab で確認・検証する内容 |
|---|---|
| [NHS Inpatients CCS DPIA](https://www.england.nhs.uk/wp-content/uploads/2025/06/fdp-dpia-inpatient-css.pdf#page=10) | 表紙・改訂表 v2.0、2024年10月。各 Trust 向けのひな型。選択的手術、EPR、ロスター、術前評価を接続する。待機リストの変更は Change Log に残り、品質担当者が元のEPRへ適用し、フィードで照合する。 |
| [NHS 製品カタログ](https://www.england.nhs.uk/digitaltechnology/nhs-federated-data-platform/solution-exchange-product-catalogue/inpatients/)・[GIRFT 指南 p.13](https://www.rjah.nhs.uk/media/pn4gq4e3/swaoc-hip-and-knee-delivery-guide-march-2023-final-v1-1.pdf#page=13) | 最大12週間の Assisted Theatre Scheduling と6・4・2週時点のレビュー。Labは手術枠、担当医、設備、病床、術前確認、日程、患者の予約可能日を照合する。警告閾値と役割別の許可は実験パラメーター。 |
| [Kingston Hospital 事例](https://www.england.nhs.uk/long-read/kingston-hospital-improving-use-of-surgical-theatres-with-nhs-fdp/)・[Chesterfield Royal Hospital 43秒](https://www.youtube.com/watch?v=Yj5D6Y8Pf6o&t=43s)・[同71秒](https://www.youtube.com/watch?v=Yj5D6Y8Pf6o&t=71s) | Kingston の旧運用はメールとExcel。Chesterfieldでは紙や壁面、交換するExcelから集約へ移った。公開字幕で旧運用と空き枠の判断を照合。固有システムや実績を別病院へ外挿しない。 |
| [DPIA p.5–6の管理責任](https://www.england.nhs.uk/wp-content/uploads/2025/06/fdp-dpia-inpatient-css.pdf#page=5)・[Northamptonshireの現場報告](https://www.england.nhs.uk/long-read/federated-data-platform-check-and-challenge-group-minutes-and-action-notes-18-october-2024/)・[NHS周術期ケアの改善指針](https://www.england.nhs.uk/long-read/theatres-surgery-and-perioperative-care/) | WORLDでは、Trust内で待機リスト、術前評価、勤務と設備が予約判断へ流れ、EPR修正は品質担当を経る関係を再構築した。担当を選ぶと、判断、ボトルネック、現在の台帳と件数、導入後の対応画面を開ける。TrustとICBのデータ管理責任は資料に沿って説明し、各施設の具体的な指揮系統は未検証。 |
| [RTT 2026年3月・全国統計](https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/05/Mar26-RTT-statistical-press-notice-PDF-545K-Dc1i9U.pdf#page=1)・[WLMDS](https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/wlmds/) | 18週以内65.3%、中央値11.3週などを待機分布の形の参考とした。患者と経路を分ける。生成シード642。EPR 4,239行、4,200経路、照合済み患者3,544件、重複ID39件、未照合の患者ID38件、術前評価で未照合139件。 |
| [NHS FDP調達・移行](https://www.england.nhs.uk/long-read/federated-data-platform-update/)・[OSRの見解](https://osr.statisticsauthority.gov.uk/news/nhs-england-federated-data-platform-fdp-presentation-and-communication-of-information-and-performance-metrics/)・[Chelsea and Westminsterの分割時系列研究](https://doi.org/10.1136/bmjhci-2025-101949) | 調達・移行と病院別の効果を分ける。施設別研究は予約時間と実際の稼働を別々に測定。Lab は合成入力から計画KPIを算出し、NHSの因果効果は推定しない。 |
| [Aviation 概要・104秒](https://www.youtube.com/watch?v=fAX5VXctpCA&t=104s)・[Action・148秒](https://www.youtube.com/watch?v=fAX5VXctpCA&t=148s)・[Ontology・129秒](https://www.youtube.com/watch?v=GONnAl2wwvw&t=129s)・[Lifecycle 設計手法](https://www.palantir.com/docs/foundry/use-case-life-cycle/solution-design) | 公開字幕でアラートの優先順、状態を変えるAction、元データとObjectの役割を照合。Object Model、Lifecycle、Enrichments、Interface の判断を DEPLOYMENT の操作課題に接続した。 |
| [NHS Inpatient Data Input Specification v115.1](https://www.england.nhs.uk/wp-content/uploads/2025/06/fdp-dpia-inpatient-data-specification.pdf#page=25) | `theatre_session_id`・`primary_consultant_id`・`specialty_id` を、Labの `id`・`rosterKey` から得る `staff`・`specialty` に対応させた。`On Offer` と担当変更後の `Taken` を表示。`booked_utilisation` は予約分に対応し、実績と調整済み稼働率は未実装。 |

## 公開画面と操作の比較

| 公開画面 | Lab での対応と差分 |
|---|---|
| [DPIA p.13](https://www.england.nhs.uk/wp-content/uploads/2025/06/fdp-dpia-inpatient-css.pdf#page=13)・[Sussex 研修資料 p.2](https://imtguides.uhsussex.nhs.uk/FDP/Guides/FDP%20Modules%20Overview.pdf#page=2) | 公開資料の架空データ画面は上部の機能・リストタブ、左の絞り込み、横長の一覧、行から開く詳細を使用。Labは6モードの左ナビ、上の拠点・診療科・担当医フィルター、ページング、右の常設詳細を採用。行の選択、表示列の追加・削除・順序変更、名前付きビューの保存に対応。Labの保存ビューはロール別のブラウザ設定。 |
| [Sussex 研修資料 p.5](https://imtguides.uhsussex.nhs.uk/FDP/Guides/FDP%20Modules%20Overview.pdf#page=5) | 元画面は選択した行の状態で操作ボタンが変わる。Labでは候補選択、臨床レビュー、予約依頼の確定・差し戻し、患者の予約可能日・担当医・優先度の変更、取消を対象にした。一括選択、Close Encounter、任意の Theatre Session 追加、Trust固有のタスク割当は未実装。 |
| [NHS 公式製品デモ 0:03](https://www.youtube.com/watch?v=zopIMaO1CMo&t=3s)・[0:20](https://www.youtube.com/watch?v=zopIMaO1CMo&t=20s) | 製品デモでは専用ハブから業務モジュールを選び、期間・診療科・担当医別の稼働状況からセッションへ進む。Labではモジュールタブから、診療科と週のヒートマップを開き、期間・拠点・担当医を絞り込んでセッションへ進む。稼働率の分子は予約分、分母は稼働可能な手術室時間。 |
| [NHS 公式製品デモ 0:50](https://www.youtube.com/watch?v=zopIMaO1CMo&t=50s)・[1:20](https://www.youtube.com/watch?v=zopIMaO1CMo&t=80s)・[2:20](https://www.youtube.com/watch?v=zopIMaO1CMo&t=140s) | Labではセッション、6-4-2レビュー、予約依頼、個別課題と各処理の履歴を追える。 |
| [University Hospitals Dorset SOP Appendix F・Digital Diary](https://uhdlocalguidelines.s3.amazonaws.com/Theatre-and-Recovery-UHD-Elective-Planning.pdf#page=41) | LabのDiaryはシミュレーション上の今日から7日ずつ、午前・午後の手術枠を表示する。拠点・診療科・担当医で絞り込み、予約台帳と同期済み術前評価から症例の経路を開く。取込済みの担当医の確定休暇から元レコードを開き、麻酔担当の配置を確認できる。日程の画面配置はLabの再構築。 |
| [NHS Data Input Specification v115.1 p.24・Staffing absence](https://www.england.nhs.uk/wp-content/uploads/2025/06/fdp-dpia-inpatient-data-specification.pdf#page=24) | 職員ID、日付、開始・終了時刻、申請中／確定を模擬休暇台帳に取り込む。確定休暇のみを、Labで設定した午前8時・午後1時からの予約枠と照合する。枠の終了時刻は重複に含めない。Labフォームは同日内の開始と終了を必須にする。 |
| [University Hospitals Dorset SOP §1.4・Theatre Actions](https://uhdlocalguidelines.s3.amazonaws.com/Theatre-and-Recovery-UHD-Elective-Planning.pdf#page=9) | 症例追加とその他の課題をセッションに結び、担当別に表示する。コメント、解決、却下、閉じてからのフォローアップを実装。Labでは担当をロールで表す。症例追加は依頼後の予約、麻酔担当の手配は勤務可能な担当を選んで解決する。手術室変更・セッション取消の課題は手動対応の記録まで。 |
| [NHS Data Input Specification v115.1 p.2・Care professional](https://www.england.nhs.uk/wp-content/uploads/2025/06/fdp-dpia-inpatient-data-specification.pdf#page=2)・[p.25・Theatre session](https://www.england.nhs.uk/wp-content/uploads/2025/06/fdp-dpia-inpatient-data-specification.pdf#page=25) | 麻酔担当の必要性とIDの配列を枠に保持する。Labでは合成ロスターから一人を配置し、勤務不可と午前・午後枠の二重割当を拒否する。取込で照合し、配置を確認できない枠は予約・実施の判定に影響する。勤務不可のシナリオは解除まで全日程に適用される。施設の実ロスターと資格・拠点別の配置細則は未検証。 |
| [University Hospitals Dorset SOP §1.4・2023年7月版](https://uhdlocalguidelines.s3.amazonaws.com/Theatre-and-Recovery-UHD-Elective-Planning.pdf#page=9)・[別施設の手術台帳更新工程](https://informatics.bmj.com/content/bmjhci/33/1/e101949/DC1/embed/inline-supplementary-material-1.pdf#page=5) | 同一診療科または全診療科への Offer Out、Available Sessions での承認・取下げ、模擬手術台帳への変更と取込照合を実装。元の日付と手術室を維持し、予約済みの枠と担当医の同時間帯の掛け持ちを拒否する。募集・確定の役割、再取込での照合、単一担当医とAM／PMの判定はLabの設計。SOPは施設固有の当時の資料。 |
| [NHS 公式製品デモ 1:50・予約依頼](https://www.youtube.com/watch?v=zopIMaO1CMo&t=110s) | Labでは希望セッションを省略でき、依頼理由とコメントを保存できる。予約担当は現在の診療科・担当医・日程・容量の条件から枠を選び、確定時に条件を再評価する。依頼時の指定と確定枠を区別し、Traceを関連付ける。理由分類はLabの再構築。担当医と予定時間は経路から表示し、依頼画面での上書きは未対応。 |
| [Foundry Pipeline Builder の画面](https://www.palantir.com/docs/foundry/pipeline-builder/navigation#edit) | 公式画面の入出力・変換ノードと、選択ノードのデータプレビューを比較。Labでは定義済みのノードを選び、実データを表示して照合・履歴・鮮度を変更し、取込を実行する。自由なグラフ編集、複数の実行環境、ブランチ提案の製品操作には未対応。 |
| [Foundry Object Type の作成](https://www.palantir.com/docs/foundry/object-link-types/create-object-type) | データセットから列を選び、主キー・タイトル・プロパティを設定する。Labでは重複または欠損のあるキーを拒否し、登録後は Object Explorer から取込元の行を開ける。公式手順の保存前レビューと分岐は、Labでは共有世界への1回の登録で代替する。 |
| [Foundry Link Type の作成](https://www.palantir.com/docs/foundry/object-link-types/create-link-type#foreign-key-relationship-type) | 登録した型を選び、外部キーの列を同じデータ型の主キーに結ぶ。両方向の表示名・API名を設定し、Object Explorer で順方向・逆方向に移動できる。Labでは照合数を登録・更新時と再取込の Trace に表示。結合テーブルや backing Object は未実装。 |
| [Foundry Interface の作成](https://www.palantir.com/docs/foundry/interfaces/create-interface)・[Object Type での実装](https://www.palantir.com/docs/foundry/interfaces/implement-interface)・[Workshop の対応](https://www.palantir.com/docs/foundry/workshop/ontology-interfaces) | 共通の必須・任意プロパティを同型の列に割り当てる。Labでは文字列・数値・真偽値に対応し、異なる型を一つの一覧で検索して元の型を開ける。Workshop では同じ集合を件数・一覧・詳細の読取に使う。Interface間の継承、リンク、型の変換、Interfaceを対象とするActionは未実装。 |
| [Workshop の変数](https://www.palantir.com/docs/foundry/workshop/concepts-variables)・[イベント](https://www.palantir.com/docs/foundry/workshop/concepts-events)・[公開と版管理](https://www.palantir.com/docs/foundry/workshop/versions) | Labでは Object Set を型と条件で構成し、一覧、選択詳細、件数と業務Actionに接続する。下書きプレビューと最新公開版を保存する。汎用変数・イベント編集、公開版の選択と復元、組織への配布は未実装。 |
| [Action Type の設定](https://www.palantir.com/docs/foundry/action-types/getting-started)・[提出条件](https://www.palantir.com/docs/foundry/action-types/submission-criteria) | 公開製品のパラメーター、ルール、提出条件に対応し、Labでは対象ObjectとLink、2種類の業務ルール、ロールとPre-op条件を編集できる。確認画面に実際の対象経路を表示してから提出する。 |
| [Foundry AIP Logic の画面](https://www.palantir.com/docs/foundry/logic/getting-started#application-interface) | 公式画面は入力・ブロック・出力の編集、Debugger、Runパネル。Labは入力と出力、実行前に選ぶ業務タスク、提案を提示し、ツール実行とActionは Explorer に記録する。汎用ブロック編集、モデル選択、公式AIP実行環境は未対応。 |

公式製品デモの該当場面、研修資料と製品ドキュメントの画面、LabのWindows Chromeスクリーンショットを照合した。`npm.cmd run verify:windows` が `output/playwright/windows-*/` に `operations.png`、`overview.png`、`request.png`、`pipeline.png`、`trace.png`、`aip.png`、`compact.png` を出力する。ブラウザE2Eは `output/playwright/results/` に `world-handoffs.png`、`theatre-diary.png`、`offer-available.png`、`theatre-task-resolved.png`、`anaesthetist-assignment.png`、`dataset-object.png`、`reverse-link.png`、`linked-action.png`、`workshop-module.png`、`interface-workshop.png` を保存する。Chesterfield と Aviation の動画は公開字幕で照合した。非公開テナント操作は **NOT VERIFIED**。

## 製品対応

| 製品 | 動作する範囲 | 公式製品との差 |
|---|---|---|
| Home／プロジェクト管理 | プロジェクト名変更、リソースをフォルダーに移動し絞り込み | 任意ファイルのアップロード、組織間共有は対象外 |
| Data Connection／Datasets／Data Lineage | 取込元とスキーマ、CSV出力、編集、遅延、現行データ、Traceによる依存と反映の確認 | ローカル合成ソース。実 PAS/EPR、Foundryエージェント、分散処理は未接続 |
| Pipeline Builder | 重複解決、患者キー、術前評価鮮度のルールを変え、取込とデータプレビューを実行 | ケース固有のDAG。汎用変換の作成や製品のコラボレーション機能は未実装 |
| Ontology Manager | データセットやPipeline出力から Object Type を登録し、外部キー Link Type、共通プロパティの Interface、ケース向け Action Type を構成 | 新規型のプロパティは単一ソースの列から選択。複数ソース、計算式、多対多Link、Interface 継承は未実装 |
| Object Explorer／Views／Sets | Object、関連レコード、ソースと、条件を保存した集合を検査。登録した型の検索と主キーによる取得、双方向Link、Interfaceによる複数の型の検索 | 保存済み集合は既存の業務型に対応。Foundryの検索構文や汎用グループアクセスとの互換性は対象外 |
| Functions／Actions／Action Log | 適合性関数、対象Object・Linkと提出条件を指定するAction Type、監査付きの変更申請・臨床レビューと通常のCCS操作 | 設計できる業務ルールは予約可能日の変更申請と枠未指定の予約依頼。本番病院の承認細則は非公開 |
| Workshop | 業務アプリの共有／診療科別切替。Object Set、Table、View、件数カードと選択行へのActionを構成し、下書きとローカル公開版を利用。Interface集合は読取に対応し、公開済みモジュールも現在の対応付けを参照 | Widget一覧はケース向け。変数変換、Linkを辿るObject Set、イベント列、ドラッグ配置、公開履歴は未実装 |
| Developer Console／OSDK | リソースのJSON、Node.jsクライアントでObject取得とAction | PalantirのAPI、認証、コード生成との互換性は対象外 |
| Security／Permissions／Governance | ロールによるサーバー側のAction可否、拒否ログ、権限を戻した時の旧レビュー無効化 | 学習用ロール。組織SSO、Markings、多ユーザーの本番アクセス制御は対象外 |
| AIP／AIP Logic | Geminiの実APIからセッション読み取り、候補計算、臨床レビュー提案を順に実行。人の承認と予約をTraceで追える | ケースの機能を組んだ実装。汎用ブロック編集、公式AIP実行環境、NHS本番のLLM構成は未検証 |
| Contour／Quiver／Automate | 同入力の予約比較、Traceから計算したKPI推移、日付が進んだ時の未レビュー通知 | 汎用BI、実時刻スケジューラー、別システムへの通知配信は対象外 |

製品の位置づけは [Foundry application reference](https://www.palantir.com/docs/foundry/getting-started/application-reference)、[Ontology Manager](https://www.palantir.com/docs/foundry/ontology-manager/overview)、[Workshop](https://www.palantir.com/docs/foundry/workshop/overview)、[Object edits](https://www.palantir.com/docs/foundry/object-edits/overview) を参照。UIは Apache-2.0 の [Palantir Blueprint](https://github.com/palantir/blueprint) と独自レイアウトを使用。

[製品対応表の図解](https://ontology-lab-pi.vercel.app/#platform/home) では製品を工程順に表示し、各画面を開ける。[Ontology の構築図](https://ontology-lab-pi.vercel.app/#platform/model-guide) では、合成データの列から命名、主キー、属性、Link、Action、Workshop を構成する。

```mermaid
---
config:
  theme: neutral
  look: classic
---
flowchart LR
    E["EPR の現行行と履歴行"] -->|"行ID row で識別"| H["経路履歴<br/>PathwayHistory"]
    E -->|"更新時刻で現行行を選択"| C["現在の経路<br/>CurrentPathway"]
    H -->|"id → sourceId"| C
    C -->|"現行経路と術前評価を検証"| A["予約可能日の変更申請<br/>deferBooking"]
    A -->|"申請 → 適用 → 再取込"| L["Change Log<br/>requested → applied → confirmed"]
```

## Windows・ブラウザ・実測

Windows ビルド26300、AMD Ryzen 5 7430U、RAM 15.4 GiB、Node 24.14.0。Chrome 158.0.8127.90 と Edge 158.0.4370.45。単一PC、初期4,200経路。外部APIを使わず、ローカルの本番ビルドで検証した。

| 測定項目 | 目標 | 実測 |
|---|---:|---:|
| 新規DBで起動し集計API応答 | 3,000ms | 799ms |
| Chromeで業務一覧と選択行の操作を表示 | 3,000ms | 573ms |
| 集計API p95（30回） | 250ms | 5ms |
| 取込Action p95（15回） | 500ms | 171ms |
| Object Type 2型、Link Type、Interface登録後の取込 p95（15回） | 参考 | 165ms |
| 84日比較 | 2,000ms | 313ms |
| 既存DBでプロセス再起動し集計API応答 | 参考 | 458ms |

取込p95は実行間で変動した。Diary追加時は535msで目標を超え、単独再実行で248msと329msを記録した。Object Type追加時は625msで目標を超え、再実行は475msだった。Link Type追加後は341ms。WorkshopとGemini修正後は257ms。Action Type追加後の測定は1,127msで目標を超えた。取込時に破棄する旧データを複製する処理を省き、再実行は307ms、麻酔ロスター追加後は229msだった。500msの目標は初期の型構成に適用した。同じ検証で設定追加後も別に15回測定し、取込後にInterfaceが履歴2行と現行1行を返した。全測定値を `result.json` に保存した。

初期画面は待機3,773件、18週以上1,180件、予約427件、84日以内の利用可能時間に対する予約分42.0%。Chromeから `RTT-00661` を予約し、プロセス再起動後に `L-001` の予約として確認。390px幅の Chrome で手術一覧、Diary、WORLDの受け渡し図が画面幅に収まることを確認した。表とタブは領域内を横スクロールする。

ビルド、サーバーテスト7件、ChromeとEdgeでそれぞれE2E 7件が通過。枠未指定の予約依頼のほか、空の手術枠 `L-001` を整形外科 `ST-1` から一般外科 `ST-6` に振り替えた。適用時には元台帳の変更と取込前の旧担当を、再取込後は担当医、診療科、候補、稼働率の集計先とTraceを確認した。症例追加ではリロード後も課題が残り、臨床担当から予約担当に引き継ぎ、予約台帳で確認した症例とTraceを解決記録に結んだ。サーバーテストでは担当外の更新の拒否、却下、実験の復元、募集範囲の違反、担当医の欠勤と予定の重複、振替処理中の予約拒否、取下げ後の旧レビューの保持も検証した。

Diaryで予約した症例と術前評価を読み、その経路を開いた。Chrome・Edgeで担当医の09:30〜10:15の確定休暇を別タブから登録した。取込までDiaryは稼働可で、取込後はリロードなしで要対応に変わった。経路の保留、休暇の元レコード、取込Traceの影響枠を確認し、解除と再取込で復旧した。日程の切り替えと担当医の絞り込みも確認した。サーバーテストでは申請中の休暇および枠の終了時刻と接する休暇は予約を止めず、重複した確定休暇は同じ医師の他日付の枠に影響しない。確定した休暇は再起動後も残り、振替候補の承認時は最新の元台帳を参照する。

WORLDで術前評価担当からDATAの元台帳に移動した。品質担当からはOPERATIONSのChange Logを開いた。勤務担当を表示したまま休暇を登録すると元台帳の件数が0件から1件になり、同じ休暇を取込後にDiaryから開けた。

Chrome・EdgeのTheatre Actionsで欠勤した麻酔担当 `AN-1` を `AN-4` に交替した。空いている候補の選択、取込待ち、手術台帳の更新、再取込による照合と稼働可への復帰を確認した。サーバーテストでは担当外の操作、欠勤中・二重割当、取込待ちの再配置、麻酔担当が不要な枠への手配を拒否した。配置後に欠勤した場合は取込で不成立を記録し、同じ課題を開き直して再配置できた。旧SQLiteを模した合成DBでは既存427予約を保持し、合成ロスターの準備後に配置した枠だけで要否が有効になり、再起動後も保持された。

EPRの経路IDを Object Type の主キーに指定すると、重複39件で登録を拒否した。一意な `row` に切り替えると4,239件の型を登録でき、リロード後の Object Explorer から `RTT-00007-OLD` のソース行を開いた。既存ソースの変更は取込後に反映された。設計変更でPipeline出力のキーが再び重複すると、取得を止めてTraceに件数を残し、設計を元に戻すと取得が復旧した。

履歴行の `priority` を経路の主キーに照合すると0件だった。`id` へ編集すると4,239件が照合し、リロード後に履歴行から現在の経路を開き、逆方向の2行から旧レコードを選択できた。照合列の型不一致と作成権限の拒否、重複キーで無効になった関係の復旧、実験の復元によるLink定義の巻き戻しもサーバーテストで確認した。

`SharedPathway` の `reference` に `PathwayHistory.id` と `CurrentPathway.sourceId` を割り当てた。`RTT-00007` を検索すると履歴2行と現行1行が返った。Workshop で一覧・件数・詳細を公開すると再読込後も現行行から元の型を開けた。サーバーテストでは必須の割り当て不足、列の型違い、見学者による設計変更、具象型専用のActionをInterface集合に付ける操作を拒否した。取込で具象型の主キーが重複すると Trace に理由を残して集合を停止し、照合の修復で復帰した。

Workshopで待機中の経路と件数を表示する下書きを作り、公開版を再読込した。選択した `RTT-00002` から臨床担当がコメント付きの予約依頼を作り、Scheduling Requestsに反映された。サーバーテストでは下書きと公開版の分離、旧下書きでの上書き拒否、未公開と旧版のAction拒否、ロール照合とTraceを確認した。

登録した履歴 Object と現行経路への Link を指定した Action Type を作成し、Workshop の公開版から `RTT-00007-OLD` を選んだ。確認画面に現行経路 `RTT-00007` が表示され、臨床担当が予約可能日の変更を申請した。品質担当によるEPR適用、FDEの再取込、Change Log の照合済み表示を確認した。サーバーテストではリンクの不一致、Pre-op不足、提出ロール、設定変更後の旧確認、確認画面と異なる対象IDを拒否した。Action Traceは定義と公開を、書き戻しのTraceは申請と取込をたどれる。

独立レビューで、確認中のLink変更、公開モジュールが使うActionの対象型変更、EPR現行行の交代を再現した。旧確認と参照中の対象型変更を拒否する。元行の変わった申請は適用を拒否し、再取込時に無効の理由と元のTraceを残し、新しい現行行で申請できる。

### Gemini 実 API

ユーザーが、キーの所属プロジェクトは Free tier で Cloud Billing 未接続と確認した。隔離した合成DBをWindows ChromeとEdgeでそれぞれ検証し、`gemini-3.5-flash-lite` が `L-001` を読み、適合性計算を呼び、`RTT-00661` の臨床レビューを提案した。提案時点の依頼数は変化せず、見学者のモデル起動と予約担当の承認をHTTP 403で拒否し、臨床担当の承認と予約担当の確定はHTTP 200だった。承認のTraceから元提案を開けることをローカルAPIで確認した。

初回はセッション取得と候補計算に成功したが、候補にないIDの提案を拒否した。修正後は必要な読み取りが終わるまで提案ツールを提供せず、入力を取得済みの候補IDに制限した。実行記録と画像は `npm.cmd run verify:gemini` が `output/playwright/live-gemini-*/` に保存する。これは合成データの検証であり、NHS 本番のAI構成は **NOT VERIFIED**。 [Gemini モデル](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)・[Function calling](https://aistudio.google.com/docs/function-calling)・[料金](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)

追試では、Geminiが候補計算ツールを呼んだ時点で計算し、制約、候補ID、選択候補の順位、回答理由が元のTraceに残った。独立レビューで再現した初期化前の提案の再利用と、差し戻した提案の再承認は、承認時に生成完了直後の状態と照合することで拒否した。Workshopでも、復元後に同じ版番号の別構成を公開すると、古い下書きの上書きと古い公開版からの依頼を拒否した。麻酔担当の予約制約とInterfaceを加えた後、ChromeとEdgeの実API検証を再実行して通過した。

同じ予約を確定した後の14日比較。充足率の分母は、既存予約を差し引いた手術室の空き6,135分。

| 運用 | 追加計画 | 空き時間充足率 | P2 | 18週以上 | 平均RTT |
|---|---:|---:|---:|---:|---:|
| 台帳ベース・待機日数順 | 99件 | 95.4% | 0件 | 98件 | 49.3週 |
| 統合・臨床優先 | 85件 | 93.4% | 3件 | 59件 | 23.6週 |
| 統合・待機日数順 | 99件 | 95.4% | 0件 | 98件 | 49.3週 |

同じ順位規則なら台帳ベースと統合が一致する条件を確認した。人手時間は不明。個別照合回数は計算上の試行数であり、実際の職員の作業を計測した値ではない。

## Definition of Done

| 判定項目 | 状態 | 証拠・境界 |
|---|---|---|
| 事例・製品への忠実性 | PASS / NOT VERIFIED | 主要な設計判断・画面・工程を原典に照合。Trust固有のスキーマ、権限、当時の内部判断と本番動作の一致は未検証。 |
| 導入前の現実世界 | PASS | 病院事例に結び付けた分業と旧台帳、独立の更新時刻、欠損・重複・IDの食い違い、構造の異なる合成ソース。 |
| Deploymentの学習体験 | PASS | 業務画面の意思決定、Linkの設計変更、候補の喪失、実験復元を操作。 |
| 製品再現 | PASS / NOT VERIFIED | ケースの取込、Object、Link、Function、Action、ロール、監査、EPRへの反映を実行。公式製品の汎用編集機能や本番接続は上の製品対応表を参照。 |
| UI/UX | PASS / NOT VERIFIED | NHS製品デモ・研修・DPIA・Palantir公式画像とLabを比較。非公開テナントは未検証。公開デモとLabの操作差は上記参照。 |
| 全モードの統合 | PASS | Browser E2Eで、現場シナリオと別タブの業務画面、導入時の設定と作業リスト、取込とEPR行・Traceを照合。 |
| 業務シミュレーション | PASS | 同じ入力・容量で比較。候補、予約時間、臨床優先度、待機週を実処理で算出。 |
| System Explorer | PASS | 予約成功と拒否、書き込み、ステップ実行、医師欠勤と次の取込で関連Traceを確認。 |
| Gemini / AIP | PASS | ユーザー確認済みの無料枠で実生成。Ontology、関数、候補提案、人の承認、予約、提案と承認のTraceを検証。 |
| 学習実験 | PASS | 合成データ、現場条件、権限、Linkを変更し、保存・復元。初期状態は同じシードで再生成。 |
| 実行品質 | PASS / FAIL | ビルド、Windowsの起動・再起動、Chrome・Edge、最新の性能測定はPASS。取込p95は過去に3回500msを超えた。 |
| Evidence integrity | PASS | UIの出典と区分 FACT、REAL DATA、RECONSTRUCTED、SYNTHETIC、UNKNOWN。 |
| Engineering quality | PASS | Ponytailの導入、原文の保存、最小限の依存、業務経路の自動テスト。独立レビューで指摘を受け修正した。 |
| Git delivery | PASS | [既存の公開リポジトリの通常ブランチ](https://github.com/snowtone-ai/Ontology-Lab/tree/ontology-lab)。ビルド、DB、画像、認証情報を公開差分から除いた。 |

### 独立レビューと修正

- ソースレビューではNHS公式製品デモ、Sussex研修画面、DPIA掲載画面、6-4-2の工程、AviationとChesterfieldの字幕を確認した。予約依頼、Pre-op、6-4-2、診療科別の稼働状況、拠点・診療科・担当医のフィルター、表示列の保存を追加し、操作の差分を記録した。
- 業務レビューでは、壊れたLinkが導入前比較まで汚染すること、病床が不足しても予約を実施済みにできること、役割未指定の異常終了、保留の不一致、無効なレビューの再利用、過去EPR行の上書きを検出。独立再テストとサーバーテストで、対象の拒否、隔離、復元、旧行の保持を確認した。
- 麻酔の配置が取込前に解決済みになる点と、明示的に不要な枠の扱いを修正した。Interfaceでは、すでに主キーが壊れた型への割り当てと、別の操作で更新した設定を以前のフォームから上書きできる問題を再現し、いずれも保存時に拒否するようにした。

上記の **NOT VERIFIED** と過去の性能測定の **FAIL** が残る。機能テストで発見された不具合は修正し再実行した。

## Vercel 本番

- [Ontology Lab](https://ontology-lab-pi.vercel.app) を Vercel Hobby に配信。認証情報を持たない新規 Chrome セッションでトップページと業務詳細を表示し、トップページ、`/index.html`、サマリー API、既存の Trace が HTTP 200 になることを確認した。
- ログイン廃止前の本番では、FDE のデータ取込と別セッションでの 4,200 件の取得を確認した。同じリビジョンへの並行書き込みでは一方が成功し、もう一方は HTTP 409。異なるオリジンからの書き込みが HTTP 403 になることはログイン廃止後にも確認した。
- 本番版のデータは合成データから開始し、非公開 Blob に保存する。Gemini は本番版で無効。Windows の SQLite と Gemini の検証結果は上記のローカル版を対象とする。

## PWA と画面再設計の根拠

| 設計課題 | 調査結果と採用した設計 |
|---|---|
| 最初に何を見るか | タイトルの大きさ、要素のまとまり、主操作のコントラストで視線の順序を示す。ホームは「手術予約から学ぶ」という目的、開始操作、三つの学習段階の順に置いた。業務ではレビューの有無と視点に応じて次の主操作を示す。 [NN/g の視覚原則](https://www.nngroup.com/articles/principles-visual-design/) · [Kelley Gordon の YouTube 解説](https://www.youtube.com/watch?v=8OTbyWndY9M) · [NN/g の視線計測](https://www.nngroup.com/articles/layer-cake-pattern-scanning/) · [GOV.UK Design System の Button](https://design-system.service.gov.uk/components/button/) |
| 学習時に一度に読む量 | 説明を操作の近くに配置し、学習者が自分のペースで進める単位に分ける。構築ガイドは選択中の一手順で、元データ、設計判断、対応画面を見せる。稼働指標、製品一覧、技術例の出典は名前の付いた開閉欄に置く。 [Mayer・Moreno の実験研究](https://arctraining.github.io/instructor-training/files/papers/mayer-reduce-cognitive-load-2003.pdf) · [Jakob Nielsen の段階的開示](https://www.nngroup.com/articles/progressive-disclosure/) · [NN/g の LinkedIn 投稿](https://www.linkedin.com/posts/nielsen-norman-group_progressive-disclosure-video-activity-6956269246360297473-WfCu) · [W3C の手順設計](https://www.w3.org/WAI/WCAG2/supplemental/patterns/o4p07-step-instructions/) |
| スマホと PC の操作 | スマホは主要な入口を下部に固定し、PC は分類した全モードと一覧・詳細を並べる。表や処理図の横スクロールをその領域に収め、狭い画面で選択した行から詳細に移動し、一覧へ戻れるようにした。主なタップ領域は44 CSS px以上を目安にした。 [Google の適応型ナビゲーション](https://developer.android.com/develop/ui/views/layout/build-responsive-navigation) · [NN/g のナビゲーション調査](https://www.nngroup.com/articles/hamburger-menus/) · [WCAG 2.2](https://www.w3.org/TR/WCAG22/) |
| ホーム画面でのアイコン識別 | Object と Link を、太い線でつないだ三つの点に絞った。文字を使わず、アプリと同じ濃紺・ミントを用いた。通常表示用と、中央半径40%に記号が収まる Android のマスク対応版を用意した。 [Michael Flarup のデザイン実例](https://www.smashingmagazine.com/2017/01/designing-better-app-icons/) · [Flarup の YouTube 講演](https://www.youtube.com/watch?v=nqK1ROWEiJk) · [Apple のデザイナー講演と全文記録](https://developer.apple.com/videos/play/wwdc2017/822/) · [Chrome の maskable icon ガイド](https://web.dev/articles/maskable-icon) |

YouTube は公開説明と同じ発表者の一次資料で照合した。学習者の認知負荷の変化はユーザー調査で未測定。Chrome PWA のインストール条件と業務データの扱いは別に確認した。業務操作とデータ取得には接続が必要で、接続が切れた再起動時は再試行画面を表示する。 [Chrome のインストール条件](https://web.dev/articles/install-criteria)
