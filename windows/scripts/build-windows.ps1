param(
    [string]$Configuration = "Release",
    [string]$NodeVersion = "22.13.0",
    [ValidateRange(0, 65535)]
    [int]$BuildNumber = 1
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Invoke-CheckedCommand {
    param(
        [string]$FilePath,
        [string[]]$Arguments
    )

    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$FilePath failed with exit code $LASTEXITCODE"
    }
    $global:LASTEXITCODE = 0
}

function Copy-RequiredFile {
    param(
        [string]$Source,
        [string]$Destination
    )

    if (-not (Test-Path -LiteralPath $Source -PathType Leaf)) {
        throw "Missing required file: $Source"
    }
    Copy-Item -LiteralPath $Source -Destination $Destination -Force
}

function Get-DirectorySize {
    param([string]$Path)

    return (Get-ChildItem -LiteralPath $Path -Recurse -File | Measure-Object -Property Length -Sum).Sum
}

$scriptDirectory = Split-Path -Parent $PSCommandPath
$rootDirectory = (Resolve-Path (Join-Path $scriptDirectory "../..")).Path
$windowsDirectory = Join-Path $rootDirectory "windows"
$buildDirectory = Join-Path $windowsDirectory "build"
$distDirectory = Join-Path $windowsDirectory "dist"
$runtimeCacheDirectory = Join-Path $windowsDirectory ".runtime"
$publishDirectory = Join-Path $buildDirectory "publish"
$packageDirectory = Join-Path $buildDirectory "package"
$projectPath = Join-Path $windowsDirectory "PlanWeave/PlanWeave.csproj"
$clientDistDirectory = Join-Path $rootDirectory "dist/client"
$serverDistDirectory = Join-Path $rootDirectory "dist/server"
$maxZipSizeBytes = 2147483648

if ($buildDirectory -ne (Join-Path $windowsDirectory "build")) {
    throw "Refusing to clean unexpected build directory: $buildDirectory"
}
if ($distDirectory -ne (Join-Path $windowsDirectory "dist")) {
    throw "Refusing to clean unexpected dist directory: $distDirectory"
}
if (-not (Test-Path -LiteralPath $clientDistDirectory -PathType Container)) {
    throw "Missing dist/client. Run npm run build before building the Windows package."
}
if (-not (Test-Path -LiteralPath $serverDistDirectory -PathType Container)) {
    throw "Missing dist/server. Run npm run build before building the Windows package."
}
$packageJsonPath = Join-Path $rootDirectory "package.json"
$package = Get-Content -LiteralPath $packageJsonPath -Raw | ConvertFrom-Json
$packageVersion = $package.version
if ($packageVersion -notmatch '^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$') {
    throw "package.json version must start with major.minor.patch: $packageVersion"
}
$major = $Matches[1]
$minor = $Matches[2]
$patch = $Matches[3]
$fileVersion = "$major.$minor.$patch.$BuildNumber"

Remove-Item -LiteralPath $buildDirectory -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $distDirectory -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $runtimeCacheDirectory -Force | Out-Null
New-Item -ItemType Directory -Path $publishDirectory, $packageDirectory, $distDirectory -Force | Out-Null

$nodeArchiveName = "node-v$NodeVersion-win-x64.zip" # default: node-v22.13.0-win-x64.zip
$nodeDirectoryName = "node-v$NodeVersion-win-x64"
$nodeArchive = Join-Path $runtimeCacheDirectory $nodeArchiveName
$nodeExtractDirectory = Join-Path $runtimeCacheDirectory $nodeDirectoryName
$shasumsPath = Join-Path $runtimeCacheDirectory "SHASUMS256.txt"
$nodeBaseUrl = "https://nodejs.org/dist/v$NodeVersion"

if (-not (Test-Path -LiteralPath $nodeArchive -PathType Leaf)) {
    Invoke-WebRequest -Uri "$nodeBaseUrl/$nodeArchiveName" -OutFile $nodeArchive
}
Invoke-WebRequest -Uri "$nodeBaseUrl/SHASUMS256.txt" -OutFile $shasumsPath

$expectedHash = $null
foreach ($line in Get-Content -LiteralPath $shasumsPath) {
    $parts = $line.Trim() -split "\s+"
    if ($parts.Count -ge 2 -and $parts[1].TrimStart("*") -eq $nodeArchiveName) {
        $expectedHash = $parts[0].ToLowerInvariant()
        break
    }
}
if (-not $expectedHash) {
    throw "Could not find $nodeArchiveName in SHASUMS256.txt."
}
$actualHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $nodeArchive).Hash.ToLowerInvariant()
if ($actualHash -ne $expectedHash) {
    throw "Node.js archive SHA256 mismatch. Expected $expectedHash, got $actualHash."
}

if (Test-Path -LiteralPath $nodeExtractDirectory -PathType Container) {
    if (-not (Test-Path -LiteralPath (Join-Path $nodeExtractDirectory "node.exe") -PathType Leaf)) {
        Remove-Item -LiteralPath $nodeExtractDirectory -Recurse -Force
    }
}
if (-not (Test-Path -LiteralPath $nodeExtractDirectory -PathType Container)) {
    Expand-Archive -LiteralPath $nodeArchive -DestinationPath $runtimeCacheDirectory -Force
}

Invoke-CheckedCommand "dotnet" @( # dotnet publish --runtime win-x64 --self-contained true
    "publish",
    $projectPath,
    "--configuration", $Configuration,
    "--runtime", "win-x64",
    "--self-contained", "true",
    "--output", $publishDirectory,
    "-p:Version=$packageVersion",
    "-p:FileVersion=$fileVersion"
)

Copy-Item -Path (Join-Path $publishDirectory "*") -Destination $packageDirectory -Recurse -Force
New-Item -ItemType Directory -Path (Join-Path $packageDirectory "Runtime"), (Join-Path $packageDirectory "Web") | Out-Null
Copy-RequiredFile (Join-Path $nodeExtractDirectory "node.exe") (Join-Path $packageDirectory "Runtime/node.exe")
Copy-RequiredFile (Join-Path $rootDirectory "macos/runtime/server.mjs") (Join-Path $packageDirectory "Web/server.mjs")
Copy-RequiredFile (Join-Path $rootDirectory "macos/runtime/board-store.mjs") (Join-Path $packageDirectory "Web/board-store.mjs")
Copy-Item -LiteralPath (Join-Path $rootDirectory "dist") -Destination (Join-Path $packageDirectory "Web/dist") -Recurse -Force
Copy-RequiredFile (Join-Path $windowsDirectory "docs/安装说明.md") (Join-Path $packageDirectory "INSTALL.md")

$smokeTestScript = Join-Path $scriptDirectory "test-portable.ps1"
& $smokeTestScript -PackageDirectory $packageDirectory -SkipLauncher
if ($LASTEXITCODE -ne 0) {
    throw "test-portable.ps1 failed with exit code $LASTEXITCODE"
}

$packageSize = Get-DirectorySize $packageDirectory
if ($packageSize -ge $maxZipSizeBytes) {
    throw "Package directory is $packageSize bytes, which exceeds the 2GB ZIP limit."
}

$zipPath = Join-Path $distDirectory "PlanWeave-Windows-x64.zip"
Compress-Archive -Path (Join-Path $packageDirectory "*") -DestinationPath $zipPath -Force
$zipSize = (Get-Item -LiteralPath $zipPath).Length
if ($zipSize -ge $maxZipSizeBytes) {
    throw "ZIP archive is $zipSize bytes, which exceeds the 2GB ZIP limit."
}

$zipHash = Get-FileHash -Algorithm SHA256 -LiteralPath $zipPath
$checksumLine = "$($zipHash.Hash.ToLowerInvariant())  PlanWeave-Windows-x64.zip"
$checksumPath = Join-Path $distDirectory "SHA256SUMS-Windows-x64.txt"
Set-Content -LiteralPath $checksumPath -Value $checksumLine -Encoding utf8

Write-Host "Windows portable package created: $zipPath"
