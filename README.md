<h1 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench"><img src="resources/build/icon.png" alt="Coco" width="64" valign="middle" /></a> Coco
</h1>

<p align="center">
  <a href="https://github.com/PAImouxing/Coco-Releases/releases/latest"><img src="https://img.shields.io/badge/release-v1.2.27-2563EB?style=flat" alt="Latest Release: v1.2.27" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%20x64-4493F8?style=flat" alt="Platform: Windows x64" />
  <img src="https://img.shields.io/badge/ToS--Compliant-2026%20Policy-10B981?style=flat" alt="2026 ToS-Compliant" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-08C?style=flat" alt="License: MIT" /></a>
</p>

<p align="center">
  <sub><strong>English</strong> · <a href="docs/readme/README.zh-CN.md">简体中文</a></sub>
</p>

<h2 align="center">A clean, standalone multi-agent coding workbench for Windows.</h2>

<p align="center">
  <strong>Coco</strong> is a Windows-first desktop workbench built on top of
  <a href="https://github.com/stablyai/orca">Orca</a> and inspired by
  <a href="https://github.com/pingdotgg/t3code">T3 Code</a>.
  Bring your own authenticated CLI coding agents (Claude Code, Codex, Antigravity, and more),
  orchestrate parallel Git worktrees and multi-Bot group workflows, manage skills &amp; MCP servers,
  and monitor quotas and context pressure — all inside a fast, isolated, ToS-compliant Windows client.
</p>

<h3 align="center">
  <a href="https://github.com/PAImouxing/Coco-Releases/releases/latest"><ins>Download Windows Installer (v1.2.27)</ins></a>
</h3>

<p align="center">
  <a href="#core-features">Core Features</a> ·
  <a href="#supported-agents">Supported Agents</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#local-development">Local Development</a> ·
  <a href="#recent-highlights">Recent Highlights</a> ·
  <a href="CHANGELOG.md">Full Changelog</a>
</p>

---

## Core Features

| Feature                                     | What Coco Gives You                                                                                                                                                                                                                                                         |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Clean Light & Dark Workbench (Coco v2)**  | Focused 3-zone desktop shell (`52px` rail, resizable sidebar, frameless edge-to-edge canvas) with Light / Dark / System themes, native Windows 5-step onboarding, and a streamlined 5-section inline Settings center.                                                       |
| **Parallel Git Worktrees & Native Tools**   | Spin up isolated Git worktrees for parallel tasks and toggle native **Diff Review**, real **PTY Terminal** (PowerShell / Git Bash / verified WSL), and **Built-in Browser Preview** on demand.                                                                              |
| **Multi-Bot Group Collaboration**           | Organize tree-structured Bot teams with native multi-Bot group chats, per-member role/model/reasoning-effort overrides, read-only/writable guardrails, and project-scoped memory (`.project-memory/`).                                                                      |
| **Customization Center (Skills & Plugins)** | Dual-source Agent Skills discovery (local + host-managed) with full-bundle installation (`SKILL.md`, `scripts/`, `references/`), curated open-source MCP Plugin & Skill marketplaces, `/` command completion, and 134 built-in `DESIGN.md` references.                      |
| **Strict 2026 ToS Compliance & Telemetry**  | Zero consumer OAuth token/cookie extraction or spoofing. Subscription agents launch the unmodified official CLI locally; scheduled automations enforce official API keys; passive quota & offline token/context metrics stay transparent and auditable.                     |
| **Dedicated Client Proxy & Health Center**  | Lock a unified client proxy (`http://`, `https://`, `socks5://` with OS-encrypted credentials) across Electron, built-in browser, auto-updater, and spawned agent terminals with live egress IP verification, plus an integrated **Environment Health & Self-Heal Center**. |
| **Fast, Lightweight & Fully Isolated**      | Lazy-loaded views, automatic idle worker reclamation, dedicated install path (`%LOCALAPPDATA%\Programs\coco`), identity (`com.coco.desktop`), user data (`%APPDATA%\Coco`), and default workspace (`%USERPROFILE%\coco\workspaces`) — zero collision with upstream Orca.    |

---

## Supported Agents

Works with **any CLI coding agent** installed on Windows, plus built-in browser access for web-only assistants:

<p>
  <a href="https://docs.anthropic.com/claude/docs/claude-code"><kbd>Claude Code</kbd></a> &nbsp;
  <a href="https://github.com/openai/codex"><kbd>Codex</kbd></a> &nbsp;
  <a href="https://antigravity.google/docs/getting-started?tab=cli"><kbd>Antigravity</kbd></a> &nbsp;
  <kbd>Gemini Web (Built-in Browser)</kbd> &nbsp;
  <a href="https://cursor.com/cli"><kbd>Cursor CLI</kbd></a> &nbsp;
  <a href="https://opencode.ai/docs/cli/"><kbd>OpenCode</kbd></a> &nbsp;
  <a href="https://docs.cline.bot/cline-cli/overview"><kbd>Cline</kbd></a> &nbsp;
  <a href="https://github.com/QwenLM/qwen-code"><kbd>Qwen Code</kbd></a> &nbsp;
  <a href="https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli"><kbd>GitHub Copilot CLI</kbd></a> &nbsp;
  <kbd>+ Custom CLI Agents</kbd>
</p>

---

## Installation

All official Windows installers and auto-update manifests (`latest.yml`) are published at **[PAImouxing/Coco-Releases](https://github.com/PAImouxing/Coco-Releases/releases)**.

### Windows (x64)

1. Download `coco-windows-setup.exe` from the [Latest Release](https://github.com/PAImouxing/Coco-Releases/releases/latest).
2. Run the installer (or pass `/S` for silent overwrite upgrade).
3. Defaults on a clean Windows machine:
   - **App binary**: `%LOCALAPPDATA%\Programs\coco\Coco.exe`
   - **User data**: `%APPDATA%\Coco`
   - **Default workspaces**: `%USERPROFILE%\coco\workspaces`

---

## Local Development

### Prerequisites

- **Windows 10/11 (x64)**
- **Node.js `24.x`** + **pnpm** (via Corepack)
- **Visual Studio 2022 Build Tools** (Desktop development with C++) & **Python 3.12**

### Common Commands

```powershell
# Install dependencies
corepack pnpm install

# Type-check all workspace TypeScript projects
node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs

# Run design-system lint on renderer changes
.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json src/renderer

# Run targeted Coco shell & automation guard unit tests (low memory footprint)
npx vitest run --maxWorkers=1 -c config/vitest.config.ts src/renderer/src/components/coco-codex-shell/ src/shared/automations/coco-automation-guard.test.ts

# Run Coco read-only compliance & README link checks
node config/scripts/compliance/coco-compliance-check.mjs
node config/scripts/static-analysis/repository-layout/check-readme-local-links.mjs
```

> **Development Isolation**: Always launch development builds with `--user-data-dir=".coco-dev-profile"` and `ORCA_BACKGROUND_LAUNCH=1` (or use `启动Coco.bat`) so dev state never touches installed Coco or upstream Orca profiles.

### Repository Layout

- `src/` — Electron main process, preload bridge, renderer UI (`src/renderer/src/components/coco-codex-shell/`), CLI, and shared contracts
- `config/` — Electron Forge/Builder packaging, branding SSOT (`config/coco-branding.cjs`), TypeScript configs, lint rules, and compliance scripts
- `native/` — Windows native helpers and addons (notifications, registry, security, terminal host, sidecar, CLI launcher, agent hook)
- `resources/` — App icons, bundled skills/plugins, and runtime assets
- `docs/` — Chinese README ([README.zh-CN.md](docs/readme/README.zh-CN.md)), design style guide ([STYLEGUIDE.md](docs/STYLEGUIDE.md)), and fork notes
- `tests/` — Playwright E2E and runtime verification tools

---

## Recent Highlights

- **v1.2.27** — Migrated Coco back to the native Orca `AppWorkspaceShell` + full-width `StatusBar` and unified all styling/metro timelines onto `main.css` dynamic light/dark semantic tokens; added one-click **Simple Mode (default) ↔ Pro Mode** switching with cross-window sync, fused Coco Collaboration Hub / Unified Task Center / native Automations (2026 read-only API Key guard), and resolved all P0 audit findings (Bot pipeline cold-start loading, metro timeline dark tokens, task deep-links & precise read-only return, module-level room sync dedupe).
- **v1.2.26** — Rebuilt the Collaboration triad (`Multi-Model Collaboration | Bot Teams | Scheduled Tasks`) with an Orca-inspired warm paper sidebar, full-width create buttons, 28px two-line member drawer rows, right-click delete menus, 26px bottom status bar, built-in plain-language protocol (`COCO_PLAIN_HUMAN_TONE_PROTOCOL`), 90-degree rounded metro timeline arcs, and double-confirmation for irreversible discard actions.
- **v1.2.25** — Completed Phase 3 Task Center timeline encapsulation: replaced dead `'connector'` dialect with `'task-audit'` and added `buildTaskAuditTimelineGraph` with cross-node dashed `broken` stale-verification arcs (`×` + `已过期` pill) while preserving stub compatibility; embedded the permanent 2-Tab `因果轨 | 来源详情` shell in `CocoTaskCenterView` with zero-write in-memory read-only source navigation, honest degradation when source sessions are missing, and secondary-redacted Markdown audit export (`buildTaskRedactedAuditMarkdown`).
- **v1.2.24** — Shipped the unified permanent resizable right-side timeline shell (`CocoTimelineInspectorShell`) across all three collaboration surfaces: persisted real turn timings/cancellations/retries in Group Chat (`BotGroupTurnSchema`), simplified highlight & badge polish, added pure timeline graph builders for Bot Pipelines (8 states + gate retry loop, 2-Tab `Timeline | Delivery`) and Automations (9-state single-rail + run cards + linked session jumps, 2-Tab `Runs | Guard`), and introduced a zero-plaintext main-process official API key probe (`customApiTokens:inspectScheduledKey`).
- **v1.2.23** — Pruned 15 unreachable legacy-shell & dead-modal branches across 4 renderer entry points, cutting renderer bundle output by **376 JS chunks (-20.7%) and 5.67 MB (-10.4%)**; unified pipeline parent-session env scrubbing (26 keys with Windows case normalization), shared bounded Windows output decoding, dynamic ACP version reporting, and end-to-end `clampPipelineTimeout` guardrails (10–900s agent / 10–600s shell / `NaN` fallback), plus automated bilingual README version checks.
- **v1.2.22** — Eliminated all 155 main-process synchronous FS calls across 21 files via `coco-async-file-io` (per-path serialized write queue, atomic temp-file swaps, and Windows `EPERM`/`EBUSY` backoff), bound local dev servers to `127.0.0.1`, deepened the Task Center state machine & lightweight async index, moved quota refresh to visibility-aware intervals, and unified pipeline executors under `@orca/process-host`.
- **v1.2.21** — Shipped native TypeScript ACP execution (`pipeline-acp-executor`) with a 14-CLI dynamic registry, CLI guardrails (env scrubbing, recursion guard, and read-only workspace fingerprint mutation checks), and single-chat Cross-Model Review with three modes (`Manual` / `Smart Escort` / `Full Auto`), deterministic 0-token triggers, and single-round auto-fix circuit breakers.
- **v1.2.20** — Added `coco-upstream-popup-policy` to suppress 12 categories of unrequested upstream promotional modals and nudges in the Coco shell while preserving Coco onboarding, Coco-Releases update cards, window-close confirmations, and user-initiated dialogs.
- **v1.2.18–v1.2.19** — Upgraded Multi-Bot group rooms into an inline command center with 3-round `@` circuit breaking and commander takeover, launched stateless mechanical Bot Team Pipelines with mandatory `git-worktree` / `snapshot-sandbox` isolation and human diff approval, added DPAPI-encrypted custom API token storage, and closed remaining automation ToS guardrails.
- **v1.2.17** — Kept structured chats (Antigravity / Claude Code / Codex) inline inside the Coco canvas with a single unified composer (follow-up, stop, live option sync, and live context readout) instead of jumping to a nested tab workbench; upgraded the shared quota popover to dual `Quota | Context & Stats` tabs with a persistent bottom-bar context entry, itemized breakdown, one-click `/compact`, and default Claude Code `ENABLE_TOOL_SEARCH=auto` deferred MCP loading.
- **v1.2.16** — Unified clickable `5h / Weekly` quota pill with full model-pool breakdown & reset countdowns, wired offline Claude/Codex cache stats while hiding empty-history noise, fixed 8 remaining dark-mode contrast gaps, stabilized sidebar agent readiness badges, removed 8/10-item silent truncations, and pruned upstream repository clutter with a dedicated `Coco Verify` CI.
- **v1.2.15** — Completed clean Windows onboarding sync (`defaultTuiAgent` / default surface wired into Coco v2), Light/Dark semantic color & scrollbar parity, dual entry points for the Environment Health Center, default workspace path migration to `%USERPROFILE%\coco\workspaces`, and repository compliance guards.
- **v1.2.11–v1.2.14** — Shipped the refined Coco v2 workbench shell, 3-entry left rail + bottom scheduled-task control bar, tree-based Multi-Bot collaboration with role presets & right configuration drawer, split Customization Center (`Skills` / `Plugins & Themes`) with dual-source skill discovery, and loudness-normalized notification audio.
- **v1.2.6** — Full-stack slimming & performance overhaul: cut Windows installer size by **53.7%** (`331 MB → 153 MB`), nearly halved cold startup time (`-47.6%`), and added desktop-standard multi-select & batch archive/delete in the sidebar.
- **v1.2.0–v1.2.5** — Introduced the clean Coco v2 workbench shell, real native backend wiring (structured chat, multi-Bot teams, RRULE automations with 2026 API-key enforcement), streamlined 5-section inline Settings, resizable sidebar, and hover capsule scrollbars.

See [CHANGELOG.md](CHANGELOG.md) for the complete version-by-version history.

---

## Contributing, Security & License

- **Contributing**: See [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md) and [DESIGN.md](DESIGN.md).
- **Security**: Report vulnerabilities privately via [.github/SECURITY.md](.github/SECURITY.md).
- **Acknowledgments**: Built on top of [Orca](https://github.com/stablyai/orca), inspired by [T3 Code](https://github.com/pingdotgg/t3code), with offline token analytics inspired by [ccusage](https://github.com/ryoppippi/ccusage).
- **License**: Released under the [MIT License](LICENSE). Upstream copyright remains with the original authors.
