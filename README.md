<h1 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench"><img src="resources/build/icon.png" alt="Coco" width="64" valign="middle" /></a> Coco
</h1>

<p align="center">
  <a href="https://github.com/PAImouxing/Coco-Releases/releases/latest"><img src="https://img.shields.io/badge/release-v1.2.35-2563EB?style=flat" alt="Latest Release: v1.2.35" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%20x64-4493F8?style=flat" alt="Platform: Windows x64" />
  <img src="https://img.shields.io/badge/ToS-2026%20Compliant-10B981?style=flat" alt="2026 ToS Compliant" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-08C?style=flat" alt="License: MIT" /></a>
</p>

<p align="center">
  <sub><strong>English</strong> · <a href="docs/readme/README.zh-CN.md">简体中文</a></sub>
</p>

<p align="center">
  A standalone Windows desktop client for running local CLI coding agents, multi-model group chats, and scheduled agent workflows in one place.
</p>

<p align="center">
  <a href="https://github.com/PAImouxing/Coco-Releases/releases/latest"><ins>Download Windows Installer (v1.2.35)</ins></a>
  &nbsp;·&nbsp;
  <a href="#what-it-does">Features</a>
  &nbsp;·&nbsp;
  <a href="#supported-agents">Agents</a>
  &nbsp;·&nbsp;
  <a href="#installation">Install</a>
  &nbsp;·&nbsp;
  <a href="#development">Development</a>
  &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a>
</p>

---

## Overview

Coco is a Windows-first Electron workbench forked from [Orca](https://github.com/stablyai/orca), built around a stripped-down light desktop shell (`CocoCodexShell`). It runs your locally installed CLI agents directly instead of proxying subscriptions, keeps its binaries and user data separate from upstream Orca, and works out of the box on a clean Windows machine.

## What It Does

- **Unified Chat Canvas**: Talk to Claude Code, Codex, Antigravity, Gemini CLI, or custom CLI agents from a single composer. Structured sessions stay inline on the main canvas rather than bouncing into nested terminal tabs.
- **Multi-Model Collaboration**: Group multiple agents into a shared room with explicit roles (commander, advisor, executor), per-member model and effort settings, a 3-round `@`-mention circuit breaker, and project-scoped `.project-memory/` files.
- **Bot Team Pipelines**: Run sequential multi-step workflows in isolated Git worktrees (or snapshot sandboxes for non-Git folders) with human diff review before applying changes.
- **Scheduled Tasks**: Automate recurring prompts with RRULE schedules. Scheduled jobs require official API keys stored via Windows DPAPI and never reuse consumer subscription logins.
- **Skills, MCP & Settings**: Discover and install local or host-managed Agent Skills, configure MCP servers, and manage network proxies (HTTP/HTTPS/SOCKS5 with egress IP check) inside the built-in settings dialog.
- **Status Bar & Usage Tracking**: Check 5h/weekly quota bars and model-pool breakdowns directly from the bottom status bar, with offline token and cache stats for Claude Code and Codex.

## Supported Agents

Coco works with local Windows CLI coding agents and falls back to a built-in browser for web-only tools:

- [Claude Code](https://docs.anthropic.com/claude/docs/claude-code) (`claude`)
- [Codex](https://github.com/openai/codex) (`codex`)
- [Antigravity](https://antigravity.google/docs/getting-started?tab=cli) (`agy`)
- [Gemini CLI](https://github.com/google-gemini/gemini-cli) (`gemini`, with one-click Windows setup via `winget` / `npm` and Google OAuth sign-in)
- [Cursor CLI](https://cursor.com/cli), [OpenCode](https://opencode.ai/docs/cli/), [Cline](https://docs.cline.bot/cline-cli/overview), [Qwen Code](https://github.com/QwenLM/qwen-code), [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli), and custom CLI commands

## Compliance Policy

Coco follows strict 2026 provider ToS boundaries:

1. Never extracts, forwards, or proxies consumer OAuth tokens or browser cookies.
2. Runs subscription-backed agents by spawning the unmodified official CLI locally.
3. Enforces official API keys for unattended scheduled tasks.
4. Keeps web assistants inside manual built-in browser sessions only.

## Installation

Installers and auto-update metadata (`latest.yml`) are hosted at [PAImouxing/Coco-Releases](https://github.com/PAImouxing/Coco-Releases/releases).

1. Download `coco-windows-setup.exe` from the [Latest Release](https://github.com/PAImouxing/Coco-Releases/releases/latest).
2. Run the installer directly, or pass `/S` for a silent upgrade.
3. To silently install or cleanly reinstall to a custom directory, pass `/D=` as the final argument without quotes (per NSIS convention); future auto-updates will continue using the recorded `InstallLocation` registry directory:

```powershell
coco-windows-setup.exe /S /D=D:\软件\Coco
```

Default paths on Windows:

| Purpose            | Path                                    |
| ------------------ | --------------------------------------- |
| Binary             | `%LOCALAPPDATA%\Programs\coco\Coco.exe` |
| User data          | `%APPDATA%\coco`                        |
| Default workspaces | `%USERPROFILE%\coco\workspaces`         |

Coco uses its own app ID (`com.coco.desktop`) and directories, so installing, uninstalling, or reinstalling Coco does not affect an existing Orca installation.

## Development

### Requirements

- Windows 10/11 (x64)
- Node.js 24.x and pnpm via Corepack
- Visual Studio 2022 Build Tools (Desktop development with C++) and Python 3.12

### Commands

```powershell
# Install dependencies
corepack pnpm install

# Start the app in development mode
corepack pnpm run dev

# Run TypeScript type checks
corepack pnpm run typecheck

# Run linter checks
corepack pnpm run lint

# Build Windows installer (run after loading vcvars64.bat)
corepack pnpm run build:win
```

### Repository Structure

- `src/` — Electron main process, preload bridge, renderer (`src/renderer/src/components/coco-codex-shell/`), CLI, and shared logic
- `config/` — Build config, branding (`config/coco-branding.cjs`), TypeScript/lint rules, and compliance checks
- `native/` — Windows native helpers (terminal host, sidecar, notifications, CLI launcher, agent hook)
- `resources/` — App icons and bundled runtime assets
- `docs/` — Chinese README ([README.zh-CN.md](docs/readme/README.zh-CN.md)), style guide ([STYLEGUIDE.md](docs/STYLEGUIDE.md)), and fork notes
- `tests/` — Playwright E2E and visual verification scripts

## Acknowledgments & License

- Built on [Orca](https://github.com/stablyai/orca) and inspired by [T3 Code](https://github.com/pingdotgg/t3code).
- Animated agent avatars (`BotMark`) adapted from `agent-hud-open` (Apache-2.0); see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
- Contributing guidelines: [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md) · Security reports: [.github/SECURITY.md](.github/SECURITY.md).
- Released under the [MIT License](LICENSE).
