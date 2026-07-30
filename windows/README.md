# PlanWeave Windows Portable Package

This directory contains the Windows 10/11 x64 portable WebView2 client and packaging scripts.

## Requirements

- Windows 10/11 x64
- .NET 8 SDK
- PowerShell 7 (`pwsh`)
- Node.js 22.13.0 or newer for repository builds

## Contributor Commands

From the repository root:

```powershell
npm ci
npm run build
pwsh ./windows/scripts/build-windows.ps1
pwsh ./windows/scripts/test-portable.ps1 -PackageDirectory ./windows/build/package
```

`build-windows.ps1` publishes the WinForms host, downloads the official Node.js Windows x64 runtime with SHA256 verification, assembles the portable directory, runs the package smoke test, and writes `windows/dist/PlanWeave-Windows-x64.zip` plus `windows/dist/SHA256SUMS-Windows-x64.txt`.

## Package Layout

```text
PlanWeave.exe
Runtime/node.exe
Web/server.mjs
Web/board-store.mjs
Web/dist/client/
Web/dist/server/
INSTALL.md
```

The package is self-contained for the local Node server and .NET runtime. Microsoft Edge WebView2 Runtime is still required on the target machine.
