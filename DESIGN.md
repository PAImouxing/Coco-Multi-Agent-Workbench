# Coco 专属视觉与交互设计规范（DESIGN.md）

> 适用范围：Coco v2 极简浅色多智能体工作台（先改独立原型 `D:\软件\豆包\下载\Coco\coco-t3-prototype.html` 预览确认，再同步至 `D:\软件\coco/src/renderer/src/components/coco-codex-shell/` 与 `src/renderer/src/assets/coco-codex-shell.css`）  
> 基底来源：`OpenAI Codex Desktop App`（52px 极窄左轨 + 224px 动态二级侧栏 + 纯白大圆角画布 + 双层胶囊输入框 + 无框子页面） + `pingdotgg/t3code`（对话流与设置体系） + `stablyai/orca`（Worktree、真 PTY、内置预览与底层宿主能力）

---

## 1. 视觉定位与核心哲学（Visual Identity）

- **核心气质**：**单色、安静、克制（Monochrome & Quiet）**。界面退居幕后，用纯净中性灰与纯白承载框架，把注意力留给代码、对话、终端、Diff 与预览。
- **做减法原则（低频隐藏，按需呼出）**：
  - 默认首屏仅保留 **52px 极窄左轨（主页 / 多 Bot 协同 / 自定义）+ 224px 动态二级侧栏 + 大圆角主画布（对话流 + 底部双层胶囊输入框）**；
  - 进入「设置」页保留 52px 左轨 + 224px 精简 5 项设置侧栏（客户端网络 / 代理与 API Key / MCP 服务器 / 通用与工作区 / 关于与更新）+ 顶栏「← 返回工作台」，绝不出现旧 Orca 16+ 项杂烩与全屏遮挡；
  - `终端`、`预览`、`Diff` 抽屉与用量浮层、账户菜单均默认收起，点击按需展开；永久锁定纯净 Coco v2 外壳（支持内置浅色、深色与跟随系统三态切换，禁止加回「切回经典 Orca 外壳」）。
- **严格禁区（Anti-Slop 红线）**：
  - 禁止紫色/霓虹渐变、发光阴影、玻璃拟态滥用、常驻花哨仪表盘与卡片套多层卡片；
  - 禁止无意义的装饰性 Emoji 标签与夸大/虚报状态的文案；
  - 组件内零裸色由 `config/oxlint-design-system.json` 机械拦截，所有样式必须写入 `coco-codex-shell.css` 语义类。

---

## 2. 颜色与层级体系（对齐 `coco-codex-shell.css` 真实变量）

`.coco-v2-shell` 作用域内锁定纯净浅色/深色双态中性变量（`.coco-v2-shell` 与 `.dark .coco-v2-shell`），彻底隔绝旧版浅蓝/花哨主题渗透：

| 语义角色            | CSS 变量                                          | 真实基准值                     | 使用规则                                                    |
| :------------------ | :------------------------------------------------ | :----------------------------- | :---------------------------------------------------------- |
| **外壳 / 侧栏底**   | `--coco-bg-shell` / `--sidebar`                   | `#f1f1f4`                      | 52px 主导航轨、224px 二级侧栏背景（清晰托举纯白画布）       |
| **主画布 / 浮起卡** | `--coco-bg-canvas` / `--background` / `--card`    | `#ffffff`                      | 主画布（左上 14px 圆角）、Composer 输入框、激活态卡片、弹窗 |
| **柔和浅底**        | `--coco-bg-subtle`                                | `#f4f4f7`                      | 代码块、摘要卡、输入框辅助胶囊底色                          |
| **悬停 / 激活**     | `--coco-bg-hover` / `--coco-bg-active`            | `#e7e7ec` / `#e0e0e7`          | 侧栏行、按钮 hover 与按压态                                 |
| **主文字**          | `--coco-text-primary` / `--foreground`            | `#111113`                      | 标题、正文、激活态文字                                      |
| **次级 / 弱文字**   | `--coco-text-secondary` / `--coco-text-muted`     | `#4a4a52` / `#62626a`          | 路径、分支名、时间戳、辅助说明（实测全色对 ≥ 5.36:1）       |
| **细边框 / 次边框** | `--coco-border-hairline` / `--coco-border-subtle` | `rgba(20,20,24,0.08)` / `0.14` | 所有 1px 分割线、卡片与输入框描边                           |
| **主行动蓝**        | `--coco-accent-blue` / `hover`                    | `#0068dc` / `#0054b4`          | 唯一主行动按钮、键盘聚焦环与 Gemini 标识（白字 5.23:1）     |
| **状态与品牌点缀**  | `--coco-accent-green` / `--coco-accent-claude`    | `#15803d` / `#d97757`          | CLI 就绪态（白底 5.02:1）、新增统计与 Claude 固定图标色     |
| **即时 Tooltip**    | `--coco-tooltip-bg` / `--coco-tooltip-fg`         | `#181817` / `#ffffff`          | 52px 左轨图标悬停黑底白字圆角提示                           |
| **危险 / 删除**     | 危险语义类（`.coco-v2-menu-item-danger` 等）      | 红系语义色                     | 不可逆操作（如彻底删除对话）与二次确认主按钮                |

> **层次口诀**：`外壳/侧栏 #f5f5f5` → `纯白大圆角画布 #ffffff` → `选中/悬停 #ececec / #e6e6e6`。靠极克制的灰阶与 1px 细边框建立秩序，不靠厚重阴影。

---

## 3. 空间布局与圆角海拔（Layout, Radius & Elevation）

- **左轨宽度**：`52px`（`.coco-v2-rail`，垂直图标组 + 底部账户头像，支持即时黑底 Tooltip）。
- **二级侧栏宽度**：`224px`（`.coco-v2-sidebar`，可折叠收起；进入设置页自动隐藏）。
- **主画布**：`#ffffff` 纯白容器，外圆角 `16px`（`--coco-radius-canvas`），顶栏含会话标题、「独立会话」隔离标识与按需抽屉开关（`终端` / `预览` / `Diff`）。
- **圆角标准**：条目/按钮 `8px`（`--coco-radius-item`）、浮层/输入框/弹窗 `12px`（`--coco-radius-popover`）、主画布 `16px`、徽章胶囊 `9999px`。
- **仅允许 3 档海拔**：
  1. **平面描边**：`1px solid var(--coco-border-hairline)`；
  2. **轻浮起卡**：`var(--coco-shadow-card)`（Composer、摘要卡片、主画布）；
  3. **弹出浮层**：`var(--coco-shadow-popover)`（右键菜单、用量浮层、账户菜单、纯白弹窗）。

---

## 4. 排版与纯中文交互规范（Typography & Interaction）

- **字体栈**：正文 `'Geist', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif`；等宽 `'Cascadia Code', 'JetBrains Mono', Consolas, monospace`（限定路径、分支、命令、代码块、Diff、终端与数字统计）。
- **纯中文与诚实文案**：全界面纯中文，仅保留业界通用专有名词（`Git / Diff / Worktree / CLI / MCP / Skill / Token / GitHub / PTY` 与产品/模型名）；绝不虚报未发生的真实动作。
- **输入与弹窗规范**：
  - 所有文本输入回车必须走 `isImeOwnedKeyboardEvent` 保护中文输入法选词；
  - 严禁使用在 Electron 中失效的 `window.prompt()` / `window.confirm()`，一律使用纯白自定义弹窗；
  - 所有浮层与弹窗支持点击外部或 `Esc` 立即关闭。
- **会话生命周期交互约定**：
  - 每个对话 1:1 绑定独立 `ptyTabId` 终端上下文，互不串台；
  - **「最近」默认仅显示 Coco 自身对话**：外部扫描到的本机 CLI/IDE 历史改为右侧低调按需开关（`本机 N` / `隐藏本机`），展开态紧邻提供一键「清空」可将全部本机外部历史一次性送入统一删除确认框；多选态右上角直接显示「删除」按钮 + `已选 N ×` 并支持键盘 `Delete` / `Backspace`（输入框与弹窗聚焦时自动避让）；右键菜单明确区分「归档会话（仅隐藏、保留记忆，可在侧栏底部『已归档』折叠区恢复）」与红色「删除对话（外部历史默认安全『仅从 Coco 移除』不碰磁盘，仅在用户显式勾选时对非 IDE CLI 历史调用 `aiVault.deleteSession` 删盘；Antigravity IDE 本体目录自动受保护禁删盘）」。

---

## 5. 新增模块验收红线（Checklist）

- [ ] **原型先行**：是否已先在 `coco-t3-prototype.html` 落地并经用户确认再封装客户端？
- [ ] **默认克制**：低频区是否默认折叠，未破坏首屏纯净度？
- [ ] **机械门禁全绿**：`oxfmt`、`oxlint`、`oxlint-design-system`（零裸色）与 `tsconfig.tc.web.json` 全部 0 错 0 警？
- [ ] **实拍读图验真**：UI 改动是否经隔离态 1440×900 无弹窗实拍并通过 `read_file` 亲眼核验？
