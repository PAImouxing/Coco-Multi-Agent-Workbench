<h1 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench"><img src="../../resources/build/icon.png" alt="Coco" width="64" valign="middle" /></a> Coco
</h1>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-08C?style=flat" alt="License: MIT" />
  <img src="https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-4493F8?style=flat-square" alt="Supported platforms: macOS, Windows, and Linux" />
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="README.zh-CN.md">中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.pt.md">Português</a> · <a href="README.tr.md">Türkçe</a> · <a href="README.ru.md">Русский</a></sub>
</p>

<p align="center"><em>このページは機械翻訳です。ネイティブレビューをお待ちしています。</em></p>

<h2 align="center">エージェント IDE の中の Bots。</h2>

<p align="center">
Coco は上流 <a href="https://github.com/stablyai/orca">Orca</a> をベースに保守・リブランドしたプライベートなマルチエージェントワークベンチです。Claude Code や Codex、ローカルまたはリモートのマシン、ツールをすべて持ち込めます。Slack やスマートフォンから依頼でき、必要なときはワンタブで対応できます。
</p>

<h3 align="center"><a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases"><ins>Coco をダウンロード</ins></a></h3>

<p align="center">
  <img src="../assets/readme-hero.jpg" alt="Coco desktop app with a coordinator agent running worker agents in parallel workspaces, and the Coco mobile app in the corner" width="960" />
</p>

## 機能

<table>
<tr>
<td width="50%" valign="middle">

### Coco Bots

Slack、Linear、GitHub で bot にバグ修正を依頼すると、テスト済みのプルリクエストになって戻ってきます。自分の Claude Code や Codex 上で動作します。Coco で worktree を開いてレビューや引き継ぎができます。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/bots.webp" type="image/webp"><img src="../assets/readme-features/bots.poster.jpg" alt="Coco で 2 人のワーカーがチェックアウトバグを修正し、PR をリンクして質問を待つ bot" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### チャットまたはターミナル

任意のエージェントをチャット UI または生の CLI で実行し、コンテキストを失わずに両者を行き来できます。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/chat-or-terminal.webp" type="image/webp"><img src="../assets/readme-features/chat-or-terminal.poster.jpg" alt="同じエージェント会話がチャット UI とターミナルに並ぶ" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### エージェントの编排

大きなタスクを 1 体のエージェントに渡すと、作業を分割し、専用ワークスペースでワーカーエージェントを起動して結果をまとめて返します。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orchestration.webp" type="image/webp"><img src="../assets/readme-features/orchestration.poster.jpg" alt="コーディネーターエージェントが 2 体のワーカーにタスクを割り振り結果を報告" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### どこでも実行

リモート Coco サーバーと接続し、任意の SSH ホストで作業し、worktree に専用クラウド VM を割り当てられます。ノート PC をスリープしてもエージェントは動き続けます。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/remote.webp" type="image/webp"><img src="../assets/readme-features/remote.poster.jpg" alt="新しい worktree の実行マシンを選ぶ画面（ローカル、SSH ホスト、ワークスペース環境）" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### モバイルアプリ

Coco とモバイルアプリを連携させ、エージェントが必要なときに通知を受け、チャットで返信すれば、席を離れていても任意のマシンで作業を進められます。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/mobile-companion.webp" type="image/webp"><img src="../assets/readme-features/mobile-companion.poster.jpg" alt="Coco モバイルアプリが Claude の入力要求通知を受け、会話を開いて返信するとエージェントが PR を開く" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### AI 出力のレビュー

diff をレビューし、変更行にコメントを残して、焦点を絞ったフィードバックをエージェントに返せます。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/annotate-ai-diffs.webp" type="image/webp"><img src="../assets/readme-features/annotate-ai-diffs.poster.jpg" alt="変更 diff の行にエージェントへ返すメモを記入" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Git 連携

diff からコミットメッセージとプルリクエストを作成し、失敗したチェックやレビューコメントをエージェントに返して修正させます。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/git-integration.webp" type="image/webp"><img src="../assets/readme-features/git-integration.poster.jpg" alt="コミットと PR を下書きし、レビューコメントをエージェントへ送る" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 並列 Worktree

タスクを隔離環境に素早く分割し、複数のエージェントが互いに干渉せず並行作業できます。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/parallel-worktrees.webp" type="image/webp"><img src="../assets/readme-features/parallel-worktrees.poster.jpg" alt="独立したエージェント付きの新しい worktree を、実行中の他の worktree の隣に作成" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### デザインモード

Coco のブラウザで任意の要素をクリックし、HTML、スタイル、セレクタをコピーしてエージェントのチャットに貼り付けます。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/design-mode.webp" type="image/webp"><img src="../assets/readme-features/design-mode.poster.jpg" alt="Coco のブラウザでボタンを選びエージェントのチャットへ送る" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### GitHub と Linear をネイティブ連携

GitHub と Linear のタスクを一覧し、準備ができたら各タスクのワークスペースを開始できます。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/github-linear-tasks.webp" type="image/webp"><img src="../assets/readme-features/github-linear-tasks.poster.jpg" alt="Coco 上の GitHub と Linear の課題。Linear 課題からワークスペースを開始" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Coco CLI

Coco でできることはエージェントも実行可能。worktree 作成、ワーカー起動、ブラウザやデスクトップアプリの操作、自動化のスケジュールをすべてコマンドラインで行えます。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orca-cli.webp" type="image/webp"><img src="../assets/readme-features/orca-cli.poster.jpg" alt="CLI でエージェントが新しい worktree にワーカーを作成" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### プラグイン

コミュニティ製のテーマ、エディタ、言語、パネルをワンクリックでインストール。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/plugins.webp" type="image/webp"><img src="../assets/readme-features/plugins.poster.jpg" alt="プラグインカタログからテーマをインストール" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 自由に分割

エージェント、ターミナル、ブラウザ、diff をタスクに合わせて分割ペインに並べます。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/split-anything.webp" type="image/webp"><img src="../assets/readme-features/split-anything.poster.jpg" alt="タブを分割ペインへドラッグし、エージェント、ブラウザ、ターミナル、diff を並べる" width="100%" /></picture>
</td>
</tr>
</table>

**そのほか標準搭載:**

- **Bot Schedules &amp; Triggers**: 毎週平日 9 時に bot を実行、または PR が作成されたとき、チェックが失敗したとき、Webhook が発火したときに実行します。
- **Bot Memory in Markdown**: bot の設定と記憶は読み書き可能な Markdown ファイル（`SOUL.md`、`MEMORY.md`）です。
- **Drag Files to Agents**: エクスプローラーからファイルを、デスクトップから画像を、そのままエージェントのプロンプトにドラッグできます。
- **Jump Anywhere**: 1 つのショートカットで、すべてのリポジトリとホストの任意のワークスペースやタブに移動できます。
- **Rich Previews**: 画像、PDF、Markdown をワークスペース内で、それを作ったエージェントの隣に開けます。
- **Mobile Emulator**: iOS シミュレーターや Android エミュレーターをエージェントの隣で動かし、タップ・入力・自己チェックをさせます。
- **Dictation**: ショートカットを押して話すと、Coco がエージェントのプロンプトまたはターミナルに文字を入力します。
- **Usage &amp; Accounts**: エージェントの上限使用量とリセット時刻を確認でき、ログアウトせずにアカウントを切り替えられます。
- **Automations**: 任意のリポジトリでプロンプトを定期実行できます：夜間の依存バージョン更新、毎週の triage、不安定テストの掃除。
- **Computer Use**: CLI や API がない場合、エージェントはデスクトップアプリや外部ブラウザを表示・操作できます。
- **Release notes**: Coco 固有の変更は [CHANGELOG](../../CHANGELOG.md) を参照してください。

---

## 対応エージェント

**任意の CLI エージェント**に対応 — ターミナルで動くものなら、Coco でも動きます。

<p>
  <a href="https://docs.anthropic.com/claude/docs/claude-code"><kbd><img src="../assets/claude-logo.svg" alt="Claude Code logo" width="16" valign="middle" /> Claude Code</kbd></a> &nbsp;
  <a href="https://github.com/openai/codex"><kbd><img src="https://www.google.com/s2/favicons?domain=openai.com&sz=64" alt="Codex logo" width="16" valign="middle" /> Codex</kbd></a> &nbsp;
  <a href="https://x.ai/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=x.ai&sz=64" alt="Grok logo" width="16" valign="middle" /> Grok</kbd></a> &nbsp;
  <a href="https://cursor.com/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=cursor.com&sz=64" alt="Cursor logo" width="16" valign="middle" /> Cursor</kbd></a> &nbsp;
  <a href="https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli"><kbd><img src="https://www.google.com/s2/favicons?domain=github.com&sz=64" alt="GitHub Copilot logo" width="16" valign="middle" /> GitHub Copilot</kbd></a> &nbsp;
  <a href="https://dev.meta.ai/docs/muse-code"><kbd><img src="../../src/shared/agent-icons/muse.png" alt="Muse logo" width="16" valign="middle" /> Muse</kbd></a> &nbsp;
  <a href="https://deepseek-harness.github.io/deepseek-harness/"><kbd><img src="../../src/shared/agent-icons/dsh.png" alt="DeepSeek Harness logo" width="16" valign="middle" /> DeepSeek Harness</kbd></a> &nbsp;
  <a href="https://zcode.z.ai/en/docs"><kbd><img src="../../src/shared/agent-icons/zcode.png" alt="ZCode logo" width="16" valign="middle" /> ZCode</kbd></a> &nbsp;
  <a href="https://opencode.ai/docs/cli/"><kbd><img src="https://www.google.com/s2/favicons?domain=opencode.ai&sz=64" alt="OpenCode logo" width="16" valign="middle" /> OpenCode</kbd></a> &nbsp;
  <a href="https://ampcode.com/manual#install"><kbd><img src="https://www.google.com/s2/favicons?domain=ampcode.com&sz=64" alt="Amp logo" width="16" valign="middle" /> Amp</kbd></a> &nbsp;
  <a href="https://openclaude.gitlawb.com/"><kbd><img src="../../resources/openclaude-logo.png" alt="OpenClaude logo" width="16" valign="middle" /> OpenClaude</kbd></a> &nbsp;
  <a href="https://antigravity.google/docs/getting-started?tab=cli"><kbd><img src="https://www.google.com/s2/favicons?domain=antigravity.google&sz=64" alt="Antigravity logo" width="16" valign="middle" /> Antigravity</kbd></a> &nbsp;
  <a href="https://pi.dev"><kbd><img src="https://pi.dev/favicon.svg" alt="Pi logo" width="16" valign="middle" /> Pi</kbd></a> &nbsp;
  <a href="https://omp.sh"><kbd><img src="https://omp.sh/favicon.svg" alt="oh-my-pi logo" width="16" valign="middle" /> oh-my-pi</kbd></a> &nbsp;
  <a href="https://hermes-agent.nousresearch.com/docs/"><kbd><img src="https://www.google.com/s2/favicons?domain=nousresearch.com&sz=64" alt="Hermes Agent logo" width="16" valign="middle" /> Hermes Agent</kbd></a> &nbsp;
  <a href="https://devin.ai/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=devin.ai&sz=64" alt="Devin logo" width="16" valign="middle" /> Devin</kbd></a> &nbsp;
  <a href="https://goose-docs.ai/docs/quickstart/"><kbd><img src="https://www.google.com/s2/favicons?domain=goose-docs.ai&sz=64" alt="Goose logo" width="16" valign="middle" /> Goose</kbd></a> &nbsp;
  <a href="https://docs.augmentcode.com/cli/overview"><kbd><img src="https://www.google.com/s2/favicons?domain=augmentcode.com&sz=64" alt="Auggie logo" width="16" valign="middle" /> Auggie</kbd></a> &nbsp;
  <a href="https://github.com/autohandai/code-cli"><kbd><img src="https://www.google.com/s2/favicons?domain=autohand.ai&sz=64" alt="Autohand Code logo" width="16" valign="middle" /> Autohand Code</kbd></a> &nbsp;
  <a href="https://github.com/charmbracelet/crush"><kbd><img src="https://www.google.com/s2/favicons?domain=charm.sh&sz=64" alt="Charm logo" width="16" valign="middle" /> Charm</kbd></a> &nbsp;
  <a href="https://docs.cline.bot/cline-cli/overview"><kbd><img src="https://www.google.com/s2/favicons?domain=cline.bot&sz=64" alt="Cline logo" width="16" valign="middle" /> Cline</kbd></a> &nbsp;
  <a href="https://www.codebuddy.ai/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=codebuddy.ai&sz=64" alt="CodeBuddy logo" width="16" valign="middle" /> CodeBuddy</kbd></a> &nbsp;
  <a href="https://www.codebuff.com/docs/help/quick-start"><kbd><img src="https://www.google.com/s2/favicons?domain=codebuff.com&sz=64" alt="Codebuff logo" width="16" valign="middle" /> Codebuff</kbd></a> &nbsp;
  <a href="https://freebuff.com"><kbd><img src="../../src/shared/agent-icons/freebuff.png" alt="Freebuff logo" width="16" valign="middle" /> Freebuff</kbd></a> &nbsp;
  <a href="https://commandcode.ai/docs/quickstart"><kbd><img src="https://www.google.com/s2/favicons?domain=commandcode.ai&sz=64" alt="Command Code logo" width="16" valign="middle" /> Command Code</kbd></a> &nbsp;
  <a href="https://docs.continue.dev/cli/quickstart"><kbd><img src="https://www.google.com/s2/favicons?domain=continue.dev&sz=64" alt="Continue logo" width="16" valign="middle" /> Continue</kbd></a> &nbsp;
  <a href="https://docs.factory.ai/cli/getting-started/quickstart"><kbd><img src="../assets/droid-logo.svg" alt="Droid logo" width="16" valign="middle" /> Droid</kbd></a> &nbsp;
  <a href="https://kilo.ai/docs/cli"><kbd><img src="https://raw.githubusercontent.com/Kilo-Org/kilocode/main/packages/kilo-vscode/assets/icons/kilo-light.svg" alt="Kilocode logo" width="16" valign="middle" /> Kilocode</kbd></a> &nbsp;
  <a href="https://www.kimi.com/code/docs/en/kimi-code-cli/getting-started.html"><kbd><img src="https://www.google.com/s2/favicons?domain=moonshot.cn&sz=64" alt="Kimi logo" width="16" valign="middle" /> Kimi</kbd></a> &nbsp;
  <a href="https://kiro.dev/docs/cli/"><kbd><img src="https://www.google.com/s2/favicons?domain=kiro.dev&sz=64" alt="Kiro logo" width="16" valign="middle" /> Kiro</kbd></a> &nbsp;
  <a href="https://github.com/mistralai/mistral-vibe"><kbd><img src="https://www.google.com/s2/favicons?domain=mistral.ai&sz=64" alt="Mistral Vibe logo" width="16" valign="middle" /> Mistral Vibe</kbd></a> &nbsp;
  <a href="https://github.com/QwenLM/qwen-code"><kbd><img src="https://www.google.com/s2/favicons?domain=qwenlm.github.io&sz=64" alt="Qwen Code logo" width="16" valign="middle" /> Qwen Code</kbd></a> &nbsp;
  <a href="https://support.atlassian.com/rovo/docs/install-and-run-rovo-dev-cli-on-your-device/"><kbd><img src="https://www.google.com/s2/favicons?domain=atlassian.com&sz=64" alt="Rovo Dev logo" width="16" valign="middle" /> Rovo Dev</kbd></a>
  <kbd>+ 任意の CLI エージェント</kbd>
</p>

---

## インストール

### デスクトップ — macOS、Windows、Linux

ビルドはこのリポジトリの [Releases ページ](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases) で公開しています。

---

## コミュニティとサポート

- **フィードバック:** 機能が足りませんか？このリポジトリで [Issue を提出](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/issues) してください。
- **応援:** このリポジトリに [Star](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench) を付けて更新をフォローできます。

---

## 開発

コードに貢献したい、ローカルで動かしたい方は [CONTRIBUTING.md](../../.github/CONTRIBUTING.md) ガイドをご覧ください。

## License

Coco は上流 [Orca](https://github.com/stablyai/orca) をベースとしたカスタムビルドで、[MIT ライセンス](../../LICENSE) のもと自由に利用できます。上流の著作権は原作者に帰属します。
