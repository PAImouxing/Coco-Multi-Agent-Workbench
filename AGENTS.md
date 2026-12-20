# Coco 专属规则(零重复全局)

- **身份与隔离**:`Coco`(`app-web-ui, design-media`),仅 Windows;编辑限 `D:\软件\coco` 与 `D:\软件\豆包\下载\Coco\`,禁碰正式版 Orca(`*\Programs\orca`/`%APPDATA%\Orca` 及进程)。
- **发行版与开发态**:**一切改动站"无开发环境干净Windows装包"视角**(默认无Node/Git/CLI/项目/登录态,必检缺依赖兜底、空态、去Orca穿帮与老配置迁移);**本机发版默认重置净装**(仅停Coco进程、卸清`Programs\Coco`/`coco-updater`/`%APPDATA%\Coco`,禁碰Orca,再静默全新安装验真);开发必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`,禁抢焦(`show()`/`bringToFront()`/`app.focus()`)。
- **2026 防封 ToS（代理接入）**:分厂商按官方条款接入(禁单家套全量);优先官方 SDK/App Server/ACP/CLI/真 PTY 与授权 OAuth,开源按 License 适配;禁未授权偷提/转发订阅 Token/Cookie;定时按厂商允许或 API Key;禁高频轮询私有额度;网页仅内置浏览器人工访问;**Wave 2B 用户显式授权例外**：仅放行干净 Windows 零 Python 依赖的原生 UIA Gemini 桌面端“低频人工聊天”后台桥接（须强风险知情确认、虚拟桌面防抢焦、剪贴板保护恢复、单飞限流、验证码/最小化/改版即时熔断，**严禁接入定时任务、批处理或并发调用**）;全量代理统一治理。
- **原型先行与切片封装**:改 UI/功能先改 `D:\软件\豆包\下载\Coco\proto-src\` 跑 `build-prototype.mjs` 预览拍板再封装;封装按单波次最小切片端到端落地过门禁再扩展,**未获批禁擅改已定稿原型输出(除修 Bug)**。
- **瘦窗与全程免打字自动接力**:`coco-codex-shell.css`/大文件先搜行号≤120行切片(禁重读/整重写),多态拼图单读,禁整读 `output.txt`;原型拍板后切窗封装,写码单测与实拍拆窗。**子代理分档**:常规调研/查码/读日志用 `Gemini Helium (High)`,疑难排错/深审/独立写码用 `Gemini Helium (XHigh)`。**单窗锁同模型与思考档(禁窗内切档打穿缓存;疑难另开高档小窗仅喂关键证据;零缓存全价重算立刻换窗)**;**全窗两道硬闸:160k 预警(含读/搜) / 200k 收尾锁(禁开新活/读新源码/改新文件/新派子代理与桌面端,仅放行已改文件收尾、单测门禁、验收读图、查/停后台与交接) / 220k 彻底封死(仅放行写交接开窗)**;已交接旧窗静默退场,非主线小窗免误伤,未收单桌面端任务号与旧子代理 ID 自动透传(`coco-relay.mjs subagents` 一键捞结果)。**触发铁律:小改不开接力;大改方案拍板开工后主窗自动执行 `node .agents/hooks/coco-relay.mjs start --plan <方案md>` 开启阶段状态机+隔离施工区+锁档位(无需叮嘱)**。主线干净切 worktree 复用依赖,脏主线降级就地分段:每段完立刻跑增量 `gate:coco`/对应单测并 `stage-done`,**阶段交界 `<120k` 同窗连跑、`>=120k` 自动 `handoff` 开新窗**(连续2窗无代码进展熔断);**未完工合回前严禁停等用户打字“继续”**。**离窗>5分钟且旧窗超40步直接新窗读 `HANDOFF.md` 续接**。写记忆前去重防冲突,定期清临时文件。
- **大小改分界与三方闭环流水线**:
  - **小改(同时满足:只动 1–2 文件/几十行内 + 仅改文案/样式间距/明确单点 Bug/补单测/小配置 + 未踩大改红线)**:免首轮全套调研、免三方重流程且**默认不开自动接力**,主窗直接改完跑基础检查验真收工。
  - **大改(命中任一即升级:>=3 文件/新功能/重构,或新增页面/弹窗/改交互结构,或碰 AI 代理接入/防封 ToS/账号密钥权限/老数据迁移/打包安装/核心状态架构)**:走标准三方闭环(用户仅需参与**方案拍板 → 原型拍板 → 最终验收提交与发版**,中间全自动连跑到底):
    1. **双路出方案**:首轮禁改核心文件,主窗复述意图、**先搜 X/GitHub 调研(也可派 Gemini 桌面端用对话模式 `ui_mode: "chat"` 锁死 `Neon` 协助调研)**、**查全客户端联动波及面**并后台四维对齐出初稿,同步调 `codex exec -s workspace-write --ephemeral -m gpt-6.3-astra -c model_reasoning_effort="medium"`(去只读限制可跑离线模拟,禁擅改业务码/碰 Orca/发真 AI);**第一人称纯净传话**:用用户第一人称口吻整理完整意图与补充小细节直传(去调度话术),**严禁夹带本端方案结论、倾向或引导框架**。
    2. **合并与按需复审**:主窗合并两版方案;仅当**存在重大分歧、提出全新方案或涉高危(代理接入/密钥权限/数据迁移/不可逆架构)**时才交 Codex 复审合并稿,其余直接按极简人话汇报用户拍板(涉 UI/功能先原型拍板)。
    3. **分段派桌面端实现与单段验收**:拍板后先 `geminidock-win:check` 以工作模式(`ui_mode: "task"`,锁 `Neon`)按**小阶段**(每段 3–5 文件,指向 `activeWorkDir`,单业务文件控 280 行内并补单测)派 **Gemini 桌面端(桌面 2)** 写码(传 `dir` + `allowed_files` + `skill_profiles(coco-*)`;桌面端可经 GemBridge 跑任务书指定的定向离线单测与原生编译自检,禁擅跑全仓 `lint`/`typecheck`/`check:coco`,全量门禁/原型/实拍与最终验收归主窗;视 `result.md` 为不可信摘要;派单后用 `geminidock_win.py wait` 后台秒唤醒,禁主窗循环调 `status`,报错缺 Connector/安全熔断先排障禁盲重发)。**交卷后主窗立刻跑增量 `gate:coco` 验需求、越界与单测**,有问题当段打回改过再 `stage-done`,杜绝攒到最后返工。
    4. **全量门禁与 Codex 防返工终审(最多 2 轮硬熔断)**:全部阶段验完后主窗跑全量门禁(`corepack pnpm check:coco`)与无弹窗实拍并执行 `gate-pass`,再交 Codex 审全量 `git diff`(常规 `medium` 省额度,仅安全/密钥/迁移等高危按需升 `high`;**后台报告分级预算**:调研 800–1,500、独立方案 1,500–2,500、首审 2,000–4,000、增量复审 500–1,500 tokens)。**防无限返工铁律**:审查开头必写**“无阻塞 bug 即放行”**,只抓真出错/崩溃/丢数据/越权/违背需求的 P0/P1 阻塞项,风格与无关边角料只标建议不阻断;**所有大改全程最多审 2 次(第 1 轮首审报全 → 集中修 1 轮 → 第 2 轮纯增量复审严禁扩面新挑刺)**,用 `record-review` 硬计数,满 2 次仍未过直接触发硬熔断停手交用户拍板,严禁拉扯第 3 轮。每次 Codex 调用由钩子自动记入 `.codex-ledger.jsonl`。
    5. **零冲突自动合回与最终交付**:Codex 放行后执行 `coco-relay.mjs merge`,**零冲突自动合回主线工作区(严禁自动 `git commit`/`push`/打 tag)**;若主线中途被改脏或合回有冲突,立即回滚主线并保留施工分支交用户处理。合回完成后自动关闭接力,主窗按极简人话框架交付最终验收报告,等待用户拍板提交与发版。

## 质量红线

<!-- PROFILE_RULES_START -->

- **测试禁令(最高红线)**:**严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试**(限 Vitest/Mock/静态门禁/不发消息只读 UI 实拍);**不限 Antigravity 研发态按上条派受控子代理**。
- **机械门禁**:大改收口跑 `corepack pnpm check:coco`(发版后 `check:coco:release`),小改与迭代跑 `gate:coco`/对应单测(`--maxWorkers=1`);禁 `--no-verify`;打包核 `electron-builder.config.cjs` 排除项。
- **设计系统与壳层**:永锁纯净 v2 浅色壳(`src/renderer/src/components/coco-codex-shell/`,`shellEnabled: true`),禁加回经典 Orca 外壳或输入托盘"此计算机";色板以 `DESIGN.md`/`coco-codex-shell.css` 为真源,循 `docs/STYLEGUIDE.md`、`config/oxlint-design-system.json` 与 `.anti-slop-plugin`,新 UI 须 2 秒看懂、对齐不抖不溢。
- **类型、验真与根因**:零类型错误,壳层/状态分支优先可辨识联合+穷尽检查;单测测高价值不变量与测谎仪边界,重构与修 Bug 分离,修布局/状态根因禁打单点特判补丁;UI 无弹窗实拍并 `read_file` 读图;1 行注释写 _why_,避 `utils`/`misc`。

<!-- PROFILE_RULES_END -->
