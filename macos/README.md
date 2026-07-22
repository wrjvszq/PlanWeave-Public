# PlanWeave macOS App

这是方向月度待办看板的轻量原生 macOS 客户端。应用使用 Objective-C、AppKit 与 WKWebView，直接连接现有云端看板，保留拖动、筛选、多设备同步和只读分享能力。

## 当前交付

- 版本 1.3.1：网页端不再依赖 ChatGPT 账号登录，打开看板后即可编辑和恢复历史版本
- 版本 1.3.0：新增 Apple Silicon `arm64` 原生安装包，与 Intel `x86_64` 版本同时构建和发布
- 版本 1.2.0：产品英文名称统一为 PlanWeave，窗口、菜单、JPG 文件名与 Intel 安装包同步更新
- 版本 1.1.0：增加标准编辑菜单与 `⌘A / ⌘C / ⌘V / ⌘X / ⌘Z / ⇧⌘Z`，`⌘F` 聚焦事项搜索
- 支持通过“文件 → 导出看板为 JPG…”或 `⇧⌘E` 导出当前筛选状态下的完整看板
- 版本 1.0.1：网页的删除确认由原生 macOS 警告窗口承接，支持删除事项、方向和列
- 原生 Apple Silicon `arm64` 与 Intel `x86_64` 应用
- 最低支持 macOS 12
- 持久化登录状态
- 原生菜单：刷新、后退、前进、在浏览器中打开
- 网络异常提示与重新连接
- 本地临时签名的 DMG 和 ZIP 安装包

## 构建

按目标芯片执行：

```bash
# Apple Silicon
./scripts/build-apple-silicon.sh

# Intel
./scripts/build-intel.sh
```

构建结果输出到 `dist/`。脚本会校验最终可执行文件只有目标原生架构，不依赖 Rosetta。构建不依赖完整 Xcode，仅需要 macOS Command Line Tools。

## 签名说明

当前版本使用 ad-hoc 本地临时签名，适合本人或团队内部手动安装。若未来获得 Apple Developer ID 证书，可将构建脚本中的签名替换为 Developer ID Application，并增加 hardened runtime、公证与 stapling，即可消除首次运行的安全提示。

## 应用图标

图标由 OpenAI 内置图像生成工具生成，提示词围绕“方向 × 周期的任务网格”，使用现有看板的深海军蓝、紫、蓝、青、琥珀和珊瑚配色，不包含文字。
