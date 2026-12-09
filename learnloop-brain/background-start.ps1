# LearnLoop - starts the brain and the Collector in the BACKGROUND (no windows).
#   - At every Windows login (shortcut in the Startup folder, made by install-autostart.ps1).
#   - From the Desktop icon with -Open: checks the brain, starts whatever is not running, then
#     opens LearnLoop in the browser.
# All paths come from where THIS file is, so moving the LearnLoop folder does not break anything.
# Output of both programs goes to learnloop-brain\local_data\logs\ (never to Git).
param([switch]$Open)

$ErrorActionPreference = "Stop"
$brain     = $PSScriptRoot
$collector = Join-Path (Split-Path $brain -Parent) "learnloop-collector"
$port      = 8765
$url       = "http://127.0.0.1:$port"
$token     = Join-Path $brain "local_data\ingest.token"
$logs      = Join-Path $brain "local_data\logs"
New-Item -ItemType Directory -Force -Path $logs | Out-Null

function Write-Log([string]$text) {
    Add-Content -Path (Join-Path $logs "launcher.log") -Encoding UTF8 -Value "$(Get-Date -Format s)  $text"
}

function Show-Problem([string]$text) {
    Write-Log "PROBLEM: $text"
    if ($Open) { (New-Object -ComObject WScript.Shell).Popup($text, 0, "LearnLoop", 48) | Out-Null }
}

# Direct request with NO proxy: Invoke-WebRequest may first look for a proxy and take longer than
# the timeout, which made a running brain look "not running" and the icon never opened the site.
function Test-Brain {
    try {
        $req = [System.Net.WebRequest]::Create("$url/api/system")
        $req.Proxy   = $null
        $req.Timeout = 5000
        $req.GetResponse().Close()
        return $true
    } catch { return $false }
}

# Opens the site in the default browser; if Windows refuses one way, tries the next.
function Open-Site {
    try { Start-Process $url -ErrorAction Stop; Write-Log "Opened the site."; return } catch { Write-Log "Start-Process url: $($_.Exception.Message)" }
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName        = Join-Path $env:SystemRoot "System32\cmd.exe"
        $psi.Arguments       = "/d /c start `"`" $url"
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow  = $true
        [System.Diagnostics.Process]::Start($psi) | Out-Null
        Write-Log "Opened the site (cmd start)."
    } catch { Show-Problem "LearnLoop is running. Open in the browser: $url" }
}

function Test-Running([string]$pattern) {
    $found = Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like $pattern }
    return [bool]$found
}

# Keeps each log small: above 5 MB the old part is kept once as *.old.log
function Rotate-Log([string]$log) {
    if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) {
        Move-Item -Force $log ($log -replace '\.log$', '.old.log')
    }
}

# Runs the project's own Python with NO window. cmd.exe only writes the output to the log file.
# Paths with spaces or Hebrew letters are passed whole, in quotes.
function Start-Hidden([string]$dir, [string]$arguments, [string]$log, [hashtable]$vars = @{}) {
    Rotate-Log $log
    $python = Join-Path $dir ".venv\Scripts\python.exe"
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName         = Join-Path $env:SystemRoot "System32\cmd.exe"
    $psi.Arguments        = "/d /s /c `"`"$python`" $arguments >> `"$log`" 2>&1`""
    $psi.WorkingDirectory = $dir
    $psi.UseShellExecute  = $false
    $psi.CreateNoWindow   = $true
    $psi.EnvironmentVariables["PYTHONPATH"]       = "src"
    $psi.EnvironmentVariables["PYTHONIOENCODING"] = "utf-8"
    $psi.EnvironmentVariables["PYTHONUNBUFFERED"] = "1"   # the log shows progress/errors at once
    foreach ($k in $vars.Keys) { $psi.EnvironmentVariables[$k] = $vars[$k] }
    return [System.Diagnostics.Process]::Start($psi)
}

try {
    if (-not (Test-Path (Join-Path $brain ".venv\Scripts\python.exe"))) {
        Show-Problem "LearnLoop: the brain's Python environment (.venv) is missing in:`n$brain"
        return
    }

    # The very first start shows the recovery code once and waits for Enter, so it needs a window:
    # hand over to the normal visible start (LearnLoop.cmd). At login, do nothing in that case.
    if (-not (Test-Path $token)) {
        Write-Log "First start (no local token yet)."
        if ($Open) { Start-Process -FilePath (Join-Path $brain "LearnLoop.cmd") -WorkingDirectory $brain }
        return
    }

    # 1) The brain - started if it does not answer for any reason.
    $opened = $false
    if ($Open -and (Test-Brain)) { Open-Site; $opened = $true }      # already running: open at once
    if (-not (Test-Brain)) {
        if (-not (Test-Running "*brain.api.server*")) {
            Write-Log "Starting the brain."
            # Same setting as 1-start-brain.cmd (approved 26.11.2026)
            Start-Hidden $brain "-m brain.api.server --live --port $port" (Join-Path $logs "brain.log") @{ LEARNLOOP_ALLOW_NETWORK = "1" } | Out-Null
        } else {
            Write-Log "A brain process is already running but does not answer yet - waiting for it."
        }
        for ($i = 0; $i -lt 90 -and -not (Test-Brain); $i++) { Start-Sleep -Seconds 1 }
        if (-not (Test-Brain)) {
            if ($Open -and -not $opened) { Open-Site; $opened = $true }   # it may only be busy
            if (Test-Running "*brain.api.server*") { Write-Log "The brain runs but answers slowly."; return }
            Show-Problem "LearnLoop: the brain did not start.`nDetails: $logs\brain.log"
            return
        }
    }

    # 2) The Collector - re-linked to the brain's token at its CURRENT place (the folder may have
    #    moved), then watching in the background. Skipped if it is already running.
    # Its own try: a problem here must never stop the site from opening.
    try {
    if (-not (Test-Path (Join-Path $collector ".venv\Scripts\python.exe"))) {
        Write-Log "No Collector environment in $collector - Collector not started."
    } elseif (-not (Test-Running "*collector.main*watch*")) {
        $clog = Join-Path $logs "collector.log"
        $link = Start-Hidden $collector "-m collector.main brain-link --port $port --token-file `"$token`"" $clog
        $link.WaitForExit(60000) | Out-Null
        Write-Log "Starting the Collector."
        Start-Hidden $collector "-m collector.main watch" $clog | Out-Null
    }
    } catch { Write-Log "Collector: $($_.Exception.Message)" }

    # 3) Desktop icon: open the site (if not opened already above).
    if ($Open -and -not $opened) { Open-Site; $opened = $true }
} catch {
    Write-Log "ERROR: $($_.Exception.Message)"
    if ($Open -and -not $opened) { Open-Site }
}
