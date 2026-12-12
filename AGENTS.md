# Coco 专属规则(零重复全局)

- **身份与隔离**:`Coco`(`app-web-ui, design-media`),仅 Windows;编辑限 `D:\软件\coco` 与 `D:\软件\豆包\下载\Coco\`,禁碰正式版 Orca(`*\Programs\orca`/`%APPDATA%\Orca` 及进程)。
- **发行版与开发态**:排查/设计/默认值站"GitHub装包干净Windows"视角,禁局限本机;开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`,禁抢焦(`show()`/`bringToFront()`/`app.focus()`)。
- **2026 防封 ToS**:禁提取/转发订阅 OAuth Token/Cookie 反代;订阅仅本机原样拉起未改官方 CLI(`claude`/`codex`/`agy -p` 或 `stdio`/ACP/真 PTY);定时任务必走官方 API Key;禁高频轮询私有额度;网页端仅内置浏览器人工访问。
- **原型先行**:改 UI/功能先改 `D:\软件\豆包\下载\Coco\proto-src\` 跑 `build-prototype.mjs` 合成预览拍板再封装。
- **瘦主窗防烧**:主窗单线防翻倍:①>=3文件调研派1个`research`(`flash`,回<=1.5KB摘要);②写码`self`默认不自动派(批准重活<=1,微调/嵌套禁);③原型拍板后`/compact`或新窗再封装;④`coco-codex-shell.css`/大文件先搜行号<=120行切片,多态实拍拼图单读,日志仅错段。
- **会话迁移**:阶段收尾自检上下文(读真实指标或按体积估,禁编造);达 >=60% 或 >=380k tokens(孰低)禁中途硬断,先标准收口(更 `STATE_LOG`/`HANDOFF.md`+记忆自检),文首标依据提示新窗,文末附交接指令。

## 质量红线

<!-- PROFILE_RULES_START -->

- **测试禁令(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读 UI 实拍);**不限 Antigravity 研发态按上条派受控子代理**。
- **机械门禁**:收口跑 `corepack pnpm check:changed`;迭代仅精准单测(`--maxWorkers=1`)/`oxfmt`/`oxlint`/`oxlint-design-system`/单端 `typecheck`;禁 `--no-verify`;打包核 `config/electron-builder.config.cjs` 排 `.coco-dev-profile`/`.project-memory`/根文档。
- **设计系统与壳层**:永锁纯净 v2 浅色壳(`src/renderer/src/components/coco-codex-shell/`,`shellEnabled: true`),禁加回"切回经典Orca外壳"或输入托盘"此计算机";色板以 `DESIGN.md`/`coco-codex-shell.css` 为真源,循 `docs/STYLEGUIDE.md` 与 `config/oxlint-design-system.json`。
- **验真与风格**:单测测高价值不变量;UI/动效无弹窗实拍并 `read_file` 读图;优先复用,1 行注释写 _why_,按领域命名避 `utils`/`misc`。

<!-- PROFILE_RULES_END -->
