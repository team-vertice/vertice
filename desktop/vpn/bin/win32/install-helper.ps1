# Installs or updates the privileged TAP helper owned by Vértice.
#
# Run it as administrator (it asks for elevation itself):
#
#   powershell -ExecutionPolicy Bypass -File install-helper.ps1
#
# Optional: -DriverDir <pasta com OemVista.inf e devcon.exe> instala o driver
# tap-windows6 em máquinas que ainda não têm nenhum adaptador TAP-Windows.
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

if ($DriverDir) {
    $inf = Join-Path $DriverDir "OemVista.inf"
    $devcon = Join-Path $DriverDir "devcon.exe"
    if (-not (Test-Path $inf) -or -not (Test-Path $devcon)) {
        throw "DriverDir precisa conter OemVista.inf e devcon.exe: $DriverDir"
    }

    $tap = @(
        Get-PnpDevice -Class Net -ErrorAction SilentlyContinue |
            Where-Object { $_.FriendlyName -like "*TAP-Windows*" }
    )
    $registered = Get-ChildItem "$env:WINDIR\INF\oem*.inf" -ErrorAction SilentlyContinue |
        Select-String -Pattern 'tap0901|TAP-Windows Provider' -Quiet

    if ($tap.Count -eq 0 -and -not $registered) {
        Write-Host "==> instalando o driver tap-windows6"
        & $devcon install $inf TAP0901
        if ($LASTEXITCODE -ne 0) { throw "devcon falhou com código $LASTEXITCODE" }
        Start-Sleep -Seconds 1
    } else {
        Write-Host "==> driver TAP-Windows já instalado"
    }
}

Write-Host "==> instalando o helper do Vértice em $InstallDir"
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
$target = Join-Path $InstallDir "vertice-helper.exe"
# Our own service may be holding the old binary; Nuuvia's is not touched.
& sc.exe stop $ServiceName | Out-Null
Start-Sleep -Milliseconds 800
Copy-Item -Force $Helper $target

& $target --install-service
if ($LASTEXITCODE -ne 0) { throw "falha ao registrar o serviço $ServiceName" }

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
Write-Host "O agente cria o adaptador vertice0 na primeira conexão."
Write-Host "O helper e o adaptador nuvia0 do cliente Nuuvia não são tocados."
