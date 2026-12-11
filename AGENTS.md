# Coco 项目专属规则（独立隔离，零重复全局）

- **身份与隔离**：`Coco`（`app-web-ui, design-media`），**仅 Windows**；编辑限于 `D:\软件\coco` 及 `D:\软件\豆包\下载\Coco\`，禁碰正式版 Orca（`*\Programs\orca`、`%APPDATA%\Orca` 及进程）。
- **发行版视角**：所有排查、设计与默认值必站「从 GitHub 下载安装包的任意干净 Windows 电脑」视角，禁局限本机环境。
- **开发态隔离**：启动必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`，禁抢焦点（`show()`/`bringToFront()`/`app.focus()`）。
- **2026 三厂防封 ToS**：禁提取/转发消费订阅 OAuth Token 或 Cookie 做反代；订阅模式仅本机原样拉起未修改官方 CLI（`claude`/`codex`/`agy -p` 或官方 `stdio`/ACP/真 PTY）；定时任务必走官方 API Key；禁后台高频轮询私有额度；网页端仅内置浏览器人工访问。
- **原型先行**：改 UI/功能必先改 `D:\软件\豆包\下载\Coco\coco-t3-prototype.html` 预览确认，拍板后再封装客户端。
- **60% 会话迁移**：原子阶段收尾后自检上下文（读真实指标或按体积估算，禁编造百分比）；达 **≥ 60%** 禁中途硬断，先完成标准收口（更 `STATE_LOG`/`HANDOFF.md` + 记忆自检），文首标依据提示开新窗，文末附交接指令。

## 本类目质量与验真红线

<!-- PROFILE_RULES_START -->

- **机械门禁**：收口跑 `corepack pnpm check:changed`；迭代期仅跑精准单测（`--maxWorkers=1`）、`oxfmt`/`oxlint`、`oxlint-design-system` 与单端 `typecheck`；严禁 `--no-verify`；打包前确保 `config/electron-builder.config.cjs` 排除 `.coco-dev-profile`/`.project-memory`/根文档。
- **测试禁令（最高红线）**：**严禁使用 Coco 客户端向任何真实 AI 代理发送对话测试**（仅限 Vitest/Mock、静态门禁与不发消息的只读 UI 实拍）。
- **设计系统与壳层**：永久锁定纯净 v2 极简浅色壳（`src/renderer/src/components/coco-codex-shell/`，`shellEnabled: true`），禁加回「切回经典 Orca 外壳」或输入托盘「此计算机」按钮；色板以 `DESIGN.md` 与 `coco-codex-shell.css` 为真源，遵循 `docs/STYLEGUIDE.md` 与 `config/oxlint-design-system.json`。
- **验真与风格**：单测聚焦高价值不变量；UI/动效改动必无弹窗实拍并用 `read_file` 读图核验；优先复用模块，注释仅 1 行写 _why_，按领域命名避 `utils`/`misc`。

<!-- PROFILE_RULES_END -->
