# 更新日志

本文件记录 **Coco** 的所有重要变更。

Coco 是基于上游
[Orca](https://github.com/stablyai/orca) 代码库定制的产品。本更新日志只记录
Coco 自有的改动；上游 Orca 的改动由 Orca 仓库自行维护。

格式遵循 [Keep a Changelog](https://keepachangelog.com/)，版本号遵循
[语义化版本（SemVer）](https://semver.org/)。

- [English version](./CHANGELOG.md)

## [1.0.0] - 2026-12-03

**基于上游 Orca 1.4.214。** Coco 品牌独立的首个版本。

### 新增

- **自定义 AI 供应商** —— 在设置的账号面板中添加并配置自定义 AI 供应商：
  独立的供应商分区、主进程供应商存储、preload 桥接与多语言文案。
- **关于弹窗** —— 标题栏展示 Coco 身份，点击打开关于弹窗，内含更新检查。
- **集中管理品牌身份** —— `config/coco-branding.cjs` 作为 appId、产品名与
  协议 scheme 的单一真相源，上游对同名字段的修改无需再手工解决冲突。
- **开发启动脚本** —— `启动Coco.bat` 以隔离的开发 profile 启动 Coco。

### 变更

- **产品身份改名为 Coco** —— appId `com.coco.desktop`，协议 scheme `coco://`，
  安装/卸载目录与协议注册均与正式版 Orca 相互隔离。
- **标题栏** 显示 Coco 名称与标识，替代原 Orca 字样。
- **替换桌面图标全集** 为 Coco 签名单字标：主图标（1024px PNG、6 尺寸 ICO、
  256px PNG）、`logo.svg`，以及菜单栏/托盘模板图（1x / 2x）。
- **设置页** 移除 Orca 账号入口。

### 修复

- **隔离启动器开发 profile**，避免 Coco 开发数据与正式版 Orca profile 互相
  共享或覆盖。
- **修复 Windows 批处理脚本编码**（CRLF 换行 / GBK 代码页）问题，该问题曾导致
  打包启动器失效。

### 已知局限

- macOS `icon.icns` 仍沿用上游 Orca 商标，需在装有 Xcode 的机器上重新生成。
- 16px 任务栏单字标与 22×14 托盘模板在小尺寸下笔画略细、略淡。
- `logo.svg` 内嵌的是位图而非矢量路径，超大尺寸放大时边缘不如矢量平滑。

[1.0.0]: https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases
