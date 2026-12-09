# Creates ONE icon on the Desktop: "LearnLoop". Double-click = start everything and open the site.
# Run once from PowerShell:  & ".\learnloop-brain\make-desktop-shortcut.ps1"   (from the LearnLoop folder)
# It only creates a shortcut file on your Desktop; it changes nothing else.
$target  = Join-Path $PSScriptRoot "LearnLoop.cmd"
$desktop = [Environment]::GetFolderPath("Desktop")
$link    = Join-Path $desktop "LearnLoop.lnk"
$shell   = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($link)
$s.TargetPath       = $target
$s.WorkingDirectory = $PSScriptRoot
$s.WindowStyle      = 7                                   # minimized: only the LearnLoop windows show
$s.IconLocation     = "$env:SystemRoot\System32\imageres.dll,186"
$s.Description      = "LearnLoop - start and open"
$s.Save()
Write-Host "Created: $link"
