!macro customInit
  ; The old name's app may still be sitting by the clock; close it so its files can be replaced.
  nsExec::Exec 'taskkill /F /IM Undercroft.exe'
  Pop $0
!macroend
