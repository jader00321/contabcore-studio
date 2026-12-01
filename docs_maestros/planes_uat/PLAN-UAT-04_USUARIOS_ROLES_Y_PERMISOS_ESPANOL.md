# PLAN-UAT-04: Usuarios, Roles, Guía Interactiva de Permisos e Inspección/Edición en Español Contable

## (a) Metadatos y Estado Vivo

| Campo                 | Valor                                                                                                                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Documento             | `docs_maestros/planes_uat/PLAN-UAT-04_USUARIOS_ROLES_Y_PERMISOS_ESPANOL.md`                                                                                                                         |
| Alcance               | Rediseño integral de `Administración -> Usuarios y Roles`: selectores 100 % en español contable, guía interactiva de roles/secretos/offline con auto-ajuste Zero-Trust, alta con `PasswordInput` (contraseña y PIN rápido), búsqueda/filtros e inspección/edición completa con guardias de seguridad |
| Línea Base Git        | Rama `develop`, commit certificado `2a17b75` (`PLAN-UAT-01`, `PLAN-UAT-02` y `PLAN-UAT-03` cerrados al 100 %, `50 / 50` suites y `155 / 155` pruebas Vitest en verde)                              |
| Estado del Plan       | `100 % COMPLETADO — LISTO PARA PRUEBA MANUAL UAT`                                                                                                                                                   |
| División en Sub-Lotes | **2 sub-lotes atómicos (`UAT-04A` + `UAT-04B`)** con presupuesto estricto `OVER_LIMIT_FILES=0` y `0` violaciones `dependency-cruiser`                                                               |
| `UAT-04A`             | `COMPLETADO` (`b1301a3`) — Endurecimiento RBAC en `@contabcore/shared` (`roles-matrix.ts`, nuevo `role-guidance.ts`, contratos `api.ts`), rutas `studio-users.routes.ts` + `studio-users-helpers.ts`, `ui-labels.ts`, `admin-types.ts`, `admin-bridge.ts` y pruebas servidor/shared |
| `UAT-04B`             | `COMPLETADO` — `PasswordInput.tsx` (`minLength`), `UserPolicyControls.tsx`, `UserRoleGuidanceCard.tsx`, `UserCreateForm.tsx`, `UserInspectorEditModal.tsx` (bajo `OverlayOcclusionProvider`), `UsersPermissionsPanel.tsx`, `AdminCenterCoordinator.tsx` y pruebas UI |

### Justificación de División (`UAT-04A` vs `UAT-04B`)

1. **`UAT-04A` (Contratos, Matriz RBAC Zero-Trust, Backend Usuarios y Diccionario en Español):** concentra la fuente única de verdad en `@contabcore/shared` (catálogo descriptivo fiel a `ROLE_CAPABILITIES`, esquemas Zod compartidos para creación/edición, validación de combinaciones seguras), el endurecimiento de `POST /api/v1/users` y `PATCH /api/v1/users/:id` (edición de nombre, restablecimiento de contraseña/PIN, retorno de `hasPin`/`pinLockedUntil`, bloqueo al último `SUPERADMIN` y auto-desactivación/degradación, revocación de sesiones y asientos en `audit_logs`) y los adaptadores del renderer (`ui-labels.ts`, `admin-types.ts`, `admin-bridge.ts`). Se certifica primero con pruebas unitarias y Fastify antes de tocar componentes React.
2. **`UAT-04B` (Rediseño UI Usuarios, Guía Interactiva, Inspector/Editor Modal y Pruebas Renderer):** descompone `UsersPermissionsPanel.tsx` en módulos especializados (`UserCreateForm.tsx`, `UserRoleGuidanceCard.tsx`, `UserInspectorEditModal.tsx`) para mantener cada archivo muy por debajo del límite de `600` líneas (`OVER_LIMIT_FILES=0`), integra `PasswordInput.tsx` en alta y edición, aplica estilos de Marca Blanca (`bg-brand`, `border-brand`, `0` clases `blue-*`), protege modales con `OverlayOcclusionProvider` y valida la experiencia completa mediante `users-permissions-ui.test.tsx` y `admin-center-ui.test.tsx`.

### Límites Estrictos del Alcance

#### Incluido en `PLAN-UAT-04`

1. Traducción integral al español contable peruano (tildes y `ñ`, cero códigos técnicos visibles en selectores o listados) de Roles, Alcance de Secretos y Política sin Conexión manteniendo intactos los enums internos en TypeScript, API REST y SQLite.
2. Guía interactiva de Roles, Permisos y Restricciones derivada fielmente de `packages/shared/src/security/roles-matrix.ts` y rutas Fastify reales: ayuda contextual (`?`) por selector, Tarjeta Resumen Viva (`Puede hacer` / `Restringido`), modal comparativo completo y auto-ajuste seguro al cambiar Rol con bloqueo/advertencia explicada de combinaciones incompatibles.
3. Formulario de alta de usuario mejorado con `PasswordInput.tsx` (ojo animado) para Contraseña Inicial y PIN Rápido (`4–6` dígitos numéricos con contador en vivo), limpieza reactiva de alertas al editar y validación en vivo alineada con Zod.
4. Directorio e Inspección/Edición de usuarios existentes: buscador y filtros (nombre, usuario, rol, estado), ficha detallada en modal protegido por `OverlayOcclusionProvider`, desbloqueo de PIN, edición completa (nombre, rol, alcance, política offline, visibilidad directa, estado Activo/Desactivado), restablecimiento opcional de Contraseña o PIN Rápido, y guardias obligatorias (protección del último `SUPERADMIN` activo, bloqueo de auto-desactivación/auto-degradación, respeto a modo Contingencia OFFLINE `OFFLINE_READONLY` y registro en `audit_logs`).

#### Excluido de `PLAN-UAT-04` (Reservado para `PLAN-UAT-05` e Inmutabilidad)

- **PROHIBIDO modificar en `PLAN-UAT-04`:** Campañas y Semáforo, Centro Jerárquico (`datetime-local`, tarjeta vacía), Triple Respaldo (autodetección USB 1-clic, selector `.ccbak`), Marca Blanca (selector visual de Logo/carpeta), Actualizaciones y Portales, ni Auditoría/Consola SQLite (filtros en hora Perú y redundancia 8A/8B), los cuales quedan reservados para `PLAN-UAT-05`.
- **Inmutabilidad absoluta:** prohibido modificar `docs_maestros/01`..`07`, `001_init.sql`, `002_commercial_branding.sql` y `electron-builder.yml`.
- **Estándares de calidad:** español contable claro con tildes/`ñ`, `0` clases `blue-*` (usar utilidades `bg-brand`, `border-brand`, `text-brand`, `bg-brand-soft`), `OverlayOcclusionProvider` obligatorio en modales, `0` emojis, `OVER_LIMIT_FILES=0` (`<= 550` coordinadores/rutas/`index`, `<= 600` submódulos) y `0` violaciones `dependency-cruiser`.

---

## (b) Diagnóstico Forense Exacto

### Estado Actual en Disco (Archivos Auditados)

| Archivo y Línea Exacta | Causa Raíz Observada en Disco | Impacto Funcional / UX |
| --- | --- | --- |
| `packages/shared/src/security/roles-matrix.ts` (`L1-17, L46-137, L150-171`) | Define `ROLE_CAPABILITIES` y `isRolePolicyCombinationValid()`, pero carece de metadatos descriptivos en español para UX. Además `L150-171` permite combinar `canViewSecretsDirect: true` con `secretScope: 'NONE'` en `SUPERADMIN`/`OPERATIONAL_ADMIN` (contradicción operativa porque `canRevealSecretWithoutPass` en `L186-187` devuelve `false`), y permite `secretScope: 'SUPERVISED'` en `TRUSTED_REMOTE_ADMIN` aunque `ROLE_CAPABILITIES` solo contempla `ASSIGNED` o `GLOBAL`. | El frontend no tiene fuente única para explicar permisos/restricciones y la validación permite estados inconsistentes entre flag directo y alcance `NONE`. |
| `packages/shared/src/contracts/api.ts` (`L112-121`) | Exporta únicamente `AuthUserProfileSchema` (`id`, `username`, `fullName`, `role`, `canViewSecretsDirect`, `secretScope`, `offlineCachePolicy`), mientras que `CreateUserSchema` y `PatchUserSchema` viven aislados en `studio-users.routes.ts:31-48`. No existe DTO compartido para `hasPin`, `pinLocked`, `pinLockedUntil`, `pinFailedAttempts`, `isActive`, `createdAt`, `updatedAt`. | Duplicación de reglas entre backend y frontend e imposibilidad de validar edición/inspección desde un contrato único. |
| `apps/desktop/src/server/routes/studio-users.routes.ts` (`L31-48, L50-51, L61-78`) | `PatchUserSchema` (`L46-48`) omite `password` y `pin` (`CreateUserSchema.omit({ username: true, password: true, pin: true })`). `SAFE_USER_COLS` (`L50-51`) y `mapUser()` (`L61-78`) no devuelven `hasPin`, `pinLockedUntil` ni `pinFailedAttempts`. | Imposible restablecer contraseña o PIN de un usuario existente; la ficha de inspección no sabe si el usuario tiene PIN configurado ni hasta cuándo está bloqueado. |
| `apps/desktop/src/server/routes/studio-users.routes.ts` (`L287-361`) | `POST /api/v1/users` (`L287-327`) sí acepta `pin`, pero compara `username` con sensibilidad exacta (`WHERE username = ?` en `L302`) y no aplica `requireLicenseWriteAccess(ctx, reply)`. `PATCH /api/v1/users/:id` (`L329-361`) no impide desactivar ni degradar al último `SUPERADMIN` activo, no impide auto-desactivarse ni auto-degradarse (`actor.userId === id`), y al cambiar rol/permisos de otro usuario no revoca sesiones activas previas. | Riesgo crítico de dejar al estudio sin ningún `Jefe del Estudio` activo o de que un administrador se bloquee en caliente. |
| `apps/desktop/src/renderer/services/ui-labels.ts` (`L11-17, L96-99`) | Solo traduce `USER_ROLE_LABELS` (`SUPERADMIN`..`TECH_SUPPORT`). Faltan diccionarios y formateadores para `SECRET_SCOPES` (`NONE`, `ASSIGNED`, `SUPERVISED`, `GLOBAL`), `OFFLINE_CACHE_POLICIES` (`FULL_READONLY`, `DIRECTORY_ONLY`, `DISABLED`) y formato de fechas en hora Perú (`America/Lima`). | Los selectores y filas de usuarios muestran códigos crudos en inglés (`NONE`, `DIRECTORY_ONLY`, `FULL_READONLY`). |
| `apps/desktop/src/renderer/services/admin-types.ts` (`L38-61`) y `admin-bridge.ts` (`L114-138`) | `AdminUserRecord` (`L38-41`) omite `hasPin`, `pinLockedUntil`, `pinFailedAttempts`, `createdAt`, `updatedAt`; `UpdateAdminUserPolicyInput` (`L54-61`) omite `fullName`, `password`, `pin`, `clearPin`. En `admin-bridge.ts:117-122`, el fallback offline copia `...i` (incluyendo `password`/`pin` en memoria si se usa en test) sin mapear `hasPin`. | El puente de administración no soporta edición completa de perfil ni restablecimiento de credenciales. |
| `apps/desktop/src/renderer/components/PasswordInput.tsx` (`L4-25`) | Expone `maxLength`, `inputMode`, `pattern`, `testId` y `toggleTestId`, pero carece de prop opcional `minLength?: number`. | Al integrarlo en el formulario de creación/edición con validación mínima de 8 caracteres requiere `minLength` tipado además de validación reactiva en JS. |
| `apps/desktop/src/renderer/features/admin/UsersPermissionsPanel.tsx` (`L30-244`) | `L31-39` carece de `pin`; `L86` usa `<input type="password">` plano en lugar de `PasswordInput`; `L133-137` imprime `{opt}` crudo en inglés en los `<option>` de Rol, Alcance y Offline; `L207-208` muestra `secretScope` y `offlineCachePolicy` en inglés; no auto-ajusta políticas al cambiar Rol; no tiene botones `?`, guía de permisos ni tarjeta viva; no tiene búsqueda/filtros, ni modal de inspección/edición; solo ofrece un botón rápido `Directo: SÍ / NO` (`L212-220`) sin confirmar ni mostrar restricciones. | Un contador no comprende las opciones técnicas, puede elegir combinaciones inválidas y no puede inspeccionar, buscar, editar, desactivar ni restablecer contraseña/PIN de su equipo. |
| `apps/desktop/src/renderer/features/admin/AdminCenterCoordinator.tsx` (`L256-274`) | Monta `<UsersPermissionsPanel />` sin pasar `currentUserId={currentUser.id}`. | `UsersPermissionsPanel` no sabe qué fila corresponde a la sesión activa para aplicar las guardias visuales de cuenta propia. |

### Impacto Directo en Suites de Pruebas Existentes

| Archivo de Prueba y Línea Exacta | Comportamiento Actual Observado | Acción Requerida en `PLAN-UAT-04` |
| --- | --- | --- |
| `tests/renderer/admin-center-ui.test.tsx` (`L19-27, L104-110, L263-266, L334-335`) | `L263-266` abre `admin-tab-users` (rol inicial `ACCOUNTANT_WORKER`), hace clic directo en `admin-user-direct-secrets-checkbox` y exige `admin-user-policy-error` visible y `admin-user-create-submit` deshabilitado. `L334-335` verifica `admin-user-create-submit` deshabilitado en modo contingencia offline. | **Punto de decisión clave (ver Sección f):** si en `UAT-04B` se deshabilitan los controles prohibidos para `ACCOUNTANT_WORKER` (impidiendo marcar `admin-user-direct-secrets-checkbox`), `L264` no podrá alternar el checkbox; deberá actualizarse `L263-266` para verificar bloqueo preventivo en `Contador de Cartera` y validar `admin-user-policy-error` con una combinación incompatible editable (o mantener checkbox con advertencia). Conservar intactos `admin-tab-users`, `admin-user-create-submit` y `admin-user-unlock-pin-${id}`. |
| `tests/renderer/role-visibility-matrix.test.tsx` (`L53-62`) y `contingency-readonly.test.tsx` (`L46-54`) | Construyen perfiles `AuthUserProfile` con `makeProfile(...)` y validan visibilidad en Ficha 360 / Bóveda / Contingencia sin depender de `UsersPermissionsPanel`. | `0` rupturas; los cambios en `AdminUserRecord` serán retrocompatibles con `AuthUserProfile` y las pruebas deben seguir pasando sin alteraciones. |
| `tests/server/tech-console-whitelist.test.ts` (`L78-106`), `clients-rbac-api.test.ts` (`L113-144, L170-179`), `hierarchy-test-harness.ts` (`L154-170`), `operations-test-harness.ts` (`L132-148`), `license-feature-flags.test.ts` (`L84-111`) | Crean usuarios vía `POST /api/v1/users` con combinaciones válidas (`OPERATIONAL_ADMIN` + `SUPERVISED`, `TRUSTED_REMOTE_ADMIN` + `ASSIGNED`, `ACCOUNTANT_WORKER` + `NONE` + `DIRECTORY_ONLY`, `TECH_SUPPORT` + `NONE` + `DISABLED`) y esperan `400` en `ACCOUNTANT_WORKER` con `canViewSecretsDirect: true` (`clients-rbac-api.test.ts:170-179`). | `0` rupturas: todas esas combinaciones válidas y el caso inválido `400` se mantienen intactos. |
| `tests/server/importer-pilot-replica.test.ts` (`L244-268`) | Crea `TRUSTED_REMOTE_ADMIN` con `{ canViewSecretsDirect: false, secretScope: 'NONE', offlineCachePolicy: 'FULL_READONLY' }` esperando `201`. | **Restricción obligatoria:** preservar como válida la combinación `TRUSTED_REMOTE_ADMIN` con `canViewSecretsDirect: false` y `secretScope: 'NONE'`. |
| `tests/shared/roles-and-lima.test.ts` (`L17-39`) | Evalúa `isRolePolicyCombinationValid()` sobre `ACCOUNTANT_WORKER`, `TECH_SUPPORT` y `TRUSTED_REMOTE_ADMIN`. | Preservar 100 % las aserciones vigentes y agregar pruebas para los nuevos casos borde y el catálogo `role-guidance.ts`. |

---

## (c) Diseño Técnico y Matriz Real de Permisos en Español

### Flujo General de `PLAN-UAT-04` (`UAT-04A` + `UAT-04B`)

```mermaid
flowchart LR
    Shared["@contabcore/shared: roles-matrix + role-guidance + api.ts"] -->|"Contratos y reglas Zero-Trust"| Server["studio-users.routes.ts + studio-users-helpers.ts"]
    Shared -->|"Catalogo espanol y validacion en vivo"| UI["UsersPermissionsPanel -> UserCreateForm / UserInspectorEditModal"]
    UI -->|"acquireOcclusion / releaseOcclusion"| Occlusion["OverlayOcclusionProvider (oculta WebContentsView)"]
    UI -->|"PasswordInput (ojo animado)"| Creds["Contrasena Inicial y PIN Rapido 4-6 digitos"]
    UI -->|"AdminBridge (POST/PATCH /api/v1/users)"| Server
    Server -->|"Guardias ultimo SUPERADMIN, cuenta propia y licencia"| DB[("SQLite WAL: users + user_sessions + audit_logs")]
```

### 1. Matriz Real de los 5 Roles Oficiales (Derivada de `roles-matrix.ts` y Endpoints Fastify)

> Regla de diseño: ninguna capacidad mostrada en pantalla puede exceder lo que el backend aplica realmente en `roles-matrix.ts`, `role-navigation.ts` y `apps/desktop/src/server/routes/*.routes.ts`.

| Rol Interno (`UserRole`) | Etiqueta Oficial en Español (`ui-labels.ts`) | Descripción Práctica en el Estudio | Módulos Visibles (`role-navigation.ts`) | Qué Puede Hacer (`Puede hacer`) | En Qué Está Estricto / Restringido (`Restringido`) | Configuración Recomendada por Defecto |
| --- | --- | --- | --- | --- | --- | --- |
| `SUPERADMIN` | **Jefe del Estudio** | Titular o socio director con gobierno completo del estudio, seguridad, usuarios y respaldos. | Los 8 módulos (`Tablero 0-9`, `Multi-Sesión`, `Campañas y Semáforo`, `Centro Jerárquico`, `Importador Excel`, `Administración y Respaldos`, `Auditoría Inmutable`, `Mantenimiento Técnico` solo lectura). | - Acceso global a todos los contribuyentes y alta/edición/ciclo de vida completo.<br>- Gestionar usuarios, roles, Marca Blanca, licencia, equipos emparejados, USB, Google Drive, restauración `.ccbak`, actualizaciones y portales.<br>- Aprobar/revocar Pases Temporales, decidir hallazgos escalados y emitir Órdenes Directas.<br>- Verificar integridad SHA-256 de Auditoría y consultar estado SQLite. | - Borrado físico de contribuyentes prohibido (`canDeleteClientsPhysically: false`).<br>- No ejecuta mantenimiento técnico SQLite (`quick_check`/`vacuum`/exportación logs son exclusivos de Soporte Técnico).<br>- No solicita Pases Temporales (`canRequestTempPasses: false`).<br>- No puede desactivarse ni degradar su rol si es el último Jefe activo. | `canViewSecretsDirect: true`<br>`secretScope: 'GLOBAL'`<br>`offlineCachePolicy: 'FULL_READONLY'` |
| `OPERATIONAL_ADMIN` | **Contador Principal** | Coordinador contable con supervisión operativa de cartera, campañas, pases y triaje de hallazgos. | 7 módulos (`Tablero 0-9`, `Multi-Sesión`, `Campañas y Semáforo`, `Centro Jerárquico`, `Importador Excel`, `Administración` solo Red/Respaldo limitado, `Auditoría` operativa). | - Acceso operativo global a clientes, alta/edición, importación Excel y asignación masiva de carteras.<br>- Gestionar campañas, cronogramas SUNAT y aprobar o revocar Pases Temporales.<br>- Revisar/escalar hallazgos al Jefe y consultar Reportes Ejecutivos.<br>- Generar códigos de emparejamiento, desbloquear PIN bloqueado de usuarios y respaldar localmente/Drive solo desde la PC Principal (RN-14). | - No crea ni edita usuarios/roles, Marca Blanca, licencia, apagado de servidor ni revocación de equipos.<br>- No registra/revoca USB ni restaura respaldos `.ccbak`.<br>- No emite Órdenes Directas ni resuelve hallazgos escalados al Jefe.<br>- En Auditoría no ve revelaciones de claves ni eventos técnicos ni verifica cadena SHA-256.<br>- Sin acceso a Consola Técnica SQLite ni respaldo local fuera de PC Principal. | `canViewSecretsDirect: true`<br>`secretScope: 'SUPERVISED'`<br>`offlineCachePolicy: 'FULL_READONLY'` |
| `TRUSTED_REMOTE_ADMIN` | **Supervisor Remoto** | Supervisor o contador de confianza desde estación remota o cartera asignada sin facultades administrativas del estudio. | 4 módulos operativos (`Tablero 0-9`, `Multi-Sesión`, `Campañas y Semáforo`, `Centro Jerárquico`). | - Operar portales SUNAT/AFP (ingreso ciego y descargas) en su cartera asignada, o en la totalidad del estudio si su alcance es `GLOBAL`.<br>- Revelar y copiar claves (auto-limpieza 30 s) en su alcance si tiene habilitado `Ver claves sin Pase Temporal`, o solicitar Pases Temporales si no tiene acceso directo.<br>- Reportar hallazgos y cumplir Órdenes Directas asignadas.<br>- Trabajar con caché cifrada de consulta sin conexión si está habilitada. | - Sin acceso a Importador Excel, Administración/Respaldos, Auditoría Inmutable ni Mantenimiento Técnico.<br>- No crea/edita clientes, no cambia estados de ciclo de vida ni asigna carteras.<br>- No aprueba Pases Temporales, no hace triaje administrativo ni emite Órdenes Directas.<br>- Prohibido ejecutar respaldos locales, USB o Drive.<br>- Si ve claves directamente, solo admite alcance `ASSIGNED` o `GLOBAL` (nunca `SUPERVISED`). | `canViewSecretsDirect: true`<br>`secretScope: 'ASSIGNED'`<br>`offlineCachePolicy: 'FULL_READONLY'` |
| `ACCOUNTANT_WORKER` | **Contador de Cartera** | Especialista contable que declara y descarga constancias de su cartera asignada bajo regla Cero Confianza. | 4 módulos operativos filtrados a su cartera (`Tablero 0-9`, `Multi-Sesión`, `Campañas y Semáforo`, `Centro Jerárquico`). | - Consultar fichas, notas e historial únicamente de empresas asignadas a su usuario.<br>- Usar ingreso automático ciego (`Blind Auto-Login`) a portales y archivar constancias PDF.<br>- Solicitar Pases Temporales justificados cuando requiera ver una contraseña puntual (ocultamiento automático al vencer).<br>- Reportar hallazgos y cumplir Órdenes Directas asignadas. | - **PROHIBIDO** ver contraseñas sin Pase Temporal aprobado (`canViewSecretsDirect = false`, `secretScope = 'NONE'`).<br>- **PROHIBIDO** almacenar caché offline completa con notas o claves (`FULL_READONLY` bloqueado en BD).<br>- Sin acceso a empresas de otros contadores, creación/edición de clientes, asignación de carteras, importador Excel, administración, respaldos, auditoría ni consola técnica. | `canViewSecretsDirect: false`<br>`secretScope: 'NONE'`<br>`offlineCachePolicy: 'DIRECTORY_ONLY'` |
| `TECH_SUPPORT` | **Soporte Técnico** | Técnico autorizado exclusivamente para salud y mantenimiento seguro de la base de datos SQLite. | 1 módulo (`Mantenimiento Técnico`, autenticado con clave técnica). | - Consultar métricas de solo lectura de SQLite (`WAL`, tamaños, versión de esquema).<br>- Ejecutar únicamente 4 operaciones seguras de lista blanca (`quick_check`, `integrity_check`, `wal_checkpoint_truncate` y `vacuum` con respaldo preventivo obligatorio previo).<br>- Exportar logs sanitizados (RUC, DNI, correos, tokens y claves redactados). | - **Acceso CERO** a clientes, bóveda de claves, portales SUNAT, campañas, tablero, jerarquía, importador y auditoría de negocio (HTTP 403 automático).<br>- **PROHIBIDO** ver claves directas, solicitar Pases Temporales o usar modo sin conexión (`DISABLED` obligatorio).<br>- Prohibido ejecutar consultas SQL libres o restaurar respaldos `.ccbak`. | `canViewSecretsDirect: false`<br>`secretScope: 'NONE'`<br>`offlineCachePolicy: 'DISABLED'` |

### 2. Matriz Real de Alcance de Secretos (`SECRET_SCOPES` en Español Contable)

| Código Interno (`SecretScope`) | Etiqueta Oficial en Español (`ui-labels.ts`) | Explicación Práctica para el Contador | Roles Compatibles | Regla de Seguridad Asociada |
| --- | --- | --- | --- | --- |
| `NONE` | **Sin acceso directo (Solo ingreso ciego / Pase Temporal)** | El usuario nunca ve contraseñas por cuenta propia. Ingresa a portales con auto-login ciego y, si su rol lo permite, solicita Pase Temporal al Jefe o Contador Principal. | Obligatorio en `Contador de Cartera` y `Soporte Técnico`; válido en `Supervisor Remoto` y `Contador Principal` cuando `Ver claves sin Pase Temporal` está desactivado. | Si `Ver claves sin Pase Temporal` está marcado (`true`), el alcance no puede quedar en `NONE`. |
| `ASSIGNED` | **Solo clientes de su cartera asignada** | Permite revelar y copiar en memoria (limpieza automática a los 30 s) únicamente las credenciales de empresas asignadas activamente al usuario. | `Supervisor Remoto`, `Contador Principal`, `Jefe del Estudio`. Bloqueado en `Contador de Cartera` y `Soporte Técnico`. | Requiere `Ver claves sin Pase Temporal` activo para descifrado directo. |
| `SUPERVISED` | **Cartera supervisada del equipo (Estudio operativo)** | Pensado para el `Contador Principal`: habilita acceso directo a las credenciales de la operación contable supervisada. | `Contador Principal` (recomendado), `Jefe del Estudio`. Bloqueado en `Supervisor Remoto`, `Contador de Cartera` y `Soporte Técnico`. | Alineado con `auth-middleware.ts:308` y `sync.routes.ts:158`. |
| `GLOBAL` | **Estudio completo (Todas las empresas)** | Habilita acceso directo en memoria a las claves de la totalidad de contribuyentes del estudio (con registro obligatorio en Auditoría). En `Supervisor Remoto`, además abre visibilidad de cartera completa. | `Jefe del Estudio` (recomendado), `Contador Principal`, `Supervisor Remoto`. Prohibido en `Contador de Cartera` y `Soporte Técnico`. | Mayor nivel de exposición; recomendado solo para Gerencia o supervisión remota total aprobada. |

### 3. Matriz Real de Política sin Conexión (`OFFLINE_CACHE_POLICIES` en Español Contable)

| Código Interno (`OfflineCachePolicy`) | Etiqueta Oficial en Español (`ui-labels.ts`) | Qué Ocurre si se Corta Internet o la Red de la Oficina | Roles Compatibles | Regla de Seguridad / SQLite |
| --- | --- | --- | --- | --- |
| `FULL_READONLY` | **Caché completa cifrada (Solo lectura)** | Conserva en el equipo una copia cifrada (`AES-256-GCM` + DPAPI, vigencia configurable TTL) con directorio completo, notas operativas y, si tiene acceso directo a bóveda, las claves de su alcance para consulta de solo lectura. No permite crear ni modificar datos sin red. | `Jefe del Estudio`, `Contador Principal`, `Supervisor Remoto`. | **PROHIBIDO** en `Contador de Cartera` (`001_init.sql:89`) y `Soporte Técnico` (`001_init.sql:92`). |
| `DIRECTORY_ONLY` | **Solo directorio básico de clientes (Sin notas ni claves)** | Si cae la red, el usuario solo consulta datos básicos de identificación de su cartera asignada (RUC, Razón Social, Régimen, Estado, Teléfono), **sin** notas internas ni contraseñas almacenadas en su equipo. | `Contador de Cartera` (recomendado), `Supervisor Remoto`, `Contador Principal`, `Jefe del Estudio`. | Garantiza que nunca viajen contraseñas ni notas sensibles al caché local del equipo (`sync.routes.ts:65-99`). |
| `DISABLED` | **Sin acceso sin conexión (Solo en línea)** | No almacena datos locales para trabajo sin red (`403 OFFLINE_SYNC_FORBIDDEN`). Si se corta la conexión con la PC Principal, la sesión requiere restablecer red para operar. | Obligatorio en `Soporte Técnico`; opcional para cualquier otro rol (equipos compartidos o acceso exclusivo en oficina). | Máximo aislamiento ante pérdida o robo de laptop. |

### 4. Reglas Exactas de Validación y Auto-Ajuste en `roles-matrix.ts` + `role-guidance.ts`

1. **Ajuste en `isRolePolicyCombinationValid(role, canViewSecretsDirect, secretScope, offlineCachePolicy)` (`roles-matrix.ts`):**
   - `TECH_SUPPORT`: exige `!canViewSecretsDirect && secretScope === 'NONE' && offlineCachePolicy === 'DISABLED'`.
   - `ACCOUNTANT_WORKER`: exige `!canViewSecretsDirect && secretScope === 'NONE' && offlineCachePolicy !== 'FULL_READONLY'`.
   - Invariante transversal de coherencia: si `canViewSecretsDirect === true`, `secretScope` NO puede ser `'NONE'` (`if (canViewSecretsDirect && secretScope === 'NONE') return false`).
   - `TRUSTED_REMOTE_ADMIN`: no admite `secretScope === 'SUPERVISED'`; si `canViewSecretsDirect === true`, exige `secretScope === 'ASSIGNED' || secretScope === 'GLOBAL'` (mantiene válido `canViewSecretsDirect: false` con `secretScope: 'NONE'`, respetando `importer-pilot-replica.test.ts:262`).
2. **Auto-ajuste inteligente en UI (`role-guidance.ts` -> `getRecommendedPolicyForRole(role)` y `reconcilePolicyOnRoleChange(...)`):**
   - Al cambiar el selector `Rol`, se auto-aplican los valores recomendados seguros de la tabla de la Sección 1.
   - Si en Roles administrativos (`OPERATIONAL_ADMIN`, `TRUSTED_REMOTE_ADMIN`, `SUPERADMIN`) el Jefe desmarca `Ver claves sin Pase Temporal`, la UI sugiere/ajusta `secretScope = 'NONE'` (salvo que en `TRUSTED_REMOTE_ADMIN` desee mantener visibilidad global de cartera sin secretos); si vuelve a marcar `Ver claves sin Pase Temporal` estando en `NONE`, auto-asigna el alcance recomendado del rol (`SUPERVISED`, `ASSIGNED` o `GLOBAL`).
   - Los controles incompatibles con el rol elegido muestran explicación clara de Zero-Trust en español y bloquean/deshabilitan opciones prohibidas (ej. `FULL_READONLY` deshabilitado en `Contador de Cartera` con etiqueta `(Bloqueado para este rol)` y explicación debajo del campo).

### 5. Contratos Compartidos (`api.ts`) y Endurecimiento Backend (`studio-users.routes.ts` + `studio-users-helpers.ts`)

1. **`packages/shared/src/contracts/api.ts`:**
   - Exportar esquemas Zod únicos (DRY) reutilizados por servidor y frontend:
     - `CreateUserRequestSchema`: `username` (`trim().min(3).max(64)`, sin espacios internos `/^\S+$/`), `fullName` (`trim().min(2).max(120)`), `role`, `password` (`min(8).max(128)`), `pin` (`/^\d{4,6}$/` nullable/optional), `canViewSecretsDirect`, `secretScope`, `offlineCachePolicy`.
     - `UpdateUserRequestSchema`: `fullName?`, `role?`, `canViewSecretsDirect?`, `secretScope?`, `offlineCachePolicy?`, `isActive?`, `password?` (`min(8).max(128)`), `pin?` (`/^\d{4,6}$/` nullable/optional), `clearPin?: boolean`.
     - `AdminUserDtoSchema` / `AdminUserDto`: extiende `AuthUserProfileSchema` con `isActive`, `hasPin`, `pinLocked`, `pinLockedUntil` (`string | null`), `pinFailedAttempts` (`number`), `createdAt`, `updatedAt`.
2. **`apps/desktop/src/server/routes/studio-users.routes.ts` y `studio-users-helpers.ts`:**
   - **`GET /api/v1/users`:** proyecta `CASE WHEN pin_hash IS NOT NULL THEN 1 ELSE 0 END AS has_pin`, `pin_failed_attempts`, `pin_locked_until`, `created_at`, `updated_at` (jamás expone `password_hash` ni `pin_hash`).
   - **`POST /api/v1/users`:**
     - Verifica `gateAuth(['SUPERADMIN'])` + `requireLicenseWriteAccess(ctx, reply)`.
     - Verifica duplicidad de `username` insensible a mayúsculas (`LOWER(username) = LOWER(?)`) respondiendo `409` `{ error: 'USERNAME_EXISTS', message: 'Ya existe un usuario registrado con ese nombre de acceso.' }`.
     - Valida `isRolePolicyCombinationValid(...)` respondiendo `400` `{ error: 'INVALID_ROLE_POLICY', message: 'Combinación de rol, alcance de secretos y política sin conexión no permitida.' }`.
   - **`PATCH /api/v1/users/:id`:**
     - Verifica `gateAuth(['SUPERADMIN'])` + `requireLicenseWriteAccess(ctx, reply)`.
     - **Guardia de cuenta propia (`actor.userId === id`):**
       - Si `d.isActive === false` -> `409` `{ error: 'SELF_DEACTIVATION_FORBIDDEN', message: 'No puede desactivar su propia cuenta mientras mantiene la sesión activa.' }`.
       - Si `d.role !== undefined && d.role !== ex.role` -> `409` `{ error: 'SELF_ROLE_DOWNGRADE_FORBIDDEN', message: 'No puede cambiar o degradar su propio rol desde la sesión actual.' }`.
     - **Guardia de último `SUPERADMIN` activo:**
       - Si `ex.role === 'SUPERADMIN' && ex.is_active === 1` y la mutación intenta fijar `isActive === 0` o `role !== 'SUPERADMIN'`, cuenta `SELECT COUNT(*) AS cnt FROM users WHERE role = 'SUPERADMIN' AND is_active = 1`. Si `cnt <= 1` -> `409` `{ error: 'LAST_SUPERADMIN_PROTECTED', message: 'No se puede desactivar ni cambiar el rol del último Jefe del Estudio activo.' }`.
     - **Restablecimiento de Contraseña y PIN Rápido:**
       - Si `d.password` viene informado -> genera `await hashPassword(d.password)` antes de abrir la transacción SQLite.
       - Si `d.pin` viene informado -> genera `await hashPin(d.pin)` y reinicia automáticamente `pin_failed_attempts = 0, pin_locked_until = NULL`.
       - Si `d.clearPin === true` y no viene `d.pin` -> establece `pin_hash = NULL, pin_failed_attempts = 0, pin_locked_until = NULL`.
     - **Revocación de sesiones (`user_sessions`):**
       - Si `isActive === 0`, o si para otro usuario (`id !== actor.userId`) cambió `role` o se restableció `password`, revoca sus sesiones activas (`UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`); los ajustes de `secretScope`/`offlineCachePolicy` surten efecto inmediato vía lectura viva de `users` sin invalidar tokens vigentes.
     - **Auditoría inmutable (`audit_logs`):** registra `USER_UPDATED` con metadata segura (`previousRole`, `newRole`, `previousIsActive`, `newIsActive`, `fullNameChanged`, `policyChanged`, `passwordReset`, `pinReset`, `pinCleared`) sin secretos en claro.

### 6. Diseño UX de Componentes Renderer (`UsersPermissionsPanel`, Guía Interactiva y Modal Inspector/Editor)

1. **`UserRoleGuidanceCard.tsx` (Tarjeta Resumen Viva + Ayudas `?` + Modal Guía Completa):**
   - **Tarjeta Resumen Viva** dentro de Creación y Edición: recibe `(role, canViewSecretsDirect, secretScope, offlineCachePolicy)` y muestra en dos columnas claras:
     - **Puede hacer** (lista breve y directa derivada de `role-guidance.ts`).
     - **Restringido** (bloqueos reales del rol y de la política sin conexión/secretos).
   - **Botón `?` contextual** junto a las etiquetas `Rol en el Estudio`, `Alcance de Secretos` y `Política sin Conexión`: abre popover/panel desplegable inline explicando qué significa cada opción de ese campo sin perder el foco del formulario.
   - **Botón `Ver Guía Completa de Roles y Seguridad`** (`data-testid="admin-users-open-guide-btn"`): abre modal comparativo `UserRoleGuideModal` protegido con `OverlayOcclusionProvider` (`admin-users-role-guide`) con las 3 matrices en español (5 Roles, 4 Alcances de Secretos y 3 Políticas sin Conexión).
2. **`UserCreateForm.tsx`:**
   - Conserva los `data-testid` existentes (`admin-user-create-form`, `admin-user-username-input`, `admin-user-fullname-input`, `admin-user-password-input`, `admin-user-role-select`, `admin-user-scope-select`, `admin-user-offline-select`, `admin-user-direct-secrets-checkbox`, `admin-user-create-submit`, `admin-user-policy-error`).
   - Agrega `PasswordInput` (ojo animado) en **Contraseña Inicial** (`minLength={8}`, contador/indicador en vivo `"Mínimo 8 caracteres"`) y **PIN Rápido (Opcional, 4–6 dígitos)** (`data-testid="admin-user-pin-input"`, filtro estricto `/\D/g`, `inputMode="numeric"`, `maxLength={6}`, contador `{pin.length}/6 dígitos`).
   - Cualquier cambio en cualquier campo limpia automáticamente `actionError`.
   - Selectores 100 % en español usando `formatUserRoleLabel`, `formatSecretScopeLabel` y `formatOfflineCachePolicyLabel`.
3. **`UsersPermissionsPanel.tsx` (Listado + Búsqueda + Filtros):**
   - Barra superior de búsqueda (`data-testid="admin-users-search-input"`), filtro de Rol (`data-testid="admin-users-role-filter"`) y filtro de Estado (`data-testid="admin-users-status-filter"`).
   - Cada fila muestra nombre completo, `@username`, etiqueta `(Tú)` si corresponde al usuario conectado, badge de rol en español, badge de estado (`Activo` / `Desactivado`), estado de PIN (`PIN configurado`, `Sin PIN`, `PIN bloqueado`), resumen legible en español de Alcance de Secretos y Política sin Conexión, botón `Inspeccionar / Editar` (`data-testid="admin-user-inspect-btn-${u.id}"`) y botón `Desbloquear PIN` (`data-testid="admin-user-unlock-pin-${u.id}"` cuando `pinLocked`).
4. **`UserInspectorEditModal.tsx` (bajo `OverlayOcclusionProvider`):**
   - Protegido por `acquireOcclusion({ id: 'admin-user-inspector', reason: 'admin-user-inspector', closeOnEsc: true, onEscClose })`, montado solo cuando `occlusion.isOverlayReady('admin-user-inspector')`.
   - **Bloque Superior — Inspección de Cuenta:** rol en español, estado actual, estado de PIN (`Configurado` / `No configurado` / `Bloqueado hasta ...` + botón directo `Desbloquear PIN`), fechas de creación y última actualización en hora Perú (`America/Lima`), y resumen de capacidades/restricciones vigentes.
   - **Bloque Inferior — Edición y Restablecimiento de Credenciales:**
     - Editar Nombre Completo, Rol, Alcance de Secretos, Política sin Conexión, Ver claves sin Pase Temporal y Estado (`Activo` / `Desactivado`).
     - Sección desplegable opcional `"Restablecer Contraseña o PIN Rápido"` con `PasswordInput` animado para **Nueva Contraseña** + **Confirmar Nueva Contraseña** y **Nuevo PIN Rápido (4–6 dígitos)** (y opción `Quitar PIN rápido` si el usuario ya tiene PIN).
     - Guardias visuales activas en UI: deshabilita cambio de rol/desactivación con aviso explícito si el usuario es el último Jefe del Estudio activo o si es la cuenta propia en sesión, y bloquea mutaciones en modo Contingencia OFFLINE (`OFFLINE_READONLY_TOOLTIP`).

---

## (d) Mapa Exacto de Archivos a Crear/Modificar por Sub-Lote con Presupuesto de Líneas

> Regla obligatoria (`scripts/audit-quality.mjs`): coordinadores (`*Coordinator.*`, `index.*`, `*.routes.*`) máximo **550** líneas; submódulos máximo **600** líneas; `OVER_LIMIT_FILES=0`.

### Sub-Lote `UAT-04A` — Contratos, Matriz RBAC, Guía en Español, Backend Usuarios y Puentes

| Archivo | Acción | Líneas Reales | Responsabilidad Exacta |
| --- | --- | --- | --- |
| `packages/shared/src/security/roles-matrix.ts` | EDITADO | `217 -> 226` | Endurecer `isRolePolicyCombinationValid()` (impedir `canViewSecretsDirect && secretScope === 'NONE'` y `TRUSTED_REMOTE_ADMIN` + `SUPERVISED`, preservando `ACCOUNTANT_WORKER`, `TECH_SUPPORT` y `TRUSTED_REMOTE_ADMIN` sin acceso directo). |
| `packages/shared/src/security/role-guidance.ts` | CREADO | `236` | Catálogo puro derivado de `ROLE_CAPABILITIES` con descripciones en español contable por Rol (`capabilities`, `restrictions`, `modules`, `defaults`), Alcance de Secretos, Política sin Conexión y helpers `getRecommendedPolicyForRole`, `getDisabledPolicyOptionsForRole`, `buildLiveRoleGuidance`. |
| `packages/shared/src/contracts/api.ts` | EDITADO | `445 -> 510` | Exportar `CreateUserRequestSchema`, `UpdateUserRequestSchema` y `AdminUserDtoSchema` / `AdminUserDto` compartidos entre backend y renderer. |
| `packages/shared/src/index.ts` | EDITADO | `14 -> 15` | Re-exportar `./security/role-guidance`. |
| `packages/shared/package.json` | EDITADO | `25 -> 26` | Exponer subruta `./security/role-guidance`. |
| `apps/desktop/src/server/routes/studio-users-helpers.ts` | CREADO | `152` | Extraer `SAFE_USER_COLS`, `mapUser` (incluyendo `hasPin`, `pinLockedUntil`, `pinFailedAttempts`), `mapStudio`, `auditStudioEvent`, `requireUserLicenseWriteAccess` y validadores de último `SUPERADMIN` / cuenta propia para mantener `studio-users.routes.ts` muy por debajo de `550` líneas. |
| `apps/desktop/src/server/routes/studio-users.routes.ts` | EDITADO | `382 -> 416` | Usar esquemas compartidos de `api.ts` y `studio-users-helpers.ts`; añadir `requireUserLicenseWriteAccess` (permite alta inicial pre-activación y bloquea `EXPIRED_READONLY`/`CLOCK_ROLLBACK`), duplicidad case-insensitive en `username`, restablecimiento de `password`/`pin`/`clearPin`, guardia último `SUPERADMIN` / cuenta propia, revocación de sesiones al desactivar o cambiar rol/clave y metadata segura en `audit_logs`. |
| `apps/desktop/src/renderer/services/ui-labels.ts` | EDITADO | `152 -> 197` | Agregar `SECRET_SCOPE_LABELS`, `OFFLINE_CACHE_POLICY_LABELS`, `formatSecretScopeLabel()`, `formatOfflineCachePolicyLabel()` y `formatPeruDateTime()`. |
| `apps/desktop/src/renderer/services/admin-types.ts` | EDITADO | `200 -> 209` | Extender `AdminUserRecord` (`hasPin`, `pinLockedUntil`, `pinFailedAttempts`, `createdAt`, `updatedAt`) y `UpdateAdminUserPolicyInput` (`fullName`, `password`, `pin`, `clearPin`). |
| `apps/desktop/src/renderer/services/admin-bridge.ts` | EDITADO | `277 -> 297` | Actualizar fallback local de `createUser` / `updateUserPolicy` para calcular `hasPin`, `pinLocked: false`, `createdAt`, `updatedAt` sin retener secretos en claro. |
| `tests/shared/roles-and-lima.test.ts` | EDITADO | `118 -> 202` | Probar reglas endurecidas de `isRolePolicyCombinationValid()` y completitud de `role-guidance.ts` sobre los 5 roles, 4 alcances y 3 políticas offline. |
| `tests/server/studio-users-rbac-api.test.ts` | CREADO | `340` | Probar ciclo completo `GET`/`POST`/`PATCH`/`unlock-pin`: creación con PIN y sin PIN, `username` duplicado case-insensitive, edición de nombre/rol/alcance/offline, restablecimiento de contraseña y PIN + login posterior, desbloqueo de PIN, revocación de sesiones al desactivar/cambiar rol, protección de último `SUPERADMIN` y cuenta propia, `requireLicenseWriteAccess` (`402`), RBAC `403` y `audit_logs`. |

### Sub-Lote `UAT-04B` — Rediseño UI Usuarios, Guía Interactiva, Ficha Inspección/Edición y Pruebas UI

| Archivo | Acción | Líneas Reales | Responsabilidad Exacta |
| --- | --- | --- | --- |
| `apps/desktop/src/renderer/components/PasswordInput.tsx` | EDITADO | `104 -> 107` | Agregar prop opcional `minLength?: number` manteniendo compatibilidad completa con Onboarding, Login, PinLock y TechSupport. |
| `apps/desktop/src/renderer/features/admin/UserPolicyControls.tsx` | CREADO | `289` | Extraer selectores reutilizables de política en español contable (`UserPolicyControls`) y sección desplegable de restablecimiento de contraseña/PIN (`UserCredentialsResetPanel`). |
| `apps/desktop/src/renderer/features/admin/UserRoleGuidanceCard.tsx` | CREADO | `272` | Renderizar Tarjeta Resumen Viva (`Puede hacer` / `Restringido`), ayudas contextuales `?` (`FieldHelpPopover`) y modal `UserRoleGuideModal` protegido por `OverlayOcclusionProvider`. |
| `apps/desktop/src/renderer/features/admin/UserCreateForm.tsx` | CREADO | `276` | Formulario de alta con selectores en español, auto-ajuste seguro al cambiar rol, bloqueo/advertencia explicada de opciones incompatibles, `PasswordInput` en Contraseña Inicial + PIN Rápido (`0-9`, `X/6`) y limpieza reactiva de errores. |
| `apps/desktop/src/renderer/features/admin/UserInspectorEditModal.tsx` | CREADO | `312` | Modal protegido por `OverlayOcclusionProvider` (`admin-user-inspector`): inspección completa en español + edición de nombre/rol/alcance/offline/estado, restablecimiento opcional de Contraseña (doble confirmación) y PIN Rápido (`PasswordInput` / `Quitar PIN rápido`), desbloqueo de PIN, guardias último Jefe y cuenta propia y guardia Contingencia OFFLINE. |
| `apps/desktop/src/renderer/features/admin/UsersPermissionsPanel.tsx` | EDITADO | `244 -> 287` | Orquestar `UserCreateForm`, búsqueda y filtros por rol/estado, listado en español contable, botón `Inspeccionar / Editar`, botón `Desbloquear PIN` y montaje controlado de `UserInspectorEditModal` y `UserRoleGuideModal` vía `OverlayOcclusionProvider`. |
| `apps/desktop/src/renderer/features/admin/AdminCenterCoordinator.tsx` | EDITADO | `340 -> 347` | Pasar `currentUserId={currentUser.id}` a `UsersPermissionsPanel` y mantener sincronizado el estado de usuarios tras edición y desbloqueo de PIN. |
| `tests/renderer/admin-center-ui.test.tsx` | EDITADO | `341 -> 346` | Ajustar verificación de política inválida (`L263-266`) acorde a la decisión aprobada en `(f)`, verificando bloqueo preventivo en `Contador de Cartera` y error de combinación incompatible sin romper ninguna aserción de los 5 sub-tabs ni de Contingencia OFFLINE. |
| `tests/renderer/users-permissions-ui.test.tsx` | CREADO | `365` | Suite dedicada UI: etiquetas 100 % en español (`0` códigos técnicos visibles en selectores/listado), auto-ajuste al cambiar Rol, ayuda `?` + modal guía con oclusión Z-order, Tarjeta Resumen Viva, `PasswordInput` (ojo animado) en Contraseña y PIN Rápido, búsqueda/filtros, apertura/cierre `Esc` de `UserInspectorEditModal` con `OverlayOcclusionProvider`, edición + restablecimiento de clave/PIN, guardias de último Jefe y cuenta propia y bloqueo Contingencia OFFLINE. |

---

## (e) Plan de Pruebas y Compuertas DoD

### Compuerta Intermedia (`UAT-04A`)

1. `npm run audit:quality` -> `AUDIT_RESULT=PASS`, `OVER_LIMIT_FILES=0`, `BOM_VIOLATIONS=0`, `CRLF_VIOLATIONS=0`, `PLACEHOLDER_VIOLATIONS=0`, `EMOJI_VIOLATIONS=0`.
2. `npm run check:deps` + `npm run typecheck` + `npm run lint` -> `0` errores.
3. `npx vitest run tests/shared/roles-and-lima.test.ts tests/server/studio-users-rbac-api.test.ts tests/server/clients-rbac-api.test.ts tests/server/tech-console-whitelist.test.ts tests/server/importer-pilot-replica.test.ts` -> 100 % verde, certificando:
   - Creación y edición completa de usuarios en `/api/v1/users` (incluyendo `fullName`, `password`, `pin`, `clearPin`, `isActive`, `role`, `secretScope`, `offlineCachePolicy`).
   - Exposición segura de `hasPin`, `pinLocked`, `pinLockedUntil`, `createdAt`, `updatedAt` sin fugas de hashes.
   - Protección efectiva contra eliminación/degradación del último `SUPERADMIN` activo y auto-desactivación/degradación de la sesión actual.
   - Revocación inmediata de sesiones al desactivar o cambiar permisos/contraseña de otro usuario y registro completo en `audit_logs`.

### Compuerta Final (`UAT-04B` y Cierre de `PLAN-UAT-04`)

1. `npm run audit:quality` + `npm run check:deps` + `npm run typecheck` + `npm run lint` + `npm run format:check` -> 100 % verde (`0` clases `blue-*`, `0` emojis, `0` sobre-límites).
2. `npx vitest run` -> totalidad de suites (`52 / 52` estimadas con las 2 suites nuevas) en verde sin aserciones relajadas ni pruebas omitidas.
3. `npm run dist:pilot` (si se genera instalador para UAT) -> empaquetado limpio con `verify:hygiene` y smoke `CONTABCORE_SMOKE_EXIT=1`.
4. **Checklist Manual Obligatorio en `Administración -> Usuarios y Roles`:**
   - Verificar que los 3 selectores (`Rol`, `Alcance de Secretos`, `Política sin Conexión`) y el listado muestren únicamente español contable natural (`Jefe del Estudio`, `Contador Principal`, `Supervisor Remoto`, `Contador de Cartera`, `Soporte Técnico`), sin términos en inglés como `NONE` o `DIRECTORY_ONLY`.
   - Probar el cambio entre los 5 roles y verificar que se auto-seleccionen los valores seguros, se actualice la Tarjeta Viva (`Puede hacer` / `Restringido`), funcionen los botones `?` y el modal `Ver Guía Completa de Roles y Seguridad` (incluso con un portal abierto de fondo en Multi-Sesión para verificar oclusión Z-order).
   - Crear un `Contador de Cartera` usando el botón de ojo animado tanto en Contraseña Inicial como en PIN Rápido (4–6 dígitos) y comprobar inicio de sesión con ese usuario y PIN.
   - Buscar/filtrar en la lista, abrir `Inspeccionar / Editar` sobre un trabajador creado, editar su nombre/rol/política, restablecer su PIN o contraseña, desactivarlo/reactivarlo y confirmar las guardias que impiden desactivar o degradar al último `Jefe del Estudio` o a la cuenta propia conectada.

---

## (f) Decisiones Cerradas y Riesgos Gestionados

1. **Bloqueo preventivo vs advertencia en controles prohibidos por rol + impacto en `tests/renderer/admin-center-ui.test.tsx:263-266`:**
   - **Estado:** **CERRADO / EJECUTADO en `UAT-04B`** — deshabilitadas preventivamente en UI las opciones y checks estrictamente prohibidos para `Contador de Cartera` y `Soporte Técnico` con explicación clara de seguridad, y actualizado `admin-center-ui.test.tsx:263-266` para certificar tanto el bloqueo preventivo como `admin-user-policy-error` al configurar una combinación incompatible editable.
2. **Guardia de licencia (`requireLicenseWriteAccess`) en `POST /api/v1/users` y `PATCH /api/v1/users/:id`:**
   - **Estado:** **CERRADO / EJECUTADO en `UAT-04A`** — `requireLicenseWriteAccess(ctx, reply)` aplicado en creación y edición (`402 LICENSE_EXPIRED_READONLY` / `403 LICENSE_CLOCK_TAMPER`), manteniendo `POST /api/v1/users/:id/unlock-pin` operativo ante emergencias y sin bloquear por `maxActiveUsers`.
3. **Flujo de restablecimiento de Contraseña/PIN y opción `Quitar PIN rápido` en edición:**
   - **Estado:** **CERRADO / EJECUTADO en `UAT-04A` (backend/contratos) + `UAT-04B` (UI)** — backend y contratos soportan `password`, `pin` y `clearPin`; `UserInspectorEditModal.tsx` + `UserCredentialsResetPanel` exigen doble confirmación de contraseña y ofrecen `Quitar PIN rápido` cuando `hasPin === true`.
4. **Cierre de huecos lógicos en `isRolePolicyCombinationValid()` (`roles-matrix.ts`):**
   - **Estado:** **CERRADO / EJECUTADO en `UAT-04A`** — rechaza `canViewSecretsDirect === true && secretScope === 'NONE'` y `TRUSTED_REMOTE_ADMIN` con `secretScope === 'SUPERVISED'`, preservando `TRUSTED_REMOTE_ADMIN` con `canViewSecretsDirect: false` + `secretScope: 'NONE'` (`importer-pilot-replica.test.ts:262`).
5. **Presentación de la Guía de Roles (Tarjeta Viva + `?` + Modal Comparativo):**
   - **Estado:** **CERRADO / EJECUTADO en `UAT-04B`** — botones `?` contextuales + Tarjeta Resumen Viva permanente + Modal Comparativo protegido con `OverlayOcclusionProvider`.

---

## (g) Bitácora de Ejecución y Hallazgos

| Fecha / Hora | Sub-Lote | Commit / Rama | Resultado | Hallazgos y Observaciones |
| --- | --- | --- | --- | --- |
| 2026-12-01 | Planificación Forense `PLAN-UAT-04` | `develop` (`2a17b75`) | `COMPLETADO` | Inspección de solo lectura completada sobre `roles-matrix.ts`, `api.ts`, `ipc.ts`, `studio-users.routes.ts`, `auth-middleware.ts`, `sync.routes.ts`, `vault-base.routes.ts`, `passes.routes.ts`, `clients.routes.ts`, `hierarchy.routes.ts`, `diagnostics.routes.ts`, `UsersPermissionsPanel.tsx`, `AdminCenterCoordinator.tsx`, `admin-bridge.ts`, `admin-types.ts`, `ui-labels.ts`, `PasswordInput.tsx`, `OverlayOcclusionProvider.tsx` y 6 suites de pruebas. Hallazgos críticos documentados: `PatchUserSchema` (`studio-users.routes.ts:46-48`) omite `password` y `pin`; `mapUser()` (`L61-78`) no expone `hasPin`; `PATCH /api/v1/users/:id` carece de protección contra desactivación/degradación del último `SUPERADMIN` y de la cuenta propia; `UsersPermissionsPanel.tsx` muestra enums crudos en inglés, usa `<input type="password">` plano sin `PasswordInput` ni PIN rápido, y carece de guía interactiva, búsqueda/filtros e inspector/editor modal; `admin-center-ui.test.tsx:263-266` interactúa con `admin-user-direct-secrets-checkbox` sobre `ACCOUNTANT_WORKER`; `importer-pilot-replica.test.ts:262` usa `TRUSTED_REMOTE_ADMIN` con `canViewSecretsDirect: false` + `secretScope: 'NONE'`; y `scripts/audit-quality.mjs:54-61` bloquea la palabra aislada en español equivalente a inglés (`t-o-d-o`, case-insensitive), por lo que en textos y etiquetas UI (`ui-labels.ts` / `role-guidance.ts`) se empleará `"Estudio completo (Todas las empresas)"` o `"totalidad"`. |
| 2026-12-01 | `UAT-04A` | `develop` (`b1301a3`) | `COMPLETADO` | Implementado endurecimiento de `isRolePolicyCombinationValid()` en `roles-matrix.ts`, catálogo `role-guidance.ts` en español contable sin jerga técnica y re-exportado en `index.ts`/`package.json`, esquemas compartidos `CreateUserRequestSchema`/`UpdateUserRequestSchema`/`AdminUserDtoSchema` en `api.ts`, helpers y rutas `studio-users-helpers.ts`/`studio-users.routes.ts` (duplicidad case-insensitive, `hasPin`/`pinLockedUntil`/`pinFailedAttempts`, restablecimiento de `password`/`pin`/`clearPin`, guardias `SELF_DEACTIVATION_FORBIDDEN`/`SELF_ROLE_DOWNGRADE_FORBIDDEN`/`LAST_SUPERADMIN_PROTECTED`, `requireLicenseWriteAccess`, revocación de sesiones y `audit_logs` sin secretos), diccionarios en `ui-labels.ts` (`formatPeruDateTime`), adaptadores `admin-types.ts`/`admin-bridge.ts` y pruebas en `roles-and-lima.test.ts` + `studio-users-rbac-api.test.ts`. |
| 2026-12-01 | `UAT-04B` | `develop` (post-`b1301a3`) | `COMPLETADO` | Rediseño completo de `Administración -> Usuarios y Roles` en español contable (`0` códigos internos visibles, `REMAINING_BLUE_CLASSES=0`): `PasswordInput.tsx` ampliado con `minLength`, extracción DRY `UserPolicyControls.tsx`, guía interactiva `UserRoleGuidanceCard.tsx` (`FieldHelpPopover` `?`, Tarjeta Resumen Viva y modal comparativo), `UserCreateForm.tsx`, modal `UserInspectorEditModal.tsx` bajo `OverlayOcclusionProvider`, `UsersPermissionsPanel.tsx` con buscador/filtros y sincronización en `AdminCenterCoordinator.tsx`. Hallazgo clave 1: `tests/security/passes-and-rbac.test.ts:305-314` modifica `secretScope: 'GLOBAL'` vía `PATCH /api/v1/users/:id` y reutiliza de inmediato el token Bearer del supervisor remoto esperando `200`; por ello se mantiene `shouldRevokeSessions` sin `policyChanged` (los cambios de alcance/offline aplican de forma instantánea en cada petición vía `SESSION_LOOKUP_SQL` en `auth-middleware.ts`). Hallazgo clave 2: el contexto `OverlayOcclusionProvider` reconstruye su objeto cuando cambia `confirmedIds`, por lo que la limpieza al desmontar en `UsersPermissionsPanel.tsx` debe usar `useRef` con dependencia `[]` para evitar liberar prematuramente la oclusión al montarse el modal. |
