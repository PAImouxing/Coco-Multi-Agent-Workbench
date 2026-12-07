# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-07` | 基线：`v1.4` | 状态：`#75`

## 1. 当前状态快照

- **版本与发版**：`main` 最新发版提交 **`1e740182b04`**（`package.json` `1.2.3` + `CHANGELOG.md`，已推 `coco/main`）；公开仓 `PAImouxing/Coco-Releases` 已正式发布 **`v1.2.3`（Latest）**（含 `coco-windows-setup.exe` `331.26 MB` / `.blockmap` / `latest.yml` 三件套）；本机 `C:\Users\amd\AppData\Local\Programs\coco\Coco.exe` 已静默升级至 `1.2.3.0`；旧动态壁纸改动仍在 `git stash`。
- **「100% 真可用化」3 阶段全部完工并随 `v1.2.3` 发布**：
  1. **阶段 1（`4e6e56930df`）**：主对话直连原生结构化引擎、动态模型目录、参数与附件路径透传、历史真续聊、零假回复。
  2. **阶段 2（`3b2b7c753ca`）**：协同页与侧栏统一接管 `multiModelTeamWorkspace`，清零假群组/假黑板/假方案 A/B，直连真实 `BASELINE.md`/`STATE_LOG.md`、真实 Git Worktree、启动总指挥与原生群聊；定时任务页直连 Runtime RPC（`automation.list/create/update/runNow/delete` + `onChanged`）+ T1 弹窗（标准 RRULE + 官方 API Key 防封闸门）。
  3. **阶段 3（`3b2b7c753ca`）**：自定义中心清零假插件/技能/伙伴，直连真插件、真技能、真 Bots（`useBots` + `openBotHomeTab` + `NewBotDialog`）及诚实空态；原型 [coco-t3-prototype.html](file:///D:/软件/豆包/下载/Coco/coco-t3-prototype.html) 已同步。
- **验收**：`oxfmt`/`oxlint` 172 规则/设计系统门禁/`tsconfig.tc.web.json` + Vitest 16/16 + 只读 UI 5 图实拍（0 错 0 假残留）+ `v1.2.3` `build:win` 与线上四项反查（SHA-256/`latest.yml` 逐字节一致/`releases/latest` 302/0 BOM 0 控制符）全绿。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令（最高红线）**：**严禁使用 Coco 客户端向任何真实 AI 代理发送对话测试**（测试仅限 Vitest 单测/Mock、静态门禁与不发消息的只读 UI 实拍）。
- **2026 三厂防封 ToS**：禁提取/转发消费订阅 OAuth Token/Cookie；订阅仅本机原样拉起未修改官方 CLI/原生会话；定时任务必走官方 API Key；网页端仅内置浏览器人工访问。
- **隔离与流程**：严禁触碰正式版 Orca；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`；新需求首轮禁改 + 重述目标问题与深入四问；改界面先改原型预览再封装；禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **质检**：`.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json <files>`；`node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs --project=config/tsconfig.tc.web.json`
- **记忆与卫生自检**：`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：加载 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；仅停 `*\Programs\coco\Coco.exe` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #75）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、重述目标问题与深入四问及长期工作流（界面改版先改原型预览确认，拍板后再封装客户端）。
当前进度：Coco v1.2.3（v2「100% 真可用化」全部 3 阶段）已正式发布至 PAImouxing/Coco-Releases（Latest，含 exe/blockmap/latest.yml 三件套并完成线上四项反查），本机已静默升级至 1.2.3.0，代码已推 coco/main（1e740182b04）。
下一步：按需开启下一阶段体验打磨、新功能迭代或处理 git stash 中的历史动态壁纸改动。
```
