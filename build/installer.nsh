; Página extra no instalador: o endereço do servidor que este cliente vai usar.
; Sem isto, cada pessoa teria que criar o config.json na mão depois de instalar.
;
; Tudo aqui vale só para a passagem do instalador. O desinstalador é compilado
; a partir do mesmo script, e funções de página sobrando ali viram aviso — que
; o electron-builder trata como erro de build.

!include "nsDialogs.nsh"
!include "LogicLib.nsh"

; 2.8.7 and older shipped the whole @capacitor/android package inside
; app.asar.unpacked. Its Android template reaches ~252 characters; the old
; uninstaller moves every file to "$PLUGINSDIR\old-install\...", which exceeds
; MAX_PATH (260) and aborts the update with
; "Falha ao desinstalar os arquivos do aplicativo antigo ...: 2".
; The desktop app never reads these files, so remove them after the app and its
; helpers are closed and before the old uninstaller runs. New packages no
; longer include @capacitor (electron-builder.yml).
!macro RemoveLegacyCapacitor
  ${If} ${FileExists} "$INSTDIR\resources\app.asar.unpacked\node_modules\@capacitor\*.*"
    DetailPrint "Removendo o pacote Android antigo (caminhos longos)..."
    RMDir /r "$INSTDIR\resources\app.asar.unpacked\node_modules\@capacitor"
  ${EndIf}
!macroend

; The app and its helpers (VPN agent, system audio, job owner) keep binaries
; open under the installation folder. The installer runs per-user, so it cannot
; use the uninstaller's default "close the app" flow for them. Close them by
; path and stop our helper service, elevating only when needed. Nuuvia's own
; helper (nuvia-helper) and its nuvia-agent (outside our folders) are never
; touched.
!macro VpnStopProcesses
  ; The uninstaller of the installed version moves every file of $INSTDIR to
  ; %TEMP%\old-install before copying the new one. On Windows a running .exe
  ; cannot be renamed, so a single surviving process makes the update fail with
  ; "Vertice cannot be closed" after five retries. Close everything first:
  ; by executable path (current folder + registry InstallLocation, so a legacy
  ; per-machine folder is covered), then the helper service, then elevate once
  ; if anything survived. taskkill alone is not enough: it returns 1 (not 5) on
  ; access denied, and the VPN agent/audio helpers may be elevated.
  StrCpy $R9 0
  StrCpy $R6 "nenhuma tentativa"

  ; This process must never be a target (it may live under $INSTDIR).
  StrCpy $R8 0
  System::Call 'kernel32::GetCurrentProcessId() i .r0'
  StrCpy $R8 $0

  StrCpy $7 "$INSTDIR"
  ReadRegStr $5 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ReadRegStr $6 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $5 != ""
  ${AndIf} $5 != $INSTDIR
    StrCpy $7 "$7;$5"
  ${EndIf}
  ${If} $6 != ""
  ${AndIf} $6 != $INSTDIR
  ${AndIf} $6 != $5
    StrCpy $7 "$7;$6"
  ${EndIf}

  StrCmp $PLUGINSDIR "" 0 +2
    InitPluginsDir
  ; Backslash matters when electron-builder runs on Windows: NSIS does not
  ; resolve a mixed "C:\...\build/vertice-cleanup.ps1" path, and the build
  ; aborts with "no files found".
  File /oname=$PLUGINSDIR\vertice-cleanup.ps1 "${BUILD_RESOURCES_DIR}\vertice-cleanup.ps1"

  ; 0 = clean, 1 = something is still running (listed in $1), 3 = UAC refused,
  ; 9009 = PowerShell could not be started.
  nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\vertice-cleanup.ps1" -DirList "$7" -ParentPid $R8'
  Pop $0
  Pop $1
  StrCpy $R7 1

  ; A stub or a policy-blocked wrapper can exit 0 without doing anything: only
  ; trust a success that printed the marker.
  ${If} $0 == 0
  ${AndIf} $1 != ""
    StrCpy $R7 0
    DetailPrint "Processos do Vértice já estavam fechados."
  ${Else}
    StrCpy $R6 "UAC solicitado"
    DetailPrint "Fechando processos do Vértice como administrador..."
    nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\vertice-cleanup.ps1" -DirList "$7" -ParentPid $R8 -Elevate'
    Pop $0
    Pop $1
    ${If} $0 == 0
    ${AndIf} $1 != ""
      StrCpy $R7 0
      StrCpy $R6 "fechado no modo administrador"
      DetailPrint "Processos do Vértice encerrados."
    ${ElseIf} $0 == 3
      StrCpy $R6 "UAC recusado"
      DetailPrint "O pedido de administrador foi recusado."
    ${ElseIf} $0 == 1
      StrCpy $R6 "processos resistiram ao modo administrador"
    ${Else}
      StrCpy $R6 "PowerShell indisponível"
    ${EndIf}
  ${EndIf}

  ${If} $R7 == 1
    ; The script could not finish the job (no PowerShell, UAC refused, or a
    ; process that refused to die). Last resort: known image names + service,
    ; then a fresh verification.
    StrCpy $R6 "tentativa por nome"
    DetailPrint "Encerrando processos do Vértice pelos nomes conhecidos."
    nsExec::Exec 'taskkill /F /IM Vertice.exe'
    Pop $0
    ${If} $0 != 0
    ${AndIf} $0 != 128
      StrCpy $R9 1
    ${EndIf}
    nsExec::Exec 'taskkill /F /IM "Vertice Agent.exe"'
    Pop $0
    ${If} $0 != 0
    ${AndIf} $0 != 128
      StrCpy $R9 1
    ${EndIf}
    nsExec::Exec 'taskkill /F /IM "Vertice Audio.exe"'
    Pop $0
    ${If} $0 != 0
    ${AndIf} $0 != 128
      StrCpy $R9 1
    ${EndIf}
    nsExec::Exec 'taskkill /F /IM "Vertice Session.exe"'
    Pop $0
    ${If} $0 != 0
    ${AndIf} $0 != 128
      StrCpy $R9 1
    ${EndIf}
    nsExec::Exec 'taskkill /F /IM nuvia-agent.exe'
    Pop $0
    ${If} $0 != 0
    ${AndIf} $0 != 128
      StrCpy $R9 1
    ${EndIf}
    nsExec::Exec 'taskkill /F /IM process-loopback.exe'
    Pop $0
    ${If} $0 != 0
    ${AndIf} $0 != 128
      StrCpy $R9 1
    ${EndIf}
    nsExec::Exec 'taskkill /F /IM vertice-helper.exe'
    Pop $0
    ${If} $0 != 0
    ${AndIf} $0 != 128
      StrCpy $R9 1
    ${EndIf}
    nsExec::Exec 'sc stop vertice-helper'
    Pop $0
    Sleep 1200

    ; Did it work? Only a clean verification clears the failure flag.
    nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\vertice-cleanup.ps1" -DirList "$7" -ParentPid $R8'
    Pop $0
    Pop $1
    ${If} $0 == 0
    ${AndIf} $1 != ""
      StrCpy $R9 0
      StrCpy $R6 "fechado na tentativa por nome"
      DetailPrint "Processos do Vértice encerrados."
    ${ElseIf} $0 == 1
      StrCpy $R9 1
      StrCpy $R6 "processos continuam após todas as tentativas"
      DetailPrint "Ainda em execução: $1"
    ${EndIf}
  ${EndIf}

  ; Let Windows release the file handles before the old uninstaller renames
  ; every file of the installation.
  Sleep 800

  ; The legacy mobile package has to disappear before the old uninstaller
  ; moves the installation to %TEMP% (see the macro comment above).
  !insertmacro RemoveLegacyCapacitor

  ${If} $R9 != 0
    ${If} $1 == ""
      StrCpy $1 "(sem lista de processos; veja os detalhes do instalador)"
    ${EndIf}
    MessageBox MB_OK|MB_ICONSTOP "O Vértice não pôde ser fechado automaticamente.$\r$\n$\r$\nStatus: $R6$\r$\nInstalação: $INSTDIR$\r$\nPasta do usuário: $PROFILE$\r$\n$\r$\n$1$\r$\n$\r$\nSe o Windows pedir administrador, clique em Sim. Depois execute o instalador de novo.$\r$\nLog: $TEMP\vertice-cleanup.log" /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend



; electron-builder's default check uses PowerShell (Get-CimInstance) when it is
; available. On machines where PowerShell is blocked or broken, the installer
; loops and aborts. We already know which processes to close, so replace that
; check entirely: no PowerShell dependency, and the headless agent is included.
!macro customCheckAppRunning
  !insertmacro VpnStopProcesses
!macroend

!ifndef BUILD_UNINSTALLER

  ; Runs after electron-builder resolves $INSTDIR and before the old
  ; uninstaller is launched.
  !macro customInit
    ; The old uninstaller (2.8.7) deletes resources\app-config.json. Keep a
    ; copy in this installer's $PLUGINSDIR so customInstall can restore the
    ; server address after the files are copied.
    InitPluginsDir
    ${If} ${FileExists} "$INSTDIR\resources\app-config.json"
      CopyFiles /SILENT "$INSTDIR\resources\app-config.json" "$PLUGINSDIR\app-config.json"
    ${EndIf}
  !macroend

  Var DialogoServidor
  Var RotuloServidor
  Var CampoServidor
  Var UrlServidor

  ; As funções ficam dentro da macro de propósito: este arquivo é incluído
  ; antes do MUI2, e só no ponto em que a macro é expandida o MUI_HEADER_TEXT
  ; existe para trocar o cabeçalho da página.
  !macro customPageAfterChangeDir
    Page custom PaginaServidorCriar PaginaServidorSair

  Function PaginaServidorCriar
    !insertmacro MUI_HEADER_TEXT "Servidor do Vértice" "Informe onde este aplicativo vai se conectar."
    nsDialogs::Create 1018
    Pop $DialogoServidor
    ${If} $DialogoServidor == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0 0 100% 46u "Endereço do servidor Vértice (exemplo: https://vertice.suaempresa.com).$\r$\n$\r$\nDeixe em branco para usar o servidor embutido, que atende apenas esta máquina e a rede local."
    Pop $RotuloServidor

    ${NSD_CreateText} 0 52u 100% 14u "$UrlServidor"
    Pop $CampoServidor

    nsDialogs::Show
  FunctionEnd

  Function PaginaServidorSair
    ${NSD_GetText} $CampoServidor $UrlServidor

    ; Em branco é uma escolha válida: o app usa o servidor embutido.
    ${If} $UrlServidor == ""
      Return
    ${EndIf}

    StrCpy $0 $UrlServidor 7
    StrCpy $1 $UrlServidor 8
    ${If} $0 != "http://"
    ${AndIf} $1 != "https://"
      MessageBox MB_ICONEXCLAMATION "O endereço precisa começar com http:// ou https://"
      Abort
    ${EndIf}
  FunctionEnd
  !macroend

  !macro customInstall
    ${If} $UrlServidor != ""
      ; É este arquivo que o aplicativo lê ao iniciar.
      FileOpen $9 "$INSTDIR\resources\app-config.json" w
      FileWrite $9 '{"server": "$UrlServidor"}'
      FileClose $9
      DetailPrint "Servidor configurado: $UrlServidor"
    ${Else}
      ; Silent update: the wizard never ran, so $UrlServidor is empty even
      ; though the person configured a server at install time. Deleting the
      ; file here used to send the updated app back to the embedded server
      ; (and to a local /updates with no releases).
      ${If} ${isUpdated}
        ${If} ${FileExists} "$PLUGINSDIR\app-config.json"
          CopyFiles /SILENT "$PLUGINSDIR\app-config.json" "$INSTDIR\resources\app-config.json"
          DetailPrint "Servidor mantido da instalação anterior."
        ${EndIf}
      ${Else}
        Delete "$INSTDIR\resources\app-config.json"
      ${EndIf}
    ${EndIf}

    ; The updater stops the demand-start helper to replace its binary. Bring it
    ; back so the VPN works without a reboot; the app also starts it on connect.
    nsExec::Exec 'sc query vertice-helper'
    Pop $0
    ${If} $0 == 0
      nsExec::Exec 'sc start vertice-helper'
      Pop $0
      DetailPrint "Serviço vertice-helper iniciado."
    ${EndIf}
  !macroend

!endif

!macro customUnInstall
  ; The uninstaller deletes the same binaries the running app/agent hold.
  !insertmacro VpnStopProcesses
  ; On update, keep the server address chosen at install time: the new
  ; version's customInstall restores it (and this uninstaller is always
  ; spawned with --updated by electron-builder). A real uninstall removes it.
  ${IfNot} ${isUpdated}
    Delete "$INSTDIR\resources\app-config.json"
  ${EndIf}
!macroend
