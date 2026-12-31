# Installs the x64 Microsoft Store package on this computer (unpacked, in developer mode, as it is not signed), runs the
# app's end-to-end checks inside it, and removes it again. For GitHub's Windows machines (ci.yml, job store).
$ErrorActionPreference = 'Stop'
$package = @(Get-ChildItem packages/app/release/*x64*.appx)
if ($package.Count -ne 1) { throw "Expected one x64 package, found $($package.Count)" }
$tools = Get-ChildItem "${env:ProgramFiles(x86)}/Windows Kits/10/bin/*/x64/makeappx.exe" | Sort-Object FullName | Select-Object -Last 1
if (-not $tools) { throw 'makeappx.exe was not found' }
$work = Join-Path $env:RUNNER_TEMP 'store-check'
New-Item -ItemType Directory -Force $work | Out-Null
$unpacked = Join-Path $work 'unpacked'
& $tools.FullName unpack /p $package[0].FullName /d $unpacked /o | Select-Object -Last 2
if ($LASTEXITCODE -ne 0) { throw 'The package could not be unpacked' }

$dev = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock'
New-Item -Path $dev -Force | Out-Null
Set-ItemProperty -Path $dev -Name AllowDevelopmentWithoutDevLicense -Type DWord -Value 1
if ($PSVersionTable.PSEdition -eq 'Core') { Import-Module Appx -UseWindowsPowerShell -WarningAction SilentlyContinue }
Add-AppxPackage -Register (Join-Path $unpacked 'AppxManifest.xml')
[xml]$manifest = Get-Content (Join-Path $unpacked 'AppxManifest.xml')
$installed = Get-AppxPackage -Name $manifest.Package.Identity.Name
if (-not $installed) { throw 'The package was not installed' }
Write-Output "Installed $($installed.PackageFullName)"

try {
	$log = Join-Path $work 'smoke.txt'
	$done = Join-Path $work 'done.txt'
	$exe = Join-Path $unpacked 'app\Ragstone.exe'
	$run = Join-Path $work 'run.cmd'
	Set-Content -Path $run -Encoding ascii -Value @('@echo off', "`"$exe`" --smoke --smoke-limit=600 > `"$log`" 2>&1", "> `"$done`" echo %errorlevel%")
	# The file first: "echo 0> file" would send stream 0 to it, and leave it empty.
	# Started inside the package, so the app has the package's identity, as when it is opened from Start.
	Invoke-CommandInDesktopPackage -PackageFamilyName $installed.PackageFamilyName -AppId 'Ragstone' -Command 'cmd.exe' -Args "/c `"$run`""
	$until = (Get-Date).AddMinutes(12)
	while (-not (Test-Path $done) -and (Get-Date) -lt $until) { Start-Sleep -Seconds 2 }
	if (Test-Path $log) { Get-Content $log -Tail 60 }
	if (-not (Test-Path $done)) { throw 'The app did not finish its checks' }
	$text = Get-Content $log -Raw
	if ($text -notmatch '"store": "Microsoft Store"') { throw 'The app did not run as a Store app' }
	$start = $text.IndexOf('RAGSTONE_SMOKE {')
	if ($start -lt 0) { throw 'The app gave no report' }
	# Each check that failed, by name: the end of the log above does not reach them.
	$failed = [regex]::Matches($text.Substring($start), '\{\s*"name": (.*),\s*"ok": false,?\s*(?:"detail": (.*?),?\s*\n)?')
	foreach ($f in $failed) { Write-Output "FAILED $($f.Groups[1].Value): $($f.Groups[2].Value.Trim())" }
	if ($failed.Count -gt 0) { throw "$($failed.Count) checks failed" }
	$code = "$(Get-Content $done -Raw)".Trim()
	if ($code -ne '0') { throw "The checks ended with code $code" }
	Write-Output 'Every check passed inside the Store package'
} finally {
	Remove-AppxPackage -Package $installed.PackageFullName
}
