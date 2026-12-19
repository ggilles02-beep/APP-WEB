; Raccourcis de Rivtek Gestion (démo), communs au setup (installeur.nsi) et au patch (patch/patch.nsi).
; Les anciens raccourcis « Caisse web » (setups d'avant le renommage) sont retirés.
; Dossier d'installation, registre et données gardent l'identifiant technique « CaisseWebTest » :
; une mise à jour retrouve ainsi l'installation et les données existantes.
!define MENU "$SMPROGRAMS\Rivtek Gestion (démo)"

!macro RetirerRaccourcis
  Delete "$DESKTOP\Caisse web - Back office.lnk"
  Delete "$DESKTOP\Caisse web - Caisse.lnk"
  RMDir /r "$SMPROGRAMS\Caisse web (test)"
  RMDir /r "$SMPROGRAMS\Caisse web (démo)"
  Delete "$DESKTOP\Rivtek Gestion - Back office.lnk"
  Delete "$DESKTOP\Rivtek Gestion - Caisse.lnk"
  Delete "$DESKTOP\Rivtek Back Office.lnk"
  Delete "$DESKTOP\Rivtek Front Office.lnk"
  Delete "$DESKTOP\Rivtek Backoffice.lnk"
  Delete "$DESKTOP\Rivtek Gestion commerciale.lnk"
  Delete "$DESKTOP\Rivtek Encaissement.lnk"
  RMDir /r "${MENU}"
!macroend

!define BUREAU_EXE "$INSTDIR\bureau\Rivtek Gestion.exe"

!macro CreerRaccourcis
  !insertmacro RetirerRaccourcis
  CreateDirectory "${MENU}"
  ; Application de bureau (dossier « bureau », setup ou patch du 19 déc. et après) : sa propre fenêtre.
  ; Sinon (ancienne installation sans ce dossier) : lanceur et fenêtre Edge comme avant.
  IfFileExists "${BUREAU_EXE}" 0 sansBureau
    CreateShortCut "$DESKTOP\Rivtek Gestion commerciale.lnk" "${BUREAU_EXE}" "" "$INSTDIR\caisse.ico" 0 SW_SHOWNORMAL "" "Ouvre la gestion commerciale (back office) de Rivtek Gestion"
    CreateShortCut "$DESKTOP\Rivtek Encaissement.lnk" "${BUREAU_EXE}" "--caisse" "$INSTDIR\caisse.ico" 0 SW_SHOWNORMAL "" "Ouvre l'encaissement (écran de caisse) de Rivtek Gestion"
    CreateShortCut "${MENU}\Rivtek Gestion commerciale.lnk" "${BUREAU_EXE}" "" "$INSTDIR\caisse.ico" 0
    CreateShortCut "${MENU}\Rivtek Encaissement.lnk" "${BUREAU_EXE}" "--caisse" "$INSTDIR\caisse.ico" 0
    CreateShortCut "${MENU}\Rivtek Encaissement (mode kiosque).lnk" "${BUREAU_EXE}" "--caisse --kiosque" "$INSTDIR\caisse.ico" 0
    Goto finRaccourcisApp
  sansBureau:
  CreateShortCut "$DESKTOP\Rivtek Gestion commerciale.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs"' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED "" "Ouvre la gestion commerciale (back office) de Rivtek Gestion"
  CreateShortCut "$DESKTOP\Rivtek Encaissement.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs" --caisse' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED "" "Ouvre l'encaissement (écran de caisse) de Rivtek Gestion"
  CreateShortCut "${MENU}\Rivtek Gestion commerciale.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs"' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED
  CreateShortCut "${MENU}\Rivtek Encaissement.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs" --caisse' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED
  CreateShortCut "${MENU}\Rivtek Encaissement (mode kiosque).lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs" --caisse --kiosque' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED
  finRaccourcisApp:
  CreateShortCut "${MENU}\Arrêter Rivtek Gestion.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs" --arreter' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED
  CreateShortCut "${MENU}\Réinitialiser la démonstration.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs" --reinitialiser' "$INSTDIR\caisse.ico" 0 SW_SHOWNORMAL "" "Efface toutes les données de ce poste et recrée les 3 espaces de démonstration"
  CreateShortCut "${MENU}\Mode d'emploi.lnk" "$INSTDIR\LISEZMOI.txt"
  CreateShortCut "${MENU}\Dossier des données et journaux.lnk" "$LOCALAPPDATA\CaisseWebTest"
  CreateShortCut "${MENU}\Désinstaller.lnk" "$INSTDIR\desinstaller.exe" "" "$INSTDIR\caisse.ico" 0
  ; Retour en arrière : présent dès qu'une mise à jour a eu lieu (mise-a-jour.mjs installé par le patch).
  IfFileExists "$INSTDIR\mise-a-jour.mjs" 0 +2
    CreateShortCut "${MENU}\Revenir à la version d'avant la mise à jour.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\mise-a-jour.mjs" --revenir' "$INSTDIR\caisse.ico" 0 SW_SHOWNORMAL "" "Remet le programme et la base d'avant la dernière mise à jour"
!macroend
