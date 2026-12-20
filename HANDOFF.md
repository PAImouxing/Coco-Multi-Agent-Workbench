# Coco 热交接卡（开局唯一必读）

> 项目：`Coco` | 路径：`D:\软件\coco` | 类目：`app-web-ui, design-media` | 更新：`2026-12-20` | 版本：`v1.2.33`（发布提交 `435220a97e4`） | 状态：`#153-v1.2.33-released-and-verified-online`

## 1. 当前状态（v1.2.33 已完成全量打包、本机升级与线上发版）

- **代码与标签**：
  - 功能与回归测试提交：`ba751540319`（`feat(coco): restore onboarding detect modal, fix send latency, and upgrade Gemini desktop zero-focus controls`）；
  - 升版发布提交：`435220a97e4`（`release(coco): v1.2.33`，已推送 `coco/main` 与标签 `v1.2.33`）。
- **打包与线上验真**：
  - Windows 安装包 `coco-windows-setup.exe`（`160,469,237` B）、`.blockmap`（`167,929` B）与 `latest.yml`（`378` B）已正式发布至 `PAImouxing/Coco-Releases`（`v1.2.33`，`isDraft=false`，Latest），线上三件套资产字节数与本地完全一致。
  - `app.asar` 6,976 条目零调试文件泄漏；打包版与本机安装版 `coco-gemini-bridge.exe` SHA-256（`7b2153819b09...`）与离线二进制帧 `ping` 全通过；本机已静默升级至 `1.2.33.0`（保留 `%APPDATA%\Coco` 配置，未碰正式版 Orca）。
- **已知环境小提醒**：
  - 本地 `D:\软件\coco\.git\config` 中 `remote.coco.proxy` 与 `remote.upstream.proxy` 硬编码为 `http://127.0.0.1:10809`，但本机 `10809` 实际为 SOCKS5 端口；下次推送可按需临时覆盖 `-c remote.coco.proxy=http://127.0.0.1:10824` 或征得同意后清理该行配置。

## 2. 下一步

- 工作区基线已推进至 `v1.2.33`，无挂起任务与未收单后台作业，等待用户开启下一版本需求或试用反馈。

## 3. 核心红线索引（唯一真源：`AGENTS.md`）

<!-- PROFILE_HANDOFF_START -->

- **最高红线**：严禁用 Coco 客户端向真实 AI 代理发对话或派真实子代理测试；禁为凑绿灯放宽/跳过/删除已有测试；禁碰正式版 Orca；一切改动站「干净 Windows」视角；严禁未经拍板自动 `git commit/push`/打 tag；严禁混入 Gemini CLI；严禁修改 `Gemini.exe` 窗口样式（`WS_EX_NOACTIVATE`/`SetWindowPos`/`ShowWindow`）。

<!-- PROFILE_HANDOFF_END -->

## 4. 下次新对话一键交接指令

```text
请先读 D:\软件\coco\AGENTS.md 与 HANDOFF.md，首行标「已核验 HANDOFF（Coco #153）」。Coco v1.2.33 已完成提交（435220a97e4）、打标推送、Windows 打包、本机静默升级至 1.2.33.0、PAImouxing/Coco-Releases 正式发布及发版后全量在线门禁验真。请直接承接用户新的需求或体验反馈。
```
