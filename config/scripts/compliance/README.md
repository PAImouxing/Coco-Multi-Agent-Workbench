# Coco 合规自检（只读）

把「能机械验证的项目红线」固化成一条命令，避免只靠口头承诺。脚本**只读**：不启动客户端、不写入仓库、不向任何真实 AI 代理发送消息。

```powershell
node config/scripts/compliance/coco-compliance-check.mjs            # 本地检查
node config/scripts/compliance/coco-compliance-check.mjs --strict   # WARN 也失败（收口用）
node config/scripts/compliance/coco-compliance-check.mjs --online   # 额外核对线上 Latest 与 latest.yml
node config/scripts/compliance/coco-compliance-check.mjs --json     # 机器可读
```

也可用 `corepack pnpm compliance:check`。

## 检查项与红线映射

| 检查项                | 对应红线        | 判定 | 说明                                                                                    |
| --------------------- | --------------- | ---- | --------------------------------------------------------------------------------------- |
| `handoff.size`        | 收口纪律        | FAIL | `HANDOFF.md` ≤ 4096 B，防止热层膨胀                                                     |
| `version.consistency` | 发版纪律        | FAIL | `package.json` / `CHANGELOG` 顶部 / `HANDOFF` / `dist/latest.yml` 与安装包体积互相对齐  |
| `handoff.commit`      | 收口纪律        | WARN | HANDOFF 记录的提交哈希与 HEAD 一致，防止交接卡滞后                                      |
| `dev.profile`         | 红线 3 隔离     | FAIL | `.coco-dev-profile` 必须被 git 忽略且不被跟踪                                           |
| `dev.launch-env`      | 红线 3 隔离     | FAIL | `启动Coco.bat` 必须带 `--user-data-dir=.coco-dev-profile` 与 `ORCA_BACKGROUND_LAUNCH=1` |
| `orca.isolation`      | 红线 3 隔离     | WARN | 启动/打包入口不得指向正式版 Orca 的安装目录或用户数据                                   |
| `hooks.no-verify`     | 红线 6          | FAIL | 禁止 `git commit --no-verify` 类旁路                                                    |
| `secrets.changed`     | 红线 6          | FAIL | 扫描变更文件中的疑似密钥（`sk-` / `ghp_` / `AKIA` / 私钥头）                            |
| `worktree.clean`      | 收口纪律        | WARN | 工作区存在未提交改动时提示                                                              |
| `stash.sentinel`      | 红线 3 资产保护 | WARN | `dynamic-wallpaper` 备份仍在 stash                                                      |
| `release.online`      | 发版纪律        | FAIL | `--online` 时核对 Latest tag、Draft/Prerelease、`latest.yml` 是否逐字节一致             |

## 仍然只能靠人判的红线

以下项目**无法**由静态脚本证明，必须在交付说明中附证据，否则一律写「未验证」：

1. **测试禁令**：是否用 Coco 客户端向真实代理发过对话。证据 = 操作记录 / 进程清单 / 实拍脚本中无发送动作；脚本不能替代。
2. **三厂防封 ToS**：订阅模式是否只原样拉起官方 CLI、定时任务是否只走官方 API Key、是否高频轮询私有额度。属于运行时行为。
3. **首轮硬阻断**：是否先重述目标 + 深入四问 + 方案对比再动手。属于对话流程。
4. **原型先行**：UI 改动是否先改原型并人工读图确认。只能由截图与确认记录证明。
5. **视觉验收**：无遮挡、无破版。需要真实截屏 + 人工读图；`oxlint-design-system` 只覆盖可枚举的样式规则。
6. **零幻觉**：结论是否区分「已实测 / 未验证」。属于文本纪律。

## 已知作用域差异

`lint:design-system` 在 `check:changed` 中只跑**变更文件**。对全量 `src/renderer` 跑同一份规则会暴露大量存量告警（2026-12-08 基线：12,554 文件 / 3,420 条），因此「0 错 0 警」只对当次变更集成立，不能表述为仓库全局为零。
