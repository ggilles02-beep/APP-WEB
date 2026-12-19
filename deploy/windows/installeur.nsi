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
!include "${__FILEDIR__}\role.nsh"
!define MUI_ICON "${STAGE}\caisse.ico"
!define MUI_UNICON "${STAGE}\caisse.ico"
!define MUI_ABORTWARNING
; Image latérale de l'assistant : fond marine uni et symbole du logo (pas l'image NSIS par défaut, tramée).
!define MUI_WELCOMEFINISHPAGE_BITMAP "${__FILEDIR__}\assistant.bmp"
!define MUI_WELCOMEPAGE_TITLE "Installer Rivtek Gestion (version bêta ${VERSION})"
!define MUI_WELCOMEPAGE_TEXT "Cet assistant installe Rivtek Gestion, logiciel de gestion et d'encaissement, comme une application Windows : sa propre fenêtre, son icône, son menu.$\r$\n$\r$\nCe PC peut être un poste unique (tout sur ce PC), le serveur du magasin (base centrale et back office) ou un poste de caisse relié au serveur : le choix se fait plus loin. Trois espaces de démonstration (commerce de détail, restauration, services) sont créés au premier lancement, avec des données fictives. Le raccourci « Réinitialiser la démonstration » les remet à neuf.$\r$\n$\r$\nVersion de démonstration : ne pas utiliser pour de vraies ventes."
; Rien n'est lancé à la fin (demande GYL 18 déc.) : démarrage seulement par les raccourcis.
!define MUI_FINISHPAGE_TEXT "Rivtek Gestion est installé sur ce poste.$\r$\n$\r$\nPour démarrer : double-cliquer sur « Rivtek Gestion commerciale » ou « Rivtek Encaissement » sur le bureau. Le logiciel s'ouvre dans sa propre fenêtre.$\r$\n$\r$\nServeur : Windows a demandé une autorisation pour ouvrir aux caisses le seul port chiffré (3443) sur le réseau privé."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
Page custom PageRole PageRoleQuitter
Page custom PageBase PageBaseQuitter
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "French"

Function .onInit
  Call RoleInit
FunctionEnd

Section "Rivtek Gestion" SecPrincipale
  SectionIn RO
  ; Une version déjà lancée est arrêtée avant d'être remplacée (les données sont conservées).
  IfFileExists "$INSTDIR\lanceur.mjs" 0 +2
    nsExec::Exec '"$INSTDIR\node\node.exe" "$INSTDIR\lanceur.mjs" --arreter'
  ; Application de bureau encore ouverte (poste de caisse) : fermée pour pouvoir la remplacer.
  nsExec::Exec 'taskkill /F /IM "Rivtek Gestion.exe"'
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\bureau"
  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*.*"

  ; Raccourcis (raccourcis.nsh) : bureau et menu Démarrer « Rivtek Gestion (démo) », anciens « Caisse web » retirés.
  !insertmacro EcrireChoixInstallation
  !insertmacro PareFeuWindows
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
  !insertmacro RetirerPareFeuWindows
  nsExec::Exec '"$INSTDIR\node\node.exe" "$INSTDIR\lanceur.mjs" --arreter'
  nsExec::Exec 'taskkill /F /IM "Rivtek Gestion.exe"'
  !insertmacro RetirerRaccourcis
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${CLE_DESINST}"
  DeleteRegKey HKCU "Software\CaisseWebTest"
  MessageBox MB_YESNO|MB_ICONQUESTION "Supprimer aussi la base de données et les journaux (dossier $LOCALAPPDATA\CaisseWebTest) ?$\r$\n$\r$\nNon : ils seront retrouvés si tu réinstalles." /SD IDNO IDNO fin
    RMDir /r "$LOCALAPPDATA\CaisseWebTest"
  fin:
SectionEnd
