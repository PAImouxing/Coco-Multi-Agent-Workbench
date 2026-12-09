# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-09` | 基线：`v1.4` | 状态：`#79`

## 1. 当前状态快照

- **版本与发版**：`main` 最新业务提交 **`1164c3b822e`**（已推 `coco/main`）；公开仓 `PAImouxing/Coco-Releases` 已发布 **`v1.2.7`（Latest）**（`exe` `153.46 MB` / `.blockmap` `0.16 MB` / `latest.yml` `377 B`）；本机 `C:\Users\amd\AppData\Local\Programs\coco\Coco.exe` 已升至 `1.2.7.0`；旧动态壁纸仍在 `git stash`。
- **最新成果（`v1.2.7` + `v1.2.6`）**：
  1. **侧栏防膨胀、删除分流与同名 `Home` 可读性（`1164c3b822e`）**：本机历史点击改为纯只读预览态（不再复制到 `recentSessions` 触发补位膨胀）；`coco-vault-session-display.ts` 按 `(agent, sessionId)` 去重并优先保留真实 rollout、自动清理旧只读 `vault:` 残留；`#orca-journal:` 走 `coco-only` 永久隐藏（`hiddenVaultKeys`）消除 `path-outside-known-roots`，CLI 删盘失败时提供「仅从 Coco 移除」降级；`Home` 与系统引导语自动提取首句或精简目录+日期（如 `gpt-2 · 12-05`），224px 不截断；原型已同步。
  2. **Tier 1+2 瘦身与多选批删（`e4d4588d703`）**：安装包 `331.26 → 153.46 MB`、冷启 `11.16s → 5.85s`、稳态净省 ~635 MB、Trace `87 → 3`；支持「最近」双源与「已归档」`Shift`/`Ctrl` 多选右键批删/归档。
  3. **壳层基线（`7f022739b2e` / `37a299055db`）**：锁定纯净 v2 壳（36px 顶栏、贴边单圆角画布、侧栏 180–460px 拉宽、全站悬停滚动条、5 项设置）。
- **验收**：`oxfmt`/`oxlint`/5 TS 工程（46,902 文件）/Vitest 6 文件 32/32/开发态与 `1.2.7.0` 只读实拍读图（0 错、0 次向真代理发对话）/`v1.2.7` 四项反查全绿。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **测试禁令（最高红线）**：**严禁使用 Coco 客户端向任何真实 AI 代理发送对话测试**（仅限 Vitest 单测/Mock、静态门禁与不发消息的只读 UI 实拍）。
- **2026 三厂防封 ToS**：禁提取/转发消费订阅 OAuth Token/Cookie；订阅仅本机原样拉起未修改官方 CLI/原生会话；定时任务必走官方 API Key；网页端仅内置浏览器人工访问。
- **隔离与流程**：严禁触碰正式版 Orca；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`；新需求首轮禁改 + 重述目标与深入四问；改界面先原型再封装；禁 `--no-verify`。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **质检**：`.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json <files>`；`node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs --project=config/tsconfig.tc.web.json`
- **记忆自检**：`node .project-memory/compact-memory.mjs --check --strict`
- **打包装机**：导入 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；仅停 `*\Programs\coco\Coco.exe` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #79）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、重述目标问题与深入四问及长期工作流（界面改版先改原型预览确认，拍板后再封装客户端）。
当前进度：Coco v1.2.7（侧栏点击防膨胀与双显去重、#orca-journal 合成路径删盘分流与 CLI 失败「仅从 Coco 移除」降级、同名 Home 可读性优化）已发布至 PAImouxing/Coco-Releases（Latest，153.46 MB，四项反查全绿），本机已升至 1.2.7.0，代码已推 coco/main（1164c3b822e）。
下一步：按需推进 Tier 3 物理极限架构规划或其他新需求。
```
