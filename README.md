# Ontology Lab

NHS England の Inpatients CCS を題材に、入院待機リストと選択的手術の業務を操作する学習アプリです。Foundry Reference Project Aviation のデータ統合、Ontology、Action、業務アプリの構成を技術参照にしています。

## 起動

### Vercel

[オンライン版](https://ontology-lab-pi.vercel.app) はログイン不要で、Windows の起動状態に関係なく開けます。オンライン版は合成データから始まり、予約・設定・実験・Trace を利用者全員で共有します。保存には非公開の Vercel Blob を使います。ローカルの `var/lab.sqlite` は別の世界として保持します。オンライン版では Gemini API は無効です。

[製品対応表の図解](https://ontology-lab-pi.vercel.app/#platform/home) と [Ontology の構築図](https://ontology-lab-pi.vercel.app/#platform/model-guide) から、取り込んだデータが業務画面で使えるようになるまでの工程をたどれます。

### スマホの Chrome にインストール

[オンライン版](https://ontology-lab-pi.vercel.app)を Chrome で開きます。

- Android では、アプリ内に「インストール」が表示されたら選びます。Chrome のメニューから「インストールしてショートカットを作成」→「インストール」と進むこともできます。 [Chrome ヘルプ（Android）](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=ja)
- iPhone では、Chrome の共有メニューから「ホーム画面に追加」を選びます。 [Chrome ヘルプ（iPhone）](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DiOS&hl=ja)

追加後はホーム画面の Ontology Lab アイコンから起動します。データの閲覧や業務操作にはインターネット接続が必要です。

### Windows

Windows PowerShell でリポジトリのルートを開き、Node.js v24.14.0 以上で実行します。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

[http://127.0.0.1:4173](http://127.0.0.1:4173) を開きます。通常の操作状態、Trace、実験スナップショットを `var/lab.sqlite` に保存します。起動時に `LAB_DB` または `LAB_PORT` を指定すると、別の実験ファイルとポートを使えます。開発時は `npm.cmd run dev` を使います。

## 最初の実験

1. ホームの **導入前の現場を見る** から、受け渡し図の担当を選び、判断が止まる条件と現在の元台帳を調べます。術前評価の不足や勤務表の変更が、導入後の予約判断にどう影響するかをたどれます。根拠と出典には公開資料の対象範囲とデータの区分があります。
2. **OPERATIONS** で Theatre Sessions の候補を選びます。臨床担当に切り替えてレビューし、予約担当で Scheduling Requests の依頼を確定します。待機リストと予約台帳も更新されます。
   - `Diary` で今後の日程を7日ずつ表示し、拠点・診療科・担当医を絞り込めます。手術枠を選ぶと、確定した症例の術前評価から待機経路を開けます。
   - 手術枠の課題を割り当てると、担当者の `Theatre Actions` に表示されます。対応をコメントで残し、解決、却下、または別担当に引き継げます。症例追加を解決する際は、依頼後にその枠で確定した予約を選びます。
   - 麻酔担当が必要な枠では、勤務不可や他の枠への同時配置が予約に影響します。「麻酔担当の手配」で担当者を選ぶと模擬手術台帳が更新され、取込で確認できた時点で課題が解決します。不成立の場合は、同じ課題から再配置できます。旧DBで「要否未設定」の枠を試すときは、FDEまたは運用管理者で合成ロスターを準備してから配置します。
3. **WORLD** で同じ担当医の欠勤を適用します。「時間帯を指定した休暇」では日付と開始・終了時刻、申請中／確定を指定できます。**PLATFORM** の Data Connection で取込を行い、候補、予約の保留、KPI を確認します。確定休暇と重なった枠は **Diary** から元の休暇行を開けます。
4. **SYSTEM EXPLORER** で欠勤と取込の Trace を相互にたどります。イベントの選択、ステップ送り、再生で入出力とKPIを比較できます。
5. **DEPLOYMENT** の Object Model と Enrichments から、患者キーの照合を変更します。実験を保存してから Link を切り、候補が消えることを確認して復元します。比較画面では同じ元データから三つの予約判断を計算します。
6. **PLATFORM / Ontology Manager** で FDE として Object Type を作ります。EPRの `id` を主キーにすると旧行との重複が検出されます。`row` を主キー、`id` をタイトルにして登録すると、Object Explorer から各入力行までたどれます。
7. Pipelineの `Pathway output` から `sourceId` を主キーにした型を作ります。Link Type で EPR履歴の `id` をその主キーに結ぶと、履歴行から現在の経路へ進み、そこからすべての履歴行に戻れます。照合する列を `priority` に変えると未照合件数が表示され、編集前後の設定は Trace に残ります。
   - **Ontology Manager** で文字列の共通項目 `reference` を持つ Interface を作り、EPR履歴の `id` と現在の経路の `sourceId` を割り当てます。Object Explorer で経路IDを検索すると複数の型の結果が並びます。同じ集合を Workshop の一覧、件数カード、詳細に使えます。
8. **PLATFORM / Workshop** でモジュールを作り、待機中の Pathway、件数カード、選択行に対する臨床レビューを設定します。下書きはプレビューできます。ローカル公開版で臨床担当が予約依頼を作成すると、通常の Scheduling Requests に追加されます。
9. **PLATFORM / Functions & Action Types** で、Pathway または Pathway を指す登録済みの Link を対象に、実行ルールと提出ロールを設定できます。Object Explorer または公開した Workshop の選択行から対象経路を確認します。予約可能日を変更するルールは Change Log に申請を作り、品質担当によるEPR適用とFDEによる次の取込で確定します。

**枠が未定の場合**は、待機リストから臨床担当で予約依頼を作成できます。希望セッションを空欄にして送ると、予約担当が Scheduling Requests で現在の条件に合う枠を選びます。依頼時の理由・コメントと実際の確定枠は依頼詳細から、依頼と確定の関連は Trace から確認できます。

**手術枠を振り替える場合**は、予約のない今後の枠で「振替先を募集」を選びます。Available Sessions で運用管理者が担当医を承認し、予約担当が模擬手術台帳へ適用します。FDEが取込を行うと、担当医・診療科の変更が業務画面と候補に反映されます。募集から取込照合まで、この枠の新規予約は保留します。

同じ手順で Elective Alerts の待機リスト修正を申請し、品質担当で EPR に適用、FDE で再取込します。元ソースの更新を受信してから Change Log が照合済みになります。ソースの代替データはすべて合成です。ロールは学習用に切り替えられ、操作の許可・業務条件・監査はサーバーで判定します。

## Gemini

対象モデルは `gemini-3.5-flash-lite` です。Google AI Studio でキーの所属プロジェクト、課金未接続、モデルの無料利用枠を確認した場合だけ、同じ PowerShell セッションで明示的に有効化します。SDKはサーバーだけが使用します。

```powershell
$env:GEMINI_API_KEY = [Environment]::GetEnvironmentVariable('GEMINI_API_KEY', 'User')
$env:LAB_GEMINI_FREE_VERIFIED = '1'
npm.cmd start
```

キーがすでにプロセス環境にある場合は、その値を使います。候補の取得が終わってから提案ツールに有効なIDを渡し、承認では通常の業務ルールとロールを再評価します。`npm.cmd run build` 後、同じ環境変数を設定した PowerShell で `npm.cmd run verify:gemini` を実行すると、隔離したDBとChromeで実API、承認、予約、Traceを確認できます。

## 検証

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e
$env:LAB_BROWSER = 'msedge'
npm.cmd run test:e2e
npm.cmd run verify:windows
```

性能の合格基準は初期4,200経路で、コールド起動から集計API応答まで3秒以内、Chromeで業務一覧が表示されるまで3秒以内、ウォーム状態の集計APIの p95 が250ms以内、取込の p95 が500ms以内、84日比較が2秒以内です。Windows検証は独立したDBを使用し、ブラウザでの予約、サーバー再起動後の予約復元、Object Type・Link Type・Interfaceを登録した後の取込も確認します。

依頼原文は [GOAL.md](GOAL.md)、一次資料・製品対応・実測・完了条件の照合結果は [VERIFICATION.md](VERIFICATION.md) を参照してください。UI の一次資料リンクは `src/evidence.js` にまとめています。
