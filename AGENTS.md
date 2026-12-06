# Coco 项目专属规则（独立隔离，零重复全局）

- **项目身份锁**：`Coco` | **类目**：`app-web-ui, design-media`
- **物理隔离边界**：所有编辑、构建与开发态运行严格限于 `D:\软件\coco` 与临时目录 `D:\软件\豆包\下载\Coco\`；严禁触碰正式版 Orca（`*\Programs\orca`、`%APPDATA%\Orca` 及进程）；目标平台**仅 Windows**。
- **环境隔离**：开发态启动必带 `--user-data-dir="D:\软件\coco\.coco-dev-profile"` 与 `ORCA_BACKGROUND_LAUNCH=1`，绝不抢焦点（禁 `show()`/`bringToFront()`/`app.focus()`）。

## 本类目专属质量与验真红线

<!-- PROFILE_RULES_START -->

- **收口门禁**：修改后运行一次 `corepack pnpm check:changed`；迭代期仅跑精准目标单测（`--maxWorkers=1`）、`oxfmt`/`oxlint` 与单端 `typecheck`，禁并发堆叠重型任务；严禁 `--no-verify`。
- **单测与视觉零盲交**：单测聚焦高价值不变量（解析、安全边界、持久化、状态机、Windows 路径）；UI/皮肤/动效改动必后台无弹窗 CDP 实拍并用 `read_file` 亲眼读图核验（含视频必抽帧去重）。
- **设计系统与原生骨架**：严守 `docs/STYLEGUIDE.md` 与 `config/oxlint-design-system.json`（零裸色、零 restyle shadcn 原语），100% 尊重宿主三栏骨架；参考图/视频未经许可严禁直接裁剪入库。
- **代码风格**：优先复用既有模块；注释只写 1 行解释 _why_；按领域概念命名，避免泛化 `utils`/`misc`。

<!-- PROFILE_RULES_END -->
