# LearnLoop - one-time setup (no administrator rights needed):
#   1. a shortcut in YOUR Startup folder: at every Windows login the brain and the Collector start
#      in the background (background-start.ps1);
#   2. the "LearnLoop" icon on the Desktop: checks the brain, starts it if needed, opens the site.
# Run again after moving the LearnLoop folder. With -Uninstall: removes the login start only.
param([switch]$Uninstall)

$ErrorActionPreference = "Stop"
$brain    = $PSScriptRoot
$script   = Join-Path $brain "background-start.ps1"
$ps       = Join-Path $PSHOME "powershell.exe"
$startup  = [Environment]::GetFolderPath("Startup")
$desktop  = [Environment]::GetFolderPath("Desktop")
$autoLink = Join-Path $startup "LearnLoop (background).lnk"
$deskLink = Join-Path $desktop "LearnLoop.lnk"
$baseArgs = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""

if ($Uninstall) {
    if (Test-Path $autoLink) { Remove-Item -Force $autoLink }
    Write-Host "LearnLoop will no longer start when Windows starts."
    Write-Host "The Desktop icon still works (it starts LearnLoop when you open it)."
    return
}

function New-Link([string]$path, [string]$arguments, [string]$description) {
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
    $s.TargetPath       = $ps
    $s.Arguments        = $arguments
    $s.WorkingDirectory = $brain
    $s.WindowStyle      = 7                                   # minimized
    $s.IconLocation     = "$env:SystemRoot\System32\imageres.dll,186"
    $s.Description      = $description
    $s.Save()
}

New-Link $autoLink $baseArgs "LearnLoop - start in the background at login"
New-Link $deskLink "$baseArgs -Open" "LearnLoop - open (starts it if needed)"
Write-Host "Done:"
Write-Host "  - LearnLoop starts by itself every time you log in to Windows."
Write-Host "  - The LearnLoop icon on the Desktop opens it in the browser."

# Start it now as well, so there is no need to restart the computer.
Start-Process -FilePath $ps -ArgumentList $baseArgs -WindowStyle Hidden
