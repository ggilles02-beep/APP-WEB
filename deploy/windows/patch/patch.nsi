; Patch de mise à jour de Rivtek Gestion (démo), aussi pour une démo installée avant le renommage (CaisseWeb-Demo-Setup.exe).
; Contient l'application et l'application de bureau (dossier « bureau ») : Node.js, PostgreSQL et les données du poste ne sont pas touchés.
; Le travail est fait par mise-a-jour.mjs (sauvegarde, remplacement, migrations, retour automatique si échec).
; Généré par deploy/windows/construire-patch.sh.
Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel user

!ifndef VERSION
  !define VERSION "0.1.0"
!endif
!ifndef LIBELLE
  !define LIBELLE "mise à jour"
!endif
!ifndef STAGE
  !define STAGE "stage-patch"
!endif
!ifndef SORTIE
  !define SORTIE "Mise-a-jour-RivtekGestion-demo.exe"
!endif

!define NOM "Rivtek Gestion (démonstration) - Version bêta ${VERSION}"
!define CLE_DESINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\CaisseWebTest"

Name "Mise à jour de Rivtek Gestion (démo)"
OutFile "${SORTIE}"
InstallDir "$LOCALAPPDATA\Programs\CaisseWebTest"
InstallDirRegKey HKCU "Software\CaisseWebTest" "Dossier"
BrandingText "Rivtek Gestion - mise à jour ${LIBELLE}"
VIProductVersion "${VERSION}.1"
VIAddVersionKey "ProductName" "${NOM}"
VIAddVersionKey "FileDescription" "Mise à jour de Rivtek Gestion, démonstration (données conservées)"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Rivtek"
ShowInstDetails show

!include "MUI2.nsh"
!include "${__FILEDIR__}\..\raccourcis.nsh"
!define MUI_ICON "${STAGE}\caisse.ico"
!define MUI_ABORTWARNING
; Image latérale de l'assistant : fond marine uni et symbole du logo (pas l'image NSIS par défaut, tramée).
!define MUI_WELCOMEFINISHPAGE_BITMAP "${__FILEDIR__}\..\assistant.bmp"
!define MUI_WELCOMEPAGE_TITLE "Mettre à jour Rivtek Gestion (démo)"
!define MUI_WELCOMEPAGE_TEXT "Cet assistant met à jour la démonstration déjà installée sur ce poste (Rivtek Gestion, ou « Caisse web » avant son renommage), vers la version : ${LIBELLE}.$\r$\n$\r$\nLes données sont conservées (ventes, articles, clients, espaces). Avant de changer quoi que ce soit, le programme et la base sont sauvegardés : si la mise à jour échoue, l'ancienne version est remise toute seule, et le raccourci « Revenir à la version d'avant la mise à jour » permet d'y revenir plus tard.$\r$\n$\r$\nLe logiciel sera arrêté pendant la mise à jour (une à deux minutes)."
; Rien n'est lancé à la fin (demande GYL 18 déc.) : démarrage seulement par les raccourcis.
!define MUI_FINISHPAGE_TEXT "Rivtek Gestion est à jour. Les données sont conservées.$\r$\n$\r$\nPour démarrer : double-cliquer sur « Rivtek Gestion commerciale » ou « Rivtek Encaissement » sur le bureau. Le logiciel s'ouvre dans sa propre fenêtre."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "French"

Function .onInit
  ; Une démo (Rivtek Gestion ou Caisse web) doit déjà être installée (dossier lu dans le registre, sinon dossier par défaut).
  IfFileExists "$INSTDIR\node\node.exe" ok 0
    MessageBox MB_OK|MB_ICONSTOP "Démonstration de Rivtek Gestion introuvable sur ce poste ($INSTDIR).$\r$\n$\r$\nInstaller d'abord le setup de démonstration : ce patch ne fait que la mettre à jour."
    Abort
  ok:
FunctionEnd

Section "Mise à jour" SecMaj
  SectionIn RO
  ; Nouvelle version décompressée dans un dossier temporaire (effacé à la fin).
  InitPluginsDir
  SetOutPath "$PLUGINSDIR\maj"
  File /r "${STAGE}\*.*"
  SetOutPath "$INSTDIR"
  ; Application de bureau ouverte (poste de caisse) : fermée pour pouvoir la remplacer.
  nsExec::Exec 'taskkill /IM "Rivtek Gestion.exe"'
  Sleep 1500
  nsExec::Exec 'taskkill /F /IM "Rivtek Gestion.exe"'
  DetailPrint "Arrêt, sauvegarde, remplacement et mise à jour des tables…"
  nsExec::ExecToLog '"$INSTDIR\node\node.exe" "$PLUGINSDIR\maj\mise-a-jour.mjs" --appliquer "$PLUGINSDIR\maj" "$INSTDIR"'
  Pop $0
  StrCmp $0 "0" reussi
    MessageBox MB_OK|MB_ICONEXCLAMATION "La mise à jour n'a pas pu se faire (code $0). L'ancienne version a été gardée ou remise : le logiciel fonctionne comme avant.$\r$\n$\r$\nDétail : $LOCALAPPDATA\CaisseWebTest\journaux\mise-a-jour.log"
    Abort "Mise à jour annulée."
  reussi:

  ; Raccourcis refaits sous le nom Rivtek Gestion (anciens « Caisse web » retirés), avec « Revenir à la version d'avant ».
  !insertmacro CreerRaccourcis
  WriteRegStr HKCU "${CLE_DESINST}" "DisplayName" "${NOM}"
  WriteRegStr HKCU "${CLE_DESINST}" "DisplayVersion" "${VERSION} (${LIBELLE})"
  DetailPrint "Mise à jour terminée : ${LIBELLE}."
SectionEnd
