# Coco（Orca 魔改版）AI Agent 交接文档

> 状态更新于 2026-12-05。当前已发布最新版本 **v1.1.7**（公开自动更新仓库 `PAImouxing/Coco-Releases`，公网 `latest.yml` HTTP 200，本机已静默覆盖安装 `1.1.7.0` 并拉起）；源码公开仓库 `PAImouxing/Coco-Multi-Agent-Workbench`（分支 `main`，commit `0a549ee0d37`）。

## 0. 当前工作区状态快照（先读这里）

- **项目记忆锚点**：
  - 基线：`v1.2`（[BASELINE.md](file:///D:/软件/coco/.project-memory/BASELINE.md)）
  - 滚动日志：最新 `#39`（[STATE_LOG.md](file:///D:/软件/coco/.project-memory/STATE_LOG.md)，`#1`–`#16` 已归档至 `.project-memory/archive/STATE_LOG_202612.md`）
  - 本地全局规则与审美记忆：`C:\Users\amd\.gemini\config\rules\global-rules.md`、`C:\Users\amd\.gemini\memory\design-aesthetics.md`、`preferences.md`、`lessons-learned.md`
- **当前已发布最新安装包**：**`v1.1.7`**（[PAImouxing/Coco-Releases v1.1.7](https://github.com/PAImouxing/Coco-Releases/releases/tag/v1.1.7)，`coco-windows-setup.exe` `210,471,535` 字节；本机已静默覆盖安装至 `C:\Users\amd\AppData\Local\Programs\coco\Coco.exe`，`InstalledVersion=1.1.7.0`）。
- **最新核心交付（`v1.1.7` / `#39`）**：
  1. **6 套单模式角色主题一镜到底审美重构（零割裂感、100% 适配 Coco 真实三栏工作台）**：
     - `asuka`（明日香深色炭黑 `#0d0f13`/`#ff354d`）、`unit00`（绫波丽浅色冰蓝白 `#eff6fa`/`#176b91`）、`lucy`（露西赛博）、`raiden`（雷电将军一心净土）、`rhine`（莱茵生命）全部升级为同源无水印超清线稿/壁纸「一镜到底」开场（`CocoAnimeOpBootView.tsx`），平滑归位至工作台右侧安全区（精准避开左栏导航与右栏额度看板，内置官方 `nerv-logo.svg` 与 6 套独立原创几何母题 `CocoThemeUnitWatermark.tsx`）。
     - `miku`（初音未来）独立定制黑胶唱片旋转 + 横屏 DAW 声波 3 幕开场（`CocoMikuBootView.tsx`）与深色玻璃胶囊材质。
     - 全面替换 6 套无水印高清线稿（`*-lineart.webp`）与 6 套独立高分现代动画头像（`*-avatar.webp`）。
  2. **3 项高价值拓展（`CocoThemeQuickDock.tsx` + `coco-boot-video-store.ts` + `coco-mecha-theme.css`）**：
     - **自定义本地视频片头 + 同源工作台壁纸导入**：支持每套主题独立导入/清除本地 `MP4/WebM` 视频片头（IndexedDB 持久化）与工作台壁纸（PNG/JPG/WebP，上限 4 MB）；导入壁纸同时联动一镜到底开场与工作台背景。
     - **主题自适应流光渐变边框输入框**：零侵入挂载到 Coco 原生聊天输入框 `.native-chat-composer-card`（后台休眠自动 `0fps` 暂停）。
     - **背景线稿浓度滑块与专注模式**：右下角快捷控制台（`Alt+Shift+R`）支持 0%–80% 实时浓度滑块（默认 48%，同时联动自定义壁纸）与「专注隐背景」一键开关。
  3. **既有核心能力基线（`v1.1.0`–`v1.1.6`）**：
     - 真实多 Bot 群聊协同（桥接原生 `BotGroup`、自定义成员/预设模板双模式、具体模型 + 思考深度透传、允许删空所有群组 + 0 群空态）、一键环境体检与自愈中心、Skill 安装器 YAML frontmatter 强校验、右侧栏群组 Token 分布与高占用压缩提醒。
- **关键源码锚点（下次改主题/视觉直接定位）**：
  - 开场路由与引擎：`src/renderer/src/components/settings/appearance/themes/CocoBootSequenceOverlay.tsx`、`CocoAnimeOpBootView.tsx`、`CocoMikuBootView.tsx`、`coco-boot-video-store.ts`
  - 三栏背景、母题与控制台：`CocoThemeArtworkBackdrop.tsx`、`CocoThemeUnitWatermark.tsx`、`CocoEvaUnitWatermark.tsx`、`CocoThemeQuickDock.tsx`
  - 预设与样式：`coco-theme-presets.ts`、`coco-theme-preset-data.ts`、`coco-theme-style-profiles.ts`、`src/renderer/src/assets/coco-mecha-theme.css`
  - 原生聊天输入框锚点：`src/renderer/src/components/native-chat/composer/editor/NativeChatComposerField.tsx`（`.native-chat-composer-card`）
- **验证状态（`v1.1.7`）**：
  - **已实测通过**：`coco-theme-presets.test.ts`（4/4）、`npm run check:code-quality:changed`（9 项门禁 0 findings）、`typecheck:web`（16,984 文件 0 errors）及打包期 5 大项目全量 `typecheck`（0 errors）、Husky `pre-commit`、Windows 生产打包（退出码 0，6 项封装校验全 OK）、公网 `latest.yml`（HTTP 200，`version: 1.1.7`）、本机静默覆盖安装（退出码 0，`InstalledVersion=1.1.7.0`）。
  - **未验证**：用户在实装版 `v1.1.7` 中的实机目视与交互验收。
- **当前待办队列（下次接手直接从这里继续）**：
  1. 收集用户在实装版 `v1.1.7` 中对 6 套主题、自定义视频片头/壁纸导入与流光输入框的实机反馈，按需做细节微调。
  2. 用户确认无需保留旧预览图后，清理 `D:\软件\豆包\下载` 下的临时验收截图（如 `coco-eva-oneshot-dual.png`、`coco-miku-bespoke-4acts.png` 等）。
  3. 后续可选迭代项（见 `backlog.md`）：SSH 闭包、NativeChat 用量 Dock、i18n 孤儿文案回收等。
- **协作纪律与硬红线（严禁触犯）**：
  - **先白话复述 + 主动衍生拓展 + 三问前置硬阻断**：每轮正式方案或阶段推进回复必须先用白话复述目标与进度，主动指出体验/架构盲点；涉及新功能、架构/视觉方案变更或跨文件改造时，首轮严禁调用改代码工具，必须完成三问核验并获明确拍板后再动代码。
  - **视觉与素材红线**：严格对照 `design-aesthetics.md`；绝不加桌宠；绝不套用单一开机模板；绝不把参考图直接裁剪塞进产品；绝不用算法从彩图硬抠伪线稿。
  - **仓库与环境红线**：严禁触碰本机正式版 Orca（`*\Programs\orca`、`%APPDATA%\Orca` 及 Orca 进程）；严禁 `--no-verify`；未经许可不派活 Codex；禁止在 shadcn `<Button>` 上追加自定义样式覆盖、禁止 `0.0`/`1.0` 小数写法、禁止 SVG 硬编码 `fill="#..."`；打包脚本路径 `C:\Users\amd\.gemini\antigravity\brain\42936dec-6e13-4b0a-acc5-8e48a206d279\scratch\build-win-v111.bat`（执行前务必 `Set-Location "D:\软件\coco"` 再调 `cmd /c`）。
- **隔离启动命令（本机 `cmd` 执行，严禁触碰 `%APPDATA%\Orca`）**：
  ```bat
  set "ORCA_DEV_USER_DATA_PATH=D:\软件\coco\.coco-dev-profile" && "D:\软件\coco\node_modules\electron\dist\electron.exe" "D:\软件\coco" --user-data-dir="D:\软件\coco\.coco-dev-profile"
  ```
- **注意**：下文第 3、5 节记录的是早期 v1.0.0 发布时的历史溯源，现状一律以本第 0 节与 `.project-memory/STATE_LOG.md` 为准。

## 1. 项目概览与隔离红线

- **专属工作目录**：`D:\软件\coco`
- **远程仓库**：`coco = https://github.com/PAImouxing/Coco-Multi-Agent-Workbench.git`（Public，分支 `main`）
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
  - Windows 一键打包：加载 `vcvars64.bat` 与 `pnpm.cmd` shim（`@corepack pnpm %*`）后在 `D:\软件\coco` 下执行 `pnpm run build:win`（链路：typecheck → desktop assets → ensure electron runtime → electron-builder `--win`，切勿把 `call vcvars64.bat` 与 `set PATH=` 写在同一行 `cmd /c` 内）。
  - 隔离启动：双击或运行 `D:\软件\coco\启动Coco.bat`。

## 3. 已完成改动（v1.0.0 发布基线，均已提交并推送 `coco/main`）

> 历史溯源记录。下列第 4、5、6 条在后续批次已被推翻：orca-account 类型与「自定义 AI」全栈模块随项 10 整链摘除，现状以第 13.6 节为准。

1. **产品身份改名 Coco**：appId `com.coco.desktop`、协议 `coco://`，安装/卸载目录与协议注册与正式版 Orca 隔离。
2. **标题栏与关于弹窗**：标题栏显示 Coco 名称与标识，关于弹窗含更新检查；构建身份集中到 `config/coco-branding.cjs`。
3. **图标替换为 Coco 签名单字标**：主图标（1024 PNG / 6 帧 ICO / 256 PNG）、`logo.svg`、托盘模板图（1x/2x）；提交 `e9eff457f54`。
4. ~~**设置页移除「Orca 账户」，保留 `SettingsPaneId` 的 `'orca-account'` 类型定义以兼容既有跳转**~~：项 10 已连类型联合一并删除。
5. ~~**清理「AI 提供商账户」并挂载新模块**：移除 OpenCode、OpenCode Go、Devin、MiniMax，挂载 `CustomAiProvidersSection`~~：项 10 已整页摘除。
6. ~~**新增「自定义 AI」全栈模块**（shared 类型 / main IPC 与 `custom-ai-providers.json` / preload 桥接 / 前端 `CustomAiProvidersSection`）~~：项 10 已整链删除，三链路文件见 13.6.1。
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

- ~~若需把「自定义 AI」接入聊天窗口选模型与对话执行，可复用 `custom-ai-providers.json` 与 `CustomAiProviderConfig` 结构扩展运行时路由。~~（该模块已随项 10 删除，此建议不再适用。）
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

## 12. 批次 1 · 封闭死代码剥离（2026-12-03，仅 Windows，未提交）

> 对应 17 项拍板中的项 1 / 3 / 7；项 2 SSH 闭包延后批次 2 随状态栏、侧边栏消费者一起回收。本轮所有改动尚未 git 提交、未出包。

### 12.1 项 1 · DevTools（开发工具）设置页

- 删组件 `components/settings/advanced/DevToolsPane.tsx`。
- 导航类型联合 `'dev'` 从 `settings-navigation-types.ts` 移除；`useSettingsNavigationMetadata.ts` 的 `isDev` 默认值/类型/解构/对象字段四处移除；`settings-navigation-build-options.ts` 的 `isDev: boolean` 成员删除；renderer 函数、lazy 常量、lazy/Suspense 导入此前已清。

### 12.2 项 3 · Bots 页云端 Orca 账户组（Linear / GitHub）

- 删 `components/bots/linear/LinearAccountSettings.tsx`、`components/bots/github/GitHubAccountSettings.tsx`。
- `BotSettingsGroups.tsx`：删 `BotAccountGroup` 组件、`GitHubAccountSettings`/`LinearAccountSettings`/`UserRound` 图标/`BotSettingsAccount` 类型导入；`SlackWorkspacesSettings` 组件导入移除，保留 `slackWorkspaces` 摘要函数导入。
- `bot-settings-computers.ts`：删 `BotSettingsAccount` 类型、`useBotSettingsAccounts` hook、`useBotHostOrcaAccounts` 导入并更新头部注释。
- `lib/bot-host-orca-account.ts`：删复数 hook `useBotHostOrcaAccounts` 与 `recomputeOn` 导入。
- 测试 `BotSettingsGroups.no-bot-server.test.tsx`：按存活 Google 账户集合重写断言（Reconnect 仅 Google 行 1 个；删除 Unlink×3 / Forget / Finish setup / Reconnect×4、×5 等来自已删连接器的断言与对应不可达工作区用例、死 linear/github mock 答案、toast 导入）。复跑 4 个用例全过。

### 12.3 项 7 · StarNag 全链路剥离

- **main**：删整目录 `src/main/star-nag/`（10 文件）；`desktop-core.ts` 删 `starNag` 字段与 `StarNagService` 类型导入；`desktop-core-shutdown.ts` 删 `core.starNag?.stop()`；`desktop-core-deferred-maintenance.ts` 删 `StarNagService`/`registerLazyIpcHandleGroup` 导入、`STAR_NAG_IPC_CHANNELS`、`ensureStarNag` 懒装配与 `registerLazyIpcHandleGroup` 注册组、`providerMaintenanceReady.then` 内的 star-nag 启动项；`registerDeferredDesktopCoreServices` 随之去掉不再使用的 `core: DesktopCore` 参数（调用处 `desktop-core-composition.ts` 同步去掉传参）；`stats/collector.ts` 删仅服务 star-nag 的 `agentStartListeners`/`onAgentStarted` 监听机制与 `onAgentStart` 内通知循环；`ui-state-schema-parity-checks.ts` 删 6 个 starNag 字段名；`ipc/telemetry.ts` 删事件名 `star_nag_outcome`。
- **preload**：删 `api/onboarding/star-nag-bridge.ts`；`index.ts` 删 `starNagApi` 导入与 `starNag` 装配；`api-types.ts` 删 `StarNagApi` 导入与字段；`onboarding-api.ts` 删 `StarNagApi` 类型导出。
- **renderer web**：删 `web/preload-api/app/web-star-nag-api.ts`；`web-preload-api.ts` 删导入与 `...createWebStarNagApi()` 展开。
- **shared**：删 `telemetry/star-nag-telemetry.ts`、`feature-education/star-nag/` 目录；`persisted-ui-state-types.ts` 删 6 个 starNag 持久化字段；`wsl-move-ui-dispositions.ts` 删 6 个字段名；`gh-star-source.ts` 枚举删 `'star_nag'`（`gh:starOrca` 能力被 GitHub 账户链路复用，文件保留）；telemetry registry / classification / app-event-schemas 删 `star_nag_outcome` schema 注册与定义。
- **renderer 调用点**：`use-onboarding-flow-persistence.ts` 删完成后 `starNag.onboardingCompleted()` 通知；`landing/Landing.tsx`、`GeneralSupportSection.tsx` 删点星后 `starNag.complete()` 通知（`gh.starOrca` 保留）。
- renderer 侧 `components/star-nag/` 5 个卡片/Toast 组件为此前轮次已删。

### 12.4 保留边界（勿误删）

- `gh:starOrca` IPC、`appStarSourceSchema`、`GoogleAccountSettings`、`SlackWorkspacesSettings`（被 hand-off offer/parts/SetupDialog 复用）、`bots/linear` 与 `bots/github` 目录内 `BotLinearCard`/`BotGitHubCard`/SetupDialog（被 `BotConnectorsSection` 复用）均存活，不可整目录删。
- `registerLazyIpcHandleGroup` 是通用 IPC 懒注册工具，被其他模块复用，保留。
- 项 2 SSH：`settings/ssh/targets/ssh-user-facing-error.ts`（`formatSshUserFacingError`）、`targets/SshTargetCard.tsx`（`STATUS_LABELS`/`statusColor`）被存活组件复用，必须保留；`src/renderer/src/ssh/` 是独立 runtime 目录，与设置面板无关，勿删。

### 12.5 本轮实测（2026-12-03）

- `pnpm run typecheck`：5 个工程全部 `No type errors`（16,977 / 5,422 / 18,838 / 38 / 5,407 文件），退出码 0。
- `vitest run` 单测 `BotSettingsGroups.no-bot-server.test.tsx`：4 passed，退出码 0。
- **未跑**：`build:desktop` / `build:win`；未启动应用人工目视。

### 12.6 遗留

- 项 2 SSH 设置面板闭包：状态栏 SSH 状态段、拒绝 toast 深链、侧边栏「Add SSH host」向导入口在批次 2（项 4 / 5）摘除后，再沿闭包回收 `settings/ssh/` 不可达模块。
- StarNag / DevToolsPane / SshPane / Bots 账户组的 11 locale 文案分组（`StarNagCard`、`StarNagToastHost` 等）尚未按存活引用回收，留批次 1 收尾或批次 4 瘦身统一脚本清理。

## 13. 批次 2 · 功能入口摘除（部分完成，未提交）

> 项 4 状态栏 SSH 段主体已摘、项 5 侧边栏 SSH 向导入口已断、项 10 账户页代码侧已完成；项 2 SSH 闭包、项 6 用量 Dock 未动工，见各小节遗留。

### 13.1 项 4 · 状态栏 SSH 状态段（已摘主体）

- `StatusBarSurface.tsx`：删 `SshStatusSegment` lazy 导入、`{showSsh ? <SshStatusSegment/> : null}` 渲染、`showSsh` 解构。
- `use-status-bar-controller.ts`：删 `showSsh` 计算与返回字段。
- `StatusBarVisibilityMenu.tsx`：删「Remote Hosts」ssh 可见性菜单项，`Server` 图标导入同步移除。
- `status-bar-defaults.ts`：默认清单删 `'ssh'`；`ui-chrome-types.ts` `StatusBarItem` 联合删 `'ssh'`（`ssh:${string}` host scope 保留）。
- `appearance-status-bar-search.ts`：删 ssh 状态栏开关搜索条目；`AppearanceStatusBarToggles.tsx` 删 ssh 交互分支。

### 13.2 项 4 残留 · SSH 拒绝 toast / 侧边栏深链（随项 5 一并处理）

- `hooks/ipc-events/direct-ssh/ssh-managed-server-refusal-toast.ts:32`：warning toast 的「Move anyway…」action 仍 `openSettingsTarget({pane:'ssh'})`；`ssh-connect-failure-toast.ts` 本体无设置深链，其 action 是 Node mirror 本地恢复。
- `sidebar/workspace-card/host/HostSectionHeaderMenuBody.tsx:64`：侧边栏菜单 `openSettingsTarget({pane:'ssh'})`。
- 状态栏 `host-connections/` 下 `SshStatusSegment`/`SshTargetStatusRow`/`SshHostFindPopover`/`ssh-status-*` 已无装配方，待项 5 消费者确认后随 SSH 闭包物理回收；`remote-host-connection-status.ts`、`RuntimeHostStatusRow`、`runtime-environment-explicit-connect.ts`、`runtime-host-resources.ts` 属通用 runtime 主机状态，需逐文件核查是否被非 SSH 段复用，不可整目录删。

### 13.3 本轮实测

- `pnpm run typecheck`：5 工程全绿，退出码 0。
- **未跑**：vitest 全量、`build:desktop`/`build:win`、人工目视。

### 13.4 项 5 · 侧边栏 SSH 向导入口（方案摸清；落地结果见 13.4.1）

`AddRemoteHostDialog`（`sidebar/host-admission/ssh/AddRemoteHostDialog(.tsx)/Surface`）是 `'ssh' | 'server' | 'wsl'` 三模式共用对话框；项 5 只摘 **SSH host 新建向导**，**保留 remote server 与 WSL 模式**。

- **入口调用方（摘 SSH 入口/回调，server/wsl 保留）**：
  - `new-workspace/composer/NewWorkspaceComposerCard.tsx`（`handleAddSshHost` → `'ssh'`，330；dialog 372）
  - `new-workspace/composer/NewWorkspaceComposerProjectSection.tsx`（`handleAddSshHost`/`onAddSshHost` 56/90/250）
  - `new-workspace/project-selection/ProjectComboboxAddProjectOption.tsx`（`onOpenRemoteHostDialog(mode)`）
  - `bots/BotComputerPicker.tsx:160`（`onAddSshHost`）、`bots/NewBotDialog.tsx`（`addHostMode` 137/438）
  - `sidebar/project-admission/host-selection/AddRepoHostSelectorSlot.tsx:35`、`host-selection/AddRepoHostSelector.tsx`（`onAddSshHost` props + SSH 按钮 166-193）
  - `sidebar/project-admission/menu/AddProjectHostSubmenu.tsx`（「Add SSH host」项 236-240）、`menu/AddProjectMenu.tsx`、`menu/AddProjectMenuOpenContent.tsx`
  - `new-workspace/run-target/RunTargetSubmenus.tsx`、`RunTargetCombobox.tsx`、`WorkspaceRunTargetCombobox.tsx`（`onAddSshHost` 透传）
  - `settings/wsl/hosts/WslHostsSection.tsx:385` 对话框为 WSL 模式，**保留**。
- **对话框内 SSH 闭包（入口摘除后回收）**：Surface 内 SSH state（`sshForm/sshView/configHosts/configHostCount/...`）、`saveSshHost/loadSshConfigHosts/openSshConfigPicker/leaveSshConfigPicker/selectSshConfigHost/addAllConfigHostsToOrca`；子组件 `AddRemoteHostSshFormPanel`、`AddRemoteHostSshConfigPicker`、`AddRemoteHostFields` 的 `SshHostFields` 部分、`add-remote-host-ssh-actions.ts`、`ssh-host-form/*`；`AddRemoteHostMode` 类型收敛为 `'server' | 'wsl'`。
- **待核**：`AddRemoteHostServerFormPanel`（remote server 配对）是否随历史「远程 Orca 服务器」板块一并废弃；摘除前先确认 server 模式仍有存活入口，勿误删。
- 节奏建议：先摘各调用方 SSH 入口与选择器 SSH 按钮（typecheck 保持绿），SSH 表单/动作闭包随项 2 一起 BFS 回收，不一次性改 Surface。

### 13.4.1 项 5 已完成的入口摘除（typecheck 绿，2026-12-03）

已断开「Add SSH host」新建回调链（保留 server / WSL 模式；运行时 `kind === 'ssh'` 主机模型判断全部保留）：

- `run-target/RunTargetSubmenus.tsx`：删 SSH `RunTargetRow` 项、`onAddSshHost` props、`Server` 图标导入。
- `run-target/RunTargetCombobox.tsx`：删 `onAddSshHost` props/解构/透传，`hasAddHost` 去掉 SSH；`WorkspaceRunTargetCombobox.tsx` 删 `onAddSshHost` 类型。
- `sidebar/.../AddRepoHostSelector.tsx`：删 SSH 按钮块、`onAddSshHost` props/解构/`showHostSetupActions` 条件，兜底文案去掉 SSH host；`AddRepoHostSelectorSlot.tsx` 删 `onAddSshHost` 传参。
- `menu/AddProjectHostSubmenu.tsx`：删「Add SSH host」菜单项。
- `composer/NewWorkspaceComposerProjectSection.tsx`：删 `handleAddSshHost` 类型/解构/透传；`NewWorkspaceComposerCard.tsx` 删 SSH 回调传参。
- `bots/BotComputerPicker.tsx`、`BotRunsOnPicker.tsx`：`onAddHost` 签名收敛为 `'server'`，删 SSH 分支。
- 三个 fixture（RunTargetCombobox / ProjectSection / AddProjectMenu）删已删的 SSH prop。
- **保留未动**：`AddRemoteHostDialog` Surface 内 SSH 表单/配置选择器/动作闭包；`AddRemoteHostMode` 联合暂留 `'ssh'`；`sshStatusLabel` 已有主机状态标签。

**待核（项 2 闭包延伸，未删）**：`sidebar/project-admission/dialog/AddRepoRemoteStep.tsx`（含 `AddServerSshHostDialog`）是 AddRepo 向导的「远程 SSH 主机项目」步骤，链路 AddRepoDialog → AddRepoDialogStepContent → RemoteStep，入口 `onOpenRemoteStep`（AddRepoStartSteps / add-repo-local-start-actions）。裁剪前需先确认 server 配对模式是否存活；该远程步骤分支与 SSH 主机模型闭包一并评估。

### 13.5 项 6 · 聊天输入区用量 Dock（边界已划分，未动代码）

**先区分两类同名 `usage-limit`，勿混删：**

- **存活保留 · Bots 侧会话触顶标记**：`bots/BotUsageLimitMark.tsx`、`use-bot-usage-limit-stops.ts`、`shared/bots/bot-usage-limit-stop`、`shared/bots/host-usage-limit-stops`，被 `BotChatTreeWorkerRow/Group`、`BotChatsPanel`、`BotPanelHeader`、`BotSidebarRow`、`BotRowActivityLine`、`BotLookAroundRow`、`BotChatOriginIcon`、`bot-avatar-status-badge` 等存活组件复用，**不可删**。
- **待摘 · NativeChat 侧用量上限 Dock**（决策项 6 对象）：
  - 目录 `components/native-chat/usage/`：`NativeChatUsageLimitDock.tsx`、`NativeChatUsageLimitCard.tsx`、`NativeChatUsageLimitRowControls.tsx`、`native-chat-usage-limit-dock-state.ts`、`native-chat-usage-limit-dock-focus.ts`、`native-chat-usage-limit-actions-context.ts`、`native-chat-usage-limit-auto-continue.ts`/`-setting`、`use-usage-limit-continue-clock.ts`、`native-chat-usage-limit-copy-text.ts`、`native-chat-usage-limit-row-words.ts` 等。
  - 交织点（摘除时逐处评估，勿误删 transcript 通用通知渲染）：`messages/notices/NativeChatNoticeRow.tsx`（`suppressUsageLimitRow`、`usageLimitTurnItemId` 抑制逻辑）、`conversation/slots/native-chat-usage-limit-notice-row.ts`、`use-native-chat-transcript-slots.ts`、`antigravity-auth/NativeChatAntigravityAuthRecovery.tsx`（触顶恢复）、`messages/actions/native-chat-message-copy-text.ts`、`shared/native-chat/transcript/continuation/native-chat-usage-limit-cut` 与 `-auto-continue`、preferences `nativeChatAutoContinueAfterUsageLimit` 持久化。
  - 前提：先定位 `NativeChatUsageLimitDock` 在 composer/聊天区的挂载点（输入区 Dock），摘挂载后再沿闭包回收；自动续跑设置项若有设置页开关，一并摘除。
- **待核**：transcript 内纯 usage-limit 通知行在 Dock 摘除后是否应保留为普通系统通知（Antigravity 触顶恢复入口的去留需单独判断，不随 Dock 一并默认删）。

### 13.6 项 10 · AI Provider Accounts 整页摘除（代码侧已完成，遗留归后续批次，未提交）

> 状态：设置挂载、外部入口、孤儿目录与自定义提供商链路均已摘除并通过 typecheck + 相关单测；收尾记录见 13.6.1。下方「10 处死链」为处理过程留痕，均已闭环。

**用户拍板（2026-12-03）**：① 自定义 AI 提供商模块（`CustomAiProvidersSection` + `customAiProviders:*` IPC/preload/shared 类型）随整页一并摘除；② 独立的 `orca-account`（Orca 自身账户，挂 bots 的 Slack/GitHub/Linear/webhooks）页一并摘除；③ 外部入口策略=**中等**：摘「添加账户/签到/连接账户」指向账户页的按钮与跳转，保留已登录账户切换菜单本体；失效跳转 no-op/禁用；④ 孤儿 `settings/accounts/` 目录本轮外部入口定后一并物理删除。

**设置侧已断开挂载（typecheck 前已改，typecheck 报 10 处外部死链）**：

- `navigation/settings-navigation-types.ts`：联合删 `'accounts'`、`'orca-account'`；intent `'native-accounts'` 暂留（被存活状态栏组件使用，随外部入口处理）。
- `navigation/settings-navigation-capability-sections.ts`：删 `accounts` section 对象、`getAccountsPaneSearchEntries` 导入、`UserCog` 图标导入。
- `page/settings-capability-section-renderers.tsx`：删 `renderAccountsSettingsSection` 函数及 `AccountsPane`/`getProviderAccountsOwnerKey`/`LOCAL_SETTINGS_HOST_SCOPE`/`wslHostDistroForTarget` 导入。
- `page/settings-setup-workflow-section-renderers.tsx`：删 `renderOrcaAccountSettingsSection` 函数及两个 orca 面板导入、`SettingsHostScopeUnavailableNotice`/`SettingsGroup`/`getSettingsHostServerName` 导入。
- `page/settings-page-renderer.tsx`：删 `renderAccountsSettingsSection` 导入与 168 行调用。
- **注**：`renderOrcaAccountSettingsSection` 此前本就未被 page-renderer 导入，`orca-account` 已是不可达死导航。

**typecheck 报 10 处外部死链（9 文件），已按中等策略处理（结果见 13.6.1）**：

`orca-account` 死链（2）：

- `artifacts/ArtifactsPage.tsx:54` `openAccountSettings`（161 行 `onOpenAccountSettings`）
- `bots/BotHostSignInButton.tsx:52`（兜底签到分支）

`accounts` 死链（7）：

- `provider-accounts/open-antigravity-sign-in-settings.ts:5` `openAntigravitySignInSettings`；调用点 `native-chat/antigravity-auth/native-chat-antigravity-auth.tsx:238`、`native-chat/host-access/native-chat-sign-in-notice.ts:79`、`status-bar/accounts/AntigravityChatSwitcherMenu.tsx:170`（Manage Accounts… item）
- `settings/host-scope/use-settings-host-navigation.ts:14/28` `pane==='accounts'` 判断（可简化为恒 false，清理 nativeAccounts 链路）
- `status-bar/accounts/CodexSwitcherMenu.tsx:275` AccountSwitchSection `onOpenSettings`
- `status-bar/accounts/ProviderAccountChatButton.tsx:47` add 模式「添加账户」按钮
- `status-bar/accounts/claude-account-card-sign-in.tsx:51` `useOpenClaudeAccountSettings`；调用 `ClaudeSwitcherForOwner.tsx:84/375/408`
- `status-bar/composition/use-status-bar-controller.ts:197` `handleOpenProviderAccounts`（232/233 `handleManageAccounts`/`handleOpenProviderAccounts` 暴露）
- `status-bar/usage/StatusBarUsageEmptyCta.tsx:32` 用量空态「连接账户」CTA

**保留边界（勿误删，属存活主流程 runtime）**：

- `runtime/provider-accounts/`（观察客户端、账户选择、签到、用量凭证、WSL owner）、`components/provider-accounts/` 签到/切换对话框、`status-bar/accounts/` 切换菜单本体（已登录账户列表与切换 onClick）、`main/ipc/accounts/*`、`shared/agent-accounts/*` 类型：切换器保留即这些运行时保留。
- 仅 `settings/accounts/` 设置面板目录（60+ 文件）本轮物理回收；其配套 main IPC `customAiProviders:*`、preload bridge、shared `custom-ai-providers.ts` 随决策①摘除；其余 main/shared/preload 账户服务待 typecheck 扫出孤儿后二次判定。
- `bot-host-orca-account`、`signed-in-orca-account` 等 bots 复用链：摘 orca-account 页面板时逐处核对，勿连带删 bots 存活登录状态。

**验证节奏**：typecheck 偶发 bun 内存崩溃退出码 3221226505，重试可过；日志 `D:\软件\豆包\下载\coco-icon\typecheck-item10.log`。dev electron 无法被 GCU 绑定截图，界面核对只能靠 typecheck + 静态引用核验。

### 13.6.1 项 10 收尾（2026-12-03，typecheck 绿、相关单测绿，未提交）

**本轮补充摘除（在上文 10 处死链处理之后）**：

- 自定义 AI 提供商链路三文件已物理删除：`src/main/ipc/accounts/custom-ai-providers.ts`、`src/preload/api/agent-accounts/custom-ai-providers-bridge.ts`、`src/shared/agent-accounts/custom-ai-providers.ts`；装配断开点：`register-core-handlers.ts`（导入+调用）、`preload/index.ts`（导入+装配）、`preload/api-types.ts`（导入+字段）。
- `settings-navigation-types.ts`：孤儿 intent `'native-accounts'` 一并从联合移除（已无调用方）；`'add-ssh-host'` 留项 2 闭包。
- `settings/page/use-settings-terminal-model.ts`：删 `neededSectionIds.has('accounts')` 恒 false 判定。
- `status-bar/usage/UsageRosterPanel.tsx`：删指向账户页的「Manage Accounts…」`DropdownMenuItem` 与 `onManageAccounts` prop；`UsageHealth.fixture.tsx`、`UsageRosterPanel.test.tsx` 同步删传参。
- `status-bar/accounts/use-codex-switcher-controller.ts`：删未消费的 `openSettingsPage`/`openSettingsTarget` 取 store 与返回暴露。
- `status-bar/accounts/account-owner-routing.test.tsx`：失效的「Manage Accounts 跳转」断言移除，保留 owner 隔离行显示断言；清理 `openSettingsTarget` mock。

**保留结论（经静态 BFS 核验，勿删）**：

- `components/provider-accounts/` 整体存活：`AccountSwitchDialog` 挂 `App.tsx`（claude/antigravity）；`ProviderHostScopeControl` 被 gitlab/github/linear/jira/bitbucket/source-control 卡片复用；`AntigravityChatSignInFlowPanel` 挂 `NativeChatSignInStrip`；`UnsealedCredentialNotice` 被 linear/jira/bitbucket/voice 复用；Antigravity AuthForm/Rows/SettingRow/ApiKeyField 内部链到 SignInFlowPanel。
- `main/ipc/accounts/*`、`shared/agent-accounts/*`、`preload/api/agent-accounts/*`（除已删 custom-ai-providers）为各 provider 签到/凭证/用量 runtime，被状态栏切换器与签到对话框复用，保留；`account-sign-in-link-opener.ts` 服务 Claude/Codex 签到链接安全外开，存活。
- `lib/bot-host-orca-account.ts` 是 bots 主机自身 Orca 签到状态链（`orcaAccount.status/signIn.*` RPC），与已删的 orca-account 设置面板无关，保留。

**遗留深拆（当前 no-op/过渡状态，未在本轮动）**：

- `usage/usage-provider-settings-target.ts`（`getUsageProviderAccountsSectionId` 返回 `accounts-*` sectionId、`usageRowSignInOpensSettings`）与 `use-status-bar-controller.ts` 的 `canSignInFromUsageRow`/`handleUsageDetails` 跳转链，整体归属项 6 用量 Dock，随项 6 回收。
- Antigravity Chip radio item 中 `item.opensSettings || item.method === 'oauth-business'` 分支仍调 `auth.openSettings()`（耦合方法列表，未深拆）；`StatusBarUsageEmptyCta` 本体及挂载点随项 6。
- `CodexSwitcherMenu.tsx:196` `usageSignInSettingsMessage`「Open Settings → Accounts to sign in.」文案指向已删账户页，待项 6/文案批次复核。
- 项 10 新增 AccountsPane/customAiProviders 相关 i18n key 待对照存活源码引用后，随批次 1 收尾（项 48）统一回收。

**验证记录（本轮）**：typecheck 第五轮全绿（16,911 / 5,421 / 18,835 / 38 / 5,406 文件无错误，日志 `typecheck-item10-5.log`）；vitest `status-bar/accounts` + `status-bar/usage` 共 10 文件 47 测试全过（日志 `vitest-item10.log`）。未验证：全量 vitest、`build:desktop`/`build:win` 出包、真实窗口目视。

---

## 14. 本轮改动明细（2026-12-03，T3 风格设置页 + Windows 插件体系，未提交）

> 基于 `369c078ab58`；所有改动均已落盘、通过全量 5 工程 typecheck（0 错误）与 `electron-vite` 编译（30.21s），尚未 `git commit`。

### 14.1 启动脚本与终端报错弹窗

- `启动Coco.bat`：补全 `--user-data-dir="%ROOT%\.coco-dev-profile"`，避免与正式版 Orca 冲突。
- `src/renderer/src/components/terminal-pane/errors/TerminalErrorToast.tsx`：移除「如果这种情况持续存在，请提交议题」与上游 `stablyai/orca/issues` 外链及无用 import；`displayError` 无条件去除提交议题提示。
  - 注：重启后若旧标签报 `Session ... not found`，属 `.coco-dev-profile` 残留旧 PTY 会话 ID（`attach_only = true`），关掉旧标签 `×` 后点 `+` 新开即可。

### 14.2 T3 Code 风格设置页改造（复用 `pingdotgg/t3code` 原版布局与色板微调）

- **浮层弹窗与工作区保留**：
  - `src/renderer/src/app-shell/chrome/use-app-chrome-layout.ts`、`src/renderer/src/app-shell/AppWorkspaceShell.tsx`：打开设置时保持底层工作区与侧边栏可见，避免重挂载闪烁。
  - `src/renderer/src/components/settings/page/settings-page-renderer.tsx`：居中大圆角浮层弹窗 + 毛玻璃遮罩（含防框选误触关闭），并在通用页右上角挂载「恢复设备默认设置」按钮。
  - `src/renderer/src/components/settings/navigation/RestoreDeviceDefaultsButton.tsx`（新增）：二次确认重置设备级外观/通用偏好并清空主题色组预设（不删项目、工作区和自定义 API 令牌）。
  - `src/renderer/src/components/settings/navigation/SettingsHeader.tsx`、`SettingsSidebar.tsx`、`SettingsSidebarSearch.tsx`、`src/renderer/src/components/settings/section-layout/SettingsGroup.tsx`：对齐 T3 顶栏、`w-60` 窄栏、去掉「返回应用」顶栏、顶部搜索框配 `/` 角标、卡片圆角与行间分割线。
- **左侧导航 4 组重排（1–26 全部保留）**：
  - `settings-navigation-foundations.ts`、`settings-navigation-interface-sections.ts`、`settings-navigation-capability-sections.ts`、`settings-navigation-workflow-sections.ts`、`settings-navigation-remote-sections.ts`、`settings-navigation-bots-sections.ts`、`settings-view-model.ts`：重排为 `basics`（基础，隐藏组标题）/ `agents`（智能体）/ `code`（代码）/ `connections`（连接与系统）。
- **外观 6 组中文色板主题**：
  - `src/renderer/src/components/settings/appearance/themes/coco-theme-presets.ts`（新增）、`CocoThemePresetGallery.tsx`（新增）、`AppearancePane.tsx`、`src/renderer/src/App.tsx`：移植 T3 原版 6 组 OKLCH 色板与双渐变圆球，左下角命名为 **云曜 / 绯樱 / 森屿 / 沧海 / 琥珀 / 鸢尾**，持久化 `localStorage` 并在启动与 `html.dark` 切换时自动同步。
- **通知品牌文案 & 智能体自定义 API 令牌**：
  - `NotificationSoundSection.tsx`、`ServerNotificationsPane.tsx`、`notifications-search.ts`、`src/renderer/src/i18n/locales/zh.json`：通知页文案 `Orca` 改为 `Coco`。
  - `src/renderer/src/components/settings/agents/CustomApiTokensSection.tsx`（新增）& `AgentsPane.tsx`：提供方下方新增「自定义 API 令牌」管理区（OpenAI / Anthropic / Google Gemini / OpenAI 兼容官方端点，增删改查、启停、密钥显隐，存于 `localStorage` 键 `coco:custom-api-tokens:v1`）。

### 14.3 插件页 Windows 化、目录过滤、自定义安装拦截与热门精选

- **徽标与品牌文案**：
  - `src/renderer/src/components/plugins/list/PluginsAlphaTag.tsx`、`plugins-search.ts`、`settings-navigation-remote-sections.ts`、`PluginsSectionDescription.tsx`、`zh.json`：`Alpha 版` / `ALPHA 版` 徽标改为蓝色 **`Windows`** 徽标，提示文案与描述中的 `Orca` 改为 `Coco`。
- **统一 Windows 兼容判定引擎**：
  - `src/shared/plugins/platform/plugin-windows-compatibility.ts`（新增）与 `plugin-windows-compatibility.test.ts`（新增，3/3 通过）：校验元数据（剔除 `macOS only`、`macOS 原生`、`Linux only`、`macOS and Linux`、`Orca.app`、`systemd-inhibit` 等，放行跨平台及显式支持 Windows 的插件）与入口脚本源码（拦截无 `win32` 兼容分支的 `osascript` / `pbcopy` / `launchctl` / `systemd-inhibit` / `open -a`）。
- **目录彻底剔除 & 自定义安装强拦截**：
  - `src/main/plugins/catalog/plugin-marketplace-service.ts`：`listCachedPlugins` 与 `findPlugin` 直接剔除所有不适配 Windows 的目录项。
  - `src/main/plugins/installation/plugin-install-staging.ts`、`plugin-error-presentation.ts`、`PluginInstallDialog.tsx`：本地目录与 Git URL 自定义安装经 `inspectPluginInstallTree` 校验 manifest + `manifest.main` 源码，不适配 Windows 直接拦截并展示中文原因。
- **GitHub 热门 Windows 插件 4 分类精选区**：
  - `src/renderer/src/components/plugins/catalog/WindowsCuratedPluginsSection.tsx`（新增）& `PluginManager.tsx`：挂载于插件页顶部，按「智能体与效率 / 开发与 Git / 编辑器与文档 / 外观与图标」4 类展示 GitHub 官方与社区库中精选 Windows 插件，直接复用原版 `CatalogCard` 一键安装。

### 14.4 本轮验证记录与用户偏好提醒

- **已实测通过**：`vitest run src/shared/plugins/platform/plugin-windows-compatibility.test.ts --maxWorkers=1`（3/3）；全量 5 工程 typecheck（0 错误）；`run-electron-vite-build.mjs`（30.21s，preload 沙箱校验 OK）。
- **未验证**：插件页最新改动重启后的桌面端目视与交互验收、全量 vitest、`build:win` 重新出包。
- **协作红线**：能从 `pingdotgg/t3code` 或 `stablyai/orca` 开源源码拿来微调的优先复用；禁止并发多个重型构建/高 worker 测试；AI 接口/CLI 严守合规红线；不要每步自动派 Codex 审核，仅在用户明确拍板后再按需派单。
