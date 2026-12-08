# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-07` | 基线：`v1.4` | 状态：`#77`

## 1. 当前状态快照

- **版本与发版**：`main` 最新业务提交 **`7f022739b2e`**（已推 `coco/main`）；公开仓 `PAImouxing/Coco-Releases` 已发布 **`v1.2.5`（Latest）**（`exe` `331.26 MB` / `.blockmap` / `latest.yml` 三件套）；本机 `C:\Users\amd\AppData\Local\Programs\coco\Coco.exe` 已静默升至 `1.2.5.0`；旧动态壁纸改动仍在 `git stash`。
- **最新完工成果（`v1.2.5` + `v1.2.4` + v2 全 3 阶段真可用化）**：
  1. **全站无缝贴边画布与拖拽/滚动条（`7f022739b2e`）**：新增顶部 `36px` 极浅灰贯通栏（`CocoWindowTitlebar`，侧栏切换+新建对话双图标，承接 Windows `— □ ×`）；主画布改为仅左上角 `12px` 圆角、右/底 `0px` 贴边、零阴影、全站去贯穿硬横线；`CocoSidebarResizer` 支持 `180–460px` 自由拉宽与双击复位 `224px`（持久化）；全站 `.coco-v2-shell *` 逐层重置 CSS 变量实现无箭头、仅鼠标所在区浮现 6px 淡灰胶囊滚动条；原型 [coco-t3-prototype.html](file:///D:/软件/豆包/下载/Coco/coco-t3-prototype.html) 已同步。
  2. **极简设置与真可用化（`37a299055db` / `3b2b7c753ca`）**：移除「此计算机」与经典壳入口（永久锁定 `shellEnabled: true`）；5 项纯白内嵌设置页直连真后端；主对话、多模型协同、定时任务（Runtime RPC + T1 防封闸门）与自定义中心全部零假数据。
- **验收**：`oxfmt`/`oxlint`（172 规则+设计系统）0 错 0 警、`tsconfig.tc.web.json`（17,056 文件）0 错、Vitest 21/21、真客户端只读实拍 11 图（0 错、0 次向真代理发对话）及 `v1.2.5` 线上四项反查全绿。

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
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #77）」，严格遵守防封 ToS 红线、严禁用 Coco 客户端向任何真实代理发对话测试、重述目标问题与深入四问及长期工作流（界面改版先改原型预览确认，拍板后再封装客户端）。
当前进度：Coco v1.2.5（L 型极浅灰外框 + 顶部 36px 贯通栏 + 贴边纯白画布 + 侧栏自由拉宽 + 全站悬停胶囊滚动条）已正式发布至 PAImouxing/Coco-Releases（Latest，含三件套并完成线上四项反查），本机已静默升至 1.2.5.0，代码已推 coco/main（7f022739b2e）。
下一步：按需推进下一阶段体验打磨（如本机历史会话「Home」去重/标题优化等）或新功能迭代。
```
