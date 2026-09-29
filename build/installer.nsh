; Página extra no instalador: o endereço do servidor que este cliente vai usar.
; Sem isto, cada pessoa teria que criar o config.json na mão depois de instalar.
;
; Tudo aqui vale só para a passagem do instalador. O desinstalador é compilado
; a partir do mesmo script, e funções de página sobrando ali viram aviso — que
; o electron-builder trata como erro de build.

!include "nsDialogs.nsh"
!include "LogicLib.nsh"

!ifndef BUILD_UNINSTALLER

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
      Delete "$INSTDIR\resources\app-config.json"
    ${EndIf}
  !macroend

!endif

!macro customUnInstall
  Delete "$INSTDIR\resources\app-config.json"
!macroend
