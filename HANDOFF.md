# Coco（Orca 魔改版）AI Agent 交接文档

> 状态更新于 2026-12-03。当前发布版本 **1.0.0**（基于上游 Orca 1.4.214），已推送私有仓库并发布 Release。

## 1. 项目概览与隔离红线

- **专属工作目录**：`D:\软件\coco`
- **远程仓库**：`coco = https://github.com/PAImouxing/Coco-Multi-Agent-Workbench.git`（私有，分支 `main`）
- **上游基线**：`https://github.com/stablyai/orca`（基线 commit `da74eeb8fa6`，上游 version `1.4.214`，MIT License；`upstream` 远程只读、`blob:none`）
- **品牌常量**（单一真相源）：`config/coco-branding.cjs` —— appId `com.coco.desktop`、productName `Coco`、协议 `coco://`
- **支持平台**：仅 Windows（macOS / Linux 打包链路与产物已移除；源码中跨平台分支保留未删）。
- **目录与数据隔离红线**：
  - 所有修改、构建与运行必须严格限制在 `D:\软件\coco` 内。
  - **严禁**修改本机已安装的正式版 Orca（`C:\Users\amd\AppData\Local\Programs\orca`）及其数据目录（`%APPDATA%\Orca`），也不要触碰其他项目。
  - 启动 Coco 时**必须**使用独立用户数据目录：`--user-data-dir="D:\软件\coco\.coco-dev-profile"`，否则会与运行中的正式版 Orca 冲突单例锁并串用数据。

## 2. 本机工具链与常用命令（含踩坑提示）

- **Node / 包管理器**：打包必须用 Node `v24.22.3`（`C:\Users\amd\AppData\Local\Programs\nodejs\node.exe`）；沙箱内置 Node `v22.23.2` 不满足 engines 要求。包管理器用 `corepack pnpm`（`pnpm@12.18.0`）。
- **Bun**：CLI 构建强制 Bun `1.4.4`，平台二进制已落到 `node_modules/bun/bin/` 与 `node_modules/@oven/bun-windows-x64/bin/`。
- **Rust 工具链**（本轮为原生 exe 编译新装）：rustup + `stable-x86_64-pc-windows-msvc`，rustc/cargo `1.100.1`，位于 `C:\Users\amd\.cargo\bin`；MSVC 链接器为 VS2022 Build Tools 14.44.35207，Windows SDK 10.0.26100.0。
- **Git 路径注意**：Git 位于 `C:\Program Files\Git\cmd\git.exe`，PowerShell 默认 `PATH` 不含它。运行构建或 git 命令前先加入：
  ```powershell
  $env:PATH = "C:\Program Files\Git\cmd;$env:PATH"
  ```
  否则 `electron.vite.config.ts` 读取 `git rev-parse HEAD` 会报 `spawnSync git ENOENT`。
- **常用命令**（在 `D:\软件\coco` 下执行）：
  - 全量类型检查：
    ```powershell
    node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs
    ```
  - 主进程 / Preload / 前端生产构建：
    ```powershell
    $env:PATH = "C:\Program Files\Git\cmd;$env:PATH"
    node config/scripts/desktop-build/execution/run-electron-vite-build.mjs
    ```
  - 重建原生模块：
    ```powershell
    $env:PYTHON = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
    $env:PATH = "$env:LOCALAPPDATA\Programs\Python\Python312;C:\Program Files\Git\cmd;$env:PATH"
    node config/scripts/native-build/node-addons/rebuild-native-deps.mjs
    ```
  - Windows 一键打包：复用 `D:\软件\豆包\下载\coco-icon\build-package.cmd`（CRLF + GBK 编码，日志走英文路径 `D:\coco-build.log`）；链路为 `build:win` = typecheck → desktop assets → ensure electron runtime → electron-builder `--win`。
  - 隔离启动：双击或运行 `D:\软件\coco\启动Coco.bat`。

## 3. 已完成改动（均已提交并推送 `coco/main`）

1. **产品身份改名 Coco**：appId `com.coco.desktop`、协议 `coco://`，安装/卸载目录与协议注册与正式版 Orca 隔离。
2. **标题栏与关于弹窗**：标题栏显示 Coco 名称与标识，关于弹窗含更新检查；构建身份集中到 `config/coco-branding.cjs`。
3. **图标替换为 Coco 签名单字标**：主图标（1024 PNG / 6 帧 ICO / 256 PNG）、`logo.svg`、托盘模板图（1x/2x）；提交 `e9eff457f54`。
4. **设置页移除「Orca 账户」**：移除左侧导航/搜索入口与右侧页面渲染；保留 `SettingsPaneId` 的 `'orca-account'` 类型定义以兼容既有跳转。
5. **清理「AI 提供商账户」并挂载新模块**：移除 OpenCode、OpenCode Go、Devin、MiniMax，挂载 `CustomAiProvidersSection`。
6. **新增「自定义 AI」全栈模块**：
   - 共享类型：`src/shared/agent-accounts/custom-ai-providers.ts`
   - 主进程 IPC 与本地存储：`src/main/ipc/accounts/custom-ai-providers.ts`，持久化 `custom-ai-providers.json`（独立配置下即 `.coco-dev-profile/custom-ai-providers.json`）；接入方式 `api-key` / `custom-header` / `none`；连通性探测主进程 Node `fetch`（10s 超时，先 `GET /models`，404/405 且填了测试模型名时回退 `POST /chat/completions`）。
   - IPC 注册：`src/main/ipc/register-core-handlers/register-core-handlers.ts`
   - Preload 桥接与类型：`src/preload/api/agent-accounts/custom-ai-providers-bridge.ts`、`src/preload/api-types.ts`、`src/preload/index.ts`（`window.api.customAiProviders`）
   - 前端组件：`src/renderer/src/components/settings/accounts/providers/CustomAiProvidersSection.tsx`
7. **文档与发布**：`CHANGELOG.md` / `CHANGELOG.zh-CN.md`（1.0.0）；主 README 与 8 份多语言 README 品牌化；LICENSE 追加 Coco 定制声明；tag `v1.0.0` 与 Release 已发布。
8. **仓库维护脚本**：`config/scripts/maintenance/`（README 品牌化与后处理脚本）；发布说明归档于 `docs/release-notes/1.0.0.md`。

## 4. 验证状态

### 已实测通过

- 5 个 tsconfig 全量类型检查 0 错误。
- `electron-vite` 生产构建通过（含 preload 沙箱校验）。
- Rust 原生 exe 编译通过：`orca-terminal-host`、`orca-cli-launcher`（orca / orca-administrator-restart）、`orca-agent-hook`；`node-pty`、`windows-process-tree` 复用预编译。
- `electron-builder --win` 打包退出码 0，四项打包校验（node-pty / daemon-entry / plugin-resources / serve-payload）OK。
- 安装包 `dist\coco-windows-setup.exe`（约 198.5MB）与 `dist\win-unpacked\Orca.exe`（约 238.5MB）生成；包内 4 个图标资源 MD5 与源一致；主程序与 launcher 内嵌图标提取目视确认为新签名。

### 尚未验证

- 真实外部 API Key / Base URL 的在线连通性未实测。
- 安装到本机后桌面 / 开始菜单快捷方式图标未实跑安装确认（包内资源与 exe 图标已验证，NSIS 取同一 ico）。

### 已知局限

- 16px 任务栏单字标与 22×14 托盘模板在小尺寸下笔画略细、略淡。
- `logo.svg` 内嵌位图而非矢量路径，超大尺寸边缘不如矢量平滑。
- `package.json` 的 `version` 仍为上游 `1.4.214`，尚未对齐到发布版本 `1.0.0`。
- exe 文件名保留上游 `Orca.exe / orca.exe` 命名（productName 已是 Coco）。

### 安全提醒

- 切勿在代码、文档或日志中硬编码或打印用户真实 API 密钥。

## 5. 后续衔接建议

- 若需把「自定义 AI」接入聊天窗口选模型与对话执行，可复用 `custom-ai-providers.json` 与 `CustomAiProviderConfig` 结构扩展运行时路由。
- 若对齐版本号：将 `package.json` 的 `version` 改为 `1.0.0` 并确认构建/更新读取处无硬编码上游版本。
- 视觉偏好：深色极简风；后续调整皮肤或布局时，左侧导航栏、会话栏、底部输入框与卡片保持同色系通透磨砂自然融色，避免生硬灰块割裂。

## 6. 平台剥离（仅 Windows）边界与遗留

> 目标：只交付 Windows 安装包；macOS / Linux 打包链路与产物清退。源码内跨平台运行时分支与带守卫的 tests 本轮保留未删。

### 6.1 已删（产物层 + 源码/脚本层）

**产物层（前一阶段）**

- **builder 配置** `config/electron-builder.config.cjs`：移除 `mac` / `linux` / `appImage` / `deb` / `rpm` / `dmg` target、`forceCodeSigning`、mac 专属 require、afterPack/beforePack 非 win32 分支与 mac 签名辅助函数；导出段仅剩 `win` / `nsis`。配置可被 `node require` 正常加载，全量 typecheck 0 错误。
- **package.json**：删除 12 条 mac/linux 入口脚本（`build:mac`、`build:mac:release`、`build:linux`、`test:linux-cli-contract`、6 条 `build:*-macos`、`verify:macos-entitlements`、`bench:macos-computer-helper-owner-loss`）。
- **resources 平台资源**：删除 `resources/darwin/`、`resources/linux/`、`resources/build/entitlements.mac.plist`、`resources/build/entitlements.computer-use.mac.plist`、`resources/build/icon.icns`；Windows 图标 `icon.ico` / `icon.png` 保留。

**源码/脚本层（本轮，已解除静态耦合后物理删除）**

- `config/scripts/desktop-distribution/macos/`、`config/scripts/desktop-distribution/linux/`
- `config/scripts/diagnostics/wayland/`、`config/scripts/macos/`（terminal-host-bundle）
- `config/scripts/native-build/macos/`、`config/scripts/performance/macos-computer-owner/`
- `native/`：`computer-use-macos`、`computer-use-linux`、`keyboard-layout-macos`、`macos-menu-dead-key`、`macos-shipit-scheduling`、`menu-bar-macos`、`notification-status-macos`、`process-footprint-macos`、`socket-owner-macos`

**静态耦合改造（删除前置，均 `node --check` 退出 0）**

- `ensure-native-runtime.mjs`、`run-electron-vite-build.mjs`：posix provider-exec 顶层静态 import 改为非 win32 分支内动态 `await import`。
- `dev-menu-bar.mjs`、`run-electron-vite-dev.mjs`：mac menu-bar / swift helper 顶层静态 import 改为 darwin 守卫分支内动态 `await import`；`prepareStandaloneDevMenuBar` 改为 async 并在调用方 await。
- `build-orcad-prebuilds.mjs`：`buildProviderExec` 改为按 slot 平台动态 import。
- `verify-packaged-daemon-entry.cjs`：mac terminal-host-bundle 的顶层 require 移入 mac 专用校验函数内（函数内 require，Windows 不解析路径）。

### 6.2 保留（被 Windows 通用链或 src 运行时代码耦合，强删会断链）

- **src 内** darwin/linux 运行时分支、带 `skipIf(!isMac/isLinux)` 守卫的 tests；`src/main/window/desktop-integration/app-icon.ts` 顶层静态 import 了 mac 图标资源（`icon-dev-mac.png`、`app-icons/orca-watercolor-mac.png` 等），这些资源文件因此一并保留。
- **native 通用/Windows 项目**：`journal-file-lock`、`orca-sidecar`、`orca-terminal-host`、`provider-exec`、`windows-cli-launcher`、`windows-agent-hook`、`windows-notifications`、`windows-registry`、`windows-security`、`computer-use-windows`。
- **被通用/orcad 链引用的 linux 脚本与源码**：`config/scripts/native-build/linux/build-wayland-clipboard.mjs`（导出 toolchain 镜像，被 `build-journal-file-lock.mjs`、`posix/build-provider-exec.mjs` 引用）、`verify-linux-glibc-floor.cjs`（被 orcad 预构建与 node-server 兼容范围引用）；`native-build/posix/*`；`native/wayland-clipboard`（保留脚本的源码输入）。
- **本地化文案表**：`locale-catalog/locale-macos-tcc-key-overrides.mjs`（被 locale 合并链静态 import，属多语言译名而非打包脚本）。

### 6.3 遗留与回归限制

1. **mac 图标变体未剥离**：`app-icon.ts` 的 `?asset` 静态资源 import 未做 Vite 条件化改造——本机无 mac 环境无法回归，误改会直接断 Windows 打包；约 1.07MB 图标变体暂留，作为已知遗留。
2. **posix/darwin 运行时路径未本地回归**：本机无 macOS / Linux 环境，上述保留分支只能在 Windows 侧保证不被误触发，无法在 mac/linux 打包或跑测试。
3. **上游同步冲突**：被物理删除的资源 / 脚本 / native 目录，后续从 `upstream` 拉取时会长期在这些路径产生合并冲突，需按本仓库取舍。
4. **未动的依赖清单**：`@electron/osx-sign` devDep、`optionalDependencies` 内 darwin/linux `@transcribe-cpp/*` 未清理（涉及 `pnpm-lock`，本轮未动）。
5. **其他已知遗留**：`package.json` version 仍上游 `1.4.214`，未对齐 `1.0.0`；16px/托盘小尺寸笔画偏淡；`logo.svg` 内嵌位图；exe 文件名仍 `Orca.exe/orca.exe`。
6. **打包资源未按平台裁剪**：`dist/win-unpacked/resources/ripgrep/` 仍收了 darwin/linux 四套二进制（约 19MB）；`orca-menu-barTemplate.png` / `@2x.png` 等 mac 菜单栏图标残留。这些不影响 Windows 运行，后续若要瘦身需改 builder 资源收集逻辑并在本机回归。

### 6.4 本轮出包实测（2026-12-03）

- `pnpm run typecheck`：5 个工程全部 `No type errors`，退出码 0。
- `pnpm run build:win`：退出码 0；产物 `dist/coco-windows-setup.exe`（206.1MB）、`dist/win-unpacked/Orca.exe`（238.5MB）。
- 打包内 verify 全部通过：`verify-packaged-main-chunks`、`verify-packaged-node-pty`（x64 ConPTY）、`verify-packaged-daemon-entry`、`verify-packaged-plugin-resources`、`verify-packaged-serve-payload`、`verify-built-skills-cli`。
- `orcad-template` 跳过为本轮预期行为（该版本不随包附带 orcad 模板）。
