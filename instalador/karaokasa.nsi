; Instalador do Karaokasa (NSIS 3). Use montar_instalador.sh, que define PACOTE, VERSAO e SAIDA.
; Instala só para a pessoa, sem senha de administrador, em uma pasta que os programas conseguem atualizar sozinhos.
Unicode true
Target amd64-unicode
!include MUI2.nsh
!include LogicLib.nsh
!include WinVer.nsh
!include FileFunc.nsh

!define NOME "Karaokasa"
!define DESINSTALAR "Software\Microsoft\Windows\CurrentVersion\Uninstall\Karaokasa"
!define WEBVIEW "Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!define ESCOLHA "pasta-de-musicas.txt"

Name "${NOME}"
OutFile "${SAIDA}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Karaokasa"
InstallDirRegKey HKCU "${DESINSTALAR}" "InstallLocation"
SetCompressor /SOLID lzma
ManifestDPIAware true
BrandingText " "
VIProductVersion "${VERSAO}.0"
VIAddVersionKey ProductName "${NOME}"
VIAddVersionKey FileDescription "Instalador do Karaokasa"
VIAddVersionKey FileVersion "${VERSAO}"
VIAddVersionKey ProductVersion "${VERSAO}"
VIAddVersionKey CompanyName "${NOME}"
VIAddVersionKey LegalCopyright "Licença MIT"

Var Musicas
Var Problema

!define MUI_ICON "${PACOTE_FONTE}/windows/codigo/karaoke.ico"
!define MUI_UNICON "${PACOTE_FONTE}/windows/codigo/karaoke.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${PACOTE_FONTE}/instalador/lateral.bmp"
!define MUI_ABORTWARNING

!define MUI_WELCOMEPAGE_TITLE "Instalar o Karaokasa"
!define MUI_WELCOMEPAGE_TEXT "Karaokê com músicas do YouTube e da sua própria pasta, com mudança de tom.$\r$\n$\r$\nSão dois programas:$\r$\n$\r$\nKaraokasa: para cantar no computador.$\r$\nKaraokasa na TV: leva as suas músicas KAR e MIDI ao navegador da TV e do celular.$\r$\n$\r$\nNenhuma música vem junto."
!insertmacro MUI_PAGE_WELCOME

!define MUI_PAGE_CUSTOMFUNCTION_LEAVE SairDoPrograma
!insertmacro MUI_PAGE_DIRECTORY

!define MUI_PAGE_HEADER_TEXT "Pasta das músicas"
!define MUI_PAGE_HEADER_SUBTEXT "Escolha a pasta onde estão, ou vão ficar, as suas músicas."
!define MUI_DIRECTORYPAGE_TEXT_TOP "O programa só lê esta pasta: nunca muda nem apaga nada nela. Escolha uma pasta só de músicas. Pode ter subpastas. Se ela não existir, será criada.$\r$\n$\r$\nPara trocar depois, abra este instalador outra vez."
!define MUI_DIRECTORYPAGE_TEXT_DESTINATION "Pasta das músicas"
!define MUI_DIRECTORYPAGE_VARIABLE $Musicas
!define MUI_PAGE_CUSTOMFUNCTION_PRE SugerirMusicas
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE SairDasMusicas
!insertmacro MUI_PAGE_DIRECTORY

!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "Karaokasa instalado"
!define MUI_FINISHPAGE_TEXT "Os atalhos do Karaokasa e do Karaokasa na TV estão na área de trabalho e no menu Iniciar.$\r$\n$\r$\nQuando sair uma versão nova, o próprio programa avisa."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Karaoke.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir o Karaokasa"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"

; Com um dos programas aberto, os arquivos dele não podem ser trocados.
!macro Fechados un
Function ${un}EsperarFechar
  de_novo:
  StrCpy $1 0
  System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w "KaraokeDaCasa") p.r0'
  ${If} $0 P<> 0
    System::Call 'kernel32::CloseHandle(p r0)'
    StrCpy $1 1
  ${EndIf}
  System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w "KaraokeDaCasaNaTV") p.r0'
  ${If} $0 P<> 0
    System::Call 'kernel32::CloseHandle(p r0)'
    StrCpy $1 1
  ${EndIf}
  ${If} $1 = 1
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Feche o Karaokasa e o Karaokasa na TV para continuar." /SD IDCANCEL IDRETRY de_novo
    SetErrorLevel 2
    Quit
  ${EndIf}
FunctionEnd
!macroend
!insertmacro Fechados ""
!insertmacro Fechados "un."

Function .onInit
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "O Karaokasa precisa do Windows 10 ou 11." /SD IDOK
    Abort
  ${EndIf}
  ${GetParameters} $0
  ${GetOptions} $0 "/MUSICAS=" $Musicas ; para instalar sem janelas: /S /MUSICAS="D:\Músicas"
FunctionEnd

; A remoção apaga estes nomes de $INSTDIR. Se já houver algum que não veio do Karaokasa, é da pessoa: outra pasta, por favor.
!macro Ocupa nome
  ${If} ${FileExists} "$INSTDIR\${nome}"
    StrCpy $Problema "A pasta $INSTDIR já tem outros arquivos (${nome}). Escolha uma pasta nova para o programa."
  ${EndIf}
!macroend
Function ConferirPrograma
  StrCpy $Problema ""
  ${If} ${FileExists} "$INSTDIR\Karaoke.exe"
  ${AndIf} ${FileExists} "$INSTDIR\arquivos\extensao\karaoke.js"
    Return ; já é o Karaokasa
  ${EndIf}
  !include "${NOMES}"
  !insertmacro Ocupa "versoes-antigas"
  !insertmacro Ocupa "Desinstalar.exe"
  !insertmacro Ocupa "${ESCOLHA}"
FunctionEnd

Function SairDoPrograma
  Call ConferirPrograma
  ${If} $Problema != ""
    MessageBox MB_OK|MB_ICONEXCLAMATION "$Problema"
    Abort
  ${EndIf}
  ; Sem permissão de escrita, as atualizações do próprio programa não funcionariam.
  ClearErrors
  CreateDirectory "$INSTDIR"
  FileOpen $0 "$INSTDIR\karaokasa-teste.tmp" w
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONEXCLAMATION "O Windows não deixa gravar nesta pasta sem senha de administrador. Escolha outra ou use a sugerida."
    Abort
  ${EndIf}
  FileClose $0
  Delete "$INSTDIR\karaokasa-teste.tmp"
  RMDir "$INSTDIR" ; só sai se estiver vazia
FunctionEnd

; Quem já tem o Karaokasa continua com a mesma pasta.
Function SugerirMusicas
  ${If} $Musicas != ""
    Return
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\${ESCOLHA}"
    FileOpen $0 "$INSTDIR\${ESCOLHA}" r
    FileReadUTF16LE $0 $Musicas
    FileClose $0
    ${Do} ; sem a quebra de linha que um editor de texto pode ter deixado
      StrCpy $0 $Musicas 1 -1
      ${If} $0 != "$\r"
      ${AndIf} $0 != "$\n"
        ${Break}
      ${EndIf}
      StrCpy $Musicas $Musicas -1
    ${Loop}
  ${ElseIf} ${FileExists} "$INSTDIR\REPO DE MUSICAS\*.*"
    StrCpy $Musicas "$INSTDIR\REPO DE MUSICAS"
  ${EndIf}
  ${If} $Musicas == ""
    StrCpy $Musicas "$MUSIC\Karaokasa"
  ${EndIf}
FunctionEnd

; As mesmas regras de comum/Pasta.cs: a pasta de músicas não pode ser um disco inteiro nem conter pastas pessoais ou do Windows.
!macro Contem pessoal
  StrCpy $R2 "${pessoal}\" $R1
  ${If} $R2 == "$Musicas\"
    StrCpy $Problema "Esta pasta tem mais do que músicas. Escolha uma pasta só para elas."
  ${EndIf}
!macroend
; Nem pode ficar dentro do que é apagado na remoção.
!macro Dentro pasta
  StrLen $R1 "${pasta}\"
  StrCpy $R2 "$Musicas\" $R1
  ${If} $R2 == "${pasta}\"
    StrCpy $Problema "Esta pasta é usada pelo programa ou pelo Windows. Escolha uma pasta só de músicas."
  ${EndIf}
!macroend
Function ConferirMusicas
  StrCpy $Problema ""
  ; Endereço por extenso, sem ".." nem nomes curtos (PROGRA~1), para as comparações valerem.
  System::Call 'kernel32::GetFullPathNameW(w "$Musicas", i ${NSIS_MAX_STRLEN}, w .R3, p 0) i.R2'
  ${If} $R2 > 0
    StrCpy $Musicas $R3
  ${EndIf}
  System::Call 'kernel32::GetLongPathNameW(w "$Musicas", w .R3, i ${NSIS_MAX_STRLEN}) i.R2'
  ${If} $R2 > 0
    StrCpy $Musicas $R3
  ${EndIf}
  ${Do}
    StrCpy $R0 $Musicas 1 -1
    ${If} $R0 != "\"
      ${Break}
    ${EndIf}
    StrCpy $Musicas $Musicas -1
  ${Loop}
  StrLen $R1 "$Musicas\"
  StrCpy $R0 $Musicas 1 -1
  ${If} $R1 <= 3
  ${OrIf} $R0 == "$$"
    StrCpy $Problema "Esta pasta tem mais do que músicas. Escolha uma pasta só para elas."
  ${EndIf}
  !insertmacro Contem $WINDIR
  !insertmacro Contem $PROFILE
  !insertmacro Contem "$PROFILE\Downloads"
  !insertmacro Contem $DOCUMENTS
  !insertmacro Contem $DESKTOP
  !insertmacro Contem $PROGRAMFILES32
  !insertmacro Contem $PROGRAMFILES64
  !insertmacro Contem $APPDATA
  !insertmacro Contem $LOCALAPPDATA
  !insertmacro Contem $INSTDIR
  ReadEnvStr $R3 ProgramData
  !insertmacro Contem $R3
  ReadEnvStr $R3 ProgramFiles
  !insertmacro Contem $R3
  ReadEnvStr $R3 "ProgramFiles(x86)"
  !insertmacro Contem $R3
  !insertmacro Dentro $WINDIR
  !insertmacro Dentro "$INSTDIR\arquivos"
  !insertmacro Dentro "$INSTDIR\versoes-antigas"
  !insertmacro Dentro "$LOCALAPPDATA\KaraokeDaCasa"
  !insertmacro Dentro "$LOCALAPPDATA\KaraokeNaTV"
  ${If} $Problema == ""
    ClearErrors
    CreateDirectory "$Musicas"
    ${IfNot} ${FileExists} "$Musicas\*.*"
      StrCpy $Problema "Não consegui abrir nem criar esta pasta. Escolha outra."
    ${EndIf}
  ${EndIf}
FunctionEnd

Function SairDasMusicas
  Call ConferirMusicas
  ${If} $Problema != ""
    MessageBox MB_OK|MB_ICONEXCLAMATION "$Problema"
    Abort
  ${EndIf}
FunctionEnd

Section
  SetShellVarContext current
  Call EsperarFechar
  Call ConferirPrograma
  ${If} $Problema == ""
    Call SugerirMusicas
    Call ConferirMusicas
  ${EndIf}
  ${If} $Problema != ""
    MessageBox MB_OK|MB_ICONSTOP "$Problema" /SD IDOK
    SetErrorLevel 3
    Abort
  ${EndIf}

  SetOverwrite on
  SetOutPath "$INSTDIR"
  File /r "${PACOTE}/*.*"
  FileOpen $0 "$INSTDIR\${ESCOLHA}" w
  FileWriteUTF16LE /BOM $0 "$Musicas"
  FileClose $0
  WriteUninstaller "$INSTDIR\Desinstalar.exe"

  CreateDirectory "$SMPROGRAMS\Karaokasa"
  CreateShortcut "$SMPROGRAMS\Karaokasa\Karaokasa.lnk" "$INSTDIR\Karaoke.exe"
  CreateShortcut "$SMPROGRAMS\Karaokasa\Karaokasa na TV.lnk" "$INSTDIR\KaraokeNaTV.exe"
  CreateShortcut "$DESKTOP\Karaokasa.lnk" "$INSTDIR\Karaoke.exe"
  CreateShortcut "$DESKTOP\Karaokasa na TV.lnk" "$INSTDIR\KaraokeNaTV.exe"

  ; Sem número de versão: os programas se atualizam sozinhos e ele ficaria errado.
  WriteRegStr HKCU "${DESINSTALAR}" "DisplayName" "${NOME}"
  WriteRegStr HKCU "${DESINSTALAR}" "DisplayIcon" "$INSTDIR\Karaoke.exe"
  WriteRegStr HKCU "${DESINSTALAR}" "Publisher" "${NOME}"
  WriteRegStr HKCU "${DESINSTALAR}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${DESINSTALAR}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegStr HKCU "${DESINSTALAR}" "QuietUninstallString" '"$INSTDIR\Desinstalar.exe" /S'
  WriteRegDWORD HKCU "${DESINSTALAR}" "NoModify" 1
  WriteRegDWORD HKCU "${DESINSTALAR}" "NoRepair" 1
  ${GetSize} "$INSTDIR\arquivos" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${DESINSTALAR}" "EstimatedSize" "$0"

  ; Os dois já vêm nos Windows 10 e 11 atualizados. Se faltar algum, abre a página da Microsoft.
  SetRegView 64
  ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" "Release"
  ${If} $0 < 528040
    MessageBox MB_YESNO|MB_ICONEXCLAMATION "Falta o .NET Framework 4.8, da Microsoft. Sem ele o Karaokasa não abre.$\r$\n$\r$\nAbrir a página para baixar?" /SD IDNO IDNO sem_net
    ExecShell open "https://dotnet.microsoft.com/download/dotnet-framework/net48"
    sem_net:
  ${EndIf}
  SetRegView 32
  ReadRegStr $0 HKLM "SOFTWARE\${WEBVIEW}" "pv"
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ReadRegStr $0 HKCU "Software\${WEBVIEW}" "pv"
  ${EndIf}
  SetRegView 64
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    MessageBox MB_YESNO|MB_ICONEXCLAMATION "Falta o Microsoft Edge WebView2. Sem ele o Karaokasa não abre.$\r$\n$\r$\nBaixar agora do site da Microsoft? Depois, abra o arquivo baixado." /SD IDNO IDNO sem_webview
    ExecShell open "https://go.microsoft.com/fwlink/p/?LinkId=2124703"
    sem_webview:
  ${EndIf}
SectionEnd

; Apaga só o que é do programa. A pasta de músicas fica, mesmo quando está dentro da pasta do programa.
Section Uninstall
  SetShellVarContext current
  ${IfNot} ${FileExists} "$INSTDIR\Karaoke.exe"
    MessageBox MB_OK|MB_ICONSTOP "Não encontrei o Karaokasa em $INSTDIR. Nada foi apagado." /SD IDOK
    Abort
  ${EndIf}
  Call un.EsperarFechar
  !include "${LISTA}"
  RMDir /r "$INSTDIR\versoes-antigas"
  Delete "$INSTDIR\${ESCOLHA}"
  Delete "$INSTDIR\Desinstalar.exe"
  RMDir "$INSTDIR\REPO DE MUSICAS" ; estas duas só saem se estiverem vazias
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Karaokasa\Karaokasa.lnk"
  Delete "$SMPROGRAMS\Karaokasa\Karaokasa na TV.lnk"
  RMDir "$SMPROGRAMS\Karaokasa"
  Delete "$DESKTOP\Karaokasa.lnk"
  Delete "$DESKTOP\Karaokasa na TV.lnk"
  DeleteRegKey HKCU "${DESINSTALAR}"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Apagar também a fila, os tons guardados e a entrada na conta do YouTube?$\r$\n$\r$\nSuas músicas não são apagadas." /SD IDNO IDNO fim
  RMDir /r "$LOCALAPPDATA\KaraokeDaCasa"
  RMDir /r "$LOCALAPPDATA\KaraokeNaTV"
  fim:
SectionEnd
