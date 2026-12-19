; Pages « Rôle de ce poste » et « Base de données » du setup (installeur.nsi).
; Le choix est écrit dans <données>\installation.json, repris par le lanceur et l'application au démarrage
; (puis gardé dans config.json). Un setup relancé sur un poste déjà installé propose le rôle actuel.
!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "WordFunc.nsh"

Var RoleChoisi        ; monoposte | serveur | caisse
Var AdresseServeur
Var BaseChoisie       ; integree | externe
Var UrlBase
Var AvecDemo          ; 1 | 0
Var hMono
Var hServeur
Var hCaisse
Var hAdresse
Var hInteg
Var hExterne
Var hUrl
Var hDemo

Function RoleInit
  StrCpy $RoleChoisi "monoposte"
  StrCpy $BaseChoisie "integree"
  StrCpy $AvecDemo "1"
  ReadRegStr $0 HKCU "Software\CaisseWebTest" "Role"
  ${If} $0 != ""
    StrCpy $RoleChoisi $0
  ${EndIf}
  ReadRegStr $0 HKCU "Software\CaisseWebTest" "AdresseServeur"
  StrCpy $AdresseServeur $0
FunctionEnd

Function PageRole
  !insertmacro MUI_HEADER_TEXT "Rôle de ce poste" "Choisir comment ce PC utilise Rivtek Gestion."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateRadioButton} 0 0u 100% 12u "Tout sur ce PC (monoposte) : base, back office et caisse"
  Pop $hMono
  ${NSD_CreateLabel} 12u 13u 95% 10u "Un commerce avec une seule caisse, ou une démonstration."
  Pop $0
  ${NSD_CreateRadioButton} 0 28u 100% 12u "Serveur : base centrale et back office, pour plusieurs caisses"
  Pop $hServeur
  ${NSD_CreateLabel} 12u 41u 95% 10u "Les postes de caisse du magasin se relient à ce PC par le réseau local."
  Pop $0
  ${NSD_CreateRadioButton} 0 56u 100% 12u "Poste de caisse relié à un serveur"
  Pop $hCaisse
  ${NSD_CreateLabel} 12u 69u 95% 10u "Garde une copie locale et continue de vendre sans réseau, puis se synchronise."
  Pop $0
  ${NSD_CreateLabel} 12u 84u 70u 12u "Adresse du serveur :"
  Pop $0
  ${NSD_CreateText} 84u 82u 200u 13u "$AdresseServeur"
  Pop $hAdresse
  ${NSD_SetCueBannerText} $hAdresse "http://192.168.1.10:3210 ou adresse web"
  ${NSD_CreateLabel} 12u 99u 95% 20u "Adresse affichée sur le serveur (icône Rivtek Gestion près de l'horloge), ou adresse de l'installation web."
  Pop $0
  ${If} $RoleChoisi == "serveur"
    ${NSD_Check} $hServeur
  ${ElseIf} $RoleChoisi == "caisse"
    ${NSD_Check} $hCaisse
  ${Else}
    ${NSD_Check} $hMono
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function PageRoleQuitter
  ${NSD_GetState} $hServeur $0
  ${NSD_GetState} $hCaisse $1
  ${NSD_GetText} $hAdresse $AdresseServeur
  ${If} $0 == ${BST_CHECKED}
    StrCpy $RoleChoisi "serveur"
  ${ElseIf} $1 == ${BST_CHECKED}
    StrCpy $RoleChoisi "caisse"
    ${If} $AdresseServeur == ""
      MessageBox MB_OK|MB_ICONEXCLAMATION "Indiquer l'adresse du serveur Rivtek Gestion (par exemple http://192.168.1.10:3210)."
      Abort
    ${EndIf}
  ${Else}
    StrCpy $RoleChoisi "monoposte"
  ${EndIf}
FunctionEnd

Function PageBase
  ; Un poste de caisse n'a pas de base centrale : il utilise celle du serveur (et sa copie locale).
  ${If} $RoleChoisi == "caisse"
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Base de données" "Choisir où Rivtek Gestion range ses données."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateRadioButton} 0 0u 100% 12u "PostgreSQL intégré (recommandé) : installé et géré par Rivtek Gestion"
  Pop $hInteg
  ${NSD_CreateRadioButton} 0 18u 100% 12u "Serveur PostgreSQL déjà installé dans l'entreprise"
  Pop $hExterne
  ${NSD_CreateLabel} 12u 34u 70u 12u "Adresse de la base :"
  Pop $0
  ${NSD_CreateText} 84u 32u 200u 13u "$UrlBase"
  Pop $hUrl
  ${NSD_SetCueBannerText} $hUrl "postgres://utilisateur:motdepasse@serveur:5432/rivtek"
  ${NSD_CreateRadioButton} 0 52u 100% 12u "Microsoft SQL Server (bientôt disponible)"
  Pop $0
  EnableWindow $0 0
  ${NSD_CreateCheckbox} 0 74u 100% 12u "Créer les 3 espaces de démonstration (détail, restauration, services)"
  Pop $hDemo
  ${If} $AvecDemo == "1"
    ${NSD_Check} $hDemo
  ${EndIf}
  ${If} $BaseChoisie == "externe"
    ${NSD_Check} $hExterne
  ${Else}
    ${NSD_Check} $hInteg
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function PageBaseQuitter
  ${NSD_GetState} $hExterne $0
  ${NSD_GetText} $hUrl $UrlBase
  ${NSD_GetState} $hDemo $1
  StrCpy $AvecDemo "0"
  ${If} $1 == ${BST_CHECKED}
    StrCpy $AvecDemo "1"
  ${EndIf}
  ${If} $0 == ${BST_CHECKED}
    StrCpy $BaseChoisie "externe"
    StrCpy $2 $UrlBase 11
    ${If} $2 != "postgres://"
    ${AndIf} $2 != "postgresql:"
      MessageBox MB_OK|MB_ICONEXCLAMATION "Indiquer l'adresse de la base PostgreSQL, sous la forme postgres://utilisateur:motdepasse@serveur:5432/nom_de_la_base"
      Abort
    ${EndIf}
  ${Else}
    StrCpy $BaseChoisie "integree"
  ${EndIf}
FunctionEnd

; Texte JSON : \ et " protégés.
!macro JsonTexte VAR
  ${WordReplace} "${VAR}" "\" "\\" "+" ${VAR}
  ${WordReplace} "${VAR}" '"' '\"' "+" ${VAR}
!macroend

!macro EcrireChoixInstallation
  CreateDirectory "$LOCALAPPDATA\CaisseWebTest"
  StrCpy $3 $AdresseServeur
  !insertmacro JsonTexte $3
  StrCpy $4 $UrlBase
  !insertmacro JsonTexte $4
  StrCpy $5 "true"
  ${If} $AvecDemo == "0"
    StrCpy $5 "false"
  ${EndIf}
  FileOpen $0 "$LOCALAPPDATA\CaisseWebTest\installation.json" w
  FileWrite $0 '{"role":"$RoleChoisi","adresseServeur":"$3","base":"$BaseChoisie","urlBase":"$4","demo":$5}'
  FileClose $0
  WriteRegStr HKCU "Software\CaisseWebTest" "Role" "$RoleChoisi"
  WriteRegStr HKCU "Software\CaisseWebTest" "AdresseServeur" "$AdresseServeur"
!macroend
