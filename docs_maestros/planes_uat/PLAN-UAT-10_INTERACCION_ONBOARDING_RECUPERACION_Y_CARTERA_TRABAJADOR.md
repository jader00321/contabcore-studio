# PLAN-UAT-10 — Recuperación del Jefe, Acceso por Defecto del Trabajador, Popovers/Borradores y Onboarding Contable

- **Estado:** `UAT-10A COMPLETADO — PENDIENTE EJECUCIÓN DE UAT-10B / UAT-10C`
- **Rama base verificada:** `develop` en commit certificado `7ce5527` (`PLAN-UAT-01` a `PLAN-UAT-09` cerrados al 100 %, `59 / 59` suites y `199 / 199` pruebas Vitest en verde).
- **Alcance exclusivo:** 4 bloques divididos en **3 sub-lotes atómicos** (`UAT-10A`, `UAT-10B`, `UAT-10C`).
- **Exclusiones explícitas (reservadas para `PLAN-UAT-11`):**
  1. `PortalViewManager` y navegación post-login dentro de portales SUNAT.
  2. Importador Excel (`apps/desktop/src/renderer/features/importer/`).
  3. Instalación de dependencias npm externas o edición de `package.json`, `electron-builder.yml` y `docs_maestros/01..07`.
  4. Modificación de migraciones históricas inmutables `001_init.sql` y `002_commercial_branding.sql`.

---

## (a) Objetivo del Lote `PLAN-UAT-10`

Resolver de raíz los hallazgos detectados durante la primera ronda real de validación manual sobre Onboarding, restauración `.ccbak`, vinculación LAN, `LoginScreen` y Tablero 0–9:

1. **Bloque 1 — Recuperación In-Place del Jefe del Estudio y `LoginScreen` Ágil (`UAT-10A`):**
   - Implementar recuperación criptográfica real del `SUPERADMIN` en la PC Principal (`POST /api/v1/auth/recover-superadmin` + canal IPC `auth:recover-superadmin`) validando la **Hoja de Resguardo de 256 bits** (16 bloques / 64 hex) sin perder datos ni clientes.
   - Agilizar `LoginScreen` recordando únicamente el último `username` exitoso en `localStorage`, con transiciones suaves (`Contraseña` ↔ `PIN Rápido`, ayuda/recuperación) y feedback `shake` ante errores respetando `prefers-reduced-motion`.
   - Agregar tarjeta guía de 3 pasos en `UsersPermissionsPanel` (*"¿Un trabajador olvidó su usuario, contraseña o PIN?"*) y botón rápido **`Copiar usuario`** por fila.
2. **Bloque 2 — Cartera por Defecto `ALL_CLIENTS` para Trabajadores y Simulación Real PC Cliente ↔ PC Principal (`UAT-10A` / `UAT-10B`):**
   - Cambiar el comportamiento por defecto de `ACCOUNTANT_WORKER` (*Contador de Cartera*) para que acceda a **toda la cartera de contribuyentes del estudio** (`ALL_CLIENTS`), filtrando por `client_assignments` únicamente cuando el administrador configure explícitamente **`Solo empresas asignadas específicamente`** (`ASSIGNED_ONLY`), preservando intactas las restricciones Zero-Trust de contraseñas (`canViewSecretsDirect = false`, `secretScope = 'NONE'`, Pases Temporales obligatorios y caché offline `DIRECTORY_ONLY` / `DISABLED`).
   - Incorporar prueba de conexión en vivo (`Probar conexión con la PC Principal` en `ClientPairingSteps.tsx`) y crear una suite E2E real sobre HTTPS Fastify + SQLite (`tests/main/client-server-network-e2e.test.ts`).
3. **Bloque 3 — Popovers Exclusivos y Modales con Clic Fuera + Borrador Independiente de 5 Minutos (`UAT-10C`):**
   - Corregir superposición de `InfoTip` y desplegables mediante `useActivePopoverStore.ts` (popover global único, clic fuera confiable, `Esc`, cambio de ruta y animación `.animate-popover-enter`).
   - Habilitar cierre seguro al clic fuera (protegido contra arrastre de texto) en modales elegibles y persistir borradores independientes de **5 minutos (`300_000 ms`)** por `modalId` en `useModalDraftStore.ts` (pausados mientras el modal está abierto, con cuenta regresiva exclusiva tras cerrarse, botón `Limpiar formulario`, limpieza en logout/cambio de usuario y **exclusión Zero-Trust obligatoria** de contraseñas, Claves SOL, PINs y Llaves de Recuperación).
4. **Bloque 4 — Onboarding Guiado en Lenguaje Contable Peruano (`UAT-10A`):**
   - Clarificar tarjetas iniciales (`RoleSelectStep.tsx`), simplificar restauración en 2 pasos (`RestoreCcbakStep.tsx`), estructurar emparejamiento en 3 pasos + prueba en vivo (`ClientPairingSteps.tsx`), compactar títulos en 1 línea + ejemplos reales + conservación de estado + `OnboardingConfirmModal.tsx` previo al Paso 3 (`ServerSetupSteps.tsx`), rediseñar ceremonia de 3 mini-pasos (`RecoveryKeyCeremonyStep.tsx`) y corregir corte de rutas en Paso 4 (`break-words` en `OnboardingWizardCoordinator.tsx`).

---

## (b) Auditoría Forense en Disco y Hallazgos Críticos

### B.1 Validación de Llave de Recuperación (256 bits) en Disco
- **Estado actual auditado:**
  - `apps/desktop/src/main/ipc/onboarding-flows.ts` (`L25-32`, `L48`): en onboarding fresco de servidor guarda `keys/vmk_recovery_wrap.json` usando `wrapVmkWithRecoveryKey(vmk, recoveryKey)` (AES-256-GCM + PBKDF2-HMAC-SHA512 `600_000` iteraciones definido en `apps/desktop/src/server/crypto/recovery-key.ts` `L94-207`) y pasa `backupRecoveryKey` a `serverRuntimeHost.start`.
  - **Brecha 1:** `executeCcbakRestoreFlow` (`onboarding-flows.ts` `L198-214`) persiste `vmk.dpapi` y `recovery_key.dpapi`, pero **omite generar/actualizar `keys/vmk_recovery_wrap.json`**.
  - **Brecha 2:** `createEmbeddedServer` (`apps/desktop/src/server/index.ts` `L180-200`, `L220-249`) carga `recovery_key.dpapi` y expone `ctx.getBackupRecoveryKey?.()` y `ctx.vmk`, pero no expone `keysDir` dentro de `ServerRuntimeContext` ni regenera `vmk_recovery_wrap.json` si falta.
- **Solución trazada en `UAT-10A`:**
  1. Exponer `keysDir?: string` en `ServerRuntimeContext` (`auth-middleware.ts` y `server/index.ts`), actualizar `executeCcbakRestoreFlow` para grabar también `vmk_recovery_wrap.json`, y asegurar sincronización en `createEmbeddedServer`.
  2. Crear `apps/desktop/src/server/auth/superadmin-recovery-service.ts` con verificación primaria criptográfica mediante `unwrapVmkWithRecoveryKey(wrapPayload, recoveryKey)` comparada con `crypto.timingSafeEqual(unwrapped, ctx.vmk)` (limpiando buffers en `finally`), y respaldo por comparación en tiempo constante SHA-256 contra `ctx.getBackupRecoveryKey()` para entornos de prueba `:memory:`.
  3. Restringir `POST /api/v1/auth/recover-superadmin` en backend (`isLoopbackIp(req.ip)` + `recoveryBuckets` con rate-limit 5 intentos / ventana -> `429`) y en Main Process (`IPC_CHANNELS.AUTH_RECOVER_SUPERADMIN` valida `cfg.nodeRole === 'SERVER_MAIN'`).

### B.2 Persistencia de `portfolioScope` sin Modificar Migraciones Inmutables (`001` y `002`)
- **Inspección forense de `001_init.sql` (`L24-95`) y `002_commercial_branding.sql` (`L1-43`):**
  - La tabla `studio_settings` (`001_init.sql` `L24-46`) impone `id TEXT PRIMARY KEY CHECK (id = 'default')` y columnas fijas sin campo genérico JSON ni tabla clave-valor. Ninguna de las 29 tablas base dispone de un repositorio genérico libre (salvo `license_state.features_json`, reservado y firmado para licenciamiento Ed25519).
  - La columna `users.secret_scope` gobierna la visibilidad directa de contraseñas sin Pase Temporal y debe permanecer en `'NONE'` para `ACCOUNTANT_WORKER` (preservando Zero-Trust RN-03).
- **Decisión arquitectónica limpia (`003_worker_portfolio_scope.sql`):**
  - Dejar `001_init.sql` y `002_commercial_branding.sql` **100 % inmutables** (mismo patrón aditivo empleado al crear `002_commercial_branding.sql`).
  - Crear `apps/desktop/src/server/db/migrations/003_worker_portfolio_scope.sql`:
    ```sql
    ALTER TABLE users
    ADD COLUMN portfolio_scope TEXT NOT NULL DEFAULT 'ALL_CLIENTS'
    CHECK (portfolio_scope IN ('ALL_CLIENTS', 'ASSIGNED_ONLY'));
    ```
  - Ventajas: 29 tablas preservadas intactas, migración automática con respaldo `PRE_MIGRATION` en `.ccbak` previos (dando `'ALL_CLIENTS'` por defecto a trabajadores existentes), viajes nativos en `.ccbak` sin archivos JSON paralelos ni colisión con `secret_scope`.
  - **Impacto exacto en verificaciones de versión de esquema (3 archivos):**
    1. `tests/server/schema-constraints.test.ts` (`L101-102` y `L138`: `['001', '002', '003']`, `totalAppliedCount === 3`; `userTables` sigue en `29`).
    2. `tests/build/package-hygiene-fixtures.ts` (`L83`: `['001', '002', '003']`).
    3. `tests/main/runtime-wiring-e2e.test.ts` (`L212`: `schemaVersion === '003'`).

### B.3 Puntos Exactos donde se Evalúa la Cartera del Trabajador (`ACCOUNTANT_WORKER`)
- **Backend (7 archivos exactos):**
  1. `apps/desktop/src/server/auth/auth-middleware.ts` (`L282-291` `canAccessClient`, `L224` carga desde `users.portfolio_scope`): centralizar `isPortfolioScopedActor(actor)` que devuelve `true` para `ACCOUNTANT_WORKER` **solo cuando** `actor.portfolioScope === 'ASSIGNED_ONLY'` (además de `TRUSTED_REMOTE_ADMIN` con `secretScope !== 'GLOBAL'`).
  2. `apps/desktop/src/server/db/client-queries.ts` (`L407-415` `buildClientWhereFilters`): reutilizar `isPortfolioScopedActor(actor)`.
  3. `apps/desktop/src/server/operations/board-09-service.ts` (`L40-42`): reemplazar check rígido por `isPortfolioScopedActor(actor)`.
  4. `apps/desktop/src/server/operations/campaign-queries.ts` (`L57-59`): reemplazar check rígido por `isPortfolioScopedActor(actor)`.
  5. `apps/desktop/src/server/hierarchy/findings-queries.ts` (`L61-63`): reemplazar check rígido por `isPortfolioScopedActor(actor)`.
  6. `apps/desktop/src/server/routes/hierarchy.routes.ts` (`L81-84` `/api/v1/presence/active`): usar `isPortfolioScopedActor(actor)`.
  7. `apps/desktop/src/server/routes/sync.routes.ts` (`L62-64` snapshot/delta): usar `isPortfolioScopedActor(actor)` para visibilidad de directorio de `clients`, **manteniendo intactos** los bloqueos duros RN-13 (`canNotes` y `canVault` siempre `false` y caché `DIRECTORY_ONLY`/`DISABLED` para `ACCOUNTANT_WORKER`).
  8. **Brecha crítica en `apps/desktop/src/server/vault/temp-pass-service.ts` (`L190`):** `requestTempPass` llamaba `!hasActiveClientAssignment(this.db, actor.userId, input.clientId)` directamente en lugar de `!canAccessClient(this.db, actor, input.clientId)`, lo cual bloquearía a trabajadores `ALL_CLIENTS` al solicitar Pase Temporal. Corregir a `!canAccessClient(this.db, actor, input.clientId)`.
  - Los endpoints `clients.routes.ts`, `vault-base.routes.ts`, `portals-downloads.routes.ts`, `direct-orders-service.ts`, `campaigns-service.ts` y `portal-ipc.ts` ya delegan en `canAccessClient` o `temp-pass-service`.
- **Renderer (4 archivos exactos):**
  1. `apps/desktop/src/renderer/hooks/useWorkspaceStore.ts` (`L115-123` `resetFilters`): aceptar booleano `onlyAssignedMode` en vez de asumir `role === 'ACCOUNTANT_WORKER'`.
  2. `apps/desktop/src/renderer/features/board-0-9/board-filters.ts` (`L64`, `L81`): forzar filtro de asignación en cliente únicamente cuando `isWorkerRestricted` (`portfolioScope === 'ASSIGNED_ONLY'`).
  3. `apps/desktop/src/renderer/features/board-0-9/BoardFiltersBar.tsx` (`L50-51`, `L100-118`): desbloquear el toggle **`Solo Mi Cartera`** cuando el trabajador tiene `portfolioScope === 'ALL_CLIENTS'` (manteniéndolo activo y bloqueado únicamente si está en `ASSIGNED_ONLY`).
  4. `apps/desktop/src/renderer/features/board-0-9/DailyBoardCoordinator.tsx` (`L93`, `L270`, `L384`): sincronizar `onlyAssignedWorker = currentUser.role === 'ACCOUNTANT_WORKER' && currentUser.portfolioScope === 'ASSIGNED_ONLY'`.

### B.4 Causa Raíz del Bug de `InfoTip` y Impacto en Pruebas Existentes
- **Causa raíz (`apps/desktop/src/renderer/components/InfoTip.tsx` `L62-82`):** llama `e.stopPropagation()` en `onClick` y `onPointerDown` del contenedor raíz, impidiendo que el evento alcance el listener `document.addEventListener('pointerdown')` de otros `InfoTip` previamente abiertos.
- **Pruebas existentes afectadas (transición limpia planificada):**
  1. **Por `OnboardingConfirmModal` (`UAT-10A`):** `tests/renderer/onboarding-and-create-client.test.tsx` (`L236`), `tests/renderer/webcontents-zorder-guard.test.tsx` (`L221`) y `tests/renderer/runtime-hydration-ui.test.tsx` (`L258`) pulsan `onboarding-server-submit-btn` esperando pasar directo a Paso 3; se actualizarán para confirmar `onboarding-confirm-create-btn`.
  2. **Por `portfolioScope: 'ALL_CLIENTS'` por defecto (`UAT-10B`):**
     - Backend RBAC (`clients-rbac-api.test.ts` `L316-320`, `passes-and-rbac.test.ts` `L223`, `revocation-purge.test.ts` `L193-229`, `blind-login-payload.test.ts` `L194`, `schedules-campaigns-semaphore.test.ts` `L322-407`, `presence-findings-orders.test.ts` `L100-112`): estas pruebas validan el aislamiento estricto cuando un trabajador está restringido; se configurará explícitamente `portfolioScope: 'ASSIGNED_ONLY'` en el setup del trabajador restringido dentro de esas suites y se validará además el acceso por defecto `ALL_CLIENTS` en `worker-portfolio-scope-rbac.test.ts` y `client-server-network-e2e.test.ts`.
     - Frontend Tablero (`board-and-multisession.test.tsx` `L185-206`, `board-09-uat08.test.tsx` `L354-361`): pasar `portfolioScope: 'ASSIGNED_ONLY'` en el caso de restricción forzada y añadir aserción de toggle libre en modo por defecto `'ALL_CLIENTS'`.
     - Anti-fugas UI (`users-permissions-ui.test.tsx` `L18`): mantener textos 100 % en español sin códigos técnicos en `<option>` ni en filas de usuario.

---

## (c) Diseño Técnico Detallado por Bloque

### Bloque 1 — Recuperación Real del Jefe, `LoginScreen` Ágil y Guía Admin (`UAT-10A`)
1. **Contrato API / IPC (`POST /api/v1/auth/recover-superadmin` y `IPC_CHANNELS.AUTH_RECOVER_SUPERADMIN`):**
   - **Paso 1 (`mode: 'VERIFY'`, `{ mode: 'VERIFY', recoveryKey }`):**
     - Solo aceptado desde loopback en PC Principal (`nodeRole === 'SERVER_MAIN'`, IP loopback).
     - Rate-limit dedicado (`recoveryBuckets`, máx. 5 intentos fallidos / ventana de 5 min -> HTTP `429`).
     - Normaliza la llave con `normalizeRecoveryKey()`, valida contra `vmk_recovery_wrap.json` (primario vía `unwrapVmkWithRecoveryKey` + `timingSafeEqual` con `ctx.vmk`) o `getBackupRecoveryKey()` en tiempo constante.
     - Devuelve `{ ok: true, verified: true, superadminUsername, superadminFullName }` únicamente tras prueba criptográfica exitosa; de lo contrario HTTP `403` (`INVALID_RECOVERY_KEY`) auditando fallo sin revelar valores.
   - **Paso 2 (`mode: 'RESET'`, `{ mode: 'RESET', recoveryKey, newPassword, newPin? }`):**
     - Re-verifica criptográficamente `recoveryKey` dentro del mismo endpoint bajo el mismo rate-limit.
     - Valida `newPassword` (mín. 8 caracteres) y opcionalmente `newPin` (`/^\d{4,6}$/`).
     - Actualiza en transacción inmediata SQLite: `password_hash = hashSecret(newPassword)`, `pin_hash` (si se envió `newPin`), `pin_failed_attempts = 0`, `pin_locked_until = NULL`, `is_active = 1`, `updated_at`, `sync_seq`.
     - Revoca sesiones anteriores del `SUPERADMIN` (`UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`).
     - Registra en `audit_event_catalog.ts` y `audit_logs` el evento **`SUPERADMIN_RECOVERY_KEY_RESET`** sin incluir llaves, hashes, contraseñas ni PINs.
     - Devuelve `{ ok: true, recovered: true, username }` y permite autenticación inmediata con `newPassword` o `newPin` sin perder datos.
2. **UI `LoginScreen.tsx` + `SuperadminRecoveryModal.tsx` + CSS `.animate-shake`:**
   - Guardar y leer únicamente `contabcore.last_username` en `localStorage` tras login exitoso (jamás contraseñas ni PIN).
   - Preservar `data-testid="login-recovery-help-btn"` y `data-testid="login-recovery-help-box"` con texto explicativo para trabajadores y botón **`Recuperar acceso con mi Hoja de Resguardo`** (renderizado solo cuando `bootstrap.nodeRole === 'SERVER_MAIN'`).
   - Transiciones suaves al cambiar `Contraseña` ↔ `PIN Rápido`, desplegar ayuda y animar `.animate-shake` en contenedor de error (desactivada bajo `@media (prefers-reduced-motion: reduce)`).
3. **Guía Rápida Admin (`UsersPermissionsPanel.tsx`):**
   - Tarjeta colapsable/visible **`¿Un trabajador olvidó su usuario, contraseña o PIN?`** con 3 pasos simples en lenguaje cotidiano (1. Ver/copiar usuario exacto en el listado, 2. Pulsar *Inspeccionar / Editar* para definir nueva clave o desbloquear/cambiar PIN, 3. Informar al trabajador sin perder asignaciones).
   - Botón **`Copiar usuario`** (`navigator.clipboard.writeText(u.username)` + `pushToast`) en cada fila de usuario.

### Bloque 2 — Cartera por Defecto `ALL_CLIENTS` y Prueba de Red Real (`UAT-10A` / `UAT-10B`)
1. **Regla `ALL_CLIENTS` vs `ASSIGNED_ONLY` (`UAT-10B`):**
   - Contrato en `AuthUserProfile`, `AdminUserRecord`, `CreateUserRequest`, `UpdateUserRequest`: `portfolioScope: 'ALL_CLIENTS' | 'ASSIGNED_ONLY'` (default `'ALL_CLIENTS'` para `ACCOUNTANT_WORKER`; roles administrativos usan `'ALL_CLIENTS'` de forma natural).
   - UI en `UserCreateForm.tsx` y `UserInspectorEditModal.tsx`: selector en español claro solo visible/editable para `ACCOUNTANT_WORKER`:
     - **`Todas las empresas del estudio (por defecto)`** -> `'ALL_CLIENTS'`
     - **`Solo empresas asignadas específicamente`** -> `'ASSIGNED_ONLY'`
   - Badge legible en `UsersPermissionsPanel.tsx`: `Acceso: Toda la cartera` vs `Acceso: Solo asignadas`.
   - En `studio-users.routes.ts` (`PATCH /api/v1/users/:id`): registrar cambio de alcance en auditoría (`USER_UPDATED`) cuando cambie `portfolioScope`.
2. **Prueba de Conectividad en Vivo (`ClientPairingSteps.tsx` — `UAT-10A`):**
   - Canal IPC `IPC_CHANNELS.NETWORK_TEST_CONNECTION` (`network:test-connection`) delegando en `apps/desktop/src/main/ipc/network-probe.ts`: consulta `https://<host>:<port>/api/v1/health` (timeout `4000 ms`, tolerando TLS autofirmado previo al TOFU solo para verificar disponibilidad de salud sin enviar secretos ni sesión) y retorna estado tipado en español:
     - `RUNNING`: *"PC Principal respondió correctamente (N ms)"* (verde).
     - `ECONNREFUSED`: *"Puerto N cerrado o ContabCore Server detenido en esa IP"* (rojo).
     - `TIMEOUT` / `HOST_UNREACHABLE`: *"Sin respuesta en N s: revise IP, cable/Wi-Fi o Firewall de Windows para puerto N"* (rojo).
   - Botón **`Probar conexión con la PC Principal`** en `ClientPairingSteps.tsx` junto al bloque de IP/puerto.
3. **Suite Automática E2E Real PC Cliente ↔ PC Principal (`tests/main/client-server-network-e2e.test.ts` — `UAT-10B`):**
   - Levanta un `EmbeddedServerHandle` real (HTTPS TLS + SQLite en archivo temporal), genera código de emparejamiento 6 dígitos, realiza el handshake TOFU desde un cliente de red real (`executeClientPairingFlow` / `fetch`), autentica como trabajador recién creado y comprueba:
     1. Endpoint `/api/v1/health` vivo.
     2. Worker con configuración por defecto (`ALL_CLIENTS`) consulta `GET /api/v1/clients`, `GET /api/v1/operations/board-09`, `GET /api/v1/vault/client/:id/entries` y solicita Pase Temporal viendo toda la cartera sin estar en `client_assignments`.
     3. Tras `PATCH /api/v1/users/:id` con `{ portfolioScope: 'ASSIGNED_ONLY' }` (con 0 asignaciones y con 1 asignación), el trabajador recibe lista filtrada estricta y HTTP `403` sobre contribuyentes fuera de asignación.

### Bloque 3 — Popovers Exclusivos y Borradores Independientes de 5 Minutos (`UAT-10C`)
1. **Store Global de Popovers `useActivePopoverStore.ts` + CSS `.animate-popover-enter`:**
   - Estado: `activePopoverId: string | null`, `openPopover(id)`, `closePopover(id?)`, `togglePopover(id)`.
   - Al abrir cualquier `InfoTip`, menú `Lanzar ▾` (`ClientRowActions`), `NotificationPopover`, popover de estado servidor en `TopBar` o `FieldHelpPopover`, automáticamente cierra cualquier otro activo al compartir un único `activePopoverId`.
   - Listener global confiable en documento para clic/puntero fuera (sin `stopPropagation` en raíces que rompa otros popovers), cierre con tecla `Escape`, cierre automático al cambiar `activeRoute` desde `AppShellCoordinator.tsx` y entrada animada `.animate-popover-enter`.
2. **Store de Borradores Independientes `useModalDraftStore.ts` (`TTL = 5 * 60 * 1000` ms configurable):**
   - Estructura por `modalId`: `{ data, contextKey?, updatedAtMs, isOpen, expiresAtMs, timerId }`.
   - **`markModalOpen(modalId)`:** cancela cualquier `setTimeout` pendiente (`clearTimeout`) y marca `isOpen = true` — **nunca vence mientras el usuario trabaja**.
   - **`saveDraft(modalId, sanitizedPartialData, contextKey?)`:** persiste solo si hay cambios respecto a valores iniciales y **filtra estrictamente secretos** antes de guardar en memoria.
   - **`markModalClosed(modalId, ttlMs = 300_000)`:** solo si existe borrador no vacío para ese `modalId`, arranca un `setTimeout` individual de `ttlMs`; al vencer, elimina **únicamente ese `modalId`** sin interferir con otros modales.
   - **`clearDraft(modalId)`** al guardar exitosamente o al pulsar el botón **`Limpiar formulario`**; **`clearAllDrafts()`** obligatorio en `useAuthSessionStore.setSessionUser(null)` / cambio de usuario / logout en `AppShellCoordinator.tsx`.
3. **Helper de Cierre Seguro al Clic Fuera (`useBackdropClose.ts`):**
   - Registra `onMouseDown` solo cuando `e.target === e.currentTarget` y dispara `onClose()` en `onClick` solo si inició y terminó en el backdrop, evitando cierres accidentales al seleccionar texto dentro de un campo.
4. **Tabla Completa de Clasificación de Modales y Diálogos (14 núcleo + 5 auxiliares auditados en disco):**

| # | Componente Modal / Diálogo | Categoría en UI | Clic Fuera Backdrop | Borrador 5 min (`modalId`) | Botón `Limpiar formulario` | Política Zero-Trust (Campos Excluidos del Borrador) |
| - | -------------------------- | --------------- | ------------------- | --------------------------- | -------------------------- | --------------------------------------------------- |
| 1 | `CreateClientModal.tsx` | Nuevo Contribuyente | Sí (`useBackdropClose`) | Sí (`'create-client'`) | Sí | Excluye `solSecret` (conserva RUC, Razón Social, régimen, PLAME, SIRE, DNI, `solUsername`, etiqueta) |
| 2 | `AssignRucModal.tsx` | Asignar RUC | Sí (`useBackdropClose`) | Sí (`'assign-ruc'`, `contextKey: client.id`) | Sí | Sin secretos |
| 3 | `VaultEntryFormModal.tsx` | Credencial Bóveda | Sí (`useBackdropClose`) | Sí (`'vault-entry'`, `contextKey: clientId+entryId`) | Sí | Excluye `plaintextSecret` (conserva `portalCode`, `label`, `usernamePlain`, estado) |
| 4 | `CreateCampaignModal.tsx` | Nueva Campaña | Sí (`useBackdropClose`) | Sí (`'create-campaign'`) | Sí | Sin secretos |
| 5 | `SunatScheduleEditorModal.tsx` | Cronograma SUNAT | Sí (`useBackdropClose`) | Sí (`'sunat-schedule'`, `contextKey: year+type`) | Sí | Sin secretos (conserva fechas y texto CSV en edición) |
| 6 | `EmitDirectOrderModal.tsx` | Orden Directa | Sí (`useBackdropClose`) | Sí (`'emit-order'`) | Sí | Sin secretos |
| 7 | `UserInspectorEditModal.tsx` | Inspeccionar / Editar Usuario | Sí (`useBackdropClose`) | Sí (`'user-inspector'`, `contextKey: user.id`) | Sí | Excluye `newPassword`, `confirmPassword`, `newPin` (conserva nombre, rol, políticas, `portfolioScope`, activo) |
| 8 | `RestoreCcbakModal.tsx` | Restaurar `.ccbak` | Sí (`useBackdropClose`) | Sí (`'restore-ccbak'`) | Sí | Excluye `recoveryKey` (conserva únicamente ruta `filePath`) |
| 9 | `OmniSearchModal.tsx` | Búsqueda Global `Ctrl+K` | Sí (`useBackdropClose`) | No | No | Consulta efímera |
| 10 | `UserRoleGuideModal` (`UserRoleGuidanceCard.tsx`) | Guía de Roles | Sí (`useBackdropClose`) | No | No | Solo lectura |
| 11 | `CollisionWarningDialog.tsx` | Aviso Colisión Portal | Sí (`useBackdropClose`) | No | No | Decisión puntual |
| 12 | `LifecycleModal.tsx` | Cambio de Estado | Sí (`useBackdropClose`) | No | No | Confirmación rápida |
| 13 | `OnboardingConfirmModal.tsx` | Confirmación Crear Estudio | Sí (`useBackdropClose`) | No | No | Confirmación rápida |
| 14 | `PinLockScreen.tsx` | Bloqueo `Ctrl+L` | **PROHIBIDO (`No`)** | **PROHIBIDO (`No`)** | No | Compuerta obligatoria de seguridad |
| 15 | `BulkPortfolioAssignModal.tsx` *(auxiliar)* | Asignación Masiva | Sí (`useBackdropClose`) | No | No | Selección puntual |
| 16 | `TempPassRequestModal.tsx` *(auxiliar)* | Solicitar Pase Temporal | Sí (`useBackdropClose`) | No | No | Solicitud puntual |
| 17 | `LinkEvidencePopover.tsx` *(auxiliar)* | Vincular Constancia | Sí (`useBackdropClose`) | No | No | Selección de descarga |
| 18 | Diálogos aviso `DailyBoardCoordinator:453` y `MultiSessionCoordinator:368` *(auxiliares)* | Avisos Operativos | Sí (`useBackdropClose`) | No | No | Confirmación puntual |
| 19 | `ContingencyReadOnlyBanner.tsx:68` *(aviso crítico)* | Purga Caché Offline | No (ACK explícito) | No | No | Aviso crítico de seguridad |

### Bloque 4 — Onboarding Guiado Amigable para Contadores (`UAT-10A`)
1. `RoleSelectStep.tsx`: subtítulo orientativo claro indicando que **en toda la oficina existe una sola PC Principal** y las demás computadoras se conectan como **PC de Trabajo**.
2. `RestoreCcbakStep.tsx`: dividir visualmente en **2 pasos numerados** en lenguaje llano (*1. Seleccione su archivo `.ccbak`* + *2. Ingrese su Hoja de Resguardo de 256 bits*).
3. `ClientPairingSteps.tsx`: organizar en **3 pasos guiados** (*Paso 1: IP/Puerto de la PC Principal + botón `Probar conexión`*; *Paso 2: Tipo de conexión Oficina/Remota*; *Paso 3: Código de 6 dígitos emitido por el Jefe*).
4. `ServerSetupSteps.tsx` + `OnboardingConfirmModal.tsx` + `OnboardingWizardCoordinator.tsx`:
   - Títulos del stepper en 1 sola línea (`whitespace-nowrap` equilibrado en escritorio), placeholders y ejemplos peruanos realistas (*Ej.: Estudio Contable Mendoza & Asociados S.A.C.*, RUC ejemplo `20601234567`, usuario `jmendoza`).
   - Preservar estado no secreto entre Paso 1 ↔ Paso 2 e incluso si regresa brevemente a `RoleSelectStep` antes de confirmar.
   - Al completar Paso 2, abrir `OnboardingConfirmModal.tsx` (`data-testid="onboarding-confirm-modal"`, botón `onboarding-confirm-create-btn`) resumiendo Estudio, RUC, carpeta de descargas, Jefe/usuario y aclarando dónde editar marca blanca, usuarios o carpeta después en *Administración*.
5. `RecoveryKeyCeremonyStep.tsx`: encabezado de alto impacto **"Su Seguro Maestro de Bóveda — Guarde estos 16 códigos ahora"** con **3 mini-pasos numerados** (*1. Imprima o copie los 16 bloques*, *2. Guárdelos fuera de esta PC*, *3. Confirme los últimos 4 caracteres*).
6. `OnboardingWizardCoordinator.tsx` Paso 4: reemplazar `break-all` por `break-words` en la ruta de descargas para evitar cortes en medio de palabras (`Descargas`) y agregar nota breve explicando cómo compartir la dirección IP:puerto LAN con las estaciones de trabajo.

---

## (d) Mapa Exacto de Archivos a Crear/Modificar por Sub-Lote con Presupuesto de Líneas

*Compuerta de calidad `scripts/audit-quality.mjs`: coordinadores (`*Coordinator.*`, `index.*`, `*.routes.*`) `<= 550` líneas; submódulos y pruebas `<= 600` líneas.*

### Sub-Lote `UAT-10A`: Bloque 1 (Recuperación Jefe, `LoginScreen`, Guía Admin), Conectividad en Vivo y Bloque 4 (Onboarding) — `COMPLETADO`

| Archivo | Acción | Líneas Base | Límite | Líneas Finales | Responsabilidad Exacta |
| ------- | ------ | ----------- | ------ | -------------- | ---------------------- |
| `packages/shared/src/audit/audit-event-catalog.ts` | Modificado | 194 | 600 | 195 | Evento `SUPERADMIN_RECOVERY_KEY_RESET` en `AUTH_SESSIONS` |
| `packages/shared/src/contracts/auth-recovery.ts` | Creado | 0 | 600 | 79 | Esquemas Zod `RecoverSuperadmin*` y `NetworkTestConnection*` |
| `packages/shared/src/contracts/ipc.ts` | Modificado | 451 | 600 | 463 | Canales `AUTH_RECOVER_SUPERADMIN`, `NETWORK_TEST_CONNECTION` y firmas bridge |
| `packages/shared/src/index.ts` | Modificado | 16 | 550 | 17 | Re-exportación de `./contracts/auth-recovery` |
| `apps/desktop/src/server/auth/auth-middleware.ts` | Modificado | 322 | 600 | 323 | Exposición de `keysDir?: string` en `ServerRuntimeContext` |
| `apps/desktop/src/server/crypto/recovery-wrap-store.ts` | Creado | 0 | 600 | 29 | Persistencia/sincronización atómica de `vmk_recovery_wrap.json` |
| `apps/desktop/src/server/auth/superadmin-recovery-service.ts` | Creado | 0 | 600 | 172 | Verificación 256-bit, rate-limit `429`, loopback `403`, conservación PIN desbloqueado, revocación y auditoría |
| `apps/desktop/src/server/index.ts` | Modificado | 417 | 550 | 422 | Pasar `keysDir` en `ctx` y sincronizar `vmk_recovery_wrap.json` al iniciar |
| `apps/desktop/src/server/routes/auth-pairing.routes.ts` | Modificado | 497 | 550 | 512 | `POST /api/v1/auth/recover-superadmin` delegando en `superadmin-recovery-service.ts` |
| `apps/desktop/src/main/ipc/onboarding-flows.ts` | Modificado | 234 | 600 | 229 | Regenerar `vmk_recovery_wrap.json` durante `executeCcbakRestoreFlow` |
| `apps/desktop/src/main/ipc/network-probe.ts` | Creado | 0 | 600 | 97 | Sonda HTTPS `/api/v1/health` (`4000 ms`) con inspección `AggregateError` / `ECONNREFUSED` / `TIMEOUT` |
| `apps/desktop/src/main/ipc/onboarding-auth-ipc.ts` | Modificado | 284 | 600 | 319 | Registro de `AUTH_RECOVER_SUPERADMIN` (solo `SERVER_MAIN`) y `NETWORK_TEST_CONNECTION` |
| `apps/desktop/src/preload/preload-app.ts` | Modificado | 183 | 600 | 199 | Exponer `recoverSuperadmin` y `testServerConnection` en `window.contabCore` |
| `apps/desktop/src/renderer/services/error-messages.ts` | Modificado | 95 | 600 | 103 | Traducción limpia en español de códigos `INVALID_RECOVERY_KEY`, `RECOVERY_RATE_LIMITED`, `RECOVERY_NOT_ALLOWED_REMOTE`, `SUPERADMIN_NOT_FOUND` |
| `apps/desktop/src/renderer/services/recovery-key-format.ts` | Creado | 0 | 600 | 7 | Normalizador compartido de 16 bloques hex (256 bits) |
| `apps/desktop/src/renderer/services/desktop-bridge.ts` | Modificado | 412 | 600 | 431 | Métodos `recoverSuperadmin` y `testServerConnection` |
| `apps/desktop/src/renderer/services/desktop-bridge-fallbacks.ts` | Modificado | 519 | 600 | 563 | Fallbacks para `recoverSuperadmin` y `testServerConnection` |
| `apps/desktop/src/renderer/styles/index.css` | Modificado | 167 | N/A | 187 | Keyframe `.animate-shake` con soporte `prefers-reduced-motion` |
| `apps/desktop/src/renderer/features/auth/SuperadminRecoveryVerifyForm.tsx` | Creado | 0 | 600 | 64 | Formulario Paso 1 de validación física de 16 bloques |
| `apps/desktop/src/renderer/features/auth/SuperadminRecoveryResetForm.tsx` | Creado | 0 | 600 | 96 | Formulario Paso 2 con nueva contraseña y PIN opcional conservando PIN desbloqueado |
| `apps/desktop/src/renderer/features/auth/SuperadminRecoveryModal.tsx` | Creado | 0 | 600 | 181 | Coordinador modal independiente fuera de `AppShell`, cierre `Esc` y limpieza Zero-Trust |
| `apps/desktop/src/renderer/features/auth/LoginScreen.tsx` | Modificado | 247 | 600 | 354 | `contabcore.last_username`, transiciones, `.animate-shake` y apertura recuperación en `SERVER_MAIN` |
| `apps/desktop/src/renderer/features/admin/UsersPermissionsPanel.tsx` | Modificado | 287 | 600 | 335 | Tarjeta guía 3 pasos y botón `Copiar usuario` 100 % en español |
| `apps/desktop/src/renderer/features/onboarding/RoleSelectStep.tsx` | Modificado | 109 | 600 | 113 | Regla única de 1 PC Principal por estudio |
| `apps/desktop/src/renderer/features/onboarding/RestoreCcbakStep.tsx` | Modificado | 171 | 600 | 182 | Organización en Paso 1 de 2 y Paso 2 de 2 en español cotidiano |
| `apps/desktop/src/renderer/features/onboarding/ClientPairingSteps.tsx` | Modificado | 231 | 600 | 319 | 3 pasos guiados y botón en vivo `Probar conexión con la PC Principal` |
| `apps/desktop/src/renderer/features/onboarding/OnboardingConfirmModal.tsx` | Creado | 0 | 600 | 128 | Resumen previo al Paso 3 indicando dónde editar luego en Administración |
| `apps/desktop/src/renderer/features/onboarding/ServerSetupSteps.tsx` | Modificado | 466 | 600 | 556 | Títulos 1 línea, ejemplos peruanos, conservación de borrador y modal confirmación |
| `apps/desktop/src/renderer/features/onboarding/RecoveryKeyCeremonyStep.tsx` | Modificado | 247 | 600 | 254 | Encabezado de alto impacto *"Su Seguro Maestro de Bóveda"* en 3 mini-pasos |
| `apps/desktop/src/renderer/features/onboarding/OnboardingWizardCoordinator.tsx` | Modificado | 333 | 550 | 343 | Conservación de estado servidor, sonda `testServerConnection`, Paso 4 `break-words` y nota LAN |
| `tests/server/superadmin-recovery-api.test.ts` | Creado | 0 | 600 | 238 | Cobertura API recuperación, loopback, rate-limit `429`, revocación sesiones y sonda HTTPS |
| `tests/renderer/login-recovery-ui.test.tsx` | Creado | 0 | 600 | 230 | Cobertura `localStorage` username, flujo 2 pasos modal, sanitización IPC y guía Admin |
| `tests/renderer/onboarding-and-create-client.test.tsx` | Modificado | 459 | 600 | 476 | Validación `OnboardingConfirmModal`, Pasos 1–4, `break-words` y restauración 2 pasos |
| `tests/renderer/webcontents-zorder-guard.test.tsx` | Modificado | 358 | 600 | 370 | Confirmación modal Onboarding y botón `Probar conexión con la PC Principal` |
| `tests/renderer/runtime-hydration-ui.test.tsx` | Modificado | 468 | 600 | 470 | Confirmación modal Onboarding y enlace de recuperación en `LoginScreen` |

### Sub-Lote `UAT-10B`: Bloque 2 Completo (Cartera por Defecto `ALL_CLIENTS` + E2E Real PC Cliente ↔ PC Principal)

| Archivo | Acción | Líneas Base | Límite | Líneas Estimadas | Responsabilidad Exacta |
| ------- | ------ | ----------- | ------ | ---------------- | ---------------------- |
| `apps/desktop/src/server/db/migrations/003_worker_portfolio_scope.sql` | Crear | 0 | N/A | 8 | `ALTER TABLE users ADD COLUMN portfolio_scope TEXT NOT NULL DEFAULT 'ALL_CLIENTS' CHECK (...)` |
| `packages/shared/src/contracts/api.ts` | Modificar | 540 | 600 | 552 | `PORTFOLIO_SCOPES` y `portfolioScope` opcional/requerido en `AuthUserProfile`, `CreateUserRequest`, `UpdateUserRequest` |
| `packages/shared/src/security/roles-matrix.ts` | Modificar | 226 | 600 | 242 | Helper compartido `isWorkerRestrictedPortfolio` manteniendo RN-03 en secretos |
| `packages/shared/src/security/role-guidance.ts` | Modificar | 236 | 600 | 252 | Etiquetas y guías en español para `ALL_CLIENTS` vs `ASSIGNED_ONLY` |
| `apps/desktop/src/server/auth/auth-middleware.ts` | Modificar | 326 | 600 | 342 | Cargar `portfolioScope`, exportar `isPortfolioScopedActor(actor)` y actualizar `canAccessClient` |
| `apps/desktop/src/server/routes/auth-pairing.routes.ts` | Modificar | 522 | 550 | 528 | Incluir `portfolio_scope` en consulta login y `AuthUserProfile` |
| `apps/desktop/src/server/routes/studio-users-helpers.ts` | Modificar | 152 | 600 | 164 | Mapear `portfolio_scope` -> `portfolioScope` y validar en `buildPatchData` |
| `apps/desktop/src/server/routes/studio-users.routes.ts` | Modificar | 416 | 550 | 438 | Leer, crear (`DEFAULT 'ALL_CLIENTS'`) y actualizar `portfolio_scope` con auditoría |
| `apps/desktop/src/server/db/client-queries.ts` | Modificar | 443 | 600 | 445 | Usar `isPortfolioScopedActor(actor)` en `buildClientWhereFilters` |
| `apps/desktop/src/server/operations/board-09-service.ts` | Modificar | 211 | 600 | 213 | Usar `isPortfolioScopedActor(actor)` en consulta Tablero 0–9 |
| `apps/desktop/src/server/operations/campaign-queries.ts` | Modificar | 216 | 600 | 218 | Usar `isPortfolioScopedActor(a)` en campañas y matriz |
| `apps/desktop/src/server/hierarchy/findings-queries.ts` | Modificar | 239 | 600 | 241 | Usar `isPortfolioScopedActor(a)` en listado de hallazgos |
| `apps/desktop/src/server/routes/hierarchy.routes.ts` | Modificar | 325 | 550 | 327 | Usar `isPortfolioScopedActor(actor)` en presencia activa |
| `apps/desktop/src/server/routes/sync.routes.ts` | Modificar | 312 | 550 | 314 | Usar `isPortfolioScopedActor(a)` para directorio `clients` (sin tocar bloqueos RN-13) |
| `apps/desktop/src/server/vault/temp-pass-service.ts` | Modificar | 346 | 600 | 348 | Usar `canAccessClient(this.db, actor, input.clientId)` al solicitar Pase Temporal |
| `apps/desktop/src/renderer/services/admin-types.ts` | Modificar | 245 | 600 | 252 | Añadir `portfolioScope` a tipos administrativos de usuario |
| `apps/desktop/src/renderer/services/admin-bridge.ts` | Modificar | 340 | 600 | 348 | Propagar `portfolioScope` en crear/actualizar usuarios |
| `apps/desktop/src/renderer/services/ui-labels.ts` | Modificar | 331 | 600 | 344 | `formatPortfolioScopeLabel` en español comercial |
| `apps/desktop/src/renderer/features/admin/UserCreateForm.tsx` | Modificar | 276 | 600 | 298 | Selector de alcance para `ACCOUNTANT_WORKER` con valor inicial `ALL_CLIENTS` |
| `apps/desktop/src/renderer/features/admin/UserInspectorEditModal.tsx` | Modificar | 312 | 600 | 342 | Selector `ALL_CLIENTS` vs `ASSIGNED_ONLY` editable al inspeccionar trabajador |
| `apps/desktop/src/renderer/features/admin/UsersPermissionsPanel.tsx` | Modificar | 332 | 600 | 348 | Mostrar insignia de acceso de cartera por trabajador |
| `apps/desktop/src/renderer/hooks/useWorkspaceStore.ts` | Modificar | 308 | 600 | 310 | Ajustar `resetFilters(onlyAssignedMode)` |
| `apps/desktop/src/renderer/features/board-0-9/board-filters.ts` | Modificar | 139 | 600 | 145 | Filtrado por asignación únicamente cuando `portfolioScope === 'ASSIGNED_ONLY'` |
| `apps/desktop/src/renderer/features/board-0-9/BoardFiltersBar.tsx` | Modificar | 334 | 600 | 342 | Toggle `Solo Mi Cartera` libre por defecto para `ALL_CLIENTS`, bloqueado en `ASSIGNED_ONLY` |
| `apps/desktop/src/renderer/features/board-0-9/DailyBoardCoordinator.tsx` | Modificar | 513 | 550 | 519 | Propagar estado `isRestrictedWorker` hacia filtros y estado vacío |
| `tests/main/client-server-network-e2e.test.ts` | Crear | 0 | 600 | 240 | Simulación real PC Principal (Fastify HTTPS + SQLite) ↔ PC Cliente (emparejamiento 6 dígitos, login trabajador, acceso total por defecto y bloqueo 403 en modo restringido) |
| `tests/server/worker-portfolio-scope-rbac.test.ts` | Crear | 0 | 600 | 235 | Matriz backend `ALL_CLIENTS` vs `ASSIGNED_ONLY` (0 y N asignadas) en clientes, tablero 0–9, campañas, hallazgos, pases temporales, bóveda y caché RN-13 |
| `tests/server/schema-constraints.test.ts` | Modificar | 352 | 600 | 354 | Actualizar `['001', '002', '003']` y `totalAppliedCount === 3` (`29` tablas intactas) |
| `tests/build/package-hygiene-fixtures.ts` | Modificar | 169 | 600 | 169 | Actualizar `['001', '002', '003']` |
| `tests/main/runtime-wiring-e2e.test.ts` | Modificar | 357 | 600 | 357 | Actualizar `schemaVersion` esperado a `'003'` |
| `tests/server/*` y `tests/security/*` RBAC existentes | Modificar | — | 600 | <= 595 | Asignar `portfolioScope: 'ASSIGNED_ONLY'` en fixtures donde se valida exclusión por cartera (`clients-rbac-api.test.ts` <= 590) |
| `tests/renderer/board-and-multisession.test.tsx`, `board-09-uat08.test.tsx`, `users-permissions-ui.test.tsx` | Modificar | — | 600 | <= 460 | Validar toggle libre en `ALL_CLIENTS`, bloqueo en `ASSIGNED_ONLY` y selector/copia en Usuarios |

### Sub-Lote `UAT-10C`: Bloque 3 Completo (Popovers Exclusivos, Clic Fuera y Borradores 5 Minutos)

| Archivo | Acción | Líneas Base | Límite | Líneas Estimadas | Responsabilidad Exacta |
| ------- | ------ | ----------- | ------ | ---------------- | ---------------------- |
| `apps/desktop/src/renderer/hooks/useActivePopoverStore.ts` | Crear | 0 | 600 | 65 | Store Zustand `activePopoverId` global (`openPopover`, `closePopover`, `togglePopover`) |
| `apps/desktop/src/renderer/hooks/useModalDraftStore.ts` | Crear | 0 | 600 | 145 | Store borradores por `modalId` con TTL independiente `300_000 ms`, pausa al abrir, limpieza individual, `clearAllDrafts` y sanitización Zero-Trust |
| `apps/desktop/src/renderer/components/useBackdropClose.ts` | Crear | 0 | 600 | 55 | Hook `getBackdropProps(onClose)` seguro contra drag-select y `ModalDraftFooter.tsx` (`Limpiar formulario` + aviso 5 min) |
| `apps/desktop/src/renderer/components/ModalDraftFooter.tsx` | Crear | 0 | 600 | 65 | Pie reutilizable con botón `Limpiar formulario` y nota *"El borrador se conserva 5 min al cerrar (sin claves)"* |
| `apps/desktop/src/renderer/styles/index.css` | Modificar | 185 | N/A | 202 | Keyframe y clase `.animate-popover-enter` + soporte `prefers-reduced-motion` |
| `apps/desktop/src/renderer/components/InfoTip.tsx` | Modificar | 90 | 600 | 105 | Usar `useActivePopoverStore`, eliminar `stopPropagation` bloqueante y aplicar `.animate-popover-enter` |
| `apps/desktop/src/renderer/features/board-0-9/ClientRowActions.tsx` | Modificar | 289 | 600 | 318 | Registrar menú `Lanzar ▾` en `useActivePopoverStore`, cierre clic fuera/`Esc` y `.animate-popover-enter` |
| `apps/desktop/src/renderer/features/shell/NotificationPopover.tsx` | Modificar | 171 | 600 | 185 | Unificar cierre exclusivo vía `useActivePopoverStore` y `.animate-popover-enter` |
| `apps/desktop/src/renderer/features/shell/TopBar.tsx` | Modificar | 234 | 600 | 252 | Registrar popover servidor/estado en `useActivePopoverStore` y cerrar al abrir otros |
| `apps/desktop/src/renderer/features/admin/UserRoleGuidanceCard.tsx` | Modificar | 272 | 600 | 296 | Registrar `FieldHelpPopover` en `useActivePopoverStore` y aplicar clic fuera a `UserRoleGuideModal` |
| `apps/desktop/src/renderer/features/shell/AppShellCoordinator.tsx` | Modificar | 411 | 550 | 425 | Cerrar `activePopoverId` en cambios de ruta (`activeRoute`) y llamar `clearAllDrafts()` en logout o cambio de usuario |
| 8 Modales Elegibles de Borrador (`CreateClientModal.tsx`, `AssignRucModal.tsx`, `VaultEntryFormModal.tsx`, `CreateCampaignModal.tsx`, `SunatScheduleEditorModal.tsx`, `EmitDirectOrderModal.tsx`, `UserInspectorEditModal.tsx`, `RestoreCcbakModal.tsx`) | Modificar | — | 600 | c/u <= 510 | Conectar `useBackdropClose`, `useModalDraftStore` (`markModalOpen`/`markModalClosed`), `ModalDraftFooter` (`Limpiar formulario`) y exclusión estricta de secretos |
| Modales Solo Clic Fuera (`OmniSearchModal.tsx`, `CollisionWarningDialog.tsx`, `LifecycleModal.tsx`, `OnboardingConfirmModal.tsx`, `BulkPortfolioAssignModal.tsx`, `TempPassRequestModal.tsx`, `LinkEvidencePopover.tsx`, `DailyBoardCoordinator.tsx`, `MultiSessionCoordinator.tsx`) | Modificar | — | 550/600 | c/u <= 535 | Conectar `useBackdropClose(onClose)` manteniendo `PinLockScreen.tsx` y purga offline sin clic fuera |
| `tests/renderer/popover-and-drafts-uat10.test.tsx` | Crear | 0 | 600 | 340 | Pruebas `useActivePopoverStore` (`InfoTip` exclusivo, `Lanzar ▾`, `Esc`, cambio de ruta), `useBackdropClose`, rechazo en `PinLockScreen`, `useModalDraftStore` (timers `300_000 ms` independientes con fake timers, pausa abierto, `Limpiar formulario`, logout, cero secretos) |
| `tests/renderer/commercial-polish-uat09.test.tsx`, `ficha360-and-dropdowns-uat08.test.tsx` | Modificar | — | 600 | <= 395 | Resetear `useActivePopoverStore` y `useModalDraftStore` en `beforeEach`/`afterEach` |

---

## (e) Plan de Pruebas y Compuertas DoD

### Nuevas Suites y Regresión por Sub-Lote
1. **En `UAT-10A`:**
   - `tests/server/superadmin-recovery-api.test.ts`: validación 2 pasos con llave 256 bits (`vmk_recovery_wrap.json` fresco y tras `.ccbak`), bloqueo HTTP `403` si origen remoto no loopback, bloqueo `429` tras 5 intentos fallidos, cambio obligatorio de contraseña + PIN opcional, limpieza de `pin_locked_until`, revocación de sesiones previas, evento `SUPERADMIN_RECOVERY_KEY_RESET` sin secretos e integridad de clientes existentes.
   - `tests/renderer/login-recovery-ui.test.tsx`: persistencia exclusiva de último `username` en `localStorage`, ausencia de secretos, animaciones/transiciones, recuperación completa en `LoginScreen` y guía/copiar usuario en `UsersPermissionsPanel`.
   - Regresión de `onboarding-and-create-client.test.tsx`, `webcontents-zorder-guard.test.tsx`, `runtime-hydration-ui.test.tsx`.
2. **En `UAT-10B`:**
   - `tests/main/client-server-network-e2e.test.ts`: servidor real HTTPS + SQLite + estación emparejada real con código de 6 dígitos probando `/api/v1/health`, acceso total del trabajador por defecto y restricción inmediata `403`/filtrada al conmutar a `ASSIGNED_ONLY` (con 0 y con 1 asignación).
   - `tests/server/worker-portfolio-scope-rbac.test.ts`: cobertura exhaustiva en Tablero 0–9, Campañas, Hallazgos, Bóveda (con Pase Temporal) y Sync (`DIRECTORY_ONLY`, notas/secretos bloqueados).
   - Regresión íntegra de toda la batería server, security y board/admin UI.
3. **En `UAT-10C`:**
   - `tests/renderer/popover-and-drafts-uat10.test.tsx`: exclusividad entre múltiples `InfoTip`, `Lanzar ▾`, `NotificationPopover` y `TopBar`; cierre por `Esc`, clic fuera y navegación de rutas; cierre por backdrop en los modales habilitados (protegido contra drag); no cierre de `PinLockScreen`; temporizadores independientes de `300_000 ms` verificados con `vi.useFakeTimers()`; exclusión Zero-Trust verificada por inspección del estado del store; `Limpiar formulario` y limpieza en logout.

### Compuertas Obligatorias de Cierre (Tras Cada Sub-Lote y en Cierre Final `UAT-10C`)
1. `npm run rebuild:node`
2. `npm run audit:quality` -> `AUDIT_RESULT=PASS`, `OVER_LIMIT_FILES=0`, `EMOJI_VIOLATIONS=0`, `PLACEHOLDER_VIOLATIONS=0`, `BOM_VIOLATIONS=0`, `CRLF_VIOLATIONS=0`.
3. `npm run check:deps` -> `0` violaciones arquitectónicas `dependency-cruiser`.
4. `npm run typecheck` y `npm run lint` -> código de salida `0`, cero clases `blue-*`.
5. `npm run format:check` -> formato Prettier validado.
6. `npm run test` -> 100 % de suites y pruebas Vitest en verde (ABI Node).
7. `npm run dist:pilot` y `npm run dist:commercial` -> compilación dual + restauración ABI Electron + `npm run smoke:desktop` (`SMOKE_BOOT_OK`, `SQLITE_ELECTRON_ABI=OK`).

---

## (f) Decisiones y Riesgos Confirmados

1. **Migración aditiva `003_worker_portfolio_scope.sql` frente a inmutabilidad de `001_init.sql` y `002_commercial_branding.sql`:**
   - Al verificar `001_init.sql` (`studio_settings` con `CHECK (id = 'default')` y columnas cerradas), agregar la columna `portfolio_scope` mediante `003_worker_portfolio_scope.sql` mantiene intactos los checksums SHA-256 de `001` y `002`, conserva `29` tablas y garantiza portabilidad transparente dentro de `.ccbak`. Se actualizan únicamente las 3 aserciones explícitas de versión `'002'` -> `'003'`.
2. **Conservación del principio Zero-Trust en secretos y caché offline:**
   - Cambiar la visibilidad por defecto de cartera a `ALL_CLIENTS` nunca autoriza revelación directa de contraseñas (`canViewSecretsDirect` permanece `false`, `secretScope` permanece `'NONE'`) ni caché offline completo (`FULL_READONLY` sigue prohibido por SQL CHECK en `001_init.sql` para `ACCOUNTANT_WORKER`).
3. **Preservación de archivos base de `CreateClientModal.tsx` y `clients.routes.ts` bajo límites de calidad:**
   - Extraer `superadmin-recovery-service.ts`, `recovery-wrap-store.ts`, `network-probe.ts`, `SuperadminRecoveryModal.tsx` (junto con `SuperadminRecoveryVerifyForm.tsx` y `SuperadminRecoveryResetForm.tsx`), `OnboardingConfirmModal.tsx`, `useBackdropClose.ts` y `ModalDraftFooter.tsx` asegura holgura amplia respecto a los límites `550` / `600`.
4. **Decisiones cerradas ejecutadas en `UAT-10A`:**
   - `003_worker_portfolio_scope.sql` queda reservada exclusivamente para `UAT-10B` (`001_init.sql` y `002_commercial_branding.sql` permanecen 100 % inmutables).
   - En `POST /api/v1/auth/recover-superadmin`, cuando `newPin` queda vacío se conserva el PIN anterior desbloqueado (`pin_failed_attempts = 0`, `pin_locked_until = NULL`).
   - `SuperadminRecoveryModal` y `OnboardingConfirmModal` operan independientes fuera de `OverlayOcclusionProvider`, cerrando con `Escape`.

---

## (g) Bitácora de Ejecución y Hallazgos

| Fecha / Sub-Lote | Estado | Detalle de Inspección o Ejecución |
| ---------------- | ------ | --------------------------------- |
| `2026-12-03` / Inspección Forense | `COMPLETADO` | Verificación base en `develop @ 7ce5527` (`59 / 59` suites, `199 / 199` pruebas). Auditoría completa de criptografía (`recovery-key.ts`, `onboarding-flows.ts`, `server/index.ts`), migraciones (`001_init.sql`, `002_commercial_branding.sql`, `migrator.ts`), rutas e IPCs (`auth-pairing.routes.ts`, `studio-users.routes.ts`, `onboarding-auth-ipc.ts`, `api-proxy-ipc.ts`), evaluación de cartera (`auth-middleware.ts`, `client-queries.ts`, `board-09-service.ts`, `campaign-queries.ts`, `findings-queries.ts`, `hierarchy.routes.ts`, `sync.routes.ts`, `temp-pass-service.ts`, `board-filters.ts`, `BoardFiltersBar.tsx`), `InfoTip.tsx`, matriz completa de modales y diálogos en `apps/desktop/src/renderer`, los 6 pasos de Onboarding y todas las suites RBAC/UI impactadas. Creación exclusiva de `PLAN-UAT-10`. |
| `UAT-10A` | `COMPLETADO` | Recuperación criptográfica in-place del Jefe (`POST /api/v1/auth/recover-superadmin`, `superadmin-recovery-service.ts`, `recovery-wrap-store.ts`, `auth-pairing.routes.ts` `512` líneas), sonda HTTPS `network:test-connection` (`network-probe.ts` con manejo `AggregateError` / `agent: false`), `LoginScreen` ágil (`localStorage` usuario, `.animate-shake`, `SuperadminRecoveryModal`), tarjeta guía + `Copiar usuario` en `UsersPermissionsPanel`, Bloque 4 completo (`RoleSelectStep`, `RestoreCcbakStep`, `ClientPairingSteps`, `ServerSetupSteps`, `OnboardingConfirmModal`, `RecoveryKeyCeremonyStep`, `OnboardingWizardCoordinator` con `break-words`), traducción limpia en `error-messages.ts`, corrección determinista de `nowProvider` en `workerStore` de `tests/security/offline-cache.test.ts` (`issuedAt` `2026-11-30` al superar el reloj real las 72 h) y pruebas (`superadmin-recovery-api.test.ts`, `login-recovery-ui.test.tsx` + adaptaciones en Onboarding/Hydration). |
| `UAT-10B` | `PENDIENTE` | Regla `ALL_CLIENTS` / `ASSIGNED_ONLY`, UI Admin/Tablero 0–9 y simulación E2E real PC Cliente ↔ PC Principal. |
| `UAT-10C` | `PENDIENTE` | `useActivePopoverStore`, `useBackdropClose`, `useModalDraftStore` (`300_000 ms`), matriz completa de modales y cierre DoD + empaquetado dual. |
