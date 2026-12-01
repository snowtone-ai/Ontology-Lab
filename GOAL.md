/goal Palantirの実導入事例・製品・Ontology構築を忠実に再現し、現場理解から企業変革までを観察・操作・実験できるOntology Labを完成させる。完成は公開証拠との照合、Windows上の実動作、主要業務のE2E検証、GitHubへの反映によって判定する。

# Mission

PalantirのLead FDE、Deployment Strategist、Software Architectとして、実際のPalantir導入プロジェクトを再現した統合型学習環境を構築する。

目的は製品知識の暗記ではなく、混沌とした現実世界を理解・構造化し、Ontologyとテクノロジーを通じて組織の意思決定と行動を変革する能力の獲得である。

完成したソフトウェアを成果とする。調査報告、計画、モックアップ、表面的なデモで終了しない。

# 1. Boundaries & Engineering Rules

Windowsのユーザーディレクトリ配下のprojectに存在する既存の「Ontology Lab」ローカルリポジトリと対応するGitHubリポジトリを使用する。実際のパス、remote、既存ファイル、Git状態、利用可能なツールを確認する。

再現対象はNHS EnglandのFederated Data Platform、特にInpatient Care Coordination Solution（Inpatients CCS）を主軸とし、Palantir公式Foundry Reference Project（Aviation）を技術参照とする。

以下を簡潔な英語の恒久的開発ルールとしてAGENTS.mdに保存し、遵守する。既存ルールがあれば矛盾なく統合する。

## AGENTS.md

1. Load and apply the Ponytail skill for every coding task.
2. Keep modules cohesive, loosely coupled, and independently maintainable; avoid circular dependencies and unnecessary abstractions.
3. Reuse proven, high-quality human-built UI components and assets as-is; create custom alternatives only when necessary.
4. Choose the simplest suitable languages, libraries, tools, and file formats.
5. Minimize implementation complexity without reducing required fidelity, functionality, or correctness.
6. Avoid overengineering, speculative safeguards, and excessive tests; prefer a small set of high-value E2E tests.
7. Maintain a clean, predictable, professional repository structure with clear ownership and naming.
8. Use subagents only for research and review when independent or parallel work adds meaningful value; keep architecture, implementation, and integration under the main agent.
9. Use regular branches, not worktrees; preserve user changes and verify before publishing.

Ponytail skillの実体と利用方法を確認し、未導入なら公式リポジトリとライセンスを検証して導入する。

技術スタックは調査と実測に基づいて自律的に選択する。Windowsでローカル実行でき、Gemini API以外の外部サービスを必須としない構成を優先する。

追加課金、外部サーバー、秘密情報の公開、破壊的なGit操作、無関係なリポジトリ変更は禁止する。

# 2. Research & Fidelity

## Research

公式資料・実製品・公開データを一次情報として、再現可能な範囲を最大化する。

以下を横断的に調査する。

- NHSの導入前の業務、既存システム、データ、組織、課題、制約、導入後の成果。
- Palantirの実製品、操作画面、デモ動画、製品仕様、アーキテクチャ、OSS、SDK、API。
- FDE・Deployment Strategistの役割、導入方法、Ontology設計方法、業務変革の実例。
- NHSのDPIA、データ辞書、公開統計、政府調達資料、導入病院の資料、学術論文。
- Foundry公式Reference Projectと構築手順。

探索の起点：

- https://www.england.nhs.uk/digitaltechnology/nhs-federated-data-platform/
- https://www.england.nhs.uk/wp-content/uploads/2025/06/fdp-dpia-inpatient-css.pdf
- https://www.palantir.com/docs/foundry/
- https://build.palantir.com/
- https://github.com/palantir
- https://github.com/palantir/blueprint
- https://github.com/palantir/osdk-ts

URLと資料の実在性、本文、対象時点、適用範囲を確認する。上記に限定せず、情報源・検索語・探索方向を変えて追加調査し、重要な欠落や反証を探す。

調査量に人為的な上限を設けない。ただし検索件数を成果とせず、重要な設計判断に影響する新情報が得られるかで継続を判断する。

## Fidelity

最優先は現実世界と実製品への忠実性である。

学習用であることを理由に、データ、業務、Ontology、製品構造、機能、挙動、UI/UXを簡易化しない。現実の複雑性を維持し、実装コードのみをシンプルにする。

公開デモ、スクリーンショット、公式OSS、SDK、API仕様、正当にアクセス可能なDeveloper Tier等を用い、許諾された範囲でリバースエンジニアリングやブラックボックス分析を行う。

実製品のレイアウト、情報密度、タイポグラフィ、ナビゲーション、コンポーネント、操作方法、状態遷移、製品間連携を再現する。PalantirのBlueprint等、実製品に近い既存の高品質アセットを優先する。一般的なAI生成ダッシュボード風のデザインで代替しない。

公開情報と許諾された観察に基づく独立再実装とし、アクセス制御の回避、非公開コードの不正取得、ライセンス違反は行わない。

## Evidence

重要な事実、データ、画面、業務フロー、製品仕様、設計について、以下の区分と原典をUIから確認可能にする。

- FACT：公開証拠で確認された事実
- REAL DATA：出所が確認された実データ
- RECONSTRUCTED：公開証拠から再構築した内容
- SYNTHETIC：非公開データの代替として生成した内容
- UNKNOWN：確認不能な内容

NHS事例の実装、Palantirの一般的な製品仕様、学習目的で追加した実装を混同しない。導入当時と現在の仕様も区別する。

非公開の患者情報は取得・復元・再識別しない。入手不能な内部データは、実際のデータ辞書、分布、統計、業務制約、システム仕様を根拠に高忠実度の合成データで補う。

複数システム間のID不一致、欠損、重複、誤記、履歴、粒度の違い、更新遅延、競合、例外、現実的な相関と制約を保持する。

データ規模は実際の業務規模とPC性能から決定する。少量の整然としたサンプルへの置換ではなく、必要に応じて仮想化や遅延読み込みで性能を確保する。

# 3. Product Specification

以下の6モードを、一つの現実世界、永続データ、Ontology、業務状態、実行エンジンを共有する統合システムとして構築する。

## WORLD — Before Palantir

NHSの実際の組織、病院、患者、医師、設備、病床、手術室、業務、利害関係、経営課題を探索できるインタラクティブな現実世界。

業務フロー、組織図、関係グラフ、タイムライン、必要に応じた空間表現、現場資料、KPIを関連付け、各担当者が何を見て、判断し、どのような問題に直面していたのかを具体的に体験できるようにする。

問題の原因、依存関係、影響、ボトルネックを追跡可能にする。

## DATA — Before Palantir

実際の既存システムと情報分断を再現する。

業務システム、データベース、CSV、Excel、スキーマ、レコード、主キー、生成元、利用者、更新頻度、履歴、データ品質を探索・操作可能にする。

現実のカオスを保持し、何が統合・変換・修正を必要としていたのかを実データや根拠のある合成データから理解できるようにする。

## DEPLOYMENT — FDE & DS

公開証拠とPalantir公式の設計方法に基づき、実際の企業変革プロジェクトを追体験する。

現場調査、ヒアリング、課題発見、業務分析、仮説、優先順位、意思決定、機能要件、Object Model、Lifecycle、Enrichments、Interface、Pipeline、Ontology、Actions、業務アプリ、現場検証、改善、成果評価を接続する。

各段階で観察事実、問題、根拠、判断、代替案、採否理由、成果への因果関係を、具体的なデータ・図解・操作によって理解できるようにする。

公開されていないFDE・DSの内部判断や会話は事実として創作しない。再構築した判断過程は明示する。

ユーザー自身が課題設定、設計、修正、判断を行い、その結果を確認できる実践環境とする。

## PLATFORM — Palantir Products

実製品を調査し、NHS事例および技術理解に必要な機能を、外観だけでなく動作まで再現する。

対象：

- Foundry Home、ファイル・プロジェクト管理
- Data Connection、Datasets、Data Lineage
- Pipeline Builder
- Ontology Manager、Object Types、Properties、Link Types、Interfaces
- Object Explorer、Object Views、Object Sets
- Functions、Action Types、Action実行、Action Log
- Workshop
- Developer Console、Ontology SDK
- Security、Permissions、Governance
- AIP、AIP Logic、AIによる業務支援
- Contour、Quiver、Automate等の関連製品

各製品の実際の役割と事例への関連性を確認し、対象機能と採否理由を製品対応表に記録する。情報不足や実装の容易さを理由に必須機能を恣意的に除外しない。

実際のPipeline実行、データ変換、Object・Linkの生成・編集・探索、Functions、Actions、権限判定、データ更新、監査ログ、Writeback、例外処理、業務状態の変化を実装する。

本物のFoundryで観察できる挙動と、独立再実装の制約を区別する。

## OPERATIONS — After Palantir

NHSの対象製品について、現場担当者、医療従事者、管理者等が実際に使用する業務アプリと操作体験を再現する。

待機患者管理、手術計画、優先順位、リソース管理、制約、問題検知、対応案、承認、業務実行等、公開証拠で確認できる対象ワークフローを操作可能にする。

操作によって永続的な業務状態が変化し、Ontology、関連Object、他の画面、既存システムの再現環境、KPIへ適切に反映されること。

意思決定から行動、結果、フィードバックまで閉じた業務システムとする。

## SYSTEM EXPLORER — Live Architecture

Palantir導入後のレイヤー構造と、データ・命令・判断・行動の流れを、実際の処理に連動したインタラクティブなシステムダッシュボードとして可視化する。

観察対象：

- 実世界、既存システム、Data Connection、Pipeline、Dataset、Ontology、Functions、Actions、業務アプリ、AI、Writeback。
- データフロー、クエリ、制御フロー、イベント、書き込み、権限判定の方向と意味。
- 各レイヤーの責任、入出力、依存関係、変換前後、状態、処理履歴。
- 非同期処理、遅延、失敗、不整合、影響範囲。

実行エンジンのイベントをtrace ID等で相関させ、操作の起点から結果までを横断的に追跡する。

ノード・エッジ選択、ズーム、フィルタ、詳細確認、時間制御、一時停止、ステップ実行、リプレイ、変更前後の比較を可能にする。

例えば医師の欠勤が、どのデータ、Pipeline、Object、Link、判断、Action、業務画面、KPIに波及したかを、実際の処理と同期して観察できること。

静的な図や、処理と無関係な装飾的アニメーションで代替しない。

Palantirの公開概念アーキテクチャとOntology Labの実装アーキテクチャを区別し、対応関係を探索可能にする。

## Cross-cutting Learning & Simulation

全モードに以下を統合する。

- 同一業務の導入前・導入中・導入後の比較。
- 現場担当者、FDE、DS、管理者等の視点切り替え。
- 具体的なデータ・操作と抽象的な概念の相互参照。
- Object、Link、Action、Pipeline、業務ロジック、権限、データの変更実験。
- 人員不足、需要変動、設備故障、データ品質問題、処理遅延等の現実的なシナリオ。
- 誤ったOntology設計や権限設定による失敗と、その修正実験。
- 同一条件での異なる設計・業務判断の比較。
- 実験状態の保存、再現、初期化。

成果指標は実際の処理・シミュレーション結果から算出する。導入前を不当に劣化させたり、導入後の改善率をハードコードしたりしない。

学習資料は高校生でも直感的に理解できる日本語を基本とし、Palantirの正式な英語用語に対応付ける。

教材の分かりやすさと実製品の忠実性を混同せず、必要に応じて学習用UIと製品再現UIを分離する。

## Gemini / AIP

PalantirのLLM利用機能を調査し、PCの既存環境変数GEMINI_API_KEY等を利用して、Gemini APIによる実動作を実装する。

利用可能な最新モデル、公式SDK、品質、料金、無料枠、レート制限を確認して選定する。

LLMを単なるチャット画面ではなく、Ontologyの探索、Functions、構造化ツール呼び出し、業務判断、Action提案・実行に接続する。

AIにも人間と同じ権限、適用条件、業務ルール、必要な承認を適用し、処理履歴をSystem Explorerに反映する。

APIキーはバックエンドのみで使用し、表示・記録・コミット・クライアントへの送信を禁止する。外部APIへ送るデータは公開データと合成データに限る。

無料枠と課金条件を確認できない場合は有料リクエストを実行しない。APIが利用不能でも非AI機能は動作させ、未検証部分を明示する。

Geminiの採用は実際のNHS導入で使用されたLLM構成の証拠ではない。

# 4. Execution & Iteration

以下の実行原則に従い、具体的な手段・技術・タスク分割は自律的に最適化する。

1. Persist the contract.

   本要求をGOAL.md等に永続化し、コンテキスト圧縮や継続実行で失わないようにする。要求と完了条件を保持したまま、証拠集、製品対応表、設計判断、進捗、検証結果を必要最小限のファイルで管理する。重複文書は作らない。

2. Resolve the highest-impact uncertainties.

   完成を左右する情報不足、技術的制約、依存関係を特定し、調査と実験で解消する。実装方法を先に固定せず、証拠に応じて更新する。

3. Build end-to-end vertical slices.

   初期に代表的な実業務を選び、導入前の現実世界・生データからPipeline、Ontology、業務アプリ、Action、Writeback、実行追跡まで一貫して動かす。その実動作から共通基盤を検証し、全対象へ段階的に拡張する。

   初期スライスは最終成果物の規模・機能を削減する理由にしない。

4. Verify each meaningful milestone.

   ブラウザ等で実際に操作し、公開証拠、UI/UX、業務結果、データ状態と照合する。問題があれば原因を修正して再検証する。

   調査・Reviewでは、独立性や並列性に実質的な価値がある場合に限りサブエージェントを利用できる。対象・質問・成果形式を明確にし、原則読み取り専用とする。重複調査、無駄な多段委任、実装の分散を避け、メインエージェントが結果を検証・統合する。

5. Iterate toward completion.

   現在の成果とDefinition of Doneとの差を確認し、最も重要な未達事項・根本原因を次の作業対象とする。手段が失敗した場合は別の合理的な手段を試す。

   計画や報告を成果とみなさず、意味のある実装・検証を継続する。重要な判断は合理的な前提のもとで自律的に進める。

# 5. Definition of Done

以下の各条件を実際の証拠で確認する。自己申告、静的な画面、未接続機能、ハードコードされたデモは達成とみなさない。

| Acceptance criterion | Required evidence |
|---|---|
| 事例・製品への忠実性 | 主要機能・画面・データ・業務の原典、製品対応表、実製品との差異 |
| 導入前の現実世界 | 根拠のある業務、既存システム、現実的なデータ規模・不整合・制約 |
| Deploymentの学習体験 | 課題発見からOntology構築、実装、業務検証までの操作可能な実践課題 |
| 製品再現 | Pipeline、Ontology、Functions、Actions、権限、ログ、Writebackの実動作 |
| UI/UX | 公開された実製品の画面・動画と実装画面の視覚・操作比較 |
| 全モードの統合 | 同一データと状態を共有し、一つの操作が関連画面へ反映される実証 |
| 業務シミュレーション | 同一条件による導入前後・異なる判断の比較と実処理から算出されたKPI |
| System Explorer | 実イベントに基づくレイヤー横断追跡、変更前後、失敗、リプレイ |
| Gemini / AIP | 実APIによるOntology探索・Functions・Actions連携、権限と承認の適用 |
| 学習実験 | 設計・データ・現実条件の変更、失敗・修正、状態保存・初期化 |
| 実行品質 | Windows実機での起動、再起動、主要操作、ブラウザE2E、実測性能 |
| Evidence integrity | FACT・REAL DATA・RECONSTRUCTED・SYNTHETIC・UNKNOWNの区別と原典追跡 |
| Engineering quality | AGENTS.md準拠、簡潔な構造、README、過剰な依存・テストがないこと |
| Git delivery | 最終差分のReview、コミット、既存GitHubへのPush、remote反映確認 |

E2Eは重要な業務経路、設計変更、失敗・権限拒否、修正後の復旧、永続化を中心に、実際の欠陥を検出できる最小限のテストへ集約する。

性能目標はPCの実測と業務規模から早期に設定し、最終検証で確認する。後から目標を恣意的に緩和しない。

完成前に、調査証拠、製品忠実性、業務整合性、アーキテクチャ、UI/UX、実装品質、未達条件を独立したReviewで確認し、重要な問題を修正する。

すべての検証結果をPASS・FAIL・BLOCKED・NOT VERIFIEDで区別する。非公開仕様や入手不能なデータの限界は明示し、再構築可能な部分の完成を妨げない。ただし未達事項を黙って除外しない。

# Stop Condition

Continue autonomously while a defensible path to meaningful progress remains.

Goalを終了できるのは、Definition of Doneを証拠付きで満たした場合、または権限・費用・非公開情報・実行環境・利用枠等の真正な障害によって有意義な進展が不可能になった場合のみ。

局所的な障害があっても、依存しない作業は完了させる。要求の削減、検証基準の変更、未検証の成功宣言によってGoalを終了しない。

最終報告は完成機能、検証結果、実製品との差異、証拠上の限界、残存障害、起動方法、GitHub反映状況に絞る。

Deliver a working, evidence-grounded, high-fidelity learning system—not merely a convincing representation of one.