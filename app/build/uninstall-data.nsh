; NIDO PC · La página de datos del desinstalador (E12, cura C-3)
;
; Implementa la política de datos al desinstalar firmada en
; la apertura de E12 (variante D con la pregunta y las
; confirmaciones de la C; textos de E12-DATOS-DESINSTALAR.md
; §3-C y §3-D en es/en y su letra pt al mismo nivel):
;   · modelos y voces (ficheros públicos, re-descargables):
;     ofrecidos con su tamaño real, marcados por defecto;
;   · la bóveda y el blob (lo personal e irrecuperable):
;     ofrecidos, desmarcados por defecto, y marcarlos exige
;     la segunda confirmación antes de seguir;
;   · en modo silencioso (/S) rigen los mismos defectos que
;     la página enseña, porque la página no puede correr;
;   · al terminar, el desinstalador dice qué quedó y dónde,
;     con la ruta literal de la carpeta declarada.
; Su alcance es solo la carpeta declarada,
; %LOCALAPPDATA%\NIDO: los respaldos exportados viven donde
; la persona los guardó y este guion nunca apunta a ellos.
;
; Todo el fichero vive bajo BUILD_UNINSTALLER: el
; constructor compila dos pasadas con el mismo guion (la
; del desinstalador, que escribe el desinstalador, y la
; del instalador, que lo incrusta ya hecho). Sin la
; guarda, la pasada del instalador ve código de
; desinstalador sin WriteUninstaller y muere en el aviso
; 6020, que el constructor trata como error.

!ifdef BUILD_UNINSTALLER

!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

; El directorio de activos de voz: E9 lo construyó con el
; nombre "assets" (dirs() de la carcasa: la carpeta assets
; dentro de los datos de la persona), re-cobrado el día de
; crear este fichero contra el asiento de E9.
!define NIDO_VOICE_DIR "assets"

Var NidoDataDir        ; la carpeta declarada
Var NidoDeleteModels   ; "1" = borrar modelos y voces
Var NidoDeleteVault    ; "1" = borrar los datos personales
Var NidoPageSeen       ; "1" = la página corrió (modo asistido)
Var NidoSizeModelsKB   ; tamaño real de modelos y voces, en KB
Var NidoSizeGB         ; el mismo tamaño, en GB, para la página
Var NidoChkModels
Var NidoChkVault

; Los identificadores de idioma: el constructor incluye este
; fichero antes de cargar sus ficheros de idioma, así que los
; nombres LANG_* pueden no existir aún al compilar; se definen
; aquí con su valor de siempre solo si faltan.
!ifndef LANG_ENGLISH
  !define LANG_ENGLISH 1033
!endif
!ifndef LANG_SPANISH
  !define LANG_SPANISH 1034
!endif
!ifndef LANG_PORTUGUESEBR
  !define LANG_PORTUGUESEBR 1046
!endif

; Los textos van ligados por el numero de idioma que el
; constructor carga de verdad (1033 en_US, 3082 es_ES
; «SpanishInternational», 1046 pt_BR): es la forma de sus
; propios mensajes generados. Con el nombre LANG_SPANISH
; (1034, el espanol tradicional) las cadenas en espanol no
; entraban en la tabla del idioma cargado y la pagina
; habria salido en ingles para el usuario en espanol.

LangString NIDO_PAGE_TITLE 1033 "Your data"
LangString NIDO_PAGE_TITLE 3082 "Tus datos"
LangString NIDO_PAGE_TITLE 1046 "Os teus dados"

LangString NIDO_PAGE_INTRO 1033 "NIDO will be uninstalled. Choose what else is deleted from this PC:"
LangString NIDO_PAGE_INTRO 3082 "NIDO se desinstalará. Elige qué más se borra de este PC:"
LangString NIDO_PAGE_INTRO 1046 "O NIDO vai ser desinstalado. Escolhe o que mais é apagado deste PC:"

LangString NIDO_CHK_MODELS 1033 "The downloaded models and voices (about $NidoSizeGB GB). They hold nothing of yours and can be downloaded again."
LangString NIDO_CHK_MODELS 3082 "Los modelos y las voces descargados (ocupan unos $NidoSizeGB GB). No guardan nada tuyo y se pueden volver a descargar."
LangString NIDO_CHK_MODELS 1046 "Os modelos e as vozes transferidos (ocupam cerca de $NidoSizeGB GB). Não guardam nada teu e podes voltar a transferi-los quando quiseres."

LangString NIDO_CHK_VAULT 1033 "My data: conversations, calendar and contacts (all encrypted). There is no copy anywhere else: if they are deleted, they are gone for good, unless you have an exported backup with its key. If you keep them, they can only be opened on this PC, with your Windows account, if you install NIDO again."
LangString NIDO_CHK_VAULT 3082 "Mis datos: conversaciones, agenda y contactos (todo cifrado). No hay copia en ningún otro sitio: si se borran, se pierden para siempre, salvo que tengas un respaldo exportado con su clave. Si los conservas, solo se podrán abrir en este PC, con tu cuenta de Windows, si vuelves a instalar NIDO."
LangString NIDO_CHK_VAULT 1046 "Os meus dados: conversas, agenda e contactos (tudo cifrado). Não há cópia em mais lado nenhum: se forem apagados, perdem-se para sempre, a menos que tenhas uma cópia de segurança exportada com a sua chave. Se os mantiveres, só poderão ser abertos neste PC, com a tua conta do Windows, se voltares a instalar o NIDO."

LangString NIDO_PAGE_FOOT 1033 "Anything you leave unchecked stays in NIDO's data folder, and the uninstaller will tell you where it is when it finishes."
LangString NIDO_PAGE_FOOT 3082 "Lo que no marques se queda en la carpeta de datos de NIDO, y la desinstalación te dirá dónde está al terminar."
LangString NIDO_PAGE_FOOT 1046 "O que não marcares fica na pasta de dados do NIDO, e no fim a desinstalação diz-te onde ela está."

LangString NIDO_CONFIRM_VAULT 1033 "This cannot be undone. Before deleting: if you want a backup, cancel, open NIDO, export the backup and keep its key outside this PC. Delete all your NIDO data on this PC now?"
LangString NIDO_CONFIRM_VAULT 3082 "Es definitivo. Antes de borrar: si quieres un respaldo, cancela, abre NIDO, exporta el respaldo y guarda su clave fuera de este PC. ¿Borrar ahora todos tus datos de NIDO en este PC?"
LangString NIDO_CONFIRM_VAULT 1046 "É definitivo. Antes de apagar: se quiseres guardar uma cópia de segurança, cancela, abre o NIDO, exporta a cópia e guarda a chave fora deste PC. Apagar agora todos os teus dados do NIDO neste PC?"

LangString NIDO_DONE_HEAD 1033 "NIDO has been uninstalled."
LangString NIDO_DONE_HEAD 3082 "NIDO se ha desinstalado."
LangString NIDO_DONE_HEAD 1046 "O NIDO foi desinstalado."

LangString NIDO_DONE_MODELS_DEL 1033 "The downloaded models and voices were deleted."
LangString NIDO_DONE_MODELS_DEL 3082 "Los modelos y las voces descargados se han borrado."
LangString NIDO_DONE_MODELS_DEL 1046 "Os modelos e as vozes transferidos foram apagados."

LangString NIDO_DONE_MODELS_KEEP 1033 "The downloaded models and voices stay in the data folder."
LangString NIDO_DONE_MODELS_KEEP 3082 "Los modelos y las voces descargados se quedan en la carpeta de datos."
LangString NIDO_DONE_MODELS_KEEP 1046 "Os modelos e as vozes transferidos ficam na pasta de dados."

LangString NIDO_DONE_VAULT_DEL 1033 "Your data was deleted from this PC."
LangString NIDO_DONE_VAULT_DEL 3082 "Tus datos se han borrado de este PC."
LangString NIDO_DONE_VAULT_DEL 1046 "Os teus dados foram apagados deste PC."

LangString NIDO_DONE_VAULT_KEEP 1033 "Your data stays, encrypted, in this folder: $NidoDataDir. It can only be opened on this PC, with your Windows account, if you install NIDO again."
LangString NIDO_DONE_VAULT_KEEP 3082 "Tus datos se quedan, cifrados, en esta carpeta: $NidoDataDir. Solo se podrán abrir en este PC, con tu cuenta de Windows, si vuelves a instalar NIDO."
LangString NIDO_DONE_VAULT_KEEP 1046 "Os teus dados ficam, cifrados, nesta pasta: $NidoDataDir. Só poderão ser abertos neste PC, com a tua conta do Windows, se voltares a instalar o NIDO."

LangString NIDO_DONE_BACKUPS 1033 "The backups you exported are where you saved them: uninstalling never touches them."
LangString NIDO_DONE_BACKUPS 3082 "Los respaldos que exportaste están donde los guardaste: la desinstalación no los toca nunca."
LangString NIDO_DONE_BACKUPS 1046 "As cópias de segurança que exportaste estão onde as guardaste: a desinstalação nunca lhes toca."

; Los defectos de la política nacen aquí, en el init del
; desinstalador, que corre también en modo silencioso:
; por eso el /S rige los defectos sin que la página corra.
!macro customUnInit
  StrCpy $NidoDataDir "$LOCALAPPDATA\NIDO"
  StrCpy $NidoDeleteModels "1"
  StrCpy $NidoDeleteVault "0"
  StrCpy $NidoPageSeen "0"
  StrCpy $NidoSizeModelsKB "0"
  ${If} ${FileExists} "$NidoDataDir\models\*.*"
    ${GetSize} "$NidoDataDir\models" "/S=0K" $NidoSizeModelsKB $1 $2
  ${EndIf}
  ${If} ${FileExists} "$NidoDataDir\${NIDO_VOICE_DIR}\*.*"
    ${GetSize} "$NidoDataDir\${NIDO_VOICE_DIR}" "/S=0K" $0 $1 $2
    IntOp $NidoSizeModelsKB $NidoSizeModelsKB + $0
  ${EndIf}
  IntOp $NidoSizeGB $NidoSizeModelsKB / 1048576
!macroend

UninstPage custom un.NidoDataPage un.NidoDataPageLeave

; Las dos funciones de la pagina se definen dentro de
; customHeader: el constructor incluye este fichero
; antes que su plantilla, y expandirlas ahi las compila
; cuando MUI y nsDialogs ya existen (la orden UninstPage
; de arriba las nombra y NSIS las resuelve al cerrar el
; guion). En su sitio original, el comando nsDialogs::
; Create chocaba con el registro tardio del mismo
; plugin y la compilacion moria en la pagina de
; bienvenida del desinstalador.
!macro customHeader
Function un.NidoDataPage
  ; Sin carpeta de datos no hay nada que decidir: la
  ; página se salta entera y los defectos quedan sin
  ; objeto (los borrados de la macro son no-ops seguros).
  ${IfNot} ${FileExists} "$NidoDataDir\*.*"
    Abort
  ${EndIf}
  StrCpy $NidoPageSeen "1"
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ; El título de la cabecera de la página, en la letra de
  ; MUI_HEADER_TEXT de MUI2: sus variables son los controles
  ; 1037 y 1038 de $HWNDPARENT (así los rellena su Interface)
  ; y el cuerpo son dos SendMessage. El constructor incluye
  ; este fichero antes de que MUI exista, así que ni la
  ; macro ni sus variables están todavía; va su letra.
  GetDlgItem $0 $HWNDPARENT 1037
  SendMessage $0 ${WM_SETTEXT} 0 "STR:$(NIDO_PAGE_TITLE)"
  GetDlgItem $0 $HWNDPARENT 1038
  SendMessage $0 ${WM_SETTEXT} 0 "STR:"
  ${NSD_CreateLabel} 0 0 100% 24u $(NIDO_PAGE_INTRO)
  Pop $0
  ${NSD_CreateCheckbox} 0 28u 100% 36u $(NIDO_CHK_MODELS)
  Pop $NidoChkModels
  ${If} $NidoDeleteModels == "1"
    ${NSD_Check} $NidoChkModels
  ${EndIf}
  ${NSD_CreateCheckbox} 0 68u 100% 52u $(NIDO_CHK_VAULT)
  Pop $NidoChkVault
  ${If} $NidoDeleteVault == "1"
    ${NSD_Check} $NidoChkVault
  ${EndIf}
  ${NSD_CreateLabel} 0 124u 100% 24u $(NIDO_PAGE_FOOT)
  Pop $0
  nsDialogs::Show
FunctionEnd

Function un.NidoDataPageLeave
  ${NSD_GetState} $NidoChkModels $NidoDeleteModels
  ${NSD_GetState} $NidoChkVault $NidoDeleteVault
  ; La segunda confirmación de la política: marcar la
  ; bóveda no basta; hay que confirmarlo sabiendo que no
  ; hay copia y que el respaldo se exporta desde la app.
  ; Cancelar devuelve a la página, no desinstala.
  ${If} $NidoDeleteVault == "1"
    MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONEXCLAMATION \
      $(NIDO_CONFIRM_VAULT) /SD IDNO IDYES +2
    Abort
  ${EndIf}
FunctionEnd

; El borrado, en la sección de desinstalación, contra la
; carpeta declarada y ningún otro sitio. El programa y
; sus registros los borra el desinstalador por su vía; el
; registro del protocolo se retira también aquí, en
; expreso, como la orden de la etapa manda a esta cura.
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\nido"
  ${If} $NidoDeleteModels == "1"
    RMDir /r "$NidoDataDir\models"
    RMDir /r "$NidoDataDir\${NIDO_VOICE_DIR}"
  ${EndIf}
  ${If} $NidoDeleteVault == "1"
    RMDir /r "$NidoDataDir\vault"
    RMDir /r "$NidoDataDir\knowledge"
    RMDir /r "$NidoDataDir\store"
    Delete "$NidoDataDir\nido-prefs.json"
    Delete "$NidoDataDir\window-state.json"
    ; Si no quedó nada, la carpeta declarada se va
    ; también; si quedó algo (los modelos conservados),
    ; se queda, y el mensaje final lo dice.
    RMDir "$NidoDataDir"
  ${EndIf}
  ; El mensaje final de la política (punto 6): qué quedó
  ; y dónde, con la ruta literal. Solo en modo asistido.
  ${IfNot} ${Silent}
    StrCpy $0 $(NIDO_DONE_HEAD)
    ${If} $NidoDeleteModels == "1"
      StrCpy $0 "$0 $(NIDO_DONE_MODELS_DEL)"
    ${Else}
      StrCpy $0 "$0 $(NIDO_DONE_MODELS_KEEP)"
    ${EndIf}
    ${If} $NidoDeleteVault == "1"
      StrCpy $0 "$0 $(NIDO_DONE_VAULT_DEL)"
    ${Else}
      StrCpy $0 "$0 $(NIDO_DONE_VAULT_KEEP)"
    ${EndIf}
    StrCpy $0 "$0 $(NIDO_DONE_BACKUPS)"
    MessageBox MB_OK|MB_ICONINFORMATION $0
  ${EndIf}
!macroend

!endif ; BUILD_UNINSTALLER
