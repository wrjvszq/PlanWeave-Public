param(
    [Parameter(Mandatory = $true)]
    [string]$PackageDirectory,
    [switch]$SkipLauncher
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Require-Path {
    param(
        [string]$BaseDirectory,
        [string]$RelativePath,
        [string]$PathType
    )

    $path = Join-Path $BaseDirectory $RelativePath
    if (-not (Test-Path -LiteralPath $path -PathType $PathType)) {
        throw "Missing required package path: $RelativePath"
    }
    return $path
}

function Get-AvailableLoopbackPort {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try {
        return ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
    }
    finally {
        $listener.Stop()
    }
}

function Restore-EnvironmentVariable {
    param(
        [string]$Name,
        [AllowNull()][string]$Value
    )

    [Environment]::SetEnvironmentVariable($Name, $Value, "Process")
}

function Stop-ProcessTree {
    param(
        [AllowNull()][System.Diagnostics.Process]$Process,
        [switch]$BestEffort
    )

    if ($null -eq $Process) {
        return
    }

    $processId = $Process.Id
    try {
        if (-not $Process.HasExited) {
            if (Get-Command taskkill.exe -ErrorAction SilentlyContinue) {
                & taskkill.exe /PID $Process.Id /T /F | Out-Null
            }
            else {
                Stop-Process -Id $Process.Id -Force -ErrorAction SilentlyContinue
            }
            if (-not $Process.WaitForExit(5000)) {
                throw "Process $($processId) did not exit after termination."
            }
        }
    }
    catch {
        if (-not $BestEffort) {
            throw
        }
    }
    finally {
        $Process.Dispose()
    }
}

function Test-PortReleased {
    param([int]$Port)

    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
    try {
        $listener.Start()
        return $true
    }
    catch {
        return $false
    }
    finally {
        $listener.Stop()
    }
}

function Get-ResponseStatusCode {
    param([object]$Response)

    $statusCode = $Response.StatusCode
    if ($statusCode -is [int]) {
        return $statusCode
    }
    if ($Response.StatusCode.PSObject.Properties.Name -contains "value__") {
        return [int]$Response.StatusCode.value__
    }
    return [int]$statusCode
}

function Invoke-BoardGet {
    param([string]$BaseUri)

    $response = Invoke-RestMethod -Method Get -Uri "$($BaseUri)api/board" -TimeoutSec 2
    return $response
}

function Wait-BoardReady {
    param(
        [string]$BaseUri,
        [System.Diagnostics.Process]$Process
    )

    for ($attempt = 1; $attempt -le 40; $attempt++) {
        if ($Process.HasExited) {
            throw "Local server exited before readiness check completed with code $($Process.ExitCode)."
        }
        try {
            return Invoke-BoardGet $BaseUri
        }
        catch {
            Start-Sleep -Milliseconds 250
        }
    }

    throw "Timed out waiting for $($BaseUri)api/board"
}

function Start-LocalServer {
    param(
        [string]$NodeExecutable,
        [string]$ServerScript,
        [string]$WebDirectory,
        [int]$Port,
        [string]$DataFile
    )

    [Environment]::SetEnvironmentVariable("HOST", "127.0.0.1", "Process")
    [Environment]::SetEnvironmentVariable("PORT", [string]$Port, "Process")
    [Environment]::SetEnvironmentVariable("PLANWEAVE_DATA_FILE", $DataFile, "Process")

    return Start-Process `
        -FilePath $NodeExecutable `
        -ArgumentList @($ServerScript) `
        -WorkingDirectory $WebDirectory `
        -WindowStyle Hidden `
        -PassThru
}

$resolvedPackageDirectory = (Resolve-Path -LiteralPath $PackageDirectory).Path
$launcher = Require-Path $resolvedPackageDirectory "PlanWeave.exe" "Leaf"
$node = Require-Path $resolvedPackageDirectory "Runtime/node.exe" "Leaf"
$webDirectory = Require-Path $resolvedPackageDirectory "Web" "Container"
$server = Require-Path $resolvedPackageDirectory "Web/server.mjs" "Leaf"
Require-Path $resolvedPackageDirectory "Web/board-store.mjs" "Leaf" | Out-Null
Require-Path $resolvedPackageDirectory "Web/dist/client" "Container" | Out-Null
Require-Path $resolvedPackageDirectory "Web/dist/server" "Container" | Out-Null
Require-Path $resolvedPackageDirectory "INSTALL.md" "Leaf" | Out-Null

$previousHost = [Environment]::GetEnvironmentVariable("HOST", "Process")
$previousPort = [Environment]::GetEnvironmentVariable("PORT", "Process")
$previousDataFile = [Environment]::GetEnvironmentVariable("PLANWEAVE_DATA_FILE", "Process")
$temporaryDirectory = Join-Path ([System.IO.Path]::GetTempPath()) "planweave-portable-$([Guid]::NewGuid().ToString('N'))"
$serverProcess = $null
$launcherProcess = $null

try {
    New-Item -ItemType Directory -Path $temporaryDirectory | Out-Null
    $dataFile = Join-Path $temporaryDirectory "board.json"
    $port = Get-AvailableLoopbackPort
    $baseUri = "http://127.0.0.1:$port/"

    $serverProcess = Start-LocalServer $node $server $webDirectory $port $dataFile
    $initial = Wait-BoardReady $baseUri $serverProcess

    $board = $initial.board
    $board.tasks = @(
        @{
            id = "portable-smoke-task"
            directionId = $board.directions[0].id
            periodId = $board.periods[0].id
            label = "验证"
            labels = @("验证")
            title = "Portable smoke test"
            done = $false
        }
    )

    $payload = @{ board = $board; baseRevision = $initial.revision } | ConvertTo-Json -Depth 100
    $updated = Invoke-RestMethod -Method Post -Uri "$($baseUri)api/board" -ContentType "application/json" -Body $payload -TimeoutSec 5
    if ($updated.revision -ne ($initial.revision + 1)) {
        throw "Expected revision $($initial.revision + 1), got $($updated.revision)"
    }

    try {
        Invoke-WebRequest -Method Post -Uri "$($baseUri)api/board" -ContentType "application/json" -Body $payload -TimeoutSec 5 | Out-Null
        throw "Expected stale baseRevision write to fail with HTTP 409"
    }
    catch {
        if ($null -eq $_.Exception.Response) {
            throw
        }
        $statusCode = Get-ResponseStatusCode $_.Exception.Response
        if ($statusCode -ne 409) {
            throw "Expected HTTP 409 for stale write, got $statusCode"
        }
    }

    Stop-ProcessTree $serverProcess
    $serverProcess = $null
    if (-not (Test-PortReleased $port)) {
        throw "Port $port was not released before restarting local server."
    }

    Write-Host "Restarting local server on the same port to verify persistence."
    $serverProcess = Start-LocalServer $node $server $webDirectory $port $dataFile
    $persisted = Wait-BoardReady $baseUri $serverProcess
    if ($persisted.revision -ne $updated.revision) {
        throw "Expected persisted revision $($updated.revision), got $($persisted.revision)"
    }
    if ($persisted.board.tasks[0].id -ne "portable-smoke-task") {
        throw "Persisted board task was not restored after restart."
    }

    Stop-ProcessTree $serverProcess
    $serverProcess = $null

    if (-not $SkipLauncher) {
        $launcherProcess = Start-Process -FilePath $launcher -WorkingDirectory $resolvedPackageDirectory -PassThru
        Start-Sleep -Seconds 3
        if ($launcherProcess.HasExited) {
            throw "PlanWeave.exe exited during launcher smoke test with code $($launcherProcess.ExitCode)."
        }
    }

    Write-Host "Portable package smoke test passed."
}
finally {
    Stop-ProcessTree $launcherProcess -BestEffort
    Stop-ProcessTree $serverProcess -BestEffort
    if (Test-Path -LiteralPath $temporaryDirectory) {
        Remove-Item -LiteralPath $temporaryDirectory -Recurse -Force
    }
    Restore-EnvironmentVariable "HOST" $previousHost
    Restore-EnvironmentVariable "PORT" $previousPort
    Restore-EnvironmentVariable "PLANWEAVE_DATA_FILE" $previousDataFile
}
