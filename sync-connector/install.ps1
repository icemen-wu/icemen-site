param([switch]$StartNow)
$ErrorActionPreference='Stop'
$taskPrivate=Join-Path $env:USERPROFILE '.icemen-erp-bridge'
$taskConfig=Join-Path $taskPrivate 'config.json'
$taskPython=Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\python\pythonw.exe'
if (!(Test-Path -LiteralPath $taskConfig)) { throw 'Create the private connector configuration before installing.' }
if (!(Test-Path -LiteralPath $taskPython)) { throw 'The configured Python runtime is unavailable.' }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'bridge.py') -Destination (Join-Path $taskPrivate 'bridge.py') -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README.md') -Destination (Join-Path $taskPrivate 'README.md') -Force
$taskIdentity=[System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$taskAction=New-ScheduledTaskAction -Execute $taskPython -Argument ('"'+(Join-Path $taskPrivate 'bridge.py')+'" --config "'+$taskConfig+'"') -WorkingDirectory $taskPrivate
$taskTrigger=New-ScheduledTaskTrigger -AtLogOn -User $taskIdentity
$taskPrincipal=New-ScheduledTaskPrincipal -UserId $taskIdentity -LogonType Interactive -RunLevel Limited
$taskSettings=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'ICEMEN ERP Readonly Sync' -Action $taskAction -Trigger $taskTrigger -Principal $taskPrincipal -Settings $taskSettings -Description 'Read-only ERP MCP synchronization to the private ICEMEN workspace.' -Force | Out-Null
if ($StartNow) { Start-ScheduledTask -TaskName 'ICEMEN ERP Readonly Sync' }
Write-Output 'Installed the current-user login task: ICEMEN ERP Readonly Sync.'
