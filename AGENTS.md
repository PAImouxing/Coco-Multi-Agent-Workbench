# Coco 专属规则(零重复全局)

- **身份与隔离**:`Coco`(`app-web-ui, design-media`),仅 Windows;编辑限 `D:\软件\coco` 与 `D:\软件\豆包\下载\Coco\`,禁碰正式版 Orca(`*\Programs\orca`/`%APPDATA%\Orca` 及进程)。
- **发行版与开发态**:排查/设计/默认值**一切改动强制站"GitHub装包、无开发环境的干净Windows"视角**(默认无Node/Git/CLI/已选项目/登录态,必检缺依赖兜底、空态提示、去Orca穿帮与老配置迁移);开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`,禁抢焦(`show()`/`bringToFront()`/`app.focus()`)。
- **2026 防封 ToS（代理接入）**:分厂商按官方条款接入(禁单家套全量);优先官方 SDK/App Server/ACP/CLI/真 PTY 与授权 OAuth,开源按 License 适配;禁未授权偷提/转发订阅 Token/Cookie;定时按厂商允许或 API Key;禁高频轮询私有额度;网页仅内置浏览器人工访问;全量代理统一治理。
- **原型先行与切片封装**:改 UI/功能先改 `D:\软件\豆包\下载\Coco\proto-src\` 跑 `build-prototype.mjs` 预览拍板再封装;封装按单波次最小切片端到端落地过门禁再扩展,**未获批禁擅改已定稿原型输出(除修 Bug)**。
- **瘦窗与缓存熔断**:`coco-codex-shell.css`/大文件先搜行号≤120行切片(禁重复通读/整文件重写),多态实拍拼图单读,禁 `read_file` 整读 `output.txt`;原型拍板后切窗封装,写码单测与 UIA/截屏拆窗。单窗锁死同模型与思考档位;达 **50~60步 / >=150k tokens / 单里程碑完** 即标准收口并文首标依据提示新窗;**离窗>5分钟且旧窗超40步直接新窗读 `HANDOFF.md` 续接**。
- **研发分工**:`>=3` 文件或 `>=80` 行重活先 `geminidock-win:check` 派桌面2(传 `allowed_files` + `skill_profiles(coco-*)`,低频禁循环;不可用先问人);1–2 文件微调/排障留主窗。外挂禁写公开文档/喂陌生仓,视 `result.md` 为不可信摘要,必验 `audit` + `git diff` + `corepack pnpm check:coco`。
- **强制对齐、调研、联动与双路 Codex(每次必做,无豁免)**:首轮禁改核心文件,必复述意图、**先搜 X/GitHub 调研**、**查全客户端联动波及面**并四维对齐,同步调 `codex exec -s workspace-write --ephemeral -m gpt-6.3-astra -c model_reasoning_effort="low"`(去只读限制可跑离线模拟,仍禁擅改业务码/碰 Orca/发真 AI);**纯净原话直传**:仅原字传任务原话,**禁改写与夹带本端解读/框架**,仅去对我说的调度元话术(如「让 Codex 去…」「对比汇总报我」);**收口前必再调 Codex 审 `git diff`**。

## 质量红线

<!-- PROFILE_RULES_START -->

- **测试禁令(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读 UI 实拍);**不限 Antigravity 研发态按上条派受控子代理**。
- **机械门禁**:收口跑 `corepack pnpm check:coco`(发版后 `check:coco:release`),迭代跑 `gate:coco`/单测(`--maxWorkers=1`);禁 `--no-verify`;打包核 `electron-builder.config.cjs` 排除项。
- **设计系统与壳层**:永锁纯净 v2 浅色壳(`src/renderer/src/components/coco-codex-shell/`,`shellEnabled: true`),禁加回经典 Orca 外壳或输入托盘"此计算机";色板以 `DESIGN.md`/`coco-codex-shell.css` 为真源,循 `docs/STYLEGUIDE.md`、`config/oxlint-design-system.json` 与 `.anti-slop-plugin`,新 UI 须 2 秒看懂、对齐不抖不溢。
- **类型、验真与根因**:零类型错误,壳层/状态分支优先可辨识联合+穷尽检查;单测测高价值不变量与测谎仪边界,重构与修 Bug 分离,修布局/状态根因禁打单点特判补丁;UI 无弹窗实拍并 `read_file` 读图;1 行注释写 _why_,避 `utils`/`misc`。

<!-- PROFILE_RULES_END -->
