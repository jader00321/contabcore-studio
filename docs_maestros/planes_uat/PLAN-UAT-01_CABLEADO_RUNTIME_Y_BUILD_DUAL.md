# PLAN-UAT-01: Cableado Runtime Real, Persistencia, Excel y Build Dual

## (a) Metadatos y Estado Vivo

| Campo | Valor |
| --- | --- |
| Documento | `docs_maestros/planes_uat/PLAN-UAT-01_CABLEADO_RUNTIME_Y_BUILD_DUAL.md` |
| Alcance | Correccion E2E del cableado runtime en `ContabCore Studio.exe` (Electron + Main + Fastify + SQLite WAL + Renderer + Horneado Dual) |
| Linea Base Git | Rama `develop`, commit certificado `2ad5b5b` (`47 / 47` suites y `139 / 139` pruebas Vitest previas en verde) |
| Estado del Plan | `UAT-01A` COMPLETADO — PENDIENTE `UAT-01B` |
| `UAT-01A` | `COMPLETADO` — Nucleo Backend, Main Process Runtime, IPCs, Horneado Dual y Blindaje `.dpapi` |
| `UAT-01B` | `PLANIFICADO` — Capa Renderer Real, `LoginScreen`, Hidratacion SQLite y Guard de Marca Blanca |

### Limites Estrictos del Alcance

#### Incluido en `PLAN-UAT-01` (`UAT-01A` + `UAT-01B`)
1. **Runtime real en Main Process (`app.getPath('userData')`):** lectura/persistencia de `node-config.json`, apertura/cierre ordenado de SQLite WAL (`001_init.sql` + `002_commercial_branding.sql`), VMK protegida por DPAPI (`electron.safeStorage`), arranque y detencion limpia (`before-quit`) de `createEmbeddedServer` en `:4820` con manejo seguro de `EADDRINUSE` y reconocimiento de instalacion existente al reabrir el ejecutable (`LoginScreen` via `requiresLogin`).
2. **Proxy IPC TLS en Preload y Main Process (`api:request`):** canal autenticado unicamente desde RAM del Main Process con `createPinnedHttpsAgent` para eliminar fallos CORS/autofirmado desde `file://` y evitar exposicion del Bearer de sesion al Renderer (con excepcion controlada de `overrideToken` temporal para `TECH_SUPPORT` en `diagnostics-bridge.ts`).
3. **Endpoints Fastify y Bootstrap real:** implementacion de `GET /api/v1/server/status`, `GET /api/v1/pairing/devices`, `POST /api/v1/users/:id/unlock-pin`, `POST /api/v1/auth/verify-unlock` y extension de `POST /api/v1/studio/bootstrap` (`commercial_brand`, `brand_accent_hex`, cuenta `TECH_SUPPORT` con usuario obligatorio `'tech'`, llave de recuperacion criptografica de 256 bits y evento inicial en `audit_logs`).
4. **Ceremonia criptografica real de `Recovery Key` y blindaje `.dpapi`:** invocacion real de `generateRecoveryKey()` + `wrapVmkWithRecoveryKey()` + persistencia protegida con DPAPI (`keys/recovery_key.dpapi`), sin re-exponer nunca `.dpapi` tras el Onboarding inicial y bloqueando `*.dpapi` en empaquetado.
5. **Importador Excel real de extremo a extremo:** registro de `local-excel-ipc.ts` en Main, selector nativo `dialog.showOpenDialog`, inspeccion real de libros `.xlsx/.xls/.xlsm`, preservacion de `fileBase64` en `WizardWorkState` entre los Pasos 1–4 y aumento de `bodyLimit` Fastify a `40 * 1024 * 1024`.
6. **Multi-Portal blind login real:** canales `PORTAL_LAUNCH_BLIND` y `PORTAL_REINJECT_CREDENTIALS` conectados al controlador `PortalViewManager` + `executeBlindAutoLogin`.
7. **Hidratacion real en Renderer:** eliminacion de respuestas estaticas/simuladas en los 5 bridges cuando corre el entorno Electron real (manteniendo respaldo aislado para suites `jsdom`), hidratacion de Marca Blanca sin sobrescritura previa con `#1E40AF`, `TopBar` y modulos conectados a SQLite/Fastify real.
8. **Horneado Dual real (`dist:pilot` vs `dist:commercial`):** inyeccion en compilacion (`electron.vite.config.ts` `define`) de `CONTABCORE_LICENSE_MODE` y SPKI publico `Ed25519` del proveedor sin depender de variables de entorno en la PC final ni filtrar llaves privadas.

#### Excluido de `PLAN-UAT-01` (Reservado para `PLAN-UAT-02`..`05`)
- Rediseño visual global, menu nativo `File/Edit/View` o icono `.ico` del ejecutable.
- Propagacion CSS global extendida de `--cc-brand-primary` fuera de la hidratacion y conservacion del valor persistido.
- Correccion masiva de tildes/`n` en textos UI o mensajes historicos.
- Controles visuales nuevos: ojo animado en inputs de contrasena, limpieza reactiva de alertas al escribir, Drag & Drop visual adicional en importador, modal de creacion manual de clientes, traduccion de matriz de roles/permisos, formulario de edicion de usuarios, autodeteccion visual USB en UI, selector visual avanzado de Logo/Updates o rediseño de filtros en Auditoria.

---

## (b) Diagnostico Forense Completo (Commit `2ad5b5b`)

La ejecucion manual del binario empaquetado `release\win-unpacked\ContabCore Studio.exe` evidencio 5 fallos criticos de integracion en tiempo de ejecucion, cuya raiz fue verificada directamente sobre los archivos del repositorio:

### Fallo 1 — Desconexion Real entre Renderer, Main Process y Servidor Embebido (`:4820`)
- **Sintoma en produccion:** Tras completar el Onboarding como PC Principal, las vistas administrativas, TopBar y diagnosticos exhiben datos ficticios o vacios (`192.168.1.50`, `100.88.14.22`, `Equipos Conectados: 3`, `0 PCs` en TopBar, `0 usuarios`, marca blanca revertida a `#1E40AF` / `Estudio Contable Piloto Piura`, `0 asientos` en Auditoria y consola SQLite mostrando `0.0 KB`, `Schema v001`, ruta `contabcore.sqlite`).
- **Evidencia forense exacta:**
  1. `apps/desktop/src/main/index.ts` (`L1–L186`): contiene `buildInitialBootstrap()` como stub estatico en memoria (`downloadsRoot` fijo, sin leer configuracion ni arrancar `createEmbeddedServer`).
  2. `apps/desktop/src/preload/preload-app.ts` (`L1–L81`): solo expone 12 metodos en `window.contabCore`; carece de canal proxy REST autenticado (`apiRequest`) para cruzar hacia `:4820` evitando bloqueo CORS/certificado autofirmado desde origen `file://`.
  3. `apps/desktop/src/renderer/App.tsx` (`L71–L75`): monta `OnboardingWizardCoordinator` o `AppShellCoordinator` sin construir ni inyectar los 5 bridges conectados al runtime real.
  4. `apps/desktop/src/renderer/services/admin-bridge.ts` (`L60`, archivo `L1–L240`): retorna `serverStatus` estatico (`192.168.1.50`, `100.88.14.22`, `3`) y `DEFAULT_ADMIN_SETTINGS` en memoria sin ejecutar peticiones HTTP reales.
  5. `apps/desktop/src/renderer/services/diagnostics-bridge.ts` (`L1–L157`): cuando no recibe `baseUrl` explicita retorna valores mock (`0.0 KB`, `schemaVersion: '001'`, `'contabcore.sqlite'`, lista de auditoria vacia).
  6. `apps/desktop/src/renderer/features/admin/WhiteLabelSettingsForm.tsx` (`L30–L54`, `L137–L141`) y `apps/desktop/src/renderer/features/admin/BrandAccentSelector.tsx` (`L27–L31`): `WhiteLabelSettingsForm` inicializa `brandAccentHex: settings?.brandAccentHex ?? '#1E40AF'` y lo pasa a `BrandAccentSelector`, cuyo `useEffect` ejecuta `document.documentElement.style.setProperty('--cc-brand-primary', value.trim())` antes de hidratar desde SQLite, sobrescribiendo el acento guardado en Onboarding (`#047857`).
  7. `apps/desktop/src/server/routes/auth-pairing.routes.ts` (`L1–L373`) y `apps/desktop/src/server/routes/studio-users.routes.ts` (`L1–L320`): no existen las rutas `GET /api/v1/server/status`, `GET /api/v1/pairing/devices` ni `POST /api/v1/users/:id/unlock-pin`; adicionalmente `POST /api/v1/studio/bootstrap` no persiste `commercial_brand`, `brand_accent_hex`, evento de auditoria inicial ni crea el usuario `TECH_SUPPORT`.

### Fallo 2 — Generacion No Criptografica de `Recovery Key` en Onboarding
- **Sintoma en produccion:** La ceremonia mostro un patron repetitivo predecible (`YBNZ · 7JV8 · ...`) en lugar de entropia criptografica real de 256 bits persistida con proteccion DPAPI.
- **Evidencia forense exacta:**
  1. `apps/desktop/src/renderer/services/desktop-bridge.ts` (`L204–L209`): la funcion `genKey()` fabrica caracteres pseudoaleatorios deterministicos/repetitivos desde `Date.now()` en el Renderer.
  2. Nunca se invoca desde Main Process `generateRecoveryKey()` ni `wrapVmkWithRecoveryKey()` (`apps/desktop/src/server/crypto/recovery-key.ts`, `L1–L207`) ni `loadOrCreateVmk()` (`apps/desktop/src/main/security/dpapi-vmk-store.ts`, `L1–L215`).

### Fallo 3 — Importador Excel Inoperante en Electron Real
- **Sintoma en produccion:** Al seleccionar `datos_prueba_anonimizados\cartera_sintetica_dev.xlsx` en el modulo de importacion, el selector de archivos se cierra sin inspeccionar hojas ni avanzar de paso.
- **Evidencia forense exacta:**
  1. `apps/desktop/src/main/importer/local-excel-ipc.ts` (`L1–L123`): define `readLocalExcelSource` y `registerLocalExcelIpcHandlers` (`'importer:read-local-excel'`), pero carece de `dialog.showOpenDialog` para elegir archivo desde Electron y nunca se registra dentro de `apps/desktop/src/main/index.ts`.
  2. `apps/desktop/src/renderer/services/desktop-bridge.ts` (`L357–L370`): `selectAndInspectExcel` devuelve `{ status: 'CANCELLED' }` tanto cuando no recibe argumento (clic principal) como cuando recibe un archivo `.xlsx` preleido.
  3. `apps/desktop/src/renderer/features/importer/ImportWizardCoordinator.tsx` (`L122`), `apps/desktop/src/renderer/features/importer/importer-wizard-helpers.ts` (`L21, L35–L38, L69, L100–L120`) y `apps/desktop/src/server/index.ts` (`L146`): el coordinador requiere conservar `fileBase64` en `WizardWorkState` tras `IMPORTER_SELECT_AND_INSPECT`, pero Fastify tiene `bodyLimit: 32 * 1024 * 1024`, insuficiente para un archivo `.xlsx` cercano a 25 MiB codificado en Base64 (~33.3 MiB + JSON).

### Fallo 4 — Ausencia de Persistencia al Reiniciar y Ciclo de Vida del Servidor Embebido
- **Sintoma en produccion:** Cerrar y volver a abrir `ContabCore Studio.exe` reinicia el Onboarding desde cero porque no existe estado persistido del nodo ni control de arranque del servidor.
- **Evidencia forense exacta:**
  1. `apps/desktop/src/main/index.ts` (`L1–L186`): no persiste `node-config.json` ni SQLite WAL dentro de `app.getPath('userData')`, no arranca `createEmbeddedServer` ni registra hooks `before-quit` para detencion limpia y checkpoint WAL, ni captura colision de puerto `EADDRINUSE` en `:4820`.
  2. `apps/desktop/src/renderer/App.tsx` (`L71–L75`): carece de compuerta hacia `LoginScreen` cuando la instalacion ya esta configurada y no hay sesion autenticada activa.

### Fallo 5 — Falta de Horneado del Modo `COMMERCIAL_SIGNED` en `dist:commercial`
- **Sintoma en produccion:** En compilaciones previas `out/main/index.js` midio identicamente `188.05 kB` en `dist:pilot` y `dist:commercial`, demostrando que el modo comercial y la llave publica no quedaban compilados en el bundle del cliente final.
- **Evidencia forense exacta:**
  1. `apps/desktop/electron.vite.config.ts` (`L1–L79`): no declara bloque `define` de Vite para hornear `CONTABCORE_LICENSE_MODE` ni la llave publica SPKI `Ed25519` en `out/main/index.js`.
  2. `apps/desktop/src/server/licensing/provider-factory.ts` (`L1–L119`): depende en tiempo de ejecucion de `process.env.CONTABCORE_LICENSE_MODE`, cayendo por defecto a `'PILOT_OPEN'` en cualquier PC de cliente sin variables de entorno.
  3. `scripts/build-release.mjs` (`L1–L157`): pasaba `CONTABCORE_LICENSE_MODE` en el entorno de `smokeUnpacked`, enmascarando que el bundle compilado no conservaba el modo comercial horneado.

---

## (c) Decisiones Tecnicas Cerradas (`BLOQUE 1`)

1. **Clave publica `Ed25519` en `npm run dist:commercial`:**
   - **Prioridad 1:** Leer `CONTABCORE_VENDOR_PUBLIC_KEY_PATH` (ruta a PEM SPKI publico) o `CONTABCORE_VENDOR_PUBLIC_KEY_PEM` (contenido PEM inline).
   - **Compilacion local de verificacion (sin `--strict-vendor-key`):** Si ninguna variable esta definida, `scripts/build-release.mjs` genera en RAM un par `Ed25519` efimero, extrae unicamente la llave publica SPKI para inyectarla por Vite `define`, limpia/descarta de inmediato la llave privada sin tocar disco e imprime en consola el aviso explicito `COMMERCIAL_DEV_EPHEMERAL_SPKI=True`.
   - **Modo estricto comercial (`--strict-vendor-key`):** Falla cerrado (`exit code != 0`) si falta la clave publica oficial del proveedor. Queda prohibido almacenar llaves privadas en el repositorio o dentro de `release/`.
2. **Proceso anfitrion de Fastify (`ServerRuntimeHost` en Main Process):**
   - `createEmbeddedServer` corre dentro del Main Process para mantener sin friccion el contrato sincrono de `electron.safeStorage` (DPAPI) usado por `dpapi-license-anchors.ts` (`L1–L188`) y `backups.routes.ts` (`L1–L325`), garantizando ademas cierre deterministico en `before-quit`.
3. **Compuerta de Login al reabrir vs compatibilidad `jsdom`:**
   - Extender `BootstrapResponseSchema` (`packages/shared/src/contracts/ipc.ts`) con `requiresLogin?: boolean`.
   - El Main Process retorna `requiresLogin: true` cuando `isConfigured === true` y no existe sesion activa en RAM.
   - Los fixtures `jsdom` existentes omiten ese campo (`undefined` / `false`), preservando intactas las 47 suites previas (incluidas `tests/renderer/webcontents-zorder-guard.test.tsx` y `tests/renderer/notification-popover.test.tsx`).
4. **Nombre de usuario `TECH_SUPPORT` obligatorio:**
   - Debe ser exactamente **`'tech'`** (prohibido usar `'soporte_tecnico'`), manteniendo coincidencia 1:1 con `apps/desktop/src/renderer/features/diagnostics/TechSupportLoginGate.tsx` (`L19, L29, L58`), `tests/server/tech-console-whitelist.test.ts` y `tests/renderer/diagnostics-ui.test.tsx`.
5. **Bearer de sesion solo en Main Process (`api:request`):**
   - El token Bearer de sesion permanece exclusivamente en RAM de Main Process y es adjuntado por el proxy IPC sobre TLS pineado. Se conserva `overrideToken` opcional en `diagnostics-bridge.ts` unicamente para la sesion tecnica temporal de `TECH_SUPPORT`.
6. **Manejo de `EADDRINUSE` en puerto `:4820`:**
   - Capturar el error al enlazar `:4820` sin derribar Electron, exponer `serverState: 'ERROR'` junto al mensaje diagnostico en `BootstrapResponse` y ofrecer reintento de arranque en 1 clic desde la interfaz (`IPC_CHANNELS.SERVER_RETRY_START`).

---

## (d) Arquitectura y Flujo Runtime (`Main <-> TLS Proxy IPC <-> Fastify :4820 <-> SQLite WAL <-> Renderer`)

### Diagrama de Arquitectura y Seguridad IPC

```mermaid
flowchart LR
    Renderer["Renderer React (file:// - Sin tokens de sesion)"] -->|contextBridge| Preload["preload-app.ts (IPC tipado)"]
    Preload -->|"api:request / onboarding / auth / excel / portal"| MainIPC["Main Process (Modulos IPC)"]
    MainIPC -->|"Bearer en RAM + createPinnedHttpsAgent"| Fastify["ServerRuntimeHost (Fastify HTTPS :4820)"]
    MainIPC -->|"dialog + inspectExcelBuffer"| ExcelEngine["Local Excel Inspector (<= 25 MiB)"]
    MainIPC -->|"DPAPI + loadOrCreateVmk"| KeyStore["userData/keys (vmk.dpapi, recovery_key.dpapi)"]
    MainIPC -->|"PortalViewManager + blind-login"| Portals["WebContentsView Aislados"]
    Fastify -->|"WAL + Migraciones 001 + 002"| Sqlite["userData/data/contabcore.sqlite"]
    MainIPC <-->|"Lectura/Escritura atomica"| NodeCfg["userData/node-config.json"]
```

### Flujo de Arranque, Onboarding, Reinicio e Importador Excel

```mermaid
sequenceDiagram
    participant U as Usuario
    participant R as Renderer React
    participant M as Main Process (RAM + DPAPI)
    participant F as Fastify :4820 + SQLite WAL

    Note over M,F: Arranque de app.exe
    M->>M: Lee userData/node-config.json
    alt isConfigured == true y role == SERVER_MAIN
        M->>F: ServerRuntimeHost.start() en :4820 (captura EADDRINUSE)
        M-->>R: BootstrapResponse { isConfigured: true, requiresLogin: true, serverState }
        U->>R: Ingresa credenciales en LoginScreen
        R->>M: auth:login
        M->>F: POST /api/v1/auth/login (TLS Pinning)
        F-->>M: sessionToken Bearer
        M-->>R: Sesion autenticada (sin entregar token al DOM)
    else Primera ejecucion (!isConfigured)
        U->>R: Completa Wizard PC Principal (Estudio + SUPERADMIN + Clave Tech)
        R->>M: onboarding:complete-server
        M->>F: Inicia ServerRuntimeHost y carga VMK DPAPI
        M->>M: generateRecoveryKey() (256 bits) + wrapVmkWithRecoveryKey() -> keys/recovery_key.dpapi
        M->>F: POST /api/v1/studio/bootstrap (usuario 'tech' + marca blanca)
        F-->>M: sessionToken + confirmacion SQLite v002
        M->>M: Guarda userData/node-config.json y retiene sessionToken en RAM
        M-->>R: Entrega Recovery Key UNA UNICA VEZ para Ceremonia
    end

    Note over R,F: Flujo Excel Pasos 1-4 (fileBase64 preservado)
    U->>R: Selecciona .xlsx en Paso 1
    R->>M: importer:select-and-inspect
    M-->>R: { status: "INSPECTED", inspection, fileBase64 }
    R->>R: Mantiene fileBase64 en WizardWorkState
    R->>M: api:request POST /api/v1/importer/dry-run y /commit (bodyLimit 40 MiB)
    M->>F: Envia payload con Bearer + TLS Pinning
```

### Invariantes Arquitectonicas Criticas
1. **Reglas `dependency-cruiser.cjs`:** Renderer importa exclusivamente `@contabcore/shared` y tipos locales de `renderer/`; nunca importa `main/`, `server/`, `electron` ni modulos `node:*`. `preload/` importa solo `electron` y `@contabcore/shared`. `main/` hospeda `ServerRuntimeHost`, proxy TLS y DPAPI, comunicandose con `server/` mediante limites limpios y contratos compartidos.
2. **Blindaje estricto de `Recovery Key` y `*.dpapi` (`BLOQUE 2 #2`):**
   - `userData/keys/recovery_key.dpapi` (cifrado con `electron.safeStorage` / DPAPI) almacena la envoltura local tras `generateRecoveryKey()` y `wrapVmkWithRecoveryKey()`.
   - Despues de completarse la respuesta de la ceremonia inicial de Onboarding, **ningun** endpoint REST (`Fastify`) ni canal IPC (`Main -> Preload -> Renderer`) vuelve a leer, descifrar ni exponer `recovery_key.dpapi` ni ninguna llave en claro.
   - La representacion entregada en ceremonia mantiene bloques de 4 caracteres sin caracteres ambiguos derivados de los 256 bits reales, conservando la validacion de los ultimos 4 caracteres exigida por `tests/renderer/webcontents-zorder-guard.test.tsx`.
   - `*.dpapi` queda bloqueado en `.gitignore` (ya presente en linea `24`), en `electron-builder.yml` (`!**/*.dpapi`) y en `scripts/verify-build-hygiene.mjs` (`REQUIRED_PACKAGING_EXCLUSIONS`, `FORBIDDEN_EXTS` y deteccion de ruta).
3. **Preservacion de `fileBase64` en Importador Excel (`BLOQUE 2 #3`):**
   - `IMPORTER_SELECT_AND_INSPECT` retorna `{ status: 'INSPECTED', inspection, fileBase64 }` tanto por selector nativo `dialog.showOpenDialog` como por archivo preleido (`{ fileName, fileBase64 }`).
   - `ImportWizardCoordinator.tsx` (`L122`) llama `makeWizardWorkState(res.inspection, res.fileBase64)` (`importer-wizard-helpers.ts:21, 35-38, 69`), reteniendo `fileBase64` en `WizardWorkState` durante Pasos 2, 3 y 4.
   - `runImportDryRun` y `commitImportBatch` construyen su cuerpo mediante `buildImportRunPayload(w, tplId)` (`importer-wizard-helpers.ts:100-120`), enviando `fileBase64` via `api:request` contra Fastify cuyo `bodyLimit` (`server/index.ts:146`) se amplia de `32 * 1024 * 1024` a `40 * 1024 * 1024` (permitiendo 25 MiB binarios ~ 33.3 MiB Base64 + JSON).
4. **Cierre deterministico y persistencia WAL (`userData`):**
   - Directorios bajo `app.getPath('userData')`: `node-config.json`, `data/contabcore.sqlite` (`WAL` + migraciones `001` y `002`), `identity/`, `keys/`, `backups/`, `downloads/` (respaldo por defecto), `cache/`.
   - El evento `before-quit` invoca `PortalViewManager.disposeAll()` y `ServerRuntimeHost.stop()`, cerrando SQLite WAL limpiamente sin corrupcion de archivo.

---

## (e) Mapa Detallado de Archivos por Sub-Lote (`UAT-01A` y `UAT-01B`)

> Restriccion de calidad obligatoria (`scripts/audit-quality.mjs`): Coordinadores, `index.*` y `*.routes.ts` maximo **550** lineas; submodulos maximo **600** lineas; `OVER_LIMIT_FILES=0`. Los presupuestos definidos abajo mantienen un margen estricto inferior al umbral.

### Sub-Lote `UAT-01A` — Nucleo Backend, Main Process Runtime, IPCs y Horneado Dual

| Archivo | Accion | Presupuesto Lineas | Responsabilidad Exacta |
| --- | --- | --- | --- |
| `packages/shared/src/contracts/ipc.ts` | EDITAR | `195 -> 299` | Agregar canales `API_REQUEST`, `ONBOARDING_COMPLETE_SERVER`, `ONBOARDING_COMPLETE_CLIENT`, `AUTH_LOGIN`, `AUTH_LOGOUT`, `AUTH_UNLOCK_PIN`, `SERVER_RETRY_START`, `PORTAL_LAUNCH_BLIND`, `PORTAL_REINJECT_CREDENTIALS`, `IMPORTER_SELECT_AND_INSPECT`, `BACKUP_RESTORE_CCBAK`; extender `BootstrapResponseSchema` (`requiresLogin?: boolean`, `serverState`, `serverError`) y firma `ContabCoreBridgeApi` retrocompatible. |
| `packages/shared/src/contracts/api.ts` | EDITAR | `387 -> 445` | Schemas Zod y DTOs para `GET /api/v1/server/status`, `GET /api/v1/pairing/devices`, `POST /api/v1/users/:id/unlock-pin`, `POST /api/v1/auth/verify-unlock` y `BootstrapStudioRequestSchema`. |
| `apps/desktop/src/server/index.ts` | EDITAR | `392 -> 417` | Elevar `bodyLimit` (`L146`) de `32 * 1024 * 1024` a `40 * 1024 * 1024`, agregar `getLiveNetworkStatus`, persistencia DPAPI de `backupRecoveryKey` y cierre limpio WAL en `stop()`. |
| `apps/desktop/src/server/realtime/socket-hub.ts` | EDITAR | `257 -> 267` | Agregar `getConnectedDevicesCount()` para conteo en vivo de dispositivos conectados por WebSocket. |
| `apps/desktop/src/server/auth/auth-middleware.ts` | EDITAR | `320 -> 322` | Extender `ServerRuntimeContext` con `getLiveNetworkStatus`. |
| `apps/desktop/src/server/routes/network-status-helpers.ts` | CREAR | `85` | Lectura real de interfaces IPv4 LAN y deteccion de rango Tailscale (`100.64.0.0/10`) con `node:os`, manteniendo `auth-pairing.routes.ts` y `server/index.ts` sin duplicacion. |
| `apps/desktop/src/server/routes/auth-pairing.routes.ts` | EDITAR | `373 -> 489` | Endpoints reales `GET /api/v1/server/status`, `GET /api/v1/pairing/devices`, `POST /api/v1/auth/verify-unlock`. |
| `apps/desktop/src/server/routes/studio-users.routes.ts` | EDITAR | `320 -> 382` | Extender `POST /api/v1/studio/bootstrap` en su archivo real (`commercial_brand`, `brand_accent_hex`, usuario `'tech'`, evento inicial `audit_logs`), `pinLocked` en `GET /api/v1/users` y `POST /api/v1/users/:id/unlock-pin`. |
| `apps/desktop/src/main/security/dpapi-vmk-store.ts` | EDITAR | `215 -> 253` | Agregar `saveWrappedRecoveryKey` y `loadWrappedRecoveryKey` DPAPI para resguardar `recovery_key.dpapi`. |
| `apps/desktop/src/main/windows/portal-view-manager.ts` | EDITAR | `355 -> 374` | Agregar `getWebContentsForView()` y `disposeAll()` para cierre limpio al salir. |
| `apps/desktop/src/main/runtime/node-config-store.ts` | CREAR | `130` | Lectura/escritura atomica de `userData/node-config.json` (rol del nodo, puerto, host remoto, fingerprint TLS, ruta `downloadsRoot`). |
| `apps/desktop/src/main/runtime/server-lifecycle.ts` | CREAR | `267` | `ServerRuntimeHost` en Main Process: inicia `createEmbeddedServer` en `userData`, conecta `createElectronDpapiBackend`, captura `EADDRINUSE` (`serverState: 'ERROR'`) con reintento y ejecuta cierre ordenado WAL. |
| `apps/desktop/src/main/ipc/api-proxy-ipc.ts` | CREAR | `205` | Handler `api:request`: guarda `sessionToken` Bearer unicamente en RAM de Main, ejecuta HTTPS sobre `createPinnedHttpsAgent` y respeta `overrideToken` controlado para consola `TECH_SUPPORT`. |
| `apps/desktop/src/main/ipc/tofu-pairing-client.ts` | CREAR | `132` | Handshake TOFU verificando pin TLS hoja + firma Ed25519 e identidad cliente DPAPI. |
| `apps/desktop/src/main/ipc/onboarding-flows.ts` | CREAR | `228` | Orquestacion modular de bootstrap servidor (`generateRecoveryKey()` + wrap DPAPI + `'tech'`), pairing cliente y restauracion `.ccbak`. |
| `apps/desktop/src/main/ipc/onboarding-auth-ipc.ts` | CREAR | `237` | Handlers `onboarding:complete-server`, `onboarding:complete-client`, `auth:login`, `auth:logout`, `auth:unlock-pin`, `server:retry-start`, `backup:restore-ccbak`. |
| `apps/desktop/src/main/importer/local-excel-ipc.ts` | EDITAR | `123 -> 232` | Agregar `IMPORTER_SELECT_AND_INSPECT` con `dialog.showOpenDialog`, validacion `<= 25 MiB`, deteccion `.xls` OLE2 e inspeccion via Proxy TLS `/api/v1/importer/inspect`. |
| `apps/desktop/src/main/ipc/portal-ipc.ts` | EDITAR | `102 -> 318` | Agregar handlers `PORTAL_LAUNCH_BLIND`, `PORTAL_REINJECT_CREDENTIALS` y `buildPortalProxyCallbacks` conectados a `PortalViewManager` + `executeBlindAutoLogin`. |
| `apps/desktop/src/main/index.ts` | EDITAR | `186 -> 244` | Inicializacion real desde `node-config.json` + `ServerRuntimeHost`, humo limpio en `CONTABCORE_SMOKE_EXIT=1` (`SQLITE_ELECTRON_ABI=OK` + `LICENSE_MODE_ACTIVE`), `requiresLogin`, 4 modulos IPC y teardown `before-quit`. |
| `apps/desktop/src/preload/preload-app.ts` | EDITAR | `81 -> 142` | Exponer puente tipado completo en `window.contabCore` hacia Preload/Renderer sin filtrar secretos ni tokens de sesion. |
| `apps/desktop/electron.vite.config.ts` | EDITAR | `79 -> 96` | Inyectar mediante Vite `define` en `main` las constantes compiladas de modo de licencia y SPKI publico `Ed25519`. |
| `apps/desktop/src/server/licensing/provider-factory.ts` | EDITAR | `119 -> 152` | Precedencia: parametro explicito > constante horneada en build > `process.env` > `PILOT_OPEN`; fallo cerrado en `COMMERCIAL_SIGNED` sin SPKI publico valido. |
| `scripts/build-release.mjs` | EDITAR | `157 -> 259` | Soporte `--strict-vendor-key`, lectura `CONTABCORE_VENDOR_PUBLIC_KEY_PATH/PEM`, par `Ed25519` efimero solo en RAM con aviso `COMMERCIAL_DEV_EPHEMERAL_SPKI=True` y `smokeUnpacked` sin env vars externas. |
| `electron-builder.yml` | EDITAR | `47 -> 48` | Agregar exclusion `"!**/*.dpapi"` en `files` (`.gitignore` ya bloquea `*.dpapi` en linea `24`). |
| `scripts/verify-build-hygiene.mjs` | EDITAR | `248 -> 305` | Agregar `'!**/*.dpapi'` en `REQUIRED_PACKAGING_EXCLUSIONS`, `'.dpapi'` en `FORBIDDEN_EXTS` y bandera `--expected-license-mode` sobre `out/main/index.js`. |
| `tests/main/runtime-wiring-e2e.test.ts` | CREAR | `326` | Suite E2E real: bootstrap completo + `'tech'`, `Recovery Key` 256-bit DPAPI no re-expuesta, proxy IPC autenticado, Excel real, `/server/status`, `/pairing/devices`, reinicio `requiresLogin: true`, cierre WAL y `EADDRINUSE`. |
| `tests/build/package-hygiene.test.ts` | EDITAR | `235 -> 328` | Verificacion de horneado dual (`PILOT_OPEN` vs `COMMERCIAL_SIGNED` sin env vars), `--strict-vendor-key`, precedencia horneada sobre `process.env`, aviso efimero y bloqueo `*.dpapi`. |

### Sub-Lote `UAT-01B` — Capa Renderer Real, `LoginScreen` e Hidratacion desde SQLite

| Archivo | Accion | Presupuesto Lineas | Responsabilidad Exacta |
| --- | --- | --- | --- |
| `apps/desktop/src/renderer/services/bridge-transport.ts` | CREAR | `<= 160` | Capa de transporte unica: prioriza `window.contabCore.apiRequest` en Electron real y permite `fetch(baseUrl)` en pruebas unitarias `jsdom` (con `overrideToken` opcional exclusivo de `TECH_SUPPORT`). |
| `apps/desktop/src/renderer/services/desktop-bridge-fallbacks.ts` | CREAR | `<= 220` | Encapsular exclusivamente stubs de entorno `jsdom` sin `window.contabCore`, manteniendo `desktop-bridge.ts` limpio y compacto. |
| `apps/desktop/src/renderer/services/desktop-bridge.ts` | EDITAR | `395 -> <= 260` | Cablear todas las operaciones hacia IPC reales (`window.contabCore`); eliminar generacion ficticia `genKey()` en Electron real; delegar solo en tests `jsdom` hacia `desktop-bridge-fallbacks.ts`. |
| `apps/desktop/src/renderer/services/admin-bridge.ts` | EDITAR | `240 -> <= 280` | Consumir endpoints reales (`/server/status`, `/pairing/devices`, `/users`, `/users/:id/unlock-pin`, `/studio/settings`) via `bridge-transport.ts`, removiendo valores fijos (`192.168.1.50`, `3`) cuando hay runtime real. |
| `apps/desktop/src/renderer/services/operations-bridge.ts` | EDITAR | `167 -> <= 220` | Conectar tablero 0-9, campanas, pases, importador y clientes contra `/api/v1/...` via `bridge-transport.ts`. |
| `apps/desktop/src/renderer/services/hierarchy-bridge.ts` | EDITAR | `168 -> <= 220` | Conectar jerarquia operativa, asignaciones, notificaciones y boveda via `bridge-transport.ts`. |
| `apps/desktop/src/renderer/services/diagnostics-bridge.ts` | EDITAR | `157 -> <= 220` | Conectar consola SQLite, `audit_logs`, respaldos y login `'tech'` via `bridge-transport.ts` manteniendo `overrideToken` opcional de sesion tecnica temporal; quitar `0.0 KB` / `'001'` / `items: []` en runtime real. |
| `apps/desktop/src/renderer/features/auth/LoginScreen.tsx` | CREAR | `<= 200` | Compuerta visual de inicio de sesion cuando `bootstrap.isConfigured && requiresLogin`, con indicador/reintento ante `serverState === 'ERROR'` (`EADDRINUSE`). |
| `apps/desktop/src/renderer/hooks/useAuthSessionStore.ts` | EDITAR | `213 -> <= 260` | Soportar estado `requiresLogin`, flujo de `login` / `logout` sin almacenar tokens en Renderer cuando opera Main IPC y sincronizacion tras Onboarding. |
| `apps/desktop/src/renderer/hooks/useWorkspaceLoader.ts` | CREAR | `<= 160` | Hidratar desde SQLite al autenticar: `GET /api/v1/studio/settings` (Marca Blanca y `--cc-brand-primary`), licencia, conteo real de PCs y rol actual. |
| `apps/desktop/src/renderer/features/admin/WhiteLabelSettingsForm.tsx` | EDITAR | `181 -> <= 215` | Evitar aplicar o pre-inicializar `#1E40AF` sobre `--cc-brand-primary` mientras `settings === null`; esperar hidratacion real de `GET /api/v1/studio/settings` y preservar acento persistido en Onboarding (`#047857`). |
| `apps/desktop/src/renderer/features/admin/BrandAccentSelector.tsx` | EDITAR | `118 -> <= 130` | Proteger `useEffect` (`L27–L31`) para no escribir `--cc-brand-primary` con valor placeholder hasta confirmar estado hidratado. |
| `apps/desktop/src/renderer/App.tsx` | EDITAR | `78 -> <= 135` | Instanciar bridges conectados por `bridge-transport.ts`, orquestar `Onboarding` -> `LoginScreen` (`requiresLogin`) -> `AppShellCoordinator` inyectando los bridges reales. |
| `apps/desktop/src/renderer/features/shell/AppShellCoordinator.tsx` | EDITAR | `342 -> <= 380` | Propagar bridges reales a `TopBar`, modulos hijos, estado en vivo de PCs pareadas y accion de reintento `:4820` ante `EADDRINUSE`. |
| `apps/desktop/src/renderer/features/onboarding/OnboardingWizardCoordinator.tsx` | EDITAR | `224 -> <= 260` | Conectar paso de creacion PC Principal a `completeServerOnboarding`, propagar marca blanca e inicializar sesion autenticada en Main. |
| `apps/desktop/src/renderer/features/onboarding/RecoveryKeyCeremonyStep.tsx` | EDITAR | `142 -> <= 170` | Renderizar la `Recovery Key` real de 256 bits recibida una sola vez desde Main en bloques de 4 caracteres y validar los ultimos 4 caracteres compatible con `webcontents-zorder-guard.test.tsx`. |
| `apps/desktop/src/renderer/features/importer/ImportWizardCoordinator.tsx` | EDITAR | `413 -> <= 440` | Garantizar uso real de `selectAndInspectExcel` y preservacion continua de `fileBase64` en `WizardWorkState` (`L122`) durante Pasos 1–4 hasta `/dry-run` y `/commit`. |
| `apps/desktop/src/renderer/features/clients/ClientDrawer360Coordinator.tsx` | EDITAR | `314 -> <= 345` | Asegurar propagacion explicita del bridge real en pestañas de boveda, evidencias y bitacora sin respaldos vacios en Electron. |
| `tests/renderer/runtime-hydration-ui.test.tsx` | CREAR | `<= 280` | Verificar compuerta `LoginScreen` con `requiresLogin: true`, hidratacion real sin sobreescribir `#047857` con `#1E40AF` y preservacion de `fileBase64` en Importador. |

---

## (f) Diseno del Horneado Dual (`dist:pilot` vs `dist:commercial`)

| Aspecto | `npm run dist:pilot` | `npm run dist:commercial` (local) | `npm run dist:commercial -- --strict-vendor-key` |
| --- | --- | --- | --- |
| Objetivo | Piloto interno abierto | Verificacion comercial local en PC sin variables de entorno | Release oficial comercial para cliente final |
| Modo horneado (`define`) | `'PILOT_OPEN'` | `'COMMERCIAL_SIGNED'` | `'COMMERCIAL_SIGNED'` |
| Origen SPKI publico `Ed25519` | No requerido (`''`) | Priority 1 env (`PATH`/`PEM`); si falta, par efimero solo en RAM | Obligatorio via `CONTABCORE_VENDOR_PUBLIC_KEY_PATH` o `_PEM`; si falta, aborta (`exit != 0`) |
| Manejo de llave privada | Inexistente | Si es efimera: descartada/puesta a cero en RAM sin tocar disco | Jamas presente en maquina/build ni en repositorio |
| Log obligatorio en build | Modo piloto horneado | Imprime `COMMERCIAL_DEV_EPHEMERAL_SPKI=True` si usa clave efimera | Confirma huella SHA-256 del SPKI oficial del proveedor |
| Tamano/huella `out/main/index.js` | Diferente de `dist:commercial` | Contiene SPKI PEM embebido y guardas comerciales compiladas | Contiene SPKI oficial embebido, 0 secretos privados |
| Smoke sin env vars | Arranca en `PILOT_OPEN` | Arranca en `COMMERCIAL_SIGNED` con licencia/trial DPAPI real | Arranca en `COMMERCIAL_SIGNED` verificando firmas del proveedor |

### Mecanismo Tecnico Exacto
1. `scripts/build-release.mjs` resuelve el perfil (`--profile pilot` o `--profile commercial`) y la bandera `--strict-vendor-key`.
2. Para `commercial`, intenta leer en orden `CONTABCORE_VENDOR_PUBLIC_KEY_PATH` y luego `CONTABCORE_VENDOR_PUBLIC_KEY_PEM`, validando formato SPKI `Ed25519` via `node:crypto.createPublicKey`.
3. Si ambas variables faltan y NO se paso `--strict-vendor-key`, llama `crypto.generateKeyPairSync('ed25519')`, exporta unicamente `publicKey.export({ type: 'spki', format: 'pem' })`, sobrescribe/suelta la referencia de `privateKey` en RAM sin escribir ningun archivo y registra `COMMERCIAL_DEV_EPHEMERAL_SPKI=True`.
4. Propaga los valores sanitizados hacia `electron-vite build` mediante variables internas de compilacion consumidas exclusivamente por `apps/desktop/electron.vite.config.ts` dentro del objeto `define` de `main` (`__CONTABCORE_LICENSE_MODE__` y `__CONTABCORE_VENDOR_PUBLIC_KEY_PEM__`), produciendo un `out/main/index.js` compilado autonomo para la PC de destino.
5. `provider-factory.ts` lee las constantes horneadas antes de consultar `process.env`. En modo `COMMERCIAL_SIGNED` sin SPKI publico valido falla cerrado.
6. `electron-builder.yml` y `verify-build-hygiene.mjs` prohiben explicitamente `*.dpapi`, `*.key`, `*.pem`, `*.lic`, `*.sqlite*`, `.env*`, `issuer-ledger.jsonl` y tokens de llave privada dentro del paquete desempaquetado.

---

## (g) Plan de Pruebas y Compuertas DoD (Definition of Done)

### Verificaciones Obligatorias al Cierre de `UAT-01A`
1. `npm run audit:quality` -> `AUDIT_RESULT=PASS`, `OVER_LIMIT_FILES=0`, `PLACEHOLDER_VIOLATIONS=0`, `CRLF_VIOLATIONS=0`, `EMOJI_VIOLATIONS=0`.
2. `npm run check:deps` (`dependency-cruiser`) -> `0` violaciones de fronteras entre capas.
3. `npm run typecheck` -> `0` errores TypeScript en workspace.
4. `npx vitest run tests/main/runtime-wiring-e2e.test.ts tests/build/package-hygiene.test.ts tests/server/tech-console-whitelist.test.ts` -> 100 % verde.
5. `npx vitest run` -> totalidad de suites existentes y nuevas en verde (cero saltos ni degradaciones).

### Verificaciones Obligatorias al Cierre de `UAT-01B` y Empaquetado Dual
1. `npm run audit:quality` + `npm run check:deps` + `npm run typecheck` -> 100 % verde.
2. `npx vitest run` -> suite completa en verde (preservando las 47 suites originales + nuevas suites de `UAT-01A` y `UAT-01B`).
3. `npm run dist:pilot` -> genera artefacto funcional y verifica higiene (`0` residuos `.dpapi`, `.sqlite`, `.env`).
4. `npm run dist:commercial` -> imprime `COMMERCIAL_DEV_EPHEMERAL_SPKI=True` cuando corre sin clave externa, genera `out/main/index.js` distinto de `dist:pilot`, y pasa verificacion sin `CONTABCORE_LICENSE_MODE` en runtime; adicionalmente validar fallo cerrado con `--strict-vendor-key` sin clave.
5. **Validacion manual UAT en `release\win-unpacked\ContabCore Studio.exe`:**
   - Onboarding PC Principal persiste `userData/node-config.json` y SQLite `v002`; crea `SUPERADMIN` + usuario `'tech'`; entrega `Recovery Key` criptografica real de 256 bits no repetitiva.
   - `Administracion -> Red y Servidor`, `Usuarios y Roles`, `Marca Blanca` (color elegido conservado sin regresion a `#1E40AF`), `Auditoria Inmutable` y `Consola SQLite` muestran datos reales desde SQLite/Fastify.
   - Importador Excel abre dialogo nativo, inspecciona `cartera_sintetica_dev.xlsx` y ejecuta Pasos 1–4 conservando `fileBase64`.
   - Al cerrar y reabrir `.exe`, arranca en `LoginScreen` sin reiniciar Onboarding y mantiene todos los datos intactos.

---

## (h) Bitacora de Ejecucion y Hallazgos

| Fecha / Hora | Sub-Lote | Commit / Rama | Resultado | Hallazgos y Observaciones |
| --- | --- | --- | --- | --- |
| 2026-12-01 | `UAT-01A` | `develop` (post `2ad5b5b`) | `COMPLETADO` | Bootstrap extendido en `studio-users.routes.ts` (usuario `'tech'` + Marca Blanca + audit); Proxy TLS `api:request`, `ServerRuntimeHost`, Excel IPC via `/api/v1/importer/inspect`, Portal IPC, blindaje `*.dpapi` y horneado dual diferenciados (`out/main/index.js` piloto `723529 B` vs comercial `723771 B`, `--strict-vendor-key` exit `1`, smoke sin env vars `PILOT_OPEN` vs `COMMERCIAL_SIGNED`). |
| Pendiente | `UAT-01B` | `develop` | `PLANIFICADO` | Pendiente autorizacion e implementacion de capa Renderer real, `LoginScreen` e hidratacion. |
