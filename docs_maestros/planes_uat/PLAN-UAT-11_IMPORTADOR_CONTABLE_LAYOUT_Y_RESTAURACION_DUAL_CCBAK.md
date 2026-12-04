# PLAN-UAT-11 — Importador Contable Integral, Corrección Global de Layout/Modales y Restauración Dual Segura `.ccbak`

---

## (a) Metadatos y Estado Vivo

| Campo | Valor |
| :--- | :--- |
| **Documento** | `PLAN-UAT-11_IMPORTADOR_CONTABLE_LAYOUT_Y_RESTAURACION_DUAL_CCBAK.md` |
| **Versión / Estado** | `100 % COMPLETADO — LISTO PARA VALIDACIÓN MANUAL` (`UAT-11A` `1c82961`, `UAT-11B` `f0a826b`, `UAT-11C` COMPLETADO) |
| **Rama de trabajo** | `develop` |
| **Línea base verificada** | Commit `87378c2` (`PLAN-UAT-01` a `PLAN-UAT-10` cerrados al 100 %, `64 / 64` suites y `211 / 211` pruebas Vitest en verde) |
| **Origen de hallazgos** | Prueba real con libro Excel contable (`CLAVES SOL 2026.xlsx`, 3 hojas, 355+ empresas) + revisión UX/UI de Onboarding, Respaldos y Shell |
| **Empaquetados objetivo** | Dual obligatorio al cerrar `UAT-11C`: `npm run dist:commercial` y `npm run dist:pilot` + `verify-build-hygiene.mjs` |

### División estricta en 3 sub-lotes atómicos

| Sub-lote | Alcance atómico | Objetivo principal | Estado actual |
| :--- | :--- | :--- | :--- |
| **`UAT-11A`** | Criptografía Dual `.ccbak` Backend + Fixes Motor Importador + Higiene `003` | Soportar envoltorio dual (`ADMIN_PASSWORD` + `RECOVERY_KEY`) 100 % retrocompatible en `.ccbak`; corregir `BENEFICIARIO > FINAL`, sub-encabezados enmascarados y `rowSnippet`; activar `MIGRATION_003_PACKAGED`. | COMPLETADO (`1c82961`) |
| **`UAT-11B`** | Layout Global sin Recortes + Fix Backdrop Onboarding + UI Restauración Dual `.ccbak` | Corregir de raíz la altura del Shell y márgenes inferiores sin tocar la geometría nativa `WebContentsView` en `workspace`; portales a `document.body` en `OnboardingConfirmModal` y `SuperadminRecoveryModal`; pestañas duales en `RestoreCcbakStep` y `RestoreCcbakModal` con visualización de `generatedRecoveryKey`. | COMPLETADO (`f0a826b`) |
| **`UAT-11C`** | Rediseño Contable Integral Importador (Pasos 1–4) + Anti-Overflow + Empaquetado Dual | Rehacer los 4 pasos en lenguaje contable guiado sin duplicidad visual ni jerga técnica, nombres humanos de colores, `PLAME` legible, ocultamiento de `Actualizar Existente` en `INTRA_FILE`, anti-overflow `1280x720` / `1366x768` / `1920x1080` y compilación dual final. | COMPLETADO |

### Límites estrictos e inmutabilidad

1. **Queda explícitamente fuera de `PLAN-UAT-11` (reservado para `PLAN-UAT-12`):**
   - Modificar `PortalViewManager` o la navegación post-login dentro de los portales SUNAT.
   - Modificar lógica funcional del Tablero 0–9 o de la Ficha 360 (únicamente se ajustan márgenes/padding de sus contenedores de página para evitar cortes contra el borde inferior).
   - Habilitar PIN de 4–6 dígitos para descifrar archivos `.ccbak` fuera de línea (prohibición criptográfica absoluta por vulnerabilidad ante fuerza bruta offline).
   - Instalar dependencias npm externas o modificar `package.json`.
2. **Inmutabilidad absoluta:** Prohibido modificar `docs_maestros/01` a `07`, `001_init.sql`, `002_commercial_branding.sql`, `003_worker_portfolio_scope.sql` y `electron-builder.yml`.
3. **Estándares de calidad:** Español contable con tildes/`ñ`, `REMAINING_BLUE_CLASSES=0`, `OVER_LIMIT_FILES=0` (`<= 550` líneas en coordinadores, rutas e `index`; `<= 600` en submódulos y pruebas), `0` emojis o símbolos `\u2600-\u27BF`, `0` violaciones `dependency-cruiser` y `AUDIT_RESULT=PASS`.

---

## (b) Diagnóstico Forense Exacto

### 1. Respaldos `.ccbak` y criptografía actual (`apps/desktop/src/server/backups/`)

Nota de ruta real en disco: el módulo de respaldos reside en `apps/desktop/src/server/backups/` (`ccbak-types.ts`, `ccbak-packager.ts`, `disaster-restore.ts`, `backup-history-repo.ts`, `drive-token-store.ts`, `google-drive-client.ts`); no existe la carpeta `apps/desktop/src/server/backup/`.

#### Formato binario y esquema de llaves verificado
1. En `apps/desktop/src/server/backups/ccbak-packager.ts` (líneas 22–30, 70–92 y 236–268), el contenedor `.ccbak` sigue exactamente la estructura binaria `CCBAK1`:
   - `CCBAK_MAGIC_BUF` (`6` bytes: `'CCBAK1'`).
   - `headerLength` (`4` bytes big-endian uint32).
   - `headerJsonBytes` (`UTF-8` del objeto JSON de cabecera, que incluye actualmente `wrappedVmkRecovery`, `salt`, `pbkdf2Iterations`, entre otros metadatos).
   - `SHA256(headerJsonBytes)` (`32` bytes de verificación íntegra de cabecera).
   - `iv` (`12` bytes) y `authTag` (`16` bytes).
   - `ciphertext`: payload cifrado con `AES-256-GCM` de un blob comprimido con `gzip` cuyo interior contiene `[innerLen 4B BE | innerMeta JSON | sqliteBytes]`.
2. **Hallazgo crítico de diseño criptográfico (acoplamiento de `outerKey` a `recoveryKey`):**
   - En `ccbak-packager.ts` (línea 259): `outerKey = deriveCcbakPayloadKey(recoveryKey, salt, pbkdf2Iterations);`.
   - En `apps/desktop/src/server/backups/disaster-restore.ts` (líneas 95 y 107): el proceso primero desenvuelve `vmk` usando `inspected.header.wrappedVmkRecovery` con `recoveryKey`, **y además** vuelve a derivar `outerKey = deriveCcbakPayloadKey(recoveryKey, salt, inspected.header.pbkdf2Iterations)` directamente desde `recoveryKey` para descifrar el payload `AES-256-GCM`.
   - **Implicación directa:** No basta con incrustar un segundo sobre `adminPasswordWrap` de la `VMK` en la cabecera del `.ccbak`. Si `outerKey` sigue derivándose de `recoveryKey`, un contador que ingrese únicamente Usuario + Contraseña Maestra del `SUPERADMIN` podría desenvolver `ctx.vmk`, pero **seguiría sin poder descifrar el payload SQLite `.ccbak`**. Por lo tanto, los `.ccbak` nuevos deben derivar `outerKey` desde la `VMK` (`VMK_HKDF_V2`) manteniendo lectura retrocompatible (`RECOVERY_KEY_V1`) para respaldos históricos.

#### Auditoría de puntos de ciclo de vida y UI de restauración
- **Nacimiento y cambio de contraseña del `SUPERADMIN`:**
  - Onboarding PC Principal: `apps/desktop/src/main/ipc/onboarding-flows.ts` (`executeServerOnboardingFlow`).
  - Bootstrap / edición de usuarios: `apps/desktop/src/server/routes/studio-users.routes.ts` (creación bootstrap y `PATCH /api/v1/users/:id`).
  - Recuperación con Hoja de Resguardo: `apps/desktop/src/server/routes/auth-pairing.routes.ts` (`POST /api/v1/auth/recover-superadmin`) junto con `apps/desktop/src/server/auth/superadmin-recovery-service.ts`.
  - **Nota sobre estudios actualizados desde `87378c2`:** un estudio ya inicializado antes de `PLAN-UAT-11` aún no tendrá `keys/vmk_admin_password_wrap.json` en disco mientras el `SUPERADMIN` no cambie ni recupere contraseña (o no se cree oportunistamente al autenticar por contraseña en `POST /api/v1/auth/login`).
- **Restauración actual y bug UX en modal de Administración:**
  - `executeCcbakRestoreFlow` (`apps/desktop/src/main/ipc/onboarding-flows.ts`, líneas 176–229) y `onboarding-auth-ipc.ts` (`onboarding:restore-ccbak`) aceptan únicamente `recoveryKey` y escriben `recovery_key.dpapi` + `vmk_recovery_wrap.json`.
  - `POST /api/v1/backups/restore` (`apps/desktop/src/server/routes/backups.routes.ts`) exige hoy `recoveryKey`.
  - En `apps/desktop/src/renderer/features/admin/TripleBackupPanel.tsx` (líneas 108 y 361–374), los errores devueltos al restaurar se muestran en el banner de fondo del panel (`TripleBackupPanel`) en vez de mostrarse inline dentro de `RestoreCcbakModal.tsx`, ocultando mensajes de error críticos detrás del modal abierto.

### 2. Causa exacta del recorte inferior de botones en el Shell y vistas desplazables

1. **Verificación de barra superior / ventana:**
   - NO existe componente `TitleBar` HTML custom en el proyecto. En `apps/desktop/src/main/index.ts`, la ventana usa marco nativo del SO (`1366x768`, `minWidth: 1280`, `minHeight: 720`, `menuBarVisibility: false`).
   - En el renderer, `AppShellCoordinator.tsx` monta `TopBar.tsx` (`h-14 shrink-0`) y `SidebarNav.tsx`.
2. **Triple causa raíz en `AppShellCoordinator.tsx` y `ShellContentRouter.tsx`:**
   - **Causa 1 (contención de scroll flex-column en `<main>`):** En `apps/desktop/src/renderer/features/shell/AppShellCoordinator.tsx` (línea 286), `<main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-4">` aplica simultáneamente `flex flex-col` y `overflow-y-auto p-4`. En el motor de layout Chromium/Electron, cuando un contenedor `flex-col` hace overflow vertical, el `padding-bottom` del propio contenedor scrollable (`p-4`) colapsa respecto al contenido excedente o deja los controles finales pegados al borde inferior.
   - **Causa 2 (`h-full` forzado en el wrapper de rutas desplazables):** En `apps/desktop/src/renderer/features/shell/ShellContentRouter.tsx` (líneas 151–157, `data-testid="shell-route-stage"`), todas las rutas heredan `className="animate-view-enter flex h-full min-h-0 min-w-0 flex-1 flex-col"`. En rutas desplazables como el Importador (`ImportWizardCoordinator.tsx`, donde hay barra de pasos arriba y contenido/pie debajo), `h-full` fuerza la altura exacta del área visible del `<main>` antes del overflow, empujando el pie de botones (`Ejecutar Limpieza y Revisión Final`, `Paso 2`) contra el límite inferior. Sin embargo, para `activeRoute === 'workspace'` (vista nativa con `WebContentsView` + `PortalViewportAnchor`), `h-full min-h-0 flex-1` es **obligatorio** (y verificado explícitamente por `tests/renderer/commercial-polish-uat09.test.tsx`, línea 257).
   - **Causa 3 (altura raíz `h-screen` y ausencia de respiro inferior propio en vistas):** `AppShellCoordinator.tsx` (línea 229) usa `h-screen` en vez de ajustarse fluidamente al contenedor raíz (`h-full min-h-0`), y las vistas desplazables (`ImportWizardCoordinator.tsx`, `Step1`..`Step4`, `DailyBoardCoordinator.tsx`, `CampaignsBoardCoordinator.tsx`, `HierarchyHubCoordinator.tsx`, `AdminCenterCoordinator.tsx`, `AuditChainViewer.tsx`, `SqliteMaintenanceConsole.tsx`) no garantizan `pb-8` / `pb-10` ni pies sticky con separación inferior limpia. Nota de mapeo en disco: los archivos mencionados en el diagnóstico preliminar como `AuditLogViewer.tsx` y `TechMaintenancePanel.tsx` se llaman en disco `AuditChainViewer.tsx` y `SqliteMaintenanceConsole.tsx` (orquestados bajo `DiagnosticsCoordinator.tsx`).

### 3. Causa exacta del backdrop recortado en `OnboardingConfirmModal.tsx`

- En `apps/desktop/src/renderer/features/onboarding/OnboardingWizardCoordinator.tsx` (línea 174), todas las etapas del asistente se renderizan dentro de `<div key={stage} className="animate-view-enter">`, anidado dentro de la tarjeta blanca centrada del Onboarding.
- En `apps/desktop/src/renderer/styles/index.css` (líneas 62–71 y 132–134), `.animate-view-enter` aplica `animation: cc-view-enter 180ms ease-out both;` donde `@keyframes cc-view-enter` finaliza en `to { opacity: 1; transform: translateY(0); }`.
- Según la especificación CSS, `animation-fill-mode: both` (`forwards`) mantiene `transform: translateY(0)` aplicado indefinidamente al terminar la animación. Cualquier elemento con `transform !== none` crea un nuevo `containing block` para descendientes con `position: fixed`. Como resultado, `<div className="fixed inset-0 ...">` de `OnboardingConfirmModal.tsx` queda atrapado y recortado dentro del rectángulo de la tarjeta blanca en lugar de cubrir el `100 %` del viewport.
- El mismo riesgo estructural existe para `SuperadminRecoveryModal.tsx` y para cualquier modal futuro montado dentro de `shell-route-stage` (que también usa `.animate-view-enter`).

### 4. Hallazgos del motor del Importador Excel (`CLAVES SOL 2026.xlsx`) y Higiene `003`

1. **`BENEFICIARIO > FINAL` clasificado como Campo Personalizado (65 %):** `apps/desktop/src/server/importer/column-mapper.ts` (línea 66) e `importer-column-helpers.ts` (línea 104) evalúan `/BENEFICIARIO\s*FINAL/`, patrón que falla cuando el encabezado contiene `>` u otros separadores intermedios (`'BENEFICIARIO > FINAL'`).
2. **Enmascarado innecesario de sub-encabezados repetidos:** En `apps/desktop/src/server/importer/excel-inspector.ts` (línea 381), la expresión `val && r >= dataStartRow && (secretCols.has(c) || containsSensitiveSecretText(val))` enmascara como `••••••` filas que en realidad fueron detectadas por `subtable-header-detector.ts` como `repeatedHeaderRows` (por ejemplo, fila 15 de `EN TRAMITE` con el título literal `"CONTRASEÑA"`). Lo mismo ocurre en `Step1SheetsHeaders.tsx` (línea 289) cuando `!isHdr` no contempla filas de sub-encabezado repetido.
3. **Filas `CONTRIBUYENTE SIN NOMBRE` sin contexto legible:** `apps/desktop/src/server/importer/forensic-sanitizer.ts` (línea 485) construye `CONTRIBUYENTE SIN NOMBRE (<hoja>:<fila>)` sin aportar un extracto de celdas seguras de la fila en `PendingRucRowReport`, dejando al contador a ciegas en Paso 4.
4. **Consola de Duplicados (`DuplicateConsoleSideBySide.tsx`):**
   - `fmtField` (líneas 101–108) carece de rama para `plameMode`, imprimiendo valores técnicos crudos (`'NO'`, `'PLAME_AFP'`) en lugar de usar `formatPlameModeLabel(...)`.
   - El arreglo de acciones `BTNS` (líneas 332–351) siempre renderiza el botón `importer-dup-btn-upsert` (`Actualizar Existente`) incluso cuando `active.sourceKind === 'INTRA_FILE'` (no existe cliente en BD contra el cual actualizar).
5. **Colores humanos repetidos en Paso 2 (`importer-colors.ts` / `Step2ColorsDividers.tsx`):** `apps/desktop/src/server/importer/importer-colors.ts` (línea 107) mapea `#E2EFD9` hacia `OTHER` (`"Otro tono"`), provocando múltiples filas etiquetadas `"Otro tono"` y mostrando códigos `#Hex` crudos en la interfaz principal.
6. **Trazabilidad de migración `003` en empaquetado (`scripts/verify-build-hygiene.mjs`):** Aunque `apps/desktop/electron.vite.config.ts` (líneas 28–37, `copyMainAssetsPlugin`) ya copia todos los archivos `.sql` de `migrations/` hacia `out/main/migrations`, `scripts/verify-build-hygiene.mjs` únicamente verifica y reporta `MIGRATION_001_PACKAGED` y `MIGRATION_002_PACKAGED`, omitiendo `MIGRATION_003_PACKAGED`.

### 5. Cruce completo con pruebas existentes (impacto en selectores y aserciones)

| Archivo de prueba (líneas actuales) | Aserción / selector afectado | Ajuste exacto planificado | Sub-lote |
| :--- | :--- | :--- | :--- |
| `tests/build/package-hygiene.test.ts` (`375/600`) | Líneas 68–92, 135–166, 248–259: fixtures `clean-out`, `dirty-*`, `mkClean`, `dpapi-leak` solo crean `001` y `002`. | Incluir `003_worker_portfolio_scope.sql` en los fixtures y añadir prueba negativa para `hasMigration003` / `MIGRATION_003_PACKAGED=False`. | `UAT-11A` |
| `tests/renderer/onboarding-and-create-client.test.tsx` (`482/600`) | Líneas 351–392: espera `onboarding-restore-key-input` directo en `RestoreCcbakStep` sin cambiar de pestaña. | Validar la pestaña por defecto `ADMIN_PASSWORD` (usuario + contraseña maestra) y hacer clic en la pestaña `RECOVERY_KEY` antes de ingresar los 16 códigos. | `UAT-11B` |
| `tests/renderer/popover-and-drafts-uat10.test.tsx` (`377/600`) | Líneas 339–348: interactúa con `admin-restore-key-input` en `RestoreCcbakModal` sin cambiar de pestaña. | Seleccionar la pestaña de 16 códigos para probar `admin-restore-key-input` y verificar también la exclusión Zero-Trust de `adminPassword` en `useModalDraftStore`. | `UAT-11B` |
| `tests/renderer/commercial-polish-uat09.test.tsx` (`375/600`) | Líneas 257, 332, 371–373: exige `styles/index.css` con `@keyframes cc-view-enter` y `.animate-view-enter`, `<form className="animate-modal-enter ...">` en `admin-restore-modal`, y `h-full` en `shell-route-stage` cuando `activeRoute === 'workspace'`. | Mantener `@keyframes cc-view-enter`, `.animate-view-enter` y `<form className="animate-modal-enter ...">`; conservar `h-full` en `shell-route-stage` exclusivamente cuando `activeRoute === 'workspace'`. | `UAT-11B` |
| `tests/renderer/responsive-anti-overflow.test.tsx` (`148/600`) | Línea 106: `expect(shellRoot).toHaveClass('h-screen', 'overflow-x-hidden', 'overflow-y-hidden')`. | Actualizar expectativa de `shellRoot` al pasar de `h-screen` a `h-full min-h-0` y verificar ausencia de desborde/corte en `1280x720`, `1366x768` y `1920x1080`. | `UAT-11B` |
| `tests/renderer/importer-persistence-ux.test.tsx` (`437/600`) | Líneas 239 y 248 (`importer-template-infotip`, `importer-two-level-help-btn` colapsados); líneas 264–266 (`'Mostrar 1 columna vacía sin datos (COL_XX)'`); línea 361 (`w-60` en `importer-ruc-input-CLAVE 26:12`). | Abrir `importer-manual-adjust-toggle` antes de consultar InfoTips de Paso 1; actualizar texto sin `(COL_XX)`; usar `w-60 max-w-full` en `MissingRucAndDniTray` para mantener clase `w-60` sin overflow. | `UAT-11C` |
| `tests/renderer/importer-duplicates-ui.test.tsx` (`553/600`) | Línea 325 (`importer-divider-input`); líneas 331/336 (`importer-add-custom-field-btn`, `importer-save-template-btn`); línea 385 (`importer-dup-btn-upsert` en grupo 0 `INTRA_FILE`); línea 514 (`importer-header-row-select`). | Abrir toggles colapsables antes de interactuar; actualizar L385 para exigir `queryByTestId('importer-dup-btn-upsert') === null` en `INTRA_FILE` y seleccionando `duplicateGroups[19]` (`EXISTING_DB`) verificar su presencia; mover nuevas aserciones a archivo nuevo `importer-accounting-ux-uat11.test.tsx` por holgura de líneas (`553/600`). | `UAT-11C` |
| `tests/renderer/admin-center-ui.test.tsx` (`549/600`) | Archivo ya al límite (`549/600` líneas). | No congestionar este archivo: crear suite dedicada `tests/renderer/backup-dual-restore-uat11.test.tsx`. | `UAT-11B` |
| `tests/renderer/ficha360-and-dropdowns-uat08.test.tsx` (`362/600`) | Líneas 350–360: exige los 6 `<optgroup>` exactos en `Step3ColumnsTemplates`. | Preservar intactos los 6 `<optgroup>` en `Step3ColumnsTemplates` y `importer-column-helpers.ts`. | `UAT-11C` |

---

## (c) Diseño Técnico Detallado

### 1. Sub-lote `UAT-11A` — Criptografía Dual `.ccbak` Zero-Trust (100 % Retrocompatible), Fixes de Motor del Importador e Higiene `003`

#### A. Esquema Criptográfico de Envoltorio Dual (`vmk_admin_password_wrap.json` + `.ccbak`)
1. **Derivación KEK de Administrador (`ADMIN_PASSWORD`) — Sin PIN offline:**
   - Módulo dedicado `apps/desktop/src/server/crypto/admin-password-wrap.ts`.
   - Normalización canónica: `normalizeUsername(username)` (trim + minúsculas) + `'\0'` + `plaintextPassword` codificado en UTF-8.
   - Derivación en RAM: `crypto.pbkdf2Sync(inputBuffer, salt, 600_000, 32, 'sha512')` con `salt` aleatorio criptográfico de `32` bytes (`crypto.randomBytes(32)`).
   - Envoltorio de `VMK`: `AES-256-GCM` sobre los `32` bytes de `ctx.vmk` (`iv` de `12` bytes aleatorios, `authTag` de `16` bytes, AAD vinculante del esquema `'contabcore-admin-vmk-wrap-v1'`).
   - Persistencia exclusiva del sobre cifrado en `keys/vmk_admin_password_wrap.json`:
     ```json
     {
       "version": 1,
       "kdf": "PBKDF2-HMAC-SHA512",
       "iterations": 600000,
       "usernameNormalized": "admin",
       "salt": "<base64-32B>",
       "iv": "<base64-12B>",
       "authTag": "<base64-16B>",
       "ciphertext": "<base64-32B>",
       "updatedAt": "2026-12-04T..."
     }
     ```
   - Zeroización determinista en bloque `finally` (`inputBuffer.fill(0)`, `kek.fill(0)`, copia local de `vmk.fill(0)`). **Jamás** se persiste contraseña en claro, hash reutilizable ni derivación por PIN.
2. **Sincronización automática del sobre durante el ciclo de vida completo del `SUPERADMIN`:**
   - `executeServerOnboardingFlow` (`apps/desktop/src/main/ipc/onboarding-flows.ts`): crea `vmk_admin_password_wrap.json` junto a `vmk_recovery_wrap.json`.
   - `studio-users.routes.ts`: genera/actualiza el sobre cuando se crea el `SUPERADMIN` bootstrap (si aplica) y en `PATCH /api/v1/users/:id` siempre que el usuario objetivo tenga `role === 'SUPERADMIN'` y se modifique su contraseña (o su `username` junto a una contraseña verificada; nota: en cambio exclusivo de username del `SUPERADMIN` sin contraseña nueva, se exige contraseña actual si requiere re-envolver `usernameNormalized`).
   - `auth-pairing.routes.ts` (`POST /api/v1/auth/recover-superadmin`) y `superadmin-recovery-service.ts`: al restablecer contraseña maestra del `SUPERADMIN` con Hoja de Resguardo (`RESET`), re-envuelven `ctx.vmk` actualizando `vmk_admin_password_wrap.json` de inmediato.
   - *(Opcional pendiente de confirmación en sección (f))*: en `POST /api/v1/auth/login`, si `role === 'SUPERADMIN'`, la autenticación fue por contraseña maestra (nunca por PIN) y aún no existe `vmk_admin_password_wrap.json` (estudios migrados desde `87378c2`), crear el sobre en RAM de forma transparente.
3. **Empaquetado `.ccbak` retrocompatible (`ccbak-types.ts`, `ccbak-packager.ts`, `disaster-restore.ts`):**
   - **Cabecera JSON extendida del `.ccbak` (verificada por `SHA256(headerJsonBytes)`):**
     - `payloadKeyMode?: 'RECOVERY_KEY_V1' | 'VMK_HKDF_V2'` (ausente en archivos anteriores -> equivale a `'RECOVERY_KEY_V1'`).
     - `adminPasswordWrap?: AdminPasswordWrapPayload | null` (nuevo tipo para el sobre leído desde `keys/vmk_admin_password_wrap.json` al generar el respaldo).
   - **Desacoplamiento criptográfico seguro de `outerKey` para respaldos nuevos:**
     - Al crear un nuevo `.ccbak` (`ccbak-packager.ts`):
       1. `wrappedVmkRecovery` sigue envolviendo `ctx.vmk` con la Hoja de Resguardo de 256 bits (`RECOVERY_KEY`), manteniendo al 100 % la restauración física por 16 códigos.
       2. Si existe `vmk_admin_password_wrap.json`, se embebe como `adminPasswordWrap` en la cabecera JSON.
       3. El `outerKey` que cifra el payload comprimido `AES-256-GCM` se deriva con `crypto.hkdfSync('sha256', vmk, salt, Buffer.from('contabcore-ccbak-payload-v2', 'utf8'), 32)` y se marca `payloadKeyMode: 'VMK_HKDF_V2'`.
   - **Lectura y restauración dual (`disaster-restore.ts`):**
     - Acepta `{ mode: 'RECOVERY_KEY', recoveryKey }` o `{ mode: 'ADMIN_PASSWORD', adminUsername, adminPassword }` (conservando `'RECOVERY_KEY'` por defecto en llamadores internos existentes si aplica).
     - En modo `RECOVERY_KEY`: desenvuelve `vmk` desde `wrappedVmkRecovery`. Si `payloadKeyMode === 'VMK_HKDF_V2'`, deriva `outerKey` por HKDF desde `vmk`; si está ausente o es `'RECOVERY_KEY_V1'`, deriva `outerKey` con `deriveCcbakPayloadKey(recoveryKey, salt, pbkdf2Iterations)` (compatibilidad total con respaldos `.ccbak` previos).
     - En modo `ADMIN_PASSWORD`:
       - Si falta `adminPasswordWrap` en la cabecera o `payloadKeyMode !== 'VMK_HKDF_V2'`, aborta de inmediato con el código tipado `CCBAK_LEGACY_RECOVERY_KEY_ONLY` y el mensaje en español: *"Este respaldo fue creado con una versión anterior y solo admite la Hoja de Resguardo de 16 códigos. Los respaldos nuevos ya permiten restaurar con Usuario y Contraseña Maestra"*.
       - Valida `normalizeUsername(adminUsername) === adminPasswordWrap.usernameNormalized` y deriva la KEK con PBKDF2-HMAC-SHA512 (`600_000` iteraciones) + desenvuelve `vmk` con AES-256-GCM (si falla, lanza error tipado de credenciales inválidas sin filtrar detalles).
       - Deriva `outerKey` mediante HKDF-SHA256 sobre la `vmk` ya desenvuelta y restaura la base SQLite verificando integridad de cabecera (`SHA-256`) y `authTag` (`AES-256-GCM`).
     - **Post-restauración en `executeCcbakRestoreFlow` (`onboarding-flows.ts`):**
       - Si restauró por `RECOVERY_KEY`: conserva el flujo actual (`recovery_key.dpapi` + `vmk_recovery_wrap.json`) y, si el `.ccbak` incluía `adminPasswordWrap`, también lo restaura en `keys/vmk_admin_password_wrap.json`.
       - Si restauró por `ADMIN_PASSWORD` (por ejemplo, en PC formateada sin hoja física): escribe `keys/vmk_admin_password_wrap.json` restaurado y retira `recovery_key.dpapi` / `vmk_recovery_wrap.json` obsoletos; el servidor protege la bóveda bajo la `VMK` restaurada (via DPAPI local de la máquina en `ServerRuntimeHost` / `dpapi-vmk-store.ts`) y genera en el ciclo de arranque/respaldo un nuevo envoltorio de recuperación local para futuras copias.
4. **Contratos IPC, Preload y HTTP:**
   - `packages/shared/src/contracts/ipc.ts` y `preload-app.ts`: extender los contratos compartidos de restauración de Onboarding y Administración con `mode: 'RECOVERY_KEY' | 'ADMIN_PASSWORD'`, `recoveryKey?: string`, `adminUsername?: string`, `adminPassword?: string`.
   - `backups.routes.ts` (`POST /api/v1/backups/restore`): validar entrada discriminada por `mode` y devolver HTTP `400` con el código tipado `CCBAK_LEGACY_RECOVERY_KEY_ONLY` cuando corresponda.
   - `error-messages.ts`: registrar traducción exacta para `CCBAK_LEGACY_RECOVERY_KEY_ONLY` y credenciales maestras incorrectas en restauración.
   - Registrar evento de auditoría indicando la modalidad empleada (`mode` sin secretos) usando el catálogo existente en `audit-event-catalog.ts` o extendiéndolo tipadamente.

#### B. Fixes puntuales en el Motor del Importador Excel (`UAT-11A`)
1. **`BENEFICIARIO > FINAL` en `column-mapper.ts` (y `importer-column-helpers.ts`):**
   - Actualizar la regla de `beneficiario_final` de `/BENEFICIARIO\s*FINAL/` a `/BENEFICIARIO(?:\s*>\s*|\s+)FINAL|\bBENEF\.\s*FINAL\b/i` con confianza `95 %` (`0.95`), capturando `'BENEFICIARIO > FINAL'`, `'BENEFICIARIO   FINAL'` y variantes análogas sin caer en campo personalizado (`65 %`).
2. **Sub-encabezados repetidos sin enmascarado falso en Paso 1 (`excel-inspector.ts`):**
   - En `excel-inspector.ts` (líneas 380–382), cuando una fila `r` pertenece al conjunto `repeatedHeaderRows` detectado por `subtable-header-detector.ts`, **no** aplicar máscara `••••••` sobre `previewRows` ni siquiera cuando la celda diga `"CONTRASEÑA"` o `"CLAVE SOL"`; seguir aplicando enmascarado estricto sobre todas las filas de datos reales (`!repeatedHeaderRows.has(r)`).
   - Propagar un marcador booleano liviano (o reutilizar `repeatedHeaderRows`) en los datos de inspección previa devueltos por `excel-inspector.ts` para que Paso 1 distinga visualmente esos sub-encabezados en la tabla previa.
3. **Contexto seguro `rowSnippet?: string | null` en filas `CONTRIBUYENTE SIN NOMBRE` (`forensic-sanitizer.ts`, `importer-types.ts`, `duplicates-resolver.ts`):**
   - Añadir `rowSnippet?: string | null` (retrocompatible y opcional) a `PendingRucRowReport` en `importer-types.ts`.
   - Crear un helper pequeño y puro en `apps/desktop/src/server/importer/row-snippet-builder.ts` (manteniendo `forensic-sanitizer.ts` bajo el límite de 600 líneas) que construya un extracto de máximo `90` caracteres excluyendo explícitamente cualquier columna clasificada como secreta en el mapeo del importador y pasando cada texto candidato por `containsSensitiveSecretText(...)` antes de concatenar referencias útiles no secretas (ej. hoja/celda o nota segura como `CLAVE 26:172` si no contiene patrón secreto).

#### C. Higiene de empaquetado `MIGRATION_003_PACKAGED` (`scripts/verify-build-hygiene.mjs`)
- Incorporar la verificación obligatoria de `migrations/003_worker_portfolio_scope.sql` dentro de `auditBuildOutputDirectory(...)` en `scripts/verify-build-hygiene.mjs`, devolviendo `hasMigration003` en el reporte JSON y emitiendo `MIGRATION_003_PACKAGED=True` (o `False` con fallo en compuerta) junto a `MIGRATION_001_PACKAGED` y `MIGRATION_002_PACKAGED`.
- Actualizar los 4 fixtures de `tests/build/package-hygiene.test.ts` y añadir un caso de prueba que verifique el rechazo cuando falta `003_worker_portfolio_scope.sql`.

---

### 2. Sub-lote `UAT-11B` — Corrección Raíz de Layout/Altura, Backdrop de Modales Onboarding y UI de Restauración Dual `.ccbak`

#### A. Layout global, altura exacta del Shell y márgenes inferiores sin recortes
1. **Estructura Shell (`App.tsx`, `AppShellCoordinator.tsx`, `ShellContentRouter.tsx`):**
   - En `App.tsx` y `styles/index.css`: asegurar `html, body, #root { height: 100%; overflow: hidden; }` para que la raíz React tome exactamente la altura del área cliente de Electron.
   - En `AppShellCoordinator.tsx` (línea 229): reemplazar `h-screen` por `h-full min-h-0` conservando `flex flex-col overflow-x-hidden overflow-y-hidden bg-slate-50 text-slate-900`.
   - En `AppShellCoordinator.tsx` (línea 286): cambiar `<main>` a un contenedor de scroll en bloque (`min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-6 pt-5 pb-8`, y para `activeRoute === 'workspace'` conservar estrictamente `overflow-hidden p-0 flex flex-col`). Quitar `flex-col` directo del `<main>` en rutas desplazables elimina el colapso Chromium de `padding-bottom`.
   - En `ShellContentRouter.tsx` (línea 154, `shell-route-stage`): diferenciar explícitamente:
     - Cuando `activeRoute === 'workspace'`: mantener exacto `'animate-view-enter flex h-full min-h-0 min-w-0 flex-1 flex-col'` (geometría intacta para `WebContentsView` + aserción de `commercial-polish-uat09.test.tsx`).
     - En rutas desplazables (`board`, `campaigns`, `hierarchy`, `importer`, `admin`, `diagnostics`, `contingency`): usar `'animate-view-enter flex min-h-full min-w-0 flex-col pb-4'` sin forzar `h-full` cerrado, permitiendo crecer verticalmente con respiro inferior garantizado.
2. **Respiro inferior consistente por vista desplazable (`pb-8` / footer sticky limpio):**
   - `ImportWizardCoordinator.tsx`: contenedor general con `gap-4 pb-8` y barra inferior de pasos (`Step1`..`Step4`) con `pb-2` propio más `pb-8` del flujo general para que `Ejecutar Limpieza y Revisión Final`, `Guardar / Importar` y pies de paso nunca queden pegados al borde en `1280x720` ni `1366x768`.
   - Revisar y estandarizar margen inferior `pb-8` en las vistas principales restantes: `CampaignsBoardCoordinator.tsx`, `HierarchyHubCoordinator.tsx`, `AdminCenterCoordinator.tsx`, `AuditChainViewer.tsx`, `SqliteMaintenanceConsole.tsx` y `DailyBoardCoordinator.tsx` (en `DailyBoardCoordinator.tsx` — hoy en `539/550` líneas — solo ajustar la clase de contenedor existente sin exceder `545` líneas).

#### B. Fix completo del backdrop recortado en `OnboardingConfirmModal.tsx` y `SuperadminRecoveryModal.tsx`
1. **Portales a `document.body`:**
   - Modificar `OnboardingConfirmModal.tsx` y `SuperadminRecoveryModal.tsx` para renderizar su overlay modal mediante `createPortal(<div ...>, document.body)` cuando `typeof document !== 'undefined'` (compatible con React 18+ y pruebas Vitest/JSDOM que usan `screen.*` de `@testing-library/react`).
   - Esto saca ambos modales del `containing block` transformado de `.animate-view-enter` y asegura cobertura total `inset-0` sobre el `100 %` del viewport de la ventana.
2. **Corrección preventiva en `styles/index.css`:**
   - Actualizar `@keyframes cc-view-enter` (líneas 62–71) para concluir en `to { opacity: 1; transform: none; }` (sin retener `transform: translateY(0)` en estado de reposo), conservando exactamente los nombres `@keyframes cc-view-enter` y `.animate-view-enter` que verifica `commercial-polish-uat09.test.tsx`.

#### C. UI de Restauración Dual `.ccbak` (`RestoreCcbakStep.tsx` y `RestoreCcbakModal.tsx`)
1. **Diseño de selector en 2 pestañas (idéntico en Onboarding y en Administración):**
   - Paso previo: seleccionar archivo `.ccbak` (`filePath`).
   - Selector de 2 pestañas claras:
     - **Pestaña 1 (`Con Contraseña Maestra del Jefe`, seleccionada por defecto):**
       - Subtítulo breve: *"Usa el usuario y la contraseña maestra del contador jefe (SUPERADMIN) que estaban activos al crear este respaldo."*
       - Campos: `Usuario del Jefe (SUPERADMIN)` + `Contraseña Maestra` con `PasswordInput` (toggle ver/ocultar reutilizando componente existente).
     - **Pestaña 2 (`Con Hoja de Resguardo (16 códigos)`):**
       - Subtítulo breve: *"Usa tu hoja física impresa de 16 bloques si olvidaste la contraseña maestra o restauras un respaldo antiguo."*
       - Campo existente `onboarding-restore-key-input` / `admin-restore-key-input`.
   - **Errores inline visibles:** mover la visualización de error dentro de `RestoreCcbakModal.tsx` (y mantenerla inline en `RestoreCcbakStep.tsx`) para que el mensaje traducido de `CCBAK_LEGACY_RECOVERY_KEY_ONLY` o de credenciales inválidas aparezca claramente sobre el modal sin quedar oculto detrás de `TripleBackupPanel.tsx`.
   - **Regla Zero-Trust en `useModalDraftStore`:** `RestoreCcbakModal` únicamente persiste `filePath` (borrador de 5 minutos) y **jamás** persiste `recoveryKey` ni `adminPassword` (tampoco persiste credenciales secretas en memoria global ni en discos temporales).

---

### 3. Sub-lote `UAT-11C` — Rediseño Contable Integral del Importador Excel (Pasos 1–4), Anti-Overflow y Empaquetado Dual

#### A. Cabecera unificada sin duplicidad técnica (`ImportWizardCoordinator.tsx` + `Step1SheetsHeaders.tsx`)
- Eliminar el hash hexadecimal técnico (ej. `80c8916df0`) de la vista principal y consolidar en una sola barra limpia el nombre del archivo cargado, el número de hojas detectadas y **un único botón** `Cambiar archivo` (evitando dos botones duplicados uno encima del otro entre la barra de borrador y la tarjeta del Paso 1).
- Extraer subcomponentes ligeros si `ImportWizardCoordinator.tsx` (`477/550`) necesita margen holgado.

#### B. Catálogo de etiquetas y guías por paso en español contable claro

1. **Paso 1 — Hojas y Títulos (`Step1SheetsHeaders.tsx`):**
   - **Banner de tranquilidad** cuando las hojas tengan títulos detectados sin alerta: *"Listo. Detectamos X hojas y sus títulos automáticamente. Verifica que las empresas aparezcan debajo de la franja verde y continúa."*
   - **Desplegable de tipo de hoja (conservando los `value` enum internos):**
     - `Principal (Activos / Baja)` -> **`Cartera Principal (Activos, Suspendidos y Bajas)`**
     - `En Trámite (Sin RUC)` -> **`Empresas En Trámite (Aún sin RUC)`**
     - `Renta 4ta Categoría` -> **`Independientes (Renta 4ta Categoría)`**
     - `Estudio Externo` -> **`Otro listado de clientes (Formato alterno)`**
     - `Ignorar Pestaña` -> **`No importar esta hoja`**
   - **Resumen automático + panel colapsable:** mostrar resumen compacto en lenguaje simple (*"Títulos detectados en Filas 1–2 · Detección automática"*) y agrupar `Cabecera: Fila N` (`importer-header-row-select`), `Títulos en 2 filas combinadas` (`importer-two-level-help-btn`) y `Plantilla` (`importer-template-infotip`) dentro de un panel desplegable **`Ajustar manualmente (opcional)`** (`data-testid="importer-manual-adjust-toggle"`) con explicación de 1 línea sobre cuándo cambiarlos.
   - En la vista previa tabular, distinguir visualmente las filas marcadas como sub-encabezado repetido sin mostrar `••••••`.

2. **Paso 2 — Colores y Secciones (`Step2ColorsDividers.tsx` + `importer-colors.ts` + `ui-labels.ts`):**
   - **Guía superior en 1 línea:** *"Si pintas filas con colores para indicar si un cliente está activo o de baja, indícalo aquí. Si no usas colores como regla, déjalo en Automático."*
   - **Nombres humanos diferenciados para colores (sin `#Hex` visibles ni `"Otro tono"` repetido):**
     - Ampliar clasificación en `importer-colors.ts` (`classifyHexColor` + `resolveHexColorLabel` en `ui-labels.ts`) cubriendo pasteles y tonos Excel reales (`#FFFF00` -> `Amarillo`, `#FF0000`/`#FCE4D6` -> `Rojo` / `Rojo suave`, `#E2EFD9`/`#E2EFDA` -> `Verde claro`, `#C6E0B4` -> `Verde medio`, `#A9D08E` -> `Verde oliva`, `#00B050` -> `Verde intenso`, `#D9E1F2`/`#DDEBF7` -> `Celeste`, `#FCE4D6`/`#F8CBAD` -> `Naranja suave`, `#D9D9D9`/`#EDEDED` -> `Gris`). Si dos tonos distintos cayeran en la misma familia genérica, diferenciarlos (`Verde claro`, `Tono claro suave`, etc.) dejando el código `#Hex` únicamente en el atributo `title`.
   - **Opciones del desplegable de color (conservando `value` internos):**
     - `Sin regla específica` -> **`Respetar texto o sección de la fila (Automático)`**
     - `Estado Activo` -> **`Marcar siempre como Activo`**
     - `Ignorar fila (Separador visual)` -> **`Ignorar estas filas (son solo separadores)`**
   - `InfoTip` breve junto a `Ignorar colores y usar columna de Estado`: *"Actívalo si los colores de tu Excel son solo decorativos y prefieres usar únicamente el texto de las columnas"*.
   - **Panel derecho simplificado:** título **`Secciones detectadas dentro de tu Excel`** con bajada *"Las empresas debajo de cada título se clasificarán automáticamente así"*; ocultar el indicador técnico cuando el conteo sea `0` (*"0 divisores numéricos de dígito"*); colapsar la regla manual (`importer-divider-input`) detrás del botón **`+ Agregar otro título separador (opcional)`** (`data-testid="importer-divider-toggle-btn"`) con ejemplo práctico (ej. `CLIENTES NUEVOS -> ACTIVO`).

3. **Paso 3 — Columnas del Excel (`Step3ColumnsTemplates.tsx` + `importer-column-helpers.ts`):**
   - **Banner de estado cuando no hay conflictos de columna:** *"Todas tus columnas fueron reconocidas sin conflictos. Solo cambia una fila si deseas enviar esa columna a otro campo; si la asignación se ve bien, continúa."* *(Nota de compuerta `audit-quality.mjs`: evitar el vocablo reservado bloqueado por `\b(TO...)\b/i` y sus falsos positivos tras vocal acentuada como en `"mét..."`, tanto en `.tsx` como en documentación).*
   - **Estado visual por pestaña de hoja:** indicador verde (`Listo`, sin conflictos) o ámbar (`Revisar`) en cada pestaña de hoja.
   - **Herramientas opcionales explicadas y colapsables:** barra o bloque **`Herramientas opcionales (Campos extra y Plantillas)`** (`data-testid="importer-optional-tools-toggle"`) que despliega ambos controles opcionales con descripción de 1 línea y `InfoTip`:
     - **Nuevo Campo Personalizado (`importer-add-custom-field-btn`):** *"Úsalo solo si tu Excel tiene una columna propia (ej. Rubro o Sector) que no existe en ContabCore; aparecerá luego en la pestaña 5. Dinámicos de cada empresa."*
     - **Guardar como Plantilla Reutilizable (`importer-save-template-btn`):** *"Guarda cómo configuraste hojas, colores y columnas para aplicarlo en 1 clic la próxima vez que subas un Excel con este mismo formato."* (explicando brevemente `Predeterminada`).
   - **Insignias en columna de estado (reemplazando porcentajes `95%`/`96%` visibles):** `Detectado` (verde, `title="Coincidencia 95%"`), `Revisar` (ámbar) y `Omitido` (gris).
   - **Botón de columnas vacías sin código técnico:** `Mostrar N columna(s) vacía(s) sin datos` (quitando `(COL_XX)` de la etiqueta visible).
   - **Etiquetas pulidas en `Campo ContabCore` (preservando intactos los 6 `<optgroup>` requeridos por `ficha360-and-dropdowns-uat08.test.tsx`):**
     - `Ignorar` -> **`No importar esta columna`**
     - `Observaciones (sobrecargado)` -> **`Observaciones y notas del cliente`**
     - `Último Dígito SUNAT` -> **`Último Dígito del RUC (calculado automáticamente)`**
     - `DNI Titular` -> **`DNI del Titular / Representante`**

4. **Paso 4 — Revisión Final antes de Guardar (`Step4DryRunSummary.tsx`, `DuplicateConsoleSideBySide.tsx`, `MissingRucAndDniTray.tsx`):**
   - **3 tarjetas resumen limpias (reemplazando los 9 chips técnicos):**
     1. **`Listas para guardar`** (`+N nuevas` / `~M por actualizar`) con enlace desplegable **`Ver detalle de limpieza automática`** (comentarios rescatados, espacios limpios, fórmulas y dígitos corregidos).
     2. **`Duplicados por decidir`** (`N pendientes` o estado resuelto `Todos resueltos`).
     3. **`Filas sin RUC o con RUC errado`** (`N pendientes` o estado resuelto `Todas resueltas`).
   - **`DuplicateConsoleSideBySide.tsx`:**
     - Guía de 1 línea encima de la acción principal: *"Fusionar Inteligente (Recomendado): Une el mejor nombre, el estado más reciente y todas las claves sin perder ningún dato."*
     - Ocultar `Actualizar Existente` (`importer-dup-btn-upsert`) cuando `active.sourceKind === 'INTRA_FILE'` (duplicado dentro del mismo Excel sin registro previo en BD).
     - Formatear `plameMode` mediante `formatPlameModeLabel(...)` dentro de `fmtField(...)`.
   - **`MissingRucAndDniTray.tsx`:**
     - Mostrar el extracto seguro `rowSnippet` debajo o junto al rótulo `CONTRIBUYENTE SIN NOMBRE` para dar contexto contable real antes de omitir o asignar RUC.
     - Cuando una fila ya tenga decisión aplicada (`Omitida` o `En Trámite`), ocultar la alerta roja `Dígito verificador inválido`, atenuar visualmente la fila (`opacity-75 bg-slate-50`) y mostrar un botón limpio **`Cambiar decisión`** manteniendo `w-60 max-w-full` en el input de RUC.
     - Añadir explicación breve (1 línea) en `Respaldo Preventivo obligatorio` y en los bloques informativos (`Alertas de DNI`, `Fórmulas inválidas`).

#### C. Estrategia Anti-Overflow Global (`1280x720`, `1366x768`, `1920x1080`)
- Todos los encabezados de paso, tarjetas resumen de Paso 4, banners informativos, tablas y barras de botones usarán `min-w-0`, `flex-wrap`, `break-words` donde aplique y `pb-8` inferior en el contenedor scrollable.
- Prohibido usar anchos fijos sin `max-w-full` en inputs o tarjetas que puedan exceder columnas estrechas a `1280x720`.

---

## (d) Mapa Exacto de Archivos a Crear/Modificar por Sub-Lote (`UAT-11A`, `UAT-11B`, `UAT-11C`)

*(Regla estricta `audit-quality.mjs`: límite `<= 550` líneas en coordinadores, rutas e `index`; `<= 600` líneas en submódulos, contratos y pruebas. Objetivo obligatorio: `OVER_LIMIT_FILES=0`.)*

### Sub-lote `UAT-11A` — Criptografía Dual `.ccbak`, Fixes Motor Importador e Higiene `003`

| Archivo | Acción | Líneas actuales | Límite | Líneas finales / proyectadas | Propósito exacto |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `apps/desktop/src/server/crypto/admin-password-wrap.ts` | Creado | 0 | 600 | 178 | Derivación PBKDF2-HMAC-SHA512 (600k iters, sal 32B) sobre `normalizeUsername + '\0' + password`, AES-256-GCM sobre `VMK`, persistencia atómica, helper oportunista de login y zeroización `finally`. |
| `apps/desktop/src/server/backups/ccbak-types.ts` | Modificado | 120 | 600 | 128 | Agregar `payloadKeyMode` y `adminPasswordWrap` en la cabecera del respaldo y opción `keysDir` / `adminPasswordWrap`. |
| `apps/desktop/src/server/backups/ccbak-packager.ts` | Modificado | 322 | 600 | 358 | Embeber `adminPasswordWrap` en cabecera firmada SHA-256 y derivar `outerKey` con `HKDF-SHA256(vmk, salt, 'contabcore-ccbak-payload-v2')` bajo `'VMK_HKDF_V2'`. |
| `apps/desktop/src/server/backups/disaster-restore.ts` | Modificado | 293 | 600 | 374 | Soportar restauración dual (`ADMIN_PASSWORD` / `RECOVERY_KEY`) manteniendo lectura `'RECOVERY_KEY_V1'` retrocompatible, validación temprana `CCBAK_LEGACY_RECOVERY_KEY_ONLY` y restauración de `vmk_admin_password_wrap.json`. |
| `apps/desktop/src/server/backups/backup-history-repo.ts` | Modificado | 278 | 600 | 309 | Esquema `RestoreBackupBodySchema` discriminado por `mode` con retrocompatibilidad `{ ccbakPath, recoveryKey }`. |
| `apps/desktop/src/server/auth/superadmin-recovery-service.ts` | Modificado | 172 | 600 | 177 | Re-envolver `vmk_admin_password_wrap.json` al completar `RESET` de `SUPERADMIN`. |
| `apps/desktop/src/server/routes/studio-users.routes.ts` | Modificado | 430 | 550 | 449 | Actualizar `vmk_admin_password_wrap.json` en bootstrap y al cambiar contraseña de `SUPERADMIN` (`PATCH /api/v1/users/:id`). |
| `apps/desktop/src/server/routes/auth-pairing.routes.ts` | Modificado | 515 | 550 | 525 | Llamada compacta `ensureAdminPasswordWrapOnLogin` en `POST /api/v1/auth/login` (solo contraseña de `SUPERADMIN`, jamás PIN). |
| `apps/desktop/src/server/routes/backups.routes.ts` | Modificado | 338 | 550 | 354 | Pasar `keysDir` al empaquetador y aceptar payload dual en `POST /api/v1/backups/restore` auditando `mode` sin secretos. |
| `apps/desktop/src/main/ipc/onboarding-flows.ts` | Modificado | 229 | 600 | 299 | Generar `vmk_admin_password_wrap.json` en onboarding principal; en `executeCcbakRestoreFlow` regenerar `generatedRecoveryKey` 256-bit bajo `ADMIN_PASSWORD` y registrar `deviceId` en `paired_devices`. |
| `apps/desktop/src/main/ipc/onboarding-auth-ipc.ts` | Modificado | 319 | 600 | 329 | Validar payload dual o legado en `onboarding:restore-ccbak` devolviendo `generatedRecoveryKey` o códigos tipados. |
| `apps/desktop/src/preload/preload-app.ts` | Modificado | 199 | 600 | 210 | Exponer `restoreFromBackupFile` retrocompatible y `restoreCcbak` discriminado en el puente preload. |
| `packages/shared/src/contracts/ipc.ts` | Modificado | 463 | 600 | 498 | Contratos compartidos de restauración dual, `RestoreCcbakMode` y resultado con `generatedRecoveryKey`. |
| `apps/desktop/src/server/importer/column-mapper.ts` | Modificado | 360 | 600 | 362 | Regex `BENEFICIARIO(?:\s*>\s*|\s*)FINAL` con confianza `0.95` hacia `beneficiario_final`. |
| `apps/desktop/src/server/importer/excel-inspector.ts` | Modificado | 447 | 600 | 453 | Omitir máscara `••••••` en `previewRows` cuando la fila pertenezca a `repeatedHeaderRows`. |
| `apps/desktop/src/server/importer/row-snippet-builder.ts` | Creado | 0 | 600 | 57 | Construir `rowSnippet` seguro (máx. 90 chars, sin columnas secretas ni `containsSensitiveSecretText`) manteniendo compacto `forensic-sanitizer.ts`. |
| `apps/desktop/src/server/importer/forensic-sanitizer.ts` | Modificado | 522 | 600 | 539 | Adjuntar `rowSnippet` calculado por helper externo en filas `CONTRIBUYENTE SIN NOMBRE`. |
| `apps/desktop/src/server/importer/duplicates-resolver.ts` | Modificado | 355 | 600 | 356 | Propagar `rowSnippet` seguro en cada entrada de `pendingRucRows`. |
| `apps/desktop/src/server/importer/importer-types.ts` | Modificado | 321 | 600 | 324 | Campo opcional `isSubHeaderRow` en preview y `rowSnippet?: string \| null` en filas pendientes. |
| `scripts/verify-build-hygiene.mjs` | Modificado | 305 | 600 | 316 | Exigir `003_worker_portfolio_scope.sql`, verificar su SHA-256 y emitir `MIGRATION_003_PACKAGED=True`. |
| `tests/server/backup-restore-e2e.test.ts` | Modificado | 397 | 600 | 508 | Pruebas roundtrip `ADMIN_PASSWORD` + `RECOVERY_KEY`, rechazo clave errónea/PIN y `.ccbak` legacy (`CCBAK_LEGACY_RECOVERY_KEY_ONLY`). |
| `tests/server/backup-dual-wrap-api.test.ts` | Creado | 0 | 600 | 170 | Pruebas API de sincronización automática (`bootstrap`, login oportunista, `PATCH /users/:id`, `recover-superadmin`, rechazo PIN/POST restore y auditoría). |
| `tests/main/runtime-wiring-e2e.test.ts` | Modificado | 357 | 600 | 477 | Prueba IPC completa `BACKUP_RESTORE_CCBAK` en PC nueva vía `ADMIN_PASSWORD` regenerando `generatedRecoveryKey`, vinculación `SERVER_MAIN` y rechazo legacy. |
| `tests/server/importer-universal-forensics.test.ts` | Modificado | 235 | 600 | 333 | Verificar `BENEFICIARIO > FINAL` (95 %), fila 15 sub-encabezado sin `••••••` y `rowSnippet` seguro sin secretos. |
| `tests/build/package-hygiene.test.ts` | Modificado | 375 | 600 | 401 | Actualizar fixtures con `003_worker_portfolio_scope.sql` + caso negativo `MIGRATION_003_PACKAGED=False`. |

### Sub-lote `UAT-11B` — Layout Global sin Recortes, Fix Backdrop Onboarding y UI Restauración Dual `.ccbak`

| Archivo | Acción | Líneas previas | Límite | Líneas finales | Propósito exacto |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `apps/desktop/src/renderer/styles/index.css` | Modificado | 203 | N/A | 211 | Asegurar `html, body, #root { height: 100%; overflow: hidden; }`, cerrar `@keyframes cc-view-enter` con `transform: none` y liberar impresión en `@media print`. |
| `apps/desktop/src/renderer/features/shell/AppShellCoordinator.tsx` | Modificado | 435 | 550 | 449 | Cambiar raíz a `h-full min-h-0`; usar `<main>` con scroll en bloque y `pb-8` en rutas desplazables preservando `workspace` con `p-0 overflow-hidden`. |
| `apps/desktop/src/renderer/features/shell/ShellContentRouter.tsx` | Modificado | 159 | 600 | 164 | Mantener `h-full` exclusivamente en `activeRoute === 'workspace'` y usar `min-h-full pb-4` en las demás rutas. |
| `apps/desktop/src/renderer/features/onboarding/OnboardingConfirmModal.tsx` | Modificado | 132 | 600 | 135 | Renderizar mediante `createPortal(..., document.body)` para cubrir el 100 % de la ventana sin recorte. |
| `apps/desktop/src/renderer/features/auth/SuperadminRecoveryModal.tsx` | Modificado | 181 | 600 | 184 | Renderizar mediante `createPortal(..., document.body)` evitando recorte bajo contenedores animados. |
| `apps/desktop/src/renderer/features/board-0-9/DailyBoardCoordinator.tsx` | Modificado | 539 | 550 | 539 | Añadir respiro inferior `pb-8` en contenedor sin alterar lógica funcional ni superar 545 líneas. |
| `apps/desktop/src/renderer/features/campaigns/CampaignsBoardCoordinator.tsx` | Modificado | 264 | 550 | 264 | Añadir respiro inferior `pb-8` en contenedor de vista. |
| `apps/desktop/src/renderer/features/hierarchy/HierarchyHubCoordinator.tsx` | Modificado | 337 | 550 | 337 | Añadir respiro inferior `pb-8` en contenedor de vista. |
| `apps/desktop/src/renderer/features/admin/AdminCenterCoordinator.tsx` | Modificado | 426 | 550 | 426 | Añadir respiro inferior `pb-8` en contenedor de vista. |
| `apps/desktop/src/renderer/features/diagnostics/AuditChainViewer.tsx` | Modificado | 321 | 600 | 321 | Añadir respiro inferior `pb-8` en contenedor scrollable. |
| `apps/desktop/src/renderer/features/diagnostics/SqliteMaintenanceConsole.tsx` | Modificado | 221 | 600 | 221 | Añadir respiro inferior `pb-8` en contenedor scrollable. |
| `apps/desktop/src/renderer/services/error-messages.ts` | Modificado | 103 | 600 | 110 | Traducir `CCBAK_LEGACY_RECOVERY_KEY_ONLY`, `INVALID_ADMIN_CREDENTIALS`, `CCBAK_NOT_FOUND` y `CCBAK_INTEGRITY_FAILED`. |
| `apps/desktop/src/renderer/services/desktop-bridge.ts` | Modificado | 431 | 600 | 439 | Exponer `restoreCcbak` discriminado conservando retrocompatibilidad con `restoreFromBackupFile`. |
| `apps/desktop/src/renderer/services/desktop-bridge-fallbacks.ts` | Modificado | 563 | 600 | 582 | Fallback HTTP/demo compacto `buildFallbackRestoreCcbak` manteniendo holgura bajo 585 líneas. |
| `apps/desktop/src/renderer/services/admin-types.ts` | Modificado | 248 | 600 | 265 | Tipado `AdminRestoreCcbakInput` y `RestoreCcbakResultDto` con modalidad usada. |
| `apps/desktop/src/renderer/services/admin-bridge.ts` | Modificado | 349 | 600 | 368 | Enviar `mode`, `adminUsername` y `adminPassword` hacia `POST /api/v1/backups/restore`. |
| `apps/desktop/src/renderer/features/onboarding/OnboardingWizardCoordinator.tsx` | Modificado | 343 | 550 | 357 | Scroll seguro en `Onboarding`, cableado `restoreCcbak` y transición diferida tras mostrar `generatedRecoveryKey`. |
| `apps/desktop/src/renderer/features/onboarding/RestoreCcbakStep.tsx` | Modificado | 182 | 600 | 493 | Selector en 2 pestañas (`ADMIN_PASSWORD` por defecto + `RECOVERY_KEY`) y panel con 16 bloques, copia 30s e impresión para `generatedRecoveryKey`. |
| `apps/desktop/src/renderer/features/admin/RestoreCcbakModal.tsx` | Modificado | 150 | 600 | 306 | Selector dual en 2 pestañas + error inline visible en el modal + borrador Zero-Trust limitado a `filePath`. |
| `apps/desktop/src/renderer/features/admin/TripleBackupPanel.tsx` | Modificado | 377 | 600 | 401 | Capturar y mostrar errores traducidos dentro de `RestoreCcbakModal` y enviar payload dual. |
| `tests/renderer/onboarding-and-create-client.test.tsx` | Modificado | 482 | 600 | 520 | Verificar portal en `document.body`, pestañas duales en `RestoreCcbakStep` y exhibición de `generatedRecoveryKey`. |
| `tests/renderer/popover-and-drafts-uat10.test.tsx` | Modificado | 377 | 600 | 382 | Confirmar pestaña dual de 16 códigos y exclusión Zero-Trust de usuario/contraseña maestra en `useModalDraftStore`. |
| `tests/renderer/responsive-anti-overflow.test.tsx` | Modificado | 148 | 600 | 163 | Validar raíz `h-full min-h-0`, geometría `workspace` vs rutas desplazables e Importador en `1280x720`, `1366x768` y `1920x1080`. |
| `tests/renderer/backup-dual-restore-uat11.test.tsx` | Creado | 0 | 600 | 137 | Cubrir portal en `SuperadminRecoveryModal`, pestañas duales en `RestoreCcbakModal` e inline `CCBAK_LEGACY_RECOVERY_KEY_ONLY`. |

### Sub-lote `UAT-11C` — Rediseño Contable del Importador (Pasos 1–4), Anti-Overflow y Empaquetado Dual

| Archivo | Acción | Líneas previas | Límite | Líneas finales | Propósito exacto |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `apps/desktop/src/server/importer/importer-colors.ts` | Modificado | 161 | 600 | 184 | Clasificar tonos pasteles frecuentes (`#E2EFD9` -> verde claro, naranja suave, celeste, gris) evitando `OTHER` genérico repetido. |
| `apps/desktop/src/renderer/services/ui-labels.ts` | Modificado | 350 | 600 | 428 | Catálogo de nombres humanos diferenciados por color hex/familia (`buildPaletteColorLabels`, `resolveHexColorLabel`) y etiqueta sin `(COL_XX)` en `formatEmptyColumnsToggleLabel`. |
| `apps/desktop/src/renderer/components/InfoTip.tsx` | Modificado | 88 | 600 | 91 | Soporte opcional de `tooltipTestId` en popover exclusivo `useActivePopoverStore` para ayudas contextuales en Paso 1–3. |
| `apps/desktop/src/renderer/features/importer/importer-column-helpers.ts` | Modificado | 213 | 600 | 213 | Reflejar patrón `BENEFICIARIO(?:\s*>\s*|\s+)FINAL` en sugerencia local y pulir textos de opciones en `Campo ContabCore` preservando los 6 `<optgroup>`. |
| `apps/desktop/src/renderer/features/importer/importer-ui-types.ts` | Modificado | 261 | 600 | 263 | Sincronizar `isSubHeaderRow` y `rowSnippet` desde `UAT-11A` en tipos de UI. |
| `apps/desktop/src/renderer/features/importer/importer-wizard-helpers.ts` | Modificado | 459 | 600 | 551 | Helpers para banners de tranquilidad de Pasos 1 y 3 (`buildStep1TranquilityBanner`, `buildStep3StatusSummary`) y resumen en 3 métricas limpias de Paso 4 (`buildStep4SummaryModel`). |
| `apps/desktop/src/renderer/features/importer/ImportWizardCoordinator.tsx` | Modificado | 477 | 550 | 487 | Cabecera unificada limpia (sin hash hexadecimal ni doble botón de cambio de archivo), pasos en español contable y pie con `gap-4 pb-8` anti-corte. |
| `apps/desktop/src/renderer/features/importer/Step1SheetsHeaders.tsx` | Modificado | 320 | 600 | 378 | Banner de tranquilidad, tipos de hoja contables, franja verde en cabeceras, resumen automático, panel colapsable `Ajustar manualmente (opcional)` y sub-encabezados sin máscara. |
| `apps/desktop/src/renderer/features/importer/Step2ColorsDividers.tsx` | Modificado | 308 | 600 | 361 | Guía 1 línea, colores humanos sin `#Hex` en texto visible (solo en `title`), `InfoTip`, reglas en español cotidiano, `Secciones detectadas dentro de tu Excel` y regla divisora colapsable. |
| `apps/desktop/src/renderer/features/importer/Step3ColumnsTemplates.tsx` | Modificado | 339 | 600 | 462 | Banner sin conflictos, badges `Detectado`/`Revisar`/`Omitido` en vez de `%`, pestañas `Listo`/`Revisar`, barra colapsable de herramientas opcionales explicadas y botón de columnas vacías sin `(COL_XX)`. |
| `apps/desktop/src/renderer/features/importer/Step4DryRunSummary.tsx` | Modificado | 178 | 600 | 225 | Reemplazar nube de 9 chips por 3 tarjetas resumen limpias + detalle desplegable de limpieza automática y guía clara de Respaldo Preventivo. |
| `apps/desktop/src/renderer/features/importer/DuplicateConsoleSideBySide.tsx` | Modificado | 438 | 600 | 454 | Guía 1 línea para `Fusionar Inteligente`, ocultar `Actualizar Existente` en `INTRA_FILE` y formatear `plameMode` con `formatPlameModeLabel`. |
| `apps/desktop/src/renderer/features/importer/MissingRucAndDniTray.tsx` | Modificado | 343 | 600 | 396 | Mostrar `rowSnippet` seguro, calma visual (`opacity-75 bg-slate-50`) y botón `Cambiar decisión` al resolver fila, mantener `w-60 max-w-full`, explicar alertas DNI y fórmulas. |
| `tests/renderer/importer-persistence-ux.test.tsx` | Modificado | 437 | 600 | 438 | Actualizar interacción de panel colapsable Paso 1 y texto de columnas vacías sin `(COL_XX)`. |
| `tests/renderer/importer-duplicates-ui.test.tsx` | Modificado | 553 | 600 | 558 | Abrir toggles antes de editar divisores/plantilla/cabecera y verificar ausencia de `Actualizar Existente` en grupo `INTRA_FILE` frente a su presencia en `EXISTING_DB`. |
| `tests/renderer/importer-accounting-ux-uat11.test.tsx` | Creado | 0 | 600 | 295 | Suite nueva para banners de tranquilidad, etiquetas contables de Pasos 1–4, colores humanos sin `#Hex`, `PLAME` legible, `rowSnippet` y estado calmo de filas resueltas. |

---

## (e) Plan de Pruebas y Compuertas DoD

### Compuertas por sub-lote

1. **Al cerrar `UAT-11A`:**
   - `npx vitest run tests/server/backup-restore-e2e.test.ts tests/server/backup-rbac.test.ts tests/server/importer-pilot-replica.test.ts tests/server/importer-universal-forensics.test.ts tests/build/package-hygiene.test.ts`
   - Verificación obligatoria en prueba real: `.ccbak` nuevo creado tras cambio/creación de contraseña del `SUPERADMIN` restaura con `ADMIN_PASSWORD` **y** con `RECOVERY_KEY`; `.ccbak` sin `adminPasswordWrap` (`RECOVERY_KEY_V1`) restaura con `RECOVERY_KEY` y falla con `CCBAK_LEGACY_RECOVERY_KEY_ONLY` bajo `ADMIN_PASSWORD`; intento con PIN numérico o clave errónea es rechazado; `BENEFICIARIO > FINAL` -> `beneficiario_final` (`0.95`); fila sub-encabezado repetida visible sin `••••••`; `rowSnippet` sin secretos.
2. **Al cerrar `UAT-11B`:**
   - `npx vitest run tests/renderer/onboarding-and-create-client.test.tsx tests/renderer/popover-and-drafts-uat10.test.tsx tests/renderer/backup-dual-restore-uat11.test.tsx tests/renderer/responsive-anti-overflow.test.tsx tests/renderer/commercial-polish-uat09.test.tsx tests/renderer/admin-center-ui.test.tsx`
   - Verificación visual y DOM: backdrop de `OnboardingConfirmModal` y `SuperadminRecoveryModal` montados en `document.body` (`fixed inset-0` a pantalla completa); pies inferiores de rutas desplazables con `pb-8` sin recorte; `activeRoute === 'workspace'` preservando geometría exacta sin overflow ni scroll extra para `WebContentsView`.
3. **Al cerrar `UAT-11C` (cierre completo de `PLAN-UAT-11`):**
   - Suite completa: `npx vitest run` (0 fallos, 0 omitidas).
   - Verificación de tipos y calidad: `npm run typecheck`, `npm run audit:quality` (`AUDIT_RESULT=PASS`, `OVER_LIMIT_FILES=0`, `REMAINING_BLUE_CLASSES=0`), `npm run check:deps` (`0` violaciones).
   - Empaquetado dual completo e inspección de salida empaquetada:
     - `npm run dist:commercial` + `node scripts/verify-build-hygiene.mjs`
     - `npm run dist:pilot` + `node scripts/verify-build-hygiene.mjs`
     - Ambos deben reportar explícitamente `MIGRATION_001_PACKAGED=True`, `MIGRATION_002_PACKAGED=True` y `MIGRATION_003_PACKAGED=True` y pasar higiene sin fugas de `.dpapi` o claves.

---

## (f) Decisiones Cerradas antes de Codificar

1. **Estudios existentes actualizados desde `87378c2` (sin `vmk_admin_password_wrap.json` previo):**
   - **CERRADO (SÍ — implementado en `UAT-11A`):** `ensureAdminPasswordWrapOnLogin` genera silenciosamente `keys/vmk_admin_password_wrap.json` en RAM cuando el `SUPERADMIN` inicia sesión con Usuario + Contraseña Maestra (jamás con PIN) y aún no existe el archivo.
2. **Restauración por `ADMIN_PASSWORD` en PC nueva sin hoja física previa:**
   - **CERRADO (SÍ — implementado en `UAT-11A` y UX en `UAT-11B`):** `executeCcbakRestoreFlow` regenera una nueva Hoja de Resguardo de 256 bits (`generatedRecoveryKey`), guarda `recovery_key.dpapi` y `vmk_recovery_wrap.json` sobre la `VMK` restaurada, actualiza `paired_devices` del nuevo `deviceId` como `SERVER_MAIN` y devuelve `generatedRecoveryKey` para mostrarla al Jefe en `UAT-11B`.
3. **Aserción de altura raíz en `tests/renderer/responsive-anti-overflow.test.tsx` (línea 106):**
   - **CERRADO (SÍ — asignado a `UAT-11B`):** Migrar la raíz de `AppShellCoordinator` de `h-screen` a `h-full min-h-0` y actualizar la aserción puntual manteniendo la validación completa en `1280x720`, `1366x768` y `1920x1080`.
4. **Herramientas avanzadas en Importador Paso 3 (`+ Nuevo Campo Dinámico` y `Guardar como Plantilla Reutilizable`):**
   - **CERRADO (SÍ — asignado a `UAT-11C`):** Agrupar ambas herramientas detrás de `Herramientas opcionales (Campos extra y Plantillas)` actualizando las interacciones de apertura en pruebas existentes.

---

## (g) Bitácora de Ejecución y Hallazgos

| Fecha | Fase / Sub-lote | Estado | Resumen de evidencia verificada |
| :--- | :--- | :--- | :--- |
| 2026-12-04 | Inspección Forense y Creación de `PLAN-UAT-11` | Completado | Auditado repositorio en `develop @ 87378c2`. Confirmado formato real `.ccbak` (`CCBAK1` + acoplamiento actual `outerKey` a `recoveryKey` en `apps/desktop/src/server/backups/`), triple causa de recorte inferior en `AppShellCoordinator` / `ShellContentRouter`, `containing block` por `transform: translateY(0)` de `.animate-view-enter` en `OnboardingConfirmModal`, bugs reales del Importador Excel y matriz exacta de pruebas afectadas. |
| 2026-12-04 | `UAT-11A` (`1c82961`) | Completado | Implementado Dual Key-Wrapping Zero-Trust (`admin-password-wrap.ts`, `CCBAK1`/`VMK_HKDF_V2`, retrocompatibilidad `RECOVERY_KEY_V1`, código tipado `CCBAK_LEGACY_RECOVERY_KEY_ONLY`), regeneración `generatedRecoveryKey` + vinculación `paired_devices` para PC nueva en `executeCcbakRestoreFlow`, fixes `BENEFICIARIO > FINAL` / sub-encabezados / `rowSnippet` seguro en Importador y compuerta `MIGRATION_003_PACKAGED=True`. Verificado con tubería completa y `65 / 65` suites (`215 / 215` tests) en verde. |
| 2026-12-04 | `UAT-11B` (`f0a826b`) | Completado | Corregida altura global del Shell (`h-full min-h-0`, `<main>` por ruta preservando `WebContentsView` en `workspace` con `p-0 overflow-hidden`, `pb-8` en vistas desplazables), portales `createPortal(..., document.body)` en `OnboardingConfirmModal` y `SuperadminRecoveryModal`, `@keyframes cc-view-enter` finalizado en `transform: none`, traducción de errores duales `.ccbak` y pestañas duales en `RestoreCcbakStep` (con exhibición/copia/impresión de `generatedRecoveryKey`) y `RestoreCcbakModal` (con error inline y borrador Zero-Trust limitado a `filePath`). Verificado con tubería completa y batería Vitest en verde. |
| 2026-12-04 | `UAT-11C` | Completado | Rediseñados Pasos 1–4 del Importador Excel en español contable claro sin duplicidad de cabecera ni `#Hex` visibles (solo en `title`), paleta pastel humana diferenciada (`Verde claro`, `Verde medio`, `Celeste`, `Naranja suave`, `Gris`), paneles opcionales colapsables con `InfoTip`, insignias `Detectado`/`Revisar`/`Omitido`, 3 tarjetas resumen + detalle de limpieza automática en Paso 4, `PLAME` legible, ocultamiento de `Actualizar Existente` en `INTRA_FILE`, `rowSnippet` seguro y calma visual con `Cambiar decisión` en filas resueltas. Cierre completo de `PLAN-UAT-11` al 100 % con empaquetado dual (`dist:commercial` + `dist:pilot`), `MIGRATION_003_PACKAGED=True`, calidad, tipos y `67 / 67` suites Vitest en verde. |
