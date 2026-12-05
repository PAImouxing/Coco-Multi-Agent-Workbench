<h1 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench"><img src="../../resources/build/icon.png" alt="Coco" width="64" valign="middle" /></a> Coco
</h1>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-08C?style=flat" alt="许可证: MIT" />
  <img src="https://img.shields.io/badge/Windows-x64-4493F8?style=flat" alt="支持平台：Windows x64" />
  <img src="https://img.shields.io/badge/%E5%90%88%E8%A7%84%E9%A2%9D%E5%BA%A6%E7%9C%8B%E6%9D%BF-ToS--Compliant-10B981?style=flat" alt="合规额度看板" />
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <strong>简体中文</strong></sub>
</p>

<h2 align="center">面向 Windows 的独立多智能体编程工作台</h2>

<p align="center">
  <strong>Coco</strong> 是基于 <a href="https://github.com/stablyai/orca">Orca</a> 并结合
  <a href="https://github.com/pingdotgg/t3code">T3 Code</a> 理念定制的独立桌面客户端。
  直接使用你本机已登录的编码智能体（Antigravity、Codex、Claude Code 等任意 CLI 代理），
  在同一工作台中完成多 Worktree 并行开发、原生 Diff 审阅、合规额度观测与本机离线 Token 消耗分析。
</p>

<h3 align="center">
  <a href="https://github.com/PAImouxing/Coco-Releases/releases"><ins>下载 Windows 安装包</ins></a>
</h3>

<p align="center">
  <a href="#核心特性">核心特性</a> · <a href="#更新日志">更新日志</a> · <a href="../../CHANGELOG.md">完整更新说明</a> · <a href="https://github.com/PAImouxing/Coco-Releases/releases">Releases</a>
</p>

---

## 核心特性

| 特性                             | 说明                                                                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **顶部常驻自适应额度看板**       | 独立固定在右侧栏顶部（原「文件 / 代理会话历史」区域整体下移），支持一键折叠/展开、底部水平分隔线自由拖拽调高度，并随右侧栏宽度自动响应式重排，窄栏不溢出、宽栏自动舒展。 |
| **严格遵循官方条款（ToS 合规）** | 彻底切断伪造 `User-Agent` 与未公开私有接口抓取；仅通过官方 CLI（`agy`）、官方本地 RPC（`codex app-server`）或会话被动回传观测额度，并提供官方账单页直达入口。            |
| **纯离线本机 Token 消耗趋势**    | 借鉴 `ccusage` 思路，零额外扫盘开销直接汇总本机会话日志，展示今日 / 近 7 日 Token 与会话统计、7 日柱状图及按模型 Top 5 分布。                                            |
| **多智能体并行 Git Worktree**    | 一键将不同任务拆分到隔离的 Git Worktree 中，让多个编码智能体并行开发、构建与测试，互不干扰。                                                                             |
| **Chat UI 与原生终端无缝切换**   | 既可在结构化对话界面中操控智能体，也可随时切回原始 CLI 终端，上下文完整保留。                                                                                            |
| **原生 Diff 审阅与 Git 闭环**    | 直接在客户端内审阅变更代码、按行批注并回传智能体修复，支持快速生成 Commit 与 PR。                                                                                        |
| **自由分屏与内置浏览器拾取**     | 智能体、终端、代码编辑器、Diff 与内置浏览器任意分屏组合，支持 Design Mode 拾取页面元素与样式发给智能体。                                                                 |
| **完全独立的 Windows 客户端**    | 独立安装目录（`%LOCALAPPDATA%\Programs\coco`）、独立应用身份（`com.coco.desktop`）、独立数据目录（`%APPDATA%\Coco`）与独立更新源，与本机其他客户端零冲突。               |

---

## Coco 专属定制亮点

相比上游默认版本，Coco 重点强化了 Windows 体验与合规可控性：

- **独立常驻额度分栏**：打开右侧栏即可直接查看额度与消耗趋势，自动记忆折叠状态与面板高度。
- **合规底座加固**：移除 Claude / Codex 两条非官方私有接口主动轮询路径，所有数据来源透明可审计。
- **品牌与运行环境彻底隔离**：完全切断与上游仓库的自动更新、外链与 Windows 应用标识耦合。
- **设置项精简去噪**：清理 Windows 独立构建下缺少服务端模板而报错的实验性开关（如不可用的 WSL 主机项）。

---

## 支持的编码智能体

兼容你本机安装的**任意终端 CLI 编码智能体**：

<p>
  <a href="https://antigravity.google/docs/getting-started?tab=cli"><kbd>Antigravity</kbd></a> &nbsp;
  <a href="https://github.com/openai/codex"><kbd>Codex</kbd></a> &nbsp;
  <a href="https://docs.anthropic.com/claude/docs/claude-code"><kbd>Claude Code</kbd></a> &nbsp;
  <a href="https://cursor.com/cli"><kbd>Cursor CLI</kbd></a> &nbsp;
  <a href="https://opencode.ai/docs/cli/"><kbd>OpenCode</kbd></a> &nbsp;
  <a href="https://docs.cline.bot/cline-cli/overview"><kbd>Cline</kbd></a> &nbsp;
  <a href="https://github.com/QwenLM/qwen-code"><kbd>Qwen Code</kbd></a> &nbsp;
  <a href="https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli"><kbd>GitHub Copilot CLI</kbd></a> &nbsp;
  <kbd>+ 任意终端 CLI 智能体</kbd>
</p>

---

## 安装方式

### Windows（x64）

1. 前往 [Releases 页面](https://github.com/PAImouxing/Coco-Releases/releases) 下载 `coco-windows-setup.exe`。
2. 双击运行安装（或使用 `/S` 参数静默覆盖升级）。
3. 默认安装至 `%LOCALAPPDATA%\Programs\coco\Coco.exe`，配置与数据保存在 `%APPDATA%\Coco`。

---

## 本地开发与校验

### 环境依赖

- **Windows 10/11（x64）**
- **Node.js `v24.x`**（实测 `v24.22.3`）+ **pnpm**（Corepack）
- **Visual Studio 2022 Build Tools**（C++ 组件）与 **Python 3.12**（编译原生模块）

### 常用命令

```powershell
# 安装依赖
corepack pnpm install

# 全量 TypeScript 类型检查
corepack pnpm run typecheck

# 精准运行额度看板单元测试（控制并发与内存）
.\node_modules\.bin\vitest.cmd run src/renderer/src/components/right-sidebar/quota --maxWorkers=1
```

> **隔离提示**：在本机同时存在安装版 Coco 时，开发态启动请务必附带 `--user-data-dir=".coco-dev-profile"`，避免污染日常使用数据。

---

## 更新日志

### v1.1.8

- **6 套官方内置动态视频皮肤预设（「3 亮 + 3 暗」开箱离线秒播）**：内置 6 套 1080p 动态壁纸与开机视频（`明日香 · 午后暖阳`、`初音 · 虚与实`、`情绪 · 异世界`、`露西 · 赛博冷雾`、`魔法少女小圆 · 星穹`、`SORA · 觉醒`，总计约 33 MB），全站三栏与输入框通过规范 CSS Token 统一呈现高通透磨砂玻璃融色。
- **双轨视频开机 + 0.8s 能量光帘转场 + 后台 0fps 节能**：默认每次冷启动全窗播放内置开机视频并经能量光帘无缝切入循环动态壁纸，支持随时秒跳过与防卡死兜底、可选极光数据光雨、后台自动暂停，控制台提供壁纸亮度/磨砂通透度双滑块与本地视频自定义覆盖。

### v1.1.4

- 全面移除旧版 6 套预设，全新上线 **9 套动漫角色主题工作台**（每套均配浅色 + 深色双色板、侧栏渐变、工业斜纹与扫描光束）：**绫波丽·零号机（默认）**、**初音未来·Miku 01**、**明日香·贰号机**、**初号机·紫绿机甲**、**芙莉莲·苍月魔法**、**02·绯红樱刃**、**雷姆·冰蓝星夜**、**露西·赛博夜城**、**五条悟·无量空处**。
- 为 9 个角色分别定制专属原创 **矢量线稿暗纹**、**开机同步仪式**（能量液面、同步率圆环、6 段日/中双语台词、角色化语音播报 + 9 套 Web Audio 合成音效，支持 `Esc` 秒跳过与多种触发策略）。
- 外观设置新增按角色独立保存的本机私人素材挂载（自选线稿图 / 驾驶员头像 / 开机语音 WAV/MP3）。

### v1.1.3

- **全入口支持选择代理的「具体模型 + 思考深度（effort）」**：新建群组（自定义成员 / 预设模板）与群详细设置页（核心三岗位 / 员工编辑弹窗）全部新增具体模型与思考深度联动下拉，实时探测本机账号可用模型（含 Antigravity / Codex / Claude 等），并真实透传至原生多 Bot 群聊生效。
- **允许删除最后一个群组 + 0 群空态**：解除「至少保留 1 个群组」的限制，删空所有群组后不再偷偷复活默认群，侧边栏与配置页均展示简洁的「暂无群组，点击新建」引导。

### v1.1.2

- **界面统一更名为「群组」**：左侧栏、新建弹窗、配置工作台与 `Bots` 托管群右键菜单统一精简为 **「群组」**，底层本地存储键 100% 向后兼容。
- **新建群组支持「自定义成员 + 预设模板」双模式**：新增 **「自定义成员」** 标签页，可自由添加任意数量（1 / 2 / N 位）群成员并逐位设置名称、角色、模型与只读/可写权限；同时保留 **「从预设模板选」** 快捷入口，按需一键切换。

### v1.1.1

- **「多模型协同」聊天优先交互**：左侧栏点击协同群**左键直接秒开真实多 Bot 群聊**（首次自动同步物化，含暂不支持原生 Bot 模型时显式提示并回落至群详细设置，内置连点锁防重复建群）；**右键菜单**提供「进入群聊 / 群详细设置… / 单会话发起 / 删除群组」，`Bots` 侧边栏托管群右键同步直达「协同群详细设置…」。
- **Skill 安装器双入口 frontmatter 强校验**：远端安装与本地写入 Skill 前统一校验合法 YAML frontmatter（必须声明非空 `name` 与 `description`），从源头杜绝损坏 `SKILL.md` 落盘污染全局技能目录。

### v1.1.0

- **真实多 Bot 群聊协同（桥接原生 `BotGroup` 引擎）**：支持将「多模型协同」群组与 Bot 员工一键物化并增量同步为原生多 Bot 群聊房间，默认总指挥主导（可切仅 `@` 点名 / 全员并发），自动注入岗位读写权限边界并支持删群安全回收托管资源。
- **群组「单会话发起」闭环**：自动校验同步、归一化匹配或自动挂载绑定项目目录，用总指挥模型新开会话并预填启动口令至输入框。
- **内置「一键环境体检与自愈中心」**：并行检测本机代理 CLI 与登录态、5 秒 GitHub/代理网络连通性、旧版全局冲突技能残留与绑定目录健康度，提供一键清理与脱敏诊断报告导出。
- **右侧栏群组 Token 分布与高占用压缩提醒**：按协同群组/项目聚合展示本机 Token 消耗，并在上下文占用 `>= 75%` / `>= 90%` 时于标题栏被动提示并支持一键复制 `/compact`。

### v1.0.10

- **多群组物理隔离「多模型协同」工作台**：左侧栏升级为与 `Bots >` 同级的 `多模型协同 >` 可折叠分组 + `+` 新建；创建协同自动建群、自动生成 3 位初始 Bot 员工并拉入群、自动初始化群独立记忆库（在线读写 `BASELINE.md`/`STATE_LOG.md`，永不覆盖）；内置 8 项独立群规则 + 自定义行为规则 + 独立 Bot 员工库（支持拉入原生 `Bots`）+ 一键复制启动口令 + 脱敏 JSON 导入导出（无损迁移旧配置）。
- **彻底防混乱与防污染工程加固**：
  - 绑定项目目录的群 Skill **仅写项目内目录（零全局污染）**，并自动去重写入 `.git/info/exclude` 不污染 `git status`；头部支持一键清理旧版全局冲突技能 `coco-multi-model-team`。
  - 核心三岗位与初始 3 员工双向联动防 `SKILL.md` 精分；换模型/换目录/删群自动清僵尸 Skill；同项目多群自动隔离记忆至 `.project-memory/groups/<groupId>/`。
  - 左侧群列表支持项目级同步绿点，顶部支持「有未同步改动」提醒，删群/永久删员工增加行内二次确认，员工库按本群/公共分层，建群按本机已装代理智能推荐模板。
- **全盘体检盲区修复**：Skill 市场自动同步本机已安装代理全局目录；上下文护栏开关增加已知会话核验防孤儿键并标注 `本会话`/`全局`；补充 Chrome 127+ `v20` 加密说明、MCP 生效提示及非 Coco 宿主降级说明。

### v1.0.9

- **右侧栏上下文护栏真开关（与 `agy-dart` 实时双向互通）**：将「护栏与存储健康」中的「CLI 过滤」「读去重」升级为真实可点击开关，主进程直接按 `agy-dart` 原生键规则读写 `~/.agy-dart/context.db` 的 `meta` 表（支持当前会话与全局作用域、`PRAGMA busy_timeout` 防锁及 `config.json` 硬禁用显式拦截），与 `agy-dart` 面板实时互通。
- **左侧栏新增独立「多模型协同」预设模块**：锚定在 `Bots` 正上方，内置三强/双模型快捷模板与三岗位自由选配（总指挥 / 军师顾问 / 执行与审查），一键同步写入 `~/.agents/skills` 及各所选代理真实技能目录并自带 Coco 原生 `orchestration` 派发契约。
- **全仓库可见品牌残留彻底清理与中文误伤修复**：统一空状态正中央大字 `ORCA` → `COCO`（含全部 11 个语言包），清理 Windows 系统托盘提示、主窗口默认标题、最小化托盘通知、推送标题及主进程 fallback 中的 `Orca` 残留，补清 `de.json`/`ko.json` 39 条漏网并修正 `zh.json` 两处 `orca.yaml` 误伤。

### v1.0.8

- **左侧栏新增「插件市场」与「Skill 市场」**：在左侧栏顶部（`Bots` 上方）新增双市场常驻入口，打开全屏清爽双市场视图，支持分类胶囊筛选、关键词搜索、已连接/已安装过滤与 3 列自适应卡片网格。
  - **插件市场**：内置 22 个 GitHub 官方/高星开源 MCP 插件（飞书、钉钉、Notion、Slack、Linear、GitHub、Context7、Playwright、Chrome DevTools、PostgreSQL、Supabase、Cloudflare、Figma 等），直接接入 Coco 原生 MCP 配置，免配置插件一键直连、需密钥插件弹窗填写后写入。
  - **Skill 市场**：内置 22 个来自 `obra/superpowers` 与 `anthropics/skills` 的高星开源 Agent Skills（涵盖研发工程、调试测试、Word/PDF/PPT/Excel 文档处理、前端设计、产品规划与工作流），自动继承 Coco 代理从 GitHub 拉取真实 `SKILL.md` 安装至 `~/.agents/skills`，支持在线源码预览与一键卸载。
- **自定义 Chrome / Chromium 数据目录与多账户识别**：在「设置 / 浏览器 → 会话和 Cookie」新增「自定义 Chrome / Chromium 数据目录」管理（支持多开 `--user-data-dir` 与便携版 Chrome，选中子目录自动向上识别 `User Data` 根目录并走 DPAPI 解密），Profile 菜单自动拼接登录邮箱方便区分，并补充多 Google 账号独立配置文件切换引导。
- **设置页减负与去重**：
  - 「设置 / 代理」中的「已安装」与「可安装」分组支持折叠并记忆偏好（默认折叠可安装列表，搜索命中时自动展开，不丢草稿）。
  - 移除「设置 / 实验性」中的「云虚拟机」模块并强制关闭旧配置残留。
  - 精简「设置 / 高级 → 网络」：删掉与「设置 / 通用 → Coco 客户端网络」重复的代理与绕过规则输入，仅保留「Node.js 下载镜像」并提供一键跳转通用网络设置按钮。

### v1.0.7

- **气泡左滑/右滑关闭手势**：右侧栏顶部「实时消息气泡」与下方「历史会话气泡」均支持按住左滑或右滑跟手滑出关闭（内置垂直滚动方向锁与快扫速度阈值，不误触上下滚动、点击按钮或拖拽标题）。
- **历史会话安全隐藏与一键恢复**：滑走的历史气泡仅安全隐藏（不删本机日志文件，持久化保存），列表顶部同步显示「已隐藏 N 个会话气泡 · 全部恢复」入口，随时一键找回。

### v1.0.6

- **右侧栏 Apple 通知堆叠气泡与一键隔空审批**：在右侧栏「代理会话历史」顶部新增 Apple 通知中心风格的磨砂圆角堆叠气泡区（多条实时事件自动透视叠层、点一下展开/收起，不遮挡主聊天区）。待授权请求永久置顶常驻，原生结构化聊天（Antigravity / Claude / Codex）支持在气泡内直接点一下「允许 / 拒绝」隔空放行，终端代理支持点一下直达对应会话并聚焦处理。
- **会话历史卡片气泡化升级**：将右侧栏「代理会话历史」列表项升级为圆角消息气泡卡片，严格对齐官方设计 Token 与 `SecuritySurface` 安全保护，待授权会话自带快捷处理胶囊。

### v1.0.5

- **去重左上角关于弹窗**：移除左上角 `Coco` 关于浮层底部与设置/左下角菜单重复的「检查更新」操作行，仅保留版本号与魔改说明。
- **补齐仓库更新说明**：在中英文 README 与根目录 `CHANGELOG.md` 新增按版本倒序排列的更新日志。

### v1.0.4

- **新增「Coco 客户端网络」专属代理板块**：在「设置 / 通用」最顶部（标签页上方）新增独立网络设置，支持锁定专属代理线路（`http://`、`https://`、`socks5://` 及系统级加密账密存储），自动同步生效至客户端本体、内置浏览器、自动更新以及 Antigravity / Claude Code / Codex / 终端子进程，确保全程固定出口 IP，防止切 IP 触发风控。
- **一键检测代理连通性与真实出口 IP**：新增隔离临时分区检测按钮，点击即可实测当前代理线路是否连通、真实出口 IP 与往返延迟（ms），不干扰正在进行的会话。

### v1.0.3

- **「上下文」面板支持 `当前 | 全局` 切换（默认只看当前对话）**：顶部右侧新增 `当前 | 全局` 切换胶囊，默认严格按当前激活的 Coco 对话标签页 `session_id` 过滤上下文总览与 `agy-dart` SQLite 节省统计，不再串台显示其他客户端会话或全机历史累计；一键切至「全局」可随时查看整机累计节省与近 5 小时后台安检大盘。
- **内置浏览器新标签页清理**：将内置 Web 标题统一为 `Coco Web`，并自动过滤掉 `Coco.exe` / `Orca.exe` 自身内部配对端口（`6768` / `6770`），只展示真正的项目开发服务器。

### v1.0.2

- **右下角更新卡片无黑框 + 全状态最小化**：彻底移除旧版弹窗外围的黑灰遮罩，保留全透明容器与极淡柔和描边阴影；为「发现新版本」态补齐右上角 `—` 最小化按钮（按 `Esc` 同样最小化），收起后停靠在底部状态栏胶囊，随时一键点回展开。
- **品牌文案统一**：清理更新卡片与底部状态栏更新提示中残留的 `Orca` 文案，统一为 `Coco`。

### v1.0.1

- **看板实时静默刷新与未上报会话识别**：顶部「额度看板 | 上下文」新增展开可见态 45 秒静默轮询与切回窗口即时刷新；区分未上报 Token 会话（显示 `待上报 · N 条消息`）并优先展示 24 小时内有真实 Token 的活跃会话。
- **每次启动必弹更新提醒**：强化未升级至最新版前的启动提醒机制，确保不错过版本更新。

### v1.0.0

- **首个公开发行版**：完全独立的 Windows 桌面工作台（独立安装路径、应用身份与数据目录），接入公开自动更新仓库 [PAImouxing/Coco-Releases](https://github.com/PAImouxing/Coco-Releases)。
- **右侧栏顶部常驻「额度看板 | 上下文」双栏**：支持一键折叠、水平分隔线拖拽调高与宽度自适应；内置严格合规的额度观测、纯离线 7 日 Token 趋势与 Top 5 模型分布、提示词缓存 5 分钟 TTL 倒计时与临期提醒、一键复制交接简报，以及本机 `agy-dart` 纯只读联动诊断。

---

## 致谢与开源协议

- 基于 [Orca](https://github.com/stablyai/orca) 并参考 [T3 Code](https://github.com/pingdotgg/t3code) 魔改。
- 离线 Token 消耗趋势模块设计灵感参考自 [ccusage](https://github.com/ryoppippi/ccusage)。
- 遵循 [MIT License](../../LICENSE) 开源协议，上游代码版权归原作者所有。
