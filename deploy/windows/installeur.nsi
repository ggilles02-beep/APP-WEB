; Installateur Windows de TEST de la caisse web (un seul poste, données de démo).
; Généré par deploy/windows/construire.sh (makensis, depuis Linux ou Windows).
Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel user

!ifndef VERSION
  !define VERSION "0.1.0"
!endif
!ifndef STAGE
  !define STAGE "stage"
!endif
!ifndef SORTIE
  !define SORTIE "CaisseWeb-Beta-${VERSION}-Setup.exe"
!endif

!define NOM "Caisse web (démonstration) - Version bêta ${VERSION}"
!define MENU "$SMPROGRAMS\Caisse web (démo)"
!define CLE_DESINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\CaisseWebTest"

Name "${NOM}"
OutFile "${SORTIE}"
InstallDir "$LOCALAPPDATA\Programs\CaisseWebTest"
InstallDirRegKey HKCU "Software\CaisseWebTest" "Dossier"
BrandingText "Caisse web - Version bêta ${VERSION} - poste de démonstration"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${NOM}"
VIAddVersionKey "FileDescription" "Installation de démonstration de la caisse web (un poste)"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Rivtek"

!include "MUI2.nsh"
!define MUI_ICON "${STAGE}\caisse.ico"
!define MUI_UNICON "${STAGE}\caisse.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Installer la caisse web (version bêta ${VERSION})"
!define MUI_WELCOMEPAGE_TEXT "Cet assistant installe sur ce poste le back office et le front office (écran de caisse) de la caisse web, avec sa propre base de données.$\r$\n$\r$\nTout reste sur cet ordinateur : rien n'est envoyé sur Internet. Trois espaces de démonstration (commerce de détail, restauration, services) sont créés au premier lancement, avec des données fictives. Le raccourci « Réinitialiser la démonstration » les remet à neuf.$\r$\n$\r$\nVersion de démonstration : ne pas utiliser pour de vraies ventes."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Lancer la caisse web (back office)"
!define MUI_FINISHPAGE_RUN_FUNCTION Lancer
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "French"

Function Lancer
  Exec '"$INSTDIR\node\node.exe" "$INSTDIR\lanceur.mjs"'
FunctionEnd

Section "Caisse web" SecPrincipale
  SectionIn RO
  ; Une version déjà lancée est arrêtée avant d'être remplacée (les données sont conservées).
  IfFileExists "$INSTDIR\lanceur.mjs" 0 +2
    nsExec::Exec '"$INSTDIR\node\node.exe" "$INSTDIR\lanceur.mjs" --arreter'
  RMDir /r "$INSTDIR\app"
  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*.*"

  ; Raccourcis : back office, caisse (front office plein écran), arrêt.
  CreateShortCut "$DESKTOP\Caisse web - Back office.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs"' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED "" "Ouvre le back office de la caisse web"
  CreateShortCut "$DESKTOP\Caisse web - Caisse.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs" --caisse' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED "" "Ouvre l'écran de caisse (front office)"
  RMDir /r "$SMPROGRAMS\Caisse web (test)"
  CreateDirectory "${MENU}"
  CreateShortCut "${MENU}\Back office.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs"' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED
  CreateShortCut "${MENU}\Caisse (front office).lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs" --caisse' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED
  CreateShortCut "${MENU}\Caisse en mode kiosque.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs" --caisse --kiosque' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED
  CreateShortCut "${MENU}\Arrêter la caisse web.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs" --arreter' "$INSTDIR\caisse.ico" 0 SW_SHOWMINIMIZED
  CreateShortCut "${MENU}\Réinitialiser la démonstration.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\lanceur.mjs" --reinitialiser' "$INSTDIR\caisse.ico" 0 SW_SHOWNORMAL "" "Efface toutes les données de ce poste et recrée les 3 espaces de démonstration"
  CreateShortCut "${MENU}\Mode d'emploi.lnk" "$INSTDIR\LISEZMOI.txt"
  CreateShortCut "${MENU}\Dossier des données et journaux.lnk" "$LOCALAPPDATA\CaisseWebTest"
  CreateShortCut "${MENU}\Désinstaller.lnk" "$INSTDIR\desinstaller.exe" "" "$INSTDIR\caisse.ico" 0

  WriteUninstaller "$INSTDIR\desinstaller.exe"
  WriteRegStr HKCU "Software\CaisseWebTest" "Dossier" "$INSTDIR"
  WriteRegStr HKCU "${CLE_DESINST}" "DisplayName" "${NOM}"
  WriteRegStr HKCU "${CLE_DESINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${CLE_DESINST}" "Publisher" "Rivtek"
  WriteRegStr HKCU "${CLE_DESINST}" "DisplayIcon" "$INSTDIR\caisse.ico"
  WriteRegStr HKCU "${CLE_DESINST}" "UninstallString" '"$INSTDIR\desinstaller.exe"'
  WriteRegDWORD HKCU "${CLE_DESINST}" "NoModify" 1
  WriteRegDWORD HKCU "${CLE_DESINST}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  nsExec::Exec '"$INSTDIR\node\node.exe" "$INSTDIR\lanceur.mjs" --arreter'
  Delete "$DESKTOP\Caisse web - Back office.lnk"
  Delete "$DESKTOP\Caisse web - Caisse.lnk"
  RMDir /r "$SMPROGRAMS\Caisse web (test)"
  RMDir /r "${MENU}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${CLE_DESINST}"
  DeleteRegKey HKCU "Software\CaisseWebTest"
  MessageBox MB_YESNO|MB_ICONQUESTION "Supprimer aussi la base de données et les journaux (dossier $LOCALAPPDATA\CaisseWebTest) ?$\r$\n$\r$\nNon : ils seront retrouvés si tu réinstalles." /SD IDNO IDNO fin
    RMDir /r "$LOCALAPPDATA\CaisseWebTest"
  fin:
SectionEnd
