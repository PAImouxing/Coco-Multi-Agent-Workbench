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
  <a href="https://github.com/PAImouxing/Coco-Releases/releases"><ins>Download Windows Installer</ins></a>
</h3>

<p align="center">
  <a href="#core-features">Core Features</a> · <a href="#changelog">Changelog</a> · <a href="CHANGELOG.md">Full Changelog</a> · <a href="https://github.com/PAImouxing/Coco-Releases/releases">Releases</a>
</p>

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

1. Download `coco-windows-setup.exe` from the [Releases](https://github.com/PAImouxing/Coco-Releases/releases) page.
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

## Changelog

### v1.1.8

- **6 Built-in Official Animated Video Theme Presets (3 Light + 3 Dark, Offline Ready Out-of-the-Box)**: Bundled 6 curated 1080p looping live-wallpaper & boot videos (`Asuka`, `Miku`, `Isekai`, `Lucy`, `Madoka`, `Sora`; ~33 MB total) with matching translucent frosted-glass tokens across all 3 columns and composer input.
- **Dual-Track Boot Experience & Energy Curtain Transition**: Plays the active theme's built-in boot video once per app launch with a 0.8s accent energy-curtain dissolve into the live-wallpaper workbench, instant skip (`Esc`/`Space`/`Enter`/click), 6s/20s stall guards, optional aurora data rain, and `0fps` auto-pause when hidden.

### v1.1.4

- Replaced the 6 legacy appearance presets with **9 anime/mecha character workbench themes** (each with Light & Dark palettes, gradient sidebar, hazard stripes, and scan beam): **Rei · Unit-00** (default), **Hatsune Miku · 01**, **Asuka · Unit-02**, **EVA-01**, **Frieren**, **Zero Two**, **Rem**, **Lucy (Night City)**, and **Gojo (Infinite Void)**.
- Added per-character translucent **SVG lineart backdrops** and a non-blocking **boot sync ceremony** with tailored bilingual cues, sync ring, Web Speech character voices, 9 Web Audio synth recipes, and instant `Esc` skip.
- Added per-character local custom asset imports (lineart image, pilot avatar, and custom boot WAV/MP3 audio) in Settings → Appearance.

### v1.1.3

- **Model & Reasoning Effort Pickers Across All Group Flows**: Added live-discovered model and reasoning-effort (`effort`) selectors beside every agent picker (Create Group custom members & preset roles, Group Settings core roles & employee editor), automatically clearing stale model/effort on agent switch and forwarding `launch: { model, options: { effort } }` (or `null` when reset) to native multi-Bot group chats.
- **Allow Deleting the Last Group**: Removed the minimum-one-group lock so all groups can be deleted cleanly without auto-respawning a default group, paired with a clean empty state and quick-create prompt.

### v1.1.2

- **UI Renamed to "Groups"**: Unified "Multi-Model Team" labels across the sidebar, creation dialog, group settings, and managed `Bots` context menus into concise **"Groups" (群组)** while keeping all storage keys 100% backward compatible.
- **Custom Members & Preset Templates in Create Group Dialog**: Upgraded the Create Group dialog with dual modes — **"Custom Members"** (add/remove arbitrary 1/2/N members with custom name, role, model, and read-only/writable toggle, mapping the first writable member as commander) and **"From Preset Template"** (three-model and two-model presets).

### v1.1.1

- **Chat-First Multi-Model Team Sidebar**: Left-clicking any Multi-Model Team group in the sidebar now fast-opens its native multi-Bot group chat directly (auto-syncing on first open, falling back to group settings with a clear error when unsupported models are present, with an in-flight lock to prevent duplicate rooms). Right-clicking opens a native context menu (**Enter Group Chat / Group Details & Settings… / Single-Session Launch / Delete Group**), and managed groups in the `Bots` list also expose a direct **Team Group Settings…** menu item.
- **Skill Installer Frontmatter Guard**: Both marketplace remote installs and local skill writes now validate YAML frontmatter (`name` + `description`) via `declaredSkillMetadata` before touching disk, preventing malformed `SKILL.md` files from breaking host skill loaders.

### v1.1.0

- **Real Multi-Bot Group Chat (Native `BotGroup` Bridge)**: One-click materialization and incremental sync of Multi-Model Team groups and Bot employees into native Coco `Bot` / `BotGroup` rooms with `@mentions`, hand-off loop guards, approval dock, and selectable reply modes (`Commander-led` default / `Mentions only` / `All`), plus safe managed-resource cleanup on group deletion.
- **One-Click Single-Session Launch**: Auto-syncs dirty group skills, matches or mounts the bound project directory (Windows path-normalized), and opens the commander agent with the group launch prompt prefilled as a draft.
- **Built-In Environment Health & Self-Heal Center**: Parallel checks for Git/toolchain/disk/CLI login, 5s GitHub & proxy connectivity probe, legacy global `coco-multi-model-team` conflict scan, one-click fixes, and auto-sanitized diagnostic report export.
- **Team-Group Token Breakdown & Context Pressure Alerts**: Aggregates local token usage by Multi-Model Team group/project in the right sidebar, and surfaces passive `>= 75%` / `>= 90%` context pressure badges with one-click `/compact` copy.

### v1.0.10

- **Isolated Multi-Group "Multi-Model Team" Workbench**: Upgraded the left-sidebar entry into a collapsible `多模型协同 >` group aligned with `Bots >`. Creating a group automatically provisions the group, 3 starter Bot employees (Coordinator, read-only Advisor, Executor/Reviewer), and an isolated memory store (`BASELINE.md` / `STATE_LOG.md` with inline editing, never overwriting existing files). Includes 8 configurable team rules, custom behavior rules, native Coco Bot pull-in, one-click launch prompt copy, and sanitized JSON template export/import (losslessly migrating legacy single-team presets).
- **Anti-Confusion & Zero-Pollution Hardening**:
  - **Project-Scoped Skill Isolation & Git Exclude**: Skills for project-bound groups write strictly inside the project's `.agents/skills` and provider workspace roots (zero global bleed) and automatically append idempotent `.git/info/exclude` entries so `git status` stays clean; added one-click cleanup for legacy global `coco-multi-model-team`.
  - **Core-Role Sync, Stale Skill Purge & Shared-Project Memory Isolation**: Two-way sync between core 3 roles and owned starter employees prevents contradictory `SKILL.md` specs; switching agents/projects purges stale skill directories; multiple groups sharing one project automatically isolate memory under `.project-memory/groups/<groupId>/`.
  - **UX Guardrails**: Accurate project-scoped sync indicators, unsynced dirty-state badge, inline two-step delete confirmations, grouped employee catalog (group-owned vs shared), and smart default template selection based on locally detected agents.
- **Audit Blindspot Fixes**: Skill Marketplace now syncs to all locally installed provider skill roots without creating folders for absent agents; context guardrail toggles verify known `session_id`s in `context.db` to avoid orphan keys; added Chrome 127+ `v20` encryption guidance, MCP restart/new-chat notes, and non-Coco host fallback instructions.

### v1.0.9

- **Live `agy-dart` Guardrail Toggles (Two-Way SQLite Sync)**: Upgraded **CLI Filter** and **Read Dedup** in the right-sidebar **Context** tab from read-only badges into live toggle buttons backed by `~/.agy-dart/context.db`'s `meta` table (supporting per-session and global scopes, `PRAGMA busy_timeout`, and explicit `config.json` hard-disable detection) so Coco and `agy-dart` stay synchronized in real time.
- **Standalone "Multi-Model Team" Preset Module**: Added a dedicated left-sidebar entry anchored directly above `Bots` with golden/dual presets, custom Coordinator / Advisor / Executor role pickers (auto-detecting installed local agents), 4 workflow strategy toggles, and one-click skill sync to `~/.agents/skills` plus every selected agent's native skill directory with Coco `orchestration` contracts.
- **Complete Visible Branding Cleanup & Locale Fixes**: Replaced the landing screen `ORCA` headline with `COCO` across all 11 locales, removed hardcoded `Orca` strings from Windows tray tooltips, main window default title, minimize-to-tray notifications, push alerts, and main-process fallbacks, cleaned 39 leaked entries in `de.json`/`ko.json`, and fixed two `zh.json` `orca.yaml` typos.

### v1.0.8

- **Left-Sidebar Plugin Marketplace & GitHub Skill Marketplace**: Added two top-level sidebar entries above `Bots` opening a full-screen dual marketplace with category chips, search, installed filtering, and responsive 3-column cards.
  - **Plugin Marketplace**: Curated 22 official/high-star open-source MCP servers (Feishu, DingTalk, Notion, Slack, Linear, GitHub, Context7, Playwright, Chrome DevTools, PostgreSQL, Supabase, Cloudflare, Figma, etc.) that write directly into Coco's native MCP configuration (one-click connect for zero-config servers, lightweight credential modal for token-based servers).
  - **Skill Marketplace**: Curated 22 high-star open-source Agent Skills from `obra/superpowers` and `anthropics/skills` (Engineering, Debugging & Testing, Office Documents `docx/pdf/pptx/xlsx`, Frontend & Design, Planning, Workflow) with real `SKILL.md` installation to `~/.agents/skills`, proxy-aware GitHub fetching, inline source preview, and one-click uninstall.
- **Custom Chrome / Chromium User-Data Directories & Multi-Account Labels**: Added custom Chromium `User Data` directory management under **Settings → Browser → Session & cookies** (supporting portable / `--user-data-dir` Chrome instances with automatic parent root resolution and Windows DPAPI decryption), plus email-annotated profile labels and multi-Google-account profile switching guidance.
- **Settings Streamlining & De-duplication**:
  - Made **Installed** and **Available** agent catalog groups collapsible in **Settings → Agents** with persisted preferences (defaulting Available to collapsed while preserving unsaved drafts).
  - Removed the **Cloud VM** module from **Settings → Experimental** and force-disabled legacy persisted flags.
  - Deduplicated **Settings → Advanced → Network** by removing repeated proxy fields, keeping only **Node.js download mirror** with a quick jump button to **Settings → General → Coco Client Network**.

### v1.0.7

- **Left/Right Swipe-to-Dismiss Bubbles**: Both live notification bubbles and session history bubble cards in the right sidebar now support smooth pointer-following left/right swipe-to-dismiss with vertical-scroll direction locking and flick velocity thresholds.
- **Safe Hide & One-Click Restore**: Swiping away a session history card safely hides it from the list (persisted locally without deleting session files), with an inline "Restore All" banner whenever cards are hidden.

### v1.0.6

- **Right-Sidebar Apple Notification Bubble Stack & One-Click Approval**: Added an Apple Notification Center style stacked bubble dock inside the right-sidebar **Agent Session History** panel (auto-stacks multiple live items with one-click expand/collapse, zero overlay over the main chat). Live permission requests pin to the top with one-click **Allow / Deny** directly inside the bubble for structured chats (Antigravity, Claude, Codex), and one-click jump-to-focus for terminal CLI agents.
- **Bubble-Styled Session History Cards**: Upgraded right-sidebar session history rows into rounded cards aligned with Coco's design-system tokens and `SecuritySurface` protection, highlighting live permission-waiting sessions with a quick jump pill.

### v1.0.5

- **UI De-duplication**: Removed the duplicate "Check for updates" row from the top-left `Coco` about popover (retained version number and credits; update checks remain in Settings and the bottom-left menu).
- **Bilingual Changelog**: Added versioned Changelog sections to both English/Chinese READMEs and a root `CHANGELOG.md`.

### v1.0.4

- **Coco Client Network & Egress IP Verification**: Added a dedicated **Coco Client Network** section at the top of **Settings → General** (above Tabs). Supports locking an exclusive proxy (`http://`, `https://`, `socks5://` with OS-encrypted credentials) across Electron networking, built-in browser, auto-updater, and all agent/terminal child processes (Antigravity, Claude Code, Codex) so exit IPs stay consistent.
- **One-Click Proxy Connectivity & Egress IP Test**: Added an isolated ephemeral-session probe button to verify proxy reachability, real egress IP, and latency in milliseconds without disrupting active sessions.

### v1.0.3

- **Per-Conversation Context Isolation (`Current | Global` Toggle)**: Added a `Current | Global` toggle to the right-sidebar **Context** tab (defaults to `Current`). Strictly filters context overview and `agy-dart` SQLite savings (`events`, `ghost_interceptions`, `chunks`, `sources`) by the active Coco chat tab's `session_id`, preventing other clients' sessions from bleeding in. Switch to `Global` anytime for machine-wide totals and 5-hour background safety monitoring.
- **Cleaner Built-In Browser New Tab**: Renamed `web-index.html` title to `Coco Web` and filtered out `Coco.exe` / `Orca.exe` internal pairing ports (`6768` / `6770`) from the workspace dev-server discovery list.

### v1.0.2

- **Frameless Bottom-Right Update Card & Full-State Minimize**: Removed the legacy dark modal backdrop around the update notice; softened card borders with subtle elevation. Added a top-right minimize (`—`) button and `Esc`-to-minimize across all update states (including newly available updates) with one-click restore from the bottom status bar pill.
- **Brand Copy Cleanup**: Replaced remaining upstream `Orca` strings in update cards and status-bar update notices with `Coco`.

### v1.0.1

- **Live Polling & Accurate Context Reporting**: Added 45-second silent polling (only when expanded and visible) plus instant window-focus refresh for the Quota & Context dock; distinguished unreported-token sessions (`Pending · N messages`) and prioritized active token-bearing sessions over freshly created empty 0-token sessions.
- **Reliable Every-Launch Update Reminder**: Ensured the bottom-right update card reliably re-surfaces on every launch until upgraded to the latest version.

### v1.0.0

- **Initial Public Release**: Standalone isolated Windows desktop workbench (`%LOCALAPPDATA%\Programs\coco`, `%APPDATA%\Coco`, `com.coco.desktop`) with independent public auto-updater ([PAImouxing/Coco-Releases](https://github.com/PAImouxing/Coco-Releases)).
- **Always-On Responsive Quota & Context Dock**: Docked above the right-sidebar Files / Agent Session History tabs with collapse toggle, draggable height splitter, ToS-compliant quota tracking, `ccusage`-inspired offline 7-day token charts, prompt cache TTL countdown, one-click handoff brief copy, and read-only `agy-dart` diagnostics integration.

---

## Acknowledgments & License

- Built on top of [Orca](https://github.com/stablyai/orca) and inspired by [T3 Code](https://github.com/pingdotgg/t3code).
- Offline token-usage dashboard design inspired by [ccusage](https://github.com/ryoppippi/ccusage).
- Released under the [MIT License](LICENSE). Upstream copyright remains with the original authors.
