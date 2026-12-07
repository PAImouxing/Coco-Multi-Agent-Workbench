# Coco 热交接卡（开局唯一必读，硬上限 ≤ 4 KB）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-07` | 基线：`v1.4` | 状态：`#72`

## 1. 当前状态快照

- **版本与分支**：`main` 最新功能提交 **`31862359520`**（含 `9463f6a56a5` 去重预览 + `4aa4fa7d377` 归档恢复/真删/独立 PTY + `31862359520` 打包防泄漏与 AI 文档排雷），已推送 `coco/main`；公开仓 `PAImouxing/Coco-Releases` `v1.2.2`（Latest）已覆盖替换为零泄漏干净包（`331.25 MB`，`app.asar` 实测仅 4 项），本机已静默更新验收；旧动态壁纸改动存于 `git stash`。
- **长期工作流铁律**：改 UI/功能必**先改 [coco-t3-prototype.html](file:///D:/软件/豆包/下载/Coco/coco-t3-prototype.html) 预览确认，拍板后再封装客户端**。
- **v2 极简浅色壳现状（`src/renderer/src/components/coco-codex-shell/`）**：
  1. **三层壳与抽屉**：`52px` 左轨（黑底 Tooltip）+ `224px` 动态二级侧栏（设置页单层化）+ `#ffffff` 纯白大圆角画布；`终端`/`预览`/`Diff` 按需真可用；保留账户菜单切回经典壳；
  2. **独立会话与真删**：本机 `aiVault` 历史点击按 `vault:${id}` 去重并载入预览；右键区分「归档（留记忆可折叠恢复）」与红色「彻底删除（二次确认 + `aiVault.deleteSession` 真删）」；每对话 1:1 绑定独立 `ptyTabId` 互不串台；
  3. **三大子页与打包防泄漏**：多模型协同下拉改配、自定义中心真插件启停、定时任务模板预填；`config/electron-builder.config.cjs` 显式排除调试目录、记忆库与根文档，受 `compact-memory.mjs` 硬检防反弹。
- **下一步**：按需评估是否清理 `PAImouxing/Coco-Releases` 更早历史版本（`v1.1.11`–`v1.1.19`）资产，或根据实机体验继续按原型先行流程迭代新功能。

## 2. 本项目核心红线（详见 `AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **2026 三厂防封 ToS**：禁提取/转发消费订阅 OAuth Token 或 Cookie 做反代；订阅模式仅本机原样拉起未修改官方 CLI（`claude`/`codex`/`agy -p` 或官方 `stdio`/ACP/真 PTY）；定时任务必走官方 API Key；禁高频轮询私有额度；网页端仅内置浏览器人工访问。
- **隔离与门禁**：严禁触碰正式版 Orca；开发态必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`；新需求首轮禁改 + 重述目标问题与深入四问；禁 `--no-verify`；UI 交付必无弹窗实拍读图。

<!-- PROFILE_HANDOFF_END -->

## 3. 速查命令与指针

- **质检**：`.\node_modules\.bin\oxlint.cmd -c config/oxlint-design-system.json <files>`；`node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs --project=config/tsconfig.tc.web.json`
- **记忆与卫生自检**：`node .project-memory/compact-memory.mjs --check`
- **打包装机**：加载 `vcvars64.bat` 与 `pnpm.cmd` shim 后 `pnpm run build:win`；仅停 `*\Programs\coco\Coco.exe` 后 `dist\coco-windows-setup.exe /S`。

## 4. 下次新对话一键交接指令

```text
请先阅读 D:\软件\coco\HANDOFF.md（勿全量预载历史归档），首行注明「已核验 HANDOFF（Coco #72）」，严格遵守防封 ToS 红线、重述目标问题与深入四问及长期工作流（改 UI/功能先改网页原型预览确认，拍板后再封装进客户端）。
当前进度：main 已含会话去重/归档恢复/真删除/1:1独立PTY及 P0 打包防泄漏与 AI 文档瘦身（31862359520），Coco-Releases v1.2.2 已替换为零泄漏干净包（331.25 MB）且本机静默更新验收。
下一步：待评估是否清查更早历史 Release 资产，或按实机体验规划新迭代。
```
