# PlanWeave

PlanWeave 是一个按“方向 × 自定义周期”组织事项的卡片看板，适合产品规划、月度排期与团队只读分享。

## 功能

- 第一列管理方向，底层保留当前自然年的完整 1～12 月数据；月份列不可改名或删除，自定义列仍可自由管理
- 卡片支持双标签、标题、链接与 Markdown 备注
- 支持“待开始、进行中、已完成”三种状态以及方向、标签、状态多选筛选
- 根据设备系统时间显示当前日期与时间，标记本月，并提示过去月份中尚未完成的逾期事项
- 跨年后自动追加新一年月份并默认隐藏历史年份；可按整年展开，隐藏历史中的未完成事项会汇总到“历史未完成”列
- 支持同格排序、跨方向和跨周期拖动
- 长卡片默认在单元格内截断，悬停时单行展开并显示完整内容与操作入口
- 支持列隐藏、方向排序、删除撤销；恢复云端版本前可逐项查看相对当前看板将恢复、还原或移除的内容，并二次确认
- 无需 GPT 账号登录，打开后即可编辑
- 网页与 macOS 客户端可使用同一云端看板；Windows 便携客户端当前仅保存本机数据，暂不支持云同步

仓库只包含通用空模板，不包含任何真实事项、所有者邮箱、登录凭据或生产数据库数据。

## 默认月份窗口

看板默认显示“历史未完成、当前月、未来两个月、待规划”五列，并按设备系统月份自动向前滚动。历史未完成汇总所有早于当前月且尚未完成的事项；展开历史年份或恢复自定义列时，界面会临时超过五列，收起或隐藏后恢复默认布局。完整月份和事项数据始终保留。

看板会随窗口大小自动分配列宽和方向行高：空间充足时铺满工具栏以下区域，空间不足时保留卡片与文字的可读尺寸，并由整个看板统一横向或纵向滚动。展开历史年份、恢复自定义列或单个方向包含大量事项时，不会在单元格内部生成滚动条。

点击系统月份可以从月度总览进入周计划，再进入某周的每日清单。周计划仍以方向为行，先展示“月内待排期”，再展示与该月相交的各个自然周；每日清单按周一至周日展开，不引入小时级时间轴。事项可以填写可选的执行日期，月份归属会自动跟随该日期；没有日期的旧事项继续保留在对应月份的待排期区。

## 网页开发

环境要求：Node.js 22.13 或更高版本。

```bash
npm ci
npm run dev
```

验证生产构建：

```bash
npm run lint
npm run build
node --test tests/*.test.mjs
```

`.openai/hosting.json` 中的项目 ID 是公开仓库占位值；部署到自己的 Sites 项目时需要替换为实际项目 ID。当前版本不再依赖 ChatGPT 登录或 `BOARD_OWNER_EMAIL`。

## macOS 客户端

客户端源码位于 `macos/`，使用 Objective-C、AppKit 与 WKWebView，最低支持 macOS 12，同时提供 Apple Silicon `arm64` 与 Intel `x86_64` 原生安装包。

构建当前架构对应的安装包：

```bash
# Apple Silicon
./macos/scripts/build-apple-silicon.sh

# Intel
./macos/scripts/build-intel.sh
```

产物输出到 `macos/dist/`：

- `PlanWeave-Apple-Silicon.dmg`
- `PlanWeave-Apple-Silicon.zip`
- `PlanWeave-Intel.dmg`
- `PlanWeave-Intel.zip`
- `SHA256SUMS-Apple-Silicon.txt` 或 `SHA256SUMS-Intel.txt`
- `INSTALL.md`

当前使用 ad-hoc 临时签名，不需要 Apple 开发者证书；首次安装仍可能需要按安装说明解除隔离属性。

## Windows 客户端

Windows 便携客户端支持 Windows 10/11 x64，发布产物为 `PlanWeave-Windows-x64.zip`。下载后需要先完整解压到普通目录，再双击 `PlanWeave.exe`；不要直接在压缩包预览窗口中运行。

便携包内置本地 Node 服务和 .NET 运行时，不需要管理员权限，不需要单独安装 .NET，不写注册表，也不安装系统服务。目标机器仍需要 Microsoft Edge WebView2 Runtime；如果系统缺少 WebView2，客户端会提示安装。

本机看板数据保存在 `%LOCALAPPDATA%\PlanWeave\board.json`，WebView2 用户数据保存在同一目录下。覆盖升级时完整解压新版 `PlanWeave-Windows-x64.zip` 并替换旧程序目录即可，不会覆盖 LocalAppData 中的本地数据。当前 Windows 客户端为 local-only，本地数据暂不支持云同步；请自行备份 `board.json`。

首次运行时 SmartScreen 可能提示未知发布者。发布包会提供校验文件，可先用 PowerShell 计算压缩包 SHA256 并与 Release 中的校验值比对：

```powershell
Get-FileHash .\PlanWeave-Windows-x64.zip -Algorithm SHA256
```

只有确认校验值一致且信任 GitHub Release 来源后，再在 SmartScreen 中选择“更多信息”并继续运行。

Windows 构建和便携包烟测命令见 `windows/README.md`。

## CI/CD

- `CI`：每次推送和 Pull Request 自动检查网页，并分别在 `macos-15`、`macos-15-intel` 与 `windows-2025` 上构建 Apple Silicon、Intel、Windows x64 三个平台客户端；Windows job 会上传 `PlanWeave-Windows-x64.zip` 与 `SHA256SUMS-Windows-x64.txt`
- `Release Native Clients`：每次推送到 `main` 后由 Release Please 更新发布 PR；合并发布 PR 后自动创建版本标签和 GitHub Release。macOS 与 Windows 构建都会 checkout Release Please 输出的 released SHA，再上传两种 macOS 架构的 DMG/ZIP、Windows x64 ZIP、合并校验文件和安装说明
- 版本号由 Conventional Commits 决定：`fix:` 升级补丁版本，`feat:` 升级次版本，`feat!:` 或提交正文中的 `BREAKING CHANGE` 升级主版本

日常开发只需使用规范化提交，例如：

```bash
git commit -m "fix: correct schedule navigation"
git commit -m "feat: add weekly planning"
```

Release Please 会维护 `package.json`、`package-lock.json`、`macos/Resources/Info.plist`、`windows/PlanWeave/PlanWeave.csproj`、`.release-please-manifest.json` 与 `CHANGELOG.md`。准备发布时合并它创建的 Release PR（发布 PR）即可，无需手动修改版本号或推送标签。

## 安全边界

- `.env*`、本地构建目录和二进制产物不进入 Git
- GitHub Actions 只使用仓库自带的短期 `GITHUB_TOKEN`
- Release 工作流只获得维护发布 PR、标签与 Release 所需的 `contents: write`、`issues: write` 和 `pull-requests: write` 权限
- 生产事项数据保存在部署环境的数据库中，不会写入源码仓库或 Release
