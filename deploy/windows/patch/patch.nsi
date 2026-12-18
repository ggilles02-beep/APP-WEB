; Patch de mise à jour de la caisse web de démonstration (installée par CaisseWeb-Demo-Setup.exe).
; Ne contient que l'application : Node.js, PostgreSQL et les données du poste ne sont pas touchés.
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
  !define SORTIE "Mise-a-jour-demo.exe"
!endif

!define NOM "Caisse web (démonstration) - Version bêta ${VERSION}"
!define MENU "$SMPROGRAMS\Caisse web (démo)"
!define CLE_DESINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\CaisseWebTest"

Name "Mise à jour de la caisse web (démo)"
OutFile "${SORTIE}"
InstallDir "$LOCALAPPDATA\Programs\CaisseWebTest"
InstallDirRegKey HKCU "Software\CaisseWebTest" "Dossier"
BrandingText "Caisse web - mise à jour ${LIBELLE}"
VIProductVersion "${VERSION}.1"
VIAddVersionKey "ProductName" "${NOM}"
VIAddVersionKey "FileDescription" "Mise à jour de la caisse web de démonstration (données conservées)"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Rivtek"
ShowInstDetails show

!include "MUI2.nsh"
!define MUI_ICON "${STAGE}\caisse.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Mettre à jour la caisse web (démo)"
!define MUI_WELCOMEPAGE_TEXT "Cet assistant met à jour la caisse web de démonstration déjà installée sur ce poste, vers la version : ${LIBELLE}.$\r$\n$\r$\nLes données sont conservées (ventes, articles, clients, espaces). Avant de changer quoi que ce soit, le programme et la base sont sauvegardés : si la mise à jour échoue, l'ancienne version est remise toute seule, et le raccourci « Revenir à la version d'avant la mise à jour » permet d'y revenir plus tard.$\r$\n$\r$\nLa caisse web sera arrêtée pendant la mise à jour (une à deux minutes)."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Relancer la caisse web (back office)"
!define MUI_FINISHPAGE_RUN_FUNCTION Lancer
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "French"

Function .onInit
  ; Une caisse web de démo doit déjà être installée (dossier lu dans le registre, sinon dossier par défaut).
  IfFileExists "$INSTDIR\node\node.exe" ok 0
    MessageBox MB_OK|MB_ICONSTOP "Caisse web de démonstration introuvable sur ce poste ($INSTDIR).$\r$\n$\r$\nInstaller d'abord CaisseWeb-Demo-Setup.exe : ce patch ne fait que la mettre à jour."
    Abort
  ok:
FunctionEnd

Function Lancer
  Exec '"$INSTDIR\node\node.exe" "$INSTDIR\lanceur.mjs"'
FunctionEnd

Section "Mise à jour" SecMaj
  SectionIn RO
  ; Nouvelle version décompressée dans un dossier temporaire (effacé à la fin).
  InitPluginsDir
  SetOutPath "$PLUGINSDIR\maj"
  File /r "${STAGE}\*.*"
  SetOutPath "$INSTDIR"
  DetailPrint "Arrêt, sauvegarde, remplacement et mise à jour des tables…"
  nsExec::ExecToLog '"$INSTDIR\node\node.exe" "$PLUGINSDIR\maj\mise-a-jour.mjs" --appliquer "$PLUGINSDIR\maj" "$INSTDIR"'
  Pop $0
  StrCmp $0 "0" reussi
    MessageBox MB_OK|MB_ICONEXCLAMATION "La mise à jour n'a pas pu se faire (code $0). L'ancienne version a été gardée ou remise : la caisse web fonctionne comme avant.$\r$\n$\r$\nDétail : $LOCALAPPDATA\CaisseWebTest\journaux\mise-a-jour.log"
    Abort "Mise à jour annulée."
  reussi:

  CreateDirectory "${MENU}"
  CreateShortCut "${MENU}\Revenir à la version d'avant la mise à jour.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\mise-a-jour.mjs" --revenir' "$INSTDIR\caisse.ico" 0 SW_SHOWNORMAL "" "Remet le programme et la base d'avant la dernière mise à jour"
  WriteRegStr HKCU "${CLE_DESINST}" "DisplayVersion" "${VERSION} (${LIBELLE})"
  DetailPrint "Mise à jour terminée : ${LIBELLE}."
SectionEnd
