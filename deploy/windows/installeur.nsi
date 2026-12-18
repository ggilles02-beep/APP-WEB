; Installateur Windows de démonstration de Rivtek Gestion (un seul poste, données de démo).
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
  !define SORTIE "RivtekGestion-Beta-${VERSION}-Setup.exe"
!endif

!define NOM "Rivtek Gestion (démonstration) - Version bêta ${VERSION}"
!define CLE_DESINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\CaisseWebTest"

Name "${NOM}"
OutFile "${SORTIE}"
InstallDir "$LOCALAPPDATA\Programs\CaisseWebTest"
InstallDirRegKey HKCU "Software\CaisseWebTest" "Dossier"
BrandingText "Rivtek Gestion - Version bêta ${VERSION} - poste de démonstration"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${NOM}"
VIAddVersionKey "FileDescription" "Installation de démonstration de Rivtek Gestion (un poste)"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Rivtek"

!include "MUI2.nsh"
!include "${__FILEDIR__}\raccourcis.nsh"
!define MUI_ICON "${STAGE}\caisse.ico"
!define MUI_UNICON "${STAGE}\caisse.ico"
!define MUI_ABORTWARNING
; Image latérale de l'assistant : fond marine uni et symbole du logo (pas l'image NSIS par défaut, tramée).
!define MUI_WELCOMEFINISHPAGE_BITMAP "${__FILEDIR__}\assistant.bmp"
!define MUI_WELCOMEPAGE_TITLE "Installer Rivtek Gestion (version bêta ${VERSION})"
!define MUI_WELCOMEPAGE_TEXT "Cet assistant installe sur ce poste le back office et le front office (écran de caisse) de Rivtek Gestion, logiciel de gestion et d'encaissement, avec sa propre base de données.$\r$\n$\r$\nTout reste sur cet ordinateur : rien n'est envoyé sur Internet. Trois espaces de démonstration (commerce de détail, restauration, services) sont créés au premier lancement, avec des données fictives. Le raccourci « Réinitialiser la démonstration » les remet à neuf.$\r$\n$\r$\nVersion de démonstration : ne pas utiliser pour de vraies ventes."
; Rien n'est lancé à la fin (demande GYL 18 déc.) : démarrage seulement par les raccourcis.
!define MUI_FINISHPAGE_TEXT "Rivtek Gestion est installé sur ce poste.$\r$\n$\r$\nPour démarrer : double-cliquer sur « Rivtek Gestion - Back office » ou « Rivtek Gestion - Caisse » sur le bureau. Le logiciel s'ouvre dans sa propre fenêtre."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "French"

Section "Rivtek Gestion" SecPrincipale
  SectionIn RO
  ; Une version déjà lancée est arrêtée avant d'être remplacée (les données sont conservées).
  IfFileExists "$INSTDIR\lanceur.mjs" 0 +2
    nsExec::Exec '"$INSTDIR\node\node.exe" "$INSTDIR\lanceur.mjs" --arreter'
  RMDir /r "$INSTDIR\app"
  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*.*"

  ; Raccourcis (raccourcis.nsh) : bureau et menu Démarrer « Rivtek Gestion (démo) », anciens « Caisse web » retirés.
  !insertmacro CreerRaccourcis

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
  !insertmacro RetirerRaccourcis
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${CLE_DESINST}"
  DeleteRegKey HKCU "Software\CaisseWebTest"
  MessageBox MB_YESNO|MB_ICONQUESTION "Supprimer aussi la base de données et les journaux (dossier $LOCALAPPDATA\CaisseWebTest) ?$\r$\n$\r$\nNon : ils seront retrouvés si tu réinstalles." /SD IDNO IDNO fin
    RMDir /r "$LOCALAPPDATA\CaisseWebTest"
  fin:
SectionEnd
