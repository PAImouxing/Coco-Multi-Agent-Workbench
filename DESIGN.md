# Coco 专属视觉与交互设计规范（DESIGN.md）

> 适用范围：Coco v2 极简纯净浅色多智能体工作台（先改独立原型 `D:\软件\豆包\下载\Coco\coco-t3-prototype.html` 预览确认，再同步至 `D:\软件\coco/src/renderer/src/components/coco-codex-shell/` 与 `src/renderer/src/assets/coco-codex-shell.css`）  
> 基底来源：`stablyai/orca` 纯净浅色视觉壳（236px `#F5F5F5` 一体化侧栏 + 扁平 5 项一级导航 + 四角 `10px` 圆角纯白画布 + 26px 极简底栏） + `jazzenchen/agent-hud-open`（Apache-2.0 `BotMark` 动态代理图标引擎） + Coco 极简纯净多模型协作/Bot 团队/定时任务架构

---

## 1. 视觉定位与核心哲学（Visual Identity）

- **核心气质**：**单色、安静、克制（Monochrome & Quiet）**。永锁**纯净浅色**（不提供暗黑切换入口），用纯中性灰 `#F5F5F5` 与纯白 `#FFFFFF` 承载框架，把注意力留给对话、协作与定时交付。
- **做减法原则（低频隐藏，按需呼出）**：
  - 默认首屏仅保留 **Orca 左上角顶栏（原版柔和灰线条 `logo.svg` + `···` + 侧栏折叠开关 + `← →` 视图历史）+ 236px 一体化纯中性灰侧栏（扁平 5 项一级导航：主页对话 / 多模型协作 / Bot 团队 / 定时任务 / 技能与插件）+ 四角 `10px` 圆角纯白画布 + 26px 底部状态条（左用量、右留白）**；
  - 彻底移除全局项目下拉器与独立「任务中心 / 待处理」页，改为群聊/团队/定时任务直接平铺、后台目录自动隔离，真有待放行项仅在对应一级导航亮角标；
  - 「主页对话」定位为**纯净 1 对 1 聊天探讨（不做执行）**：侧栏代理列表固定 4 行内部独立滚动，`+ 自定义代理` 紧跟其下；画布无右上角执行抽屉按钮，中央展示当前代理动态小机器人与「你想在 `<代理名>` 中构建什么？」，输入框为单层纯白圆角框 + 第二行独立居中 3 项遥测指标；
  - 进入「设置」页保留同一纯净浅色壳层与精简 5 项设置侧栏，绝不出现旧 Orca 16+ 项杂烩与全屏遮挡；永久锁定纯净浅色 `CocoCodexShell`。
- **严格禁区（Anti-Slop 红线）**：
  - 禁止紫色/霓虹渐变、发光阴影、玻璃拟态滥用、常驻花哨仪表盘与卡片套多层卡片；
  - 禁止无意义的装饰性 Emoji 标签与夸大/虚报状态的文案，前台文案遵循大白话协议；
  - 组件内零裸色由 `config/oxlint-design-system.json` 机械拦截，所有样式必须写入 `coco-codex-shell.css` 语义类。

---

## 2. 颜色与层级体系（对齐 `coco-codex-shell.css` 真实变量）

`.coco-v2-shell` 作用域内永久锁定纯净浅色中性变量，彻底隔绝旧版浅蓝/花哨/暗色主题渗透：

| 语义角色            | CSS 变量                                          | 真实基准值                     | 使用规则                                                 |
| :------------------ | :------------------------------------------------ | :----------------------------- | :------------------------------------------------------- |
| **外壳 / 侧栏底**   | `--coco-bg-shell` / `--sidebar`                   | `#f5f5f5`                      | 顶栏、236px 一体化侧栏与 26px 底部状态条统一纯中性灰底色 |
| **主画布 / 浮起卡** | `--coco-bg-canvas` / `--background` / `--card`    | `#ffffff`                      | 主画布（四角 `10px` 圆角）、单层输入框、选中白胶囊、弹窗 |
| **柔和浅底**        | `--coco-bg-subtle`                                | `#f4f4f7`                      | 代码块、摘要卡、输入框辅助胶囊底色                       |
| **悬停 / 激活**     | `--coco-bg-hover` / `--coco-bg-active`            | `#ececec` / `#e6e6e6`          | 侧栏行、按钮 hover 与按压态                              |
| **主文字**          | `--coco-text-primary` / `--foreground`            | `#1a1a1a`                      | 标题、正文、激活态文字（柔和炭黑，非刺眼纯黑）           |
| **次级 / 弱文字**   | `--coco-text-secondary` / `--coco-text-muted`     | `#4a4a52` / `#696969`          | 路径、时间戳、辅助说明、弱化动作行                       |
| **细边框 / 次边框** | `--coco-border-hairline` / `--coco-border-subtle` | `rgba(20,20,24,0.08)` / `0.14` | 所有 1px 分割线、画布极轻描边与输入框边框                |
| **主行动蓝**        | `--coco-accent-blue` / `hover`                    | `#0068dc` / `#0054b4`          | 唯一主行动按钮、键盘聚焦环与 Gemini 标识（白字 5.23:1）  |
| **状态与品牌点缀**  | `--coco-accent-green` / `--coco-accent-claude`    | `#15803d` / `#d97757`          | CLI 就绪态（白底 5.02:1）、新增统计与 Claude 固定图标色  |
| **即时 Tooltip**    | `--coco-tooltip-bg` / `--coco-tooltip-fg`         | `#181817` / `#ffffff`          | 折叠图标轨与图标按钮悬停黑底白字圆角提示                 |
| **危险 / 删除**     | 危险语义类（`.coco-v2-menu-item-danger` 等）      | 红系语义色                     | 不可逆操作（如彻底删除对话）与二次确认主按钮             |

> **层次口诀**：`外壳/侧栏 #f5f5f5` → `四角 10px 圆角纯白画布 #ffffff` → `选中白胶囊 / 悬停 #ececec`。靠极克制的灰阶与 1px 细边框建立秩序，不靠厚重阴影。

---

## 3. 空间布局与圆角海拔（Layout, Radius & Elevation）

- **一体化侧栏宽度**：`236px`（`.coco-v2-sidebar`，折叠后退回极简图标轨；顶部固定搜索与扁平 5 项一级导航，下部按当前视图承载上下文列表）。
- **主画布**：`#ffffff` 纯白容器，四角统一 `10px` 圆角（`--coco-radius-canvas: 10px`），极轻 1px 描边阴影托举。
- **底部状态条**：`26px` 全宽中性灰底栏，左侧展示已用额度与刷新，右侧留白。
- **圆角标准**：条目/按钮 `8px`（`--coco-radius-item`）、画布 `10px`（`--coco-radius-canvas`）、浮层/输入框/弹窗 `12px`（`--coco-radius-popover`）、徽章胶囊 `9999px`。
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
