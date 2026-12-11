# Contributing to Coco

Thanks for your interest in contributing to **Coco**, a standalone Windows multi-agent coding workbench built on top of [Orca](https://github.com/stablyai/orca).

For security issues, please report privately via [`SECURITY.md`](./SECURITY.md) instead of opening a public issue.

## Core Principles

- **Clean Windows Release Perspective**: Every default, layout, path, and setup flow must work cleanly on a fresh Windows 10/11 (x64) machine without relying on machine-specific state.
- **2026 Provider ToS Compliance**: Never extract, proxy, or spoof consumer subscription OAuth tokens or cookies. Subscription agents must launch the unmodified official CLI locally; scheduled automations must use official API keys; web-only agents run interactively in the built-in browser.
- **Strict Isolation**: Never touch upstream Orca install paths (`%LOCALAPPDATA%\Programs\orca`) or data paths (`%APPDATA%\Orca`). Always run dev instances with `--user-data-dir=".coco-dev-profile"` and `ORCA_BACKGROUND_LAUNCH=1`.
- **No Real-Agent Automated Tests**: Automated test suites must use Vitest/mocks and read-only checks — never send automated prompts to real paid/subscribed AI agents.

## Local Setup (Windows x64)

Prerequisites:

- **Windows 10/11 (x64)**
- **Node.js 24.x** + **pnpm** (via Corepack)
- **Visual Studio 2022 Build Tools** (Desktop development with C++) & **Python 3.12**

```powershell
corepack pnpm install
corepack pnpm run typecheck
```

## Checks Before Opening a PR

```powershell
# TypeScript checks
node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs

# Design system & lint checks on changed files
.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json src/renderer

# Targeted Vitest suite (low memory footprint)
npx vitest run --maxWorkers=1 -c config/vitest.config.ts src/renderer/src/components/coco-codex-shell/

# Compliance & README link guards
node config/scripts/compliance/coco-compliance-check.mjs
node config/scripts/static-analysis/repository-layout/check-readme-local-links.mjs
```

## Releases

Public Windows installers (`coco-windows-setup.exe`) and auto-update metadata (`latest.yml`) are published at [PAImouxing/Coco-Releases](https://github.com/PAImouxing/Coco-Releases/releases).
