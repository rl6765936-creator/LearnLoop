# LearnLoop - stops the brain and the Collector that run in the background.
# The brain saves after every action, so stopping it loses nothing that was already shown.
$found = Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object {
    $_.CommandLine -like "*collector.main*watch*" -or $_.CommandLine -like "*brain.api.server*"
}
foreach ($p in $found) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
Write-Host "LearnLoop stopped ($(@($found).Count) process(es))."
