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

## 7. 设置页板块裁剪（2026-12-03，仅 Windows）

### 7.1 已移除的三个设置板块

1. **移动端 Beta 板块（Mobile）**：移除导航条目 `mobile`、`renderMobileSettingsSection`、页面组装调用、`MobileSettingsPane` 引用；删除未配对设备通知 toast 订阅及其 "Open Mobile Settings" 跳转按钮；导航目标类型联合删除 `'mobile'`。
2. **远程 Orca 服务器板块（servers / RuntimeEnvironmentsPane）整板移除**：移除导航条目 `servers`、`renderServersSettingsSection`、组装调用、`RuntimeEnvironmentsPane` / `RuntimeServersPageProvider` 引用；删除远端服务器添加 intent `add-remote-orca-server` 及信号状态 `remoteServerAddIntentSignal` / `setRemoteServerAddIntentSignal`；类型联合删除 `'servers'` 与该 intent。
3. **实验性「宠物」开关行**：移除 `ExperimentalPane` 内宠物开关块与 `experimental-search.ts` 的 `pet` 搜索条目；同时移除状态栏宠物菜单里指向该设置行的 "Pet settings…" 入口项。

### 7.2 内部跳转改向（10 处）

- **改落 SSH 面板（`pane:'ssh'`，3 处）**：`SshStatusSegment`（2 处）、`SshManagedHostRemoveDialog`。
- **回退 General（`pane:'general'`，7 处）**：`automation-host-recovery`、`manage-settings-navigation`、`ProviderHostScopeControl`、`SessionHistoryServerRow`、`HostRemoveDialogSurface`、`HostSectionHeaderMenuBody`（runtime 分支）、`TerminalPaneRecoveryPortals`。这些原指向已删的 servers 面板并带 `sectionId` 深锚点，面板删除后锚点失效，统一回退设置主页。

### 7.3 保留边界（勿误删）

- ~~手机模拟器板块（mobile-emulator）独立保留~~：**已于第 8 节移除**。
- **手机配对本体保留**：`components/mobile/MobilePage`、`settings/mobile/MobilePane`、pairing 子组件、main 进程 mobile IPC / relay / device registry；边栏手机按钮开关（外观板块 `AppearanceWindowSidebarSection` 与主菜单 `register-app-menu.ts`）保留，`showMobileButton` 默认 false。
- **runtime-environments 目录混杂活代码，不可整目录删**：`catalog/use-runtime-environment-catalog.ts` 仍被存活的会话历史面板 `SessionHistorySettingsPane` 复用；`updates/RemoteServerUpdateDialog` 仍被状态条服务器更新提醒 `openUpdate('servers')` 打开；`managed-servers`、`wsl`、`ephemeral-vms` 区块与图3 保留的云虚拟机 / WSL 实验开关配套。本轮仅摘掉设置挂载链，组件文件全部保留为未引用/半引用状态。
- **宠物本体保留**：`experimentalPet` flag（默认 false）、状态栏宠物菜单（选角色 / 上传 / 隐藏）仍在；仅去掉设置开关行。
- 图3 其余实验项全部保留：代理睡眠、共享 Codex 服务器、卡片样式、应用栏、活动中心、云虚拟机、WSL 发行版作为主机。

### 7.4 本轮实测（2026-12-03）

- `pnpm run typecheck`：5 个工程全部 `No type errors`，退出码 0。
- `pnpm run build:desktop`：wsl-guest、cli、electron-vite（431 chunks）、skills-cli 校验、web client、mobile-web 全部通过，退出码 0。
- **未跑**：`build:win` 的 electron-builder 完整出包（本轮无 builder 配置改动，打包壳沿用上一轮已验证链路）；未启动应用做人工目视设置页。

### 7.5 遗留

- `settings/mobile/`（配对部分）与 `settings/runtime-environments/`（面板部分）存在未被设置挂载引用的死代码，且与活代码模块交织；需逐模块梳理后再物理删除，不能整目录删。
- 远端/runtime 主机在保留 UI（宿主作用域控件、bot 电脑选择器、新建工作区主机入口、状态条 SSH 段等）中仍存在指向 General 的回退跳转，界面文案未随跳转目标改写（如 "Open Remote Servers"）。
- 死代码对应的多语言文案 key 未清理。

## 8. 设置页板块裁剪 · 第二批（2026-12-03，仅 Windows）

### 8.1 本轮移除的六个设置板块

1. **隐私与遥测（privacy）**：导航条目、`renderPrivacySettingsSection`、组装调用、`PrivacyPane` 引用、类型联合 `'privacy'` 全部移除。
2. **统计和使用情况（stats）**：导航条目、`renderStatsSettingsSection`、组装调用、`StatsPane` / `SettingsGroup` 引用、类型联合 `'stats'` 移除。
3. **输入与编辑（input）**：导航条目、`renderInputSettingsSection`、组装调用、`InputPane` 引用、类型联合 `'input'` 移除。
4. **手机模拟器（mobile-emulator）**：导航条目、`renderMobileEmulatorSettingsSection`、组装调用、`MobileEmulatorSettingsPane` 引用、类型联合 `'mobile-emulator'` 移除（第 7.3 节此前标注保留，本轮改判删除）。
5. **分享技能（share-skills）**：导航条目、`renderShareSkillsSettingsSection`、组装调用、`ShareSkillsSettingsPane` 引用、类型联合 `'share-skills'` 移除。
6. **分享链接（shared-links）**：导航条目（含 `botsEnabled && !isWebClient` 条件块）、`renderSharedLinksSettingsSection`、组装调用、`SharedLinksSettingsPane` 引用、类型联合 `'shared-links'` 移除；导航文件内不再使用的 `botsEnabled` 解构一并去掉。

> 图1「远程 Orca 服务器」经复核：上一轮已从类型、导航、render、组装全部摘除，无 `pane:'servers'` 跳转残留；截图为未重新构建/未重启的旧界面。源码中残留的 `'servers'` 字样均为提示文案、数据结构键（`Allowances['servers']`、MCP `servers`）或状态条提醒体系 `AttentionUpdateId`，与设置面板无关。

### 8.2 内部跳转回退 General（4 处）

- `use-status-bar-controller.ts` 用量详情：`stats` → `general`。
- `MobileEmulatorAgentSetupGuide.tsx`「Open setup」：`mobile-emulator` → `general`。
- `BotSharingPage.tsx`「Manage links」：`shared-links` → `general`。
- `SkillShareDialog.tsx`「Manage links」：`share-skills` → `general`。

触发入口（状态条用量菜单、模拟器引导、bot/技能分享页）本身保留，仅跳转落点改为设置主页；界面文案未随跳转目标改写。

### 8.3 保留边界（勿误删）

- 六个被删面板的组件文件、对应 search catalog 保留为死代码，未物理删除；外部存活代码已无 import（`main` 进程 `openPrivacyPane` 是 macOS 开发者权限隐私面板函数，与 renderer `PrivacyPane` 无关）。
- 遥测上报本体（`telemetry.ts` 等）、用量采集数据、模拟器本体面板（`components/emulator-pane/`）、技能与 bot 发布对话框本体均保留；设置项 flag 按默认值生效。
- **Shortcuts 板块保留**：其内模拟器快捷键分组由 `includeMobileEmulator: mobileEmulatorCreationEnabled` 控制，本轮未动。

### 8.4 本轮实测（2026-12-03）

- `pnpm run typecheck`：5 个工程全部 `No type errors`，退出码 0。
- `pnpm run build:desktop`：wsl-guest、cli、electron-vite（430 chunks，Settings chunk 由 1.908MB 降至 1.700MB）、skills-cli 校验、web client、mobile-web 全部通过，退出码 0。
- **未跑**：`build:win` electron-builder 完整出包；未启动应用人工目视。

### 8.5 遗留

- 六个面板及其 search catalog、多语言文案 key 为死代码，待逐模块梳理后物理清理，不能整目录删。
- 回退到 General 的跳转入口文案（用量详情、管理链接、Open setup）仍指向旧语义，未改写。

## 9. 设置页板块裁剪 · 第三批（2026-12-03，仅 Windows）

### 9.1 本轮移除的设置板块

- **产物 Beta（artifacts）**：移除导航条目 `artifacts`（workflows 组，`Files` 图标、Beta 徽章）、`renderArtifactsSettingsSection`、页面组装调用、`ArtifactsSettingsPane` 引用、类型联合 `'artifacts'`；导航文件内随之去掉未用的 `getArtifactsSettingsSearchEntries` import 与 `Files` 图标 import。

### 9.2 内部跳转回退 General（2 处）

- `ArtifactsPage.tsx` 空状态「打开产物设置」：`artifacts` → `general`。
- `ArtifactPublishButton.tsx` 发布按钮「打开产物设置」：`artifacts` → `general`。

触发入口（产物页空状态、发布按钮）本身保留，仅跳转落点改为设置主页。

### 9.3 保留边界（勿误删）

- **产物本体功能完整保留**：侧边栏产物页 `components/artifacts/ArtifactsPage`、发布按钮、产物列表/详情/上传/分页/删除/流程组件、`AppRail` / `SidebarNav` 产物视图入口、`ui-slice` 视图历史与导航回放里的 `artifacts` 视图条目，均属本体而非设置面板，未动。
- 被删面板 `settings/artifacts/` 与搜索目录已于第 10 节物理删除。
- 产物设置项 flag（`showArtifactsButton`、允许公开发布等）按默认值生效；产物本体的登录/上传/分享链路保留。

### 9.4 本轮实测（2026-12-03）

- `pnpm run typecheck`：5 个工程全部 `No type errors`，退出码 0。
- `pnpm run build:desktop`：wsl-guest、cli、electron-vite（430 chunks，Settings chunk 1.700MB → 1.692MB）、skills-cli 校验、web client、mobile-web 全部通过，退出码 0。
- **未跑**：`build:win` electron-builder 完整出包；未启动应用人工目视。

### 9.5 遗留

- 回退到 General 的跳转入口文案仍指向旧语义，未改写。

## 10. 死代码物理清理与文案回收（2026-12-03，仅 Windows）

### 10.1 已物理删除的封闭死子树（目录外零 import，经 import 路径静态核查）

- `components/settings/input/`（InputPane、input-search）
- `components/settings/artifacts/`（ArtifactsSettingsPane、artifacts-settings-search）
- `components/settings/skills/sharing/`（ShareSkillsSettingsPane、share-skills-settings-search）
- `components/settings/privacy/`（PrivacyPane、PrivacyDiagnosticsSection、PrivacyDiagnosticBundleControls、diagnostics-bundle-error-copy、privacy-search）
- `components/stats/`（StatsPane 及全部用量图表/卡片/工具，34 文件）
- `components/settings/mobile/`（配对设置面板 + emulator 子目录，17 文件）
- 单文件 `components/settings/bots/SharedLinksSettingsPane.tsx`
- 另修正孤立夹具 `legacy-encryption-notice.fixture.tsx`：移除已失效的 pairedPhones 块与 `MobilePairedDevicesSection` import，保留仍引用存活 `RuntimeAccessGrantList` 的 accessLinks 夹具。

### 10.2 保留未动的交织目录（不可整目录删）

- `components/settings/runtime-environments/`：`updates/RemoteServerUpdateDialog` 被状态条更新提醒（AppRootSurfaces）打开；`catalog/use-runtime-environment-catalog` 被会话历史面板与 bot 自动化对账复用；`managed-servers/*` 被 SSH 主机迁移对话框、WSL 主机区复用；`RuntimeAccessGrantList` 等配对组件被存活代码引用。本轮仅删封闭死子树，该目录保留。
- `components/mobile/`（设置目录之外的手机页、hooks、pairing 本体）与 `components/skills/sharing/`（技能/链接分享对话框本体）保留；后者的 `SkillSharedLinksView`、`useOwnedSkillShares`、`SkillSharedLinkRow` 被存活 `SkillsPage.tsx` 引用。
- 存活技能分享对话框复用的 10 个 `settings.shareSkills.*` 文案 key（链接复制/取消分享/链接失效等）已识别保留；`privacy.search.ead1deded2` 被存活的 agents 行为设置搜索项复用，保留。

### 10.3 多语言文案回收

- 按存活源码（全 `src`，排除已删目录）`auto.components.*` 字面量引用比对，删除 10 个 locale 中零存活引用的死叶子 key 共 584 个（ja/ko/zh/zh-Hant 各缺 4 个，按英文回退）；清理后空父对象已移除。
- 存活保留 key 已抽样校验存在；10 个 JSON 均可正常解析。
- 核查口径：覆盖 `t()`/`translate()` 调用、对象 `key:` 属性、常量字面量；动态拼接 key（`bots.access.${id}`、`settings.shortcuts.actions.${actionId}` 等）前缀不在候选命名空间，不受影响。

### 10.4 本轮实测（2026-12-03）

- `pnpm run typecheck`：5 个工程全部 `No type errors`，退出码 0。
- `pnpm run build:desktop`：wsl-guest、cli、electron-vite（430 chunks）、skills-cli 校验、web client（81.0 → 80.7 MiB）、mobile-web 全部通过，退出码 0。
- **未跑**：`build:win` electron-builder 完整出包；未启动应用人工目视。

### 10.5 遗留

- `runtime-environments/` 依附已删面板的孤立模块已在第 11 节剥离；目录内仅保留被存活代码复用的锚点模块。
- 回退到 General 的跳转入口文案仍指向旧语义，未改写。
- 本仓未清理的历史实验/平台遗留见第 6 节。

## 11. runtime-environments 残留剥离（2026-12-03，仅 Windows）

### 11.1 方法

对 `settings/runtime-environments/` 46 个文件做两层核查：① import 路径解析找目录外存活引用锚点；② 从锚点沿目录内 import 边 BFS 闭包可达性分析。可达集保留，不可达集整体删除（内部互相引用随整组移除）。fixture 由 `import.meta.glob('../**/*.fixture.tsx')` 自动收集，删文件后 glob 自动排除，无硬编码注册。

### 11.2 保留的 10 个存活锚点（目录外有引用）

- `catalog/runtime-environment-host-details.ts`（SessionHistoryServerRow 复用）
- `catalog/use-runtime-environment-catalog.ts`（SessionHistorySettingsPane、bot 自动化对账测试复用）
- `managed-servers/managed-server-copy.ts`（SSH 主机迁移对话框、WSL 主机区复用）
- `managed-servers/managed-server-dependency-kinds.ts`、`managed-servers/use-managed-server-lifecycle.ts`（copy/row-content 内部依赖）
- `managed-servers/managed-server-row-content.tsx`（WSL 主机区复用）
- `pairing/RuntimeAccessGrantList.tsx`（legacy-encryption-notice 夹具复用）
- `updates/RemoteServerUpdateDialog.tsx`（AppRootSurfaces 状态条更新提醒打开）
- `updates/RemoteServerUpdateStatus.tsx`、`updates/remote-server-update-entry-copy.ts`（RemoteServerAboutRow 复用）

### 11.3 删除的 38 个不可达模块

面板本体 `RuntimeEnvironmentsPane`、页面 context、服务器列表/行/菜单/详情/状态/元信息、安装服务器对话框、SSH 访问控制与对话框、配对链接生成器/表单/过期/复制、网络地址标签、添加服务器菜单与对话框、环境选择/对话框/搜索/连接与变更动作、默认主机回退、managed-server catalog，以及对应 fixture 与单测；空目录 `server-rows/`、`ssh-access/` 一并移除。共 38 文件、5656 行删除。

### 11.4 文案边界（未清理）

- 存活锚点复用了部分 `auto.components.settings.RuntimeEnvironmentsPane.*` 文案 key（如 `serverConnected`、host-details 状态文案），`RuntimePairingUrlGenerator` 等文案分组仍留在各 locale；本轮未做文案比对删除，避免误删存活复用 key。后续若清理需按存活源码引用逐 key 核对。

### 11.5 本轮实测（2026-12-03）

- `pnpm run typecheck`：5 个工程全部 `No type errors`（17032 → 16994 文件），退出码 0。
- `pnpm run build:desktop`：全链通过，430 chunks，web client 80.7 MiB，退出码 0。
- **未跑**：`build:win` electron-builder 完整出包；未启动应用人工目视。
