<#
  Closes everything that can keep a file inside the Vértice installation open.

  The NSIS uninstaller from a previous version moves every file of $INSTDIR to
  %TEMP%\old-install before copying the new version. On Windows a running
  executable cannot be renamed, so one surviving process makes the whole update
  fail with "Vertice cannot be closed" after five retries.

  Only processes that belong to this installation are reported:
  - executable path under one of the installation folders, or
  - an unreadable path whose owner is the current user (or, when the owner is
    also unreadable, the same Windows session).
  A Vértice running under another Windows account is ignored: it does not lock
  this folder and often cannot be killed from here anyway.

  Writes %TEMP%\vertice-cleanup.log so a failed update can be diagnosed.
  With -Elevate the script asks for administrator rights itself and returns the
  elevated result.

  Exit codes: 0 = clean (prints "clean"), 1 = something is still running,
  3 = elevation refused.
#>
param(
    [string]$DirList = "",
    [int]$ParentPid = 0,
    [switch]$Elevate
)

$ErrorActionPreference = "SilentlyContinue"
$ProgressPreference = "SilentlyContinue"

$CurrentUser = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$CurrentSession = [System.Diagnostics.Process]::GetCurrentProcess().SessionId
$Taskkill = Join-Path $env:SystemRoot "System32\taskkill.exe"
$LogFile = Join-Path $env:TEMP "vertice-cleanup.log"

# Image names unique to Vértice. `nuvia-agent.exe` and `process-loopback.exe`
# are shared with Nuuvia, so they are only closed when their path is under one
# of our installation folders.
$OwnNames = @(
    "Vertice",
    "Vertice Agent",
    "Vertice Audio",
    "Vertice Session",
    "vertice-helper"
)

function Write-Log($text) {
    try {
        $line = "{0} pid={1} {2}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $PID, $text
        Add-Content -Path $LogFile -Value $line -Encoding UTF8
    } catch { }
}

function Test-Admin {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

$isAdmin = Test-Admin
Write-Log ("start elevate={0} admin={1} user={2} session={3} parent={4} dirs={5}" -f `
    [bool]$Elevate, $isAdmin, $CurrentUser, $CurrentSession, $ParentPid, $DirList)

if ($Elevate -and -not $isAdmin) {
    $powershell = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
    $arguments = @(
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-File", ('"{0}"' -f $PSCommandPath),
        "-DirList", ('"{0}"' -f $DirList),
        "-ParentPid", "$ParentPid"
    )
    try {
        $child = Start-Process -FilePath $powershell -Verb RunAs `
            -ArgumentList $arguments -Wait -PassThru -WindowStyle Hidden
        Write-Log ("elevated child exit={0}" -f $child.ExitCode)
        exit $child.ExitCode
    } catch {
        Write-Log ("elevation refused: {0}" -f $_.Exception.Message)
        Write-Output "elevation refused: $($_.Exception.Message)"
        exit 3
    }
}

# One or more installation folders: the current one plus whatever the registry
# says, which covers a per-machine install left by an older version.
$dirs = @()
foreach ($item in ($DirList -split ";")) {
    $dir = $item.Trim()
    if ($dir) { $dirs += $dir.TrimEnd("\") }
}
$dirs = @($dirs | Select-Object -Unique)

function Test-UnderDirs($path) {
    foreach ($dir in $dirs) {
        if ($path.StartsWith($dir + "\", [StringComparison]::CurrentCultureIgnoreCase)) {
            return $true
        }
    }
    return $false
}

# The installer/uninstaller that is running must survive, and so must the copy
# of the old uninstaller.
function Test-OwnProcess($name, $id) {
    if ($id -eq $ParentPid) { return $false }
    if ($id -eq $PID) { return $false }
    $name = [string]$name
    if ($name -like "Vertice-Setup*") { return $false }
    if ($name -like "Uninstall Vertice*") { return $false }
    if ($name -like "old-uninstaller*") { return $false }
    return $true
}

function New-Entry($name, $path, $id, $owner) {
    return [pscustomobject]@{ Name = $name; Path = $path; ProcessId = $id; Owner = $owner }
}

# Accessing .Path on a protected process throws; a null path is fine, the
# owner check still covers it.
function Get-ProcessPath($process) {
    try { return $process.Path } catch { return $null }
}

function Get-OwnerName($processId) {
    try {
        $cim = Get-CimInstance Win32_Process -Filter "ProcessId = $processId"
        $owner = Invoke-CimMethod -InputObject $cim -MethodName GetOwner
        if ($owner.ReturnValue -eq 0 -and $owner.User) {
            return ("{0}\{1}" -f $owner.Domain, $owner.User)
        }
    } catch { }
    return $null
}

# The old uninstaller renames every file of the installation. Opening a file
# is not the same test: a file can be readable and still not be renamable, or
# be unreadable because of permissions and renamable anyway. So this probe does
# exactly what the uninstaller does: rename the file and put it back. Only the
# files an app keeps open are probed (executables, DLLs, native modules,
# app.asar and the big Chromium data files).
function Test-CanRename($path) {
    $probe = $path + ".vtl"
    try {
        [System.IO.File]::Move($path, $probe)
        [System.IO.File]::Move($probe, $path)
        return $true
    } catch {
        if (Test-Path -LiteralPath $probe) {
            try { [System.IO.File]::Move($probe, $path) } catch { }
        }
        return $false
    }
}

function Get-BlockedFiles {
    $extensions = @(".exe", ".dll", ".node", ".asar", ".dat", ".pak", ".bin")
    $files = @()
    foreach ($dir in $dirs) {
        if (-not (Test-Path -LiteralPath $dir)) { continue }
        $files += Get-ChildItem -LiteralPath $dir -File -Recurse -ErrorAction SilentlyContinue |
            Where-Object {
                $extensions -contains $_.Extension.ToLowerInvariant() -and
                $_.Name -notlike "Uninstall*"
            }
    }
    $blocked = @()
    foreach ($file in ($files | Sort-Object FullName -Unique)) {
        if (-not (Test-CanRename $file.FullName)) {
            $blocked += $file.FullName
        }
    }
    return $blocked
}

function Get-OpenProcesses {
    $found = @()

    foreach ($dir in $dirs) {
        $prefix = $dir + "\"
        foreach ($process in (Get-CimInstance Win32_Process)) {
            if (-not $process.Path) { continue }
            if (-not $process.Path.StartsWith($prefix, [StringComparison]::CurrentCultureIgnoreCase)) { continue }
            if (-not (Test-OwnProcess $process.Name $process.ProcessId)) { continue }
            $found += New-Entry $process.Name $process.Path $process.ProcessId (Get-OwnerName $process.ProcessId)
        }
    }

    # Catches an elevated instance whose Path is not readable here. A process
    # from another Windows account is not ours and is left alone.
    foreach ($name in $OwnNames) {
        foreach ($process in (Get-Process -Name $name)) {
            if (-not (Test-OwnProcess $process.ProcessName $process.Id)) { continue }
            $path = Get-ProcessPath $process
            $owner = Get-OwnerName $process.Id
            if ($path) {
                if (-not (Test-UnderDirs $path)) { continue }
            } elseif ($owner) {
                if ($owner -ine $CurrentUser) { continue }
            } elseif ($process.SessionId -ne $CurrentSession) {
                # Owner unreadable: another session is another logged-in user.
                continue
            }
            $found += New-Entry $process.ProcessName $path $process.Id $owner
        }
    }

    return $found | Sort-Object ProcessId -Unique
}

function Close-Process($process) {
    # Ask it to close first (Electron quits on window close), then force it.
    & $Taskkill /PID $process.ProcessId 2>$null | Out-Null
    Start-Sleep -Milliseconds 150
    Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
    & $Taskkill /F /T /PID $process.ProcessId 2>$null | Out-Null
    # The WMI provider can terminate some processes the interactive token
    # cannot open, including an elevated instance of the same profile.
    try {
        $cim = Get-CimInstance Win32_Process -Filter "ProcessId = $($process.ProcessId)"
        if ($cim) { Invoke-CimMethod -InputObject $cim -MethodName Terminate | Out-Null }
    } catch { }
    Start-Sleep -Milliseconds 100
}

# Two passes: the app can respawn a helper while the first one is closing.
$open = @(Get-OpenProcesses)
foreach ($process in $open) {
    Write-Log ("closing {0} pid={1} owner={2} path={3}" -f $process.Name, $process.ProcessId, $process.Owner, $process.Path)
    Close-Process $process
}
if ($open.Count -gt 0) { Start-Sleep -Milliseconds 700 }
$open = @(Get-OpenProcesses)
foreach ($process in $open) {
    Write-Log ("retry {0} pid={1}" -f $process.Name, $process.ProcessId)
    Close-Process $process
}

# The TAP helper is a service: stopping it is the only way to release its exe
# when it was registered from the installation folder by an older version.
$service = Get-Service -Name "vertice-helper" -ErrorAction SilentlyContinue
if ($service -and $service.Status -ne "Stopped") {
    Stop-Service -Name "vertice-helper" -Force -ErrorAction SilentlyContinue
    $deadline = (Get-Date).AddSeconds(10)
    while ((Get-Date) -lt $deadline) {
        $service.Refresh()
        if ($service.Status -eq "Stopped") { break }
        Start-Sleep -Milliseconds 250
    }
}

# Give Windows a moment to release the file handles.
Start-Sleep -Milliseconds 700

$left = @(Get-OpenProcesses)
$locked = @(Get-BlockedFiles)

if ($locked.Count -eq 0) {
    # Nothing is holding the installation: the old uninstaller can rename it,
    # even if a Vértice from another folder or session is still alive.
    if ($left.Count -gt 0) {
        Write-Log ("ignoring {0} process(es) that do not lock this installation" -f $left.Count)
    }
    Write-Log "exit 0 (no locked files)"
    Write-Output "clean"
    exit 0
}

foreach ($path in $locked) {
    Write-Log ("blocked file: {0}" -f $path)
    Write-Output ("Arquivo travado: {0}" -f $path)
}
foreach ($process in $left) {
    $path = $process.Path
    if (-not $path) { $path = "path not readable" }
    $owner = $process.Owner
    if (-not $owner) { $owner = "owner unknown" }
    Write-Log ("left {0} pid={1} owner={2} path={3}" -f $process.Name, $process.ProcessId, $owner, $path)
    Write-Output ("{0} [{1}] ({2})" -f $process.Name, $owner, $path)
}
Write-Log "exit 1"
exit 1
