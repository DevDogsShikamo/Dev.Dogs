# Creates (or replaces) the Windows scheduled task of the daily backup (scripts/respaldo.mjs): every day at 21:00,
# for the signed-in user, and as soon as possible when the PC was off at that hour (StartWhenAvailable).
# conhost --headless: no window. The visible one got closed and killed six copies in silence (18 to 22 Dec 2026).
# It always reports 0 to Windows, so respaldos.log is where a failure shows.
# Usage, from the repo root: powershell -ExecutionPolicy Bypass -File scripts/respaldo-tarea.ps1 [-Hora 21:00] [-Env .env.test]
param([string]$Hora = "21:00", [string]$Env = ".env.test")

$repo = Split-Path -Parent $PSScriptRoot
$node = Join-Path $env:APPDATA "fnm\node-versions\v20.19.3\installation\node.exe"
if (-not (Test-Path $node)) { throw "No encuentro node en $node" }
$accion = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\conhost.exe" -Argument "--headless `"$node`" scripts\respaldo.mjs $Env" -WorkingDirectory $repo
$disparo = New-ScheduledTaskTrigger -Daily -At $Hora
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName "DevDogs respaldo diario" -Action $accion -Trigger $disparo -Settings $ajustes `
  -Description "Copia cifrada de la base de DevDogs a R2 (scripts/respaldo.mjs). Registro: respaldos.log" -Force | Out-Null
Get-ScheduledTask -TaskName "DevDogs respaldo diario" | Get-ScheduledTaskInfo | Select-Object TaskName, NextRunTime
