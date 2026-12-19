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
Var hWeb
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
  ${NSD_CreateRadioButton} 0 0u 100% 11u "Tout sur ce PC (monoposte) : base, gestion commerciale et encaissement"
  Pop $hMono
  ${NSD_CreateLabel} 12u 11u 95% 9u "Un commerce avec une seule caisse, ou une démonstration."
  Pop $0
  ${NSD_CreateRadioButton} 0 23u 100% 11u "Serveur du magasin : base centrale, pour plusieurs caisses"
  Pop $hServeur
  ${NSD_CreateLabel} 12u 34u 95% 9u "Les postes de caisse se relient à ce PC par le réseau local, en liaison chiffrée."
  Pop $0
  ${NSD_CreateRadioButton} 0 46u 100% 11u "Poste de caisse relié au serveur du magasin"
  Pop $hCaisse
  ${NSD_CreateLabel} 12u 57u 95% 9u "Liaison chiffrée, copie locale : vend sans réseau, puis se synchronise."
  Pop $0
  ${NSD_CreateRadioButton} 0 69u 100% 11u "Version en ligne (web) : ouvre l'adresse internet de Rivtek Gestion"
  Pop $hWeb
  ${NSD_CreateLabel} 12u 80u 95% 9u "Aucune base ni serveur sur ce PC : les données sont sur la version en ligne."
  Pop $0
  ${NSD_CreateLabel} 12u 97u 70u 10u "Adresse :"
  Pop $0
  ${NSD_CreateText} 84u 95u 200u 13u "$AdresseServeur"
  Pop $hAdresse
  ${NSD_CreateLabel} 12u 111u 95% 18u "Caisse : adresse du serveur (ex. 192.168.1.10) et code d'appairage, par clic droit sur l'icône Rivtek du serveur près de l'horloge. Version en ligne : adresse internet reçue (https://…)."
  Pop $0
  ${If} $RoleChoisi == "serveur"
    ${NSD_Check} $hServeur
  ${ElseIf} $RoleChoisi == "caisse"
    ${NSD_Check} $hCaisse
  ${ElseIf} $RoleChoisi == "web"
    ${NSD_Check} $hWeb
  ${Else}
    ${NSD_Check} $hMono
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function PageRoleQuitter
  ${NSD_GetState} $hServeur $0
  ${NSD_GetState} $hCaisse $1
  ${NSD_GetState} $hWeb $2
  ${NSD_GetText} $hAdresse $AdresseServeur
  ${If} $0 == ${BST_CHECKED}
    StrCpy $RoleChoisi "serveur"
  ${ElseIf} $1 == ${BST_CHECKED}
    StrCpy $RoleChoisi "caisse"
    ${If} $AdresseServeur == ""
      MessageBox MB_OK|MB_ICONEXCLAMATION "Indiquer l'adresse du serveur Rivtek Gestion (par exemple 192.168.1.10)."
      Abort
    ${EndIf}
  ${ElseIf} $2 == ${BST_CHECKED}
    StrCpy $RoleChoisi "web"
    StrCpy $3 $AdresseServeur 8
    ${If} $3 != "https://"
      MessageBox MB_OK|MB_ICONEXCLAMATION "Indiquer l'adresse internet de la version en ligne, qui commence par https://"
      Abort
    ${EndIf}
  ${Else}
    StrCpy $RoleChoisi "monoposte"
  ${EndIf}
FunctionEnd

Function PageBase
  ; Poste de caisse ou version en ligne : pas de base sur ce PC.
  ${If} $RoleChoisi == "caisse"
  ${OrIf} $RoleChoisi == "web"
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
  ${NSD_CreateLabel} 84u 47u 200u 10u "Exemple : postgres://utilisateur:motdepasse@serveur:5432/rivtek"
  Pop $0
  ${NSD_CreateRadioButton} 0 60u 100% 12u "Microsoft SQL Server (bientôt disponible)"
  Pop $0
  EnableWindow $0 0
  ${NSD_CreateCheckbox} 0 80u 100% 12u "Créer les 3 espaces de démonstration (détail, restauration, services)"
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

; Serveur : règle du pare-feu Windows posée automatiquement (une seule demande d'autorisation administrateur) :
; seul le relais chiffré des caisses (port 3443, programme node.exe de Rivtek Gestion) est ouvert, sur les réseaux
; privés et de domaine seulement (jamais « public »). La base et l'application restent fermées au réseau.
!define REGLE_PAREFEU "Rivtek Gestion - caisses (liaison chiffrée)"
!macro PareFeuWindows
  ${If} $RoleChoisi == "serveur"
    DetailPrint "Pare-feu Windows : ouverture du port 3443 (réseau privé) pour les caisses…"
    ExecShellWait "runas" "$SYSDIR\cmd.exe" '/c netsh advfirewall firewall delete rule name="${REGLE_PAREFEU}" >nul 2>&1 & netsh advfirewall firewall add rule name="${REGLE_PAREFEU}" dir=in action=allow protocol=TCP localport=3443 profile=private,domain program="$INSTDIR\node\node.exe" enable=yes' SW_HIDE
  ${EndIf}
!macroend
!macro RetirerPareFeuWindows
  ReadRegStr $0 HKCU "Software\CaisseWebTest" "Role"
  ${If} $0 == "serveur"
    ExecShellWait "runas" "$SYSDIR\cmd.exe" '/c netsh advfirewall firewall delete rule name="${REGLE_PAREFEU}"' SW_HIDE
  ${EndIf}
!macroend
