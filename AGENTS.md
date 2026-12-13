# Coco 专属规则(零重复全局)

- **身份与隔离**:`Coco`(`app-web-ui, design-media`),仅 Windows;编辑限 `D:\软件\coco` 与 `D:\软件\豆包\下载\Coco\`,禁碰正式版 Orca(`*\Programs\orca`/`%APPDATA%\Orca` 及进程)。
- **发行版与开发态**:排查/设计/默认值站"GitHub装包干净Windows"视角,禁局限本机;开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`,禁抢焦(`show()`/`bringToFront()`/`app.focus()`)。
- **2026 防封 ToS**:禁提取/转发订阅 OAuth Token/Cookie 反代;订阅仅本机原样拉起未改官方 CLI(`claude`/`codex`/`agy -p` 或 `stdio`/ACP/真 PTY);定时任务必走官方 API Key;禁高频轮询私有额度;网页端仅内置浏览器人工访问。
- **原型先行**:改 UI/功能先改 `D:\软件\豆包\下载\Coco\proto-src\` 跑 `build-prototype.mjs` 合成预览拍板再封装。
- **瘦主窗防烧**:主窗单线防翻倍:①>=3文件调研派1个`research`(`flash`,回<=1.5KB摘要);②写码`self`默认不自动派(批准重活<=1,微调/嵌套禁);③原型拍板后`/compact`或新窗再封装;④`coco-codex-shell.css`/大文件先搜行号<=120行切片,多态实拍拼图单读,日志仅错段。
- **研发分工(GeminiDesk 必检闭环)**:
  - **必派条件**:凡 `>=3` 文件或 `>=80` 行独立编码/重构/批量单测重活,主窗**必先调 `geminidock-win:check`** 核验桌面2 Gemini 展开与本机 `GemBridge` 就绪(若仅落在对话模式由 `dispatch` 自动后台切回任务模式,不阻断),就绪后以 `no_wait: true` + `gembridge_hint: true` + `allowed_files` + 按需 `skill_profiles`(`coco-*`,低频大包禁高频刷小改)派活写盘;1–2 文件微调、紧耦合排错、发版/记忆收口主窗直改。仅当 `minimized: true`/未启动/冷却熔断/`GemBridge` 不可用时,**必先提示用户确认再降级**,禁静默跳过或抢鼠标/焦点。
  - **红线与验收**:`geminidock-win`/`GemBridge` 仅属本机个人研发外挂(**严禁写入 Coco 源码或打包进发行版**);`GemBridge` 仅授权 `D:\软件\coco` 且优先 `--standard`(禁自由 Shell)并留改前快照;确认卡按分级审批(低风险 `approved_by="agent"` 自主判,高危必问人 `human`),跑偏用 `followup(interrupt=true)` 或 `cancel`;任务书强制禁 Gemini 跑 Coco 发真实 AI 测试、禁 `git commit/push`、禁碰 Orca;**每次交活后主窗必核 `audit`(越权/`[REDACTED]`)+审完整 `git diff` 并跑 `corepack pnpm check:coco` 收口**。
- **会话迁移**:阶段收尾自检上下文(读真实指标或按体积估,禁编造);达 >=60% 或 >=380k tokens(孰低)禁中途硬断,先标准收口(更 `STATE_LOG`/`HANDOFF.md`+记忆自检),文首标依据提示新窗,文末附交接指令。

## 质量红线

<!-- PROFILE_RULES_START -->

- **测试禁令(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读 UI 实拍);**不限 Antigravity 研发态按上条派受控子代理**。
- **机械门禁**:收口跑 `corepack pnpm check:coco`(脱钩Orca噪声,含6项护栏/合规/记忆严检;发版后跑 `check:coco:release`);迭代跑 `gate:coco`/单测(`--maxWorkers=1`);禁 `--no-verify`;打包核 `electron-builder.config.cjs` 排除项。
- **设计系统与壳层**:永锁纯净 v2 浅色壳(`src/renderer/src/components/coco-codex-shell/`,`shellEnabled: true`),禁加回"切回经典Orca外壳"或输入托盘"此计算机";色板以 `DESIGN.md`/`coco-codex-shell.css` 为真源,循 `docs/STYLEGUIDE.md` 与 `config/oxlint-design-system.json`。
- **验真与风格**:单测测高价值不变量;UI/动效无弹窗实拍并 `read_file` 读图;优先复用,1 行注释写 _why_,按领域命名避 `utils`/`misc`。

<!-- PROFILE_RULES_END -->
