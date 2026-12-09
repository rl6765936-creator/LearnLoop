# LearnLoop - one-time setup (no administrator rights needed):
#   1. a shortcut in YOUR Startup folder: at every Windows login the brain and the Collector start
#      in the background (background-start.ps1);
#   2. the "LearnLoop" icon on the Desktop: checks the brain, starts it if needed, opens the site.
# Run again after moving the LearnLoop folder. With -Uninstall: removes the login start only.
param([switch]$Uninstall)

$ErrorActionPreference = "Stop"
$brain    = $PSScriptRoot
$ps       = Join-Path $PSHOME "powershell.exe"
$startup  = [Environment]::GetFolderPath("Startup")
$desktop  = [Environment]::GetFolderPath("Desktop")
$autoLink = Join-Path $startup "LearnLoop (background).lnk"
$deskLink = Join-Path $desktop "LearnLoop.lnk"
$bgCmd    = Join-Path $brain "LearnLoop-background.cmd"
$openCmd  = Join-Path $brain "LearnLoop-open.cmd"

if ($Uninstall) {
    if (Test-Path $autoLink) { Remove-Item -Force $autoLink }
    Write-Host "LearnLoop will no longer start when Windows starts."
    Write-Host "The Desktop icon still works (it starts LearnLoop when you open it)."
    return
}

# The shortcuts point to .cmd files (not to powershell.exe): some computers block starting
# powershell.exe directly from a shortcut ("cancelled due to restrictions").
function New-Link([string]$path, [string]$target, [string]$description) {
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
    $s.TargetPath       = $target
    $s.WorkingDirectory = $brain
    $s.WindowStyle      = 7                                   # minimized
    $s.IconLocation     = "$env:SystemRoot\System32\imageres.dll,186"
    $s.Description      = $description
    $s.Save()
}

New-Link $autoLink $bgCmd "LearnLoop - start in the background at login"
New-Link $deskLink $openCmd "LearnLoop - open (starts it if needed)"
Write-Host "Done:"
Write-Host "  - LearnLoop starts by itself every time you log in to Windows."
Write-Host "  - The LearnLoop icon on the Desktop opens it in the browser."

# Start it now as well, so there is no need to restart the computer.
# Started directly (not through Start-Process): this computer blocks the shell from starting
# powershell.exe ("Unknown error (0xffffffff)" / "cancelled due to restrictions").
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName        = $ps
$psi.Arguments       = "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $brain 'background-start.ps1')`""
$psi.UseShellExecute = $false
$psi.CreateNoWindow  = $true
try { [System.Diagnostics.Process]::Start($psi) | Out-Null; Write-Host "  - LearnLoop is starting now in the background." }
catch { Write-Host "  - Could not start it now; it will start at the next login, or from the Desktop icon." }
Write-Host "  - Shortcuts point to: $brain"
