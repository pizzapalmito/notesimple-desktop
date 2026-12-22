!ifndef BUILD_UNINSTALLER
  Var NoteSimpleOldDir
  Var NoteSimpleStage
  Var NoteSimpleBackup

  !macro NoteSimpleUpgradeFunctions
    Function NoteSimpleUpgradeError
      Exch $0
      Push $1
      DetailPrint "$0"
      FileOpen $1 "$TEMP\NoteSimple-setup-error.log" w
      ${IfNot} ${Errors}
        FileWrite $1 "$0$\r$\n"
        FileClose $1
      ${EndIf}
      ${IfNot} ${Silent}
        MessageBox MB_OK|MB_ICONSTOP "$0"
      ${EndIf}
      Pop $1
      Pop $0
    FunctionEnd

    Function NoteSimplePrepareUpgrade
      ${If} $installMode == "all"
        ${IfNot} ${Silent}
          MessageBox MB_OK|MB_ICONSTOP "This NoteSimple installer supports per-user installations."
        ${EndIf}
        SetErrorLevel 1603
        Quit
      ${EndIf}

      ReadRegStr $NoteSimpleOldDir HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
      ${If} $NoteSimpleOldDir == ""
        ReadRegStr $0 HKCU "${UNINSTALL_REGISTRY_KEY}" DisplayName
        ${If} $0 == ""
          Return
        ${EndIf}
        Goto invalidInstall
      ${EndIf}
      GetFullPathName $NoteSimpleOldDir "$NoteSimpleOldDir"
      GetFullPathName $INSTDIR "$INSTDIR"
      ${GetRoot} "$NoteSimpleOldDir" $0
      ${GetParent} "$NoteSimpleOldDir" $1
      ReadRegStr $2 HKCU "${UNINSTALL_REGISTRY_KEY}" DisplayName
      ReadRegStr $3 HKCU "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
      ${If} $2 != "${PRODUCT_NAME}"
      ${AndIf} $2 != "${PRODUCT_NAME} $3"
        Goto invalidInstall
      ${EndIf}
      ${If} $NoteSimpleOldDir == ""
      ${OrIf} $NoteSimpleOldDir == "$0"
      ${OrIf} $1 == ""
      ${OrIf} $1 == "$NoteSimpleOldDir"
      ${OrIfNot} ${FileExists} "$NoteSimpleOldDir\${APP_EXECUTABLE_FILENAME}"
      ${OrIfNot} ${FileExists} "$NoteSimpleOldDir\resources\app.asar"
        Goto invalidInstall
      ${EndIf}

      ; Move only a real installation directory. Never follow a directory link.
      System::Call 'kernel32::GetFileAttributesW(w "$NoteSimpleOldDir") i.r0'
      IntOp $0 $0 & 0x410
      ${If} $0 != 16
        Goto invalidInstall
      ${EndIf}

      StrLen $0 "$NoteSimpleOldDir\"
      StrCpy $1 "$INSTDIR" $0
      ${If} $1 == "$NoteSimpleOldDir\"
        Goto invalidInstall
      ${EndIf}

      ; Stage on the destination volume so promotion can use a directory rename.
      ${GetParent} "$INSTDIR" $0
      ClearErrors
      CreateDirectory "$0"
      GetTempFileName $NoteSimpleStage "$0"
      ${IfNot} ${Errors}
        Delete "$NoteSimpleStage"
        CreateDirectory "$NoteSimpleStage"
        ${IfNot} ${Errors}
          Return
        ${EndIf}
      ${EndIf}

      Push "Setup could not prepare a temporary folder beside the new installation."
      Call NoteSimpleUpgradeError
      SetErrorLevel 1603
      Quit

      invalidInstall:
        Push "Setup could not verify the location of the existing NoteSimple installation."
        Call NoteSimpleUpgradeError
        SetErrorLevel 1603
        Quit
    FunctionEnd

    Function NoteSimpleActivateUpgrade
      ; Change the working directory before moving either directory.
      SetOutPath "$TEMP"
      ${IfNot} ${FileExists} "$NoteSimpleStage\${APP_EXECUTABLE_FILENAME}"
      ${OrIfNot} ${FileExists} "$NoteSimpleStage\resources\app.asar"
      ${OrIfNot} ${FileExists} "$NoteSimpleStage\resources\MermaidEditor.exe"
      ${OrIfNot} ${FileExists} "$NoteSimpleStage\resources\editor-runtime\python312.dll"
      ${OrIfNot} ${FileExists} "$NoteSimpleStage\${UNINSTALL_FILENAME}"
        StrCpy $0 "Setup could not verify the staged application files."
        Goto upgradeFailed
      ${EndIf}

      ; Accept a changed destination only if it is empty. RMDir here is nonrecursive.
      ${If} $INSTDIR != "$NoteSimpleOldDir"
        System::Call 'kernel32::GetFileAttributesW(w "$INSTDIR") i.r0'
        ${If} $0 != -1
          IntOp $0 $0 & 0x410
          ${If} $0 != 16
            StrCpy $0 "Choose an empty directory for NoteSimple."
            Goto upgradeFailed
          ${EndIf}
          ClearErrors
          RMDir "$INSTDIR"
          ${If} ${Errors}
            StrCpy $0 "Choose an empty destination for NoteSimple."
            Goto upgradeFailed
          ${EndIf}
        ${EndIf}
      ${EndIf}

      ${GetParent} "$NoteSimpleOldDir" $0
      ClearErrors
      GetTempFileName $1 "$0"
      ${If} ${Errors}
        StrCpy $0 "Setup could not reserve a location for the previous installation."
        Goto upgradeFailed
      ${EndIf}
      ${GetFileName} "$1" $2
      Delete "$1"
      StrCpy $NoteSimpleBackup "$NoteSimpleOldDir.previous-$2"

      ; The editor could have restarted while the payload was being extracted.
      Push "$NoteSimpleOldDir"
      Call ${NOTESIMPLE_CHECK_FILES}
      ClearErrors
      Rename "$NoteSimpleOldDir" "$NoteSimpleBackup"
      ${If} ${Errors}
        StrCpy $0 "Setup could not move the previous NoteSimple installation. Close any programs using that folder and retry."
        Goto upgradeFailed
      ${EndIf}

      ClearErrors
      Rename "$NoteSimpleStage" "$INSTDIR"
      ${IfNot} ${Errors}
        Return
      ${EndIf}

      ClearErrors
      Rename "$NoteSimpleBackup" "$NoteSimpleOldDir"
      ${If} ${Errors}
        StrCpy $0 "Setup could not restore the previous installation. The previous files are at:$\r$\n$NoteSimpleBackup"
      ${Else}
        StrCpy $0 "Setup could not place the new files. The previous installation was restored."
      ${EndIf}

      upgradeFailed:
        Push "$0"
        Call NoteSimpleUpgradeError
        ; Only a uniquely allocated temporary folder holds the staged payload.
        RMDir /r "$NoteSimpleStage"
        SetErrorLevel 1603
        Quit
    FunctionEnd

    Function NoteSimplePrunePrevious
      ; Keep files that were not part of the replacement payload. Reparse points
      ; are also kept, so recursion cannot leave either installation tree.
      System::Store 's'
      Pop $1 ; new directory
      Pop $0 ; backup directory
      FindFirst $2 $3 "$0\*.*"
      pruneNext:
        StrCmp $3 "" pruneDone
        StrCmp $3 "." pruneContinue
        StrCmp $3 ".." pruneContinue
        System::Call 'kernel32::GetFileAttributesW(w "$0\$3") i.r4'
        System::Call 'kernel32::GetFileAttributesW(w "$1\$3") i.r5'
        IntOp $6 $4 & 0x410
        IntOp $7 $5 & 0x410
        ${If} $6 == 16
        ${AndIf} $7 == 16
          Push "$0\$3"
          Push "$1\$3"
          Call NoteSimplePrunePrevious
          RMDir "$0\$3"
        ${ElseIf} $6 == 0
        ${AndIf} $7 == 0
          Delete "$0\$3"
        ${ElseIf} $6 == 0
        ${AndIf} "$0\$3" == "$NoteSimpleBackup\resources\elevate.exe"
          ; Remove only the known obsolete helper from the published beta.
          ; Preserve any other file of the same name with supplemental files.
          ${StdUtils.HashFile} $8 "SHA2-256" "$0\$3"
          ${If} $8 == "9b1fbf0c11c520ae714af8aa9af12cfd48503eedecd7398d8992ee94d1b4dc37"
            Delete "$0\$3"
          ${EndIf}
        ${ElseIf} $6 == 0
        ${AndIf} "$0\$3" == "$NoteSimpleBackup\resources\app-update.yml"
          ; The older private builds bundled updater configuration.
          Delete "$0\$3"
        ${EndIf}
      pruneContinue:
        FindNext $2 $3
        Goto pruneNext
      pruneDone:
        FindClose $2
        System::Store 'l'
    FunctionEnd
  !macroend

  !macro NoteSimpleInstallPayload
    Call NoteSimplePrepareUpgrade
    ${If} $NoteSimpleOldDir == ""
      SetOutPath "$INSTDIR"
    ${Else}
      SetOutPath "$NoteSimpleStage"
    ${EndIf}
    !ifdef UNINSTALLER_ICON
      File /oname=uninstallerIcon.ico "${UNINSTALLER_ICON}"
    !endif
    !insertmacro installApplicationFiles
    ${If} $NoteSimpleOldDir != ""
      Call NoteSimpleActivateUpgrade
    ${EndIf}
    SetOutPath "$INSTDIR"
  !macroend

  !macro customInstall
    ${If} $NoteSimpleBackup != ""
      Push "$NoteSimpleBackup"
      Push "$INSTDIR"
      Call NoteSimplePrunePrevious
      RMDir "$NoteSimpleBackup"
      ${If} ${FileExists} "$NoteSimpleBackup\*.*"
        DetailPrint "Additional files from the previous installation were kept at $NoteSimpleBackup"
        ${IfNot} ${Silent}
          MessageBox MB_OK|MB_ICONINFORMATION "Additional files from the previous installation were kept at:$\r$\n$NoteSimpleBackup"
        ${EndIf}
      ${EndIf}
    ${EndIf}
  !macroend
!endif
