# Security Policy

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, pull requests, or discussions.**

Report them privately via GitHub Security Advisories:
[**Security → Report a vulnerability**](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/security/advisories/new).

Please include:

- Affected component (desktop app, built-in browser, client proxy/network layer, agent launcher, MCP/skill installer, or installer/updater)
- Coco version (`v1.x.y`) and Windows version
- Minimal reproduction steps or proof of concept
- Expected security impact

## Scope

In scope:

- Credential, API key, or proxy secret leaks across Electron processes, logs, or exported diagnostic reports
- Path traversal or arbitrary file write in Skill/Plugin installation or project-memory synchronization
- IPC / preload privilege escalation or unsafe deep-link (`coco://`) handling
- Accidental tampering with non-Coco desktop profiles or upstream Orca directories

Out of scope:

- Vulnerabilities inside third-party CLI coding agents (Claude Code, Codex, Antigravity, etc.), Git, or user-installed MCP servers (please report those to their respective maintainers).

## Supported Versions

Security fixes land on `main` and ship in the next public Windows release at [PAImouxing/Coco-Releases](https://github.com/PAImouxing/Coco-Releases/releases).
