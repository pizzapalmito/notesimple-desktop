!include LogicLib.nsh
!include FileFunc.nsh
!include "${PROJECT_DIR}\build\upgrade.nsh"

!ifdef BUILD_UNINSTALLER
  !define NOTESIMPLE_CHECK_FILES un.NoteSimpleCheckFiles
!else
  !define NOTESIMPLE_CHECK_FILES NoteSimpleCheckFiles
!endif

!macro NoteSimpleAddResource relativePath
  ${If} $9 == 0
  ${AndIf} ${FileExists} "$0\${relativePath}"
    StrCpy $5 "$0\${relativePath}"
    System::Call '*(&w${NSIS_MAX_STRLEN} r5) p.r6'
    ${If} $6 == 0
      StrCpy $9 14 ; ERROR_OUTOFMEMORY
    ${Else}
      Push $6
      System::Call '*$3(p r6)'
      IntOp $3 $3 + ${NSIS_PTR_SIZE}
      IntOp $4 $4 + 1
    ${EndIf}
  ${EndIf}
!macroend

!macro customHeader
  !ifndef BUILD_UNINSTALLER
    !insertmacro NoteSimpleUpgradeFunctions
  !endif
  Function ${NOTESIMPLE_CHECK_FILES}
    ; Input: the full installation path on the stack. Preserve the builder's registers.
    System::Store 's'
    Pop $0

    checkFiles:
      ; A zero-capacity RmGetList call returns ERROR_MORE_DATA when it finds users.
      StrCpy $9 1603
      System::Call 'rstrtmgr::RmStartSession(*i .r1, i 0, w .r2) i.r9'
      ${If} $9 == 0
        ; Allocate an array of eight pointers including legacy resources during upgrades.
        System::Call '*(p,p,p,p,p,p,p,p) p.r2'
        ${If} $2 == 0
          StrCpy $9 14
        ${Else}
          StrCpy $3 $2
          StrCpy $4 0
          !insertmacro NoteSimpleAddResource "${APP_EXECUTABLE_FILENAME}"
          !ifndef BUILD_UNINSTALLER
            !insertmacro NoteSimpleAddResource "${UNINSTALL_FILENAME}"
          !endif
          !insertmacro NoteSimpleAddResource "resources\app.asar"
          !insertmacro NoteSimpleAddResource "resources\MermaidEditor.exe"
          ; Older installations may still have these files locked.
          !insertmacro NoteSimpleAddResource "resources\Flowfly.exe"
          !insertmacro NoteSimpleAddResource "resources\NoteSimpleMcp.exe"
          !insertmacro NoteSimpleAddResource "resources\mcp-runtime\node.exe"
          !insertmacro NoteSimpleAddResource "resources\notesimple-mcp.cjs"
          ${If} $9 == 0
          ${AndIf} $4 > 0
            StrCpy $9 1603
            System::Call 'rstrtmgr::RmRegisterResources(i r1, i r4, p r2, i 0, p 0, i 0, p 0) i.r9'
            ${If} $9 == 0
              StrCpy $9 1603
              System::Call 'rstrtmgr::RmGetList(i r1, *i .r5, *i 0, p 0, *i .r6) i.r9'
              ${If} $9 == 0
              ${AndIf} $6 != 0
                StrCpy $9 234
              ${EndIf}
            ${EndIf}
          ${EndIf}
          ${While} $4 > 0
            Pop $6
            System::Free $6
            IntOp $4 $4 - 1
          ${EndWhile}
          System::Free $2
        ${EndIf}
        System::Call 'rstrtmgr::RmEndSession(i r1) i.r5'
      ${EndIf}

      ${If} $9 == 234
        ${If} ${Silent}
          SetErrorLevel 32 ; ERROR_SHARING_VIOLATION
        ${Else}
          MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "NoteSimple files are in use. Save your work, close NoteSimple, Mermaid Editor and any connected MCP client, then retry." IDRETRY checkFiles
          SetErrorLevel 1602 ; ERROR_INSTALL_USEREXIT
        ${EndIf}
        Quit
      ${EndIf}
      ${If} $9 != 0
        ${IfNot} ${Silent}
          MessageBox MB_OK|MB_ICONSTOP "Windows could not check whether NoteSimple files are in use (error $9)."
        ${EndIf}
        SetErrorLevel 1603 ; ERROR_INSTALL_FAILURE
        Quit
      ${EndIf}
    System::Store 'l'
  FunctionEnd
!macroend

!macro customCheckAppRunning
  !ifndef BUILD_UNINSTALLER
    ; Updates can select a destination different from the registered installation.
    Push $0
    ReadRegStr $0 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $0 != ""
    ${AndIf} $0 != "$INSTDIR"
      Push $0
      Call ${NOTESIMPLE_CHECK_FILES}
    ${EndIf}
    Pop $0
  !endif
  Push $INSTDIR
  Call ${NOTESIMPLE_CHECK_FILES}
!macroend
