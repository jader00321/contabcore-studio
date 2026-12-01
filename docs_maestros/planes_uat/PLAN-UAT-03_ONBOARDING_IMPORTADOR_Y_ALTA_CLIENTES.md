# PLAN-UAT-03: Onboarding Interactivo, Contraseñas con Ojo Animado, Importador Excel y Alta Manual de Clientes

## (a) Metadatos y Estado Vivo

| Campo | Valor |
| --- | --- |
| Documento | `docs_maestros/planes_uat/PLAN-UAT-03_ONBOARDING_IMPORTADOR_Y_ALTA_CLIENTES.md` |
| Alcance | Mejoras UX/validación en Onboarding Pasos 1–4 + componente reutilizable `PasswordInput` animado + selector nativo de carpeta (`Examinar...`), Drag & Drop + 5 correcciones críticas en Importador Excel (`CLAVES SOL 2026.xlsx`) y modal de alta manual de contribuyente en Tablero 0–9 |
| Línea Base Git | Rama `develop`, commit certificado `6c16fa0` (`PLAN-UAT-01` y `PLAN-UAT-02` cerrados al 100 %, `49 / 49` suites y `149 / 149` pruebas Vitest en verde) |
| Estado del Plan | `EN EJECUCIÓN` (`UAT-03A COMPLETADO`, `UAT-03B PENDIENTE`) |
| División en Sub-Lotes | **2 sub-lotes atómicos (`UAT-03A` + `UAT-03B`)** con presupuesto estricto `OVER_LIMIT_FILES=0` |
| `UAT-03A` | `COMPLETADO` — `PasswordInput.tsx` animado (Onboarding Paso 2, `LoginScreen`, `PinLockScreen`, `TechSupportLoginGate`), IPC `system:select-directory`, Onboarding Pasos 1–4 (`ServerSetupSteps`, `RecoveryKeyCeremonyStep`, `OnboardingWizardCoordinator`) y modal `CreateClientModal` en Tablero 0–9 |
| `UAT-03B` | `PENDIENTE` — Drag & Drop unificado en `ImportWizardCoordinator.tsx`, los 5 arreglos backend/UI del Importador Excel (`CLAVES SOL 2026.xlsx`) y pruebas E2E/UI integrales |

### Justificación de División (`UAT-03A` vs `UAT-03B`)

1. **`UAT-03A` (Onboarding, Seguridad Visual de Credenciales, IPC Selector Nativo y Alta Manual en Tablero 0–9):** agrupa la capa IPC/Preload de selector nativo de carpetas, el componente transversal `PasswordInput.tsx` y sus 4 integraciones autorizadas (dejando `UsersPermissionsPanel.tsx` intacto para `PLAN-UAT-04`), el blindaje de los Pasos 1–4 del asistente inicial y la creación manual de clientes con respeto estricto a `OverlayOcclusionProvider`. No toca el motor ExcelJS ni las rutas `/api/v1/importer/*`.
2. **`UAT-03B` (Motor Forense y Wizard del Importador Excel):** concentra los cambios acoplados entre `excel-inspector.ts`, `column-mapper.ts`, `forensic-sanitizer.ts`, `importer.routes.ts` y los componentes `ImportWizardCoordinator` / `Step1..Step4` / `DuplicateConsoleSideBySide`, permitiendo certificar contra libros reales (`CLAVES SOL 2026.xlsx` y `PILOTO.xlsx`) sin mezclar regresiones con Onboarding o Tablero 0–9.

### Límites Estrictos del Alcance

#### Incluido en `PLAN-UAT-03`

1. **Bloque A (Onboarding e Inputs de Credenciales):**
   - Limpieza en vivo de alertas al editar campos en `ServerSetupSteps.tsx` (Pasos 1 y 2).
   - Canal IPC genérico `SYSTEM_SELECT_DIRECTORY` (`dialog.showOpenDialog` con `openDirectory` y `createDirectory` en Main Process, reutilizable en `PLAN-UAT-05`) + botón `Examinar...` y `title` con ruta completa en Ruta de Descargas, además de selector nativo `<input type="color">` junto al campo hex de Marca Blanca.
   - Nuevo componente `PasswordInput.tsx` con ícono animado `Eye` / `EyeOff` integrado en Onboarding Paso 2, `LoginScreen.tsx`, `PinLockScreen.tsx` y `TechSupportLoginGate.tsx` (excluyendo `UsersPermissionsPanel.tsx`).
   - En Paso 2: campo obligatorio `Confirmar Contraseña Maestra`, checklist dinámico alineado 1:1 con Zod (`min(8)` obligatorio + indicadores recomendados), PIN estricto `0-9` con contador `X/6`, y Clave de Soporte Técnico etiquetada explícitamente como `(Opcional)` con explicación clara.
   - En Paso 3 (`RecoveryKeyCeremonyStep.tsx`): indicador `Paso 3 de 3`, validación visual en vivo de últimos 4 caracteres (auto-mayúsculas + check verde/aviso inmediato), hoja imprimible limpia vía `@media print`, y auditoría del botón `Volver` (no habilitar regreso destructivo post-bootstrap).
   - En Paso 4 (`OnboardingWizardCoordinator.tsx`): resumen completo con Nombre del estudio, RUC, carpeta de descargas e IP LAN real detectada (`lanIp:port`).
2. **Bloque B (Importador Excel):**
   - Unificación de botones duplicados en 1 botón principal (`importer-select-file-btn`) + zona interactiva Drag & Drop (`.xlsx`/`.xlsm` y captura clara de `.xls` legado).
   - Bug #1: corrección de colisión `CLAVE > SENSICO` vs `SUNAT_SOL - Clave` en `column-mapper.ts` y bloqueo visual de colisiones en `Step3ColumnsTemplates.tsx`.
   - Bug #2: sincronización `subHeaderRowIndex = headerRowIndex + 1`, resaltado exacto de filas activas y recálculo real de cabeceras (1 o 2 niveles) en `Step1SheetsHeaders.tsx` + `importer-wizard-helpers.ts` + propagación `headerOverrides` en `excel-inspector.ts` / `importer.routes.ts` / `forensic-sanitizer.ts`.
   - Bug #3: extracción del primer valor real no vacío por columna desde `dataStartRow` en `excel-inspector.ts` (enmascarado con `••••••` si es clave) y colapso por defecto de columnas vacías `COL_XX` en `Step3ColumnsTemplates.tsx`.
   - Bug #4: hasta 2 razones sociales de ejemplo por color detectado en `excel-inspector.ts` / `Step2ColorsDividers.tsx`, y separación visual clara entre bloques divisores detectados automáticamente y la regla divisora adicional opcional.
   - Bug #5: desglose transparente entre pendientes de RUC (`21`) y total de observaciones (`25` = RUC + DNI 7d + fórmulas) en `Step4DryRunSummary.tsx`, barra de decisión accesible sin scroll excesivo en `DuplicateConsoleSideBySide.tsx` y acción masiva `"Aplicar recomendación a todos los pendientes"` con confirmación explícita.
3. **Bloque C (Alta Manual de Contribuyente):**
   - Nuevo modal `CreateClientModal.tsx` conectado a `POST /api/v1/clients`, disparado desde `+ Registrar Primer Contribuyente` (cartera vacía) y desde un botón `+ Nuevo Contribuyente` visible en Tablero 0–9 cuando ya hay cartera, protegido por `OverlayOcclusionProvider`, guardia de contingencia OFFLINE y refresco inmediato del Tablero 0–9.

#### Excluido de `PLAN-UAT-03` (Reservado para `PLAN-UAT-04`..`05` e Inmutabilidad)

- Rediseño de roles/permisos en español, selectores RBAC y panel de inspección/edición de usuarios en `UsersPermissionsPanel.tsx` (`PLAN-UAT-04`).
- Rediseño de Campañas, Centro Jerárquico (`datetime-local`, tarjeta vacía), auto-detección USB 1-clic, selector visual de Logo/Updates/`.ccbak`, filtros de Auditoría en hora Perú y redundancia 8A/8B (`PLAN-UAT-05`).
- **Inmutabilidad:** prohibido modificar `docs_maestros/01..06`, `001_init.sql`, `002_commercial_branding.sql` y `electron-builder.yml`.
- **Estándar visual y lingüístico:** español contable peruano (tildes/`ñ`, cero jerga técnica), clases de Marca Blanca (`bg-brand`, `border-brand`, etc., `0` clases `blue-*`) y `0` emojis en renderer/docs.

---

## (b) Diagnóstico Forense Exacto

### Bloque A — Onboarding, Credenciales e IPC

| Archivo y Línea Exacta | Causa Raíz Observada en Disco | Impacto Funcional / UX |
| --- | --- | --- |
| `ServerSetupSteps.tsx` (`L45, L58-59, L69-96, L144, L150-154`) | `set()` actualiza `f` sin limpiar `localError`, y el botón `Volver` de Paso 2 a Paso 1 (`L144`) tampoco limpia `localError`. | La alerta roja (ej. Razón Social vacía o RUC inválido) queda pegada aunque el usuario corrija el campo. |
| `ServerSetupSteps.tsx` (`L50, L175-180`) + `ipc.ts` (`L28`) + `preload-app.ts` | `downloadsRootPath` se edita solo manualmente en `<input type="text">` sin botón `Examinar...` ni `title` completo. `IPC_CHANNELS.DOWNLOADS_CONFIGURE_ROOT` existe sin handler, y no hay canal IPC genérico `system:select-directory`. | En rutas largas de Windows el texto se trunca sin tooltip y obliga a tipear rutas a mano. |
| `ServerSetupSteps.tsx` (`L203-209`) | Solo existe `<input type="text">` con `aria-label="Color hexadecimal personalizado"` sin `<input type="color">` ni etiqueta visible `Código hex`. | El usuario debe conocer códigos hexadecimales para personalizar el acento. |
| `ServerSetupSteps.tsx` (`L26-32, L87-95, L113-129, L228-247`) | No existe campo `Confirmar Contraseña Maestra`. `passwordStrength()` solo muestra badge simple (`Débil`/`Media`/`Fuerte`) sin checklist de requisitos alineado con Zod (`min(8)`). PIN (`L236`) no muestra contador `X/6`. Clave técnica (`L238-246`) no indica `(Opcional)` en el label ni explica su rol restringido sin acceso a bóveda. | Riesgo de errores de tipeo irreversibles en Contraseña Maestra, duda sobre si la clave técnica es obligatoria y poca claridad en dígitos del PIN. |
| `LoginScreen.tsx` (`L170-189`), `PinLockScreen.tsx` (`L87-107`), `TechSupportLoginGate.tsx` (`L63-74`), `ServerSetupSteps.tsx` (`L117`) | Usan `<input type="password">` plano (`LoginScreen` muestra ícono estático no interactivo `Lock`/`KeyRound` con `pointer-events-none`). No existe `PasswordInput.tsx`. | Imposibilidad de verificar visualmente contraseñas/PIN al escribir. |
| `OnboardingWizardCoordinator.tsx` (`L49-64, L122-129`) + `onboarding-flows.ts` (`L35-123`) | `handleServerSetupSubmit()` invoca `bridge.bootstrapServerStudio(input)` (`POST /api/v1/studio/bootstrap`) ANTES de pasar a `recovery-ceremony`. `studio-users.routes.ts:126-128` rechaza un segundo bootstrap con `409 ALREADY_BOOTSTRAPPED`. | Agregar botón `Volver` en Paso 3 hacia Paso 2 causaría fallo `409 ALREADY_BOOTSTRAPPED` al re-enviar; es inseguro permitir volver tras el bootstrap. |
| `RecoveryKeyCeremonyStep.tsx` (`L35-37, L68-80, L96, L135-146`) | Carece de indicador `Paso 3 de 3`, de feedback visual en vivo al tipear los últimos 4 caracteres (`lastFourInput`) y de estilos `@media print` (imprime el UI completo oscuro/botones). | Usuario no sabe en qué paso va ni recibe confirmación/error inmediato en los 4 caracteres; la impresión sale sucia. |
| `OnboardingWizardCoordinator.tsx` (`L131-166`), `ipc.ts` (`L45-70`), `onboarding-auth-ipc.ts` (`L35-68`) | `stage === 'server-ready'` solo muestra el puerto (`4820`). `BootstrapResponseSchema` no transporta `lanIp`, `downloadsRootPath` ni `studioRuc` en `studioSettingsPublic`. | Al terminar, el contador no ve el resumen configurado ni la IP LAN real para emparejar otras PCs. |

### Bloque B — Importador Excel (`CLAVES SOL 2026.xlsx`)

| Archivo y Línea Exacta | Causa Raíz Observada en Disco | Impacto Funcional / UX |
| --- | --- | --- |
| `ImportWizardCoordinator.tsx` (`L255-284`) | Muestra dos controles redundantes lado a lado: botón `Seleccionar Archivo Excel` (`importer-select-file-btn`) y `<label>Examinar archivo local` (`importer-file-input`). No tiene eventos `onDragOver`/`onDrop`. | Confusión visual por botones duplicados e imposibilidad de arrastrar y soltar archivos `.xlsx`. |
| `column-mapper.ts` (`L56-58, L70-71`) + `Step3ColumnsTemplates.tsx` (`L190-220`) | `L56` busca exactamente `/SENCICO/`, fallando ante la grafía real `CLAVE > SENSICO` (con `S`). Al no coincidir con ningún portal previo, cae al fallback `L70` (`if (/CLAVE/.test(h)) return mk('vault:SUNAT_SOL:secret', 0.85)`). Además `Step3ColumnsTemplates.tsx` no detecta ni bloquea colisiones entre dos columnas mapeadas al mismo campo único. | **Bug Crítico #1:** `CLAVE` y `CLAVE > SENSICO` quedan mapeados ambos a `SUNAT_SOL - Clave`, sobrescribiendo la Clave SOL en `forensic-sanitizer.ts:234-235`. |
| `Step1SheetsHeaders.tsx` (`L44, L133-161, L178-181`) + `importer-wizard-helpers.ts` (`L101-121`) + `forensic-sanitizer.ts` (`L142`) + `importer.routes.ts` (`L49-54, L177-180`) | `onChange` de `Cabecera` (`L137`) solo actualiza `headerRowIndex` y deja `subHeaderRowIndex` en su valor anterior (`2`), mostrando `Filas 9-2` y resaltando la fila `2`. Además, `Step1` lee `active.columns` estático (`L44`) sin recalcular cabeceras al cambiar fila o desmarcar `Fusión 2 niveles`, y `buildImportRunPayload` / `SheetConfigSchema` / `forensic-sanitizer.ts` ignoran el `headerRowIndex`/`subHeaderRowIndex` elegido por el usuario. | **Bug Crítico #2:** badge `Filas 9-2`, fila incorrecta resaltada, cabeceras congeladas en vista previa y desajuste entre Paso 1 y el saneamiento real en `/dry-run` y `/commit`. |
| `excel-inspector.ts` (`L255, L268-274`) + `importer-wizard-helpers.ts` (`L218-226`) + `Step3ColumnsTemplates.tsx` (`L191-218`) | `getMaskedColumnSample()` busca solo dentro de `s.previewRows` (`excel-inspector.ts:268` corta en `< 10` filas). Si un dato (`DNI`, `CLAVE`, `FECHA INICIO`, `SIRE > AFECTO`) aparece por primera vez en fila `>= 11` o tras encabezados desplazados, `previewRows` no lo contiene y muestra `(Sin muestra)`. Las columnas vacías `COL_30..34` se listan todas en la tabla principal. | **Bug Crítico #3:** columnas con datos reales muestran `(Sin muestra)` y la tabla de mapeo se llena de ruido de columnas vacías `COL_XX`. |
| `excel-inspector.ts` (`L259, L286-308`) + `Step2ColorsDividers.tsx` (`L103-195`) | `paletteMap` no guarda ejemplos de `razonSocial` por color (`ColorRuleSummary` carece de `sampleNames`). La tarjeta derecha mezcla `dividerText` (`L154-162`) encima de `activeSheet.dividerMarkers` (`L187-192`) sin explicar que los bloques históricos detectados siguen vigentes ni separar la regla adicional opcional; además `colorActions` no se envía en `buildImportRunPayload`. | **Bug Crítico #4:** el contador no identifica qué empresas tienen cada color y cree que la regla única de texto sobrescribe los 10 bloques históricos detectados. |
| `Step4DryRunSummary.tsx` (`L35-37, L61-66, L96-103`) + `DuplicateConsoleSideBySide.tsx` (`L150-238`) | El chip superior muestra `unresolvedRucsCount` (`21`) y la pestaña muestra `unresolvedRucsCount + dniCount + formulaCount` (`25`) sin desglose visible. En `DuplicateConsoleSideBySide`, los botones de decisión (`L217-237`) quedan al fondo debajo de la tabla de 13 filas y no existe acción masiva para pendientes. | **Bug Crítico #5:** confusión `21` vs `25` y fatiga operativa al resolver lotes de 25+ duplicados uno por uno haciendo scroll continuo. |

### Bloque C — Alta Manual de Contribuyente desde Tablero 0–9

| Archivo y Línea Exacta | Causa Raíz Observada en Disco | Impacto Funcional / UX |
| --- | --- | --- |
| `DailyBoardCoordinator.tsx` (`L33, L55, L265-274`) | Declara `onRegisterFirstClient?: () => void`, pero solo lo renderiza en estado vacío (`clients.length === 0`) y sin implementación de modal. Cuando `clients.length > 0` no existe botón de alta manual. | Hacer clic en `+ Registrar Primer Contribuyente` no hace nada, y con cartera cargada no existe botón para crear clientes manualmente. |
| `ShellContentRouter.tsx` (`L72-83`) + `AppShellCoordinator.tsx` (`L272-294`) | `ShellContentRouter` monta `<DailyBoardCoordinator ... />` sin pasar `bridge`, `onRegisterFirstClient` ni callback de recarga (`onClientsImported` / `reloadClients`). | Desconexión total entre el botón del Tablero 0–9, `POST /api/v1/clients` (`clients.routes.ts:51-111`) y la recarga del store. |
| `desktop-bridge.ts` (`L197-244`) + `desktop-bridge-fallbacks.ts` (`L346-359`) | No exponen `createClient(input: CreateClientRequest)` hacia `POST /api/v1/clients`. | El Renderer no dispone de una función tipada en el puente para crear contribuyentes. |

### Impacto Directo en Suites de Pruebas Existentes

| Archivo de Prueba y Línea Exacta | Aserción Actual Impactada | Acción Requerida en `PLAN-UAT-03` |
| --- | --- | --- |
| `tests/renderer/webcontents-zorder-guard.test.tsx` (`L213-215`) | Ingresa `onboarding-admin-password-input` y `onboarding-admin-pin-input` sin llenar `Confirmar Contraseña Maestra`. | En `UAT-03A`, llenar también `onboarding-admin-password-confirm-input` antes de pulsar `onboarding-server-submit-btn`, y agregar verificación de error si no coinciden. |
| `tests/renderer/runtime-hydration-ui.test.tsx` (`L246-248`) | Ingresa `onboarding-admin-password-input` y `onboarding-admin-pin-input` sin confirmación de contraseña. | En `UAT-03A`, llenar `onboarding-admin-password-confirm-input` antes de enviar Paso 2. |
| `tests/renderer/importer-duplicates-ui.test.tsx` (`L72, L105, L327`) | `L327` exige `expect(container.innerHTML).toContain('******')` (enmascarado de clave en Paso 3). | En `UAT-03B`, actualizar fixture (`L72, L105`) y `L327` a `'••••••'` acorde al nuevo enmascarado unificado; mantener `importer-select-file-btn`, `importer-divider-input` y `importer-dup-item-*` estables. |
| `tests/renderer/contingency-readonly.test.tsx` (`L246`) | Pulsa `importer-select-file-btn` en modo offline. | Preservar `data-testid="importer-select-file-btn"` en el botón principal unificado de `ImportWizardCoordinator.tsx` (`0` rupturas). |
| `tests/renderer/board-and-multisession.test.tsx` | Usa `DailyBoardCoordinator` con `clients` precargados y `OverlayOcclusionProvider`. | Preservar todos los `data-testid` existentes y validar nueva cobertura para `CreateClientModal` con oclusión Z-order. |
| `tests/server/importer-pilot-replica.test.ts` & `importer-duplicates-upsert.test.ts` | Ejecutan `inspect`, `dry-run` y `commit` sin `headerOverrides` explícito ni `sampleValue`. | Nuevos campos en `ColumnMappingRule`, `ColorRuleSummary` y `SheetOverrideConfig` serán estrictamente opcionales/retrocompatibles (`0` rupturas en suites existentes) y se añadirán casos nuevos para `CLAVE > SENSICO` y `headerOverrides`. |

---

## (c) Diseño Técnico

### Diagrama de Flujo de `UAT-03A` (IPC Selector Nativo + `PasswordInput` + Onboarding + `CreateClientModal`)

```mermaid
flowchart LR
    Renderer["Renderer: ServerSetupSteps / DailyBoardCoordinator"] -->|"selectDirectory() o createClient()"| Bridge["DesktopBridge / Preload"]
    Bridge -->|"IPC system:select-directory"| MainDlg["Main Process: dialog.showOpenDialog(openDirectory, createDirectory)"]
    Bridge -->|"IPC api:request POST /api/v1/clients"| Fastify["Fastify Clients Routes (Zod Mod 11 + SQLite WAL)"]
    MainDlg -->|"{ canceled, directoryPath }"| Renderer
    Fastify -->|"201 Client Row"| Refresh["useWorkspaceStore + reloadClients()"]
    CreateModal["CreateClientModal"] <-->|"acquireOcclusion / releaseOcclusion"| Occlusion["OverlayOcclusionProvider (oculta WebContentsView)"]
```

### 1. Canal IPC Nativo de Carpeta (`system:select-directory`)

1. **`packages/shared/src/contracts/ipc.ts`:**
   - Agregar `SYSTEM_SELECT_DIRECTORY: 'system:select-directory'` en `IPC_CHANNELS` (manteniendo `DOWNLOADS_CONFIGURE_ROOT` sin romper contratos existentes para `PLAN-UAT-05`).
   - Definir `SelectDirectoryIpcRequestSchema = z.object({ title: z.string().trim().min(1).max(120).optional(), defaultPath: z.string().trim().min(1).optional() }).optional()` y tipo de retorno `SelectDirectoryIpcResult = { canceled: boolean; directoryPath: string | null }`.
   - Extender `ContabCoreBridgeApi` con `selectDirectory?: (payload?: SelectDirectoryIpcRequest) => Promise<SelectDirectoryIpcResult>`.
   - Extender `BootstrapResponseSchema` de forma retrocompatible (campos opcionales):
     - `lanIp: z.string().nullable().optional()`
     - `downloadsRootPath: z.string().nullable().optional()`
     - Dentro de `studioSettingsPublic`: `studioRuc: z.string().nullable().optional()`.
2. **`apps/desktop/src/main/ipc/onboarding-auth-ipc.ts` y `apps/desktop/src/main/runtime/node-config-store.ts`:**
   - Registrar handler `IPC_CHANNELS.SYSTEM_SELECT_DIRECTORY` usando `BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]` y `dialog.showOpenDialog(..., { title, defaultPath, properties: ['openDirectory', 'createDirectory'] })`.
   - En `buildRuntimeBootstrapResponse()`, poblar `lanIp` desde `serverRuntimeHost.getState().handle?.getLiveNetworkStatus().lanIp` (con respaldo en `cfg.lanEndpoint`), `downloadsRootPath: cfg.downloadsRootPath` y `studioRuc` desde `serverRuntimeHost.readStudioPublicSnapshot()` / `node-config.json`.
3. **`apps/desktop/src/preload/preload-app.ts`, `desktop-bridge.ts`, `desktop-bridge-fallbacks.ts`:**
   - Exponer `selectDirectory` en `contextBridge`, en `DesktopBridge` (retornando `{ canceled: true, directoryPath: null }` en `jsdom` cuando no hay Electron) y `createClient(input: CreateClientRequest)` apuntando a `POST /api/v1/clients`.

### 2. Componente Reutilizable `PasswordInput.tsx` y Blindaje de Onboarding (Pasos 1–4)

1. **`apps/desktop/src/renderer/components/PasswordInput.tsx` + `apps/desktop/src/renderer/styles/index.css`:**
   - Props tipadas compatibles con inputs existentes (`value`, `onChange`, `testId`, `toggleTestId`, `id`, `placeholder`, `required`, `autoFocus`, `autoComplete`, `disabled`, `maxLength`, `inputMode`, `pattern`, `ariaLabel`, `inputClassName`).
   - Botón lateral `type="button"` con `aria-label={visible ? 'Ocultar' : 'Mostrar'}` y `aria-pressed={visible}`, renderizando `Eye` y `EyeOff` superpuestos con transición CSS suave (`transition-all duration-200 ease-out`: escala `scale-100` vs `scale-75`, rotación sutil `rotate-0` vs `-rotate-12`, opacidad `opacity-100` vs `opacity-0` + micro-animación CSS `.cc-eye-icon` en `index.css`).
   - Integrado en:
     - `ServerSetupSteps.tsx` (Contraseña Maestra, Confirmar Contraseña Maestra, PIN Rápido, Clave de Soporte Técnico).
     - `LoginScreen.tsx` (`login-secret-input`, reemplazando el ícono estático derecho por `PasswordInput`, manteniendo indicador de modo PIN/Contraseña en el label).
     - `PinLockScreen.tsx` (`pin-lock-input`, preservando `tracking-widest`, `autoFocus` y bloqueo de `Escape`).
     - `TechSupportLoginGate.tsx` (`tech-login-key`).
     - `UsersPermissionsPanel.tsx` permanece **intacto** (`PLAN-UAT-04`).
2. **Validación en Vivo y Controles de `ServerSetupSteps.tsx`:**
   - Helper `set()` limpia `localError` automáticamente (`if (localError) setLocalError(null)`) y notifica `onClearError?.()` al padre; volver del Paso 2 al Paso 1 también limpia `localError`.
   - Paso 1:
     - Campo `Carpeta de Descargas Tributarias` con `title={f.downloadsRootPath}` y botón contiguo `Examinar...` (`data-testid="onboarding-downloads-browse-btn"`).
     - Bloque Marca Blanca incorpora `<input type="color" data-testid="onboarding-brand-color-picker" />` sincronizado bidireccionalmente con el input `Código hex` y las 6 paletas WCAG AA.
   - Paso 2:
     - `Confirmar Contraseña Maestra` (`data-testid="onboarding-admin-password-confirm-input"`), validación en vivo: coincidencia verde (`Las contraseñas coinciden`) o aviso rojo inmediato (`Las contraseñas aún no coinciden`); bloquea submit si no coincide.
     - Checklist dinámico alineado 1:1 con Zod (`ipc.ts:111`, `api.ts:97`):
       - **Obligatorio:** `Mínimo 8 caracteres` (única regla que bloquea avance para respetar Zod `min(8)`).
       - **Recomendaciones de fortaleza (informativas):** `Al menos 12 caracteres`, `Combina mayúsculas y minúsculas`, `Incluye al menos un número`.
     - `PIN Rápido`: filtrado estricto `/\D/g` (`0-9`), `inputMode="numeric"`, `maxLength={6}`, contador visual en vivo **`{f.pin.length}/6 dígitos`** (`4–6 obligatorios`).
     - `Clave de Soporte Técnico (Opcional)`: etiqueta explícita `(Opcional)`, placeholder `"Opcional — mínimo 6 caracteres si desea activarla ahora"`, validación si el usuario escribe 1..5 caracteres (`"Si define una clave de Soporte Técnico, debe tener al menos 6 caracteres."`), y texto explicativo claro (*"Solo permite mantenimiento de la base de datos con su autorización; nunca accede a las claves de clientes y puede configurarse luego en Administración."*).
3. **Paso 3 (`RecoveryKeyCeremonyStep.tsx`) y Hoja Imprimible (`index.css`):**
   - Badge superior claro **`Paso 3 de 3 — Ceremonia de Llave de Recuperación`**.
   - **Seguridad post-bootstrap:** NO incluir botón `Volver` hacia Paso 2 (el bootstrap de SQLite y VMK ya se ejecutó en el paso anterior; se informa explícitamente *"El estudio y la bóveda ya fueron inicializados de forma segura; complete este resguardo para entrar"*).
   - Confirmación de últimos 4 caracteres (`onboarding-recovery-confirm-input`): auto-mayúsculas y limpieza de separadores (`replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4)`), con feedback inmediato: verde si coincide (`Últimos 4 caracteres verificados`), alerta roja si completó 4 caracteres incorrectos (`No coincide con los últimos 4 caracteres mostrados arriba`) o progreso `X/4`.
   - `@media print` en `index.css` + bloque `.cc-print-sheet` en `RecoveryKeyCeremonyStep.tsx`: al pulsar `Imprimir Hoja de Resguardo`, oculta el chrome del wizard (`print:hidden`) e imprime una hoja blanca limpia con nombre del estudio, fecha y los 8 bloques de 4 caracteres con casillas legibles.
4. **Paso 4 (`OnboardingWizardCoordinator.tsx` `stage === 'server-ready'`):**
   - Tarjeta resumen con: Razón Social / Marca Comercial, RUC (`studioRuc` o `"En trámite / Sin RUC"`), Carpeta de descargas (`downloadsRootPath` con `title`), y **Dirección IP LAN para otras PCs** (`${lanIp}:${serverPort}` si `lanIp` existe, o `"Solo local (127.0.0.1:${serverPort}) — conecte un cable o Wi-Fi LAN para emparejar estaciones"`), alimentado por `BootstrapResponse` + estado de `ServerBootstrapInput`.

### 3. Importador Excel: Drag & Drop + Corrección de los 5 Bugs Críticos (`UAT-03B`)

1. **Zona Drag & Drop + Botón Único (`ImportWizardCoordinator.tsx`):**
   - Reemplazar los dos botones actuales por una zona interactiva (`data-testid="importer-dropzone"`) con eventos `onDragOver`, `onDragEnter`, `onDragLeave`, `onDrop` que cambia estilo a `border-brand bg-brand-soft` al arrastrar.
   - Mantener **un único botón principal** (`data-testid="importer-select-file-btn"` -> `Seleccionar Libro Excel (.xlsx)`), llamando a `selectFile()` (dialogo nativo Electron cuando exista, o click en input oculto `sr-only` si corre fuera de Electron).
   - Al soltar un archivo: validar extensión (`.xlsx`, `.xlsm`, `.xls`) y tamaño `<= 25 MiB`; si es `.xls`, invocar `selectFile({ fileName, fileBase64 })` para disparar la pantalla guiada `XlsConversionNotice`; si no es Excel, mostrar alerta clara en español sin cambiar de fase.
2. **Reglas Exactas para Bug #1 (`column-mapper.ts` + `importer-wizard-helpers.ts` + `Step3ColumnsTemplates.tsx`):**
   - En `column-mapper.ts`:
     - Actualizar regla `SENCICO` (`L56`): `/SEN[SC]ICO/.test(h) && (isPass || isUser)` -> `vault:SENCICO:secret` / `username` (capturando `CLAVE > SENSICO` y `CLAVE > SENCICO`).
     - Blindar fallback genérico (`L70-71`): solo aplicar `if (/CLAVE/.test(h))` -> `vault:SUNAT_SOL:secret` y `if (/USUARIO/.test(h))` -> `vault:SUNAT_SOL:username` cuando `!h.includes('>')` (encabezados simples sin subportal específico; si hay `>`, el portal explícito `SUNAT|SOL` ya fue capturado arriba en `L67`). Así `CLAVE > SENSICO` o cualquier `CLAVE > OTRO_PORTAL` nunca colisiona con `SUNAT_SOL`.
   - En `importer-wizard-helpers.ts`: agregar `detectColumnTargetCollisions(columns)` que agrupa columnas por `target` excluyendo únicamente `'ignore'` y `'observations_overloaded'` (todos los demás campos, incluidos `ruc`, `razon_social`, `vault:*:*` y cada `custom:*`, deben ser únicos por hoja).
   - En `Step3ColumnsTemplates.tsx`: mostrar alerta roja `data-testid="importer-col-collision-alert"` listando las columnas en conflicto (tanto de la hoja activa como aviso si otra hoja activa tiene conflictos), resaltar filas en conflicto con borde rojo + badge `"Conflicto"`, y deshabilitar `importer-next-btn` (`Ejecutar Limpieza y Revisión Final`) hasta resolver las colisiones.
3. **Reglas Exactas para Bug #2 (`Step1SheetsHeaders.tsx` + `importer-wizard-helpers.ts` + `excel-inspector.ts` + `forensic-sanitizer.ts` + `importer.routes.ts`):**
   - Sincronización en `Step1SheetsHeaders.tsx`:
     - Al cambiar `Cabecera` (`headerRowIndex = N`): si `subHeaderRowIndex !== null`, actualizar simultáneamente `subHeaderRowIndex = N < active.totalRows ? N + 1 : null` (eliminando `Filas 9-2`).
     - Al marcar/desmarcar `Fusión 2 niveles`: `subHeaderRowIndex = checked ? Math.min(headerRowIndex + 1, active.totalRows) : null`.
     - Resaltar en `previewRows` únicamente `row.rowNumber === cfg.headerRowIndex || (cfg.subHeaderRowIndex !== null && row.rowNumber === cfg.subHeaderRowIndex)`.
   - Recálculo en vivo de cabeceras:
     - En `excel-inspector.ts`: ampliar `previewRows` a primeras `15` filas (`previewRows.length < 15`) propagando texto de celdas fusionadas horizontalmente en la misma fila.
     - En `importer-wizard-helpers.ts`: `recomputeSheetHeadersFromPreview(sheet, cfg, currentCols)` recalcula inmediatamente `rawHeader` y `normalizedHeader` desde `previewRows` (1 nivel o `top > sub` para 2 niveles) y actualiza `w.cols[sheet]` y la cabecera `<thead>` de `Step1SheetsHeaders`.
     - En `ImportWizardCoordinator.tsx` + `excel-inspector.ts` + `importer.routes.ts`: soportar `headerOverrides?: Record<string, { headerRowIndex: number; subHeaderRowIndex: number | null }>` en `/api/v1/importer/inspect`, `/dry-run` y `/commit`, y `headerRowIndex`/`subHeaderRowIndex` en `SheetOverrideConfig` + `forensic-sanitizer.ts` (`effectiveDataStartRow = (cfg.subHeaderRowIndex ?? cfg.headerRowIndex) + 1`). Cuando exista `w.fileBase64` y el usuario cambie fila de cabecera en Paso 1, re-inspeccionar en servidor para recalcular `columns` (`suggestColumnTarget`), `sampleValue` reales desde `effectiveDataStartRow` y máscaras limpias sin falsos negativos ni fugas.
4. **Reglas Exactas para Bug #3 (`excel-inspector.ts` + `importer-wizard-helpers.ts` + `Step3ColumnsTemplates.tsx`):**
   - En `excel-inspector.ts`: crear `extractFirstNonEmptySample(ws, colIdx, dataStartRow, skipRowsSet)` que recorre desde `dataStartRow` hasta `ws.rowCount` saltando separadores rojos/dígito/divisores hasta hallar la primera celda real no vacía; guardarla en `ColumnMappingRule.sampleValue` (opcional).
   - Enmascarar **siempre** cualquier columna `:secret` o cabecera `/CLAVE|PASS|CONTRASENA|SECRETO/i` con `'••••••'` en `excel-inspector.ts` (`sampleValue` y `previewRows`) y en `getMaskedColumnSample()` (también cuando el usuario reasigna manualmente un destino a `:secret` en Paso 3).
   - En `Step3ColumnsTemplates.tsx`: separar las columnas cuyo `normalizedHeader` coincide con `/^COL_\d+$/i`, cuya muestra está vacía y cuyo `target === 'ignore'` hacia un desplegable colapsado por defecto al pie de la tabla (`data-testid="importer-empty-cols-toggle"`, *"Ver X columnas vacías ignoradas"*), manteniendo visibles las `COL_XX` que tengan datos o destino distinto de `ignore`.
5. **Reglas Exactas para Bug #4 (`excel-inspector.ts` + `Step2ColorsDividers.tsx` + `importer-wizard-helpers.ts` + `forensic-sanitizer.ts`):**
   - En `excel-inspector.ts`: durante el recorrido de filas de datos, identificar la columna `razon_social` (fallback primera columna de texto larga no-RUC) y capturar hasta **2 razones sociales únicas de ejemplo** en `ColorRuleSummary.sampleNames?: string[]`.
   - En `Step2ColorsDividers.tsx`: renderizar `"Ej.: EMPRESA X SAC, EMPRESA Y EIRL"` debajo de cada color detectado.
   - Separar visualmente la tarjeta derecha en dos bloques:
     1. **Bloques divisores detectados automáticamente (`activeSheet.dividerMarkers.length`)**: lista scrolleable (`max-h-44 overflow-y-auto`) con etiqueta explicativa indicando que todos se aplican automáticamente en su fila correspondiente y no se sobrescriben.
     2. **Regla divisora adicional (Opcional)**: input `importer-divider-input` (por defecto vacío o separado del primer marcador automático, conservando `data-testid="importer-divider-input"`) + selector de estado con nota `"Opcional: agrega una frase adicional sin alterar los bloques detectados arriba"`.
   - Propagar `colorActions` y `extraDividerRule` opcionales en `buildImportRunPayload` -> `SheetConfigSchema` -> `forensic-sanitizer.ts` para que lo editado en Paso 2 surta efecto real en la importación.
6. **Reglas Exactas para Bug #5 (`Step4DryRunSummary.tsx` + `DuplicateConsoleSideBySide.tsx` + `ImportWizardCoordinator.tsx`):**
   - En `Step4DryRunSummary.tsx`:
     - Mostrar chips claros y diferenciados: `${p.unresolvedRucsCount} Sin RUC o RUC inválido` (bloqueante) y `${dniCount + formulaCount} Alertas DNI / Fórmulas` (informativo cuando `> 0`), y en la pestaña mostrar desglose exacto: `Observaciones (${pendingTabCount}: ${p.unresolvedRucsCount} RUC · ${dniCount} DNI · ${formulaCount} Fórmulas)`.
   - En `DuplicateConsoleSideBySide.tsx`:
     - Mover o fijar una **barra superior pegajosa (`sticky top-0 z-10`)** dentro del panel derecho con los 5 botones de decisión (`importer-dup-btn-*`) encima de la tabla comparativa compacta (`max-h-[320px] overflow-y-auto`) para decidir sin hacer scroll por cada RUC.
     - Agregar en la cabecera de la cola de duplicados el botón **`Aplicar recomendación a todos los pendientes (${pendingCount})`** (`data-testid="importer-dup-apply-all-btn"`). Al pulsarlo, abre panel de confirmación explícito inline (`data-testid="importer-dup-apply-all-confirm-box"` con botón `importer-dup-apply-all-confirm-btn` y `Cancelar`); al confirmar, aplica `g.recommendedAction` a cada grupo pendiente mediante `onDecideMany`.

### 4. Alta Manual de Contribuyente (`CreateClientModal.tsx` en Tablero 0–9)

1. **`apps/desktop/src/renderer/features/board-0-9/CreateClientModal.tsx`:**
   - Modal centrado (`role="dialog"`, `aria-modal="true"`, `data-testid="board-create-client-modal"`) montado únicamente cuando `occlusion.isOverlayReady('board-create-client')` sea `true` (`OverlayOcclusionProvider` oculta `WebContentsView` antes de montar el DOM y permite cierre con `Esc`).
   - Campos y validaciones en vivo:
     - Checkbox **`En Trámite (aún sin RUC)`** (`create-client-entramite-checkbox`): al activarse limpia RUC (`null`), selecciona `EN_TRAMITE` y desactiva `posibleRetorno`.
     - **`RUC (11 dígitos)`** (`create-client-ruc-input`): solo dígitos (`0-9`), validación en vivo `isValidRucMod11` mostrando dígito verificador esperado o estado válido.
     - **`Razón Social / Apellidos y Nombres`** (`create-client-razon-input`, obligatorio).
     - **`Nombre Comercial`** (opcional), **`DNI del Titular`** (8 dígitos exactos si se ingresa).
     - **`Régimen Tributario`** (`TAX_REGIMES`, etiquetas de `ui-labels.ts`), **`Estado Inicial`** (`CLIENT_LIFECYCLE_STATUSES`, etiquetas de `ui-labels.ts`), checkbox condicional **`Posible Retorno`** solo cuando estado es `SUSPENDIDO_TEMPORAL`.
     - **`PLAME`** (`PLAME_MODES`), **`SIRE Afecto`**, **`PRICO`**, **`Teléfono`** y **`Dirección`** (opcionales).
   - Manejo amigable de error `409 CLIENT_RUC_DUPLICATE`: `"Ya existe un contribuyente registrado con ese número de RUC."`
   - Bloqueado en `OFFLINE_READONLY` mediante `isContingencyOffline` + `OFFLINE_READONLY_TOOLTIP`.
2. **Cableado en `DailyBoardCoordinator.tsx`, `BoardFiltersBar.tsx`, `ShellContentRouter.tsx`, `AppShellCoordinator.tsx`, `App.tsx`:**
   - `BoardFiltersBar.tsx` agrega botón `+ Nuevo Contribuyente` (`data-testid="board-new-client-btn"`) visible para `SUPERADMIN` y `OPERATIONAL_ADMIN` (deshabilitado en modo contingencia).
   - `DailyBoardCoordinator.tsx` conecta tanto `+ Registrar Primer Contribuyente` (`board-register-first-client-btn`) como `+ Nuevo Contribuyente` a la apertura de `CreateClientModal` bajo `acquireOcclusion('board-create-client')`.
   - Tras éxito de `POST /api/v1/clients`: inserta el nuevo registro en `useWorkspaceStore` vía `mapClientRowToBoardItem(created)` (funcionamiento inmediato incluso en `jsdom` sin runtime Electron), ejecuta `await onClientCreated?.()` (`reloadClients()` en Electron real) y cambia la pestaña del tablero si el cliente pertenece a `EN_TRAMITE`, `RENTA_4TA` o `SUSPENDIDOS` para mostrarlo al instante.

---

## (d) Mapa Exacto de Archivos a Crear/Modificar por Sub-Lote con Presupuesto de Líneas

> Regla obligatoria (`scripts/audit-quality.mjs`): Coordinadores (`*Coordinator.*`, `index.*`, `*.routes.*`) máximo **550** líneas; submódulos máximo **600** líneas; `OVER_LIMIT_FILES=0`.

### Sub-Lote `UAT-03A` — `PasswordInput`, Selector Nativo de Carpeta, Onboarding Pasos 1–4 y `CreateClientModal`

| Archivo | Acción | Presupuesto Líneas | Responsabilidad Exacta |
| --- | --- | --- | --- |
| `packages/shared/src/contracts/ipc.ts` | EDITADO | `299 -> 317` | Agregar `SYSTEM_SELECT_DIRECTORY`, `SelectDirectoryIpcRequestSchema`, `SelectDirectoryIpcResult`, firma en `ContabCoreBridgeApi` y campos opcionales `lanIp`, `downloadsRootPath` y `studioRuc` en `BootstrapResponseSchema`. |
| `apps/desktop/src/main/runtime/node-config-store.ts` | EDITADO | `130 -> 131` | Agregar `studioRuc: z.string().nullable().optional()` en `StudioPublicSnapshotSchema`. |
| `apps/desktop/src/main/runtime/server-lifecycle.ts` | EDITADO | `267 -> 269` | Incluir `studio_ruc` en `readStudioPublicSnapshot()` para poblar resumen de Paso 4 y `BootstrapResponse`. |
| `apps/desktop/src/main/ipc/onboarding-flows.ts` | EDITADO | `228 -> 234` | Persistir `studioRuc` en `studioSettingsPublic` al guardar `node-config.json` tras `executeServerOnboardingFlow`. |
| `apps/desktop/src/main/ipc/onboarding-auth-ipc.ts` | EDITADO | `237 -> 284` | Registrar handler `IPC_CHANNELS.SYSTEM_SELECT_DIRECTORY` con `dialog.showOpenDialog` (`openDirectory`, `createDirectory`) y exponer `lanIp` + `downloadsRootPath` en `buildRuntimeBootstrapResponse`. |
| `apps/desktop/src/preload/preload-app.ts` | EDITADO | `142 -> 149` | Exponer `selectDirectory` validado con `SelectDirectoryIpcRequestSchema` en `window.contabCore`. |
| `apps/desktop/src/renderer/services/desktop-bridge-fallbacks.ts` | EDITADO | `371 -> 402` | Agregar `selectDirectory`, `createClient` y `buildFallbackCreatedClient` en `DesktopBridgeContract`. |
| `apps/desktop/src/renderer/services/desktop-bridge.ts` | EDITADO | `247 -> 259` | Cablear `selectDirectory` hacia `window.contabCore.selectDirectory` y `createClient` hacia `POST /api/v1/clients`. |
| `apps/desktop/src/renderer/styles/index.css` | EDITADO | `41 -> 83` | Agregar animación CSS suave `.cc-eye-toggle-active` y reglas `@media print` limpias para hoja de resguardo. |
| `apps/desktop/src/renderer/components/PasswordInput.tsx` | CREADO | `104` | Input reutilizable de contraseña/PIN con botón `Eye`/`EyeOff` animado, `aria-pressed`, `tabIndex={-1}` y compatibilidad completa de `data-testid`. |
| `apps/desktop/src/renderer/features/onboarding/ServerSetupSteps.tsx` | EDITADO | `262 -> 447` | Limpieza reactiva de `localError` en `onChange`/`Volver`, botón `Examinar...` + `title`, `<input type="color">` + etiqueta hex, `PasswordInput` en 4 campos, confirmación de clave, checklist dinámico Zod, contador `X/6` en PIN y etiqueta/nota `(Opcional)` en Soporte Técnico. |
| `apps/desktop/src/renderer/features/onboarding/RecoveryKeyCeremonyStep.tsx` | EDITADO | `163 -> 247` | Indicador `Paso 3 de 3`, aviso sin retorno post-bootstrap, validación visual en vivo de últimos 4 caracteres y bloque imprimible limpio `.cc-print-sheet`. |
| `apps/desktop/src/renderer/features/onboarding/OnboardingWizardCoordinator.tsx` | EDITADO | `235 -> 321` | Conectar `onSelectDirectory`, limpiar errores al editar, retener resumen del estudio y renderizar tarjeta completa en Paso 4 (Estudio, RUC, Carpeta e IP LAN real). |
| `apps/desktop/src/renderer/features/auth/LoginScreen.tsx` | EDITADO | `212 -> 208` | Reemplazar `<input type="password">` + ícono estático derecho por `<PasswordInput />` manteniendo `login-secret-input`. |
| `apps/desktop/src/renderer/features/shell/PinLockScreen.tsx` | EDITADO | `129 -> 136` | Reemplazar `<input type="password">` por `<PasswordInput />` manteniendo `pin-lock-input` y estilo centrado. |
| `apps/desktop/src/renderer/features/diagnostics/TechSupportLoginGate.tsx` | EDITADO | `107 -> 110` | Reemplazar `<input type="password">` por `<PasswordInput />` manteniendo `tech-login-key`. |
| `apps/desktop/src/renderer/features/board-0-9/CreateClientModal.tsx` | CREADO | `375` | Modal de alta manual de contribuyente conectado a `POST /api/v1/clients`, validación Módulo 11 / `En Trámite`, manejo `409`, guardia offline y estilos Marca Blanca. |
| `apps/desktop/src/renderer/features/board-0-9/BoardFiltersBar.tsx` | EDITADO | `256 -> 277` | Agregar botón `+ Nuevo Contribuyente` para roles `SUPERADMIN`/`OPERATIONAL_ADMIN` con soporte `disabled` en contingencia offline. |
| `apps/desktop/src/renderer/features/board-0-9/DailyBoardCoordinator.tsx` | EDITADO | `394 -> 482` | Conectar botones vacío y con cartera a `CreateClientModal` bajo `OverlayOcclusionProvider` (`board-create-client`), inserción inmediata en store y recarga de Tablero 0–9. |
| `apps/desktop/src/renderer/features/shell/ShellContentRouter.tsx` | EDITADO | `160 -> 162` | Propagar `bridge` y `onClientCreated={onClientsImported}` hacia `DailyBoardCoordinator` (`AppShellCoordinator` y `App` ya propagaban `onClientsImported`). |
| `tests/renderer/webcontents-zorder-guard.test.tsx` & `runtime-hydration-ui.test.tsx` | EDITADO | `339->345` / `386->390` | Llenar `onboarding-admin-password-confirm-input` en flujos Onboarding Paso 2 y verificar bloqueo si confirmación no coincide. |
| `tests/main/runtime-wiring-e2e.test.ts` | EDITADO | `326 -> 342` | Verificar IPC `system:select-directory` y campos `lanIp`, `downloadsRootPath` y `studioRuc` en `BootstrapResponse`. |
| `tests/renderer/onboarding-and-create-client.test.tsx` | CREADO | `326` | Suite dedicada para `PasswordInput` toggle (`tabIndex=-1`), `Examinar...` IPC, limpieza en vivo de alertas, checklist/PIN/Soporte Opcional, Paso 3/4, y `CreateClientModal` (oclusión Z-order, RBAC 1:1, Mod 11, En Trámite, 409, offline y alta en Tablero 0–9). |

### Sub-Lote `UAT-03B` — Drag & Drop Unificado y 5 Correcciones Críticas del Importador Excel

| Archivo | Acción | Presupuesto Líneas | Responsabilidad Exacta |
| --- | --- | --- | --- |
| `apps/desktop/src/server/importer/importer-types.ts` | EDITAR | `282 -> 305` | Agregar campos opcionales `sampleValue?: string \| null` en `ColumnMappingRule`, `sampleNames?: string[]` en `ColorRuleSummary`, y `headerRowIndex`, `subHeaderRowIndex`, `colorActions`, `extraDividerRule` en `SheetOverrideConfig`. |
| `apps/desktop/src/server/importer/column-mapper.ts` | EDITAR | `109 -> 118` | Capturar grafía `SEN[SC]ICO` para `vault:SENCICO:*` y restringir fallback genérico `CLAVE`/`USUARIO` -> `SUNAT_SOL` a cabeceras simples (`!h.includes('>')`). |
| `apps/desktop/src/server/importer/excel-inspector.ts` | EDITAR | `339 -> 415` | Soportar `headerOverrides`, ampliar `previewRows` a 15 filas con propagación de merges horizontales, extraer `sampleValue` real no vacío desde `dataStartRow` (enmascarado con `••••••`), y recolectar hasta 2 `sampleNames` por color detectado. |
| `apps/desktop/src/server/importer/forensic-sanitizer.ts` | EDITAR | `384 -> 410` | Respetar `headerRowIndex`/`subHeaderRowIndex` (`effectiveDataStartRow`), `colorActions` configurados en Paso 2 y `extraDividerRule` opcional al clasificar filas. |
| `apps/desktop/src/server/routes/importer.routes.ts` | EDITAR | `290 -> 325` | Aceptar `headerOverrides` en `/inspect` y `headerRowIndex`, `subHeaderRowIndex`, `colorActions`, `extraDividerRule` en `SheetConfigSchema` de `/dry-run` y `/commit`. |
| `apps/desktop/src/renderer/features/importer/importer-ui-types.ts` | EDITAR | `215 -> 236` | Espejar campos opcionales (`sampleValue`, `sampleNames`, `headerRowIndex`, `subHeaderRowIndex`, `colorActions`, `extraDividerRule`, `headerOverrides`) y `ExtraDividerRule`. |
| `apps/desktop/src/renderer/features/importer/importer-wizard-helpers.ts` | EDITAR | `226 -> 310` | Agregar `recomputeSheetHeadersFromPreview()`, `detectColumnTargetCollisions()`, actualizar `getMaskedColumnSample()` con `sampleValue` + máscara `••••••`, y propagar `s1`/`s2` completos en `buildImportRunPayload()`. |
| `apps/desktop/src/renderer/features/importer/ImportWizardCoordinator.tsx` | EDITAR | `418 -> 475` | Reemplazar doble botón por zona Drag & Drop + único botón `importer-select-file-btn`, re-inspeccionar en servidor con `headerOverrides` al ajustar cabecera en Paso 1, y pasar `onDecideDuplicatesBatch` al Paso 4. |
| `apps/desktop/src/renderer/features/importer/Step1SheetsHeaders.tsx` | EDITAR | `218 -> 240` | Sincronizar `subHeaderRowIndex = headerRowIndex + 1` al cambiar cabecera, leer columnas recalculadas desde `columnsBySheet` para mostrar nombres vivos de 1 o 2 niveles, y corregir resaltado de filas activas. |
| `apps/desktop/src/renderer/features/importer/Step2ColorsDividers.tsx` | EDITAR | `218 -> 248` | Renderizar `sampleNames` por cada color y separar visualmente los bloques divisores detectados automáticamente de la regla adicional opcional (`importer-divider-input`). |
| `apps/desktop/src/renderer/features/importer/Step3ColumnsTemplates.tsx` | EDITAR | `234 -> 295` | Mostrar banner y filas de colisión (`importer-col-collision-alert`), bloquear `importer-next-btn` con conflictos activos, y colapsar por defecto columnas vacías `COL_XX` bajo `importer-empty-cols-toggle`. |
| `apps/desktop/src/renderer/features/importer/Step4DryRunSummary.tsx` | EDITAR | `157 -> 175` | Mostrar chip diferenciado de alertas DNI/Fórmulas y desglose claro en etiqueta de pestaña (`RUC · DNI · Fórmulas`) explicando el total (`21` vs `25`). |
| `apps/desktop/src/renderer/features/importer/DuplicateConsoleSideBySide.tsx` | EDITAR | `242 -> 305` | Anclar barra de decisión sticky superior sobre tabla compacta scrolleable y agregar botón `"Aplicar recomendación a todos los pendientes"` con panel de confirmación explícito inline. |
| `tests/renderer/importer-duplicates-ui.test.tsx` | EDITAR | `419 -> 455` | Actualizar máscara `'******'` -> `'••••••'` (`L72, L105, L327`), validar Drag & Drop `.xlsx`/`.xls`, colisiones en Paso 3, colapso `COL_XX`, recálculo `Filas 9-10`, desglose `RUC/DNI/Fórmulas` y acción masiva en duplicados. |
| `tests/server/importer-pilot-replica.test.ts` & `importer-duplicates-upsert.test.ts` | EDITAR | `451->495` / `384->425` | Agregar pruebas unitarias/integración de `CLAVE > SENSICO` -> `vault:SENCICO:secret` sin colisión `SUNAT_SOL`, `sampleValue` en filas `> 10` enmascarado con `••••••`, `sampleNames` por color, y `headerOverrides` en `/inspect` + `/dry-run`. |

---

## (e) Plan de Pruebas y Compuertas DoD

### Compuerta Intermedia (`UAT-03A`)

1. `npm run audit:quality` -> `AUDIT_RESULT=PASS`, `OVER_LIMIT_FILES=0`, `BOM_VIOLATIONS=0`, `CRLF_VIOLATIONS=0`, `PLACEHOLDER_VIOLATIONS=0`, `EMOJI_VIOLATIONS=0`.
2. `npm run check:deps` + `npm run typecheck` + `npm run lint` -> `0` errores.
3. `npx vitest run tests/renderer/onboarding-and-create-client.test.tsx tests/renderer/webcontents-zorder-guard.test.tsx tests/renderer/runtime-hydration-ui.test.tsx tests/renderer/board-and-multisession.test.tsx tests/renderer/diagnostics-ui.test.tsx` -> 100 % verde, certificando:
   - `PasswordInput` alterna `type="password"` <-> `type="text"` en Onboarding Paso 2, `LoginScreen`, `PinLockScreen` y `TechSupportLoginGate` sin romper `UsersPermissionsPanel`.
   - `localError` desaparece al editar cualquier campo en `ServerSetupSteps`; `Examinar...` invoca `selectDirectory`; `Confirmar Contraseña Maestra`, checklist `min(8)`, contador `X/6` del PIN y `(Opcional)` en Soporte Técnico funcionan según especificación.
   - `RecoveryKeyCeremonyStep` exhibe `Paso 3 de 3`, valida últimos 4 caracteres en vivo y omite `Volver` post-bootstrap; Paso 4 muestra Estudio, RUC, carpeta e IP LAN real.
   - `CreateClientModal` invoca `setPortalOverlayState({ occluded: true, reason: 'board-create-client' })` antes de montarse, valida Módulo 11 o `En Trámite`, respeta modo offline y agrega contribuyentes al Tablero 0–9 vía `POST /api/v1/clients`.

### Compuerta Final (`UAT-03B` y Cierre de `PLAN-UAT-03`)

1. `npm run audit:quality` + `npm run check:deps` + `npm run typecheck` + `npm run lint` + `npm run format:check` -> 100 % verde (`0` clases `blue-*`, `0` emojis, `0` sobre-límites).
2. `npx vitest run` -> totalidad de suites (`50 / 50` o superior) en verde sin aserciones relajadas ni pruebas omitidas.
3. `npm run dist:pilot` -> build instalable limpio con verificación `verify:hygiene` y smoke `CONTABCORE_SMOKE_EXIT=1`.
4. **Checklist Manual Obligatorio en `ContabCore Studio.exe` (incluyendo `CLAVES SOL 2026.xlsx`):**
   - Onboarding completo desde cero: probar error en Paso 1 y confirmar que desaparece al tipear, probar `Examinar...` y selector visual de color, probar botón de ojo animado y checklist en Paso 2 dejando Soporte Técnico vacío, validar hoja de impresión en Paso 3 y verificar resumen + IP LAN real en Paso 4.
   - Tablero 0–9: crear manualmente un contribuyente con RUC válido y uno `En Trámite (sin RUC)` y comprobar persistencia tras reiniciar la aplicación.
   - Importador Excel con `CLAVES SOL 2026.xlsx`:
     - Confirmar único botón + Drag & Drop funcional (y rechazo/guía al soltar `.xls`).
     - En Paso 1, cambiar `Cabecera` a `Fila 9` con `Fusión 2 niveles`: verificar badge `Filas 9-10`, filas resaltadas `9-10`, y actualización real de cabeceras al marcar/desmarcar 2 niveles.
     - En Paso 2, verificar ejemplos de razón social junto a cada color y separación clara entre bloques detectados y regla adicional opcional.
     - En Paso 3, confirmar que `CLAVE` apunta a `SUNAT SOL — Clave` y `CLAVE > SENSICO` apunta a `SENCICO — Clave` (`0` colisiones), que `DNI`, `CLAVE`, `FECHA INICIO` y `SIRE > AFECTO` muestran muestra real (`••••••` en claves), que `COL_30..34` aparecen colapsadas, y que forzar una colisión manual bloquea el avance hasta corregirla.
     - En Paso 4, verificar explicación clara del conteo `21` vs `25`, acceso inmediato a la barra de decisión de duplicados sin scroll excesivo y resolución masiva con confirmación.

---

## (f) Decisiones Cerradas en Ejecución (`UAT-03A` y Aprobación `UAT-03B`)

1. **Botón `Volver` en Paso 3 (`RecoveryKeyCeremonyStep.tsx`):** **CERRADO / CONFIRMADO** — no mostrar botón `Volver` tras el bootstrap (`POST /api/v1/studio/bootstrap`), sustituyéndolo por indicador `Paso 3 de 3` y aviso claro de estudio ya inicializado para evitar `409 ALREADY_BOOTSTRAPPED`.
2. **Enmascarado `••••••` vs `******` en muestras de claves (`UAT-03B`):** **APROBADO** — adoptar `'••••••'` en `excel-inspector.ts` y `importer-wizard-helpers.ts`, actualizando `tests/renderer/importer-duplicates-ui.test.tsx:72,105,327` (`******` -> `••••••`).
3. **Actualización de 2 pruebas de Onboarding por campo obligatorio `Confirmar Contraseña Maestra`:** **CERRADO / EJECUTADO en `UAT-03A`** — `tests/renderer/webcontents-zorder-guard.test.tsx` y `tests/renderer/runtime-hydration-ui.test.tsx` actualizadas con `onboarding-admin-password-confirm-input`.
4. **Canal IPC `system:select-directory`:** **CERRADO / EJECUTADO en `UAT-03A`** — creado `SYSTEM_SELECT_DIRECTORY: 'system:select-directory'` reutilizable para `PLAN-UAT-05`, preservando `DOWNLOADS_CONFIGURE_ROOT` intacto.
5. **Re-inspección backend con `headerOverrides` en Paso 1 (`UAT-03B`):** **APROBADO** — al cambiar `headerRowIndex`/`subHeaderRowIndex` en Paso 1, la UI recalcula sincrónicamente y re-inspecciona en `/api/v1/importer/inspect` con `headerOverrides` propagados hacia `/dry-run` y `/commit`.

---

## (g) Bitácora de Ejecución y Hallazgos

| Fecha / Hora | Sub-Lote | Commit / Rama | Resultado | Hallazgos y Observaciones |
| --- | --- | --- | --- | --- |
| 2026-12-01 | Planificación Forense | `develop` (`6c16fa0`) | `COMPLETADO` | Auditoría de solo lectura completada sobre Onboarding/Auth/IPC, motor ExcelJS/Wizard Importador, Tablero 0–9/clientes y 6 suites de pruebas. Hallazgos críticos: `CLAVE > SENSICO` caía al fallback `SUNAT_SOL` por grafía `SENSICO` vs `SENCICO` (`column-mapper.ts:56,70`); `Step1` dejaba `subHeaderRowIndex` fijo al cambiar `headerRowIndex` (`Filas 9-2`) y `forensic-sanitizer.ts:142` ignoraba cambios de cabecera de Paso 1; `getMaskedColumnSample` solo leía 10 filas de `previewRows`; `DailyBoardCoordinator.onRegisterFirstClient` no estaba conectado en `ShellContentRouter.tsx:72-83`; y Paso 2 ya ejecutó `bootstrap` antes de Paso 3 (`409 ALREADY_BOOTSTRAPPED` si se volviera atrás). |
| 2026-12-01 | `UAT-03A` | `develop` (post-`6c16fa0`) | `COMPLETADO` | Implementado `PasswordInput.tsx` con animación CSS y `tabIndex={-1}` integrado en `ServerSetupSteps`, `LoginScreen`, `PinLockScreen` y `TechSupportLoginGate` (`UsersPermissionsPanel.tsx` intacto); canal IPC `system:select-directory` (`dialog.showOpenDialog`) y campos `lanIp`/`downloadsRootPath`/`studioRuc` en `BootstrapResponse`; limpieza reactiva de alertas, `<input type="color">` seguro, confirmación de clave, checklist `min(8)`, contador `X/6`, `(Opcional)` Soporte Técnico, `Paso 3 de 3` sin retorno con hoja `@media print` y resumen LAN en Paso 4; y `CreateClientModal.tsx` con RBAC `SUPERADMIN`/`OPERATIONAL_ADMIN` (`clients.routes.ts:52`), oclusión `WebContentsView`, Módulo 11, `En Trámite`, manejo `409` y guardia offline en Tablero 0–9. |
