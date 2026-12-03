<h1 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench"><img src="../../resources/build/icon.png" alt="Coco" width="64" valign="middle" /></a> Coco
</h1>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-08C?style=flat" alt="许可证: MIT" />
  <img src="https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-4493F8?style=flat-square" alt="支持的平台：macOS、Windows 和 Linux" />
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.pt.md">Português</a> · <a href="README.tr.md">Türkçe</a> · <a href="README.ru.md">Русский</a></sub>
</p>

<h2 align="center">智能体 IDE 里的 Bots。</h2>

<p align="center">
Coco 是基于上游 <a href="https://github.com/stablyai/orca">Orca</a> 代码库定制维护的私有多智能体工作台。自带你需要的一切：你的 Claude Code 或 Codex、本地或远程机器、你的工具。从 Slack 或手机发起提问；需要你介入时，它就在一个标签页之外。
</p>

<h3 align="center"><a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases"><ins>下载 Coco</ins></a></h3>

<p align="center">
  <img src="../assets/readme-hero.jpg" alt="Coco 桌面应用在并行 worktree 中运行协调智能体，角落里是 Coco 移动应用" width="960" />
</p>

## 特性

<table>
<tr>
<td width="50%" valign="middle">

### Coco Bots

在 Slack、Linear 或 GitHub 里让一个 bot 去修 bug，回来时已经是一个通过测试的 PR。它跑在你自己的 Claude Code 或 Codex 上；在 Coco 里打开它的 worktree，即可评审或直接接手。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/bots.webp" type="image/webp"><img src="../assets/readme-features/bots.poster.jpg" alt="Coco 中一个 bot 用两个 worker 修好了结账 bug，关联了 PR，并在等待提问" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 对话或终端

在对话界面或原始 CLI 中运行任意智能体，两种形态之间切换不会丢失上下文。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/chat-or-terminal.webp" type="image/webp"><img src="../assets/readme-features/chat-or-terminal.poster.jpg" alt="同一段智能体对话在对话界面与终端中并排呈现" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 编排智能体

把一个大任务交给一个智能体；它拆分工作、在各自的 worktree 中启动 worker 智能体，再把结果汇总回来。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orchestration.webp" type="image/webp"><img src="../assets/readme-features/orchestration.poster.jpg" alt="协调智能体在两个 worker 智能体之间拆分任务并汇报结果" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 随处运行

连接远程 Coco 服务、在任意 SSH 主机上工作，或为某个 worktree 分配独立云虚拟机。合上笔记本后，智能体仍在继续运行。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/remote.webp" type="image/webp"><img src="../assets/readme-features/remote.poster.jpg" alt="为新 worktree 选择运行机器：本机、SSH 主机或按 worktree 分配的环境" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 移动应用

把 Coco 与移动应用配对：智能体需要你时收到通知，在对话里回复，离开工位也能推动任意机器上的工作。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/mobile-companion.webp" type="image/webp"><img src="../assets/readme-features/mobile-companion.poster.jpg" alt="Coco 移动应用收到 Claude 需要输入的通知，打开会话并回复，智能体随即打开 PR" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 评审 AI 产出

评审 diff、在具体改动行上留言，把聚焦的反馈发回给智能体。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/annotate-ai-diffs.webp" type="image/webp"><img src="../assets/readme-features/annotate-ai-diffs.poster.jpg" alt="在某条改动 diff 行上发出一条评论" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Git 集成

从 diff 起草提交信息与 PR，再把失败的检查或 PR 评审意见发回给智能体去修复。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/git-integration.webp" type="image/webp"><img src="../assets/readme-features/git-integration.poster.jpg" alt="起草提交与 PR，再把评审意见发回给智能体" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 并行 Worktree

快速把任务拆到相互隔离的环境中，多个智能体可以并排工作、互不干扰。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/parallel-worktrees.webp" type="image/webp"><img src="../assets/readme-features/parallel-worktrees.poster.jpg" alt="新建一个带独立智能体的 worktree，与其他运行中的 worktree 并列" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 设计模式

在 Coco 内置浏览器里点击任意元素，复制它的 HTML、样式与选择器，直接粘贴到智能体对话中。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/design-mode.webp" type="image/webp"><img src="../assets/readme-features/design-mode.poster.jpg" alt="在 Coco 浏览器里选中一个按钮并发送到智能体对话" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 原生集成 GitHub 与 Linear

在一处查看 GitHub 与 Linear 任务，准备好后为每个任务启动一个工作区。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/github-linear-tasks.webp" type="image/webp"><img src="../assets/readme-features/github-linear-tasks.poster.jpg" alt="Coco 中的 GitHub 与 Linear 任务，从 Linear issue 启动了工作区" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Coco CLI

你在 Coco 里能做的事，智能体同样能做：创建 worktree、启动 worker、驱动浏览器与桌面应用、编排自动化，全部可在命令行完成。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orca-cli.webp" type="image/webp"><img src="../assets/readme-features/orca-cli.poster.jpg" alt="智能体通过 CLI 在新 worktree 中启动 worker" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 插件

来自社区的主题、编辑器、语言与面板，点一下即可安装。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/plugins.webp" type="image/webp"><img src="../assets/readme-features/plugins.poster.jpg" alt="从插件目录安装一个主题" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 任意分屏

把智能体、终端、浏览器与 diff 按任务需要并排摆成分屏窗格。

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/split-anything.webp" type="image/webp"><img src="../assets/readme-features/split-anything.poster.jpg" alt="把标签页拖入分屏窗格，并排呈现智能体、浏览器、终端与 diff" width="100%" /></picture>
</td>
</tr>
</table>

**开箱即用的还有：**

- **Bot 定时与触发**：每个工作日 9 点跑一个 bot，或在 PR 打开、检查失败、Webhook 触发时运行。
- **Markdown 记忆**：bot 的设定与记忆是纯 Markdown 文件（`SOUL.md`、`MEMORY.md`），可读可改。
- **拖文件给智能体**：从资源管理器拖文件，或把桌面图片直接拖进智能体提示。
- **快速跳转**：一个快捷键跳到任意仓库与主机上的工作区或标签页。
- **富预览**：在工作区中直接打开图片、PDF 与 Markdown，与产出它的智能体并排。
- **移动模拟器**：在智能体旁边跑 iOS 模拟器或 Android 模拟器，让它自己点、自己输入、自己检查。
- **语音输入**：按快捷键说话，Coco 把内容录入智能体提示或终端。
- **用量与账号**：查看智能体额度用量与重置时间，无需退出即可切换账号。
- **自动化**：在任意仓库编排定时任务：夜间依赖升级、每周 triage、不稳定测试清扫。
- **Computer Use**：没有 CLI 或 API 时，智能体可以查看并驱动桌面应用与外部浏览器。
- **更新日志**：Coco 自有改动见 [CHANGELOG](../../CHANGELOG.md)。

---

## 支持的智能体

适配**任意 CLI 智能体** —— 只要能在终端里运行，就能在 Coco 里运行。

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
  <a href="https://support.atlassian.com/rovo/docs/install-and-run-rovo-dev-cli-on-your-device/"><kbd><img src="https://www.google.com/s2/favicons?domain=atlassian.com&sz=64" alt="Rovo Dev logo" width="16" valign="middle" /> Rovo Dev</kbd></a> &nbsp;
  <kbd>+ 任何 CLI 智能体</kbd>
</p>

---

## 安装

### 桌面端 — macOS、Windows、Linux

构建产物发布在本仓库的 [Releases 页面](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases)。

---

## 社区与支持

- **反馈与想法：** 缺少什么功能？在本仓库[提交 issue](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/issues)。
- **支持我们：** 给这个仓库点 [Star](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench) 关注后续发布。

---

## 开发

想贡献代码或在本地运行？请参阅 [CONTRIBUTING.md](../../.github/CONTRIBUTING.md) 指南。

## 许可证

Coco 是基于上游 [Orca](https://github.com/stablyai/orca) 的定制构建，遵循 [MIT 许可证](../../LICENSE) 自由开源；上游版权归原作者所有。
