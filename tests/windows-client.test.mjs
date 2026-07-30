import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function read(path) {
  return readFile(new URL(path, root), "utf8");
}

test("defines a self-contained Windows x64 WebView2 client", async () => {
  const [project, program, runtimePaths, localServerProcess, mainForm] = await Promise.all([
    read("windows/PlanWeave/PlanWeave.csproj"),
    read("windows/PlanWeave/Program.cs"),
    read("windows/PlanWeave/RuntimePaths.cs"),
    read("windows/PlanWeave/LocalServerProcess.cs"),
    read("windows/PlanWeave/MainForm.cs"),
  ]);
  const sources = [project, program, runtimePaths, localServerProcess, mainForm].join("\n");

  assert.match(project, /<TargetFramework>net8\.0-windows<\/TargetFramework>/);
  assert.match(project, /<UseWindowsForms>true<\/UseWindowsForms>/);
  assert.match(project, /<RuntimeIdentifier>win-x64<\/RuntimeIdentifier>/);
  assert.match(project, /<SelfContained>true<\/SelfContained>/);
  assert.match(project, /Microsoft\.Web\.WebView2/);
  assert.match(program, /Application\.Run\(new MainForm\(\)\)/);
  assert.match(runtimePaths, /LocalApplicationData/);
  assert.match(runtimePaths, /Path\.Combine\(dataDirectory, "board\.json"\)/);
  assert.match(localServerProcess, /127\.0\.0\.1/);
  assert.match(localServerProcess, /PLANWEAVE_DATA_FILE/);
  assert.match(localServerProcess, /ProcessStartInfo/);
  assert.match(localServerProcess, /Kill\(entireProcessTree: true\)/);
  assert.match(mainForm, /CoreWebView2Environment\.CreateAsync/);
  assert.match(mainForm, /WebView2 Runtime/);
  assert.doesNotMatch(sources, /Registry|runas|WindowsService/);
});

test("defines the Windows desktop entry point", async () => {
  const program = await read("windows/PlanWeave/Program.cs");

  assert.match(program, /\[STAThread\]/);
  assert.match(program, /ApplicationConfiguration\.Initialize\(\)/);
  assert.match(program, /Application\.Run\(new MainForm\(\)\)/);
  assert.match(program, /catch \(Exception ex\)/);
  assert.match(program, /MessageBox\.Show\([^;]*\$"PlanWeave 启动失败：\{ex\.Message\}"/s);
  assert.match(program, /MessageBoxIcon\.Error/);
});

test("defines the Windows WebView2 host form behavior", async () => {
  const mainForm = await read("windows/PlanWeave/MainForm.cs");

  assert.match(mainForm, /public sealed class MainForm : Form/);
  assert.match(mainForm, /Text = "PlanWeave"/);
  assert.match(mainForm, /StartPosition = FormStartPosition\.CenterScreen/);
  assert.match(mainForm, /MinimumSize = new Size\(980, 640\)/);
  assert.match(mainForm, /ClientSize = new Size\(1440, 900\)/);
  assert.match(mainForm, /Dock = DockStyle\.Fill/);
  assert.match(mainForm, /Visible = false/);
  assert.match(mainForm, /new TableLayoutPanel[\s\S]*ColumnCount = 1[\s\S]*RowCount = 3/);
  assert.match(mainForm, /Anchor = AnchorStyles\.None/);
  assert.match(mainForm, /正在打开 PlanWeave/);
  assert.match(mainForm, /重试/);
  assert.match(mainForm, /下载 WebView2 Runtime/);
  assert.match(mainForm, /https:\/\/developer\.microsoft\.com\/microsoft-edge\/webview2\//);
  assert.match(mainForm, /Shown \+= async \(_, _\) => await StartApplicationAsync\(\)/);
  assert.match(mainForm, /_startupCancellationTokenSource\?\.Cancel\(\)/);
  assert.match(mainForm, /_startupCancellationTokenSource = new CancellationTokenSource\(\)/);
  assert.match(mainForm, /_retryButton[\s\S]*Enabled = false/);
  assert.match(mainForm, /_downloadRuntimeButton[\s\S]*Visible = false/);
  assert.match(mainForm, /ShowStatus\("正在打开 PlanWeave…", showRetry: false, showRuntimeDownload: false\)/);
  assert.match(mainForm, /_server \?\?= new LocalServerProcess\(_paths\)/);
  assert.match(mainForm, /await _server\.StartAsync\(cancellationToken\)/);
  assert.match(mainForm, /CoreWebView2Environment\.GetAvailableBrowserVersionString\(\)/);
  assert.match(mainForm, /catch \(WebView2RuntimeNotFoundException\)/);
  assert.match(mainForm, /CoreWebView2Environment\.CreateAsync\(userDataFolder: _paths\.WebViewDataDirectory\)/);
  assert.match(mainForm, /await _webView\.EnsureCoreWebView2Async\(environment\)/);
  assert.match(mainForm, /_webView\.CoreWebView2\.Settings\.AreDevToolsEnabled = false/);
  assert.match(mainForm, /NavigationStarting \+= HandleNavigationStarting/);
  assert.match(mainForm, /Uri\.TryCreate\(args\.Uri, UriKind\.Absolute, out var targetUri\)/);
  assert.match(mainForm, /IsAllowedLocalNavigation\(targetUri\)/);
  assert.match(mainForm, /args\.Cancel = true/);
  assert.match(mainForm, /UseShellExecute = true/);
  assert.match(mainForm, /Navigate\(baseUri\.ToString\(\)\)/);
  assert.match(mainForm, /ShowWebView\(\)/);
  assert.match(mainForm, /OperationCanceledException/);
  assert.match(mainForm, /WebView2 Runtime 未安装/);
  assert.match(mainForm, /启动失败/);
  assert.match(mainForm, /if \(IsDisposed \|\| !IsHandleCreated\)/);
  assert.match(mainForm, /FormClosing/);
  assert.match(mainForm, /private async void HandleFormClosing\(object\? sender, FormClosingEventArgs args\)/);
  assert.match(mainForm, /if \(_isShuttingDown\)[\s\S]*args\.Cancel = true[\s\S]*return;/);
  assert.match(mainForm, /args\.Cancel = true/);
  assert.match(mainForm, /_shutdownComplete = true/);
  assert.match(mainForm, /BeginInvoke\(\(MethodInvoker\)Close\)/);
  assert.match(mainForm, /await ShutdownAsync\(\)\.ConfigureAwait\(true\)/);
  assert.match(mainForm, /await ResetServerAsync\(\)\.ConfigureAwait\(true\)/);
  assert.match(mainForm, /_webView\.Dispose\(\)/);
  assert.match(mainForm, /AppendShutdownError\(ex\)/);
  assert.match(mainForm, /File\.AppendAllText\(_paths\.LogFile/);
  assert.match(mainForm, /Process termination was already attempted/);
  assert.match(mainForm, /MessageBox\.Show\([^;]*PlanWeave 关闭时遇到问题/s);
  assert.match(mainForm, /await server\.DisposeAsync\(\)/);
  assert.match(mainForm, /NewWindowRequested \+= HandleNewWindowRequested/);
  assert.match(mainForm, /_isNewWindowHandlerAttached = true/);
  assert.match(mainForm, /private void HandleNewWindowRequested\(object\? sender, CoreWebView2NewWindowRequestedEventArgs args\)/);
  assert.match(mainForm, /args\.Handled = true/);
  assert.match(mainForm, /OpenExternalUri\(targetUri\)/);
  assert.match(mainForm, /IsAllowedExternalUri\(uri\)/);
  assert.match(mainForm, /uri\.Scheme == Uri\.UriSchemeHttp/);
  assert.match(mainForm, /uri\.Scheme == Uri\.UriSchemeHttps/);
  assert.match(mainForm, /catch \(Win32Exception ex\)/);
  assert.match(mainForm, /catch \(InvalidOperationException ex\)/);
  assert.match(mainForm, /无法打开外部链接/);
  assert.doesNotMatch(mainForm, /GetAwaiter\(\)\.GetResult|\.Wait\(\)/);
  assert.doesNotMatch(mainForm, /FormClosed \+= async/);
  assert.doesNotMatch(mainForm, /StopAsync[\s\S]{0,120}DisposeAsync|DisposeAsync[\s\S]{0,120}StopAsync/);
});

test("defines the Windows local runtime foundation", async () => {
  const [project, runtimePaths, localServerProcess] = await Promise.all([
    read("windows/PlanWeave/PlanWeave.csproj"),
    read("windows/PlanWeave/RuntimePaths.cs"),
    read("windows/PlanWeave/LocalServerProcess.cs"),
  ]);
  const sources = `${project}\n${runtimePaths}\n${localServerProcess}`;

  assert.match(project, /<Project Sdk="Microsoft\.NET\.Sdk">/);
  assert.match(project, /<OutputType>WinExe<\/OutputType>/);
  assert.match(project, /<TargetFramework>net8\.0-windows<\/TargetFramework>/);
  assert.match(project, /<UseWindowsForms>true<\/UseWindowsForms>/);
  assert.match(project, /<ImplicitUsings>enable<\/ImplicitUsings>/);
  assert.match(project, /<Nullable>enable<\/Nullable>/);
  assert.match(project, /<RuntimeIdentifier>win-x64<\/RuntimeIdentifier>/);
  assert.match(project, /<SelfContained>true<\/SelfContained>/);
  assert.match(project, /<PublishSingleFile>false<\/PublishSingleFile>/);
  assert.match(project, /<PublishTrimmed>false<\/PublishTrimmed>/);
  assert.match(project, /<AssemblyName>PlanWeave<\/AssemblyName>/);
  assert.match(project, /<RootNamespace>PlanWeave<\/RootNamespace>/);
  assert.match(project, /<Version>1\.4\.1<\/Version>\s*<!-- x-release-please-version -->/);
  assert.match(project, /<PackageReference Include="Microsoft\.Web\.WebView2" Version="1\.0\.4078\.44" \/>/);

  assert.match(runtimePaths, /public sealed record RuntimePaths/);
  assert.match(runtimePaths, /AppContext\.BaseDirectory/);
  assert.match(runtimePaths, /Environment\.SpecialFolder\.LocalApplicationData/);
  assert.match(runtimePaths, /Path\.Combine\(.*"Runtime".*"node\.exe"/s);
  assert.match(runtimePaths, /Path\.Combine\(.*"Web".*"server\.mjs"/s);
  assert.match(runtimePaths, /Path\.Combine\(.*"Web".*"dist".*"client"/s);
  assert.match(runtimePaths, /Path\.Combine\(.*"Web".*"dist".*"server"/s);
  assert.match(runtimePaths, /Path\.Combine\(.*"PlanWeave".*"board\.json"/s);
  assert.match(runtimePaths, /Path\.Combine\(.*"PlanWeave".*"WebView2"/s);
  assert.match(runtimePaths, /Path\.Combine\(.*"PlanWeave".*"server\.log"/s);
  assert.match(runtimePaths, /Directory\.CreateDirectory\(DataDirectory\)/);
  assert.doesNotMatch(runtimePaths, /Directory\.SetCurrentDirectory|Environment\.CurrentDirectory/);

  assert.match(localServerProcess, /public sealed class LocalServerProcess : IAsyncDisposable/);
  assert.match(localServerProcess, /using System\.Net\.Sockets;/);
  assert.match(localServerProcess, /TcpListener\(IPAddress\.Loopback, 0\)/);
  assert.match(localServerProcess, /private const int MaxStartAttempts = 3/);
  assert.match(localServerProcess, /for \(var attempt = 1; attempt <= MaxStartAttempts; attempt\+\+\)/);
  assert.match(localServerProcess, /new Uri\(\$"http:\/\/127\.0\.0\.1:\{port\}\/"\)/);
  assert.match(localServerProcess, /BaseUri = baseUri/);
  assert.match(localServerProcess, /ProcessStartInfo/);
  assert.match(localServerProcess, /FileName = _paths\.NodeExecutable/);
  assert.match(localServerProcess, /WorkingDirectory = _paths\.WebDirectory/);
  assert.match(localServerProcess, /UseShellExecute = false/);
  assert.match(localServerProcess, /CreateNoWindow = true/);
  assert.match(localServerProcess, /RedirectStandardOutput = true/);
  assert.match(localServerProcess, /RedirectStandardError = true/);
  assert.match(localServerProcess, /ArgumentList\.Add\(_paths\.ServerScript\)/);
  assert.match(localServerProcess, /\["HOST"\] = "127\.0\.0\.1"/);
  assert.match(localServerProcess, /\["PORT"\] = port\.ToString/);
  assert.match(localServerProcess, /\["PLANWEAVE_DATA_FILE"\] = _paths\.BoardFile/);
  assert.match(localServerProcess, /BeginOutputReadLine\(\)/);
  assert.match(localServerProcess, /BeginErrorReadLine\(\)/);
  assert.match(localServerProcess, /TimeSpan\.FromSeconds\(8\)/);
  assert.match(localServerProcess, /throw new TimeoutException\(\$"PlanWeave 本地服务启动超时，请查看日志：\{_paths\.LogFile\}"/);
  assert.match(localServerProcess, /catch \(OperationCanceledException\) when \(timeout\.IsCancellationRequested && !cancellationToken\.IsCancellationRequested\)/);
  assert.match(localServerProcess, /cancellationToken\.ThrowIfCancellationRequested\(\)/);
  assert.match(localServerProcess, /Task\.Delay\(200, linked\.Token\)/);
  assert.match(localServerProcess, /Kill\(entireProcessTree: true\)/);
  assert.match(localServerProcess, /StopAsync\(CancellationToken\.None\)/);
  assert.match(localServerProcess, /await process\.WaitForExitAsync\(\)\.WaitAsync\(ProcessExitTimeout\)/);
  assert.match(localServerProcess, /finally[\s\S]*process\.Dispose\(\)[\s\S]*await logWriter\.DisposeAsync\(\)/);
  assert.match(localServerProcess, /DisposeAsync/);
  assert.match(localServerProcess, /_httpClient\.Dispose\(\)/);
  assert.doesNotMatch(sources, /Registry|runas|WindowsService/);
});

test("builds a portable package with an isolated smoke test", async () => {
  const [buildScript, smokeTest] = await Promise.all([
    read("windows/scripts/build-windows.ps1"),
    read("windows/scripts/test-portable.ps1"),
  ]);
  const scripts = `${buildScript}\n${smokeTest}`;

  assert.match(buildScript, /node-v22\.13\.0-win-x64\.zip/);
  assert.match(buildScript, /dotnet publish/);
  assert.match(buildScript, /--runtime win-x64/);
  assert.match(buildScript, /--self-contained true/);
  assert.match(buildScript, /PlanWeave-Windows-x64\.zip/);
  assert.match(buildScript, /test-portable\.ps1/);
  assert.match(smokeTest, /TcpListener/);
  assert.doesNotMatch(smokeTest, /Get-NetTCPConnection/);
  assert.match(scripts, /PLANWEAVE_DATA_FILE/);
  assert.match(smokeTest, /api\/board/);
  assert.match(smokeTest, /409/);
});
