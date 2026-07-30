# PlanWeave Windows Portable Client Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build, test, and automatically publish a portable Windows 10/11 x64 PlanWeave client as `PlanWeave-Windows-x64.zip` alongside the existing macOS releases.

**Architecture:** A self-contained .NET 8 WinForms launcher hosts the existing web UI in Microsoft Edge WebView2 and manages the bundled Windows x64 Node.js local server. The server remains loopback-only, receives a dynamically selected port and `%LOCALAPPDATA%\PlanWeave\board.json`, and reuses the existing revision-aware board store; GitHub Actions builds and smoke-tests the portable directory before adding it to Release Please releases.

**Tech Stack:** C# 12, .NET 8 WinForms, Microsoft.Web.WebView2 1.0.4078.44, Node.js 22.13.0 x64, PowerShell 7, GitHub Actions, Node test runner

---

## File structure

- `windows/PlanWeave/PlanWeave.csproj` — WinForms project metadata, pinned WebView2 dependency, self-contained `win-x64` publishing defaults, and application version marker.
- `windows/PlanWeave/Program.cs` — process entry point and top-level failure reporting.
- `windows/PlanWeave/RuntimePaths.cs` — resolves packaged runtime files and `%LOCALAPPDATA%` user-data paths without changing the process working directory.
- `windows/PlanWeave/LocalServerProcess.cs` — loopback-port reservation, bundled Node child-process lifecycle, readiness checks, logging, and deterministic shutdown.
- `windows/PlanWeave/MainForm.cs` — startup/error UI, WebView2 environment creation, local navigation, retry behavior, and external WebView2 download link.
- `windows/README.md` — contributor build instructions and package layout.
- `windows/docs/安装说明.md` — end-user extraction, WebView2, SmartScreen, data-location, upgrade, and checksum instructions.
- `windows/scripts/build-windows.ps1` — validates inputs, publishes .NET, downloads the pinned Node runtime, assembles the portable tree, runs smoke tests, creates ZIP/checksum artifacts, and prevents repository-build output from leaking into Git.
- `windows/scripts/test-portable.ps1` — validates archive contents, starts the packaged server with an isolated data path, exercises read/write/restart/conflict behavior, and stops all test processes.
- `tests/windows-client.test.mjs` — fast source/package-contract tests runnable on every platform without .NET or Windows.
- `.github/workflows/ci.yml` — adds the Windows x64 CI build and artifact upload.
- `.github/workflows/release-macos.yml` — renames the native release workflow, adds the Windows build, merges Windows/macOS assets, and publishes the portable ZIP.
- `tests/release-workflow.test.mjs` — protects Windows CI and Release Please publishing behavior.
- `release-please-config.json` — makes Release Please update the Windows assembly version.
- `.gitignore` — ignores Windows build, package, and downloaded-runtime directories.
- `README.md` — documents Windows support and release artifacts.

### Task 1: Lock the Windows package contract with source tests

**Files:**
- Create: `tests/windows-client.test.mjs`
- Modify: `.gitignore`
- Modify: `package.json`

- [ ] **Step 1: Write the failing cross-platform contract test**

Create `tests/windows-client.test.mjs` with exact assertions for the initial file boundaries and security requirements:

```js
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("defines a self-contained Windows x64 WebView2 client", async () => {
  const [project, program, paths, server, form] = await Promise.all([
    read("windows/PlanWeave/PlanWeave.csproj"),
    read("windows/PlanWeave/Program.cs"),
    read("windows/PlanWeave/RuntimePaths.cs"),
    read("windows/PlanWeave/LocalServerProcess.cs"),
    read("windows/PlanWeave/MainForm.cs"),
  ]);

  assert.match(project, /<TargetFramework>net8\.0-windows<\/TargetFramework>/);
  assert.match(project, /<UseWindowsForms>true<\/UseWindowsForms>/);
  assert.match(project, /<RuntimeIdentifier>win-x64<\/RuntimeIdentifier>/);
  assert.match(project, /<SelfContained>true<\/SelfContained>/);
  assert.match(project, /Microsoft\.Web\.WebView2/);
  assert.match(program, /Application\.Run\(new MainForm\(\)\)/);
  assert.match(paths, /LocalApplicationData/);
  assert.match(paths, /PlanWeave[\\\/]board\.json/);
  assert.match(server, /127\.0\.0\.1/);
  assert.match(server, /PLANWEAVE_DATA_FILE/);
  assert.match(server, /ProcessStartInfo/);
  assert.match(server, /Kill\(entireProcessTree: true\)/);
  assert.match(form, /CoreWebView2Environment\.CreateAsync/);
  assert.match(form, /WebView2 Runtime/);
  assert.doesNotMatch(`${program}\n${paths}\n${server}\n${form}`, /Registry|runas|WindowsService/);
});

test("builds a portable package with an isolated smoke test", async () => {
  const [build, smoke] = await Promise.all([
    read("windows/scripts/build-windows.ps1"),
    read("windows/scripts/test-portable.ps1"),
  ]);

  assert.match(build, /node-v22\.13\.0-win-x64\.zip/);
  assert.match(build, /dotnet publish/);
  assert.match(build, /--runtime win-x64/);
  assert.match(build, /--self-contained true/);
  assert.match(build, /PlanWeave-Windows-x64\.zip/);
  assert.match(build, /test-portable\.ps1/);
  assert.match(smoke, /Get-NetTCPConnection|TcpListener/);
  assert.match(smoke, /PLANWEAVE_DATA_FILE/);
  assert.match(smoke, /api\/board/);
  assert.match(smoke, /409/);
});
```

- [ ] **Step 2: Run the contract test and verify it fails**

Run:

```bash
node --test tests/windows-client.test.mjs
```

Expected: FAIL with `ENOENT` for `windows/PlanWeave/PlanWeave.csproj`.

- [ ] **Step 3: Add only build-output ignores and the test entry point**

Append to `.gitignore`:

```gitignore
/windows/build/
/windows/dist/
/windows/.runtime/
/windows/PlanWeave/bin/
/windows/PlanWeave/obj/
```

Update `package.json` scripts so the existing `test` glob continues to include the new test and add a focused command:

```json
"test:windows-contract": "node --test tests/windows-client.test.mjs"
```

- [ ] **Step 4: Run the focused test and verify the intended failure remains**

Run:

```bash
npm run test:windows-contract
```

Expected: FAIL only because the Windows implementation files do not exist yet.

- [ ] **Step 5: Commit the red test**

```bash
git add .gitignore package.json tests/windows-client.test.mjs
git commit -m "test: define Windows portable client contract"
```

### Task 2: Implement runtime paths and the local server lifecycle

**Files:**
- Create: `windows/PlanWeave/PlanWeave.csproj`
- Create: `windows/PlanWeave/RuntimePaths.cs`
- Create: `windows/PlanWeave/LocalServerProcess.cs`
- Test: `tests/windows-client.test.mjs`

- [ ] **Step 1: Create the WinForms project with pinned versions**

Create `windows/PlanWeave/PlanWeave.csproj`:

```xml
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>WinExe</OutputType>
    <TargetFramework>net8.0-windows</TargetFramework>
    <UseWindowsForms>true</UseWindowsForms>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>enable</Nullable>
    <RuntimeIdentifier>win-x64</RuntimeIdentifier>
    <SelfContained>true</SelfContained>
    <PublishSingleFile>false</PublishSingleFile>
    <PublishTrimmed>false</PublishTrimmed>
    <AssemblyName>PlanWeave</AssemblyName>
    <RootNamespace>PlanWeave</RootNamespace>
    <Version>1.4.1</Version><!-- x-release-please-version -->
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Microsoft.Web.WebView2" Version="1.0.4078.44" />
  </ItemGroup>
</Project>
```

- [ ] **Step 2: Add deterministic packaged and user-data paths**

Create `windows/PlanWeave/RuntimePaths.cs`:

```csharp
namespace PlanWeave;

internal sealed record RuntimePaths(
    string AppDirectory,
    string NodeExecutable,
    string ServerScript,
    string WebDirectory,
    string DataDirectory,
    string BoardFile,
    string WebViewDataDirectory,
    string LogFile)
{
    public static RuntimePaths Create()
    {
        var appDirectory = AppContext.BaseDirectory;
        var dataDirectory = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "PlanWeave");

        return new RuntimePaths(
            appDirectory,
            Path.Combine(appDirectory, "Runtime", "node.exe"),
            Path.Combine(appDirectory, "Web", "server.mjs"),
            Path.Combine(appDirectory, "Web"),
            dataDirectory,
            Path.Combine(dataDirectory, "board.json"),
            Path.Combine(dataDirectory, "WebView2"),
            Path.Combine(dataDirectory, "server.log"));
    }

    public void EnsureReady()
    {
        Directory.CreateDirectory(DataDirectory);
        foreach (var file in new[] { NodeExecutable, ServerScript })
        {
            if (!File.Exists(file)) throw new FileNotFoundException($"安装包缺少运行文件：{file}", file);
        }
        if (!Directory.Exists(Path.Combine(WebDirectory, "dist", "client")))
            throw new DirectoryNotFoundException("安装包缺少网页资源。请重新下载并完整解压 ZIP。");
    }
}
```

- [ ] **Step 3: Implement dynamic loopback startup and deterministic shutdown**

Create `windows/PlanWeave/LocalServerProcess.cs` with these concrete members:

```csharp
using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;

namespace PlanWeave;

internal sealed class LocalServerProcess : IAsyncDisposable
{
    private readonly RuntimePaths paths;
    private readonly HttpClient http = new() { Timeout = TimeSpan.FromSeconds(1) };
    private Process? process;
    private StreamWriter? log;

    public Uri? BaseUri { get; private set; }

    public LocalServerProcess(RuntimePaths paths) => this.paths = paths;

    public async Task<Uri> StartAsync(CancellationToken cancellationToken)
    {
        await StopAsync();
        paths.EnsureReady();
        var port = ReserveLoopbackPort();
        BaseUri = new Uri($"http://127.0.0.1:{port}/");
        log = TextWriter.Synchronized(new StreamWriter(paths.LogFile, append: true) { AutoFlush = true });

        var start = new ProcessStartInfo
        {
            FileName = paths.NodeExecutable,
            WorkingDirectory = paths.WebDirectory,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        start.ArgumentList.Add(paths.ServerScript);
        start.Environment["HOST"] = "127.0.0.1";
        start.Environment["PORT"] = port.ToString();
        start.Environment["PLANWEAVE_DATA_FILE"] = paths.BoardFile;

        process = new Process { StartInfo = start, EnableRaisingEvents = true };
        process.OutputDataReceived += (_, eventArgs) => { if (eventArgs.Data is not null) log.WriteLine(eventArgs.Data); };
        process.ErrorDataReceived += (_, eventArgs) => { if (eventArgs.Data is not null) log.WriteLine(eventArgs.Data); };
        if (!process.Start()) throw new InvalidOperationException("无法启动 PlanWeave 本地服务。");
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();

        for (var attempt = 0; attempt < 80; attempt++)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (process.HasExited) throw new InvalidOperationException($"本地服务已退出，代码 {process.ExitCode}。日志：{paths.LogFile}");
            try
            {
                using var response = await http.GetAsync(BaseUri, cancellationToken);
                if (response.IsSuccessStatusCode) return BaseUri;
            }
            catch (HttpRequestException) { }
            catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { }
            await Task.Delay(100, cancellationToken);
        }
        throw new TimeoutException($"本地服务启动超时。日志：{paths.LogFile}");
    }

    private static int ReserveLoopbackPort()
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();
        return port;
    }

    public Task StopAsync()
    {
        if (process is { HasExited: false }) process.Kill(entireProcessTree: true);
        process?.Dispose();
        process = null;
        log?.Dispose();
        log = null;
        BaseUri = null;
        return Task.CompletedTask;
    }

    public async ValueTask DisposeAsync()
    {
        await StopAsync();
        http.Dispose();
    }
}
```

- [ ] **Step 4: Run the source contract and compile-check the project**

Run on any platform:

```bash
npm run test:windows-contract
```

Expected: FAIL only for missing `Program.cs`, `MainForm.cs`, and packaging scripts.

Run on Windows or with a Windows-capable .NET SDK:

```powershell
dotnet build windows/PlanWeave/PlanWeave.csproj -c Release -r win-x64
```

Expected: PASS with zero errors.

- [ ] **Step 5: Commit the runtime foundation**

```bash
git add windows/PlanWeave/PlanWeave.csproj windows/PlanWeave/RuntimePaths.cs windows/PlanWeave/LocalServerProcess.cs
git commit -m "feat: add Windows local runtime foundation"
```

### Task 3: Implement the WebView2 window and retry experience

**Files:**
- Create: `windows/PlanWeave/Program.cs`
- Create: `windows/PlanWeave/MainForm.cs`
- Test: `tests/windows-client.test.mjs`

- [ ] **Step 1: Add the application entry point**

Create `windows/PlanWeave/Program.cs`:

```csharp
namespace PlanWeave;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        try
        {
            Application.Run(new MainForm());
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, "PlanWeave 无法启动", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
```

- [ ] **Step 2: Add the startup, WebView2, missing-runtime, and retry UI**

Create `windows/PlanWeave/MainForm.cs` with one `WebView2`, one centered status panel, and these concrete behaviors:

```csharp
using System.ComponentModel;
using System.Diagnostics;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace PlanWeave;

internal sealed class MainForm : Form
{
    private const string WebView2DownloadUrl = "https://developer.microsoft.com/microsoft-edge/webview2/";
    private readonly RuntimePaths paths = RuntimePaths.Create();
    private readonly WebView2 webView = new() { Dock = DockStyle.Fill, Visible = false };
    private readonly Label status = new() { AutoSize = true, TextAlign = ContentAlignment.MiddleCenter, MaximumSize = new Size(640, 0) };
    private readonly Button retry = new() { Text = "重新启动", AutoSize = true, Visible = false };
    private readonly Button webViewHelp = new() { Text = "下载 WebView2 Runtime", AutoSize = true, Visible = false };
    private readonly FlowLayoutPanel statusPanel = new() { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false };
    private LocalServerProcess? server;
    private CancellationTokenSource? startupCancellation;

    public MainForm()
    {
        Text = "PlanWeave";
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(980, 640);
        ClientSize = new Size(1440, 900);
        statusPanel.Controls.Add(status);
        statusPanel.Controls.Add(retry);
        statusPanel.Controls.Add(webViewHelp);
        statusPanel.Layout += (_, _) => CenterStatusControls();
        retry.Click += async (_, _) => await StartApplicationAsync();
        webViewHelp.Click += (_, _) => Process.Start(new ProcessStartInfo(WebView2DownloadUrl) { UseShellExecute = true });
        Controls.Add(webView);
        Controls.Add(statusPanel);
        Shown += async (_, _) => await StartApplicationAsync();
        FormClosing += OnFormClosing;
    }

    private void CenterStatusControls()
    {
        foreach (Control control in statusPanel.Controls)
            control.Margin = new Padding(Math.Max(12, (statusPanel.ClientSize.Width - control.Width) / 2), 10, 12, 0);
    }

    private async Task StartApplicationAsync()
    {
        startupCancellation?.Cancel();
        startupCancellation = new CancellationTokenSource();
        webView.Visible = false;
        statusPanel.Visible = true;
        status.Text = "正在打开 PlanWeave…";
        retry.Visible = false;
        webViewHelp.Visible = false;

        try
        {
            server ??= new LocalServerProcess(paths);
            var address = await server.StartAsync(startupCancellation.Token);
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: paths.WebViewDataDirectory);
            await webView.EnsureCoreWebView2Async(environment);
            webView.CoreWebView2.Settings.AreDevToolsEnabled = false;
            webView.CoreWebView2.Navigate(address.ToString());
            statusPanel.Visible = false;
            webView.Visible = true;
        }
        catch (WebView2RuntimeNotFoundException)
        {
            status.Text = "此电脑缺少 Microsoft Edge WebView2 Runtime。安装后即可运行 PlanWeave。";
            retry.Visible = true;
            webViewHelp.Visible = true;
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            status.Text = $"PlanWeave 启动失败：{error.Message}";
            retry.Visible = true;
        }
    }

    private void OnFormClosing(object? sender, FormClosingEventArgs eventArgs)
    {
        startupCancellation?.Cancel();
        server?.StopAsync().GetAwaiter().GetResult();
        server?.DisposeAsync().AsTask().GetAwaiter().GetResult();
    }
}
```

The pinned WebView2 SDK exposes `WebView2RuntimeNotFoundException`; do not replace this catch with a generic exception because the UI must distinguish a missing runtime from a broken local server.

- [ ] **Step 3: Run source tests and compile**

Run:

```bash
npm run test:windows-contract
```

Expected: FAIL only because packaging scripts do not exist.

Run on Windows:

```powershell
dotnet build windows/PlanWeave/PlanWeave.csproj -c Release -r win-x64
```

Expected: PASS with zero warnings treated as errors and `PlanWeave.exe` under `windows/PlanWeave/bin/Release/net8.0-windows/win-x64/`.

- [ ] **Step 4: Manually smoke-test the unpackaged window on Windows**

Prepare a minimal development package directory by placing `Runtime/node.exe`, `Web/server.mjs`, `Web/board-store.mjs`, and built `Web/dist/` next to the published executable, then run `PlanWeave.exe`.

Expected: a loading message appears, then the existing board UI opens; closing the window removes its Node child process from Task Manager.

- [ ] **Step 5: Commit the launcher UI**

```bash
git add windows/PlanWeave/Program.cs windows/PlanWeave/MainForm.cs
git commit -m "feat: host PlanWeave in Windows WebView2"
```

### Task 4: Build and smoke-test the portable ZIP

**Files:**
- Create: `windows/scripts/build-windows.ps1`
- Create: `windows/scripts/test-portable.ps1`
- Create: `windows/README.md`
- Create: `windows/docs/安装说明.md`
- Test: `tests/windows-client.test.mjs`

- [ ] **Step 1: Implement isolated portable-package smoke testing**

Create `windows/scripts/test-portable.ps1` with parameters `PackageDirectory` and optional `SkipLauncher`. It must:

```powershell
param(
  [Parameter(Mandatory = $true)][string]$PackageDirectory,
  [switch]$SkipLauncher
)
$ErrorActionPreference = "Stop"

$required = @(
  "PlanWeave.exe",
  "Runtime/node.exe",
  "Web/server.mjs",
  "Web/board-store.mjs",
  "Web/dist/client",
  "Web/dist/server",
  "INSTALL.md"
)
foreach ($relative in $required) {
  if (-not (Test-Path (Join-Path $PackageDirectory $relative))) { throw "缺少打包文件：$relative" }
}

$listener = [System.Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = ([Net.IPEndPoint]$listener.LocalEndpoint).Port
$listener.Stop()
$testData = Join-Path ([IO.Path]::GetTempPath()) ("planweave-windows-smoke-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $testData | Out-Null
$boardFile = Join-Path $testData "board.json"

$env:HOST = "127.0.0.1"
$env:PORT = "$port"
$env:PLANWEAVE_DATA_FILE = $boardFile
$server = Start-Process -FilePath (Join-Path $PackageDirectory "Runtime/node.exe") `
  -ArgumentList (Join-Path $PackageDirectory "Web/server.mjs") `
  -WorkingDirectory (Join-Path $PackageDirectory "Web") -PassThru -WindowStyle Hidden
try {
  $base = "http://127.0.0.1:$port"
  for ($attempt = 0; $attempt -lt 80; $attempt++) {
    try { $initial = Invoke-RestMethod "$base/api/board"; break } catch { Start-Sleep -Milliseconds 100 }
  }
  if ($null -eq $initial) { throw "打包后的本地服务未启动" }
  $initial.board.directions[0].name = "Windows 持久化验证"
  $payload = @{ board = $initial.board; baseRevision = $initial.revision } | ConvertTo-Json -Depth 100
  $saved = Invoke-RestMethod "$base/api/board" -Method Post -ContentType "application/json" -Body $payload
  if ($saved.revision -ne ($initial.revision + 1)) { throw "保存版本号未递增" }

  try {
    Invoke-WebRequest "$base/api/board" -Method Post -ContentType "application/json" -Body $payload | Out-Null
    throw "过期版本写入未返回冲突"
  } catch {
    if ($_.Exception.Response.StatusCode.value__ -ne 409) { throw }
  }
} finally {
  if (-not $server.HasExited) { Stop-Process -Id $server.Id -Force }
}

$server = Start-Process -FilePath (Join-Path $PackageDirectory "Runtime/node.exe") `
  -ArgumentList (Join-Path $PackageDirectory "Web/server.mjs") `
  -WorkingDirectory (Join-Path $PackageDirectory "Web") -PassThru -WindowStyle Hidden
try {
  for ($attempt = 0; $attempt -lt 80; $attempt++) {
    try { $reloaded = Invoke-RestMethod "http://127.0.0.1:$port/api/board"; break } catch { Start-Sleep -Milliseconds 100 }
  }
  if ($reloaded.board.directions[0].name -ne "Windows 持久化验证") { throw "重启后未恢复看板数据" }
} finally {
  if (-not $server.HasExited) { Stop-Process -Id $server.Id -Force }
  Remove-Item -Recurse -Force $testData
  Remove-Item Env:HOST, Env:PORT, Env:PLANWEAVE_DATA_FILE -ErrorAction SilentlyContinue
}

if (-not $SkipLauncher) {
  $launcher = Start-Process -FilePath (Join-Path $PackageDirectory "PlanWeave.exe") -PassThru
  Start-Sleep -Seconds 3
  if ($launcher.HasExited) { throw "PlanWeave.exe 启动后意外退出" }
  Stop-Process -Id $launcher.Id -Force
}
```

- [ ] **Step 2: Implement the reproducible Windows build**

Create `windows/scripts/build-windows.ps1` with parameters `Configuration = "Release"`, `NodeVersion = "22.13.0"`, and `BuildNumber = "1"`. Use repository-relative paths and perform these exact operations:

```powershell
param(
  [string]$Configuration = "Release",
  [string]$NodeVersion = "22.13.0",
  [string]$BuildNumber = "1"
)
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
$windows = Join-Path $root "windows"
$build = Join-Path $windows "build"
$dist = Join-Path $windows "dist"
$runtimeCache = Join-Path $windows ".runtime"
$package = Join-Path $build "PlanWeave-Windows-x64"
$zip = Join-Path $dist "PlanWeave-Windows-x64.zip"
$checksum = Join-Path $dist "SHA256SUMS-Windows-x64.txt"

if ($build -ne (Join-Path $windows "build") -or $dist -ne (Join-Path $windows "dist")) { throw "Windows 构建目录校验失败" }
Remove-Item -Recurse -Force $build, $dist -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $package, $dist, $runtimeCache | Out-Null
if (-not (Test-Path (Join-Path $root "dist/client")) -or -not (Test-Path (Join-Path $root "dist/server"))) {
  throw "网页产物不存在，请先运行 npm run build"
}

dotnet publish (Join-Path $windows "PlanWeave/PlanWeave.csproj") `
  --configuration $Configuration --runtime win-x64 --self-contained true `
  -p:Version=(Get-Content (Join-Path $root "package.json") | ConvertFrom-Json).version `
  -p:FileVersion="1.0.0.$BuildNumber" -o $package

$nodeArchiveName = "node-v$NodeVersion-win-x64.zip"
$nodeArchive = Join-Path $runtimeCache $nodeArchiveName
if (-not (Test-Path $nodeArchive)) {
  Invoke-WebRequest "https://nodejs.org/dist/v$NodeVersion/$nodeArchiveName" -OutFile $nodeArchive
}
$nodeExtract = Join-Path $runtimeCache "node-v$NodeVersion-win-x64"
Remove-Item -Recurse -Force $nodeExtract -ErrorAction SilentlyContinue
Expand-Archive $nodeArchive -DestinationPath $runtimeCache -Force
New-Item -ItemType Directory -Force -Path (Join-Path $package "Runtime"), (Join-Path $package "Web") | Out-Null
Copy-Item (Join-Path $nodeExtract "node.exe") (Join-Path $package "Runtime/node.exe")
Copy-Item -Recurse (Join-Path $root "dist") (Join-Path $package "Web/dist")
Copy-Item (Join-Path $root "macos/runtime/server.mjs") (Join-Path $package "Web/server.mjs")
Copy-Item (Join-Path $root "macos/runtime/board-store.mjs") (Join-Path $package "Web/board-store.mjs")
Copy-Item (Join-Path $windows "docs/安装说明.md") (Join-Path $package "INSTALL.md")

& (Join-Path $windows "scripts/test-portable.ps1") -PackageDirectory $package -SkipLauncher
Compress-Archive -Path (Join-Path $package "*") -DestinationPath $zip -CompressionLevel Optimal
$hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  PlanWeave-Windows-x64.zip" | Set-Content $checksum -Encoding ascii
```

After writing the script, add `if ($LASTEXITCODE -ne 0) { throw ... }` checks immediately after `dotnet publish` and any external command so PowerShell cannot continue after a native-process failure.

- [ ] **Step 3: Document contributor and user workflows**

Create `windows/README.md` with commands:

```powershell
npm ci
npm run build
pwsh -File windows/scripts/build-windows.ps1
pwsh -File windows/scripts/test-portable.ps1 -PackageDirectory windows/build/PlanWeave-Windows-x64
```

Create `windows/docs/安装说明.md` that states:

```markdown
# PlanWeave Windows 免安装版

1. 支持 Windows 10/11 x64；完整解压 `PlanWeave-Windows-x64.zip`。
2. 双击 `PlanWeave.exe`，不要直接在压缩包预览窗口中运行。
3. 若提示缺少 WebView2 Runtime，请从 https://developer.microsoft.com/microsoft-edge/webview2/ 安装 Evergreen Runtime。
4. 未签名版本可能触发 SmartScreen；核对 GitHub Release 的 SHA-256 后，可选择“更多信息”→“仍要运行”。
5. 数据位于 `%LOCALAPPDATA%\PlanWeave\board.json`，升级时替换程序目录不会删除数据。
6. 本版本不需要管理员权限，不写注册表，不安装系统服务，暂不包含账号云同步。

校验：`Get-FileHash .\PlanWeave-Windows-x64.zip -Algorithm SHA256`
```

- [ ] **Step 4: Run source and package tests**

Run on any platform:

```bash
npm run test:windows-contract
```

Expected: PASS.

Run on Windows after `npm run build`:

```powershell
pwsh -File windows/scripts/build-windows.ps1 -BuildNumber 1
pwsh -File windows/scripts/test-portable.ps1 -PackageDirectory windows/build/PlanWeave-Windows-x64
```

Expected: both commands exit 0; `windows/dist/PlanWeave-Windows-x64.zip` and `windows/dist/SHA256SUMS-Windows-x64.txt` exist; no Node process from the smoke test remains running.

- [ ] **Step 5: Commit portable packaging**

```bash
git add windows/scripts windows/README.md windows/docs/安装说明.md
git commit -m "feat: package portable Windows client"
```

### Task 5: Add Windows CI and Release Please publishing

**Files:**
- Modify: `.github/workflows/ci.yml`
- Modify: `.github/workflows/release-macos.yml`
- Modify: `tests/release-workflow.test.mjs`
- Modify: `release-please-config.json`
- Test: `tests/release-workflow.test.mjs`

- [ ] **Step 1: Extend the failing release-workflow tests first**

Add assertions to `tests/release-workflow.test.mjs`:

```js
test("builds and publishes the portable Windows client", async () => {
  const [ci, release, configSource] = await Promise.all([
    read(".github/workflows/ci.yml"),
    read(".github/workflows/release-macos.yml"),
    read("release-please-config.json"),
  ]);
  const config = JSON.parse(configSource);

  assert.match(ci, /windows:\s*\n/);
  assert.match(ci, /runs-on: windows-2025/);
  assert.match(ci, /windows\/scripts\/build-windows\.ps1/);
  assert.match(ci, /PlanWeave-Windows-x64\.zip/);
  assert.match(release, /Build Windows x64 client/);
  assert.match(release, /runs-on: windows-2025/);
  assert.match(release, /PlanWeave-Windows-x64-\$\{\{ env\.RELEASE_TAG \}\}/);
  assert.match(release, /release-assets\/PlanWeave-Windows-x64\.zip/);
  assert.match(release, /SHA256SUMS\.txt/);
  assert.deepEqual(config.packages["."]["extra-files"], [
    { type: "generic", path: "macos/Resources/Info.plist" },
    { type: "generic", path: "windows/PlanWeave/PlanWeave.csproj" },
  ]);
});
```

Update existing test names and source assertions from “macOS clients” to “native clients” where appropriate, but keep the existing macOS matrix assertions.

- [ ] **Step 2: Run the release test and verify it fails**

Run:

```bash
node --test tests/release-workflow.test.mjs
```

Expected: FAIL because the workflows and Release Please config do not mention Windows.

- [ ] **Step 3: Add the Windows CI job**

Append to `.github/workflows/ci.yml`:

```yaml
  windows:
    name: Windows x64 build
    runs-on: windows-2025
    timeout-minutes: 30
    steps:
      - name: Checkout
        uses: actions/checkout@v6
      - name: Set up Node.js
        uses: actions/setup-node@v6
        with:
          node-version: 22.13.0
          cache: npm
      - name: Set up .NET
        uses: actions/setup-dotnet@v5
        with:
          dotnet-version: 8.0.x
      - name: Install dependencies
        run: npm ci
      - name: Build embedded web app
        run: npm run build
      - name: Build Windows portable client
        shell: pwsh
        run: ./windows/scripts/build-windows.ps1 -BuildNumber ${{ github.run_number }}
      - name: Test Windows portable client
        shell: pwsh
        run: ./windows/scripts/test-portable.ps1 -PackageDirectory ./windows/build/PlanWeave-Windows-x64
      - name: Upload Windows build
        uses: actions/upload-artifact@v7
        with:
          name: PlanWeave-Windows-x64-${{ github.sha }}
          if-no-files-found: error
          retention-days: 14
          path: |
            windows/dist/PlanWeave-Windows-x64.zip
            windows/dist/SHA256SUMS-Windows-x64.txt
            windows/docs/安装说明.md
```

- [ ] **Step 4: Add the Windows release job and publish asset**

Keep `release-please` unchanged. Add a separate `build-windows` job to `.github/workflows/release-macos.yml` so Unix/macOS matrix shells remain untouched:

```yaml
  build-windows:
    name: Build Windows x64 client
    needs: release-please
    if: ${{ needs.release-please.outputs.release_created == 'true' }}
    runs-on: windows-2025
    timeout-minutes: 30
    env:
      RELEASE_TAG: ${{ needs.release-please.outputs.tag_name }}
    steps:
      - name: Checkout
        uses: actions/checkout@v6
        with:
          ref: ${{ needs.release-please.outputs.sha }}
          fetch-depth: 0
      - name: Set up Node.js
        uses: actions/setup-node@v6
        with:
          node-version: 22.13.0
          cache: npm
      - name: Set up .NET
        uses: actions/setup-dotnet@v5
        with:
          dotnet-version: 8.0.x
      - name: Install dependencies
        run: npm ci
      - name: Build embedded web app
        run: npm run build
      - name: Build Windows portable client
        shell: pwsh
        run: ./windows/scripts/build-windows.ps1 -BuildNumber ${{ github.run_number }}
      - name: Upload Windows build
        uses: actions/upload-artifact@v7
        with:
          name: PlanWeave-Windows-x64-${{ env.RELEASE_TAG }}
          if-no-files-found: error
          retention-days: 30
          path: |
            windows/dist/PlanWeave-Windows-x64.zip
            windows/dist/SHA256SUMS-Windows-x64.txt
```

Change the publish job dependency to:

```yaml
needs: [release-please, build, build-windows]
```

Keep the existing artifact download pattern `PlanWeave-*-${{ env.RELEASE_TAG }}`. Extend checksum generation to include `PlanWeave-*.zip` and `PlanWeave-*.dmg` as it already does, then add this exact argument to `gh release upload`:

```bash
release-assets/PlanWeave-Windows-x64.zip \
```

Rename the workflow to `Release Native Clients` and the publish job to `Publish native release`; retain the filename so existing repository configuration and tests do not need a risky file move.

- [ ] **Step 5: Add Windows version ownership to Release Please**

Update `release-please-config.json`:

```json
"extra-files": [
  { "type": "generic", "path": "macos/Resources/Info.plist" },
  { "type": "generic", "path": "windows/PlanWeave/PlanWeave.csproj" }
]
```

The `<Version>` annotation in `PlanWeave.csproj` makes Release Please keep the Windows executable's product version aligned with `package.json` and the macOS plist.

- [ ] **Step 6: Run release and contract tests**

Run:

```bash
node --test tests/windows-client.test.mjs tests/release-workflow.test.mjs
```

Expected: PASS with all Windows and existing macOS release assertions satisfied.

- [ ] **Step 7: Commit CI and release integration**

```bash
git add .github/workflows/ci.yml .github/workflows/release-macos.yml release-please-config.json tests/release-workflow.test.mjs
git commit -m "feat: publish Windows portable releases"
```

### Task 6: Update product documentation and run full validation

**Files:**
- Modify: `README.md`
- Modify: `tests/rendered-html.test.mjs`
- Test: all test and build surfaces

- [ ] **Step 1: Add failing documentation assertions**

Extend the release documentation test in `tests/release-workflow.test.mjs` or add a focused test in `tests/windows-client.test.mjs`:

```js
test("documents Windows portability and local data boundaries", async () => {
  const readme = await read("README.md");
  assert.match(readme, /Windows 10\/11 x64/);
  assert.match(readme, /PlanWeave-Windows-x64\.zip/);
  assert.match(readme, /%LOCALAPPDATA%\\PlanWeave\\board\.json/);
  assert.match(readme, /WebView2/);
  assert.match(readme, /SmartScreen/);
  assert.match(readme, /暂不.*云同步|本地数据/);
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run:

```bash
node --test tests/windows-client.test.mjs
```

Expected: FAIL because the root README does not yet describe Windows.

- [ ] **Step 3: Add Windows usage and release documentation**

Add a `Windows 客户端` section to `README.md` containing:

```markdown
## Windows 客户端

Windows 10/11 x64 用户可从 GitHub Release 下载 `PlanWeave-Windows-x64.zip`。完整解压后双击 `PlanWeave.exe` 即可运行，无需管理员权限或安装 .NET；界面依赖 Microsoft Edge WebView2 Runtime。

本地数据保存在 `%LOCALAPPDATA%\PlanWeave\board.json`，覆盖升级程序目录不会删除看板。当前 Windows 版本与 macOS 客户端一样以本机数据为主，账号云同步将在后续版本接入。未签名版本首次运行可能显示 SmartScreen，建议先使用 Release 附带的 `SHA256SUMS.txt` 核对文件。
```

Update the CI/CD artifact list to include the Windows ZIP and state that Release Please publishes all three native targets from the same released SHA.

Update `tests/rendered-html.test.mjs` only if an existing README/source safeguard assumes a macOS-only client; do not change application UI assertions for a packaging-only feature.

- [ ] **Step 4: Run all local cross-platform checks**

Run:

```bash
npm run lint
npm run build
node --test tests/*.test.mjs
git diff --check
```

Expected: all commands PASS. On macOS, also run:

```bash
./macos/scripts/build-apple-silicon.sh
```

Expected: the Apple Silicon DMG/ZIP build still succeeds, proving the shared local runtime changes did not regress macOS.

- [ ] **Step 5: Run the authoritative Windows validation in GitHub Actions**

Push the implementation branch and wait for `Windows x64 build`, `Web checks`, `Intel macOS build`, and `Apple Silicon macOS build`.

Expected: every job succeeds; the Windows job exposes `PlanWeave-Windows-x64-<sha>` containing ZIP, checksum, and installation guide.

- [ ] **Step 6: Commit documentation and any assertion repairs**

```bash
git add README.md tests/windows-client.test.mjs tests/rendered-html.test.mjs
git commit -m "docs: add Windows portable client guidance"
```

### Task 7: Publish the first Windows release

**Files:**
- No code changes expected unless CI reveals a verified defect.

- [ ] **Step 1: Push the conventional feature commits**

Run:

```bash
git push origin main
```

Expected: CI passes and Release Please updates or creates a Release PR proposing the next minor version because the implementation contains `feat:` commits.

- [ ] **Step 2: Review the Release Please PR**

Verify that the PR updates:

- `package.json`
- `package-lock.json`
- `.release-please-manifest.json`
- `CHANGELOG.md`
- `macos/Resources/Info.plist`
- `windows/PlanWeave/PlanWeave.csproj`

Expected: every version is identical and the changelog includes the Windows portable client.

- [ ] **Step 3: Merge the Release Please PR**

Merge only after its CI is green.

Expected: `Release Native Clients` creates the new tag and GitHub Release, builds the exact released SHA on macOS and Windows, and finishes successfully.

- [ ] **Step 4: Verify published assets and checksums**

The GitHub Release must contain:

```text
PlanWeave-Windows-x64.zip
PlanWeave-Apple-Silicon.dmg
PlanWeave-Apple-Silicon.zip
PlanWeave-Intel.dmg
PlanWeave-Intel.zip
SHA256SUMS.txt
INSTALL.md
```

Download `PlanWeave-Windows-x64.zip` and verify its SHA-256 line matches `SHA256SUMS.txt`.

- [ ] **Step 5: Complete a clean Windows 10/11 acceptance test**

On a clean Windows 10/11 x64 environment:

1. Extract the ZIP fully.
2. Launch `PlanWeave.exe` without elevation.
3. Create or edit an item.
4. Close and reopen the app.
5. Confirm the item and revision persist under `%LOCALAPPDATA%\PlanWeave\board.json`.
6. Confirm no Node process remains after exit.
7. Move the extracted application directory and launch again; confirm the same board loads.

Expected: every acceptance criterion passes without installing PlanWeave, .NET, a service, or a registry entry. If WebView2 is absent, the intended message and official download action appear.
