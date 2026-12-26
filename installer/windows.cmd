@echo off
rem AIgentrica Installer for Windows (F161-14), built by scripts/installer-build.ts from installer/windows.cmd.
rem The lines below this block, after the mark, are PowerShell: this file passes itself to it in a variable (SEC-161-30).
setlocal DisableDelayedExpansion
set "NoDefaultCurrentDirectoryInExePath=1"
set "AIGENTRICA_FILE=%~f0"
cd /d "%SystemRoot%\System32"
set "PSModulePath="
set "NODE_OPTIONS="
set "NODE_PATH="
title AIgentrica Installer
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -Command "$t = [IO.File]::ReadAllText($env:AIGENTRICA_FILE); . ([ScriptBlock]::Create($t.Substring($t.LastIndexOf('#PS#'))))"
if errorlevel 1 pause
exit /b
#PS#
# It finds or downloads Node, checks and extracts AIgentrica's package and starts the page that installs it. No
# administrator, no program looked for by name, nothing downloaded before a yes. Files shared with the page:
# installer/README.md.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms

$NodeVersion = @@NODE_VERSION@@
$NodeUrl = @@NODE_URL@@
$PackageUrl = @@PACKAGE_URL@@
$PackageSha512 = @@PACKAGE_SHA512@@
$Protocol = @@PROTOCOL@@
$Curl = Join-Path ([Environment]::SystemDirectory) 'curl.exe'
$Tar = Join-Path ([Environment]::SystemDirectory) 'tar.exe'
$PageWait = 30

# The computer's own architecture: an emulated process would see AMD64 on ARM.
$Machine = [Microsoft.Win32.Registry]::GetValue('HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\Session Manager\Environment', 'PROCESSOR_ARCHITECTURE', 'AMD64')
if ($Machine -eq 'ARM64') { $Arch = 'arm64'; $NodeSha256 = @@NODE_SHA256_ARM64@@; $NodeMb = @@NODE_MB_ARM64@@ }
else { $Arch = 'x64'; $NodeSha256 = @@NODE_SHA256_X64@@; $NodeMb = @@NODE_MB_X64@@ }

$UI = if ([Globalization.CultureInfo]::CurrentUICulture.TwoLetterISOLanguageName -eq 'it') { 'it' } else { 'en' }
$Msg = if ($UI -eq 'it') { @{
@@TEXTS_IT@@
} } else { @{
@@TEXTS_EN@@
} }

$UserHome = $env:USERPROFILE
$Root = Join-Path $UserHome '.aigentrica'
$Dir = Join-Path $Root 'installer'
$Own = Join-Path $Root 'node'
$Lock = Join-Path $Dir 'lock'
$Connected = Join-Path $Dir 'connected'
$Open = Join-Path $Dir 'open'
$Work = $null
$Page = $null
$Holder = $null
$Owned = $false
$Why = $null

# A window of the system above the others; the answer is the name of the button. Its invisible owner is shown and activated
# first: otherwise, after the first question, the keyboard stays with the console (F161-QA-03).
function Ask([string]$Text, [string]$Buttons, [string]$Icon) {
  $top = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0 }
  $top.Show()
  $top.Activate()
  try { "$([System.Windows.Forms.MessageBox]::Show($top, $Text, 'AIgentrica Installer', $Buttons, $Icon))" } finally { $top.Dispose() }
}

function Stop-Because([string]$Reason) {
  $script:Why = $Reason
  throw $Reason
}

function Remove-Folder([string]$Path) { Remove-Item -LiteralPath $Path -Recurse -Force -ErrorAction SilentlyContinue }

# Without stopping at what a program writes on its error output, which Windows PowerShell takes for an error.
function Invoke-Program([string]$Path, [string[]]$Arguments) {
  $ErrorActionPreference = 'Continue'
  & $Path @Arguments 2>$null
}

# The version of a Node that fits (22 or newer, with an npm next to it that can verify a download), otherwise nothing.
function Get-NodeVersion([string]$Path) {
  if (-not [IO.File]::Exists($Path)) { return }
  try { "$(Invoke-Program $Path @('-p', @@NODE_FITS@@))".Trim() } catch { }
}

# The start time tells a live process from another one that got the same pid after a restart.
function Get-Started([int]$Id) {
  try { "$([Diagnostics.Process]::GetProcessById($Id).StartTime.ToUniversalTime().Ticks)" } catch { '' }
}

function Write-Lock([int]$Id, [string]$Phase, [IO.FileMode]$Mode) {
  $bytes = [Text.Encoding]::ASCII.GetBytes("$Id`n$(Get-Started $Id)`n$Phase`n")
  $file = [IO.File]::Open($Lock, $Mode, 'Write', 'None')
  try { $file.Write($bytes, 0, $bytes.Length) } finally { $file.Dispose() }
}

# taken, busy (another installer, with its phase in $Holder) or denied (the folder cannot be written).
function Get-Lock {
  try { [void][IO.Directory]::CreateDirectory($Dir) } catch { return 'denied' }
  foreach ($attempt in 1, 2) {
    try {
      Write-Lock $PID 'download' 'CreateNew'
      $script:Owned = $true
      Get-ChildItem -LiteralPath $Dir -Force | Where-Object { $_.Name -ne 'lock' } | ForEach-Object { Remove-Folder $_.FullName }
      return 'taken'
    } catch { if (-not [IO.File]::Exists($Lock)) { return 'denied' } }
    $script:Holder = $null
    try { $lines = [IO.File]::ReadAllLines($Lock) } catch { return 'busy' }
    if ($lines.Count -ge 3 -and $lines[1] -and (Get-Started ($lines[0] -as [int])) -eq $lines[1]) {
      $script:Holder = @{ Id = [int]$lines[0]; Phase = $lines[2] }
      return 'busy'
    }
    Remove-Folder $Lock
  }
  'denied'
}

function Get-Sha([string]$Path, [string]$Algorithm) {
  $file = [IO.File]::OpenRead($Path)
  try { -join ([Security.Cryptography.HashAlgorithm]::Create($Algorithm).ComputeHash($file) | ForEach-Object { $_.ToString('x2') }) } finally { $file.Dispose() }
}

# -q first, so that no .curlrc counts (SEC-161-33). The programs run from $Work with relative names, because tar.exe does
# not read every character in a path.
function Get-File([string]$Url, [string]$Name, [string]$Site, [string]$Algorithm, [string]$Fingerprint) {
  Invoke-Program $Curl @('-q', '--proto', "=$Protocol", '--fail', '--silent', '--connect-timeout', '20', '--speed-limit', '1000', '--speed-time', '60', '--max-time', '3600', '--output', $Name, $Url)
  if ($LASTEXITCODE -eq 23) { Stop-Because $Msg.disk }
  if ($LASTEXITCODE -ne 0) { Stop-Because $Msg.network.Replace('{site}', $Site) }
  Write-Host $Msg.checking -NoNewline
  if ((Get-Sha (Join-Path $Work $Name) $Algorithm) -ne $Fingerprint) {
    Write-Host ''
    Stop-Because $Msg.mismatch.Replace('{site}', $Site)
  }
  Write-Host " $($Msg.checked)"
}

function Expand-File([string]$Name) {
  Invoke-Program $Tar @('-xf', $Name)
  if ($LASTEXITCODE -ne 0) { Stop-Because $Msg.disk }
  Remove-Folder (Join-Path $Work $Name)
}

# A program that is running cannot be opened for writing, even if Windows would let its folder be renamed.
function Test-InUse([string]$Path) {
  if (-not [IO.File]::Exists($Path)) { return $false }
  try { [IO.File]::Open($Path, 'Open', 'ReadWrite', 'None').Dispose(); $false } catch { $true }
}

# An antivirus may hold for a moment the files just written.
function Move-Folder([string]$From, [string]$To) {
  foreach ($attempt in 1..10) {
    try { [IO.Directory]::Move($From, $To); return } catch { if ($attempt -eq 10) { throw } }
    Start-Sleep -Milliseconds 500
  }
}

# Node and the package, downloaded and checked in $Work; ~\.aigentrica\node changes only when both are there.
function Install-Files {
  if ($script:NeedNode -and (Test-InUse (Join-Path $Own 'node.exe'))) { Stop-Because $Msg.nodeinuse }
  $script:Work = Join-Path $Dir ('work.' + [IO.Path]::GetRandomFileName().Substring(0, 8))
  [void][IO.Directory]::CreateDirectory($Work)
  Set-Location -LiteralPath $Work
  $name = "node-v$NodeVersion-win-$Arch"
  if ($script:NeedNode) {
    Write-Host $Msg.gettingnode.Replace('{mb}', $NodeMb)
    Get-File "$NodeUrl/v$NodeVersion/$name.zip" 'node.zip' 'nodejs.org' 'SHA256' $NodeSha256
  }
  Write-Host $Msg.gettingpackage
  Get-File $PackageUrl 'package.tgz' 'registry.npmjs.org' 'SHA512' $PackageSha512
  if ($script:NeedNode) {
    Write-Host $Msg.extracting
    Expand-File 'node.zip'
    if ((Invoke-Program (Join-Path $Work "$name\node.exe") @('-v')) -ne "v$NodeVersion") { Stop-Because $Msg.disk }
  }
  Expand-File 'package.tgz'
  if (-not [IO.File]::Exists((Join-Path $Work 'package\dist\mcp\src\server.js'))) { Stop-Because $Msg.disk }
  if (-not $script:NeedNode) { return }
  if (Test-InUse (Join-Path $Own 'node.exe')) { Stop-Because $Msg.nodeinuse }
  $old = Join-Path $Work 'node.old'
  $had = [IO.Directory]::Exists($Own)
  if ($had) { Move-Folder $Own $old }
  try { Move-Folder (Join-Path $Work $name) $Own } catch {
    if ($had) { Move-Folder $old $Own }
    throw
  }
  Remove-Folder $old
  $script:Node = Join-Path $Own 'node.exe'
  $script:NeedNode = $false
}

# The page's process outlives this one, without its window, and from here on holds the lock.
function Start-Page {
  Remove-Folder $Connected
  Remove-Folder $Open
  $info = New-Object Diagnostics.ProcessStartInfo $script:Node
  $info.Arguments = "`"$(Join-Path $Work 'package\dist\mcp\src\server.js')`" installer --lang $UI$(if ($Replaced) { ' --node-updated' })"
  $info.UseShellExecute = $false
  $info.CreateNoWindow = $true
  $info.WorkingDirectory = $UserHome
  $script:Page = [Diagnostics.Process]::Start($info)
  Write-Lock $Page.Id 'page' 'Create'
}

# Whether a browser opened the page of that process in time.
function Wait-Page([int]$Id) {
  $clock = [Diagnostics.Stopwatch]::StartNew()
  while ($clock.Elapsed.TotalSeconds -lt $PageWait) {
    if ([IO.File]::Exists($Connected)) { return $true }
    if (-not (Get-Started $Id)) { return $false }
    Start-Sleep -Milliseconds 200
  }
  $false
}

function Request-Page { [IO.File]::WriteAllText($Open, '') }

function Install-All {
  # SEC-161-34: only when somebody chose «Run as administrator»; with UAC off, or for the built-in account, every program is.
  $user = [Security.Principal.WindowsIdentity]::GetCurrent()
  $elevated = (New-Object Security.Principal.WindowsPrincipal $user).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  $uac = [Microsoft.Win32.Registry]::GetValue('HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System', 'EnableLUA', 1)
  if ($elevated -and $uac -ne 0 -and -not $user.User.Value.EndsWith('-500')) { [void](Ask $Msg.admin 'OK' 'Information'); return }

  $system = [Environment]::OSVersion.Version
  if ($system.Build -lt @@WINDOWS_BUILD@@ -or $Machine -notin 'AMD64', 'ARM64') {
    [void](Ask $Msg.oldsystem.Replace('{version}', "Windows $($system.Major) ($($system.Build), $Machine)") 'OK' 'Warning')
    return
  }

  # One installer at a time (SEC-161-32). With a page already open, it is opened again (UX-161-17).
  while ($true) {
    $state = Get-Lock
    if ($state -eq 'taken') { break }
    $text = if ($state -eq 'busy') { $Msg.busy } else { $Msg.disk }
    if ($Holder -and $Holder.Phase -eq 'page') {
      Remove-Folder $Connected
      Request-Page
      if (Wait-Page $Holder.Id) { return }
      $text = $Msg.nopage
    }
    if ((Ask $text 'RetryCancel' 'Warning') -ne 'Retry') { return }
  }

  # AIgentrica's own Node is replaced only by a newer one (SEC-161-23); a Node of the user's is never touched.
  $script:NeedNode = $true
  $script:Replaced = $false
  $have = ''
  if ([IO.Directory]::Exists($Own)) {
    $exe = Join-Path $Own 'node.exe'
    if ([IO.File]::Exists($exe)) { $have = "$(Invoke-Program $exe @('-p', 'process.versions.node'))".Trim() }
    if ($have -and (Get-NodeVersion $exe) -and [version]$have -ge [version]$NodeVersion) { $script:Node = $exe; $script:NeedNode = $false }
  } else {
    foreach ($candidate in @@CANDIDATES@@) {
      $base = [Environment]::GetEnvironmentVariable($candidate[0])
      if (-not $base) { continue }
      $exe = Join-Path $base $candidate[1]
      $have = Get-NodeVersion $exe
      if ($have) { $script:Node = $exe; $script:NeedNode = $false; break }
    }
  }
  $confirm = if (-not $NeedNode) { $Msg.confirmonly } elseif ($have) { $script:Replaced = $true; $Msg.confirmreplace } else { $Msg.confirmnode }
  if ((Ask $confirm.Replace('{version}', $have).Replace('{mb}', $NodeMb) 'OKCancel' 'Information') -ne 'OK') { return }

  Write-Host $Msg.keepopen
  while ($true) {
    $script:Why = $null
    try { Install-Files; break } catch { if (-not $Why) { $script:Why = $Msg.disk } }
    [Environment]::CurrentDirectory = $env:SystemRoot
    Set-Location -LiteralPath $env:SystemRoot
    if ($Work) { Remove-Folder $Work }
    if ((Ask $Why 'RetryCancel' 'Warning') -ne 'Retry') { return }
  }

  Set-Location -LiteralPath $env:SystemRoot
  Write-Host $Msg.opening
  Start-Page
  while (-not (Wait-Page $Page.Id)) {
    if ((Ask $Msg.nopage 'RetryCancel' 'Warning') -ne 'Retry') {
      try { $Page.Kill(); [void]$Page.WaitForExit(5000) } catch { }
      return
    }
    if ($Page.HasExited) { Start-Page } elseif (-not [IO.File]::Exists($Connected)) { Request-Page }
  }
  $script:Owned = $false
}

try { Install-All } finally {
  Set-Location -LiteralPath $env:SystemRoot
  if ($Owned) {
    Remove-Folder $Dir
    try { [IO.Directory]::Delete($Root) } catch { }
  }
}
exit 0
