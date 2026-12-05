# PLAN-UAT-12 — Multi-Sesión SUNAT Real, Carpeta de Evidencias, Ficha 360° con Borradores Independientes, Modales Centrados y Tablero 0–9 Pro

---

## (a) Metadatos y Estado Vivo

| Campo | Valor |
| :--- | :--- |
| **Documento** | `PLAN-UAT-12_MULTISESION_SUNAT_FICHA360_MODALES_Y_TABLERO.md` |
| **Versión / Estado** | `100 % COMPLETADO — LISTO PARA VALIDACIÓN MANUAL` |
| **Rama de trabajo** | `develop` |
| **Línea base certificada** | Commit `b53007c` (`PLAN-UAT-01` a `PLAN-UAT-11` cerrados al 100 %, `67 / 67` suites y `220 / 220` pruebas Vitest en verde) |
| **Origen de hallazgos** | Pruebas operativas reales con ~355 empresas importadas desde `CLAVES SOL 2026.xlsx` (contribuyente `10038885010` — `ANCAJIMA SOSA DE CÓRDOVA ANA ELIZABETH`) |
| **Empaquetados objetivo** | Dual obligatorio al cerrar `UAT-12C`: `npm run dist:commercial` y `npm run dist:pilot` + `node scripts/verify-build-hygiene.mjs` (`MIGRATION_001/002/003_PACKAGED=True`) |

### División estricta en 3 sub-lotes atómicos

| Sub-lote | Alcance atómico | Objetivo principal | Estado actual |
| :--- | :--- | :--- | :--- |
| **`UAT-12A`** | P0 Multi-Sesión SUNAT Real + Fix Carpeta Evidencias `SIN_RUC` | Resolver `api-seguridad.sunat.gob.pe` → *"Bienvenidos a SUNAT"* (URLs oficiales de entrada OAuth2 de los 18 portales, User-Agent Chrome Windows limpio, `will-navigate`, wildcard `*.sunat.gob.pe`, query strings intactos, popups/constancias PDF, auto-login ciego RUC/SOL y DNI 4ta Categoría, mensajes claros y pulido de `PortalToolsRail.tsx`) + unificar generador `<RUC> - <RAZÓN SOCIAL>` en `portal-ipc.ts` / `download-organizer.ts` y limpiar carpetas vacías `SIN_RUC - CLIENTE_<id>`. | **COMPLETADO** (`2026-12-05`, commit `2aab08b`) |
| **`UAT-12B`** | Ficha 360° Completa + Clic Fuera + Borradores Independientes 5 min | Añadir cierre al clic fuera y reenvío de rueda del mouse en `ClientDrawer360Coordinator`, persistencia temporal independiente por `clientId` (TTL `300_000 ms` al cerrar, pausada abierta, cero autoguardado SQLite) para pestaña activa, edición `1. Resumen` (`Razón Social`, `Nombre Comercial`, `Responsable`, `Etiquetas`, fechas `dd/mm/aaaa`, `Copiar Ficha Rápida`), `2. Bóveda` (`SUNAT SOL` primero, copiar usuario, `No requerido`/`Sin usuario`, tooltip `Sin verificar`, `Abrir portal`, placeholder dinámico y borrador Zero-Trust en `VaultEntryFormModal`), `3. Notas` (`Ctrl+Enter`) y `5. Dinámicos` (`Descartar cambios`). | **COMPLETADO** (`2026-12-05`, commit `20d64d4`) |
| **`UAT-12C`** | Modales en Portal + Scroll Fondo + `TopBar` + Tablero 0–9 Pro + Empaquetado Dual | Migrar los 15 modales restantes del Shell a `createPortal(..., document.body)` centrados con reenvío `useBackdropClose` (excluyendo `PinLockScreen` y aviso de purga offline), corregir recorte de usuario en `TopBar.tsx`, profesionalizar `Tabla Dinámica` y `Grupos 0-9`, añadir acciones rápidas/filtros/CSV seguro (0 secretos), mejorar `CreateClientModal.tsx` y cerrar con empaquetado dual. | **COMPLETADO** (`2026-12-05`) |

### Límites estrictos e inmutabilidad

1. **Queda explícitamente fuera de `PLAN-UAT-12` (reservado para `PLAN-UAT-13`):**
   - Modificar el Importador Excel (`ImportCommitConfirmModal`, selección de tarjeta en Paso 1, `Step1SheetsHeaders` a `Step4DryRunSummary`).
   - Modificar `TripleBackupPanel` para abrir carpeta local o implementar Google Drive OAuth 2.0 PKCE real.
   - Instalar dependencias npm externas o modificar `package.json`.
2. **Inmutabilidad absoluta:** Prohibido modificar `docs_maestros/01` a `07`, `001_init.sql`, `002_commercial_branding.sql`, `003_worker_portfolio_scope.sql` y `electron-builder.yml`.
3. **Estándares de calidad:** Español contable con tildes/`ñ`, `REMAINING_BLUE_CLASSES=0`, `OVER_LIMIT_FILES=0` (`<= 550` líneas en coordinadores, rutas e `index`; `<= 600` en submódulos y pruebas), `0` emojis o símbolos `\u2600-\u27BF`, `0` violaciones `dependency-cruiser` y `AUDIT_RESULT=PASS`.

---

## (b) Diagnóstico Forense Exacto

### 1. Bloque 1A (P0) — Causa exacta de `api-seguridad.sunat.gob.pe` → *"Bienvenidos a SUNAT"*

La auditoría de `packages/shared/src/contracts/portals.ts`, `packages/shared/src/tax/constants.ts`, `apps/desktop/src/server/portals/portals-catalog-data.ts`, `apps/desktop/src/server/portals/default-portals-config.ts`, `apps/desktop/src/server/db/portal-seed.ts`, `apps/desktop/src/main/windows/portal-view-manager.ts`, `apps/desktop/src/main/windows/portal-policy.ts`, `apps/desktop/src/main/windows/portal-navigation.ts`, `apps/desktop/src/main/ipc/portal-ipc.ts`, `apps/desktop/src/main/security/blind-login-injector.ts`, `apps/desktop/src/preload/preload-portal.ts` y `apps/desktop/src/renderer/features/portals/` confirma **cinco causas encadenadas**:

1. **URL de entrada OAuth2 desnuda y compartida entre los 11 portales SUNAT (`portals-catalog-data.ts`, líneas 24–25 y 50–109):**
   - `SUNAT_SOL_LOGIN_URL` está definido como `'https://api-seguridad.sunat.gob.pe/v1/clientessol/4f3b88b3-d9d6-402a-b85d-6a0bc85774e2/oauth2/loginMenuSol'` **sin cadena de consulta** (`originalUrl`, `state`, `client_id`, `redirect_uri`). Al invocar `loginMenuSol` directamente sin el contexto OAuth2 completo emitido por el aplicativo origen, `api-seguridad.sunat.gob.pe` cae en su página vacía *"Bienvenidos a SUNAT"* sin mostrar el formulario de ingreso (`#txtRuc`, `#txtUsuario`, `#txtContrasena`) ni conocer a qué módulo retornar.
   - Los 6 portales SOL (`01–06`) y los 5 de Nueva Plataforma (`07–11`) reutilizan `buildSunatSolSpec(...)` con exactamente la misma `launchUrl = SUNAT_SOL_LOGIN_URL`. Además, en `portal-view-manager.ts` (líneas 375–386), al cambiar de portal dentro de la misma empresa (`tab.portalCode !== params.portalCode`), `openOrActivateTab` marca `shouldReloadExisting = true` y vuelve a cargar `SUNAT_SOL_LOGIN_URL` aunque ya exista sesión activa en `e-menu.sunat.gob.pe`, expulsando al usuario hacia *"Bienvenidos a SUNAT"*.
2. **User-Agent contaminado con tokens `Electron/` y `ContabCoreStudio/` (`portal-view-manager.ts`, líneas 132–151):**
   - `createDefaultElectronPortalView` instancia `new electronMod.WebContentsView({ webPreferences: { ... } })` sin configurar `userAgent` ni en `view.webContents` ni en `ses` (`session.fromPartition`). Chromium/Electron envía por defecto tokens `Electron/<ver>` y el nombre de aplicación, lo cual dispara respuestas degradadas o páginas neutras en el WAF / OAuth2 de `api-seguridad.sunat.gob.pe`.
3. **Lista de dominios estrecha, ausencia de `will-navigate` y popups sin endurecimiento ni herencia (`portals-catalog-data.ts` L17–22; `portal-view-manager.ts` L274–346):**
   - `SUNAT_SOL_DOMAINS` solo autoriza 4 hosts exactos (`api-seguridad.sunat.gob.pe`, `e-menu.sunat.gob.pe`, `ww1.sunat.gob.pe`, `ww3.sunat.gob.pe`), dejando fuera subdominios operativos reales de SUNAT como `e-factura.sunat.gob.pe`, `sire.sunat.gob.pe`, `api-sire.sunat.gob.pe`, `e-renta.sunat.gob.pe`, `renta.sunat.gob.pe`, `e-planilla.sunat.gob.pe`, `e-consultaruc.sunat.gob.pe` y `cpe.sunat.gob.pe`. Cualquier `window.open` o `target="_blank"` hacia esos hosts es bloqueado en `setWindowOpenHandler` (`L302-304`).
   - Aunque `hostMatchesPattern` en `portal-policy.ts` (L39–44) ya soporta comodines `*.sunat.gob.pe`, no existe listener `will-navigate` explícito en `mountTabView` para validar redirecciones conservando íntegros los query strings, ni listener `did-create-window` para aplicar el User-Agent Chrome limpio y barra oculta a popups de constancias PDF (`form target="_blank"` / `window.open`).
4. **Condición de carrera, falso positivo `'OK'` en auto-login ciego y omisión de `SUNAT_DNI` (`portal-ipc.ts` L31–40, L101–152, L199; `blind-login-injector.ts` L288–369):**
   - `portal-ipc.ts` ejecuta `runBlindInjection` inmediatamente después de resolver `loadURL(targetUrl)` sin esperar a que las redirecciones cliente/HTTP (`e-menu` → `api-seguridad`) o subframes (`framesInSubtree`) terminen de montar el DOM del formulario de login.
   - `runStepInFrame` descarta el retorno booleano de `buildFieldInjectionScript` / `buildClickActionScript`. Si ningún selector existía en el DOM (por ejemplo, en la pantalla vacía *"Bienvenidos a SUNAT"*), `executeBlindAutoLogin` continúa hasta la línea 357, emite `AUTHENTICATED` y marca erróneamente la credencial como `OK` en SQLite.
   - `PortalInjectServerPayload` (`portal-ipc.ts` L31–40) y `BlindInjectPayload` (`blind-login-injector.ts` L24–32) omiten `resolvedVaultCode` y `dniTitular` devueltos por `POST /api/v1/vault/client/:id/inject-payload` (`portals-downloads.routes.ts` L278–290). Cuando un contribuyente de `4TA` utiliza `SUNAT_DNI`, el motor igual pulsa `#btnPorRuc` en vez de cambiar a la pestaña DNI (`#btnPorDni`).
5. **Versionado legacy de `portal_definitions` en SQLite (`default-portals-config.ts` L9–10; `portal-seed.ts` L74–117):**
   - `LEGACY_BUILTIN_PORTALS_VERSIONS` solo contiene `['2026.11.29.1']`. Toda BD creada bajo `b53007c` tiene `config_version = '2026.12.02.1'`. Al incrementar `DEFAULT_PORTALS_CONFIG_VERSION` (p. ej. `'2026.12.05.1'`), si `'2026.12.02.1'` no se incluye en `LEGACY_BUILTIN_PORTALS_VERSIONS`, `seedInitialCatalogs` no actualizará las URLs ni dominios almacenados en SQLite y `loadPersistedPortalsManifestOrNull` (`portals-downloads.routes.ts` L77–125) seguirá sirviendo la configuración defectuosa.

### 2. Pulido de `PortalToolsRail.tsx` y `PortalContextBanner.tsx`

- **Recorte agresivo en `[04]` y `[06]` (`PortalToolsRail.tsx`, líneas 104–171):** El riel mide `w-[280px]` (`260 px` útiles con `p-2.5`) y fuerza `<span className="truncate">` sin atributo `title` en los botones `portal-item-*`, cortando `[04] Consulta de Deuda / Valores / Fr...` y `[06] Suspensión / Reactivación / Modi...`.
- **Doble resaltado visual (`[01]` verde sólido + `[10]` borde de foco verde simultáneo):** En `PortalToolsRail.tsx` (líneas 163–167), la clase no aísla `:focus-visible` ni libera el foco al activar otro portal desde tablero/banner, manteniendo borde de foco o estado residual verde sobre un botón inactivo mientras `[01]` figura activo.
- **Mensajes de estado y acción rápida (`PortalContextBanner.tsx`, líneas 20–129):** Hoy solo muestra `Sesión aislada segura · RUC ...`, alertas de CAPTCHA/error/descarga, pero carece de indicador claro para `Iniciando sesión` (`tab.isLoading`), `CAPTCHA pendiente`, `Sesión activa` y botón directo `Re-inyectar clave` en la franja superior.

### 3. Bloque 1B (P0) — Causa exacta de la carpeta `SIN_RUC - CLIENTE_273fc1c0`

1. **Desajuste de contrato entre `clients.routes.ts` y `portal-ipc.ts`:**
   - `GET /api/v1/clients/:id` (`apps/desktop/src/server/routes/clients.routes.ts`, líneas 127–146) devuelve `{ client: { id, ruc, razon_social, ... }, notes, tags, customValues, lifecycleHistory }` en `snake_case` anidado bajo `client`.
   - `buildPortalProxyCallbacks.resolveClientMeta` (`apps/desktop/src/main/ipc/portal-ipc.ts`, líneas 326–334) lee `res.data.razonSocial` y `res.data.ruc` en la raíz con `camelCase`. Al ser `undefined`, `resolveClientMeta` **siempre retorna `null`** en ejecución real.
   - Ante `null`, `portal-ipc.ts` (líneas 288–291) aplica `{ ruc: null, razonSocial: 'CLIENTE_' + parsed.clientId.slice(0, 8) }` y genera un archivo ficticio `'expediente.tmp'` seguido de tres `path.dirname(...)` (líneas 292–298), creando la carpeta errónea `SIN_RUC - CLIENTE_273fc1c0` incluso para `10038885010` (`ANCAJIMA SOSA DE CÓRDOVA ANA ELIZABETH`).
2. **Brechas adicionales en sanitización y UI de Evidencias:**
   - `packages/shared/src/utils/path-sanitizer.ts` (línea 179): `params.ruc === null ? 'SIN_RUC' : sanitizeWindowsSegment(params.ruc, 11)` convierte cadenas vacías `""` o espacios en `'SIN_NOMBRE'` en vez de `'SIN_RUC'`.
   - `apps/desktop/src/main/downloads/download-organizer.ts`: no expone un helper unificado `resolveClientEvidenceRootDir(...)` ni limpieza/migración segura de carpetas huérfanas vacías con el patrón `SIN_RUC - CLIENTE_<id8>` cuando el contribuyente sí posee RUC.
   - `apps/desktop/src/renderer/features/clients/TabObligationsEvidences.tsx` (línea 117): llama `void bridge.openClientFolder({ clientId })` sin capturar fallos ni mostrar `Toast` al usuario.
   - Se verificó `apps/desktop/src/main/ipc/system-files-usb-ipc.ts` y `apps/desktop/src/server/routes/portals-downloads.routes.ts`: `system-files-usb-ipc.ts` no maneja apertura de carpetas de clientes (reside en `portal-ipc.ts`), y `portals-downloads.routes.ts` registra rutas de `client_downloads` recibiendo rutas ya construidas por `download-organizer.ts`.

### 4. Bloque 2 — Auditoría de Ficha Integral 360° y Bóveda

1. **`ClientDrawer360Coordinator.tsx` (`398 / 550` líneas):**
   - Línea 112: `<div className="fixed inset-0 z-40 flex justify-end bg-slate-900/45">` no usa `createPortal(..., document.body)`, no usa `useBackdropClose`, ni reenvía `onWheel` hacia `<main>`.
   - Línea 54 y 58–60: `activeTab` se reinicia en cada cambio de `clientId` sin memoria temporal por `clientId`.
   - Líneas 211–269: `onSaveSummary` no propaga `razonSocial`, `nombreComercial`, `assignedUserId` ni `tags` al store del Tablero 0–9.
   - Líneas 283–285: `onLaunchBlind` ignora el parámetro `entry` y abre siempre `getDefaultPortalForClient(client.regimen)` en lugar del portal correspondiente a la credencial elegida.
2. **Pérdida silenciosa de `assignedUserId`/`assignedUserName` en `useWorkspaceLoader.ts`:**
   - `GET /api/v1/clients/:id` (`clients.routes.ts` L131) devuelve la fila cruda de `clients` sin asignación. `mapClientDetailToBundle` (`useWorkspaceLoader.ts` L108, L132) construye `baseItem = mapClientRowToBoardItem(c)` con `assignedUserId: null`, `assignedUserName: null`, `isAssignedToCurrentUser: false`, sobrescribiendo los datos ya cargados en el Tablero al abrir la Ficha 360°. Además, `...(tags.length ? { tags } : {})` (L134) impide limpiar visualmente etiquetas cuando un cliente queda con `0` etiquetas.
3. **`TabTaxSummary.tsx` (`486 / 600` líneas):**
   - `SummaryDraft` y el formulario de edición omiten `razonSocial` y `nombreComercial` (aunque `PatchClientSchema` en `client-queries.ts` L25–26 y `CLIENT_SQL.UPDATE` L91 ya los soportan en backend), y no permiten gestionar `Responsable` ni `Etiquetas`.
   - En lectura (`L220`, `L226`, `L260`), `sireAfectoDesde`, `acreditacionMypeFecha` y `fechaInicio` se imprimen en formato ISO crudo (`2010-10-21`) en lugar de `dd/mm/aaaa`.
   - Falta botón `Copiar Ficha Rápida` (`Razón Social · RUC · Régimen · Dirección`, cero claves).
   - Al alcanzar `486 / 600`, añadir los controles nuevos requiere extraer `TaxSummaryReadView.tsx` y `TaxSummaryEditForm.tsx`.
4. **`TabVaultEntries.tsx` (`200`), `MemorySecretRevealRow.tsx` (`305`), `VaultHealthBadge.tsx` (`21`), `VaultEntryFormModal.tsx` (`282`) y `vault-base.routes.ts` (`368`):**
   - `vault-base.routes.ts` L84 ordena `ORDER BY portal_code ASC`, colocando `SUNAT_SOL` al final; `TabVaultEntries.tsx` debe ordenar `SUNAT_SOL` primero (y `SUNAT_DNI` prioritario en `4TA`), seguido alfabéticamente.
   - `MemorySecretRevealRow.tsx` L178 muestra `'---'` cuando `usernamePlain`/`usernameMasked` es nulo (ej. `SENCICO`), no tiene botón `Copiar Usuario` 1-clic ni botón directo `Abrir portal`.
   - `VaultHealthBadge.tsx` L7 carece de tooltip/`InfoTip` explicativo en `Sin verificar`.
   - `VaultEntryFormModal.tsx` L203–215 muestra etiqueta/placeholder fijo `'USUARIO_SOL o correo@empresa.pe'` independientemente del portal (`SUNAT_DNI`, `EMAIL_CLIENTE`, `SENCICO`, etc.), y su `useModalDraftStore` con `MODAL_ID = 'vault-entry'` sobrescribe el borrador al cambiar de `clientId` (`useModalDraftStore.ts` L76).
5. **`TabNotesTimeline.tsx` (`156`) y `TabDynamicFields.tsx` (`196`):**
   - Carecen de borrador independiente por `clientId`, atajo `Ctrl+Enter` en notas y botón `Descartar cambios` en campos dinámicos.

### 5. Bloque 3 — Inventario de Modales del Shell, `TopBar` y Tablero 0–9

#### A. Auditoría completa de overlays `fixed inset-0` en `apps/desktop/src/renderer/`

| Componente | Archivo y línea actual | Estado actual | Acción en `UAT-12C` |
| :--- | :--- | :--- | :--- |
| `CreateClientModal` | `board-0-9/CreateClientModal.tsx:224` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `AssignRucModal` | `board-0-9/AssignRucModal.tsx:115` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `CollisionWarningDialog` | `board-0-9/CollisionWarningDialog.tsx:53` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| Modal clave rechazada (`RejectedKeyModal`) | `board-0-9/DailyBoardCoordinator.tsx:478` | Inline en coordinador (`539/550`), sin portal | Extraer a `RejectedKeyModal.tsx` + `createPortal` + `useBackdropWheelScroll` |
| `VaultEntryFormModal` | `vault/VaultEntryFormModal.tsx:156` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `TempPassRequestModal` | `vault/TempPassRequestModal.tsx:112` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `LifecycleModal` | `clients/LifecycleModal.tsx:64` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `RestoreCcbakModal` | `admin/RestoreCcbakModal.tsx:117` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `UserInspectorEditModal` | `admin/UserInspectorEditModal.tsx:205` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `UserRoleGuideModal` | `admin/UserRoleGuidanceCard.tsx:236` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `CreateCampaignModal` | `campaigns/CreateCampaignModal.tsx:96` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `SunatScheduleEditorModal` | `campaigns/SunatScheduleEditorModal.tsx:120` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `LinkEvidencePopover` | `campaigns/LinkEvidencePopover.tsx:60` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `BulkPortfolioAssignModal` | `hierarchy/BulkPortfolioAssignModal.tsx:79` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `EmitDirectOrderModal` | `hierarchy/EmitDirectOrderModal.tsx:142` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `OmniSearchModal` | `shell/OmniSearchModal.tsx:113` | Sin portal, `items-start pt-20` | `createPortal(..., document.body)` + `items-center p-4` + `useBackdropWheelScroll` |
| Modal riel Multi-Sesión | `portals/MultiSessionCoordinator.tsx:372` | Sin portal, sin wheel-scroll | `createPortal(..., document.body)` + `items-center` + `useBackdropWheelScroll` |
| `ClientDrawer360Coordinator` | `clients/ClientDrawer360Coordinator.tsx:112` | Sin portal, sin clic fuera ni wheel-scroll | `UAT-12B`: `createPortal(..., document.body)` + `useBackdropClose` + `useBackdropWheelScroll` |
| `PinLockScreen` (`Ctrl+L`) | `shell/PinLockScreen.tsx:60` | Bloqueo de seguridad | **Excluido de clic fuera y scroll de fondo** (portal opcional seguro con `z-[60]`) |
| Modal purga caché offline | `shell/ContingencyReadOnlyBanner.tsx:68` | Bloqueo de seguridad | **Excluido de clic fuera y scroll de fondo** |

*(Referencia ya migrada en `PLAN-UAT-11`: `OnboardingConfirmModal.tsx` y `SuperadminRecoveryModal.tsx` ya utilizan `createPortal(..., document.body)`.)*

#### B. `TopBar.tsx` (`279 / 600` líneas) y Tablero 0–9

1. **`TopBar.tsx` (líneas 126–150 y 274):**
   - El buscador `topbar-omnisearch-trigger` tiene `w-full max-w-md` sin `min-w-0 flex-1`, y el bloque derecho (`L150`) carece de `shrink-0` y `whitespace-nowrap`, mientras que `L274` restringe el nombre del usuario a `max-w-28 truncate` (`112 px`), recortando `"Julio Vasquez Demo"` en `1280x720` y `1366x768`.
2. **Tablero 0–9 y presupuestos críticos de líneas:**
   - **`DailyBoardCoordinator.tsx` (`539 / 550`):** A solo 11 líneas del tope estricto de coordinadores (`550`). Requiere extraer el modal `RejectedKeyModal.tsx` (actualmente 40 líneas inline en `L475–515`) y helpers de exportación CSV (`board-csv-export.ts`) para absorber `salto por dígito`, `Reactivar` rápido, `Activar` rápido y `Guardar y Abrir 360°` manteniendo el coordinador en `<= 510` líneas.
   - **`clients.routes.ts` (`523 / 550`):** A solo 27 líneas del tope de rutas (`550`). Para soportar actualización de `Responsable` / `asignación` desde Ficha 360° y detalle enriquecido en `GET /api/v1/clients/:id` en `UAT-12B`, se extraerán helpers o sub-rutas (`clients-detail-routes.ts`) manteniendo `clients.routes.ts <= 470` líneas.
   - **`CreateClientModal.tsx` (`553 / 600`):** A 47 líneas del límite; con badge Natural/Jurídica, sugerencia/autollenado DNI desde RUC `10...`, campos `Responsable` / `Etiqueta`, botón `Guardar y Abrir 360°` y `createPortal`, superaría `600`. Se extraerán `create-client-helpers.ts` y `CreateClientExtraFields.tsx` para quedar en `<= 450` líneas.
   - **`DynamicClientsTable.tsx` (`307 / 600`):** `<div className="overflow-x-auto">` (L163) carece de altura/scroll propio o manejo sticky de `thead` (`sticky top-0 z-10 bg-slate-50`), faltan `whitespace-nowrap` en `Régimen`, `Estado`, `PLAME / SIRE` y `<th>`, falta resaltado de fila activa con Ficha 360° abierta, y `DynamicTableBulkBar` (`L141`) está arriba en lugar de flotar con `sticky bottom-4`.
   - **`DigitGroupedList.tsx` (`274 / 600`):** Repite `"Sin cronograma cargado"` y el botón `"Campañas y Semáforo"` en cada uno de los 10 bloques (L235–255), carece de `Expandir / Contraer todos`, y muestra grupos vacíos `0 empresas` al filtrar o en `Renta 4ta`.
   - **`ClientRowActions.tsx` (`319 / 600`):** El menú `Lanzar ▾` (`L248`) tiene `w-72` (`288 px`) y `top-7` fijo, recortando nombres largos y saliéndose por debajo en Dígitos 8 y 9.

### 6. Cruce completo con pruebas existentes y presupuestos de líneas

| Archivo de prueba (líneas actuales / 600) | Aserción / selector afectado | Ajuste exacto planificado | Sub-lote |
| :--- | :--- | :--- | :--- |
| `tests/security/blind-login-payload.test.ts` (`409 / 600`) | L258 (`selectTargetFrame`), L357–369 (`AUTHENTICATED` si `executeJavaScript` no encuentra inputs). | Cubrir caso negativo de formulario no encontrado (`LOGIN_FORM_NOT_FOUND` sin marcar `'OK'`), flujo `SUNAT_DNI` (`#btnPorDni` / `#txtDni`) y URLs oficiales con query strings intactos. | `UAT-12A` |
| `tests/security/blind-login-hardening.test.ts` (`340 / 600`) | L153–218 (`createPortalView`, `setWindowOpenHandler`, wildcard `*.sunat.gob.pe`). | Añadir pruebas de `User-Agent` Chrome limpio (cero `Electron/`/`ContabCoreStudio/`), `will-navigate` bloqueando phishing y preservando query strings, y herencia en `did-create-window`. | `UAT-12A` |
| `tests/main/downloads-organizer.test.ts` (`292 / 600`) | L71–142 (`prepareAtomicDownloadTarget` y `SIN_RUC`). | Añadir pruebas de `resolveClientEvidenceRootDir`, `ruc` vacío/espacios -> `SIN_RUC`, y prueba de `PORTAL_OPEN_CLIENT_FOLDER` con respuesta anidada `{ client: { ruc, razon_social } }` + limpieza segura de `SIN_RUC - CLIENTE_<id>` vacío. | `UAT-12A` |
| `tests/renderer/board-and-multisession.test.tsx` (`462 / 600`) | L270–295 (`PortalContextBanner`, `PortalToolsRail`), L359–360 (`portal-banner-update-vault` -> `client-360-panel-vault`). | Conservar `initialTab === 'vault'` cuando se invoca desde `MultiSessionCoordinator`; verificar badges `Iniciando sesión` / `Sesión activa` / botón `Re-inyectar clave` y `title` completo en `PortalToolsRail` (preferiblemente en suite nueva si se acerca a 580 líneas). | `UAT-12A` |
| `tests/renderer/popover-and-drafts-uat10.test.tsx` (`382 / 600`) | L74 (`getBackdrop`), L214–223 (`CreateClientModal`, `UserRoleGuideModal`), L313–315 (`getDraft('vault-entry')`). | `screen.getByTestId` sigue resolviendo portales en `document.body`; si `VaultEntryFormModal` usa clave por `clientId` (`vault-entry:${clientId}`) o sincroniza en `useDrawerDraftStore`, actualizar L313–315 o mantener alias compatible; añadir pruebas de `useBackdropWheelScroll` y exclusión en `PinLockScreen` / purga offline en suite `UAT-12C`. | `UAT-12B` / `UAT-12C` |
| `tests/renderer/ficha360-and-dropdowns-uat08.test.tsx` (`362 / 600`) | L168–206 (`TabTaxSummary` edición/lectura), L220–242 (`TabDynamicFields`), L268–306 (`CreateClientModal`). | Mantener intactos `data-testid` existentes y `<input type="date">` ISO al editar/guardar; verificar fechas `dd/mm/aaaa` solo en lectura; verificar `Asignar RUC` / `Guardar y Abrir 360°` en suite dedicada `UAT-12B` / `UAT-12C`. | `UAT-12B` / `UAT-12C` |
| `tests/renderer/board-09-uat08.test.tsx` (`373 / 600`) | L190–192 (`digit-no-schedule-${otherDigit}`), L207–208 (`digit-go-campaigns-${otherDigit}`), L329 (`dynamic-bulk-bar`). | Actualizar L189–209 para validar el aviso único superior (`board-no-schedule-banner` y `board-no-schedule-go-campaigns`) en lugar de 10 repeticiones por dígito; conservar `data-testid="dynamic-bulk-bar"` aunque se mueva al pie flotante (`sticky bottom-4`). | `UAT-12C` |
| `tests/renderer/onboarding-and-create-client.test.tsx` (`520 / 600`) | L476–519 (`CreateClientModal`). | Preservar `data-testid` existentes y flujo de alta rápida; derivar nuevas pruebas (`Natural/Jurídica`, autocompletado DNI `10...`, `Guardar y Abrir 360°`, `Responsable`/`Etiqueta`) a suite nueva `board-pro-and-modals-uat12.test.tsx`. | `UAT-12C` |
| `tests/renderer/responsive-anti-overflow.test.tsx` (`163 / 600`) | L67–162 (`1280x720`, `1366x768`, `1920x1080`). | Añadir aserción sobre `TopBar` (`topbar-user-role-pill` sin recorte `max-w-28` y buscador flexible `min-w-0 flex-1`). | `UAT-12C` |
| `tests/server/clients-board-batch-uat08.test.ts` (`367 / 600`) | L312–366 (`PATCH /clients/:id`, `GET /clients/:id`). | Ampliar pruebas API para edición de `razonSocial`, `nombreComercial`, `assignedUserId` (asignar/quitar), enriquecimiento de `GET /clients/:id` con `assigned_user_id`/`assigned_user_name` y filtro `UNASSIGNED`. | `UAT-12B` / `UAT-12C` |

---

## (c) Diseño Técnico Detallado por Sub-Lote

### 1. Sub-lote `UAT-12A` — Multi-Sesión SUNAT Real (`Bienvenidos a SUNAT`) y Fix Carpeta de Evidencias (`SIN_RUC`)

#### A. Corrección integral de los 18 portales, OAuth2 SUNAT, User-Agent y navegación segura
1. **Catálogo y URLs vigentes (`apps/desktop/src/server/portals/portals-catalog-data.ts` + `default-portals-config.ts`):**
   - **SUNAT SOL (`01–06`):** Cambiar `launchUrl` base de `SUNAT_SOL_LOGIN_URL` desnudo a la entrada oficial que inicia el flujo OAuth2 completo con `client_id` / `originalUrl` / `redirect_uri` / `state` emitido por SUNAT y permite reutilización SSO directa cuando la partición ya tiene sesión activa:
     - `https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm?pestana=*&agrupa=*`
     - `allowedDomains` unificado para cualquier portal SUNAT: incluir explícitamente `'*.sunat.gob.pe'` (además de mantener listados explícitos `api-seguridad.sunat.gob.pe`, `e-menu.sunat.gob.pe`, `e-renta.sunat.gob.pe`, `renta.sunat.gob.pe`, `api-sire.sunat.gob.pe`, `sire.sunat.gob.pe`, `e-planilla.sunat.gob.pe`, `e-factura.sunat.gob.pe`, `ww1.sunat.gob.pe`, `ww3.sunat.gob.pe`, `e-consultaruc.sunat.gob.pe`) para cubrir toda redirección oficial entre subdominios reales sin bloquear descargas ni constancias.
   - **Nueva Plataforma SUNAT (`07–11`):**
     - `07 SUNAT_NP_DECLARA_FACIL`: `https://e-renta.sunat.gob.pe/loader/recaudaciontributaria/declaracionpago/formularios`
     - `08 SUNAT_NP_SIRE`: `https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm?pestana=*&agrupa=*` (con dominio permitido `*.sunat.gob.pe` / `sire.sunat.gob.pe` / `api-sire.sunat.gob.pe` y `postLoginNavigation` hacia módulo SIRE).
     - `09 SUNAT_NP_RENTA_ANUAL`: `https://renta.sunat.gob.pe/`
     - `10 SUNAT_NP_PLAME`: `https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm?pestana=*&agrupa=*` (módulo PLAME / Nueva Plataforma con `e-planilla.sunat.gob.pe` y `e-renta.sunat.gob.pe` permitidos).
     - `11 SUNAT_NP_LIBERACION_DETRAC`: `https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm?pestana=*&agrupa=*` (Form. 1697 dentro de Mis Trámites y Consultas).
   - **Portales Externos y Consulta (`12–18`):** Verificar y conservar URLs HTTPS vigentes (`afpnet.com.pe`, `onpvirtual.pe/tuzonasegura/login`, `bancaporinternet.bn.com.pe/BNWeb/Inicio`, `casillaelectronica.sunafil.gob.pe/` con `*.sunafil.gob.pe` + `*.sunat.gob.pe`, `rnp.gob.pe/` / `wsaportes.sencico.gob.pe/` con `*.osce.gob.pe` + `*.gob.pe` de RNP/SENCICO, Webmail resuelto por `webmail-resolver.ts`, `e-consultaruc.sunat.gob.pe/cl-ti-itmrconsruc/FrameCriterioBusquedaWeb.jsp`).
   - **Migración automática de `portal_definitions` existentes:** Incrementar `DEFAULT_PORTALS_CONFIG_VERSION` a `'2026.12.05.1'` y añadir `'2026.12.02.1'` a `LEGACY_BUILTIN_PORTALS_VERSIONS` (`default-portals-config.ts` L9–10) para que `seedInitialCatalogs` actualice automáticamente las BD piloto existentes sin tocar configuraciones personalizadas futuras.
2. **User-Agent Chrome limpio, `will-navigate`, query strings intactos y popups PDF (`portal-view-hardening.ts` + `portal-view-manager.ts`):**
   - Construir `buildCleanChromeUserAgent(chromeVersion)` en `portal-view-hardening.ts`: `'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/<major>.0.0.0 Safari/537.36'` (sin `Electron/...` ni `ContabCoreStudio/...`).
   - Aplicar ese User-Agent tanto a `ses.setUserAgent(cleanUa)` (en `hardenedSessions`, una vez por partición `persist:ruc_<RUC>` o `persist:client_<id>`) como a `view.webContents.setUserAgent(cleanUa)` y al `userAgent` de ventanas emergentes.
   - Registrar listener `will-navigate` en cada `WebContentsView`: validar `isAllowedPortalUrl(url, tab.allowedDomains)` sin alterar ni truncar query strings (`?originalUrl=...&state=...&code=...`), emitiendo `onSecurityBlocked` y `event.preventDefault()` únicamente si el dominio escapa a la lista blanca del portal.
   - En `setWindowOpenHandler`: permitir `{ action: 'allow', overrideBrowserWindowOptions: { ... } }` para URLs permitidas (`*.sunat.gob.pe`, `blob:`, `about:blank` usado por formularios POST `target="_blank"` de constancias PDF) y enganchar `did-create-window` (`childWindow.webContents`) para heredar `cleanUa`, ocultar barra de menú, validar `will-navigate` contra `tab.allowedDomains` y conservar la misma `partition` (donde `will-download` ya intercepta PDFs generados en popup hacia `Carpeta_Estudio`).
   - En `PortalViewManager.openOrActivateTab`: si el contribuyente ya tiene sesión abierta (`tab.view`) y alterna entre dos portales que comparten la misma `launchUrl` (por ejemplo `[01] Buzón` ↔ `[02] Ficha RUC` vía `MenuInternet.htm`) o cuando ya está autenticado dentro de `e-menu.sunat.gob.pe`, recargar únicamente si cambió la URL base efectiva o si la vista estaba hibernada/vacía, evitando expulsar sesiones vivas.
3. **Motor de Auto-Login Ciego (`blind-login-injector.ts` + `portal-ipc.ts`):**
   - **Espera acotada de redirección OAuth2 / subframes:** Añadir `waitForPortalDomReady` en `portal-ipc.ts` / `blind-login-injector.ts` (poll corto cada `150 ms` hasta `4_500 ms` máx. tras `loadURL` esperando que aparezca en `mainFrame` o `framesInSubtree` alguno de: `successIndicator`, `captchaSelectors` o el primer input de `loginSteps`). Evita ejecutar la inyección antes de que `e-menu` redirija a `api-seguridad.sunat.gob.pe`.
   - **Soporte `SUNAT_DNI` (4ta Categoría) manteniendo 100 % Zero-Trust:** Propagar `resolvedVaultCode` y `dniTitular` en `PortalInjectServerPayload` y `BlindInjectPayload`. Cuando `resolvedVaultCode === 'SUNAT_DNI'` en un portal `SUNAT_*`, ejecutar pasos `DNI_PASS`: clic en `#btnPorDni` / `button[data-mode='dni']`, llenar `#txtDni` / `input[name='txtDni']` con `usernamePlain || dniTitular`, llenar `#txtContrasena` / `input[type='password']` con `secretBuffer`, y enviar `#btnAceptar` / `button[type='submit']`, zeroizando el buffer en `finally`.
   - **Selectores actualizados del formulario OAuth2 SUNAT:** Ampliar selectores resilientes en `portals-catalog-data.ts`:
     - RUC/SOL: `#btnPorRuc`, `button#btnPorRuc`, `a[href*='loginMenuSol']` (si existiera botón previo), `#txtRuc`, `#txtUsuario`, `#txtContrasena`, `#btnAceptar`, `button#btnAceptar`, `button[type='submit']`.
     - DNI: `#btnPorDni`, `button[data-mode='dni']`, `#txtDni`, `input[name='txtDni']`, `#txtContrasena`, `#btnAceptar`.
     - Éxito: `'e-menu.sunat.gob.pe/cl-ti-itmenu'`, `'MenuInternet.htm'`, `'e-renta.sunat.gob.pe/loader'`, `'api-sire.sunat.gob.pe'`, `'sire.sunat.gob.pe'`, `#divUsuario`, `#iframeApplication`, `#btnSalir`, `.nombre-usuario`.
   - **Cero falsos positivos `'OK'`:** En `executeBlindAutoLogin`, contabilizar cuántos pasos `FILL_FIELD` / `FILL_SECRET` coincidieron en el DOM. Si `!isLoggedIn && filledCount === 0 && !captchaDetected && !errorText`, retornar estado `'FAILED'` con código `'LOGIN_FORM_NOT_FOUND'` sin marcar `healthStatus = 'OK'`, permitiendo que el contador pulse `Re-inyectar clave` o revise manualmente sin contaminar el semáforo de bóveda.
4. **Pulido UX en `PortalToolsRail.tsx` y `PortalContextBanner.tsx`:**
   - Ampliar ancho del rail de `280 px` a `308 px` (`w-[308px]`) o permitir ajuste compacto en 2 líneas limpias (`line-clamp-2 leading-tight`) + `title={`[${num}] ${portal.displayName}`}` en cada botón `portal-item-*`, eliminando el recorte agresivo en `[04]` y `[06]`.
   - Corregir doble resaltado verde: usar `focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/60` en vez de estilos que pinten borde verde permanente en botones inactivos, asegurando que solo `isActive` (`activeTab.portalCode === portal.portalCode`) muestre `border-brand bg-brand text-white`.
   - En `PortalContextBanner.tsx`: mostrar badge de estado explícito en español (`Iniciando sesión`, `CAPTCHA pendiente`, `Sesión activa`) + botón directo **`Re-inyectar clave`** (`data-testid="portal-banner-reinject-btn"`) conectado a `onReinject`.

#### B. Fix P0 de Carpeta de Evidencias (`openClientFolder` + `download-organizer.ts`)
1. **Resolución correcta de `resolveClientMeta` (`apps/desktop/src/main/ipc/portal-ipc.ts`):**
   - Soportar explícitamente la estructura real de `GET /api/v1/clients/:id` (`{ client: { ruc, razon_social } }`) y también DTOs planos (`{ ruc, razonSocial, razon_social }`):
     `const raw = (res.data as { client?: Record<string, unknown> }).client ?? res.data;`
     `const razon = String(raw.razon_social ?? raw.razonSocial ?? '').trim();`
     `const ruc = typeof raw.ruc === 'string' && raw.ruc.trim() ? raw.ruc.trim() : null;`
   - Si `resolveClientMeta` retorna `null` (cliente inexistente o error de red), lanzar error claro en lugar de inventar una carpeta `SIN_RUC - CLIENTE_<id>` cuando sí existe RUC.
2. **Unificación de carpeta cliente en `path-sanitizer.ts` y `download-organizer.ts`:**
   - En `packages/shared/src/utils/path-sanitizer.ts` (L179): normalizar `const rucClean = typeof params.ruc === 'string' ? sanitizeInvisibleSpaces(params.ruc).trim() : '';` y construir `rucPrefix = rucClean.length > 0 ? sanitizeWindowsSegment(rucClean, 11) : 'SIN_RUC'`. Exponer helper puro `buildClientFolderName(ruc: string | null, razonSocial: string): string` reutilizado por `buildCanonicalDownloadPath` y `download-organizer.ts`.
   - En `apps/desktop/src/main/downloads/download-organizer.ts`: crear `resolveClientEvidenceRootDir({ rootPath, ruc, razonSocial })` (evitando el truco de `'expediente.tmp'` con triple `path.dirname`) y `cleanupOrMigrateLegacyClientFolder({ rootPath, clientId, targetDir, ruc })`:
     - Si `ruc` es no nulo (`10038885010`) y existe la carpeta legacy `SIN_RUC - CLIENTE_${clientId.slice(0, 8)}` estrictamente dentro de `rootPath`:
       - Si la carpeta legacy está vacía (0 archivos en su subárbol), eliminarla recursivamente de forma segura (`fs.rmSync`) antes de abrir `targetDir`.
       - Si por uso previo contiene archivos dentro de subcarpetas `YYYY/MM-...`, mover únicamente archivos no colisionantes hacia `targetDir` preservando su estructura relativa y eliminar la carpeta legacy solo si queda vacía.
3. **Feedback UI en `TabObligationsEvidences.tsx`:**
   - Envolver `bridge.openClientFolder({ clientId })` en `try/catch` mostrando `pushToast({ tone: 'error', ... })` si ocurre un error de sistema de archivos.

---

### 2. Sub-lote `UAT-12B` — Ficha Integral 360° Completa, Clic Fuera y Borradores Independientes de 5 Minutos

#### A. Portal, cierre al clic fuera y scroll de fondo en `ClientDrawer360Coordinator.tsx`
1. Renderizar `ClientDrawer360Coordinator` dentro de `createPortal(..., document.body)` con `useBackdropClose(onClose)` y `useBackdropWheelScroll()` sobre el backdrop `z-40` para permitir cerrar al clic fuera (sin cierre accidental al arrastrar texto) y desplazarse por el tablero de fondo al girar la rueda sobre el área oscura, manteniendo bloqueada la propagación cuando la rueda gira dentro del panel derecho del drawer.

#### B. Persistencia temporal independiente por `clientId` (`useDrawerDraftStore.ts`, TTL `300_000 ms`, CERO autoguardado)
1. **Store dedicado `apps/desktop/src/renderer/hooks/useDrawerDraftStore.ts`:**
   - Indexado estrictamente por `clientId` (`Record<string, ClientDrawerDraftEntry>`), con `timerId` y `expiresAtMs` independientes por empresa.
   - `markDrawerOpen(clientId)`: pausa y limpia `timerId` de ese `clientId` sin tocar los temporizadores de otras empresas cerradas.
   - `markDrawerClosed(clientId, ttlMs = 300_000)`: nunca dispara `PATCH` ni `POST` a SQLite; si hay datos sin guardar (edición abierta en Resumen, borrador de nota, cambios dinámicos o borrador Zero-Trust de Bóveda), programa expiración individual de `300_000 ms` solo para ese `clientId`.
   - `saveDrawerDraft(clientId, patch)` / `clearDrawerSection(clientId, section)` / `clearClientDrawerDraft(clientId)` / `clearAllDrawerDrafts()`:
     - Filtra estrictamente secretos (`sanitizeDraftData` heredado o compartido desde `useModalDraftStore.ts`) de forma que **`vaultModal` jamás almacene `plaintextSecret` ni contraseñas en claro** (solo `mode`, `entryId`, `portalCode`, `usernamePlain`, `label`).
     - Limpieza total inmediata en `AppShellCoordinator` al cambiar de usuario (`prevUserIdRef.current !== currentUser.id`) y en `useAuthSessionStore.clearAuthenticatedSession` (cierre de sesión).
2. **Restauración exacta al reabrir la misma empresa dentro de 5 minutos:**
   - **Pestaña activa (`1..5`):** Se restaura `activeTab` salvo cuando el invocador solicite explícitamente un salto directo de acción (p. ej. `initialTab === 'vault'` desde el banner de error en Multi-Sesión).
   - **`1. Resumen` (`TabTaxSummary.tsx`):** Si `editing` estaba abierto con cambios, reabre en modo edición con todos los campos editados, insignia discreta `Borrador sin guardar` (`data-testid="summary-unsaved-badge"`) y botón **`Descartar cambios`** (`data-testid="summary-discard-draft-btn"`) junto a `Guardar Cambios`. Guardar o pulsar `Descartar cambios` limpia inmediatamente el borrador de `summary`.
   - **`3. Notas` (`TabNotesTimeline.tsx`):** Conserva `content` y `noteType`, y añade atajo `Ctrl+Enter` (`Cmd+Enter` en macOS) en el `<textarea>` para enviar la nota sin usar el mouse.
   - **`5. Dinámicos` (`TabDynamicFields.tsx`):** Conserva `draftValues` modificados sin guardar por `clientId` y añade botón **`Descartar cambios`** (`data-testid="client-dynamic-discard-btn"`) que restaura los valores reales de SQLite y limpia el borrador.
   - **`2. Bóveda` (`TabVaultEntries.tsx` + `VaultEntryFormModal.tsx`):** Usa clave independiente por `clientId` (`vault-entry:${clientId}` en `useModalDraftStore` o `vaultModal` en `useDrawerDraftStore`) conservando `portalCode`, `usernamePlain` y `label` sin guardar jamás `plaintextSecret`.

#### C. Mejoras funcionales en `1. Resumen` y `2. Bóveda`
1. **Edición de `Razón Social`, `Nombre Comercial`, `Responsable` y `Etiquetas` (`clients.routes.ts` + `client-queries.ts` + `TabTaxSummary.tsx`):**
   - **Backend (`clients-detail-routes.ts` / `clients.routes.ts` + `client-queries.ts`):**
     - Enriquecer `GET /api/v1/clients/:id` usando `enrichClientListRows` (o consulta directa de asignación activa) para retornar también `assigned_user_id`, `assigned_user_name` e `is_assigned_to_current_user` dentro de `client`, evitando que `mapClientDetailToBundle` pierda al responsable al abrir Ficha 360°.
     - Extender `PatchClientSchema` con `assignedUserId: z.string().uuid().nullable().optional()` y `tagIds: z.array(z.string().uuid()).optional()` (o sincronizarlos atómicamente en `applyClientPatchTx` dentro de la misma transacción inmediata de `PATCH /api/v1/clients/:id`: si `assignedUserId === null`, revocar `PRIMARY_ACCOUNTANT` activo; si es UUID, llamar `executeClientsAssign(..., replacePrimary: true)`; si `tagIds` viene definido, reemplazar `client_tag_links` y emitir `sync:delta` / auditoría). Verificar antes que `assignedUserId` exista activo en `users`.
   - **Puente y Store (`desktop-bridge-types.ts`, `desktop-bridge.ts`, `useWorkspaceLoader.ts`, `ClientDrawer360Coordinator.tsx`):**
     - Ampliar `UpdateClientSummaryPatch` con `razonSocial?: string`, `nombreComercial?: string | null`, `assignedUserId?: string | null` y `tagIds?: string[]`.
     - Sincronizar `razonSocial`, `nombreComercial`, `assignedUserId`, `assignedUserName`, `isAssignedToCurrentUser` y `tags` en `updateClientRecord` para refrescar en vivo el Tablero 0–9 y la cabecera del Drawer 360°.
     - Corregir `mapClientDetailToBundle` (`useWorkspaceLoader.ts` L134) para reflejar siempre `tags` incluso cuando quede vacío (`[]`).
   - **UI `TabTaxSummary.tsx` (modularizado en `TaxSummaryReadView.tsx` + `TaxSummaryEditForm.tsx`):**
     - En lectura: mostrar `Nombre Comercial`, `Responsable`, `Etiquetas`, formatear todas las fechas (`sireAfectoDesde`, `acreditacionMypeFecha`, `fechaInicio`) con helper peruano `formatPeruShortDate` (`dd/mm/aaaa`, ej. `21/10/2010`), y añadir botón **`Copiar Ficha Rápida`** (`data-testid="summary-copy-quick-btn"`) que copia `${client.razonSocial} · RUC: ${client.ruc ?? 'SIN RUC'} · Régimen: ${formatTaxRegimeLabel(client.regimen)} · Dirección: ${detail.direccion ?? 'No registrada'}` + `Toast` confirmatorio (cero claves).
     - En edición: agregar inputs para `Razón Social`, `Nombre Comercial`, selector `Responsable` (`Sin asignar` o usuario activo de `listAssignableUsers`) y selector múltiple/chips de `Etiquetas` (con creación rápida inline vía `POST /api/v1/tags` o selección de catálogo `listTags`).
2. **Mejoras en `2. Bóveda` (`TabVaultEntries.tsx`, `MemorySecretRevealRow.tsx`, `BlindActionRow.tsx`, `VaultHealthBadge.tsx`, `VaultEntryFormModal.tsx`):**
   - Ordenamiento determinístico en `TabVaultEntries.tsx`: `SUNAT_SOL` siempre primero (y cuando `client.regimen === '4TA'`, `SUNAT_DNI` inmediatamente prioritario junto a `SUNAT_SOL`), seguido alfabéticamente por etiqueta legible (`formatVaultPortalLabel`).
   - En `MemorySecretRevealRow.tsx` (y tarjetas de bóveda):
     - Sustituir `'---'` por `'No requerido'` (para portales sin usuario obligatorio como `SENCICO` o cuando `usernamePlain` es nulo) o `'Sin usuario'`.
     - Añadir botón 1-clic **`Copiar Usuario / Correo`** junto al usuario (`toast` confirmatorio; solo visible en filas autorizadas a ver metadatos planos, respetando Zero-Leak DOM en `BlindActionRow.tsx` donde el usuario sigue enmascarado).
     - Añadir botón directo **`Abrir portal`** (`data-testid="vault-open-portal-btn-${entry.portalCode}"`) conectado a `onLaunchBlind(entry)` mapeando cada `VaultPortalCode` (`SUNAT_SOL` → portal por defecto según régimen, `SUNAT_DNI` → `SUNAT_SOL_SEE`/`SUNAT_SOL_BUZON` con `preferAlternative: true`, `AFPNET` → `EXT_AFPNET`, `ONP` → `EXT_ONP`, `DETRACCIONES_BN` → `EXT_BN_DETRACCIONES`, `SUNAFIL` → `EXT_SUNAFIL` con `preferAlternative: true`, `RNP_OSCE` / `SENCICO` → `EXT_RNP_OSCE_SENCICO` con `dualChoice`, `EMAIL_CLIENTE` → `EXT_EMAIL_CLIENTE`).
   - En `VaultHealthBadge.tsx`: añadir `InfoTip` / `title` claro en `SIN_VERIFICAR`: *"Credencial guardada; se marcará como Válida al confirmar ingreso en el portal"*.
   - En `VaultEntryFormModal.tsx`: mapa de etiqueta y placeholder dinámico para el campo Usuario según `portalCode` (`SUNAT_DNI` → `"DNI de 8 dígitos"` / `"Ej. 40123456"`, `EMAIL_CLIENTE` → `"Correo electrónico"` / `"contabilidad@empresa.pe"`, `SUNAT_SOL` → `"Usuario SOL"` / `"Ej. MODDATOS"`, `DETRACCIONES_BN` → `"Usuario / Cuenta BN"` / `"Ej. 00-631-045123"`, `SENCICO` → `"Usuario (opcional / no requerido)"`, etc.).

---

### 3. Sub-lote `UAT-12C` — Modales Siempre Centrados con Scroll de Fondo, `TopBar`, Tablero 0–9 Pro, `CreateClientModal` y Empaquetado Dual

#### A. Portales globales a `document.body` y scroll de fondo (`useBackdropClose.ts` + 17 modales/diálogos)
1. **Extender `useBackdropClose.ts` (o agregar `useBackdropWheelScroll` integrado):**
   - `useBackdropClose(onClose, enabled = true, { forwardWheel = true })`: añade `onWheel` sobre el backdrop. Cuando `e.target === e.currentTarget` (cursor sobre el fondo oscuro, fuera de la tarjeta del diálogo), localiza `<main>` (`document.querySelector('main[data-shell-scroll="true"]')` o `document.querySelector('main')` con overflow vertical) y aplica `scrollTop += e.deltaY` (respetando `scrollBy` cuando esté disponible). Cuando el evento ocurre dentro del modal (`e.target !== e.currentTarget`), no interfiere con el scroll propio de la tarjeta.
2. **Migración a `createPortal(..., document.body)` + `fixed inset-0 z-50 flex items-center justify-center`:**
   - Aplicar a los **14 modales nombrados** (`CreateClientModal`, `AssignRucModal`, `VaultEntryFormModal`, `RestoreCcbakModal`, `CreateCampaignModal`, `SunatScheduleEditorModal`, `EmitDirectOrderModal`, `UserInspectorEditModal`, `OmniSearchModal`, `UserRoleGuideModal`, `CollisionWarningDialog`, `LifecycleModal`, `BulkPortfolioAssignModal`, `TempPassRequestModal`) más `RejectedKeyModal`, `LinkEvidencePopover` y el modal del riel en `MultiSessionCoordinator`.
   - En `OmniSearchModal`: centrar verticalmente (`items-center p-4`) manteniendo `max-w-[640px]` y `z-50`.
   - Preservar clases `.animate-modal-enter` / `.animate-popover-enter` en los elementos `<form>` / contenedores internos esperados por `commercial-polish-uat09.test.tsx`.
   - **Exclusión de seguridad obligatoria:** `PinLockScreen.tsx` y el modal de purga en `ContingencyReadOnlyBanner.tsx` NO usan `useBackdropClose` ni `onWheel` forwarding.

#### B. Fix de recorte en `TopBar.tsx`
1. En `apps/desktop/src/renderer/features/shell/TopBar.tsx`:
   - Contenedor del buscador `topbar-omnisearch-trigger`: `min-w-0 flex-1 max-w-md` (permitiendo encogerse limpiamente en `1280x720` y `1366x768` antes de comprimir el nombre de usuario).
   - Contenedor de acciones derechas (`L150`): `flex shrink-0 items-center gap-1.5 xl:gap-2` con `whitespace-nowrap` en los badges (`topbar-transport-badge`, `topbar-server-1click-btn`, `topbar-pin-lock-btn`, `topbar-user-role-pill`).
   - Reemplazar `max-w-28 truncate` en el nombre del usuario (`L274`) por `max-w-[200px] truncate` (o `whitespace-nowrap` hasta `220 px`) con `title` completo para que `"Julio Vasquez Demo"` se muestre completo a `1280x720` y `1366x768`.

#### C. Tablero 0–9 y `Tabla Dinámica` Pro (Productividad Contable)
1. **`DynamicClientsTable.tsx`:**
   - Envolver la tabla en un contenedor con scroll propio controlado (`max-h-[calc(100vh-290px)] overflow-auto`) o header `sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#cbd5e1]`.
   - Añadir `whitespace-nowrap` en todos los `<th>` y en las celdas de `Régimen`, `Estado`, `PLAME / SIRE` y `RUC` (eliminando saltos a 2 líneas como `Suspendido Temporal` o `PLAME / SIRE`).
   - Hover suave (`hover:bg-brand-soft/70 transition-colors`) y resaltado sincronizado cuando `activeClientIdFor360 === client.id` (`bg-brand-soft ring-1 ring-inset ring-brand/50`).
   - Mover `DynamicTableBulkBar` debajo de la tabla con `sticky bottom-4 z-20 mx-3 mb-3 rounded-lg border shadow-lg` para que flote visible al seleccionar filas en tablas extensas.
2. **`DigitGroupedList.tsx`:**
   - Eliminar las 10 repeticiones de `"Sin cronograma cargado"` y botones por dígito (`L235–255`), reemplazándolas por **1 único aviso discreto superior** (`data-testid="board-no-schedule-banner"`) cuando `showDueDates` es verdadero y no haya cronograma cargado para el periodo (`Object.keys(dueDatesByDigit ?? {}).length === 0`), con un solo enlace `data-testid="board-no-schedule-go-campaigns"` hacia `Campañas y Semáforo`.
   - Añadir barra superior compacta con:
     - Botón **`Expandir todos / Contraer todos`** (`data-testid="board-toggle-all-digits-btn"`).
     - **Barra de salto rápido por dígito** (`Todos · 0 · 1 · 2 · 3 · 4 · 5 · 6 · 7 · 8 · 9`, `data-testid="board-digit-jump-${d}"`) integrada con `filters.digitFilter` (mostrando conteos o resaltando el dígito seleccionado).
   - Ocultar grupos de dígito con `0 empresas` cuando haya cualquier filtro activo (`hasSecondaryFilters || filters.digitFilter !== 'ALL'`) o dentro de la pestaña `Renta 4ta` (`activeTab === 'RENTA_4TA'`).
   - Resaltar la fila sincronizada con `activeClientIdFor360 === client.id`.
3. **Acciones rápidas, filtros operativos y exportación CSV segura (`BoardFiltersBar.tsx`, `board-filters.ts`, `ClientRowActions.tsx`, `PortalLaunchMenu.tsx`, `board-csv-export.ts`):**
   - **Copiar RUC en 1 clic** en cada fila (`DigitGroupedList` y `DynamicClientsTable`) con `stopPropagation` y `Toast` (`"RUC copiado al portapapeles"`).
   - **Menú `Lanzar ▾` inteligente (`PortalLaunchMenu.tsx`):** Ancho `w-[340px]`, `title` completo en cada ítem y cálculo de espacio disponible debajo del botón (`getBoundingClientRect().bottom + 300 > window.innerHeight`) para abrir hacia arriba (`bottom-7`) en filas inferiores (Dígitos 8 y 9).
   - **Botón rápido `Activar`** en filas `EN_TRAMITE` que ya tienen RUC asignado + insignia discreta de antigüedad `En Trámite · N d` (`daysInTramite`), ejecutando activación directa auditada vía `assignClientRuc({ clientId, ruc, activateFromTramite: true })` (protegido por RBAC admin y no-offline).
   - **Botón rápido `Reactivar`** en filas `SUSPENDIDO_TEMPORAL` (abriendo `LifecycleModal` pre-configurado a `ACTIVO` para registrar motivo obligatorio de auditoría en 1 clic).
   - **Filtro `Régimen` en `Renta 4ta`:** Ocultar o deshabilitar explícitamente `filter-regimen` dentro de `activeTab === 'RENTA_4TA'` (y limpiar `regimen: 'ALL'` al entrar a `Renta 4ta`).
   - **Filtro `Responsable` con opción `Sin asignar`** (`'UNASSIGNED'`): filtrar filas donde `!c.assignedUserId && !c.assignedUserName`.
   - **Filtro de salud `Clave SOL`** (`solHealthFilter: 'ALL' | 'READY' | 'MISSING' | 'REJECTED'` — `Todas / Lista / Sin clave / Rechazada`), alineado con `resolveSolHealthMeta`.
   - **Exportar listado filtrado a CSV (`board-csv-export.ts`):** Botón `Exportar CSV` (`data-testid="board-export-csv-btn"`) en `BoardFiltersBar.tsx`. Exporta únicamente columnas de directorio operativo (`Dígito`, `RUC`, `Razón Social`, `Nombre Comercial`, `DNI Titular`, `Régimen`, `Estado`, `Posible Retorno`, `PLAME`, `SIRE`, `PRICO`, `Responsable`, `Etiquetas`, `Estado Clave SOL`) con UTF-8 BOM para Excel en Windows, protección contra inyección de fórmulas CSV (`^[=+\-@\t\r]` prefijado con `'`), **cero contraseñas ni usuarios de bóveda**, respetando el listado ya filtrado por RBAC/cartera del usuario activo.

#### D. Mejoras en `CreateClientModal.tsx` (modularizado con `CreateClientExtraFields.tsx` + `create-client-helpers.ts`)
1. Bloquear explícitamente `Estado Inicial` en `En Trámite` cuando `En Trámite (sin RUC)` esté marcada (`disabled={form.enTramite}` + leyenda explicativa clara y deshabilitación coherente si no hay RUC).
2. Validación en vivo de RUC con badge diferenciado: `RUC válido · Dígito X · Persona Natural` (prefijo `10`, `15`, `17`) o `RUC válido · Dígito X · Persona Jurídica` (prefijo `20`).
3. Cuando el RUC válido empiece por `10` (11 dígitos) y `DNI del Titular` esté vacío, autocompletar `dniTitular` con `ruc.slice(2, 10)` (y si `dniTitular` ya tenía otro valor distinto, mostrar botón rápido `"Usar DNI ${ruc.slice(2, 10)}"`).
4. Añadir campos opcionales rápidos de **`Responsable`** (select de `assignableUsers`) y **`Etiqueta`** (input/select con `datalist` de `availableTags`).
5. Añadir botón secundario **`Guardar y Abrir 360°`** (`data-testid="create-client-save-open-360-btn"`) que registra el contribuyente, asigna responsable/etiqueta/SOL iniciales y abre inmediatamente su `ClientDrawer360Coordinator`.

#### E. Cierre con empaquetado dual
- Ejecutar compilación dual completa `npm run dist:commercial` + `npm run dist:pilot` + `node scripts/verify-build-hygiene.mjs` verificando `MIGRATION_001_PACKAGED=True`, `MIGRATION_002_PACKAGED=True`, `MIGRATION_003_PACKAGED=True` y cero fugas.

---

## (d) Mapa Exacto de Archivos a Crear/Modificar por Sub-Lote y Presupuesto de Líneas

### Sub-lote `UAT-12A` — Multi-Sesión SUNAT Real + Fix Carpeta Evidencias `SIN_RUC`

| Archivo | Acción | Líneas actuales | Límite | Líneas finales est. | Propósito exacto |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `apps/desktop/src/server/portals/portals-catalog-data.ts` | Modificado | 397 | 600 | 480 | URLs oficiales OAuth2 de entrada para `01–06` SOL y `07–11` Nueva Plataforma, `*.sunat.gob.pe`, selectores RUC/SOL ampliados y éxito ampliado. |
| `apps/desktop/src/server/portals/default-portals-config.ts` | Modificado | 86 | 600 | 86 | Subir `DEFAULT_PORTALS_CONFIG_VERSION` a `'2026.12.05.1'` e incluir `'2026.12.02.1'` en `LEGACY_BUILTIN_PORTALS_VERSIONS`. |
| `apps/desktop/src/main/windows/portal-view-hardening.ts` | Creado | 0 | 600 | 145 | Helper de User-Agent Chrome Windows limpio, guardia `will-navigate` preservando query strings, `createDefaultElectronPortalView` y hardening `did-create-window`. |
| `apps/desktop/src/main/windows/portal-view-manager.ts` | Modificado | 585 | 600 | 537 | Integrar `portal-view-hardening.ts`, aplicar UA limpio en `session` y `webContents`, evitar recarga destructiva si la URL SSO base no cambió y soportar popups PDF. |
| `apps/desktop/src/main/security/blind-login-injector.ts` | Modificado | 373 | 600 | 526 | Añadir espera acotada DOM OAuth2/subframes (`waitForPortalDomReady`), soporte `resolvedVaultCode === 'SUNAT_DNI'` (`DNI_PASS`) y evitar falso positivo `AUTHENTICATED`/`OK` cuando `filledCount === 0` (`LOGIN_FORM_NOT_FOUND`). |
| `apps/desktop/src/main/ipc/portal-ipc.ts` | Modificado | 371 | 600 | 451 | Corregir `resolveClientMeta` (`res.data.client ?? res.data`, `razon_social`/`razonSocial`), recarga limpia de página neutra al re-inyectar, propagar `resolvedVaultCode`/`dniTitular` y unificar `PORTAL_OPEN_CLIENT_FOLDER` + limpieza de `SIN_RUC - CLIENTE_<id>`. |
| `packages/shared/src/utils/path-sanitizer.ts` | Modificado | 293 | 600 | 306 | Exportar `buildClientFolderName(ruc, razonSocial)` y normalizar `ruc` vacío/espacios a `'SIN_RUC'`. |
| `apps/desktop/src/main/downloads/download-organizer.ts` | Modificado | 275 | 600 | 372 | Añadir `resolveClientEvidenceRootDir` y `cleanupOrMigrateLegacyClientFolder` para carpetas huérfanas `SIN_RUC - CLIENTE_<id>`. |
| `apps/desktop/src/renderer/features/portals/PortalToolsRail.tsx` | Modificado | 277 | 600 | 279 | Ajustar ancho `w-[308px]` / `line-clamp-2` sin truncado agresivo en `[04]` y `[06]`, `title` completo y foco `focus-visible` + `blur()` sin doble resaltado verde. |
| `apps/desktop/src/renderer/features/portals/PortalContextBanner.tsx` | Modificado | 129 | 600 | 174 | Badges claros `Iniciando sesión`, `CAPTCHA pendiente`, `Sesión activa` y botón `Re-inyectar clave`. |
| `apps/desktop/src/renderer/features/portals/MultiSessionCoordinator.tsx` | Modificado | 440 | 550 | 448 | Conectar `onReinject` en `PortalContextBanner` y manejar fallback de error en `handleOpenFolder`. |
| `apps/desktop/src/renderer/features/clients/TabObligationsEvidences.tsx` | Modificado | 170 | 600 | 183 | Manejar error con `Toast` al pulsar `Abrir Carpeta`. |
| `tests/security/blind-login-payload.test.ts` | Modificado | 409 | 600 | 519 | Probar migración `'2026.12.02.1'` -> `'2026.12.05.1'`, URLs OAuth2, `LOGIN_FORM_NOT_FOUND` sin falso `'OK'`, flujo `SUNAT_DNI` y `waitForPortalDomReady`. |
| `tests/security/blind-login-hardening.test.ts` | Modificado | 340 | 600 | 519 | Probar UA Chrome limpio, `will-navigate` con query strings, `did-create-window`, SSO sin recarga y reinyeccion sobre página neutra. |
| `tests/main/downloads-organizer.test.ts` | Modificado | 292 | 600 | 367 | Probar `resolveClientEvidenceRootDir`, `PORTAL_OPEN_CLIENT_FOLDER` con `{ client: { ruc, razon_social } }` y limpieza/migración de `SIN_RUC - CLIENTE_<id>`. |
| `tests/server/lan-updater-hotreload.test.ts` | Modificado | 450 | 600 | 451 | Alinear expectativa de `seedInitialCatalogs` contra `DEFAULT_PORTALS_CONFIG_VERSION` (`'2026.12.05.1'`). |
| `tests/renderer/board-and-multisession.test.tsx` | Modificado | 462 | 600 | 512 | Probar `PortalToolsRail` sin recorte ni doble foco, badges/botón `Re-inyectar clave` en `PortalContextBanner` y `Toast` de error al abrir carpeta. |

### Sub-lote `UAT-12B` — Ficha 360° Completa, Clic Fuera y Borradores Independientes 5 Minutos

| Archivo | Acción | Líneas iniciales | Límite | Líneas reales | Propósito exacto |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `apps/desktop/src/server/db/client-queries.ts` | Modificado | 441 | 600 | 471 | Ampliar `PatchClientSchema` con `assignedUserId`/`tagIds`, helper de sincronización de responsable/etiquetas y lectura de detalle enriquecido. |
| `apps/desktop/src/server/routes/clients-detail-routes.ts` | Creado | 0 | 600 | 193 | Extraer `GET/PATCH /api/v1/clients/:id`, `POST /notes`, `PUT /tags`, `PUT /custom-values` para descongestionar `clients.routes.ts`. |
| `apps/desktop/src/server/routes/clients.routes.ts` | Modificado | 523 | 550 | 381 | Delegar rutas de detalle/edición hacia `clients-detail-routes.ts` manteniendo el coordinador de rutas bajo `450` líneas. |
| `apps/desktop/src/renderer/hooks/useDrawerDraftStore.ts` | Creado | 0 | 600 | 202 | Store Zustand por `clientId` (TTL `300_000 ms` independiente al cerrar, pausado abierto, Zero-Trust, limpieza en logout/cambio usuario/guardar/descartar). |
| `apps/desktop/src/renderer/services/desktop-bridge-types.ts` | Creado | 0 | 600 | 155 | Extraer `UpdateClientSummaryPatch` (con `razonSocial`, `nombreComercial`, `assignedUserId`, `tagIds`), `ClientDetailPayloadDto` y `DesktopBridgeContract`. |
| `apps/desktop/src/renderer/services/desktop-bridge-fallbacks.ts` | Modificado | 582 | 600 | 471 | Re-exportar tipos desde `desktop-bridge-types.ts` reduciendo tamaño bajo `480` líneas. |
| `apps/desktop/src/renderer/services/desktop-bridge.ts` | Modificado | 439 | 600 | 467 | Propagar nuevos campos en `updateClientSummary` y fallback de `loadClientDetailRaw`. |
| `apps/desktop/src/renderer/services/ui-labels.ts` | Modificado | 428 | 600 | 565 | Añadir `formatPeruShortDate` (`dd/mm/aaaa`), mapeo de `VaultPortalCode` hacia `OfficialPortalCode` y etiquetas de usuario dinámicas de Bóveda. |
| `apps/desktop/src/renderer/hooks/useWorkspaceLoader.ts` | Modificado | 288 | 600 | 288 | Preservar `assignedUserId`/`assignedUserName`/`isAssignedToCurrentUser` al hidratar Ficha 360° y sincronizar lista vacía `tags: []`. |
| `apps/desktop/src/renderer/features/shell/AppShellCoordinator.tsx` | Modificado | 449 | 550 | 456 | Purgar `useDrawerDraftStore` al cambiar de usuario; respetar `drawerInitialTab` explícito vs restaurado. |
| `apps/desktop/src/renderer/hooks/useAuthSessionStore.ts` | Modificado | 267 | 600 | 272 | Purgar `useDrawerDraftStore.getState().clearAllDrafts()` en `clearAuthenticatedSession`. |
| `apps/desktop/src/renderer/features/clients/ClientDrawer360Coordinator.tsx` | Modificado | 398 | 550 | 444 | `createPortal(..., document.body)`, `useBackdropClose` + scroll de fondo, conexión a `useDrawerDraftStore`, sincronización de `razonSocial`/`nombreComercial`/`Responsable`/`Etiquetas`, y `Abrir portal` por `entry` de Bóveda. |
| `apps/desktop/src/renderer/features/clients/TaxSummaryReadView.tsx` | Creado | 0 | 600 | 326 | Vista lectura de `1. Resumen` con fechas `dd/mm/aaaa`, `Nombre Comercial`, `Responsable`, `Etiquetas` y botón `Copiar Ficha Rápida` (cero claves). |
| `apps/desktop/src/renderer/features/clients/TaxSummaryEditForm.tsx` | Creado | 0 | 600 | 420 | Formulario edición con `Razón Social`, `Nombre Comercial`, `Responsable`, `Etiquetas`, badge `Borrador sin guardar` y botón `Descartar cambios`. |
| `apps/desktop/src/renderer/features/clients/TabTaxSummary.tsx` | Modificado | 486 | 600 | 278 | Orquestar `TaxSummaryReadView` y `TaxSummaryEditForm` conectados al borrador por `clientId`. |
| `apps/desktop/src/renderer/features/clients/TabVaultEntries.tsx` | Modificado | 200 | 600 | 223 | Ordenar `SUNAT_SOL` siempre primero (`SUNAT_DNI` prioritario en `4TA`), luego alfabético; pasar `onLaunchBlind` por tarjeta y `clientRegimen`. |
| `apps/desktop/src/renderer/features/vault/VaultAccessController.tsx` | Modificado | 147 | 600 | 148 | Propagar `onLaunchBlind` hacia `MemorySecretRevealRow` además de `BlindActionRow`. |
| `apps/desktop/src/renderer/features/vault/MemorySecretRevealRow.tsx` | Modificado | 305 | 600 | 359 | Botón 1-clic `Copiar Usuario`, texto `'No requerido'`/`'Sin usuario'` en vez de `'---'`, y botón directo `Abrir portal`. |
| `apps/desktop/src/renderer/features/vault/VaultHealthBadge.tsx` | Modificado | 21 | 600 | 36 | Tooltip / `InfoTip` explicativo en badge `Sin verificar`. |
| `apps/desktop/src/renderer/features/vault/VaultEntryFormModal.tsx` | Modificado | 282 | 600 | 290 | Etiqueta y placeholder dinámico según portal (`SUNAT_DNI`, `EMAIL_CLIENTE`, `SUNAT_SOL`, `SENCICO`, etc.) + borrador independiente por `clientId` sin secretos. |
| `apps/desktop/src/renderer/features/clients/TabNotesTimeline.tsx` | Modificado | 156 | 600 | 192 | Borrador persistente por `clientId` (`content` + `noteType`) y atajo `Ctrl+Enter` para guardar nota. |
| `apps/desktop/src/renderer/features/clients/TabDynamicFields.tsx` | Modificado | 196 | 600 | 249 | Borrador persistente por `clientId` y botón `Descartar cambios`. |
| `tests/server/clients-board-batch-uat08.test.ts` | Modificado | 367 | 600 | 411 | Probar edición `razonSocial`, `nombreComercial`, `assignedUserId` y detalle enriquecido en `GET /clients/:id`. |
| `tests/renderer/ficha360-drafts-and-vault-uat12.test.tsx` | Creado | 0 | 600 | 523 | Suite integral para clic fuera en Drawer 360°, TTL 5 min independiente por `clientId` (cero autoguardado), `1. Resumen` (`dd/mm/aaaa`, `Copiar Ficha Rápida`, `Responsable`, `Etiquetas`), `2. Bóveda` (`SUNAT SOL` primero, `No requerido`, `Abrir portal`, placeholder dinámico), `Ctrl+Enter` en Notas y `Descartar cambios` en Dinámicos. |

### Sub-lote `UAT-12C` — Modales Centrados con Scroll de Fondo, `TopBar`, Tablero 0–9 Pro, `CreateClientModal` y Empaquetado Dual

| Archivo | Acción | Líneas iniciales | Límite | Líneas reales | Propósito exacto |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `apps/desktop/src/renderer/components/useBackdropClose.ts` | Modificado | 61 | 600 | 63 | Fallback a `main` si `data-shell-scroll="true"` no está presente, conservando `forwardWheel = true` sin afectar exclusiones. |
| `apps/desktop/src/renderer/features/clients/LifecycleModal.tsx` | Modificado | 145 | 600 | 156 | Soportar `initialReason` editable y `clientName` para flujo `Reactivar` desde Tablero 0–9. |
| 15 modales restantes del Shell + `MultiSessionCoordinator.tsx` | Modificado | — | <=550/600 | 110..454 | Migrar a `createPortal(..., document.body)` con `fixed inset-0 flex items-center justify-center` (`OmniSearchModal` en `items-center p-4`) y `useBackdropClose` (excluyendo `PinLockScreen` y purga offline). |
| `apps/desktop/src/renderer/features/board-0-9/RejectedKeyModal.tsx` | Creado | 0 | 600 | 71 | Modal extraído desde `DailyBoardCoordinator.tsx` con `createPortal(..., document.body)` y `useBackdropClose`. |
| `apps/desktop/src/renderer/features/shell/TopBar.tsx` | Modificado | 279 | 600 | 284 | Buscador flexible `min-w-0 flex-1 max-w-md`, contenedor derecho `shrink-0` y nombre completo visible hasta `200 px` sin recorte en `1280x720` y `1366x768`. |
| `apps/desktop/src/renderer/hooks/workspace-tab-policy.ts` | Modificado | 255 | 600 | 259 | Añadir `digitFilter: number \| 'ALL'` y `solHealthFilter: 'ALL' \| 'READY' \| 'MISSING' \| 'REJECTED'` en `BoardFiltersState` y `createInitialBoardFilters`. |
| `apps/desktop/src/renderer/hooks/useWorkspaceStore.ts` | Modificado | 308 | 600 | 309 | Limpiar `regimen: 'ALL'` al cambiar a pestaña `RENTA_4TA` y resetear nuevos filtros en `resetFilters`. |
| `apps/desktop/src/renderer/features/board-0-9/board-filters.ts` | Modificado | 147 | 600 | 330 | Soportar `digitFilter`, `responsibleUserId === 'UNASSIGNED'`, `solHealthFilter`, `resolveClientSolHealthKey`, copia 1-clic RUC y helpers puros de tablero. |
| `apps/desktop/src/renderer/features/board-0-9/board-csv-export.ts` | Creado | 0 | 600 | 94 | Generador puro de CSV operativo seguro (UTF-8 BOM, protección anti-fórmulas, cero secretos/claves de bóveda) + descarga en navegador. |
| `apps/desktop/src/renderer/features/board-0-9/BoardFiltersBar.tsx` | Modificado | 342 | 600 | 373 | Ocultar `Régimen` en `Renta 4ta`, agregar `Sin asignar`, filtro `Clave SOL` y botón `Exportar CSV`. |
| `apps/desktop/src/renderer/features/board-0-9/PortalLaunchMenu.tsx` | Creado | 0 | 600 | 135 | Menú `Lanzar ▾` extraído a `w-[340px]`, `title` completo y apertura inteligente hacia arriba (`bottom-7`) en filas inferiores. |
| `apps/desktop/src/renderer/features/board-0-9/ClientRowActions.tsx` | Modificado | 319 | 600 | 248 | Delegar menú a `PortalLaunchMenu.tsx`; añadir botones rápidos `Activar` (`EN_TRAMITE` con RUC) y `Reactivar` (`SUSPENDIDO_TEMPORAL`). |
| `apps/desktop/src/renderer/features/board-0-9/DigitGroupedList.tsx` | Modificado | 274 | 600 | 386 | Aviso único superior sin cronograma (`board-no-schedule-banner`), `Expandir / Contraer todos`, salto `Todos · 0..9`, ocultar grupos vacíos al filtrar/en `4TA`, badge `En Trámite · N d`, copiar RUC 1-clic y fila activa 360°. |
| `apps/desktop/src/renderer/features/board-0-9/DynamicTableBulkBar.tsx` | Modificado | 228 | 600 | 228 | Convertir barra masiva en pie flotante (`sticky bottom-4 z-20`). |
| `apps/desktop/src/renderer/features/board-0-9/DynamicClientsTable.tsx` | Modificado | 307 | 600 | 353 | Cabecera `sticky top-0 z-10 bg-slate-50`, `whitespace-nowrap`, `DynamicTableBulkBar` al pie flotante, copiar RUC 1-clic y fila activa 360°. |
| `apps/desktop/src/renderer/features/board-0-9/useBoardActions.ts` | Modificado | 371 | 600 | 498 | Soportar `assignedUserId` / `initialTag` en alta rápida, `quickActivateFromTramite` y `reactivateClient`. |
| `apps/desktop/src/renderer/features/board-0-9/DailyBoardCoordinator.tsx` | Modificado | 539 | 550 | 486 | Extraer `RejectedKeyModal`, integrar salto por dígito, `Exportar CSV`, `Activar`/`Reactivar` rápido (con `LifecycleModal`), `Guardar y Abrir 360°` y `activeClientIdFor360`. |
| `apps/desktop/src/renderer/features/board-0-9/create-client-helpers.ts` | Creado | 0 | 600 | 178 | Helpers puros de validación RUC Natural/Jurídica, sugerencia/autollenado DNI `10...`, draft por defecto y armado de payload. |
| `apps/desktop/src/renderer/features/board-0-9/CreateClientExtraFields.tsx` | Creado | 0 | 600 | 153 | Controles opcionales de `Responsable`, `Etiqueta`, banderas SIRE/PRICO y sección Clave SOL inicial. |
| `apps/desktop/src/renderer/features/board-0-9/CreateClientModal.tsx` | Modificado | 553 | 600 | 435 | Usar `createPortal`, badge Natural/Jurídica, autocompletado DNI `10...`, bloqueo visual `En Trámite`, `CreateClientExtraFields` y botón secundario `Guardar y Abrir 360°`. |
| `tests/renderer/board-09-uat08.test.tsx` | Modificado | 373 | 600 | 376 | Actualizar expectativas del aviso único de cronograma (`board-no-schedule-banner`) en reemplazo de las 10 repeticiones. |
| `tests/renderer/responsive-anti-overflow.test.tsx` | Modificado | 163 | 600 | 173 | Verificar `TopBar` sin recorte de usuario en `1280x720` y `1366x768`. |
| `tests/renderer/board-pro-and-modals-uat12.test.tsx` | Creado | 0 | 600 | 535 | Probar portales `document.body`, wheel-scroll vs bloqueo `PinLockScreen`, `Tabla Dinámica` sticky/nowrap, salto `0..9`, copiar RUC, menú inteligente, `Activar`/`Reactivar`, filtros `Sin asignar`/`Clave SOL`, CSV sin secretos y upgrades de `CreateClientModal`. |

---

## (e) Plan de Pruebas y Compuertas DoD

1. **Al cerrar `UAT-12A`:**
   - `npx vitest run tests/security/blind-login-payload.test.ts tests/security/blind-login-hardening.test.ts tests/main/downloads-organizer.test.ts tests/renderer/board-and-multisession.test.tsx`
   - Validación manual/real obligatoria: abrir `[01] Buzón Electrónico` para `10038885010` verificando que NO aterrice en la página vacía *"Bienvenidos a SUNAT"*, que cargue el login OAuth2 completo con `User-Agent` Chrome limpio, soporte cambio a pestaña DNI / RUC SOL sin exponer secretos en DOM, y al pulsar `Abrir Carpeta` en `4. Evidencias` abra `Carpeta_Estudio\10038885010 - ANCAJIMA SOSA DE CÓRDOVA ANA ELIZABETH`.
2. **Al cerrar `UAT-12B`:**
   - `npx vitest run tests/server/clients-board-batch-uat08.test.ts tests/renderer/ficha360-and-dropdowns-uat08.test.tsx tests/renderer/popover-and-drafts-uat10.test.tsx tests/renderer/ficha360-drafts-and-vault-uat12.test.tsx`
   - Verificación funcional: clic fuera cierra Drawer 360°, rueda sobre backdrop desplaza `<main>`, cero llamadas `PATCH`/`POST` al cerrar sin guardar, timers independientes de `300_000 ms` por `clientId`, fechas `dd/mm/aaaa`, edición de Razón Social/Nombre Comercial/Responsable/Etiquetas, orden `SUNAT SOL` primero y bóveda Zero-Trust.
3. **Al cerrar `UAT-12C` (cierre completo de `PLAN-UAT-12`):**
   - `npm test` (0 fallos, 0 omitidas).
   - `npm run typecheck`, `npm run check:deps` (`0` violaciones), `npm run audit:quality` (`AUDIT_RESULT=PASS`, `OVER_LIMIT_FILES=0`, `REMAINING_BLUE_CLASSES=0`, `EMOJI_VIOLATIONS=0`, `BOM_VIOLATIONS=0`, `CRLF_VIOLATIONS=0`).
   - Empaquetado dual completo e inspección de salida:
     - `npm run dist:commercial` + `node scripts/verify-build-hygiene.mjs`
     - `npm run dist:pilot` + `node scripts/verify-build-hygiene.mjs`
     - Confirmar `MIGRATION_001_PACKAGED=True`, `MIGRATION_002_PACKAGED=True`, `MIGRATION_003_PACKAGED=True`, `FORBIDDEN_BUILD_FILES=0` y `CONTENT_LEAK_FILES=0`.

---

## (f) Decisiones Técnicas Cerradas (Confirmadas por Usuario)

1. **URL exacta de entrada para `01–06` SUNAT SOL y `07–11` Nueva Plataforma (`APROBADA`):**
   - **Decisión cerrada:** Usar `https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm?pestana=*&agrupa=*` para `01–06` (y `08`, `10`, `11`), `https://e-renta.sunat.gob.pe/loader/recaudaciontributaria/declaracionpago/formularios` para `07 Declara Fácil`, y `https://renta.sunat.gob.pe/` para `09 Renta Anual`. Sin botones técnicos de fallback en UI; si `Re-inyectar clave` detecta una página neutra sin formulario en `api-seguridad.sunat.gob.pe`, recarga limpiamente la `launchUrl` oficial antes de re-inyectar.
2. **Comportamiento de popups (`window.open` / `target="_blank"`) en `WebContentsView` (`APROBADA`):**
   - **Decisión cerrada:** Mantener `{ action: 'allow', overrideBrowserWindowOptions: { ... } }` en `setWindowOpenHandler` endureciendo las ventanas hijas con `did-create-window` (`cleanUa`, menú oculto, `will-navigate` restringido a `allowedDomains` y misma `partition` con `will-download` activo para constancias PDF y formularios `_blank`).
3. **Política de migración de carpetas huérfanas `SIN_RUC - CLIENTE_<id8>` (`APROBADA`):**
   - **Decisión cerrada:** Cuando el cliente sí tiene RUC, eliminar automáticamente la carpeta legacy únicamente si contiene `0` archivos en su subárbol; si contuviera descargas previas, migrar solo archivos no colisionantes preservando estructura relativa y borrar la carpeta legacy únicamente si queda vacía.
4. **Alcance del botón rápido `Reactivar` en `Suspendido Temporal` (`APROBADA` para `UAT-12C`):**
   - **Decisión cerrada:** Abrir `LifecycleModal` preseleccionado en `ACTIVO` (con motivo sugerido editable) respetando el requisito de auditoría SHA-256.

---

## (g) Bitácora de Ejecución y Hallazgos

| Fecha | Fase / Sub-lote | Estado | Resumen de evidencia verificada |
| :--- | :--- | :--- | :--- |
| 2026-12-04 | Inspección Forense y Creación de `PLAN-UAT-12` | Completado | Auditado repositorio en `develop @ b53007c` (`67 / 67` suites, `220 / 220` pruebas). Confirmadas las causas exactas en disco de `api-seguridad.sunat.gob.pe` → *"Bienvenidos a SUNAT"* (`portals-catalog-data.ts` L24–25 sin query OAuth2, ausencia de UA Chrome limpio y `will-navigate` en `portal-view-manager.ts`, falso positivo `'OK'` en `blind-login-injector.ts` L357–369, omisión de `SUNAT_DNI` en `portal-ipc.ts` y versión legacy `2026.12.02.1` ausente en `default-portals-config.ts`) y de `SIN_RUC - CLIENTE_273fc1c0` (`resolveClientMeta` en `portal-ipc.ts` L326–334 leyendo `res.data.razonSocial` en lugar de `res.data.client.razon_social`). Inventariados todos los modales del Shell, recorte de `TopBar.tsx` (`L274`), y presupuestos de líneas (`DailyBoardCoordinator.tsx` en `539/550`, `clients.routes.ts` en `523/550`, `CreateClientModal.tsx` en `553/600`, `portal-view-manager.ts` en `585/600`, `desktop-bridge-fallbacks.ts` en `582/600`). |
| 2026-12-05 | Sub-lote `UAT-12A` (Multi-Sesión SUNAT Real + Fix Evidencias) | Completado | Commit `2aab08b` en `develop`. Actualizadas URLs OAuth2 para los 18 portales (`MenuInternet.htm`, `e-renta`, `renta`) con `*.sunat.gob.pe` y migración automática `'2026.12.02.1'` → `'2026.12.05.1'`. Extraído `portal-view-hardening.ts` (`145` líneas) bajando `portal-view-manager.ts` a `537` líneas con UA Chrome Windows limpio, `will-navigate` preservando query strings, `did-create-window` para PDFs `_blank` y reutilización SSO. Añadidos `waitForPortalDomReady`, soporte Zero-Trust `SUNAT_DNI` y rechazo `LOGIN_FORM_NOT_FOUND` sin falso `'OK'` en `blind-login-injector.ts`. Corregido `resolveClientMeta` y unificada carpeta `<RUC> - <RAZÓN SOCIAL>` en `path-sanitizer.ts`, `download-organizer.ts` y `portal-ipc.ts` con limpieza/migración segura de `SIN_RUC - CLIENTE_<id>`. Pulidos `PortalToolsRail` (`308 px`, `line-clamp-2`, `title`, sin doble resaltado verde) y `PortalContextBanner` (`Iniciando sesión`, `Sesión activa`, `Re-inyectar clave`). |
| 2026-12-05 | Sub-lote `UAT-12B` (Ficha 360° Portal, Scroll Backdrop, Borradores 5 min y Bóveda) | Completado | Commit `20d64d4` en `develop`. Migrados `ClientDrawer360Coordinator`, `VaultEntryFormModal` y `LifecycleModal` a `createPortal(..., document.body)` con cierre al clic fuera y reenvío de rueda del mouse sobre backdrop hacia `main[data-shell-scroll="true"]` (`useBackdropClose`). Creado `useDrawerDraftStore` por `clientId` (`300_000 ms` TTL independiente al cerrar, pausado abierto, limpieza en logout/cambio de usuario y cero autoguardado SQLite) para pestaña activa, `1. Resumen`, `3. Notas` (`Ctrl+Enter`) y `5. Dinámicos` (`Descartar cambios`). Extraído `clients-detail-routes.ts` (`193` líneas) bajando `clients.routes.ts` a `381` líneas y ampliado `PATCH /api/v1/clients/:id` con `razonSocial`, `nombreComercial`, `assignedUserId` (con validación RBAC estricto `403` para `ACCOUNTANT_WORKER`) y `tagIds`, más `TaxSummaryReadView`/`TaxSummaryEditForm` (`dd/mm/aaaa`, `Copiar Ficha Rápida`). Mejorada `2. Bóveda` (`SUNAT_SOL` primero, `No requerido`/`Sin usuario`, `Copiar Usuario`, `InfoTip` en `Sin verificar`, `Abrir portal`, placeholder dinámico y clave independiente `vault-entry:<clientId>` sin secretos). |
| 2026-12-05 | Sub-lote `UAT-12C` (Modales en Portal, `TopBar`, Tablero 0–9 Pro, `CreateClientModal` y Empaquetado Dual) | Completado | Migrados los 15 modales restantes del Shell (incluyendo `OmniSearchModal` centrado `items-center p-4`, `RejectedKeyModal` extraído y modal del riel en `MultiSessionCoordinator`) a `createPortal(..., document.body)` con `useBackdropClose` y wheel-scroll hacia `<main>`, manteniendo `PinLockScreen` y el aviso de purga offline bloqueados. Corregido recorte de usuario en `TopBar.tsx` (`min-w-0 flex-1 max-w-md` y `max-w-[200px]` hasta `1280x720`). Profesionalizado `Tabla Dinámica` (`sticky top-0 z-10 bg-slate-50`, `whitespace-nowrap`, `DynamicTableBulkBar` flotante `sticky bottom-4`, fila activa 360°) y `Grupos 0-9` (aviso único `board-no-schedule-banner`, `Expandir / Contraer todos`, salto rápido `Todos · 0..9`, ocultar grupos vacíos al filtrar/en `4TA`, copia 1-clic de RUC, `PortalLaunchMenu` inteligente `w-[340px]` hacia arriba, botones rápidos `Activar`/`Reactivar`, filtros `Sin asignar`/`Clave SOL`/ocultamiento `Régimen` en `4TA`, y exportación `board-csv-export.ts` UTF-8 BOM anti-fórmulas con cero secretos). Modularizado `CreateClientModal.tsx` (`435` líneas) con `create-client-helpers.ts` (`178`) y `CreateClientExtraFields.tsx` (`153`), bloqueo `En Trámite`, badge Natural/Jurídica, autocompletado DNI `10...`, `Responsable`/`Etiqueta` y `Guardar y Abrir 360°`. Cerrado `PLAN-UAT-12` al 100 % con empaquetado dual `dist:commercial` + `dist:pilot`, `smoke:desktop`, `verify:hygiene`, `audit:quality`, `check:deps` y `69 / 69` suites (`234 / 234` pruebas Vitest en verde). |
