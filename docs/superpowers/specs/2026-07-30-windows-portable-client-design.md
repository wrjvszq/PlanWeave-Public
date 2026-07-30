# PlanWeave Windows Portable Client Design

## Goal

Add a portable Windows 10/11 x64 client to PlanWeave and publish it automatically with every Release Please release. The client must run after extracting a ZIP, require no administrator privileges, preserve user data across upgrades, and reuse the existing PlanWeave web application and local board storage behavior.

The first Windows release remains local-first. Account-based cross-platform synchronization is a separate follow-up; the Windows architecture must keep the board API boundary reusable so the local endpoint can later be replaced by a cloud endpoint.

## Delivery scope

- Support Windows 10 and Windows 11 on x64 Intel/AMD computers.
- Publish only `PlanWeave-Windows-x64.zip`; do not create an installer.
- Allow the ZIP to be extracted and run from any user-writable directory.
- Do not require administrator access, registry changes, or a Windows service.
- Do not add automatic updates in the first release.
- Do not add Windows ARM64 support in the first release.
- Do not add account login or cloud synchronization in this release.

## Runtime architecture

The portable package contains:

- `PlanWeave.exe`, a small native Windows launcher and window host.
- The self-contained .NET runtime required by the launcher.
- A Windows x64 Node.js runtime.
- The built PlanWeave web application.
- The existing local HTTP server and board-store modules.
- Windows installation and troubleshooting documentation.

At startup, `PlanWeave.exe` selects an available loopback port, starts the bundled Node.js local server, waits for a successful readiness probe, and then opens the local URL inside Microsoft Edge WebView2. The launcher passes the chosen port and the board data path to the child process through environment variables.

The local server remains bound only to `127.0.0.1`. It must not listen on a LAN interface. Closing the final application window terminates the child server process. The launcher also attempts to terminate the child process during normal application shutdown.

## User data

Board state is stored outside the extracted application directory at:

`%LOCALAPPDATA%\PlanWeave\board.json`

This keeps data intact when the user replaces or deletes an older portable application directory. The existing atomic temporary-file-and-rename persistence mechanism remains the source of truth. The browser-local recovery copy remains optional and secondary to `board.json`.

The Windows client uses the existing `/api/board` revision contract, including optimistic concurrency checks and conflict responses. This preserves the current UI behavior and gives the later cloud-sync work a stable API boundary.

## Window and user experience

The Windows client presents the existing PlanWeave interface and retains editing, drag and drop, filtering, responsive layout, and month/week/day views.

During startup, the window shows a simple PlanWeave loading state while the bundled server becomes ready. When readiness succeeds, WebView2 navigates to the local board automatically.

If the preferred port is unavailable, the launcher selects another available loopback port without user configuration. If the local server exits or readiness fails, the client shows a concise error, preserves diagnostic details for troubleshooting, and offers a retry action.

If Microsoft Edge WebView2 Runtime is unavailable, the client explains that it is required and provides Microsoft's official download link. PlanWeave does not silently install WebView2 or request elevation.

The first release has no in-app updater. Upgrading consists of downloading and extracting a newer ZIP; the data remains in `%LOCALAPPDATA%`.

## Implementation boundaries

Windows-specific code lives under a new `windows/` directory. It owns only native window hosting, WebView2 lifecycle, child-process lifecycle, portable packaging, and Windows documentation.

The existing cross-platform web app remains the product UI. The existing local server and board store should be reused rather than forked. If small shared-runtime changes are required, they must remain compatible with the macOS package and its tests.

No new general-purpose desktop framework such as Electron or Tauri is introduced. The Windows launcher uses C#/.NET with WebView2 because this provides a small platform-native host while preserving the current web application architecture.

## Build and package

GitHub Actions builds the client on a Windows x64 runner. The build performs these steps:

1. Install the pinned Node.js version and project dependencies.
2. Build the embedded PlanWeave web application.
3. Publish the C# launcher for `win-x64` as a self-contained application.
4. Download or provision the pinned Windows x64 Node.js runtime used inside the portable package.
5. Assemble the launcher, .NET files, Node.js runtime, web output, local runtime modules, and documentation.
6. Run package-level smoke checks.
7. Create `PlanWeave-Windows-x64.zip` and a per-package checksum.

The package must not depend on the build machine's Node.js or .NET installations after extraction. WebView2 remains the one external runtime dependency because supported Windows versions generally include it and Microsoft maintains it independently.

## CI and release lifecycle

Normal CI adds a Windows x64 job alongside the existing web and macOS jobs. It validates the launcher build and portable package on every pull request and push to `main`.

The existing Release Please workflow remains the sole version owner. After a Release PR is merged and Release Please creates a release, the workflow builds all supported clients from the exact released SHA and uploads:

- `PlanWeave-Windows-x64.zip`
- `PlanWeave-Apple-Silicon.dmg`
- `PlanWeave-Apple-Silicon.zip`
- `PlanWeave-Intel.dmg`
- `PlanWeave-Intel.zip`
- `SHA256SUMS.txt`
- `INSTALL.md`

The combined checksum file covers all Windows and macOS binary archives. The publish job uploads to the Release already created by Release Please and remains safe to rerun with `--clobber`.

## Error handling and security

- Bind the local server exclusively to the loopback address.
- Choose ports dynamically and pass the selected value explicitly to the child process.
- Quote and validate all paths passed to child processes.
- Store user data only in the current user's local application-data directory.
- Never request administrator privileges.
- Never modify the registry or install a background service.
- Terminate the bundled server when the application exits.
- Report missing package files, server startup failures, WebView2 absence, and unexpected child-process exits with actionable messages.

The first release is unsigned. Windows SmartScreen may warn on first launch. Documentation must explain how to verify `SHA256SUMS.txt` and how to choose “More info” and “Run anyway” when the user trusts the GitHub Release. Code signing can be added later without changing the package architecture.

## Validation

Automated validation must prove:

- The Windows launcher builds for `win-x64`.
- The portable ZIP contains the launcher, its self-contained runtime, Node.js, web assets, server modules, and documentation.
- The packaged local server starts on a loopback port and serves the board UI.
- A board write is persisted under an isolated test data directory.
- Restarting the server reloads the saved board and revision.
- Concurrent stale revisions return a conflict without overwriting newer data.
- The package does not require administrator permissions or write data inside the application directory.
- CI and release workflows build Windows only from the expected commit and publish the ZIP with checksums.
- Existing macOS build and local-server behavior remains covered by current regression tests.

Manual release verification must include extracting the ZIP on a clean Windows 10 or Windows 11 x64 environment, launching `PlanWeave.exe`, editing a board, restarting the app, and confirming that the change persists.

## Documentation

The root README and Release installation guide describe:

- Supported Windows versions and architecture.
- ZIP extraction and launch steps.
- The `%LOCALAPPDATA%\PlanWeave` data location.
- Upgrade behavior.
- WebView2 troubleshooting.
- SmartScreen behavior and checksum verification.
- The local-only limitation of the first Windows release.

## Acceptance criteria

The feature is complete when CI can build and smoke-test `PlanWeave-Windows-x64.zip`, a Release Please release automatically includes that ZIP and its checksum, and a Windows 10/11 x64 user can extract, launch, edit, close, reopen, and recover the same local board without installing PlanWeave or running as administrator.
