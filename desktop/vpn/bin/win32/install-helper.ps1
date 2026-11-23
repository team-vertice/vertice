# Installs or updates the privileged TAP helper owned by Vértice.
#
# Run it as administrator (it asks for elevation itself):
#
#   powershell -ExecutionPolicy Bypass -File install-helper.ps1
#
# The signed tap-windows6 driver travels in resources/vpn/driver and is
# installed/adapted automatically. -DriverDir overrides that folder.
#
# This is a separate service from Nuuvia's helper (service `vertice-helper`,
# port 4648, adapter vertice0). It never stops, replaces or reconfigures the
# Nuuvia helper or its nuvia0 adapter.
param(
    [string]$Helper = (Join-Path $PSScriptRoot "vertice-helper.exe"),
    [string]$DriverDir = "",
    [string]$InstallDir = (Join-Path $env:ProgramData "Vertice")
)

$ErrorActionPreference = "Stop"
$ServiceName = "vertice-helper"
$HelperPort = 4648

function Test-Admin {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

# tap-windows6 is a kernel driver and has no ARM64 build. Fail before the UAC
# prompt: the app hides the VPN on Windows ARM64, but a manual run should say
# why instead of trying to install an x64 driver.
if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64" -or $env:PROCESSOR_ARCHITEW6432 -eq "ARM64" -or $env:PROCESSOR_IDENTIFIER -match "ARM") {
    throw "O driver TAP-Windows não tem versão para Windows ARM64; a VPN fica indisponível neste computador. O restante do Vértice funciona normalmente."
}

if (-not (Test-Admin)) {
    $arguments = @(
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-File", ('"{0}"' -f $PSCommandPath),
        "-Helper", ('"{0}"' -f $Helper),
        "-InstallDir", ('"{0}"' -f $InstallDir)
    )
    if ($DriverDir) { $arguments += @("-DriverDir", ('"{0}"' -f $DriverDir)) }
    Start-Process -FilePath "powershell.exe" -Verb RunAs -ArgumentList $arguments
    exit 0
}

if (-not (Test-Path $Helper)) {
    throw "vertice-helper.exe não encontrado em $Helper"
}

# The desktop package ships the signed tap-windows6 driver next to this
# script (resources/vpn/driver). Using it by default is what makes a fresh
# Windows without any TAP adapter work on the first VPN click (the app runs
# this script elevated when the helper/TAP is missing).
if (-not $DriverDir) {
    $bundled = Join-Path $PSScriptRoot "driver"
    if (Test-Path (Join-Path $bundled "OemVista.inf")) { $DriverDir = $bundled }
}

# A free adapter means one we may rename to `vertice0`: an existing vertice0
# or any TAP-Windows adapter that is not the Nuuvia one. When there is none we
# try devcon; if the driver is already registered, failure is not fatal: the
# helper (LocalSystem) can create the device instance on demand.
$adapters = @(
    Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue |
        Where-Object { $_.InterfaceDescription -like "*TAP-Windows*" }
)
$freeAdapter = @(
    $adapters | Where-Object {
        $_.Name -eq "vertice0" -or $_.Name -notin @("nuvia0", "vertice0")
    }
)
function Test-TapDriver {
    # Check the installed INF files directly so a localized pnputil output does
    # not matter. This is the same tolerance Nuuvia's install-tap.ps1 uses:
    # devcon may return non-zero when the driver is already registered.
    $inf = Get-ChildItem "$env:WINDIR\INF\oem*.inf" -ErrorAction SilentlyContinue |
        Select-String -Pattern 'tap0901|TAP-Windows Provider' -Quiet
    if ($inf) {
        return $true
    }
    $output = & pnputil.exe /enum-drivers 2>$null | Out-String
    return [bool]($output -match '(?i)(oemvista\.inf|tap-windows|tap0901)')
}
$registered = Test-TapDriver

if ($freeAdapter.Count -eq 0 -or -not $registered) {
    if (-not $DriverDir) {
        throw "Driver TAP-Windows (tap-windows6) não encontrado. Reinstale o Vértice (o pacote traz o driver) ou passe -DriverDir com OemVista.inf e devcon.exe."
    }
    $inf = Join-Path $DriverDir "OemVista.inf"
    $devcon = Join-Path $DriverDir "devcon.exe"
    if (-not (Test-Path $inf) -or -not (Test-Path $devcon)) {
        throw "DriverDir precisa conter OemVista.inf e devcon.exe: $DriverDir"
    }
    Write-Host "==> instalando o driver/adaptador tap-windows6"
    & $devcon install $inf TAP0901
    $code = $LASTEXITCODE
    if ($code -ne 0) {
        if (Test-TapDriver) {
            Write-Warning "devcon retornou $code, mas o driver tap0901 está registrado; o helper criará o adaptador"
        } else {
            throw "devcon falhou com código $code"
        }
    }
    Start-Sleep -Seconds 1
    # devcon creates a generic adapter. Give it the name the agent expects, so
    # the very first VPN click does not depend on the repair heuristics.
    if (-not (Get-NetAdapter -IncludeHidden -Name "vertice0" -ErrorAction SilentlyContinue)) {
        # PnP can take a few seconds to expose the new adapter on slow VMs.
        $created = $null
        for ($tentativa = 0; $tentativa -lt 10 -and -not $created; $tentativa++) {
            $created = Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue |
                Where-Object {
                    $_.InterfaceDescription -like "*TAP-Windows*" -and
                    $_.Name -notin @("nuvia0", "vertice0")
                } |
                Select-Object -First 1
            if (-not $created) { Start-Sleep -Milliseconds 500 }
        }
        if ($created) {
            Rename-NetAdapter -Name $created.Name -NewName "vertice0" -ErrorAction SilentlyContinue
            Enable-NetAdapter -Name "vertice0" -Confirm:$false -ErrorAction SilentlyContinue
        }
    }
} else {
    Write-Host "==> driver TAP-Windows já instalado (adaptador livre disponível)"
}

Write-Host "==> instalando o helper do Vértice em $InstallDir"
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
# Keep the signed driver next to the service. The helper runs as LocalSystem
# and can recreate/rename a TAP adapter on its own; without this copy it would
# fail after a driver update that removed the device instance.
if ($DriverDir -and (Test-Path (Join-Path $DriverDir "OemVista.inf"))) {
    $driverTarget = Join-Path $InstallDir "driver"
    New-Item -ItemType Directory -Force -Path $driverTarget | Out-Null
    Copy-Item -Force (Join-Path $DriverDir "*") $driverTarget
}
$target = Join-Path $InstallDir "vertice-helper.exe"
# Our own service may be holding the old binary; Nuuvia's is not touched.
& sc.exe stop $ServiceName | Out-Null
Start-Sleep -Milliseconds 800
Copy-Item -Force $Helper $target

& $target --install-service
if ($LASTEXITCODE -ne 0) { throw "falha ao registrar o serviço $ServiceName" }

# The binary creates the service as demand-start; the VPN must survive a
# reboot without the person starting it by hand.
& sc.exe config $ServiceName start= auto | Out-Null
& sc.exe start $ServiceName | Out-Null

$deadline = (Get-Date).AddSeconds(10)
while ((Get-Date) -lt $deadline) {
    $listening = Get-NetTCPConnection -LocalPort $HelperPort -State Listen -ErrorAction SilentlyContinue
    if ($listening) { break }
    Start-Sleep -Milliseconds 300
}

if (-not (Get-NetTCPConnection -LocalPort $HelperPort -State Listen -ErrorAction SilentlyContinue)) {
    throw "o helper não abriu a porta $HelperPort; veja C:\ProgramData\Vertice\helper.log"
}

Write-Host ""
Write-Host "Helper do Vértice instalado (serviço $ServiceName, porta $HelperPort)."
Write-Host "O adaptador vertice0 foi criado/renomeado (ou será pelo agente na primeira conexão)."
Write-Host "O helper e o adaptador nuvia0 do cliente Nuuvia não são tocados."
