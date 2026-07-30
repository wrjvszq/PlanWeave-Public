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
  assert.match(runtimePaths, /PlanWeave[\\/]board\.json/);
  assert.match(localServerProcess, /127\.0\.0\.1/);
  assert.match(localServerProcess, /PLANWEAVE_DATA_FILE/);
  assert.match(localServerProcess, /ProcessStartInfo/);
  assert.match(localServerProcess, /Kill\(entireProcessTree: true\)/);
  assert.match(mainForm, /CoreWebView2Environment\.CreateAsync/);
  assert.match(mainForm, /WebView2 Runtime/);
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
