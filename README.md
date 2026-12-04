<h1 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench"><img src="resources/build/icon.png" alt="Coco" width="64" valign="middle" /></a> Coco
</h1>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-08C?style=flat" alt="License: MIT" />
  <img src="https://img.shields.io/badge/Windows-x64-4493F8?style=flat" alt="Platform: Windows x64" />
  <img src="https://img.shields.io/badge/ToS--Compliant-Quota%20Dashboard-10B981?style=flat" alt="ToS-Compliant Quota Dashboard" />
</p>

<p align="center">
  <sub><strong>English</strong> · <a href="docs/readme/README.zh-CN.md">简体中文</a></sub>
</p>

<h2 align="center">A standalone multi-agent coding workbench for Windows.</h2>

<p align="center">
  <strong>Coco</strong> is a customized desktop workbench built on top of
  <a href="https://github.com/stablyai/orca">Orca</a> and inspired by
  <a href="https://github.com/pingdotgg/t3code">T3 Code</a>.
  Bring your own authenticated CLI agents (Antigravity, Codex, Claude Code, and more),
  orchestrate parallel worktrees, review diffs natively, and monitor real-time quotas
  and offline token usage — all in one isolated Windows client.
</p>

<h3 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases"><ins>Download Windows Installer</ins></a>
</h3>

---

## Core Features

| Feature                            | What Coco Gives You                                                                                                                                                                                                          |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Always-On Quota Dashboard**      | Pinned independently at the top of the right sidebar (above Files & Agent Session History), with one-click collapse/expand, a draggable height splitter, and automatic width-responsive layout from narrow to wide sidebars. |
| **Strict ToS-Compliant Telemetry** | Zero spoofed headers, zero reverse-engineered private endpoints. Quotas are read strictly via official CLIs (`agy`), official local RPC (`codex app-server`), or passive session responses.                                  |
| **Offline Local Token Trends**     | Inspired by `ccusage`, aggregates your local agent session logs with zero extra disk-scan overhead to show today's & 7-day token/session totals, a 7-day bar chart, and Top 5 model usage distribution.                      |
| **Parallel Git Worktrees**         | Spin up isolated worktrees for separate tasks so multiple coding agents edit, build, and test side by side without stepping on each other.                                                                                   |
| **Chat UI & Raw Terminal**         | Run any CLI coding agent in a structured Chat UI or raw terminal, and switch seamlessly without losing conversation context.                                                                                                 |
| **Native Diff Review & Git Flow**  | Inspect file diffs, annotate specific changed lines to send targeted feedback back to an agent, draft commits, and manage pull requests in one place.                                                                        |
| **Flexible Split Workspace**       | Arrange agents, terminals, editors, diffs, and the built-in browser side by side in custom split panes, with Design Mode element picking.                                                                                    |
| **Fully Isolated Windows App**     | Dedicated install path (`%LOCALAPPDATA%\Programs\coco`), app identity (`com.coco.desktop`), user data directory (`%APPDATA%\Coco`), and updater config — zero conflict with upstream Orca or other desktop tools.            |

---

## What's Customized in Coco

Compared with upstream defaults, Coco focuses on clean Windows ergonomics and strict compliance:

- **Top-Docked Responsive Quota Panel**: Always visible when the right sidebar opens, with persisted height & collapse state and adaptive multi-column cards.
- **Hardened Rate-Limit Compliance**: Disabled non-official private usage polling (such as spoofed `User-Agent` endpoints for Claude/Codex) while preserving official CLI/RPC status and direct official billing links.
- **Independent Branding & Identity**: Decoupled Windows AUMID, AppData storage, updater repository target, and About metadata from upstream projects.
- **Clean Windows Settings**: Removed broken non-Windows/missing-server experimental toggles (such as the unavailable WSL host switch).

---

## Supported Agents

Works with **any CLI coding agent** installed on your machine — if it runs in a terminal, it runs in Coco:

<p>
  <a href="https://antigravity.google/docs/getting-started?tab=cli"><kbd>Antigravity</kbd></a> &nbsp;
  <a href="https://github.com/openai/codex"><kbd>Codex</kbd></a> &nbsp;
  <a href="https://docs.anthropic.com/claude/docs/claude-code"><kbd>Claude Code</kbd></a> &nbsp;
  <a href="https://cursor.com/cli"><kbd>Cursor CLI</kbd></a> &nbsp;
  <a href="https://opencode.ai/docs/cli/"><kbd>OpenCode</kbd></a> &nbsp;
  <a href="https://docs.cline.bot/cline-cli/overview"><kbd>Cline</kbd></a> &nbsp;
  <a href="https://github.com/QwenLM/qwen-code"><kbd>Qwen Code</kbd></a> &nbsp;
  <a href="https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli"><kbd>GitHub Copilot CLI</kbd></a> &nbsp;
  <kbd>+ any terminal CLI agent</kbd>
</p>

---

## Installation

### Windows (x64)

1. Download `coco-windows-setup.exe` from the [Releases](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases) page.
2. Run the installer (or pass `/S` for silent overwrite upgrade).
3. Coco installs to `%LOCALAPPDATA%\Programs\coco\Coco.exe` and stores data in `%APPDATA%\Coco`.

---

## Local Development

### Prerequisites

- **Windows 10/11 (x64)**
- **Node.js `v24.x`** (tested on `v24.22.3`) + **pnpm** (via Corepack)
- **Visual Studio 2022 Build Tools** (C++ workload) & **Python 3.12** (for native Electron modules)

### Common Commands

```powershell
# Install dependencies
corepack pnpm install

# Type-check all workspace TypeScript projects
corepack pnpm run typecheck

# Run targeted unit tests (low memory footprint)
.\node_modules\.bin\vitest.cmd run src/renderer/src/components/right-sidebar/quota --maxWorkers=1
```

> **Isolation tip:** When launching a development build alongside an installed Coco client, always pass `--user-data-dir=".coco-dev-profile"` so development state stays isolated.

---

## Acknowledgments & License

- Built on top of [Orca](https://github.com/stablyai/orca) and inspired by [T3 Code](https://github.com/pingdotgg/t3code).
- Offline token-usage dashboard design inspired by [ccusage](https://github.com/ryoppippi/ccusage).
- Released under the [MIT License](LICENSE). Upstream copyright remains with the original authors.
