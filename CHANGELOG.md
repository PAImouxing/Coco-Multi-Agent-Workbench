# Changelog

All notable changes to **Coco** are documented in this file.

Coco is a customized product built on top of the upstream
[Orca](https://github.com/stablyai/orca) codebase. This changelog records only
Coco-specific changes; upstream Orca changes are tracked in the Orca repository.

The format is based on [Keep a Changelog](https://keepachangelog.com/), and this
project adheres to [Semantic Versioning](https://semver.org/).

- [中文版本](./CHANGELOG.zh-CN.md)

## [1.0.0] - 2026-12-03

**Based on upstream Orca 1.4.214.** First Coco-branded independent release.

### Added

- **Custom AI providers** — add and configure custom AI providers in the
  Settings accounts pane: dedicated providers section, main-process provider
  store, preload bridge, and i18n strings.
- **About popover** — the titlebar shows the Coco identity and opens an About
  popover that includes an update check.
- **Centralized brand identity** — `config/coco-branding.cjs` is the single
  source of truth for appId, productName, and protocol scheme, so upstream
  edits to the same keys do not require manual conflict resolution.
- **Dev launcher** — `启动Coco.bat` starts Coco with an isolated development
  profile.

### Changed

- **Rebranded product identity to Coco** — appId `com.coco.desktop`, protocol
  scheme `coco://`, with install/uninstall directories and protocol
  registration isolated from the stock Orca installation.
- **Titlebar** displays the Coco name and mark instead of the Orca wordmark.
- **Replaced the desktop icon set** with the Coco signature monogram: primary
  icon (1024px PNG, 6-size ICO, 256px PNG), `logo.svg`, and menu-bar/tray
  template icons (1x / 2x).
- **Settings** removed the Orca account entry.

### Fixed

- **Isolated the launcher development profile** so Coco dev data does not share
  or overwrite the stock Orca profile.
- **Repaired Windows batch-script encoding** (CRLF line endings / GBK code
  page) that broke the packaging launcher.

### Known limitations

- The macOS `icon.icns` still carries the upstream Orca mark and must be
  regenerated on a machine with Xcode.
- The 16px task-bar monogram and the 22×14 tray template are slightly thin/faint
  at small sizes.
- `logo.svg` embeds a bitmap rather than vector paths, so it does not scale as
  cleanly at very large sizes.

[1.0.0]: https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases
