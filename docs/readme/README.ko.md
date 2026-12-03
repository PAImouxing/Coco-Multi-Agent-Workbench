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

<p align="center"><em>이 페이지는 기계 번역되었으며 원어 검토가 필요합니다.</em></p>

<h2 align="center">에이전트 IDE 안의 Bots.</h2>

<p align="center">
Coco는 상류 <a href="https://github.com/stablyai/orca">Orca</a>를 기반으로 커스텀 및 리브랜딩한 비공개 멀티 에이전트 워크벤치입니다. Claude Code, Codex, 로컬 또는 원격 머신, 도구를 모두 연결할 수 있습니다. Slack이나 모바일에서 요청하면 개입이 필요할 때 한 탭 안에서 처리할 수 있습니다.
</p>

<h3 align="center"><a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases"><ins>Coco 다운로드</ins></a></h3>

<p align="center">
  <img src="../assets/readme-hero.jpg" alt="Coco desktop app with a coordinator agent running worker agents in parallel workspaces, and the Coco mobile app in the corner" width="960" />
</p>

## 기능

<table>
<tr>
<td width="50%" valign="middle">

### Coco Bots

Slack, Linear, GitHub에서 봇에게 버그 수정을 요청하면 테스트를 통과한 Pull Request로 돌아옵니다. 자신의 Claude Code 또는 Codex 위에서 동작하며, Coco에서 워크트리를 열어 검토하거나 직접 넘겨받을 수 있습니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/bots.webp" type="image/webp"><img src="../assets/readme-features/bots.poster.jpg" alt="A bot in Coco that fixed a checkout bug with two workers, linked the pull request, and is waiting on a question under Needs you" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 채팅 또는 터미널

모든 에이전트를 채팅 UI 또는 원본 CLI로 실행하고, 컨텍스트를 잃지 않고 두 형식 사이를 전환할 수 있습니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/chat-or-terminal.webp" type="image/webp"><img src="../assets/readme-features/chat-or-terminal.poster.jpg" alt="The same agent conversation in Chat UI and in the terminal, side by side" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 에이전트 오케스트레이션

큰 작업을 하나의 에이전트에 맡기면 작업을 분할하고, 각 워크스페이스에서 워커 에이전트를 띄운 뒤 결과를 모아 돌려줍니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orchestration.webp" type="image/webp"><img src="../assets/readme-features/orchestration.poster.jpg" alt="A coordinator agent splitting a task between two worker agents and reporting their results" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 어디서나 실행

원격 Coco 서버와 연결하거나, 임의의 SSH 호스트에서 작업하거나, 워크트리에 전용 클라우드 VM을 할당할 수 있습니다. 노트북을 절전해도 에이전트는 계속 실행됩니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/remote.webp" type="image/webp"><img src="../assets/readme-features/remote.poster.jpg" alt="Choosing which machine a new worktree runs on, from this computer to an SSH host or a per-workspace environment" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 모바일 앱

Coco를 모바일 앱과 페어링하면 에이전트가 개입을 요청할 때 알림을 받고 채팅으로 답변해, 자리를 비운 동안에도 여러 머신에서 작업을 이어갈 수 있습니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/mobile-companion.webp" type="image/webp"><img src="../assets/readme-features/mobile-companion.poster.jpg" alt="The Coco mobile app getting a notification that Claude needs input, opening the session, and replying so the agent opens the PR" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### AI 산출물 검토

Diff를 검토하고 변경된 정확한 줄에 메모를 남긴 뒤, 집중된 피드백을 에이전트에게 다시 보냅니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/annotate-ai-diffs.webp" type="image/webp"><img src="../assets/readme-features/annotate-ai-diffs.poster.jpg" alt="A note on a changed diff line sent back to the agent" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Git 통합

Diff에서 커밋 메시지와 Pull Request를 작성한 뒤, 실패한 검사나 PR 리뷰 코멘트를 에이전트에게 보내 수정하게 합니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/git-integration.webp" type="image/webp"><img src="../assets/readme-features/git-integration.poster.jpg" alt="Drafting a commit and pull request, then sending a review comment back to the agent" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 병렬 워크트리

작업을 격리된 환경으로 빠르게 분할해 여러 에이전트가 서로 간섭하지 않고 나란히 작업할 수 있습니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/parallel-worktrees.webp" type="image/webp"><img src="../assets/readme-features/parallel-worktrees.poster.jpg" alt="Creating a new worktree with its own agent next to other running worktrees" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 디자인 모드

Coco 브라우저에서 요소를 클릭해 HTML, 스타일, 선택자를 복사한 뒤 에이전트 채팅에 붙여넣습니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/design-mode.webp" type="image/webp"><img src="../assets/readme-features/design-mode.poster.jpg" alt="Picking a button in Coco's browser and sending it to the agent's chat" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### GitHub & Linear 네이티브 연동

GitHub와 Linear 작업을 한곳에서 확인하고, 준비되면 각 작업의 워크스페이스를 시작할 수 있습니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/github-linear-tasks.webp" type="image/webp"><img src="../assets/readme-features/github-linear-tasks.poster.jpg" alt="GitHub and Linear issues in Coco, with a workspace started from a Linear issue" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Coco CLI

Coco에서 할 수 있는 일은 에이전트도 할 수 있습니다. 워크트리 생성, 워커 실행, 브라우저와 데스크톱 앱 제어, 자동화 예약을 모두 명령줄에서 수행합니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orca-cli.webp" type="image/webp"><img src="../assets/readme-features/orca-cli.poster.jpg" alt="An agent running the CLI to create a worker in a new worktree" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 플러그인

커뮤니티의 테마, 에디터, 언어, 패널을 클릭 한 번으로 설치합니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/plugins.webp" type="image/webp"><img src="../assets/readme-features/plugins.poster.jpg" alt="Installing a theme from the plugin catalog" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 자유 분할

에이전트, 터미널, 브라우저, Diff를 작업에 맞춰 분할 창에 나란히 배치합니다.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/split-anything.webp" type="image/webp"><img src="../assets/readme-features/split-anything.poster.jpg" alt="Dragging tabs into split panes with an agent, browser, terminal, and diff" width="100%" /></picture>
</td>
</tr>
</table>

**기본 제공 기능:**

- **Bot Schedules &amp; Triggers**: 평일 오전 9시에 봇을 실행하거나, PR이 열릴 때, 검사가 실패할 때, 웹훅이 트리거될 때 실행합니다.
- **Bot Memory in Markdown**: 봇의 설정과 기억은 읽고 편집할 수 있는 평문 Markdown 파일(`SOUL.md`, `MEMORY.md`)입니다.
- **Drag Files to Agents**: 탐색기에서 파일을, 데스크톱에서 이미지를 에이전트 프롬프트로 바로 드래그할 수 있습니다.
- **Jump Anywhere**: 하나의 단축키로 모든 저장소와 호스트의 워크스페이스나 탭으로 이동합니다.
- **Rich Previews**: 이미지, PDF, Markdown을 워크스페이스에서, 그것을 만든 에이전트 옆에 엽니다.
- **Mobile Emulator**: iOS 시뮬레이터나 Android 에뮬레이터를 에이전트 옆에서 띄워 직접 탭, 입력, 결과 확인을 하게 합니다.
- **Dictation**: 단축키를 누르고 말하면 Coco가 에이전트 프롬프트나 터미널에 입력합니다.
- **Usage &amp; Accounts**: 에이전트 사용량과 초기화 시점을 확인하고, 로그아웃 없이 계정을 전환합니다.
- **Automations**: 어떤 저장소에서든 프롬프트를 예약 실행합니다: 야간 의존성 버전 업데이트, 주간 triage, 불안정 테스트 정리.
- **Computer Use**: CLI나 API가 없을 때, 에이전트가 데스크톱 앱과 외부 브라우저를 보고 조작할 수 있습니다.
- **Release notes**: Coco 고유의 변경 사항은 [CHANGELOG](../../CHANGELOG.md)를 참고하세요.

---

## 지원 에이전트

**모든 CLI 에이전트** 지원 — 터미널에서 실행된다면 Coco에서도 실행됩니다.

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
  <kbd>+ 모든 CLI 에이전트</kbd>
</p>

---

## 설치

### 데스크톱 — macOS, Windows, Linux

빌드 산출물은 이 저장소의 [Releases 페이지](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases)에 공개되어 있습니다.

---

## 커뮤니티 및 지원

- **피드백:** 기능이 부족하신가요? 이 저장소에 [이슈를 등록](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/issues)해 주세요.
- **응원:** 이 저장소에 [Star](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench)를 눌러 새 릴리스를 팔로우할 수 있습니다.

---

## 개발

코드에 기여하거나 로컬에서 실행해 보려면 [CONTRIBUTING.md](../../.github/CONTRIBUTING.md) 가이드를 참고하세요.

## License

Coco는 상류 [Orca](https://github.com/stablyai/orca)를 기반으로 한 커스텀 빌드이며, [MIT 라이선스](../../LICENSE)에 따라 자유롭게 사용할 수 있습니다. 상류 저작권은 원작자에게 귀속됩니다.
