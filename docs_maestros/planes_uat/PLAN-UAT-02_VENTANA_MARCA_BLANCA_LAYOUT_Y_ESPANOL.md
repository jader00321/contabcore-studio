# PLAN-UAT-02: Ventana Nativa, Marca Blanca Global, Layout Fijo y Español Contable

## (a) Metadatos y Estado Vivo

| Campo | Valor |
| --- | --- |
| Documento | `docs_maestros/planes_uat/PLAN-UAT-02_VENTANA_MARCA_BLANCA_LAYOUT_Y_ESPANOL.md` |
| Alcance | Ventana profesional Electron + ícono propio (`$0/mes`), propagación completa de tokens `--cc-brand-*`, layout fijo `h-screen` con `SidebarNav` anclado y tooltips en modo colapsado, y barrido integral de español (`á, é, í, ó, ú, ñ`) sin jerga de desarrollador |
| Línea Base Git | Rama `develop`, commit certificado `bec5fa5` (`49 / 49` suites y `146 / 146` pruebas Vitest en verde tras `PLAN-UAT-01`) |
| Estado del Plan | `EN_EJECUCION` — `UAT-02A COMPLETADO`, `UAT-02B PENDIENTE` |
| División Recomendada | **2 sub-lotes (`UAT-02A` + `UAT-02B`)** por volumen real auditado (66 archivos con `blue-*`, 8 archivos de ventana/build/ícono/layout y 92 archivos de texto/glosario + pruebas) |
| `UAT-02A` | `COMPLETADO` — Ventana Electron, Ícono `.ico`/`.png`, Sistema CSS `--cc-brand-*` (164 ocurrencias `blue-*`) y Layout Fijo `SidebarNav` |
| `UAT-02B` | `PENDIENTE` — Ortografía en Español (`á, é, í, ó, ú, ñ`), Glosario Contable Peruano (eliminación de jerga técnica) y Actualización de Pruebas UI |

> Nota de inspección de árbol de trabajo en línea base `bec5fa5`: `git status --short` registró 4 archivos pre-modificados por formato antes de iniciar este documento (`apps/desktop/src/renderer/App.tsx`, `apps/desktop/src/renderer/features/shell/AppShellCoordinator.tsx`, `apps/desktop/src/renderer/hooks/useAuthSessionStore.ts`, `apps/desktop/src/renderer/services/desktop-bridge.ts`). En este turno de análisis no se tocó código fuente ni pruebas.

### Justificación de División (`UAT-02A` vs `UAT-02B`)

La inspección forense confirma un volumen alto y claramente separable por riesgo técnico:

1. **`UAT-02A` (Infraestructura Visual, Empaquetado y Layout):** interviene el proceso principal de Electron (`index.ts`), `electron-builder.yml`, `electron.vite.config.ts`, la generación de activos binarios (`build/icon.ico`, `build/icon.png`), el sistema CSS de Marca Blanca (`tokens.css`, `index.css`, `brand-theme.ts` y 66 componentes con `blue-*`), y la contención `h-screen` de `AppShellCoordinator` / `SidebarNav`. Permite certificar empaquetado dual (`dist:pilot` y `dist:commercial`) con ícono incrustado via `resedit` antes de tocar textos.
2. **`UAT-02B` (Lenguaje, Glosario Contable y Pruebas UI):** realiza el barrido sistemático en 92 archivos con faltas de tilde/`ñ` o jerga interna expuesta (`PILOT_OPEN`, `WebContentsView`, `studio_settings`, `paired_devices`, `SERVER_MAIN`, `ESCALADO_JEFE`, `EN_TRAMITE`, `VMK`, `Windows DPAPI`, `SUPERADMIN`) y actualiza de forma controlada las aserciones de texto en `tests/renderer/**/*.test.tsx` sin debilitar cobertura ni alterar `data-testid` o contratos de API.

### Límites Estrictos del Alcance

#### Incluido en `PLAN-UAT-02`
1. Ocultar barra de menú nativa en Electron (`Menu.setApplicationMenu(null)`, `autoHideMenuBar: true`) manteniendo atajos operativos (`Ctrl+K`, `Ctrl+L`, `Ctrl+B`, `Ctrl+Shift+R`, `Ctrl+1..9`) en `before-input-event` y bloqueando `F12`, `Ctrl+Shift+I`, `Ctrl+R` y `F5` en producción empaquetada.
2. Diseñar y generar ícono propio de ContabCore Studio (`build/icon.svg`, `build/icon.png` `256x256` y `build/icon.ico` multi-resolución) a costo `$0/mes` sin servicios externos; aplicarlo en `BrowserWindow` y en `electron-builder.yml` cambiando `signAndEditExecutable: false` por `signExecutable: false`.
3. Propagar `--cc-brand-primary` y tokens derivados (`--cc-brand-primary-hover`, `--cc-brand-soft`, `--cc-brand-soft-hover`, `--cc-brand-border`, `--cc-brand-text`, `--cc-brand-ring`) en toda la interfaz, reemplazando las 164 líneas con clases `blue-*` en 66 archivos de `apps/desktop/src/renderer/`.
4. Bloquear el Shell a `h-screen` sin scroll del documento, fijando `TopBar`, manteniendo `<main>` con scroll independiente y dejando `Colapsar (Ctrl+B)` siempre visible en el pie de `SidebarNav`, con `title` y `aria-label` descriptivos al colapsar.
5. Corregir sistemáticamente tildes y `ñ` en textos visibles y sustituir la jerga técnica interna por español contable peruano natural, actualizando únicamente las pruebas afectadas.

#### Excluido de `PLAN-UAT-02` (Reservado para `PLAN-UAT-03..05` e Inmutabilidad)
- Botón de ojo animado en contraseñas, confirmación de contraseña, limpieza en vivo de alertas en Onboarding, selector nativo de carpetas, Drag & Drop en Importador y modal de alta manual de clientes (`PLAN-UAT-03`).
- Rediseño de la matriz/selectores de roles y permisos en español o ficha de detalle/edición de usuarios (`PLAN-UAT-04`): en `UsersPermissionsPanel.tsx` solo se corrige ortografía y jerga de títulos/subtítulos en `UAT-02B`, sin rediseñar selectores `SECRET_SCOPES`, `OFFLINE_CACHE_POLICIES` ni el flujo CRUD de usuarios.
- Rediseño de formularios/filtros de Campañas, Centro Jerárquico (`datetime-local`), autodetección visual USB, selectores de Logo/Updates o rediseño de filtros de Auditoría (`PLAN-UAT-05`).
- **Inmutabilidad:** prohibido modificar `docs_maestros/01..06`, `001_init.sql` y `002_commercial_branding.sql`.

---

## (b) Inventario Forense Real

### 1. Ventana Nativa Electron, Atajos, Ícono y Firma (`electron-builder`)

| Archivo / Módulo | Hallazgo Exacto Verificado en Disco | Impacto en Producción |
| --- | --- | --- |
| `apps/desktop/src/main/index.ts` (`L40-85`, `L185`) | `createMainWindow()` instancia `BrowserWindow` sin `icon`, sin `autoHideMenuBar: true`, sin `Menu.setApplicationMenu(null)` y sin listener `before-input-event` en `win.webContents`. | Aparece barra nativa `File \| Edit \| View \| Window \| Help`, ícono genérico de Electron en ventana/barra de tareas y atajos de recarga/DevTools desprotegidos en ventana principal. |
| `apps/desktop/src/main/windows/portal-policy.ts` (`L93-107`) | Ya existe `mapBeforeInputShortcut()` para `OMNI_SEARCH` (`Ctrl+K`), `PIN_LOCK` (`Ctrl+L`), `TOGGLE_SIDEBAR` (`Ctrl+B`), `REINJECT_CREDENTIALS` (`Ctrl+Shift+R`), `SWITCH_TAB_1..9` y `CLOSE_OVERLAY` (`Esc`). | Solo se conecta dentro de `PortalViewManager` (`portal-view-manager.ts:205-211`) sobre vistas hijas, no sobre `mainWindow`. |
| `electron-builder.yml` (`L1-48`) | Línea 40 declara `signAndEditExecutable: false`. No existe carpeta `build/` ni `build/icon.ico`, ni propiedades `win.icon`, `nsis.installerIcon`, `nsis.uninstallerIcon`. | `WinPackager.signApp()` (`node_modules/app-builder-lib/out/winPackager.js:240-243`) aborta `signAndEditResources` antes de invocar `resEdit.editWindowsResources()`, dejando el `.exe` con el ícono genérico de Electron. |
| `node_modules/app-builder-lib/out/winPackager.js` (`L112-115, L196-197, L240-255`) | Con `signExecutable: false` (y sin `signAndEditExecutable: false`), `WinPackager` ejecuta `editWindowsResources()` (aplica `.ico` y metadatos `ProductName`/`FileDescription`/versión) y luego retorna `false` en `signIf()` omitiendo el certificado Authenticode. | Permite incrustar ícono y metadatos reales en `ContabCore Studio.exe` y en el instalador NSIS a `$0/mes` sin certificado EV. |
| `node_modules/app-builder-lib/out/util/iconConverter.js` (`L190-203`) | Si existe `build/icon.ico` con cabecera válida y tamaño máximo `>= 256x256`, `doConvertIcon()` lo usa directo sin herramientas externas de conversión. | Evita fallos `ERR_ICON_TOO_SMALL` o descargas externas durante `dist:pilot` y `dist:commercial`. |
| `tests/build/package-hygiene.test.ts` (`L52`) | La prueba afirma literalmente `expect(ymlContent).toContain('signAndEditExecutable: false')`. | Cambiar a `signExecutable: false` exige actualizar esa aserción exacta en `package-hygiene.test.ts:52`. |

### 2. Propagación Incompleta de Marca Blanca (`--cc-brand-primary` y clases `blue-*`)

1. **Origen CSS incompleto:** `apps/desktop/src/renderer/styles/tokens.css` (`L12-14`) define `--cc-brand-primary: #1e40af`, `--cc-brand-primary-hover: #1d4ed8` y `--cc-brand-soft: #eff6ff` de forma estática. Al cambiar el acento en `App.tsx:74`, `LoginScreen.tsx:44`, `BrandAccentSelector.tsx:32,38`, `OnboardingWizardCoordinator.tsx:55` y `useWorkspaceLoader.ts:171`, solo se actualiza `--cc-brand-primary`; hover, fondos suaves, bordes y anillos quedan en azul estático.
2. **Censo exacto de clases `blue-*` en `apps/desktop/src/renderer/`:** **164 líneas distribuidas en 66 archivos** (0 referencias a `blue-*` en `tests/`):

| Submódulo | Cantidad de Archivos / Líneas `blue-*` | Archivos y Líneas Exactas |
| --- | --- | --- |
| `admin/` | 7 archivos / 19 líneas | `AdminCenterCoordinator.tsx` (`L209`), `PairingAndDevicesPanel.tsx` (`L67,97,100,101,105`), `ServerOneClickCard.tsx` (`L42,65,101`), `TripleBackupPanel.tsx` (`L101,121,193,227`), `UpdatesAndPortalsPanel.tsx` (`L97,171`), `UsersPermissionsPanel.tsx` (`L100,176`), `WhiteLabelSettingsForm.tsx` (`L116,179`) |
| `auth/` | 1 archivo / 1 línea | `LoginScreen.tsx` (`L16` `focus:border-blue-600`) |
| `board-0-9/` | 6 archivos / 19 líneas | `BoardFiltersBar.tsx` (`L66,73,99,118,123,143`), `ClientRowActions.tsx` (`L87,140,165`), `CollisionWarningDialog.tsx` (`L87`), `DailyBoardCoordinator.tsx` (`L262`), `DigitGroupedList.tsx` (`L75,122`), `DynamicClientsTable.tsx` (`L94,96,107,112,161,196`) |
| `campaigns/` | 7 archivos / 12 líneas | `CampaignSelectorHeader.tsx` (`L66,95,134,141`), `CampaignsBoardCoordinator.tsx` (`L132`), `ClientCampaignMatrix.tsx` (`L176`), `CreateCampaignModal.tsx` (`L102`), `LinkEvidencePopover.tsx` (`L104,117`), `ScheduleCsvPanel.tsx` (`L68`), `SunatScheduleEditorModal.tsx` (`L76,224`) |
| `clients/` | 6 archivos / 10 líneas | `ClientDrawer360Coordinator.tsx` (`L188`), `ClientHeaderControls.tsx` (`L62,103,175`), `LifecycleModal.tsx` (`L128`), `TabNotesTimeline.tsx` (`L45,79`), `TabObligationsEvidences.tsx` (`L154`), `TabTaxSummary.tsx` (`L145,170`) |
| `diagnostics/` | 4 archivos / 10 líneas | `AuditChainViewer.tsx` (`L75,198`), `DiagnosticsCoordinator.tsx` (`L202,216`), `SqliteMaintenanceConsole.tsx` (`L59,161,163,171`), `TechSupportLoginGate.tsx` (`L59,72`) |
| `hierarchy/` | 8 archivos / 19 líneas | `BossExecutiveDashboard.tsx` (`L76,88,169`), `BulkPortfolioAssignModal.tsx` (`L84,134,219`), `EmitDirectOrderModal.tsx` (`L67,188`), `FindingsTriageSplitView.tsx` (`L98`), `HierarchyHubCoordinator.tsx` (`L61,75,89,103,120`), `TempPassApprovalQueue.tsx` (`L52,123`), `WorkerFindingsAndPassesPanel.tsx` (`L136`), `WorkerOrdersAndFindingsView.tsx` (`L64,115`) |
| `importer/` | 8 archivos / 26 líneas | `DuplicateConsoleSideBySide.tsx` (`L121,151,195,210`), `ImportWizardCoordinator.tsx` (`L49,226,287`), `MissingRucAndDniTray.tsx` (`L96`), `Step1SheetsHeaders.tsx` (`L91,157,183,210`), `Step2ColorsDividers.tsx` (`L60,72,202`), `Step3ColumnsTemplates.tsx` (`L30,33,73,118`), `Step4DryRunSummary.tsx` (`L47,89,97,122,124`), `XlsConversionNotice.tsx` (`L59,100`) |
| `onboarding/` | 5 archivos / 16 líneas | `ClientPairingSteps.tsx` (`L111,198`), `OnboardingWizardCoordinator.tsx` (`L88,157,224`), `RecoveryKeyCeremonyStep.tsx` (`L128,142,153`), `RoleSelectStep.tsx` (`L27,48,79`), `ServerSetupSteps.tsx` (`L130,133,192,211,241`) |
| `portals/` | 6 archivos / 13 líneas | `CompanyTabsBar.tsx` (`L43,86`), `DualPortalSelector16.tsx` (`L28`), `MultiSessionCoordinator.tsx` (`L237,314,359`), `PortalContextBanner.tsx` (`L36`), `PortalToolsRail.tsx` (`L157,158,203,248`), `PortalViewportAnchor.tsx` (`L65,81`) |
| `shell/` | 5 archivos / 14 líneas | `NotificationPopover.tsx` (`L96,115,117,118,123,131,160`), `OmniSearchModal.tsx` (`L152,159`), `PinLockScreen.tsx` (`L105,120`), `SidebarNav.tsx` (`L45`), `TopBar.tsx` (`L30,163`) |
| `vault/` | 3 archivos / 5 líneas | `BlindActionRow.tsx` (`L73`), `MemorySecretRevealRow.tsx` (`L125,129,176`), `TempPassRequestModal.tsx` (`L202`) |

Nota importante de accesibilidad daltónica: `SemaphoreBadge.tsx` y `TabObligationsEvidences.tsx` usan colores semánticos fijos para los 6 estados tributarios (`#15803D`, `#475569`, `#0369A1`/`bg-sky-100`, `#B45309`, `#C2410C`, `#B91C1C`) y NO deben reemplazarse por el color de Marca Blanca.

### 3. Causa Exacta de Desaparición de `Colapsar (Ctrl+B)` y Tooltips Colapsados

1. **`AppShellCoordinator.tsx` (`L179`):** `shell-root-container` usa `className="flex h-screen flex-col overflow-x-hidden bg-slate-50 text-slate-900"`. En CSS, declarar `overflow-x: hidden` dejando `overflow-y` implícito fuerza `overflow-y: auto` en el contenedor raíz del Shell, permitiendo que el contenido de rutas altas desplace verticalmente al bloque completo incluyendo el `<aside>`.
2. **`AppShellCoordinator.tsx` (`L226`):** El contenedor fila `<div className="flex min-h-0 flex-1">` carece de `overflow-hidden`.
3. **`AppShellCoordinator.tsx` (`L235-236`):** `<main className="flex min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-4">` carece de `min-h-0` y su cabecera superior carece de `shrink-0`.
4. **`TopBar.tsx` (`L76`) y `ContingencyReadOnlyBanner.tsx` (`L34`):** Ninguno tiene `shrink-0` dentro del contenedor flex vertical del Shell.
5. **`SidebarNav.tsx` (`L25-74`):** `<aside>` carece de `h-full min-h-0 overflow-hidden`; `<nav>` (`L31`) carece de `min-h-0 flex-1 overflow-y-auto` (por lo que en pantallas bajas no tiene scroll interno propio); y el contenedor inferior de `Colapsar (Ctrl+B)` (`L56`) carece de `shrink-0`. Además, el botón de colapsar (`L57-63`) **no tiene atributo `title`**, y los ítems colapsados (`L36-41`) solo exponen `title={item.label}` sin `aria-label` ni descripción del módulo.
6. **Guardia de prueba existente:** `tests/renderer/responsive-anti-overflow.test.tsx:106` exige literalmente `expect(shellRoot).toHaveClass('overflow-x-hidden')`. Por ello `shell-root-container` debe usar `overflow-x-hidden overflow-y-hidden` (equivalente CSS exacto a `overflow: hidden` manteniendo compatibilidad total con la clase esperada).

### 4. Censo de Textos Sin Tildes/`ñ`, Jerga Técnica y Pruebas UI Impactadas

El escaneo AST completo sobre los 111 archivos de `apps/desktop/src/renderer/` y `packages/shared/src/contracts/portability.ts` detectó **92 archivos** con palabras sin tilde/`ñ` o términos técnicos internos expuestos al usuario final.

#### Principales grupos de faltas ortográficas detectadas
- **Omiten `ñ`:** `Campanas` (`role-navigation.ts:40`, `CampaignSelectorHeader.tsx:67,98`, `CampaignsBoardCoordinator.tsx`, `CreateCampaignModal.tsx`, `TabObligationsEvidences.tsx`, `operations-bridge.ts`), `Pestanas` (`role-navigation.ts:34`, `CompanyTabsBar.tsx:29,59,69`, `Step1SheetsHeaders.tsx:28,85`), `Contrasena` (`LoginScreen.tsx:154,172`, `ServerSetupSteps.tsx:86,223`, `PinLockScreen.tsx:46,49,88,104`, `UsersPermissionsPanel.tsx:83`), `Tamano` (`SqliteMaintenanceConsole.tsx:59`), `Ano` (`SunatScheduleEditorModal.tsx:83`), `Borgona Juridico` / `Borgona` (`ServerSetupSteps.tsx:14`, `portability.ts:16`).
- **Omiten tildes:** `Semaforo`, `Configuracion`, `Razon Social`, `Modulo 11`, `Auditoria`, `Administracion`, `Ordenes`, `Tramite`, `Digito`, `Sesion`, `Boveda`, `Autenticacion`, `Indigo`, `Carbon`, `Petroleo`, `Jerarquico`, `Diagnostico`, `Criptografico`, `Bitacora`, `Codigo`, `Valido/Invalido`, `Actualizacion`, `Restauracion`, `Operacion`, `Verificacion`, `Recuperacion`, `Detencion`, `Conexion`, `Estacion`, `Rapido`, `Unico`, `Ultimo`, `Critico`, `Atomico`, `Etico`, `Politica`, `Linea`, `Area`, `Pagina`, `Telefono`, `Regimen`, `Minimo`, `Limite`, `Numero`, `Periodo`, `Evaluacion`, `Seleccion`, `Navegacion`, `Desbloqueo`.

#### Jerga interna expuesta y ubicación exacta

| Término Técnico Expuesto | Ubicación Exacta en `renderer/` / `shared/` |
| --- | --- |
| `PILOT_OPEN` (`PILOT_OPEN (PILOT_OPEN)`) | `LicenseManagementCard.tsx:49,50,112,116`, `OnboardingWizardCoordinator.tsx:99`, `DailyBoardCoordinator.tsx:250` |
| `WebContentsView` / `OverlayOcclusionGuard` | `role-navigation.ts:34`, `MultiSessionCoordinator.tsx:229`, `PinLockScreen.tsx:81`, `PortalViewportAnchor.tsx:76,91` |
| `(studio_settings)`, `(paired_devices)`, `audit_logs`, `prev_hash -> entry_hash`, `append-only`, `vault_entries` | `WhiteLabelSettingsForm.tsx:118`, `PairingAndDevicesPanel.tsx:114`, `AuditChainViewer.tsx:47,51,112`, `diagnostics-bridge.ts:84` |
| `SERVER_MAIN`, `CLIENT_LAN`, `CLIENT_REMOTE`, `CLIENT_HYBRID_BOSS`, `TLS Pinning` | `LoginScreen.tsx:102`, `ServerOneClickCard.tsx:35,46,113`, `ClientPairingSteps.tsx:71,188`, `RoleSelectStep.tsx:70` |
| `ESCALADO_JEFE`, `EN_TRAMITE`, `RENTA_4TA` | `BossExecutiveDashboard.tsx:63,90,115,181`, `MissingRucAndDniTray.tsx:50,106`, `Step1SheetsHeaders.tsx:28`, `Step2ColorsDividers.tsx:27`, `ClientHeaderControls.tsx:24-30` |
| `VMK`, `Windows DPAPI`, `Recovery Key` | `RecoveryKeyCeremonyStep.tsx:72,74,130,134`, `ServerSetupSteps.tsx:244`, `OnboardingWizardCoordinator.tsx:209`, `RestoreCcbakModal.tsx:47` |
| `SUPERADMIN`, `OPERATIONAL_ADMIN`, `TECH_SUPPORT`, `PRE_IMPORT`, `PRE_RESTORE`, `Dry-Run`, `EADDRINUSE` | `AppShellCoordinator.tsx:242,254`, `ServerSetupSteps.tsx:134,232`, `AdminCenterCoordinator.tsx:143`, `ImportWizardCoordinator.tsx:46,99,186,260,391`, `Step4DryRunSummary.tsx:70,126,149`, `RestoreCcbakModal.tsx:63`, `CampaignsBoardCoordinator.tsx:66`, `HierarchyHubCoordinator.tsx:39`, `LifecycleModal.tsx:82`, `LoginScreen.tsx:118`, `DiagnosticsCoordinator.tsx:176`, `TechSupportLoginGate.tsx:38,41,71` |

#### Aserciones de pruebas `tests/` impactadas (cruce verificado)

| Archivo de Prueba y Línea | Aserción Actual | Acción en `PLAN-UAT-02` |
| --- | --- | --- |
| `tests/build/package-hygiene.test.ts:52` | `expect(ymlContent).toContain('signAndEditExecutable: false')` | Actualizar en `UAT-02A` a `signExecutable: false` y verificar exclusión de `signAndEditExecutable: false`. |
| `tests/renderer/responsive-anti-overflow.test.tsx:106` | `expect(shellRoot).toHaveClass('overflow-x-hidden')` | Mantener `overflow-x-hidden` junto a `overflow-y-hidden` en `AppShellCoordinator.tsx` y sumar aserción de visibilidad de `sidebar-toggle-btn` y `title`/`aria-label`. |
| `tests/renderer/commercial-branding-license-ui.test.tsx:117` | `expect(screen.getByTestId('license-management-card')).toHaveTextContent('FUNDADOR (ACTIVE)')` | Actualizar en `UAT-02B` al texto amigable equivalente (`Plan Fundador (Activa)`) y validar en `UAT-02A` que `--cc-brand-*` derivados se actualizan en `documentElement.style`. |
| `tests/renderer/webcontents-zorder-guard.test.tsx:204` | `expect(screen.getByText(/Modulo 11 SUNAT/i)).toBeInTheDocument()` | Actualizar en `UAT-02B` a `/Módulo 11 SUNAT/i`. |
| `tests/renderer/notification-popover.test.tsx:146` | `expect(screen.getByText('Actualizacion LAN v0.2.0 disponible')).toBeInTheDocument()` | Actualizar en `UAT-02B` a `'Actualización LAN v0.2.0 disponible'`. |
| `tests/renderer/importer-duplicates-ui.test.tsx:374` | `expect(screen.getByTestId('importer-pre-import-notice')).toHaveTextContent('PRE_IMPORT')` | Actualizar en `UAT-02B` para verificar `'Respaldo Preventivo'` en el aviso de importación. |
| `tests/renderer/board-and-multisession.test.tsx:363` | `screen.getByText(/Vista de portal pausada temporalmente mientras completa la accion/i)` | Actualizar en `UAT-02B` a `/Vista de portal pausada temporalmente mientras completa la acción/i`. |
| `tests/renderer/runtime-hydration-ui.test.tsx:165` | `toHaveTextContent(/EADDRINUSE/)` | Mantener renderizado de `bootstrap.serverError` cuando exista (sin perder diagnóstico), limpiando únicamente la cabecera fija de `LoginScreen.tsx:118` y `AppShellCoordinator.tsx:254`. |

---

## (c) Diseño Técnico

### 1. Ventana Electron Hardened, Atajos e Ícono Propio (`$0/mes`)

```mermaid
flowchart LR
    Gen["scripts/generate-icon.mjs (Node puro + zlib)"] --> Svg["build/icon.svg (Vector fuente)"]
    Gen --> Png["build/icon.png (256x256 RGBA)"]
    Gen --> Ico["build/icon.ico (256 PNG + 64/48/32/16 DIB)"]
    Ico -->|"win.icon + nsis.*Icon + signExecutable: false"| Builder["electron-builder + resedit (.exe y Setup)"]
    Png -->|"electron.vite.config.ts copyMainAssets"| OutPng["apps/desktop/out/main/icon.png"]
    OutPng -->|"nativeImage.createFromPath"| Win["BrowserWindow (icon + Menu null + autoHideMenuBar)"]
    Win -->|"before-input-event"| Guard["Bloquea F12/Ctrl+Shift+I/Ctrl+R/F5 en prod; emite Ctrl+K/L/B/Shift+R"]
```

1. **Generador determinístico sin costo (`scripts/generate-icon.mjs`):**
   - Escribe `build/icon.svg` (emblema geométrico institucional: escudo/libro contable con esquinas redondeadas `#1E40AF` y trazo blanco/dorado de alta legibilidad desde `16px` hasta `256px`).
   - Rasteriza mediante cálculo SDF anti-aliased en Node puro (`node:zlib`) generando `build/icon.png` (`256x256` RGBA) y `build/icon.ico` multi-resolución (`16x16`, `32x32`, `48x48`, `64x64` en formato BMP/DIB `0x28` compatible con NSIS y Explorer heredado + `256x256` PNG compatible con `resedit` y Windows 10/11). Los archivos generados se versionan en `build/` para no depender de ejecución previa ni de internet al compilar.
2. **Empaquetado (`electron-builder.yml` y `electron.vite.config.ts`):**
   - `electron-builder.yml`: sustituir `signAndEditExecutable: false` por `signExecutable: false`; agregar `icon: build/icon.ico` bajo `win:` y `installerIcon: build/icon.ico` + `uninstallerIcon: build/icon.ico` bajo `nsis:`.
   - `apps/desktop/electron.vite.config.ts`: ampliar el plugin de copia en `main` para copiar `../../build/icon.png` hacia `apps/desktop/out/main/icon.png`, quedando incluido en `files: ["out/**/*"]`.
3. **Proceso Principal (`apps/desktop/src/main/index.ts`):**
   - Invocar `Menu.setApplicationMenu(null)` al iniciar la aplicación.
   - En `createMainWindow()`: agregar `autoHideMenuBar: true` y `icon` resuelto vía `nativeImage.createFromPath(iconPath)` si existe `out/main/icon.png`; ejecutar `win.setMenuBarVisibility(false)`.
   - Conectar `win.webContents.on('before-input-event', ...)` (cuando `!isSmokeMode`):
     - Si `app.isPackaged`, interceptar y bloquear (`event.preventDefault()`) `F12`, `Ctrl+Shift+I`, `Cmd+Alt+I`, `F5` y `Ctrl+R` (sin `Shift`).
     - Reutilizar `mapBeforeInputShortcut(input)` de `portal-policy.ts` excluyendo `'CLOSE_OVERLAY'` (para que `Escape` siga llegando a inputs, selects y `OverlayOcclusionProvider`). Para `OMNI_SEARCH`, `PIN_LOCK`, `TOGGLE_SIDEBAR`, `REINJECT_CREDENTIALS` y `SWITCH_TAB_*`, llamar `event.preventDefault()` (evitando doble disparo con `window.keydown` de `OverlayOcclusionProvider`) y enviar `win.webContents.send(IPC_CHANNELS.EVENT_PUSH, { type: 'shortcut:triggered', shortcut })`.

### 2. Sistema de Tokens CSS Marca Blanca (`--cc-brand-*`)

1. **`apps/desktop/src/renderer/styles/tokens.css`:** definir la familia completa derivada desde `--cc-brand-primary` usando `color-mix(in srgb, ...)`:
   - `--cc-brand-primary: #1e40af;`
   - `--cc-brand-primary-hover: color-mix(in srgb, var(--cc-brand-primary) 86%, #000000);`
   - `--cc-brand-soft: color-mix(in srgb, var(--cc-brand-primary) 10%, #ffffff);`
   - `--cc-brand-soft-hover: color-mix(in srgb, var(--cc-brand-primary) 16%, #ffffff);`
   - `--cc-brand-border: color-mix(in srgb, var(--cc-brand-primary) 32%, #ffffff);`
   - `--cc-brand-text: color-mix(in srgb, var(--cc-brand-primary) 82%, #000000);`
   - `--cc-brand-ring: color-mix(in srgb, var(--cc-brand-primary) 45%, transparent);`
2. **`apps/desktop/src/renderer/styles/index.css`:** declarar bloque `@theme inline` de Tailwind CSS v4 mapeando `--color-brand`, `--color-brand-hover`, `--color-brand-soft`, `--color-brand-soft-hover`, `--color-brand-border` y `--color-brand-text` hacia las variables `--cc-brand-*`, habilitando utilidades nativas `bg-brand`, `hover:bg-brand-hover`, `bg-brand-soft`, `hover:bg-brand-soft-hover`, `border-brand`, `border-brand-border`, `text-brand`, `text-brand-text`, `ring-brand`, `focus:border-brand`, `focus:ring-brand`, `accent-brand` y `outline-brand`.
3. **Helper JS puro `apps/desktop/src/renderer/styles/brand-theme.ts`:** exporta `applyBrandAccentTheme(hex: string): boolean`, valida `isBrandAccentWcagCompliant(hex)` y calcula en RGB las 7 variables `--cc-brand-*` sobre `document.documentElement.style` (garantizando paridad en Chromium real y en `jsdom`). Será invocado desde `App.tsx`, `LoginScreen.tsx`, `OnboardingWizardCoordinator.tsx`, `BrandAccentSelector.tsx` y `useWorkspaceLoader.ts` (y opcionalmente en vista previa de `ServerSetupSteps.tsx`).
4. **Migración uniforme:** sustituir las 164 ocurrencias `blue-*` en los 66 archivos de `renderer/` por utilidades `brand` (`bg-blue-800` -> `bg-brand`, `hover:bg-blue-700`/`900` -> `hover:bg-brand-hover`, `bg-blue-50`/`100` -> `bg-brand-soft`, `border-blue-200`/`300`/`600`/`700` -> `border-brand-border`/`border-brand`, `text-blue-700`/`800`/`900`/`950` -> `text-brand`/`text-brand-text`, `ring-blue-600` -> `ring-brand`).

### 3. Layout Fijo `h-screen` y `SidebarNav` Colapsado Accesible

1. **`apps/desktop/src/renderer/styles/index.css`:** establecer `html, body, #root { height: 100%; }` sin scroll externo.
2. **`AppShellCoordinator.tsx`:**
   - `shell-root-container` (`L179`): `flex h-screen flex-col overflow-x-hidden overflow-y-hidden bg-slate-50 text-slate-900`.
   - Contenedor intermedio (`L226`): `flex min-h-0 flex-1 overflow-hidden`.
   - `<main>` (`L235`): `flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-4`, y cabecera del módulo (`L236`) con `shrink-0`.
3. **`TopBar.tsx` (`L76`) y `ContingencyReadOnlyBanner.tsx` (`L34`):** añadir `shrink-0` para impedir compresión vertical del encabezado.
4. **`SidebarNav.tsx` (`L25-74`):**
   - `<aside>`: agregar `h-full min-h-0 overflow-hidden` junto a `flex shrink-0 flex-col justify-between`.
   - `<nav aria-label="Navegación principal">`: agregar `min-h-0 flex-1 overflow-y-auto space-y-1 p-2`.
   - Botones de módulo: definir `title={collapsed ? `${item.label} — ${item.description}` : item.description}` y `aria-label={collapsed ? `${item.label} — ${item.description}` : item.label}` (el `title` nativo del sistema operativo flota por encima de `WebContentsView` sin sufrir recorte de Z-order).
   - Contenedor inferior (`L56`): agregar `shrink-0`; botón `sidebar-toggle-btn` incorpora `title={collapsed ? 'Expandir menú lateral (Ctrl+B)' : 'Colapsar menú lateral (Ctrl+B)'}` y `aria-label` equivalente.

### 4. Mapa de Traducción Jerga Técnica -> Español Contable Peruano (`UAT-02B`)

| Expresión Técnica Actual | Traducción Natural para Contador Peruano | Módulo(s) |
| --- | --- | --- |
| `PILOT_OPEN` / `PILOT_OPEN (PILOT_OPEN)` | `Edición Piloto` / `Plan Piloto Abierto (Activo)` | `LicenseManagementCard.tsx`, `OnboardingWizardCoordinator.tsx`, `DailyBoardCoordinator.tsx` |
| `FUNDADOR (ACTIVE)` / `TRIAL` / `EXPIRED_READONLY` | `Plan Fundador (Activa)` / `Periodo de Prueba` / `Licencia Vencida (Solo Lectura)` | `LicenseManagementCard.tsx`, `license-card-helpers.ts` |
| `WebContentsView` / `OverlayOcclusionGuard` | `pestañas aisladas` / `espacio de portales` / `vista pausada por seguridad` | `role-navigation.ts`, `MultiSessionCoordinator.tsx`, `PinLockScreen.tsx`, `PortalViewportAnchor.tsx` |
| `(studio_settings)`, `(paired_devices)`, `audit_logs`, `vault_entries` | `Datos del Estudio`, `Equipos autorizados`, `Bitácora de Auditoría Inmutable`, `bóveda de claves` | `WhiteLabelSettingsForm.tsx`, `PairingAndDevicesPanel.tsx`, `AuditChainViewer.tsx`, `diagnostics-bridge.ts` |
| `prev_hash -> entry_hash`, `append-only` | `cadena verificable de registros`, `bitácora inalterable` | `AuditChainViewer.tsx`, `role-navigation.ts` |
| `SERVER_MAIN`, `CLIENT_LAN`, `CLIENT_REMOTE`, `CLIENT_HYBRID_BOSS`, `TLS Pinning` | `PC Principal`, `Estación de Oficina`, `Estación Remota`, `Equipo Híbrido`, `conexión cifrada verificada` | `LoginScreen.tsx`, `ServerOneClickCard.tsx`, `ClientPairingSteps.tsx`, `RoleSelectStep.tsx`, `ui-labels.ts` |
| `ESCALADO_JEFE`, `EN_TRAMITE`, `RENTA_4TA` | `Escalado a Gerencia`, `En Trámite`, `Renta 4ta Categoría` | `BossExecutiveDashboard.tsx`, `MissingRucAndDniTray.tsx`, `Step1SheetsHeaders.tsx`, `Step2ColorsDividers.tsx`, `ClientHeaderControls.tsx` |
| `VMK`, `Windows DPAPI`, `Recovery Key` | `llave maestra de la bóveda`, `protegida en este equipo Windows`, `Llave de Recuperación` | `RecoveryKeyCeremonyStep.tsx`, `ServerSetupSteps.tsx`, `OnboardingWizardCoordinator.tsx`, `RestoreCcbakModal.tsx` |
| `SUPERADMIN`, `OPERATIONAL_ADMIN`, `TRUSTED_REMOTE_ADMIN`, `ACCOUNTANT_WORKER`, `TECH_SUPPORT` (en etiquetas/badges/subtítulos) | `Jefe del Estudio`, `Contador Principal`, `Supervisor Remoto`, `Contador de Cartera`, `Soporte Técnico` | `ui-labels.ts`, `AppShellCoordinator.tsx`, `TopBar.tsx`, `ServerSetupSteps.tsx`, `AdminCenterCoordinator.tsx`, `ImportWizardCoordinator.tsx`, `CampaignsBoardCoordinator.tsx`, `HierarchyHubCoordinator.tsx`, `LifecycleModal.tsx`, `DiagnosticsCoordinator.tsx`, `TechSupportLoginGate.tsx` |
| `Dry-Run`, `PRE_IMPORT`, `PRE_RESTORE` | `Simulación previa`, `Respaldo Preventivo`, `respaldo preventivo antes de restaurar` | `ImportWizardCoordinator.tsx`, `Step3ColumnsTemplates.tsx`, `Step4DryRunSummary.tsx`, `RestoreCcbakModal.tsx` |
| `Arquitectura Local-First`, `SQLite WAL`, `Bóveda AES-256-GCM`, `TLS Pinning en DPAPI` | `Funcionamiento local independiente`, `Base de datos del estudio`, `Bóveda cifrada de claves`, `Conexión cifrada protegida en este equipo` | `OnboardingWizardCoordinator.tsx`, `ClientPairingSteps.tsx`, `RecoveryKeyCeremonyStep.tsx` |
| `ExcelJS`, `SHA ...`, `1 filas`, `#FFFF00 (YELLOW)` / `(OTHER)` | `Motor de lectura Excel`, `Código de verificación del archivo`, singular/plural (`1 fila`), etiquetas de color en español (`Amarillo (#FFFF00)` / `Otro color`) | `Step1SheetsHeaders.tsx`, `Step2ColorsDividers.tsx`, `role-navigation.ts` |
| `SUSPENDIDO_TEMPORAL`, `BAJA_DEFINITIVA`, `SIN_REGIMEN`, `INTRA_FILE`, `(TEXT)`, `Conf.`, `SUNAT_SOL - Clave`, `Duplicados y Dry-Run`, `Sin RUC / Mod 11` | `Suspensión Temporal`, `Baja Definitiva`, `Sin Régimen`, `En el mismo archivo`, `(Campo personalizado)`, `Coincidencia`, `SUNAT SOL - Clave`, `Duplicados y Simulación`, `Sin RUC / Validación SUNAT` | `Step2ColorsDividers.tsx`, `Step3ColumnsTemplates.tsx`, `DuplicateConsoleSideBySide.tsx`, `ImportWizardCoordinator.tsx`, `MissingRucAndDniTray.tsx` |

> Se crea un módulo puro `apps/desktop/src/renderer/services/ui-labels.ts` que centraliza el mapeo de `UserRole`, `AdminNodeRole`, `PlanTier`, `LicenseLifecycleState`, `ClientLifecycleStatus` y `FindingStatus` hacia español contable, manteniendo intactos los valores enum internos en TypeScript, SQLite e IPC. En `UsersPermissionsPanel.tsx` se corrige únicamente la ortografía visible en títulos/etiquetas, dejando el rediseño de matriz RBAC en español para `PLAN-UAT-04`.

---

## (d) Mapa Exacto de Archivos a Crear/Modificar con Presupuesto de Líneas

> Regla obligatoria (`scripts/audit-quality.mjs`): Coordinadores (`*Coordinator.*`, `index.*`, `*.routes.*`) máximo **550** líneas; submódulos máximo **600** líneas; `OVER_LIMIT_FILES=0`.

### Sub-Lote `UAT-02A` — Ventana Electron, Ícono Propio, Marca Blanca CSS y Layout Fijo

| Archivo | Acción | Presupuesto Líneas | Responsabilidad Exacta |
| --- | --- | --- | --- |
| `scripts/generate-icon.mjs` | CREAR | `220` | Generador determinístico Node + `zlib` de `icon.svg`, `icon.png` (`256x256`) e `icon.ico` multi-resolución (`$0/mes`). |
| `build/icon.svg`, `build/icon.png`, `build/icon.ico` | CREAR | binario / `40` | Activos oficiales de ícono ContabCore Studio versionados para ventana Electron e instalador Windows NSIS. |
| `electron-builder.yml` | EDITAR | `48 -> 51` | Cambiar `signAndEditExecutable: false` por `signExecutable: false`; declarar `win.icon`, `nsis.installerIcon` y `nsis.uninstallerIcon` hacia `build/icon.ico`. |
| `apps/desktop/electron.vite.config.ts` | EDITAR | `96 -> 108` | Copiar `build/icon.png` hacia `apps/desktop/out/main/icon.png` durante el build de `main`. |
| `apps/desktop/src/main/index.ts` y `apps/desktop/src/main/windows/window-hardening.ts` | EDITAR / CREAR | `248` / `85` | Aplicar `Menu.setApplicationMenu(null)`, `autoHideMenuBar: true`, `icon` en `BrowserWindow` y `before-input-event` (bloqueo `F12`/`Ctrl+Shift+I`/`Cmd+Alt+I`/`Ctrl+R`/`F5` en producción y despacho `Ctrl+K/L/B/Shift+R/1..9`). |
| `apps/desktop/src/renderer/features/shell/shell-bridge-handler.ts` | EDITAR | `96` | Garantizar despacho completo de `REINJECT_CREDENTIALS` (`isLoading`/`captchaRequired`/`keyRejected`) y `SWITCH_TAB_1..9`/`LAST` desde `EVENT_PUSH`. |
| `apps/desktop/src/renderer/styles/tokens.css` | EDITAR | `40 -> 48` | Declarar las 7 variables `--cc-brand-*` derivadas con `color-mix(in srgb, ...)`. |
| `apps/desktop/src/renderer/styles/index.css` | EDITAR | `20 -> 36` | Añadir `@theme inline` (`--color-brand*`) y altura base `html, body, #root { height: 100%; }`. |
| `apps/desktop/src/renderer/styles/brand-theme.ts` | CREAR | `75` | Helper puro `applyBrandAccentTheme(hex)` que valida WCAG AA y actualiza todas las variables `--cc-brand-*` en `:root`. |
| `apps/desktop/src/renderer/App.tsx`, `LoginScreen.tsx`, `BrandAccentSelector.tsx`, `OnboardingWizardCoordinator.tsx`, `ServerSetupSteps.tsx`, `useWorkspaceLoader.ts` | EDITAR | `130..256` (margen +6) | Invocar `applyBrandAccentTheme(hex)` en hidratación, Onboarding Paso 1 en vivo y selección en Administración. |
| 66 archivos UI en `apps/desktop/src/renderer/features/**` | EDITAR | máx. `+4` c/u (`<= 425`) | Reemplazar las 164 líneas `blue-*` por clases `brand` (`bg-brand`, `hover:bg-brand-hover`, `bg-brand-soft`, `border-brand*`, `text-brand*`, `ring-brand`). |
| `apps/desktop/src/renderer/features/shell/AppShellCoordinator.tsx` | EDITAR | `378 -> 382` | Fijar `overflow-x-hidden overflow-y-hidden` en raíz, `overflow-hidden` en fila media, `min-h-0` en `<main>` y `shrink-0` en cabecera. |
| `apps/desktop/src/renderer/features/shell/SidebarNav.tsx` | EDITAR | `76 -> 92` | Fijar `h-full min-h-0 overflow-hidden`, `<nav>` con `min-h-0 flex-1 overflow-y-auto`, pie `shrink-0`, `title` + `aria-label` descriptivos en ítems y botón de colapso. |
| `apps/desktop/src/renderer/features/shell/TopBar.tsx`, `ContingencyReadOnlyBanner.tsx` | EDITAR | `217 -> 220` / `99 -> 100` | Añadir `shrink-0` para blindar altura fija superior e integrar clases `brand` en `TopBar`. |
| `tests/build/package-hygiene.test.ts` | EDITAR | `328 -> 340` | Verificar `signExecutable: false`, presencia de `build/icon.ico`/`icon.png` (`>= 256px`) y rechazo de `signAndEditExecutable: false`. |
| `tests/renderer/responsive-anti-overflow.test.tsx`, `commercial-branding-license-ui.test.tsx` | EDITAR | `128 -> 175` / `152 -> 185` | Validar visibilidad persistente de `sidebar-toggle-btn`, tooltips en modo colapsado, clases `overflow-y-hidden`/`min-h-0` y propagación completa de `--cc-brand-*` en DOM. |

### Sub-Lote `UAT-02B` — Barrido de Español, Glosario Contable y Actualización de Pruebas UI

| Archivo | Acción | Presupuesto Líneas | Responsabilidad Exacta |
| --- | --- | --- | --- |
| `apps/desktop/src/renderer/services/ui-labels.ts` | CREAR | `135` | Diccionario centralizado de etiquetas contables en español (`UserRole`, `AdminNodeRole`, `PlanTier`, `LicenseLifecycleState`, `ClientLifecycleStatus`, `FindingStatus`). |
| `packages/shared/src/contracts/portability.ts` | EDITAR | `131 -> 131` | Corregir tildes en `CERTIFIED_BRAND_ACCENT_PALETTE` (`Índigo`, `Borgoña`, `Petróleo`). |
| `apps/desktop/src/renderer/features/shell/{AppShellCoordinator,TopBar,SidebarNav,PinLockScreen,ShellContentRouter,ContingencyReadOnlyBanner,NotificationPopover,OmniSearchModal,role-navigation,shell-bridge-handler}.*` | EDITAR | dentro de `<= 385` | Corregir tildes/`ñ` y retirar `WebContentsView`, `SUPERADMIN` crudo y anglicismos de usuario en el Shell. |
| `apps/desktop/src/renderer/features/onboarding/{OnboardingWizardCoordinator,RoleSelectStep,ServerSetupSteps,ClientPairingSteps,RecoveryKeyCeremonyStep}.tsx` | EDITAR | dentro de `<= 260` | Corregir tildes/`ñ` (paletas, contraseñas, Módulo 11) y reemplazar `VMK`, `Windows DPAPI`, `Recovery Key`, `SUPERADMIN`, `PILOT_OPEN` por español contable. |
| `apps/desktop/src/renderer/features/auth/LoginScreen.tsx` | EDITAR | `216 -> 220` | Corregir `Contraseña`, `PIN Rápido`, `Sesión` y mapear `nodeRole` con `ui-labels.ts` sin exponer `TLS Pinning` ni `SERVER_MAIN`. |
| `apps/desktop/src/renderer/features/{board-0-9,portals,clients,vault}/**` | EDITAR | dentro de `<= 400` | Corregir `Dígito`, `Sesión`, `Bóveda`, `Razón Social`, `En Trámite`, `Régimen`, `Teléfono`, `Dirección`, `Políticas`/`Autorización`, retirando `PILOT_OPEN` y `WebContentsView`. |
| `apps/desktop/src/renderer/features/{campaigns,hierarchy,importer,admin,diagnostics}/**` y `services/*.ts` | EDITAR | dentro de `<= 425` | Corregir `Campañas y Semáforo`, `Órdenes`, `Jerárquico`, `Auditoría`, `Tamaño`, `Administración`, retirando `PILOT_OPEN (PILOT_OPEN)`, `(studio_settings)`, `(paired_devices)`, `SERVER_MAIN`, `ESCALADO_JEFE`, `EN_TRAMITE`, `audit_logs`, `Dry-Run`, `PRE_IMPORT` (sin tocar estructura RBAC de `PLAN-UAT-04`). |
| `tests/renderer/{commercial-branding-license-ui,webcontents-zorder-guard,notification-popover,importer-duplicates-ui,board-and-multisession,runtime-hydration-ui}.test.tsx` | EDITAR | máx. `+15` c/u (`<= 430`) | Actualizar aserciones textuales exactas afectadas por tildes y glosario contable, manteniendo `data-testid` y cobertura al 100 %. |

---

## (e) Plan de Pruebas y Compuertas DoD

### Compuerta Intermedia (`UAT-02A`)
1. `npm run audit:quality` -> `AUDIT_RESULT=PASS`, `OVER_LIMIT_FILES=0`, `BOM_VIOLATIONS=0`, `CRLF_VIOLATIONS=0`, `PLACEHOLDER_VIOLATIONS=0`, `EMOJI_VIOLATIONS=0`.
2. `npm run check:deps` -> `0` violaciones circulares o de fronteras (`brand-theme.ts` y `ui-labels.ts` dentro de `renderer/`).
3. `npm run typecheck` y `npm run lint` -> `0` errores.
4. `npx vitest run tests/build/package-hygiene.test.ts tests/renderer/responsive-anti-overflow.test.tsx tests/renderer/commercial-branding-license-ui.test.tsx` -> 100 % verde, validando:
   - `electron-builder.yml` usa `signExecutable: false` e ícono `.ico` válido (`>= 256x256`).
   - Al elegir Verde Esmeralda (`#047857`), `--cc-brand-primary`, `--cc-brand-primary-hover`, `--cc-brand-soft`, `--cc-brand-border` y `--cc-brand-text` se actualizan en `:root`, y los controles activos (`SidebarNav`, botones primarios, pestañas activas) usan clases `brand` sin `blue-*`.
   - En `1280x720`, `1366x768` y `1920x1080`, `shell-root-container` conserva `h-screen` + `overflow-x-hidden overflow-y-hidden`, `sidebar-toggle-btn` sigue visible incluso en rutas altas (`importer`, `admin`, `hierarchy`, `audit`) y al colapsar cada botón expone `title` y `aria-label` descriptivos.
5. `npm run dist:pilot` y `npm run dist:commercial` -> generación limpia de binarios sin certificado EV ni descarga externa, verificando con `scripts/verify-build-hygiene.mjs` y arranque smoke (`CONTABCORE_SMOKE_EXIT=1`).

### Compuerta Final (`UAT-02B` y Cierre de `PLAN-UAT-02`)
1. Barrido automatizado anti-regresión: verificar `0` ocurrencias de `blue-` en componentes de marca en `apps/desktop/src/renderer/`, `0` ocurrencias de cadenas visibles prohibidas (`PILOT_OPEN (PILOT_OPEN)`, `WebContentsView`, `(studio_settings)`, `(paired_devices)`, `ESCALADO_JEFE`, `Windows DPAPI`, `Campanas`, `Semaforo`, `Contrasena`, `Tamano`, `Borgona`, `Petroleo`).
2. `npm run audit:quality` + `npm run check:deps` + `npm run typecheck` + `npm run lint` + `npm run format:check` -> 100 % verde.
3. `npx vitest run` -> totalidad de suites (`49 / 49` o superior) en verde con cero pruebas saltadas o debilitadas.
4. `npm run dist:pilot` y `npm run dist:commercial` -> builds duales con ícono aplicado en `release\win-unpacked\ContabCore Studio.exe` y en el instalador NSIS.
5. **Validación manual UAT en `release\win-unpacked\ContabCore Studio.exe`:**
   - La ventana abre sin barra `File | Edit | View | Window | Help`; `F12` y `Ctrl+Shift+I` quedan bloqueados; `Ctrl+K`, `Ctrl+L`, `Ctrl+B` y `Ctrl+Shift+R` responden con normalidad.
   - El `.exe` en Explorador de Windows, barra de tareas y título de ventana muestran el ícono propio de ContabCore Studio.
   - Al elegir `#047857` (Verde Esmeralda) o `#9F1239` (Borgoña) en Onboarding o Marca Blanca, toda la aplicación (botones primarios, ítem activo de `SidebarNav`, pestañas, anillos de foco, barra de progreso y `LoginScreen` al reiniciar) adopta el color elegido.
   - En `Importador Excel`, `Administración -> Usuarios y Roles`, `Centro Jerárquico` y `Auditoría Inmutable`, `Colapsar (Ctrl+B)` permanece anclado al pie de la pantalla y al colapsar cada ícono muestra su tooltip en español claro.
   - Todas las pantallas exhiben ortografía correcta con tildes/`ñ` y glosario contable natural sin jerga interna.

---

## (f) Decisiones Cerradas en Ejecución (`UAT-02A`)

1. **Archivos pre-modificados por formato (`App.tsx`, `AppShellCoordinator.tsx`, `useAuthSessionStore.ts`, `desktop-bridge.ts`):** Confirmado que solo tenían saltos de línea Prettier; restaurados limpiamente antes de iniciar `UAT-02A` para mantener `useAuthSessionStore.ts` y `desktop-bridge.ts` sin cambios espurios.
2. **Alcance estricto de `UsersPermissionsPanel.tsx` (`UAT-02B` vs `PLAN-UAT-04`):** Confirmado que en `UAT-02B` únicamente se traducen títulos, subtítulos, badges de rol y ortografía visible (dejando intactos los selectores técnicos de alcance/política y la ficha de edición para `PLAN-UAT-04`).
3. **Soporte `color-mix()` vs cálculo RGB en JS (`brand-theme.ts`):** Confirmada arquitectura dual (`color-mix()` como fallback CSS en `tokens.css` + valores hex calculados por `brand-theme.ts` en `:root`), incluyendo vista previa en vivo en `ServerSetupSteps.tsx` (Paso 1 de Onboarding).
4. **Visibilidad de `EADDRINUSE` en `runtime-hydration-ui.test.tsx:165`:** Confirmado conservar el detalle técnico cuando llegue en `bootstrap.serverError`, limpiando únicamente la cabecera fija en español natural durante `UAT-02B`.
5. **Identidad gráfica del ícono (`build/icon.svg`):** Confirmado emblema institucional azul (`#1E40AF`) con escudo/libro contable y monograma geométrico `CC` de alto contraste en `16px..256px` sobre barra de tareas clara y oscura de Windows 11.

---

## (g) Bitácora de Ejecución y Hallazgos

| Fecha / Hora | Sub-Lote | Commit / Rama | Resultado | Hallazgos y Observaciones |
| --- | --- | --- | --- | --- |
| 2026-12-01 | Planificación Forense | `develop` (`bec5fa5`) | `COMPLETADO` | Inspección de solo lectura completada: 164 líneas `blue-*` en 66 archivos `renderer/`, 92 archivos con faltas de tildes/`ñ` o jerga interna, causa exacta de `signAndEditExecutable: false` en `winPackager.js:240`, causa exacta de desbordamiento en `AppShellCoordinator.tsx:179,226,235` + `SidebarNav.tsx:27,56` y cruce completo con pruebas `tests/build/` y `tests/renderer/`. |
| 2026-12-01 | `UAT-02A` | `develop` (post-`bec5fa5`) | `COMPLETADO` | Ventana Electron hardened (`window-hardening.ts` + `Menu.setApplicationMenu(null)` + `autoHideMenuBar` + bloqueo `F12`/`F5`/`Ctrl+Shift+I`/`Cmd+Alt+I`/`Ctrl+R` en prod + despacho completo en `shell-bridge-handler.ts`), ícono propio (`build/icon.svg`, `256x256` PNG, ICO multi-resolución y `signExecutable: false`), tokens globales `--cc-brand-*` en los 66 archivos `renderer/` (0 `blue-*` restantes), vista previa en vivo en Onboarding Paso 1 (`ServerSetupSteps.tsx`) y Shell fijo `h-screen` con `SidebarNav` siempre anclado y tooltips en modo colapsado. |
