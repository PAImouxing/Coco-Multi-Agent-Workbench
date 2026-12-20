# Coco 热交接卡（开局唯一必读）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-20` | 版本：`v1.2.34`（已发版，标签 `v1.2.34` 指向 `b835974bc79`） | 状态：`#154-v1.2.34-released-clean`

## 1. 当前状态（v1.2.34 热修已全部闭环发版，工作区干净）

- **代码与提交**：
  - 热修提交 `87323494516`：`fix(gemini-bridge): close reverse send/control race and defer control status emit until unlock`（修两处实证 P1 + 2 条“改坏即红”回归单测，并通过 `check:coco` 13/13 全绿与 Codex `gpt-6.3-astra/medium` 增量复审 **PASS**）。
  - 升版提交 `b835974bc79`：`release(coco): v1.2.34`（同步 `package.json`、`CHANGELOG.md`、`README.md`、`docs/readme/README.zh-CN.md`），标签 `v1.2.34` 已推送至 `PAImouxing/Coco-Multi-Agent-Workbench`。
- **打包、本机升级与线上发布**：
  - Windows 正式安装包 `coco-windows-setup.exe`（`160,469,235` B）、`.blockmap`（`167,618` B）、`latest.yml`（`378` B）大小与 SHA-512 一致，原生桥 SHA-256（`7b2153819b09...`）与离线二进制帧 `ping` 通过，`app.asar` 7,643 条目零泄漏。
  - 本机已清空旧数据并静默重置净装至 `1.2.34.0`（清理 `%LOCALAPPDATA%\Programs\Coco`、`%LOCALAPPDATA%\coco-updater` 与 `%APPDATA%\Coco`，零碰正式版 Orca）并通过装后版本与原生桥验真；该「发版默认重置净装」规则已固化写入 `AGENTS.md`。
  - `PAImouxing/Coco-Releases` `v1.2.34` 正式版（`latest`）已发布并核验三件套完整，发版后在线门禁 `check:coco:release` 通过。

## 2. 已知环境提示（开新任务时注意）

- 本地 `.git/config` 中的 `remote.coco.proxy` 指向 `http://127.0.0.1:10809`（SOCKS5 端口），推送远端时请临时使用 `git -c remote.coco.proxy=http://127.0.0.1:10824 push coco ...` 或与用户确认后再调整本地 Git 代理配置。
- `check:coco` 与 `build:win` 均要求在干净 Windows 视角下验真；打包须经 VS 2022 BuildTools `vcvars64.bat` 初始化 x64 环境。

## 3. 核心红线索引（唯一真源：`AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **最高红线**：严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试；禁为凑绿灯放宽/跳过/删除已有测试；禁碰正式版 Orca；一切改动站「干净 Windows」视角；严禁未经拍板自动 `git commit/push`/打 tag；严禁混入 Gemini CLI；严禁修改 `Gemini.exe` 窗口样式。

<!-- PROFILE_HANDOFF_END -->

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 与 HANDOFF.md，首行标「已核验 HANDOFF（Coco #154 | v1.2.34 已发版）」。v1.2.34 热修与发版已全部闭环收工，工作区干净，等待新的需求或排查指令。
```
