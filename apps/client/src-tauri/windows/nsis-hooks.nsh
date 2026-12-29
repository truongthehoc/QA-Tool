!macro NSIS_HOOK_PREINSTALL
  ; Stop existing Helper Service before overwriting the binary (important for auto-update)
  nsExec::ExecToLog 'sc.exe stop QAAioToolHelper'
  Sleep 800
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Install or update the privileged Helper Service (runs once with installer Admin rights)
  nsExec::ExecToLog 'sc.exe stop QAAioToolHelper'
  Sleep 500
  nsExec::ExecToLog 'sc.exe delete QAAioToolHelper'
  Sleep 500
  nsExec::ExecToLog 'sc.exe create QAAioToolHelper binPath= "\"$INSTDIR\${MAINBINARYNAME}.exe\" --service" start= auto DisplayName= "QA AIO Tool Helper Service"'
  nsExec::ExecToLog 'sc.exe description QAAioToolHelper "Dich vu ho tro quyen he thong cho QA AIO Tool (chi can cap quyen 1 lan khi cai dat)."'
  nsExec::ExecToLog 'sc.exe failure QAAioToolHelper reset= 86400 actions= restart/5000/restart/10000/restart/30000'
  nsExec::ExecToLog 'sc.exe start QAAioToolHelper'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Cleanly remove the Helper Service on uninstall
  nsExec::ExecToLog 'sc.exe stop QAAioToolHelper'
  Sleep 500
  nsExec::ExecToLog 'sc.exe delete QAAioToolHelper'
!macroend
