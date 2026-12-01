# 07. Plan Maestro Vivo de Implementación por Fases (`F0` a `F4`) — ContabCore Studio

## 1. Metadatos del Plan Maestro Vivo y Línea Base Documental

| Campo | Valor de Especificación |
| :--- | :--- |
| **Proyecto** | **ContabCore Studio** — Plataforma de Escritorio Empresarial Local-First para Estudios Contables Peruanos (`$0/mes`) |
| **Código de Documento** | `DOC-07` (`07_PLAN_MAESTRO_IMPLEMENTACION_FASES.md`) |
| **Versión Viva Actual** | `v1.21` *(se incrementará a `v1.22`, `v1.23`, ... al cierre verificado de cada sub-lote atómico)* |
| **Fecha de Emisión** | `2026-11-28` *(última actualización: `2026-11-30`)* |
| **Estado del Plan** | `19 / 24` sub-lotes completados (`Fase 0` + `Fase 1 MVP` + `Fase 2` `100 % CERTIFICADOS`; **`Fase 3` `F3-S1` y `F3-S2` `COMPLETADOS`** en `develop` → continuar hacia `F3-S3`) |
| **Workspace Local** | `C:\Users\vjuli\Documents\ContabCore_Studio` |
| **Repositorio GitHub Destino** | `https://github.com/jader00321/contabcore-studio` *(rama principal protegida `main` + rama activa de integración `develop`, inicializado en `F0-S1`)* |
| **Estándar de Archivo** | Codificación `UTF-8` sin BOM (`HAS_UTF8_BOM = false`), saltos de línea `LF` (`\n`), cero emojis crudos (`EMOJI_HITS = 0`), cero marcadores incompletos (`PLACEHOLDER_HITS = 0`) |

### Línea Base Documental Certificada (SOLO LECTURA — Inmutable)

| Código | Documento Maestro | Versión | Hash `SHA-256` Certificado | Alcance Rector |
| :---: | :--- | :---: | :--- | :--- |
| **`DOC-01`** | `docs_maestros\01_VISION_Y_REQUERIMIENTOS_PRODUCTO.md` | `v1.1` | `8826EFBAEF78C89F9017F200E0D18A8A423605D7F4F07C3E407973F5EED5991A` | Visión, radiografía del libro Excel piloto, 5 roles, `RF-01`–`RF-49`, `RNF-01`–`RNF-16`, `RN-01`–`RN-18`, Fases 0–4 y riesgos |
| **`DOC-02`** | `docs_maestros\02_ARQUITECTURA_SISTEMA_Y_RED.md` | `v1.0` | `8B262D013F509586F9914A50858E1F60DE3A08C44B66A135315D774A7244A290` | Binario único dual, `WebContentsView`, Fastify/Socket.IO/`better-sqlite3` WAL, mDNS + Tailscale, TLS Pinning, caché `read-only` y monorepo |
| **`DOC-03`** | `docs_maestros\03_MODELO_DATOS_Y_SEGURIDAD.md` | `v1.0` | `702FE353142D4C3D4F4924AAE51A0B4A84D47969F7D8E6D3B8FE3666AD1F90C9` | DDL `001_init.sql`, `AES-256-GCM` + AAD, handoff `DPAPI`, `Recovery Key`, RBAC servidor, Pases Temporales, `.ccbak`, `audit_logs` y STRIDE |
| **`DOC-04`** | `docs_maestros\04_MOTOR_MULTIPORTAL_E_IMPORTADOR_EXCEL.md` | `v1.0` | `329435B8CDE8222144CA5A3B248398FDCC8E92679E6B2959A1E3B0CE40ABE3CC` | Particiones `persist:ruc_<RUC>`, 18 portales, `portals.config.json`, `Blind Auto-Login`, `will-download`, pipeline `ExcelJS` 4 pasos y duplicados |
| **`DOC-05`** | `docs_maestros\05_DISENO_UX_UI_Y_FLUJOS_INTERACTIVOS.md` | `v1.0` | `B02E5117F4FE2796FD13523CD79CEA9697786D1754DEAE144D6127FD8A69027D` | Sistema visual AA/AAA, catálogo Lucide SVG, solución z-order `WebContentsView`, 8 pantallas clave, `data-testid` y pruebas UI |
| **`DOC-06`** | `docs_maestros\06_MODO_COMERCIAL_Y_LICENCIAMIENTO.md` | `v1.0` | `E8A3C89D22F4655E00F7C33DE5730720158465D809486EAF3B84BCA754D1920A` | Transición `PILOT_OPEN` → `Ed25519` offline, `.lic`, `TRIAL`, anti-reloj, `EXPIRED_READONLY`, `002_commercial_branding.sql`, planes Perú y SmartScreen |

---

## 2. Mapa Maestro de Dependencias y Ruta Crítica (Fase 0 a Fase 4)

### 2.1 Grafo de Dependencias de los 24 Sub-Lotes y Puntos de Rotación *Cold-Start* (`Diagrama Mermaid 1`)

```mermaid
flowchart TB
    subgraph F0["FASE 0: Cimientos, Higiene y Contratos"]
        F0S1["F0-S1: Git develop, .gitignore, Monorepo, ESLint y audit-quality"] --> F0S2["F0-S2: Capa DRY packages/shared y Tests Fundacionales"]
        F0S2 --> F0S3["F0-S3: Contratos Zod IPC/API/Socket, Arnes os.tmpdir y Electron Base"]
    end

    ROT0(["Rotacion Cold-Start #1 recomendada al cerrar F0-S3"])
    F0S3 --> ROT0

    subgraph F1["FASE 1: MVP Presentable Piloto Piura (PILOT_OPEN)"]
        ROT0 --> F1S1["F1-S1: SQLite WAL 001_init.sql, 18 Portales y PilotOpenProvider"]
        F1S1 --> F1S2["F1-S2: Boveda AES-256-GCM AAD, DPAPI Handoff, Recovery Key y Audit SHA"]
        F1S2 --> F1S3["F1-S3: Fastify :4820 TLS Pinning, Socket.IO, mDNS y CRUD Clientes"]
        ROT1(["Rotacion Cold-Start #2 recomendada al cerrar F1-S3"])
        F1S3 --> ROT1
        ROT1 --> F1S4["F1-S4: Motor Importador Universal ExcelJS + Duplicados + PRE_IMPORT"]
        ROT1 --> F1S5["F1-S5: WebContentsView, Blind Auto-Login, portals.config y will-download"]
        ROT2(["Rotacion Cold-Start #3 recomendada al cerrar F1-S5"])
        F1S4 --> ROT2
        F1S5 --> ROT2
        ROT2 --> F1S6["F1-S6: UI Onboarding 1-Clic, Shell, Ctrl+K, Ctrl+L y OverlayOcclusionGuard"]
        F1S6 --> F1S7["F1-S7: UI Pantallas 1, 2 y 3 (Tablero 0-9, Multi-Sesion y Ficha 360)"]
        ROT3(["Rotacion Cold-Start #4 recomendada al cerrar F1-S7"])
        F1S7 --> ROT3
        ROT3 --> F1S8["F1-S8: UI Pantalla 4 (Wizard Importador 4 Pasos y Consola Duplicados)"]
        F1S8 --> F1S9["F1-S9: seed:dev Aislado, Build dist:pilot Limpio y Certificacion DoD F1"]
    end

    ROT4(["Rotacion Cold-Start #5 obligatoria al cerrar Fase 1 (F1-S9)"])
    F1S9 --> ROT4

    subgraph F2["FASE 2: Control, Remoto ($0/mes), LAN Updater y Triple Respaldo"]
        ROT4 --> F2S1["F2-S1: Pases Temporales (15m/30m/2h/Fin Turno), Visibilidad y Wipe 30s"]
        F2S1 --> F2S2["F2-S2: Auto-Switch LAN-Tailscale y Cache Offline Read-Only TTL 72h"]
        F2S2 --> F2S3["F2-S3: Auto-Updater LAN + boot_canary + Hot-Reload portals.config"]
        ROT5(["Rotacion Cold-Start #6 recomendada al cerrar F2-S3"])
        F2S3 --> ROT5
        ROT5 --> F2S4["F2-S4: Triple Respaldo .ccbak (Local PC Principal, USB Auto y Drive OAuth)"]
        F2S4 --> F2S5["F2-S5: UI Pantallas 7 y 8 (Admin, Auditoria SHA-256 y Consola SQLite)"]
    end

    ROT6(["Rotacion Cold-Start #7 obligatoria al cerrar Fase 2 (F2-S5)"])
    F2S5 --> ROT6

    subgraph F3["FASE 3: Gestion Contable Avanzada y Cadena Jerarquica"]
        ROT6 --> F3S1["F3-S1: Cronogramas SUNAT, Semaforo 6 Estados y Campanas"]
        F3S1 --> F3S2["F3-S2: Presencia Anti-Colision, Hallazgos Trabajador-CPA-Jefe y Ordenes"]
        F3S2 --> F3S3["F3-S3: UI Pantalla 5 (Matriz Campanas, Semaforo Daltonic y Cronograma)"]
        F3S3 --> F3S4["F3-S4: UI Pantalla 6 (Centro Jerarquico) y Certificacion DoD F3"]
    end

    ROT7(["Rotacion Cold-Start #8 obligatoria al cerrar Fase 3 (F3-S4)"])
    F3S4 --> ROT7

    subgraph F4["FASE 4: Empaquetado Comercial Multi-Estudio (Ed25519 Offline)"]
        ROT7 --> F4S1["F4-S1: Migracion 002, Ed25519Provider, TRIAL, Anti-Reloj y EXPIRED_READONLY"]
        F4S1 --> F4S2["F4-S2: tools/license-keygen, Portabilidad .cctpl/.ccsched y Marca Blanca"]
        F4S2 --> F4S3["F4-S3: Perfiles dist:pilot/commercial, Auditoria Final y Playbook <30 min"]
    end
```

### 2.2 Reconciliación Técnica de Dependencias Cruzadas (`DOC-01` a `DOC-06`)

Las siguientes integraciones entre documentos quedan formalmente reconciliadas aquí sin alterar ningún archivo sellado (`DOC-01` a `DOC-06`):

| Conflicto / Brecha Detectada entre Documentos | Documentos Involucrados | Resolución Ejecutable en Implementación | Sub-Lote Responsable |
| :--- | :--- | :--- | :---: |
| **Canales IPC nuevos de z-order y portal no listados en tabla inicial de `DOC-02`** | `DOC-02 §4.2` vs `DOC-05 §2.4` y `§5.2` | El contrato IPC único `packages/shared/src/contracts/ipc.ts` integra desde el inicio los 12 grupos de `DOC-02` más los canales dedicados de `DOC-05`: `portal:resize-bounds`, `portal:set-overlay-state`, `portal:reinject-credentials`, `portal:archive-inline-pdf`, `portal:open-client-folder`, `portal:switch-tab`, y los eventos `event:push` (`shortcut:triggered`, `portal:captcha-detected`, `portal:inline-pdf-detected`, `portal:download-completed`). | `F0-S3`, `F1-S5`, `F1-S6` |
| **Compilación nativa dual ABI de `better-sqlite3` (Node.js 22 para Vitest vs Electron 33 para App)** | `DOC-02 §3` vs suites Vitest `DOC-03`/`DOC-04` | En Windows, los binarios nativos `.node` de `better-sqlite3` fallan con `ERR_DLOPEN_FAILED` si se mezclan ABIs. El `package.json` raíz define `rebuild:node` (`npm rebuild better-sqlite3`) para ejecutar Vitest bajo Node.js y `rebuild:electron` (`npx @electron/rebuild -f -w better-sqlite3`) antes de empaquetar o lanzar Electron (`predev:desktop` y `beforePack` de `electron-builder.yml`). En CI/verificación final de código con UI + SQLite se encadenan explícitamente ambos comandos. | `F0-S3`, `F1-S1`, `F1-S9` |
| **Carpetas de `renderer/features/` entre `DOC-02` (8 módulos) y `DOC-05` (11 módulos)** | `DOC-02 §9.3` vs `DOC-05 §9.1` | Se oficializan las `11` carpetas de `DOC-05 §9.1` (`onboarding`, `shell`, `board-0-9`, `portals`, `clients`, `vault`, `importer`, `campaigns`, `hierarchy`, `admin`, `diagnostics`) manteniendo la regla DAG unidireccional en `dependency-cruiser.cjs`. | `F0-S1`, `F1-S6`–`F3-S4` |
| **Columnas comerciales en `studio_settings` y `license_state`** | `DOC-03 §3.2` vs `DOC-05 §2.1` y `DOC-06 §6.1` | `001_init.sql` (`F1-S1`) respeta bit a bit el DDL de `DOC-03`. La extensión comercial (`brand_accent_hex`, `commercial_lifecycle_state`, `plan_tier`, `billing_cycle`, `grace_days`, `grace_started_at`, `last_seen_monotonic_utc`, `trial_started_at`, `trial_expires_at`, `server_hardware_fingerprint`, `raw_license_payload_json`) entra mediante la migración aditiva `002_commercial_branding.sql` precedida por respaldo `PRE_MIGRATION`. | `F1-S1`, `F4-S1` |
| **Terminación de línea en scripts Windows vs código/documentación** | `DOC-01 RNF-13` vs PowerShell 5.1 | `.gitattributes` fija `* text=auto eol=lf` para `.ts`, `.tsx`, `.mjs`, `.cjs`, `.sql`, `.json`, `.yml` y `.md` (`CRLF_COUNT = 0`). Si llegase a agregarse algún script `.ps1`, `.gitattributes` puede asignarle explícitamente `eol=crlf` sin contaminar el resto del repositorio. | `F0-S1` |

---

## 3. Gobernanza Git, Bucle Cerrado de Ejecución y Protocolo Anti-Regresión

### 3.1 Estrategia de Ramas y Política Estricta de Checkpoints Git

1. **Ramas del Repositorio (`https://github.com/jader00321/contabcore-studio.git`):**
   - **`main`:** Rama protegida de lanzamientos certificados. **Queda estrictamente prohibido** ejecutar `git merge` hacia `main`, `git push origin main` o crear etiquetas `git tag` sin instrucción explícita del propietario del proyecto.
   - **`develop`:** Rama activa de integración diaria donde aterrizan exclusivamente los **24 Checkpoints atómicos** tras aprobar el 100 % del bucle cerrado de calidad.
2. **Reglas de Staging y Commits:**
   - **Prohibido** usar `git add .` o `git add -A`. Cada Checkpoint hace `git add -- <lista_explicita_de_archivos_del_sublote> docs_maestros/07_PLAN_MAESTRO_IMPLEMENTACION_FASES.md`.
   - **Barrera `FORBIDDEN_STAGED_COUNT = 0`:** Antes de ejecutar `git commit`, el flujo valida en PowerShell que el índice (`git diff --cached --name-only`) contenga `0` archivos con extensión `.xlsx`, `.xls`, `.sqlite`, `.sqlite-wal`, `.sqlite-shm`, `.db`, `.env`, `.key`, `.pem`, `.lic`, `.ccbak`, o rutas dentro de `datos_prueba_anonimizados/`, `dist/`, `release/` o `node_modules/`.
   - **Prefijos Convencionales:** `chore(init):`, `feat(shared):`, `feat(db):`, `feat(vault):`, `feat(server):`, `feat(importer):`, `feat(portals):`, `feat(ui):`, `feat(backup):`, `feat(hierarchy):`, `feat(license):`, `test(...):`, `fix(...):`, `docs(plan):`.
   - **Sincronización Remota Verificada:** Tras cada push a `origin develop`, comprobar `LOCAL_HEAD == REMOTE_HEAD` (`git rev-parse HEAD` vs `git rev-parse origin/develop`) y `git status --short` limpio.

### 3.2 Bucle Cerrado de Ejecución (*Closed Execution Loop*) por Sub-Lote (`Diagrama Mermaid 2`)

```mermaid
flowchart TD
    START["Inicio Sub-Lote Fx-Sy: Leer DOC-07 y Specs Aplicables"] --> CODE["1. Implementar 1 modulo cohesivo (<400-550 coord / <600 submod)"]
    CODE --> FMT["2. Formatear archivos del sub-lote + ejecutar audit-quality.mjs"]
    FMT --> STATIC["3. Ejecutar tsc --noEmit + ESLint (0 warn) + dependency-cruiser (0 ciclos)"]
    STATIC --> TESTS["4. Crear y correr suite Vitest nueva en os.tmpdir() aislado"]
    TESTS --> PASS_NEW{"Paso 100% de checks?"}
    PASS_NEW -- "No" --> FIX["Corregir causa raiz sin debilitar aserciones ni saltar reglas"]
    FIX --> FMT
    PASS_NEW -- "Si" --> REGRESS["5. Ejecutar suite completa de regresion tras ultima edicion (0 omitidas)"]
    REGRESS --> PASS_REG{"Regresion 100% verde?"}
    PASS_REG -- "No" --> FIX
    PASS_REG -- "Si" --> UPDATE_DOC["6. Actualizar DOC-07 (Estado, Commit previsto, Tests, Version v1.x)"]
    UPDATE_DOC --> STAGE["7. git add explicito + verificar FORBIDDEN_STAGED_COUNT = 0"]
    STAGE --> COMMIT["8. git commit convencional + push develop + validar LOCAL_HEAD == REMOTE_HEAD"]
    COMMIT --> ROT{"Fin de bloque grande?"}
    ROT -- "Si" --> COLD["Recomendar nueva conversacion Cold-Start"]
    ROT -- "No" --> NEXT["Listo para siguiente sub-lote"]
```

### 3.3 Protocolo Anti-Regresión y Archivos Protegidos

1. **Inmutabilidad de Documentos Base y Migraciones Aplicadas:**
   - `DOC-01 v1.1` a `DOC-06 v1.0` permanecen en solo lectura salvo instrucción explícita del propietario.
   - Una vez sellada `001_init.sql` (`F1-S1`) con su `checksum_sha256`, jamás se edita retroactivamente; cambios posteriores de esquema entran únicamente como migraciones incrementales (`002_commercial_branding.sql` en `F4-S1`).
   - Los triggers `trg_audit_logs_prevent_update` y `trg_audit_logs_prevent_delete` jamás se desactivan en rutas operativas ni en pruebas unitarias.
2. **Prohibición de Atajos Destructivos en Calidad y Pruebas:**
   - Prohibido suavizar reglas ESLint, omitir pruebas (`it.skip`, `describe.skip`), usar `@ts-ignore` o comentarios abreviados de truncamiento.
   - Prohibido modificar archivos fuera del sub-lote en curso salvo arreglos reales de regresión documentados en la tabla viva del `DOC-07`.
   - Ante autoformateo no solicitado fuera del alcance o discrepancia entre contratos, aplicar **Protocolo "Detenerse y Consultar"**: reportar evidencia literal antes de alterar especificaciones base.
3. **Rotación *Cold-Start* en Antigravity:**
   - Al concluir los hitos marcados en la Sección 2 (`F0-S3`, `F1-S3`, `F1-S5`, `F1-S7`, `F1-S9`, `F2-S3`, `F2-S5`, `F3-S4`), el agente emite recomendación explícita de abrir una nueva conversación limpia indicando leer `DOC-07` actualizado y únicamente los documentos maestros relevantes al siguiente bloque, evitando pérdida de contexto por compactación.

---

## 4. Fase 0 — Cimientos, Higiene, Git, Linters y Contratos (`F0-S1` a `F0-S3`)

### `F0-S1` — Inicialización Git, `.gitignore` Blindado, `.gitattributes`, Monorepo y Toolchain
- **Objetivo:** Inicializar el repositorio local en rama `develop` enlazado a `origin` (`https://github.com/jader00321/contabcore-studio.git`) con blindaje anti-fugas, configuración de monorepo workspaces y verificadores automáticos de higiene (`RNF-10`, `RNF-11`, `RNF-13`, `RNF-15`, `RN-17`).
- **Archivos Exactos a Crear / Modificar:**
  - `.gitignore` (excluye `.xlsx`, `.xls`, `.sqlite*`, `.db`, `.env*`, `*.key`, `*.pem`, `*.lic`, `*.ccbak`, `datos_prueba_anonimizados/`, `dist/`, `release/`, `node_modules/`)
  - `.gitattributes` (`eol=lf` determinístico para código/SQL/Markdown)
  - `package.json` (workspaces `packages/*`, `apps/*`, scripts `audit:quality`, `lint`, `typecheck`, `check:deps`, `test`, `rebuild:node`, `rebuild:electron`)
  - `tsconfig.base.json`, `eslint.config.mjs` (con `max-lines`: 550 coordinadores / 600 submódulos y regla anti-emojis), `.prettierrc.json`, `dependency-cruiser.cjs`
  - `scripts/audit-quality.mjs` (verificador BOM, LF, límites de línea, marcadores pendientes y emojis en `apps/desktop/src/renderer/` y `docs_maestros/`)
- **Pruebas Vitest Obligatorias:** Prueba de humo sobre `scripts/audit-quality.mjs` en `tests/shared/audit-quality.test.ts` usando archivos temporales en `os.tmpdir()` (detecta BOM, CRLF, emoji crudo, marcador prohibido y exceso de líneas).
- **Criterio de Salida / DoD:** `git branch` en `develop`, remoto configurado, `npm run audit:quality`, `npm run lint` y `npm run check:deps` en verde (`0` errores, `0` warnings), `FORBIDDEN_STAGED_COUNT=0` incluyendo los 7 documentos de `docs_maestros/`.
- **Mensaje de Commit Checkpoint:** `chore(init): initialize monorepo toolchain, shielded gitignore and quality auditors`
- **Rotación *Cold-Start*:** No requerida aún; continuar en la misma sesión hacia `F0-S2`.

### `F0-S2` — Capa Compartida DRY (`packages/shared`) y Pruebas Fundacionales
- **Objetivo:** Implementar la capa compartida única libre de dependencias Electron/Node FS (`RNF-12`) con todas las reglas puras contables peruanas, matriz de roles y sanitización de rutas Windows.
- **Archivos Exactos a Crear / Modificar:**
  - `packages/shared/package.json` y `packages/shared/tsconfig.json`
  - `packages/shared/src/tax/ruc-validator.ts` (validación 11 dígitos Módulo 11 SUNAT y derivación inmutable `ultimo_digito` `0–9`)
  - `packages/shared/src/tax/constants.ts` (regímenes `RMT`/`RE`/`RG`/`RUS`/`1RA`/`4TA`, 5 estados ciclo de vida, variantes `PLAME`, catálogo completo de los `18` portales y equivalencia `credential_kind ↔ portal_code` incluyendo `SUNAFIL` fallback y selector dual `#16`)
  - `packages/shared/src/security/roles-matrix.ts` (5 roles, capacidades RBAC, duraciones cerradas `15_MIN`/`30_MIN`/`2_HOURS`/`END_OF_SHIFT`, políticas caché offline `FULL_READONLY`/`DIRECTORY_ONLY`/`DISABLED`)
  - `packages/shared/src/utils/path-sanitizer.ts` (construcción canónica `Carpeta_Estudio/[RUC] - [RAZON SOCIAL]/[AÑO]/[MM-Mes]/[archivo]`, limpieza Windows `\ / : * ? " < > |`, dispositivos reservados `CON`/`NUL`, límite `MAX_PATH < 240`, anti *path-traversal* y limpieza de espacios/NBSP `\u00A0` / `\u200B`)
  - `packages/shared/src/utils/lima-date-currency.ts` (zona `America/Lima`, períodos `AAAA-MM`, `MM-Mes`, formato `PEN` `S/`)
- **Pruebas Vitest Obligatorias:** `tests/shared/ruc-validator.test.ts`, `tests/shared/portals-equivalence.test.ts`, `tests/shared/path-sanitizer.test.ts`.
- **Criterio de Salida / DoD:** `100 %` de cobertura en casos borde de Módulo 11, 18 portales y saneamiento NTFS; `0` dependencias circulares; `0` warnings.
- **Mensaje de Commit Checkpoint:** `feat(shared): implement DRY domain rules for RUC mod-11, 18 portals, roles and path sanitizer`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F0-S3`.

### `F0-S3` — Contratos Zod/TS Compartidos (`packages/shared/src/contracts`), Arnés Temporal y Electron Base
- **Objetivo:** Definir los contratos de punta a punta (REST, IPC reconciliados con `DOC-05`, Socket.IO, `ILicenseManager`, `studio_settings`, `portals.config.json`), el helper de directorios temporales en `os.tmpdir()` y el esqueleto compilable de `apps/desktop` validando `@electron/rebuild` de `better-sqlite3`.
- **Archivos Exactos a Crear / Modificar:**
  - `packages/shared/src/contracts/ipc.ts` (todos los canales de `DOC-02` + `portal:resize-bounds`, `portal:set-overlay-state`, `portal:reinject-credentials`, `portal:archive-inline-pdf`, `portal:open-client-folder`, `portal:switch-tab` y eventos `shortcut:triggered`)
  - `packages/shared/src/contracts/api.ts` y `packages/shared/src/contracts/realtime.ts` (esquemas Zod REST v1 y Socket.IO)
  - `packages/shared/src/contracts/license.ts` y `packages/shared/src/contracts/portals.ts` (`ILicenseManager` + esquema `portals.config.json`)
  - `tests/helpers/temp-workspace.ts` (fábrica aislada `createTempWorkspace` sobre `os.tmpdir()` con limpieza garantizada en `afterEach`)
  - `apps/desktop/package.json`, `apps/desktop/tsconfig.json`, `apps/desktop/electron.vite.config.ts`, `apps/desktop/src/main/index.ts`, `apps/desktop/src/preload/preload-app.ts` y `apps/desktop/src/renderer/App.tsx` (arranque mínimo funcional Tailwind + Lucide SVG)
- **Pruebas Vitest Obligatorias:** `tests/shared/contracts-and-tmpdir.test.ts` (validación Zod positiva/negativa de contratos IPC/REST/portals y limpieza limpia de `os.tmpdir()`).
- **Criterio de Salida / DoD:** Arranque de humo Electron en frío `< 3 s` (`RNF-06`), `better-sqlite3` validado contra Electron ABI y Node ABI, `0` errores `tsc`/ESLint/`dependency-cruiser`.
- **Mensaje de Commit Checkpoint:** `feat(contracts): add shared Zod IPC/API/license contracts, temp test harness and desktop shell`
- **Rotación *Cold-Start*:** **RECOMENDADA (`Rotación #1`)** al cerrar Fase 0 antes de iniciar el núcleo SQLite/Cripto de Fase 1.

---

## 5. Fase 1 — MVP Presentable de Producción Real (`F1-S1` a `F1-S9`)

### `F1-S1` — Motor SQLite WAL, Migración `001_init.sql`, Semilla de 18 Portales y `PilotOpenLicenseProvider`
- **Objetivo:** Construir el motor de persistencia `better-sqlite3` en modo `WAL`, el runner determinístico de migraciones con verificación `SHA-256`, la migración inicial completa `001_init.sql`, la semilla inicial de `portal_definitions` (18 portales) y la implementación `PILOT_OPEN` de `ILicenseManager`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/server/db/connection.ts` (PRAGMAs `WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, helper `runImmediateTransaction`, soporte `?mode=ro` para inspección externa)
  - `apps/desktop/src/server/db/migrations/001_init.sql` (DDL íntegro de `DOC-03`: 29 tablas, constraints Módulo 11, `ultimo_digito STORED`, `posible_retorno`, triggers `audit_logs`, índices)
  - `apps/desktop/src/server/db/migrator.ts` y `apps/desktop/src/server/db/portal-seed.ts` (siembra 18 `portal_definitions` sin datos ficticios de clientes)
  - `apps/desktop/src/server/licensing/pilot-open-provider.ts` (`ILicenseManager` en modo `PILOT_OPEN`)
- **Pruebas Vitest Obligatorias:** `tests/server/schema-constraints.test.ts` y `tests/server/sqlite-wal-concurrency.test.ts` (`20` lectores paralelos + `200` escrituras transaccionales + `db.backup()` en caliente con `0` errores `SQLITE_BUSY` no manejados).
- **Criterio de Salida / DoD:** `PRAGMA integrity_check` retorna `ok`; constraints Módulo 11, `posible_retorno` y triggers `append-only` verificados.
- **Mensaje de Commit Checkpoint:** `feat(db): implement SQLite WAL engine, 001_init migration, 18 portals seed and PILOT_OPEN provider`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F1-S2`.

### `F1-S2` — Criptografía de Bóveda (`AES-256-GCM` + AAD), Handoff `DPAPI`, `Recovery Key` y Auditoría `append-only`
- **Objetivo:** Implementar la custodia criptográfica de `VMK` (`Main Process DPAPI → MessageChannelMain → UtilityProcess` con borrado de buffer), cifrado por fila con `AAD`, hashing `scrypt`, generación de `Recovery Key` física y servicio encadenado `SHA-256` en `audit_logs`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/main/security/dpapi-vmk-store.ts` (envoltura/desenvoltura `safeStorage` + `MessageChannelMain` + `vmkTemp.fill(0)`)
  - `apps/desktop/src/server/crypto/vault-cipher.ts` (`HKDF-SHA256`, `AES-256-GCM` IV 96-bit + AuthTag 128-bit + `AAD` `client_id|portal_code|vault_entry_id|v<key_version>`)
  - `apps/desktop/src/server/crypto/password-hasher.ts` (`scrypt` + `timingSafeEqual` + control 5 intentos PIN)
  - `apps/desktop/src/server/crypto/recovery-key.ts` (generación 256-bit formateada y envoltura `wrapped_vmk_recovery` PBKDF2 `600,000` iteraciones)
  - `apps/desktop/src/server/audit/audit-service.ts` (inserción transaccional encadenada `prev_hash → entry_hash` + verificador íntegro de cadena)
- **Pruebas Vitest Obligatorias:** `tests/server/vault-crypto.test.ts`, `tests/server/vault-aad-swap.test.ts`, `tests/server/audit-tamper.test.ts`.
- **Criterio de Salida / DoD:** Inspección binaria de `.sqlite` confirma `0` secretos en texto plano; intercambio de blobs entre empresas falla AuthTag; cadena `audit_logs` detecta alteración de 1 bit.
- **Mensaje de Commit Checkpoint:** `feat(vault): implement AES-256-GCM AAD vault, DPAPI handoff, recovery key and SHA-256 audit log`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F1-S3`.

### `F1-S3` — Servidor Embebido Fastify + Socket.IO + TLS Local + Emparejamiento 6 Dígitos + CRUD Clientes
- **Objetivo:** Levantar el `UtilityProcess` servidor 1-clic sin consolas negras en puerto `:4820` (`graceful shutdown` con `wal_checkpoint(TRUNCATE)`), certificado TLS auto-generado + `Ed25519`, descubrimiento mDNS (`bonjour-service`), emparejamiento 6 dígitos (`TTL 5 min`), login/RBAC y rutas REST de `studio_settings`, `clients` (ciclo de vida, `posible_retorno`, notas, etiquetas, campos dinámicos) y bóveda base.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/server/index.ts` (arranque `UtilityProcess`, recepción `VMK` por `MessagePort`, Fastify + Socket.IO, mDNS, `graceful shutdown`)
  - `apps/desktop/src/server/crypto/tls-identity.ts` y `apps/desktop/src/main/security/tls-pinning-agent.ts` (cert `ECDSA P-256`, `pinnedCertSha256`, `setCertificateVerifyProc`)
  - `apps/desktop/src/server/routes/auth-pairing.routes.ts` y `apps/desktop/src/server/routes/studio-users.routes.ts`
  - `apps/desktop/src/server/routes/clients.routes.ts` y `apps/desktop/src/server/routes/vault-base.routes.ts`
- **Pruebas Vitest Obligatorias:** `tests/security/tls-pinning.test.ts` y `tests/server/clients-rbac-api.test.ts` (búsqueda multicriterio `< 50 ms`, unicidad parcial RUC, `posible_retorno`, bloqueo `ACCOUNTANT_WORKER` fuera de su cartera).
- **Criterio de Salida / DoD:** Emparejamiento 6 dígitos funcional, TLS Pinning rechaza certificados suplantados sin `rejectUnauthorized: false`, API responde `< 50 ms` sobre 2,000 empresas simuladas.
- **Mensaje de Commit Checkpoint:** `feat(server): add Fastify TLS utility server, 6-digit pairing, mDNS and RBAC client/vault APIs`
- **Rotación *Cold-Start*:** **RECOMENDADA (`Rotación #2`)** tras cerrar `F1-S3`.

### `F1-S4` — Motor Importador Universal de Excel (`ExcelJS`) — Saneamiento, Duplicados y Commit Atómico
- **Objetivo:** Implementar el pipeline completo de 4 pasos de `ExcelJS` (`DOC-04 §§7–9`) resolviendo los 7 defectos forenses del Excel real piloto, detección `.xls` (`D0 CF 11 E0`), consola de duplicados, plantillas `import_templates` y commit atómico precedido por backup `PRE_IMPORT` (`RN-18`).
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/server/importer/excel-inspector.ts` (magic bytes `.xls`, lectura multi-hoja, detección encabezados filas `2–3` y fusión 2 niveles, paleta colores relleno + divisores textuales)
  - `apps/desktop/src/server/importer/forensic-sanitizer.ts` (rescate 60 `cell.note` texto/`RichText`, trim espacios invisibles, fórmulas/`#REF!`, recálculo Módulo 11, alerta DNI 7 dígitos, tokenizador columnas sobrecargadas)
  - `apps/desktop/src/server/importer/duplicates-resolver.ts` (`CONSERVAR_A`, `CONSERVAR_B`, `FUSIONAR_INTELIGENTE`, `UPSERT_ACTUALIZAR_EXISTENTE`, `OMITIR_AMBAS`)
  - `apps/desktop/src/server/importer/import-committer.ts` (`PRE_IMPORT` `db.backup()` obligatorio + `IMMEDIATE` transaction + `import_batches` + `ROLLBACK` total en error)
  - `apps/desktop/src/server/routes/importer.routes.ts` y `apps/desktop/src/main/importer/local-excel-ipc.ts`
- **Pruebas Vitest Obligatorias:** `tests/server/importer-pilot-replica.test.ts` (fixture sintético equivalente a ~435 filas: `60` comentarios, `7` espacios, `20` duplicados, `18` sin RUC, `5` errores dígito, `24` fórmulas/`#REF!`, `RTA 4TA` filas 2–3, `< 5 s` para 500 filas) y `tests/server/importer-duplicates-upsert.test.ts` (incluyendo rollback forzado y `.xls` OLE2).
- **Criterio de Salida / DoD:** `60/60` comentarios rescatados con hoja/celda, `0` `#REF!` persistidos, `PRE_IMPORT` creado antes de mutar DB, rollback `100 %` limpio ante fallo simulado.
- **Mensaje de Commit Checkpoint:** `feat(importer): implement ExcelJS universal importer, forensic sanitizer, duplicates engine and PRE_IMPORT commit`
- **Rotación *Cold-Start*:** No requerida aún; continuar hacia `F1-S5`.

### `F1-S5` — Motor Multi-Portal `WebContentsView`, `Blind Auto-Login`, `portals.config.json` y `will-download`
- **Objetivo:** Construir el gestor nativo `WebContentsView` aislado por `persist:ruc_<RUC>` (`DOC-04 §§2–6`), endurecimiento `preload-portal.ts`, `Blind Auto-Login` con `framesInSubtree`, soporte z-order (`portal:resize-bounds`, `portal:set-overlay-state`, `before-input-event`), manifiesto firmado `portals.config.json` y organizador determinístico `will-download` hacia `Carpeta_Estudio`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/main/windows/portal-view-manager.ts` (particiones aisladas, 1–6 activas + hibernación 7–8, `setWindowOpenHandler`, bounds, `setOverlayState`, `before-input-event`)
  - `apps/desktop/src/preload/preload-portal.ts` (anti-DevTools/F12/context-menu/copy, `MutationObserver` anti-cambio `type="password"`)
  - `apps/desktop/src/main/security/blind-login-injector.ts` (inyección React/Angular/jQuery `nativeInputValueSetter`, wipe `buffer.fill(0)`, detección CAPTCHA y `RECHAZADA`)
  - `apps/desktop/src/main/downloads/download-organizer.ts` (`will-download`, escritura `.ccpart` + rename atómico, `SHA-256`, `Archivar PDF en Expediente`, indexación `client_downloads`)
  - `apps/desktop/src/server/portals/default-portals-config.ts` y `apps/desktop/src/server/routes/portals-downloads.routes.ts`
- **Pruebas Vitest Obligatorias:** `tests/security/blind-login-payload.test.ts`, `tests/security/blind-login-hardening.test.ts`, `tests/main/downloads-organizer.test.ts`.
- **Criterio de Salida / DoD:** `0` contraseñas en respuesta al Renderer en Acceso Ciego; firma `Ed25519` validada en `portals.config.json`; `100 %` descargas enrutadas a `Carpeta_Estudio/[RUC] - [RAZON SOCIAL]/[AÑO]/[MM-Mes]/[archivo]` sin *path-traversal* ni sobrescritura.
- **Mensaje de Commit Checkpoint:** `feat(portals): add isolated WebContentsView manager, Blind Auto-Login, z-order IPC and will-download organizer`
- **Rotación *Cold-Start*:** **RECOMENDADA (`Rotación #3`)** tras cerrar `F1-S5` antes de entrar en la capa UI React.

### `F1-S6` — UI Onboarding 1-Clic, Shell Persistente y Bloqueo PIN (`Ctrl+K`, `Ctrl+L`, `OverlayOcclusionProvider`)
- **Objetivo:** Implementar la arquitectura visual AA/AAA de `DOC-05` (`lucide-react` 100 % vectorial), el Asistente de Primer Arranque PC Principal vs Cliente (incluyendo ceremonia `Recovery Key`), la Top Bar con control 1-clic de servidor y el `OverlayOcclusionProvider` protegiendo el z-order de `WebContentsView`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/renderer/styles/tokens.css` (paleta AA/AAA, tokens Marca Blanca y tipografía tabular)
  - `apps/desktop/src/renderer/features/onboarding/OnboardingWizardCoordinator.tsx` + subcomponentes (`RoleSelectStep.tsx`, `ServerSetupSteps.tsx`, `RecoveryKeyCeremonyStep.tsx`, `ClientPairingSteps.tsx`)
  - `apps/desktop/src/renderer/features/shell/AppShellCoordinator.tsx` + subcomponentes (`TopBar.tsx`, `SidebarNav.tsx`, `OmniSearchModal.tsx`, `PinLockScreen.tsx`, `OverlayOcclusionProvider.tsx`)
  - `apps/desktop/src/renderer/hooks/useAuthSessionStore.ts`
- **Pruebas Vitest Obligatorias:** `tests/renderer/webcontents-zorder-guard.test.tsx` (confirma disparo de `portal.setOverlayState({ occluded: true })` previo al montaje de `Ctrl+K`, `Ctrl+L` y popovers, y restauración al `Esc`).
- **Criterio de Salida / DoD:** Todos los archivos `< 450` / `< 600` líneas (`RNF-10`), `0` emojis (`audit-quality.mjs`), z-order verificado.
- **Mensaje de Commit Checkpoint:** `feat(ui): implement 1-click onboarding, Recovery Key ceremony, persistent shell and z-order occlusion guard`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F1-S7`.

### `F1-S7` — UI Pantalla 1 (Tablero `0–9`), Pantalla 2 (Multi-Sesión) y Pantalla 3 (Ficha 360°)
- **Objetivo:** Construir las 3 pantallas operativas diarias (`DOC-05 §5`), asegurando la curva de aprendizaje `< 5 minutos` (`RNF-08`), densidad compacta `34 px`, selector dual `#16` (`RNP/OSCE | SENCICO`), chip `Posible Retorno` en suspendidos y aislamiento estricto de controles de Bóveda en `ACCOUNTANT_WORKER`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/renderer/features/board-0-9/DailyBoardCoordinator.tsx` + `BoardFiltersBar.tsx`, `DigitGroupedList.tsx`, `DynamicClientsTable.tsx`, `ClientRowActions.tsx`
  - `apps/desktop/src/renderer/features/portals/MultiSessionCoordinator.tsx` + `CompanyTabsBar.tsx`, `PortalViewportAnchor.tsx`, `PortalContextBanner.tsx`, `PortalToolsRail.tsx`, `DualPortalSelector16.tsx`
  - `apps/desktop/src/renderer/features/clients/ClientDrawer360Coordinator.tsx` + `ClientHeaderControls.tsx`, `TabTaxSummary.tsx`, `TabVaultEntries.tsx`, `TabNotesTimeline.tsx`, `TabObligationsEvidences.tsx`, `TabDynamicFields.tsx`
  - `apps/desktop/src/renderer/features/vault/BlindActionRow.tsx` y `MemorySecretRevealRow.tsx`
- **Pruebas Vitest Obligatorias:** `tests/renderer/role-visibility-matrix.test.tsx` (verifica que `ACCOUNTANT_WORKER` nunca monta `vault-reveal-secret-btn` ni `vault-copy-secret-btn` en el DOM).
- **Criterio de Salida / DoD:** `data-testid` completos presentes, `0` emojis, límites de línea `< 450` / `< 600`, doble clic / `Enter` lanza portal en `< 10 s` (`OBJ-03`).
- **Mensaje de Commit Checkpoint:** `feat(ui): implement 0-9 daily board, multi-session WebContentsView workspace and 360 client drawer`
- **Rotación *Cold-Start*:** **RECOMENDADA (`Rotación #4`)** tras cerrar `F1-S7`.

### `F1-S8` — UI Pantalla 4 (Asistente Universal Importador Excel 4 Pasos y Consola de Duplicados)
- **Objetivo:** Implementar la interfaz interactiva completa de Pantalla 4 (`DOC-05 §6`) con selector `.xlsx`/aviso `.xls`, mapeo de columnas y campos dinámicos, Consola Lado a Lado de Duplicados (resaltado ámbar y `Fusionar Inteligente`), sub-bandeja de Pendientes RUC / DNI 7 dígitos / `#REF!` y confirmación `Dry-Run`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/renderer/features/importer/ImportWizardCoordinator.tsx` + `XlsConversionNotice.tsx`
  - `apps/desktop/src/renderer/features/importer/Step1SheetsHeaders.tsx` + `Step2ColorsDividers.tsx` + `Step3ColumnsTemplates.tsx`
  - `apps/desktop/src/renderer/features/importer/Step4DryRunSummary.tsx` + `DuplicateConsoleSideBySide.tsx` + `MissingRucAndDniTray.tsx`
- **Pruebas Vitest Obligatorias:** `tests/renderer/importer-duplicates-ui.test.tsx` (bloqueo de commit hasta resolver duplicados y RUCs inválidos, y visibilidad restringida a roles `SUPERADMIN`/`OPERATIONAL_ADMIN`).
- **Criterio de Salida / DoD:** `0` errores de linter/líneas, todos los `data-testid` de Pantalla 4 cubiertos.
- **Mensaje de Commit Checkpoint:** `feat(ui): implement 4-step Excel importer wizard and side-by-side duplicates console`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F1-S9`.

### `F1-S9` — Script `seed:dev` Aislado, Build Piloto Limpio (`dist:pilot`) y Certificación MVP Fase 1
- **Objetivo:** Crear el generador aislado `scripts/seed-dev.ts` exclusivamente para desarrollo (excluido del instalador), configurar `electron-builder.yml` para el perfil `dist:pilot` y certificar integralmente los 5 criterios DoD de Fase 1 (`DOC-01 §9.2`).
- **Archivos Exactos a Crear / Modificar:**
  - `scripts/seed-dev.ts` (genera datos 100 % sintéticos con RUCs válidos Módulo 11 y libro Excel sintético en `datos_prueba_anonimizados/` solo bajo invocación manual dev)
  - `electron-builder.yml` y `scripts/verify-build-hygiene.mjs` (pre-pack gate verificando exclusión de `seed-dev.ts`, `datos_prueba_anonimizados`, `.xlsx`, `.sqlite`, `.env`, `.key`)
- **Pruebas Vitest Obligatorias:** `tests/build/package-hygiene.test.ts` + ejecución completa de la batería de regresión Fase 0 + Fase 1 (`0` fallos, `0` omitidas).
- **Criterio de Salida / DoD:** Instalador piloto limpio compilado, arranca en `< 3 s` en PC limpia sin datos de prueba, importa libro equivalente al piloto (~435 filas) con `60/60` comentarios, concurrencia `15` clientes WAL sin `SQLITE_BUSY` y `Blind Auto-Login` + `will-download` verificado.
- **Mensaje de Commit Checkpoint:** `chore(release): add isolated seed:dev, clean pilot installer config and certify Phase 1 MVP`
- **Rotación *Cold-Start*:** **OBLIGATORIA (`Rotación #5`)** al completar **Fase 1** antes de iniciar Fase 2.

---

## 6. Fase 2 — Control, Remoto (`$0/mes`), Auto-Actualización y Triple Respaldo (`F2-S1` a `F2-S5`)

### `F2-S1` — Pases Temporales End-to-End, Visibilidad Controlada en Memoria y Autolimpieza Portapapeles (`30 s`)
- **Objetivo:** Completar el ciclo completo de `temp_access_passes` (`15_MIN`, `30_MIN`, `2_HOURS`, `END_OF_SHIFT` a las `19:00 America/Lima`), notificaciones Socket.IO (`pass:requested`/`resolved`/`revoked`), ocultamiento en `< 1 s`, descifrado directo en memoria para `SUPERADMIN` / `OPERATIONAL_ADMIN` / `TRUSTED_REMOTE_ADMIN` (en su `secret_scope`) y autolimpieza segura del portapapeles a los `30 s`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/server/vault/temp-pass-service.ts` (máquina de estados, temporizador preciso en servidor, revocación instantánea)
  - `apps/desktop/src/server/routes/passes.routes.ts` y ampliación de `apps/desktop/src/server/realtime/socket-hub.ts`
  - `apps/desktop/src/main/security/clipboard-guard.ts` (copia y limpieza a `30 s` verificando coincidencia exacta del secreto antes de vaciar portapapeles)
  - `apps/desktop/src/renderer/features/vault/TempPassRequestModal.tsx` y `TempPassCountdownBadge.tsx`
- **Pruebas Vitest Obligatorias:** `tests/security/passes-and-rbac.test.ts` y `tests/security/pass-ttl.test.ts`.
- **Criterio de Salida / DoD:** Ocultamiento `< 1 s` tras expiración/revocación, autolimpieza a `30 s` verificada y `0` fugas fuera de `secret_scope`.
- **Mensaje de Commit Checkpoint:** `feat(vault): implement temp access passes lifecycle, real-time revocation and 30s clipboard wipe`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F2-S2`.

### `F2-S2` — Conmutación Automática `LAN ↔ Tailscale` (`2,000 ms`) y Caché Offline Seguro (`read-only`, `TTL 72 h`)
- **Objetivo:** Habilitar conectividad híbrida `$0/mes` para trabajadores remotos y laptop del Jefe (`50 %` oficina / `50 %` externa) con sondeo paralelo de `2,000 ms`, protocolo diferencial unidireccional `sync_seq` (`Servidor → Cliente`), cifrado local `DPAPI + PIN/sesión`, `DIRECTORY_ONLY` sin secretos para `ACCOUNTANT_WORKER`, purga por revocación (`sync:device_revoked`) y banner UI `ContingencyReadOnlyBanner`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/main/network/transport-switcher.ts` (`Promise.any` LAN vs Tailscale 2,000 ms + re-sondeo cada 15 s)
  - `apps/desktop/src/server/routes/sync.routes.ts` (`GET /api/v1/sync/snapshot`, `delta?cursor=`, `revocation-check` filtrado estricto por rol)
  - `apps/desktop/src/main/offline/offline-cache-store.ts` (`AES-256-GCM` DPAPI + PBKDF2, monitor monotónico `TTL 72 h` y purga segura)
  - `apps/desktop/src/renderer/features/shell/ContingencyReadOnlyBanner.tsx` y `apps/desktop/src/renderer/services/contingency-guard.ts`
- **Pruebas Vitest Obligatorias:** `tests/security/offline-cache.test.ts`, `tests/security/revocation-purge.test.ts`, `tests/renderer/contingency-readonly.test.tsx`.
- **Criterio de Salida / DoD:** Cero escrituras permitidas offline, cero secretos descifrables en caché de `ACCOUNTANT_WORKER` y purga instantánea ante revocación.
- **Mensaje de Commit Checkpoint:** `feat(network): add LAN/Tailscale auto-switcher and encrypted read-only offline cache with TTL purge`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F2-S3`.

### `F2-S3` — Auto-Actualización 100 % en Red Local (`electron-updater`) y Hot-Reload de `portals.config.json`
- **Objetivo:** Implementar la distribución de instaladores `.exe` y `latest.yml` (`SHA-512`) desde `/updates/` de la PC Principal con `boot_canary.json` (rollback tras 2 fallos en `< 30 s`) y la actualización en caliente firmada `Ed25519` de `portals.config.json` sin reiniciar pestañas activas.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/server/routes/updates.routes.ts` (servido estático seguro `/updates/` + `PUT /api/v1/portals/config` firmado `Ed25519`)
  - `apps/desktop/src/main/updater/lan-updater.ts` (`electron-updater` modo `generic` bajo TLS Pinning + `boot_canary.json` rollback)
  - `apps/desktop/src/main/windows/portal-hot-reload.ts` (verificación firma `Ed25519` + reemplazo en caliente en memoria)
  - `apps/desktop/src/renderer/features/shell/NotificationPopover.tsx` (aviso de actualización LAN + botón reiniciar)
- **Pruebas Vitest Obligatorias:** `tests/server/lan-updater-hotreload.test.ts` (validación `SHA-512`, simulación rollback tras 2 fallos de arranque y rechazo de `portals.config.json` con firma inválida).
- **Criterio de Salida / DoD:** Actualización LAN propagada sin descarga externa repetida; hot-reload de selectores aplicado sin perder sesiones activas.
- **Mensaje de Commit Checkpoint:** `feat(updater): implement LAN binary auto-updater with canary rollback and signed portals hot-reload`
- **Rotación *Cold-Start*:** **RECOMENDADA (`Rotación #6`)** tras cerrar `F2-S3`.

### `F2-S4` — Triple Respaldo `.ccbak` (Local Exclusivo PC Principal, USB Autorizada y Google Drive OAuth) y Restauración
- **Objetivo:** Construir el motor unificado `.ccbak` (`db.backup()` en caliente + `gzip` + `AES-256-GCM` con `Recovery Key` + `SHA-256`), exclusividad local en PC Principal (`HTTP 403` fuera de ella sin autorización `SUPERADMIN`), watcher Windows no privilegiado de USB autorizadas en segundo plano, integración Google Drive API v3 (`OAuth 2.0 PKCE` scope `drive.file`) y asistente de restauración `< 15 minutos` (`OBJ-06`).
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/server/backups/ccbak-packager.ts` (empaquetado `db.backup()`, `wrapped_vmk_recovery`, cabecera `CCBAK1`, cálculo `SHA-256`, retención 14 copias)
  - `apps/desktop/src/main/usb/authorized-usb-watcher.ts` (detección montaje `DriveType = 2`, consulta `Win32_DiskDrive.SerialNumber` + `VolumeSerialNumber`, copia `.tmp` → `.ccbak` en segundo plano y validación `SHA-256` de lectura)
  - `apps/desktop/src/server/backups/google-drive-client.ts` (OAuth loopback `127.0.0.1` PKCE + carga resumible en carpeta `ContabCore_Backups`)
  - `apps/desktop/src/server/backups/disaster-restore.ts` y `apps/desktop/src/server/routes/backups.routes.ts` (bloqueo `403` en clientes + restauración con `Recovery Key` y re-envoltura `DPAPI`)
- **Pruebas Vitest Obligatorias:** `tests/server/backup-restore-e2e.test.ts` y `tests/server/backup-rbac.test.ts`.
- **Criterio de Salida / DoD:** `100 %` recuperación verificada en nuevo directorio temporal descifrando bóveda tras restaurar; bloqueo `403` en terminales cliente confirmado; sync USB en segundo plano con `SHA-256` verificado.
- **Mensaje de Commit Checkpoint:** `feat(backup): implement encrypted .ccbak triple backup (PC Main, auto-USB, Drive OAuth) and restore`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F2-S5`.

### `F2-S5` — UI Pantallas 7 y 8 (Administración, Red, Respaldos, Auditoría SHA-256 y Consola SQLite `TECH_SUPPORT`)
- **Objetivo:** Implementar los módulos visuales de Pantalla 7 (`admin/`) y Pantalla 8 (`diagnostics/`), incluyendo botón 1-clic de estado del servidor, revocación 1-clic de dispositivos, configuración `studio_settings`, panel de Triple Respaldo, verificador visual de cadena `audit_logs` y Consola SQLite protegida por clave técnica con acceso externo controlado `?mode=ro`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/server/routes/diagnostics.routes.ts` (whitelist `quick_check`, `integrity_check`, `wal_checkpoint(TRUNCATE)`, `VACUUM` con backup previo, exportador de logs sanitizados y ruta `.sqlite`)
  - `apps/desktop/src/renderer/features/admin/AdminCenterCoordinator.tsx` + `ServerOneClickCard.tsx`, `PairingAndDevicesPanel.tsx`, `UsersPermissionsPanel.tsx`, `WhiteLabelSettingsForm.tsx`, `TripleBackupPanel.tsx`, `UpdatesAndPortalsPanel.tsx`
  - `apps/desktop/src/renderer/features/diagnostics/DiagnosticsCoordinator.tsx` + `AuditChainViewer.tsx`, `TechSupportLoginGate.tsx`, `SqliteMaintenanceConsole.tsx`, `ExternalSqlitePathCard.tsx`
- **Pruebas Vitest Obligatorias:** `tests/server/tech-console-whitelist.test.ts` + validación completa de regresión DoD Fase 2.
- **Criterio de Salida / DoD:** Rechazo de SQL libre en consola técnica, verificación de cadena `SHA-256` al `100 %`, apertura externa `.sqlite?mode=ro` validada con secretos cifrados `AES-256-GCM`.
- **Mensaje de Commit Checkpoint:** `feat(ui): implement Admin Center, Triple Backup UI, Audit SHA-256 viewer and TECH_SUPPORT SQLite console`
- **Rotación *Cold-Start*:** **OBLIGATORIA (`Rotación #7`)** al cerrar **Fase 2** antes de iniciar Fase 3.

---

## 7. Fase 3 — Gestión Contable Avanzada y Cadena Jerárquica (`F3-S1` a `F3-S4`)

### `F3-S1` — Cronogramas SUNAT (`sunat_schedules`), Semáforo Tributario y Motor de Campañas
- **Objetivo:** Implementar el cálculo determinístico del Semáforo Tributario (`PRESENTADO`, `NO_APLICA`, `PENDIENTE_LEJANO`, `POR_VENCER`, `CRITICO_HOY`, `VENCIDO`) en zona `America/Lima`, el editor e importador anual de `sunat_schedules` y la gestión de campañas (`PDT_621_SIRE`, `PLAME_AFP_ONP`, `RENTA_ANUAL`, `BENEFICIARIO_FINAL`, `BUZON_SUNAT_SUNAFIL`, `PERSONALIZADA`) ligadas a `client_downloads`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/server/operations/semaphore-calculator.ts` (reglas `America/Lima` y priorización por riesgo)
  - `apps/desktop/src/server/operations/campaigns-service.ts` (generación de universo por atributos de ficha, cierre por constancia descargada)
  - `apps/desktop/src/server/routes/operations-campaigns.routes.ts` (tablero `0-9`, `schedules/:year`, `campaigns/*`)
- **Pruebas Vitest Obligatorias:** `tests/server/schedules-campaigns-semaphore.test.ts` (cálculo exacto de los 6 estados en fechas límite `America/Lima` y transición automática a `PRESENTADO` al vincular `client_downloads`).
- **Criterio de Salida / DoD:** `100 %` precisión en fechas límite de cronogramas `GENERAL`, `PLAME`, `SIRE`, `RENTA_ANUAL` y `BUENOS_CONTRIBUYENTES`.
- **Mensaje de Commit Checkpoint:** `feat(operations): add SUNAT schedules, 6-state tax semaphore and campaigns evidence engine`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F3-S2`.

### `F3-S2` — Presencia en Vivo Anti-Colisión (`Socket.IO`) y Flujo Jerárquico (`findings` + `direct_orders`)
- **Objetivo:** Implementar la presencia en vivo por RUC/portal con alerta anti-colisión (`presence:join`/`leave`/`collision_warn`), el flujo jerárquico Trabajador → Contador Principal (triaje + nota `BOSS_ESCALATION_NOTE`) → Jefe, la emisión de Órdenes Directas prioritarias (`NORMAL`/`URGENTE`/`CRITICA`) con acuse/evidencia, y alertas automáticas `EN_TRAMITE > umbral`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/server/realtime/presence-tracker.ts` (registro en RAM de sesiones activas por `clientId + portalCode` y limpieza al desconectar socket)
  - `apps/desktop/src/server/hierarchy/findings-orders-service.ts` (triaje filtrado, escalamiento, órdenes directas y métricas ejecutivas por trabajador/dígito)
  - `apps/desktop/src/server/routes/hierarchy.routes.ts` (`/api/v1/findings/*`, `/api/v1/orders/*`, `/api/v1/reports/executive`)
- **Pruebas Vitest Obligatorias:** `tests/server/presence-findings-orders.test.ts` (colisión entre dos usuarios, bloqueo de escalamiento directo saltando al Contador Principal cuando no corresponde y cierre obligatorio con evidencia en `direct_orders`).
- **Criterio de Salida / DoD:** Advertencia anti-colisión disparada en tiempo real y flujo jerárquico completo auditado en `audit_logs`.
- **Mensaje de Commit Checkpoint:** `feat(hierarchy): implement live anti-collision presence, findings triage and boss direct orders`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F3-S3`.

### `F3-S3` — UI Pantalla 5 (Tablero de Campañas, Semáforo Daltónico y Editor Anual SUNAT)
- **Objetivo:** Implementar la Pantalla 5 (`campaigns/`) con triple codificación accesible (color + icono SVG Lucide + texto), popover 1-clic de vinculación de constancias de `client_downloads` y editor anual tabular de cronogramas SUNAT (`DOC-05 §7.2`).
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/renderer/features/campaigns/CampaignsBoardCoordinator.tsx`
  - `apps/desktop/src/renderer/features/campaigns/CampaignSelectorHeader.tsx`, `ClientCampaignMatrix.tsx`, `SemaphoreBadge.tsx`
  - `apps/desktop/src/renderer/features/campaigns/LinkEvidencePopover.tsx` y `SunatScheduleEditorModal.tsx`
  - `apps/desktop/src/renderer/features/board-0-9/CollisionWarningDialog.tsx` (conexión visual con presencia anti-colisión)
- **Pruebas Vitest Obligatorias:** `tests/renderer/campaigns-ui.test.tsx` (renderizado de los 6 estados accesibles y restricción de edición de cronogramas a `OPERATIONAL_ADMIN` / `SUPERADMIN`).
- **Criterio de Salida / DoD:** Cero emojis, `data-testid` verificados y flujo completo descarga → vinculación en `< 30 s`.
- **Mensaje de Commit Checkpoint:** `feat(ui): implement Campaigns board, colorblind-safe semaphore and SUNAT schedule editor`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F3-S4`.

### `F3-S4` — UI Pantalla 6 (Centro Jerárquico Adaptativo) y Certificación Fase 3
- **Objetivo:** Implementar la Pantalla 6 adaptativa para Trabajador Contable, Contador Principal (aprobación 1-clic de Pases Temporales, triaje y asignación masiva de carteras por dígito/etiqueta `OMNILIFE`) y Jefe (Centro de Decisiones Finales filtrado + `+ Emitir Orden Directa`), cerrando la Fase 3 con pruebas responsivas multiresolución.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/renderer/features/hierarchy/HierarchyHubCoordinator.tsx`
  - `apps/desktop/src/renderer/features/hierarchy/WorkerOrdersAndFindingsView.tsx`, `TempPassApprovalQueue.tsx`, `FindingsTriageSplitView.tsx`
  - `apps/desktop/src/renderer/features/hierarchy/BulkPortfolioAssignModal.tsx`, `BossExecutiveDashboard.tsx`, `EmitDirectOrderModal.tsx`
- **Pruebas Vitest Obligatorias:** `tests/renderer/hierarchy-ui.test.tsx`, `tests/renderer/responsive-anti-overflow.test.tsx` (`1280x720`, `1366x768`, `1920x1080`) y regresión completa Fases 0–3.
- **Criterio de Salida / DoD:** Cero scroll horizontal en resoluciones objetivo, `100 %` DoD de Fase 3 certificado.
- **Mensaje de Commit Checkpoint:** `feat(ui): implement role-adaptive Hierarchy Hub, bulk assignment and certify Phase 3`
- **Rotación *Cold-Start*:** **OBLIGATORIA (`Rotación #8`)** al cerrar **Fase 3** antes de iniciar Fase 4 Comercial.

---

## 8. Fase 4 — Empaquetado Comercial Multi-Estudio (`F4-S1` a `F4-S3`)

### `F4-S1` — Migración Aditiva `002_commercial_branding.sql`, `Ed25519OfflineLicenseProvider`, `TRIAL`, Anti-Reloj y `EXPIRED_READONLY`
- **Objetivo:** Conectar el proveedor comercial offline `Ed25519` tras `ILicenseManager` (`DOC-06 §§3–6`), aplicando la migración aditiva `002_commercial_branding.sql` (con `PRE_MIGRATION` previo), implementando `TRIAL` (ancla `trial_anchor.dpapi`), reloj monotónico (`clock_anchor.dpapi`), vinculación suave `SOFT_BIND 168 h`, gracia de `7 días`, degradación ética `EXPIRED_READONLY` y middlewares Fastify `requireLicenseFeature` / `requireWriteAccess`.
- **Archivos Exactos a Crear / Modificar:**
  - `apps/desktop/src/server/db/migrations/002_commercial_branding.sql` (DDL aditivo de `DOC-06 §6.1`)
  - `apps/desktop/src/server/licensing/ed25519-offline-provider.ts` (verificación SPKI `Ed25519`, serialización canónica, `TRIAL`, `SOFT_BIND`, `EXPIRED_READONLY`)
  - `apps/desktop/src/main/security/dpapi-license-anchors.ts` (`trial_anchor.dpapi` + `clock_anchor.dpapi`)
  - `apps/desktop/src/server/routes/license.routes.ts` y `apps/desktop/src/server/middleware/license-guards.ts`
- **Pruebas Vitest Obligatorias:** `tests/server/license-ed25519.test.ts`, `tests/server/license-lifecycle-grace.test.ts`, `tests/server/license-clock-tamper.test.ts`, `tests/server/license-feature-flags.test.ts`.
- **Criterio de Salida / DoD:** Cero cambios en repositorios contables; degradación ética preserva lectura/exportación/`.ccbak`; bloqueo `100 %` de firmas adulteradas o retroceso de reloj.
- **Mensaje de Commit Checkpoint:** `feat(license): implement Ed25519 offline provider, 002 migration, trial/clock anchors and ethical grace`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F4-S2`.

### `F4-S2` — Herramienta Aislada `tools/license-keygen`, Portabilidad `.cctpl` / `.ccsched` y Marca Blanca Completa
- **Objetivo:** Construir la utilidad offline aislada del proveedor (`tools/license-keygen`) para emitir licencias `.lic` (`TRIAL`, `INICIAL`, `ESTUDIO_PRO`, `CORPORATIVA`, `FUNDADOR`), completar la personalización `brand_accent_hex` con validación WCAG `>= 4.5:1` en UI y habilitar exportación/importación portable de `import_templates` (`.cctpl`) y `sunat_schedules` (`.ccsched`) entre estudios.
- **Archivos Exactos a Crear / Modificar:**
  - `tools/license-keygen/index.ts` y `tools/license-keygen/README.md` (CLI cifrado para generar par `Ed25519`, firmar `.lic` y registrar bitácora local del emisor; excluido por `electron-builder.yml`)
  - `apps/desktop/src/server/portability/templates-schedules-portability.ts` (export/import JSON Zod reasignando `created_by` en destino)
  - `apps/desktop/src/renderer/features/admin/BrandAccentSelector.tsx` + `LicenseManagementCard.tsx` (carga `.lic` 1-clic y estado `TRIAL`/gracia)
- **Pruebas Vitest Obligatorias:** `tests/server/multi-studio-isolation.test.ts` (dos estudios paralelos independientes con distinto `studio_settings`, `VMK` y portabilidad `.cctpl`/`.ccsched`).
- **Criterio de Salida / DoD:** Aislamiento total de identidad y bóvedas entre dos estudios; licencia `FUNDADOR` activa en 1 clic sobre base piloto sin pérdida de datos.
- **Mensaje de Commit Checkpoint:** `feat(commercial): add isolated license-keygen CLI, portable templates/schedules and white-label accent`
- **Rotación *Cold-Start*:** No requerida; continuar hacia `F4-S3`.

### `F4-S3` — Perfiles Duales `dist:pilot` / `dist:commercial`, Auditoría Final y Playbook `< 30 Minutos`
- **Objetivo:** Consolidar los perfiles de compilación `npm run dist:pilot` y `npm run dist:commercial` en `electron-builder.yml`, validar exclusiones estrictas en ambos artefactos, probar actualización limpia de entorno Piloto (`PILOT_OPEN`) a `FUNDADOR` (`COMMERCIAL_SIGNED`), y certificar la batería íntegra de pruebas del proyecto.
- **Archivos Exactos a Crear / Modificar:**
  - `package.json` y `electron-builder.yml` (perfiles `dist:pilot` y `dist:commercial` + hooks `rebuild:electron` / `verify-build-hygiene`)
  - `apps/desktop/src/server/licensing/provider-factory.ts` (selección determinística por `CONTABCORE_LICENSE_MODE`)
  - `tests/build/package-hygiene.test.ts` (ampliación de aserciones para `tools/license-keygen` y llave privada `Ed25519`)
- **Pruebas Vitest Obligatorias:** Batería completa de regresión (`shared/`, `server/`, `security/`, `main/`, `renderer/`, `build/`) al `100 %` en verde tras la última edición (`0` omitidas).
- **Criterio de Salida / DoD:** Instaladores limpios con `SHA-256` verificable, `0` rastros de datos de prueba o llaves privadas, implantación comercial probada en `< 30 min`.
- **Mensaje de Commit Checkpoint:** `chore(release): finalize dual pilot/commercial builds and certify Phase 4 completion`
- **Rotación *Cold-Start*:** Hito final de cierre de proyecto; generar etiqueta o merge a `main` únicamente bajo orden expresa del propietario.

---

## 9. Tablero Vivo de Progreso y Checkpoints Git (`F0-S1` a `F4-S3`)

### 9.1 Tabla Maestra Viva de Estado de los 24 Sub-Lotes

| Sub-Lote | Fase | Título Operativo Resumido | Estado | Versión Plan | Commit SHA | Tests Pasados | Notas de Auditoría |
| :---: | :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **`F0-S1`** | Fase 0 | Git `develop`, `.gitignore`, Monorepo, ESLint y `audit-quality` | `COMPLETADO` | `v1.1` | `96655d4` | `6 / 6` | Monorepo npm, `.gitignore`/`.gitattributes`, `core.autocrlf=false`, ESLint 9, depcruise, `audit-quality` y 6 tests Vitest en `os.tmpdir()` al 100 % verde |
| **`F0-S2`** | Fase 0 | Capa DRY `packages/shared` (Módulo 11, 18 portales, roles, rutas) | `COMPLETADO` | `v1.2` | `b2ab884` | `23 / 23` | `@contabcore/shared` puro sin `node:fs`/`electron`, 18 portales, RBAC, rutas Windows `<=240`, `America/Lima`, `PEN`; `17` pruebas nuevas + `6` regresión |
| **`F0-S3`** | Fase 0 | Contratos Zod IPC/API/Socket, Arnés `os.tmpdir` y Electron base | `COMPLETADO` | `v1.3` | `43d10c8` | `29 / 29` | Contratos Zod compartidos, `createTempWorkspace`, shell `apps/desktop` (`sandbox: true`) y `better-sqlite3@^12.11.1` Dual ABI precompilado (`scripts/switch-sqlite-abi.mjs`, `node-v137` / `electron-v130`, `smoke:desktop` < `1 s`); `6` pruebas nuevas + `23` regresión; listo para Rotación *Cold-Start* #1 |
| **`F1-S1`** | Fase 1 | Motor SQLite WAL, `001_init.sql`, 18 portales y `PILOT_OPEN` | `COMPLETADO` | `v1.4` | `43672fa` | `36 / 36` | Motor SQLite WAL (`connection.ts`), `migrator.ts` (`SHA-256` + `PRE_MIGRATION`), `001_init.sql` fiel a `DOC-03` (`29` tablas, `2` triggers), semilla `18` portales (`RN-02`) y `PilotOpenLicenseProvider` (`RN-03`); `7` pruebas nuevas (`schema-constraints` + `sqlite-wal-concurrency` 20 lectores/200 escrituras/`db.backup()`) + `29` regresión |
| **`F1-S2`** | Fase 1 | Bóveda `AES-256-GCM` AAD, Handoff `DPAPI`, `Recovery Key` y Audit | `COMPLETADO` | `v1.5` | `e15f8f9` | `45 / 45` | `dpapi-vmk-store.ts` (handoff `MessagePort` + zeroización `fill(0)`), `vault-cipher.ts` (`HKDF-SHA256` + `AES-256-GCM` + AAD `clientId\|portalCode\|vaultEntryId\|vN`), `password-hasher.ts` (`scrypt` + bloqueo PIN 5 intentos), `recovery-key.ts` (`PBKDF2` 600k) y `audit-service.ts` (`UUIDv7` + cadena `SHA-256`); `9` pruebas nuevas (`vault-crypto`, `vault-aad-swap`, `audit-tamper`) + `36` regresión |
| **`F1-S3`** | Fase 1 | Servidor Fastify TLS, Socket.IO, Pairing 6 dígitos, mDNS y CRUD | `COMPLETADO` | `v1.6` | `884823a` | `49 / 49` | `tls-identity.ts` (`ECDSA P-256` ASN.1/DER puro sin `openssl.exe` + `Ed25519`), `tls-pinning-agent.ts` (`rejectUnauthorized: true` + `setCertificateVerifyProc`), `auth-middleware.ts` (`nextSyncSeq` + RBAC), `auth-pairing`, `studio-users`, `clients` (`client-queries.ts`), `vault-base` (`Zero Trust`) y `server/index.ts` (`UtilityProcess` + `Socket.IO` + mDNS + `graceful shutdown`); `4` pruebas nuevas (`tls-pinning` + `clients-rbac-api` `< 50 ms` sobre `2,000` empresas) + `45` regresión; lista para Rotación *Cold-Start* #2 |
| **`F1-S4`** | Fase 1 | Motor Importador Universal `ExcelJS`, Duplicados y `PRE_IMPORT` | `COMPLETADO` | `v1.7` | `bfd8beb` | `53 / 53` | Inspección multi-hoja `ExcelJS` + detección `.xls` OLE2 (`D0 CF 11 E0`), encabezados desplazados filas `2-3` / fusión 2 niveles, paleta RGB/tema, saneamiento forense completo de los 7 defectos (`60/60` comentarios `EXCEL_COMMENT`, espacios invisibles, fórmulas/`#REF!`, Módulo 11 vs `ULTIMO DIGITO`, DNI 7 dígitos, tokenizador sobrecargado), consola duplicados/upsert (`CONSERVAR_A`/`B`, `FUSIONAR_INTELIGENTE`, `UPSERT`, `OMITIR`), plantillas `import_templates`, respaldo obligatorio `PRE_IMPORT`, transacción `IMMEDIATE` con rollback íntegro, API REST RBAC e IPC local controlado; `4` pruebas nuevas (`importer-pilot-replica` `< 5 s` en `435` filas + `importer-duplicates-upsert`) + `49` regresión |
| **`F1-S5`** | Fase 1 | `WebContentsView`, `Blind Auto-Login`, `portals.config` y `will-download` | `COMPLETADO` | `v1.8` | `5043583` | `60 / 60` | Manifiesto 18 portales firmado `Ed25519` (`default-portals-config.ts` + `portals-catalog-data.ts`), rutas REST `portals-downloads.routes.ts` (`config`, `inject-payload` con equivalencia `SUNAFIL`->`SUNAT_SOL`, dual `#16` y bloqueo tras `RECHAZADA`, `health`, `downloads/register`), preload endurecido `preload-portal.ts` (`MutationObserver` anti-revelado, bloqueo `F12`/DevTools/`copy`/`cut`), motor `blind-login-injector.ts` (`framesInSubtree` cross-origin, React/Angular setter, zeroización `fill(0)`, pausa CAPTCHA sin `SUBMIT`), organizador `download-organizer.ts` (`.ccpart` atómico, colisiones, `America/Lima`, anti-traversal, PDF inline), `PortalViewManager` (`persist:ruc_<RUC>`, memoria `6/7-8/>8`, `setOverlayState`, `setWindowOpenHandler`, `before-input-event`) e IPC z-order (`portal-ipc.ts`); `7` pruebas nuevas (`blind-login-payload`, `blind-login-hardening`, `downloads-organizer`) + `53` regresión; lista para Rotación *Cold-Start* #3 -> capa UI Fase 1 |
| **`F1-S6`** | Fase 1 | UI Onboarding 1-Clic, Shell, `Ctrl+K`/`Ctrl+L` y `OverlayOcclusionGuard` | `COMPLETADO` | `v1.9` | `0fb4e6a` | `65 / 65` | Tokens AA/AAA (`tokens.css`), puente tipado (`desktop-bridge.ts`), store Zustand (`useAuthSessionStore.ts`), Onboarding 1-Clic PC Principal/Cliente/Recovery Key 4 dígitos (`OnboardingWizardCoordinator` + subcomponentes), Shell Persistente (`AppShellCoordinator`, `TopBar` con botón exclusivo `SERVER_MAIN`, `SidebarNav` filtrada por 5 roles, `OmniSearchModal` `Ctrl+K`, `PinLockScreen` `Ctrl+L` inmune a `Esc`) y `OverlayOcclusionProvider` pre-montaje; `5` pruebas nuevas UI (`webcontents-zorder-guard.test.tsx`) + `60` regresión |
| **`F1-S7`** | Fase 1 | UI Pantallas 1, 2 y 3 (Tablero `0-9`, Multi-Sesión y Ficha 360) | `COMPLETADO` | `v1.11` | `03c9c88 + b8dcf64` | `72 / 72` | `F1-S7A` (`03c9c88`): Tablero `0-9` y Multi-Sesión. `F1-S7B` (`b8dcf64`): Bóveda aislada por rol (`vault/`: `BlindActionRow`, `MemorySecretRevealRow`, `VaultAccessController`, `VaultHealthBadge`) + Pantalla 3 Ficha Integral 360 (`clients/`: `ClientDrawer360Coordinator`, `ClientHeaderControls`, `LifecycleModal`, `TabTaxSummary`, `TabVaultEntries`, `TabNotesTimeline`, `TabObligationsEvidences`, `TabDynamicFields`) + `client-360-store-types` + integración `AppShellCoordinator` / `OverlayOcclusionProvider`; `3` pruebas nuevas RBAC (`role-visibility-matrix.test.tsx`, `72 / 72` total). |
| **`F1-S8`** | Fase 1 | UI Pantalla 4 (Wizard Importador 4 Pasos y Consola Duplicados) | `COMPLETADO` | `v1.12` | `17b9997` | `76 / 76` | Pantalla 4 completa (`apps/desktop/src/renderer/features/importer/`: `importer-ui-types.ts`, `importer-wizard-helpers.ts`, `XlsConversionNotice.tsx`, `Step1SheetsHeaders.tsx`, `Step2ColorsDividers.tsx`, `Step3ColumnsTemplates.tsx`, `DuplicateConsoleSideBySide.tsx`, `MissingRucAndDniTray.tsx`, `Step4DryRunSummary.tsx`, `ImportWizardCoordinator.tsx`) + bridge/shell (`desktop-bridge.ts`, `AppShellCoordinator.tsx`) + suite `tests/renderer/importer-duplicates-ui.test.tsx` (`4` escenarios: RBAC estricto `SUPERADMIN`/`OPERATIONAL_ADMIN`, bloqueo `.xls` OLE2 + conversión LibreOffice, Wizard 4 pasos + campos dinámicos + plantillas + secretos enmascarados, Consola de 20 duplicados lado a lado + 18 filas sin RUC/Mod 11/DNI 7d/`#REF!` + compuerta `PRE_IMPORT`/`OFFLINE_READONLY` + manejo de rollback atómico); `build:desktop`, `smoke:desktop`, `format:check`, `audit:quality`, `typecheck`, `lint`, `check:deps` y `76 / 76` Vitest en verde. Continuar hacia `F1-S9` cierre MVP Fase 1 |
| **`F1-S9`** | Fase 1 | `seed:dev` aislado, build `dist:pilot` y Certificación DoD Fase 1 | `COMPLETADO` | `v1.13` | `9eb5b03` | `79 / 79` | Generador aislado `scripts/seed-dev.ts` (`25` empresas sintéticas RUCs `0..9` Módulo 11 + `5` roles + bóveda `AES-256-GCM` sin secretos en claro + Excel 3 hojas `CLAVE 26`/`EN TRAMITE`/`RTA 4TA`), compuerta `scripts/verify-build-hygiene.mjs`, empaquetado determinístico `001_init.sql` (`electron.vite.config.ts` + `migrator.ts`), perfil limpio `electron-builder.yml` + `scripts/build-pilot-release.mjs` (`dist:pilot` NSIS `x64` sin firma EV `signAndEditExecutable: false`, huella `SHA-256` oficial SmartScreen `$0`, `0` datos sintéticos en build), `tests/build/package-hygiene.test.ts` (`3` pruebas nuevas, `79 / 79` Vitest en verde) y certificación `5/5` DoD Fase 1 (`DOC-01 §9.2`). Rotación *Cold-Start* #5 obligatoria → Fase 2 |
| **`F2-S1`** | Fase 2 | Pases Temporales (`15m`/`30m`/`2h`/Turno), Visibilidad y Wipe `30 s` | `COMPLETADO` | `v1.14` | `f701e48` | `83 / 83` | Hub Socket.IO (`socket-hub.ts`: salas `user:`/`role:`/`device:` y emisores `pass:requested`/`resolved`/`revoked` en `< 1 s`), servicio transaccional (`temp-pass-service.ts`: máquina de estados `PENDIENTE`→`APROBADO`/`RECHAZADO`/`EXPIRADO`/`REVOCADO`, reloj servidor `America/Lima` con `19:00 PET` y tope nocturno `min(+2h, 23:59 PET)`, rehidratación de timers y `dispose()`), rutas `/api/v1/passes/*` (`passes.routes.ts`) + verificación viva `expires_at` y `TRUSTED_REMOTE_ADMIN` `ASSIGNED`/`GLOBAL` en `vault-base.routes.ts`, guardia `ClipboardGuard` `30 s` por hash `SHA-256` (`clipboard-guard.ts` + IPC Main), UI `TempPassRequestModal.tsx` (`OverlayOcclusionProvider`) y `TempPassCountdownBadge.tsx` integrados en bóveda; `4` pruebas nuevas (`passes-and-rbac.test.ts` + `pass-ttl.test.ts`, `83 / 83` Vitest en verde). Continuar hacia `F2-S2` |
| **`F2-S2`** | Fase 2 | Conmutación `LAN ↔ Tailscale` y Caché Offline `read-only` (`TTL 72h`) | `COMPLETADO` | `v1.15` | `bbdffda` | `89 / 89` | Conmutador automático `TransportSwitcher` (`transport-switcher.ts`: sondeo paralelo `2,000 ms`, prioridad `LAN` → `TAILSCALE` → `OFFLINE` + re-sondeo `15 s` + validación `Ed25519`), rutas `/api/v1/sync/snapshot`, `delta?cursor=` y `revocation-check` (`sync.routes.ts` + `auth-middleware.ts`), almacén `OfflineCacheStore` (`offline-cache-store.ts`: `DPAPI + PBKDF2 600,000` + `AES-256-GCM`, `TTL 72 h`, reloj monotónico anti-retroceso, copia `Object.freeze`, bloqueo duro `WORKER_SECRET_CACHE_FORBIDDEN` `RN-13` y sobrescritura física `0x00`), más guardias `contingency-guard.ts`, `ContingencyReadOnlyBanner.tsx`, `useAuthSessionStore.ts`, `AppShellCoordinator.tsx` y controles `disabled` offline en Ficha 360/Importador/Bóveda; `6` pruebas nuevas (`offline-cache.test.ts`, `revocation-purge.test.ts`, `contingency-readonly.test.tsx`, `89 / 89` Vitest en verde). Continuar hacia `F2-S3` |
| **`F2-S3`** | Fase 2 | Auto-Updater LAN (`boot_canary`) y Hot-Reload `portals.config.json` | `COMPLETADO` | `v1.16` | `d58ba72` | `93 / 93` | Dependencia oficial `electron-updater` (`^6.8.11`) en `apps/desktop/package.json`, servidor estático `/updates/*` anti-traversal + `POST /api/v1/updates/announce` `SHA-512` + `PUT /api/v1/portals/config` firmado `Ed25519` (`updates.routes.ts`, `socket-hub.ts`, `portals-downloads.routes.ts`, `server/index.ts`), motor cliente `lan-updater.ts` (`downloadAndVerifyLanUpdate` TLS Pinning + `BootCanaryManager` en `boot_canary.json` con rollback automático tras `2` fallos `< 30 s`), controlador `portal-hot-reload.ts` + `PortalViewManager.refreshPortalPolicies` sin cerrar ni recargar pestañas activas, y componente UI 3 pestañas `NotificationPopover.tsx` bajo `OverlayOcclusionProvider` + botón `Actualizar y Reiniciar` protegido offline; `4` pruebas nuevas (`lan-updater-hotreload.test.ts`, `notification-popover.test.tsx`, `31` archivos / `93 / 93` Vitest en verde). **Rotación *Cold-Start* #6 recomendada** antes de `F2-S4` |
| **`F2-S4`** | Fase 2 | Triple Respaldo `.ccbak` (PC Principal, USB Auto y Drive OAuth) | `COMPLETADO` | `v1.17` | `847a8f2` | `98 / 98` | Motor `.ccbak` en caliente (`ccbak-packager.ts` + `ccbak-types.ts` + `backup-history-repo.ts`: `createHotSqliteBackup`, `gzipSync`, `AES-256-GCM` + `PBKDF2 600,000` + `AAD` `CCBAK1` + `wrappedVmkRecovery`, escritura atómica `.tmp` → `.ccbak`, `SHA-256`, `0` texto plano y retención rotativa `14` copias); motor de restauración `< 15 min` (`disaster-restore.ts`: `CCBAK_INTEGRITY_FAILED` / `INVALID_RECOVERY_KEY` / `PRAGMA integrity_check === 'ok'`, respaldo preventivo `PRE_RESTORE`, re-envoltura Windows `DPAPI` `saveWrappedVmk` y limpieza `-wal`/`-shm`); watcher USB no privilegiado (`authorized-usb-watcher.ts` + `usb-volume-provider.ts`: CIM `DriveType=2` + `Win32_DiskDrive.SerialNumber` + `VolumeSerialNumber`, bloqueo estricto desconocidas/revocadas, copia atómica + re-lectura `SHA-256` y eventos `backup:usb_sync_*` en `socket-hub.ts` / `realtime.ts`); cliente Google Drive OAuth 2.0 PKCE `S256` (`google-drive-client.ts` + `drive-token-store.ts`: scope `drive.file`, tokens `AES-256-GCM` con `VMK`, `uploadType=resumable` y `enforceDriveRetention` `14d`/`4s`); y rutas REST `backups.routes.ts` en `server/index.ts` aplicando `RN-14` (`403 LOCAL_BACKUP_PC_MAIN_ONLY` en clientes) y matriz RBAC en `backup-restore-e2e.test.ts` + `backup-rbac.test.ts` (`5` pruebas nuevas, `33` archivos / `98 / 98` Vitest en verde). Continuar hacia `F2-S5` |
| **`F2-S5`** | Fase 2 | UI Pantallas 7 y 8 (Admin, Auditoría SHA-256 y Consola SQLite) | `COMPLETADO` | `v1.19` | `dd0e75e + 7cb9950` | `109 / 109` | `F2-S5A` (`dd0e75e`): Backend SQLite `TECH_SUPPORT` + Auditoría SHA-256 + Pantalla 8 (`diagnostics/`). `F2-S5B` (`7cb9950`): Adaptador `admin-bridge.ts` + `admin-types.ts`, Pantalla 7 (`admin/`: `AdminCenterCoordinator.tsx`, `ServerOneClickCard.tsx`, `PairingAndDevicesPanel.tsx`, `UsersPermissionsPanel.tsx`, `WhiteLabelSettingsForm.tsx`, `TripleBackupPanel.tsx`, `RestoreCcbakModal.tsx`, `UpdatesAndPortalsPanel.tsx`) con RBAC estricto en DOM, bloqueo `RN-14`, `isRolePolicyCombinationValid`, RUC Mod 11, WCAG `>= 4.5:1` y `OverlayOcclusionProvider`, desacoplamiento `ShellContentRouter.tsx` + `shell-bridge-handler.ts` (`AppShellCoordinator.tsx = 329` líneas), `admin-center-ui.test.tsx` (`4` pruebas nuevas, `36` archivos / `109 / 109` Vitest en verde) y Certificación `5/5` DoD Fase 2 (`DOC-01 §9.2`). **Rotación *Cold-Start* #7 obligatoria** → Fase 3 (`F3-S1`) |
| **`F3-S1`** | Fase 3 | Cronogramas SUNAT, Semáforo 6 estados y Motor de Campañas | `COMPLETADO` | `v1.20` | `bb900fe` | `112 / 112` | Contratos Zod `operations.ts` (`235` lín.), calculadora determinística `America/Lima` `semaphore-calculator.ts` (`6` estados y prioridad riesgo), gestor/importador CSV `sunat-schedules-repo.ts` + `sunat-schedules-csv.ts` (`GENERAL`, `BUENOS_CONTRIBUYENTES`, `PLAME`, `SIRE`, `RENTA_ANUAL`), motor de campañas `campaigns-service.ts` + `campaign-queries.ts` + tablero `board-09-service.ts` con validación `client_downloads` vs `client_id` (`400 EVIDENCE_CLIENT_MISMATCH`) y filtro `RN-05`, rutas REST v1 `operations-campaigns.routes.ts` registradas en `register-routes.ts` y suite `schedules-campaigns-semaphore.test.ts` (`3` pruebas nuevas, `37` archivos / `112 / 112` Vitest en verde). Continuar hacia `F3-S2` |
| **`F3-S2`** | Fase 3 | Presencia Anti-Colisión, Triaje Hallazgos y Órdenes Directas | `COMPLETADO` | `v1.21` | `CHECKPOINT_F3_S2` | `115 / 115` | Contratos Zod `hierarchy.ts` (`259` lín.) y `realtime.ts` (`128` lín.), presencia RAM `presence-tracker.ts` (`138` lín.) + `presence-socket-handlers.ts` (`124` lín.) en `socket-hub.ts`, flujo jerárquico Trabajador -> CPA -> Jefe (`findings-service.ts`, `findings-queries.ts`), órdenes directas con evidencia obligatoria (`direct-orders-service.ts`, `direct-orders-queries.ts`), reporte ejecutivo y alertas `EN_TRAMITE` (`executive-reports-service.ts`), rutas `hierarchy.routes.ts` (`308` lín.) registradas en `register-routes.ts` y suite `presence-findings-orders.test.ts` (`3` pruebas nuevas, `38` archivos / `115 / 115` Vitest en verde). Continuar hacia `F3-S3` |
| **`F3-S3`** | Fase 3 | UI Pantalla 5 (Campañas, Semáforo Daltónico y Editor Cronograma) | `PENDIENTE` | `v1.0` | `SIN_COMMIT` | `0 / 0` | Triple codificación accesible |
| **`F3-S4`** | Fase 3 | UI Pantalla 6 (Centro Jerárquico) y Certificación DoD Fase 3 | `PENDIENTE` | `v1.0` | `SIN_COMMIT` | `0 / 0` | Rotación *Cold-Start* #8 obligatoria |
| **`F4-S1`** | Fase 4 | Migración `002`, `Ed25519Provider`, `TRIAL`, Anti-Reloj y `EXPIRED_READONLY` | `PENDIENTE` | `v1.0` | `SIN_COMMIT` | `0 / 0` | Mantiene intacta `001_init.sql` |
| **`F4-S2`** | Fase 4 | CLI `tools/license-keygen`, Portabilidad `.cctpl`/`.ccsched` y Marca Blanca | `PENDIENTE` | `v1.0` | `SIN_COMMIT` | `0 / 0` | Valida transición `FUNDADOR` |
| **`F4-S3`** | Fase 4 | Perfiles `dist:pilot`/`dist:commercial`, Higiene Final y Playbook `< 30m` | `PENDIENTE` | `v1.0` | `SIN_COMMIT` | `0 / 0` | Cierre de Fase 4 Comercial |

### 9.2 Historial de Revisiones del Plan Maestro Vivo

| Versión Plan | Fecha | Sub-Lote Cerrado | Resumen del Avance Certificado |
| :---: | :---: | :---: | :--- |
| **`v1.0`** | `2026-11-28` | Línea Base Pre-Fase 0 | Emisión inicial certificada con 24 sub-lotes (`F0-S1` a `F4-S3`), reconciliación técnica IPC/ABI y tablero vivo inicializado en `PENDIENTE`. |
| **`v1.1`** | `2026-11-29` | `F0-S1` | Cierre certificado de `F0-S1` (`96655d4`): Git inicializado en `develop` (`core.autocrlf=false`), `.gitignore` blindado, `.gitattributes` LF, workspaces npm, TypeScript strict, ESLint 9, Prettier, `dependency-cruiser`, `scripts/audit-quality.mjs` y `6 / 6` pruebas Vitest aprobadas en `os.tmpdir()`. |
| **`v1.2`** | `2026-11-29` | `F0-S2` | Cierre certificado de `F0-S2` (`b2ab884`): `@contabcore/shared` puro sin `node:fs`/`electron` (`ruc-validator`, `constants` 18 portales, `roles-matrix`, `path-sanitizer`, `lima-date-currency`), resolución workspace y `23 / 23` pruebas Vitest en verde (`DEPCRUISE_TARGETS=packages,scripts,tests`). |
| **`v1.3`** | `2026-11-29` | `F0-S3` | Cierre certificado de `F0-S3` (`43d10c8`) y completitud de Fase 0: contratos Zod (`license`, `portals`, `ipc`, `api`, `realtime`), arnés `createTempWorkspace`, shell `apps/desktop` (Electron 33 + React 19 + Tailwind v4 + `electron-vite`), `better-sqlite3@^12.11.1` Dual ABI precompilado mediante `scripts/switch-sqlite-abi.mjs` (`node-v137` / `electron-v130`, `smoke:desktop` en `< 1 s`), `DEPCRUISE_TARGETS=packages,apps,scripts,tests` sin violaciones y `29 / 29` pruebas Vitest aprobadas. Lista para Rotación *Cold-Start* #1 -> Fase 1 (`F1-S1`). |
| **`v1.4`** | `2026-11-29` | `F1-S1` | Cierre certificado de `F1-S1` (`43672fa`): motor SQLite WAL (`connection.ts` con `?mode=ro`, `runImmediateTransaction`, `db.backup()` y `wal_checkpoint(TRUNCATE)`), `migrator.ts` con validación `SHA-256` y respaldo `PRE_MIGRATION`, esquema completo `001_init.sql` (`29` tablas, Módulo 11, `ultimo_digito STORED`, `posible_retorno`, triggers `append-only`), semilla idempotente de `18` portales en `portal_definitions` (`RN-02`), `PilotOpenLicenseProvider` (`11/11` *feature flags* en `PILOT_OPEN`), `build:desktop`/`typecheck`/`lint`/`check:deps`/`audit:quality` en verde y `36 / 36` pruebas Vitest aprobadas (`20` lectores paralelos + `200` escrituras `IMMEDIATE` + backup concurrente sin `SQLITE_BUSY`). |
| **`v1.5`** | `2026-11-29` | `F1-S2` | Cierre certificado de `F1-S2` (`e15f8f9`): capa criptográfica pura `node:crypto` sin dependencias externas (`dpapi-vmk-store.ts` con adaptador `DpapiBackend` inyectable, escritura atómica `vmk.dpapi` y handoff `MessagePort` con limpieza `fill(0)`; `vault-cipher.ts` con `HKDF-SHA256`, `AES-256-GCM`, `AAD` estricto por empresa/portal/fila/versión y rotación de llave; `password-hasher.ts` con `scrypt` `N=32768`, `timingSafeEqual` y bloqueo progresivo de PIN al 5.º fallo; `recovery-key.ts` de `256 bits` con verificación de últimos 4 dígitos y envoltura `PBKDF2-HMAC-SHA256` `600,000` iteraciones; `audit-service.ts` `append-only` con `UUIDv7` y cadena `SHA-256` verificable). `0` texto plano SOL en `.sqlite`/`.sqlite-wal`, detección exacta de alteración/hueco en `seq = 42`, `build:desktop`/`typecheck`/`lint`/`check:deps`/`audit:quality` en verde y `45 / 45` pruebas Vitest aprobadas (`9` nuevas + `36` regresión). |
| **`v1.6`** | `2026-11-29` | `F1-S3` | Cierre certificado de `F1-S3` (`884823a`): servidor embebido TLS (`fastify` + `socket.io` + `bonjour-service` mDNS en `apps/desktop/src/server/index.ts` con soporte `UtilityProcess`, aviso `system:server_stopping` y `wal_checkpoint(TRUNCATE)`), identidad X.509 v3 `ECDSA P-256` ASN.1/DER pura + `Ed25519` (`tls-identity.ts`), agente `tls-pinning-agent.ts` (`rejectUnauthorized: true`, huella exacta `SHA-256` + `createElectronCertificateVerifyProc`), sesiones opacas firmadas `Ed25519` + `sync_seq` monotónico + RBAC *Zero Trust* (`auth-middleware.ts`), rutas v1 (`auth-pairing.routes.ts` con emparejamiento de 6 dígitos un solo uso/`TTL 5 min`/`3` intentos y revocación inmediata; `studio-users.routes.ts`; `clients.routes.ts` + `client-queries.ts` con Módulo 11, múltiples `EN_TRAMITE`, `posible_retorno`, notas, etiquetas y campos dinámicos; `vault-base.routes.ts` sin secretos en claro en `entries` y `reveal` auditado). Verificado contra MitM real, aislamiento de 5 roles, consulta `< 50 ms` sobre `2,000` empresas, `build:desktop`/`format:check`/`audit:quality`/`typecheck`/`lint`/`check:deps` en verde y `49 / 49` pruebas Vitest aprobadas (`4` nuevas + `45` regresión). Lista para Rotación *Cold-Start* #2 -> `F1-S4`. |
| **`v1.7`** | `2026-11-29` | `F1-S4` | Cierre certificado de `F1-S4` (`bfd8beb`): Motor Importador Universal `ExcelJS` en `apps/desktop/src/server/importer/` (`excel-inspector`, `column-mapper`, `importer-colors`, `forensic-sanitizer`, `observation-tokenizer`, `duplicates-resolver`, `existing-client-snapshot`, `import-committer`, `import-client-persister`, `import-templates-repo`, `importer-types`), rutas RBAC `importer.routes.ts` montadas en `server/index.ts` y lector IPC local `local-excel-ipc.ts`. Sanea determinísticamente los 7 defectos piloto (`60/60` `cell.note` texto/`RichText` con hoja/celda, `7` espacios invisibles/NBSP, `24` fórmulas sin `#REF!` en SQLite, `5` recálculos Módulo 11, `18` sin RUC, `20` duplicados fusionados y tokenizador sobrecargado `PRICO`/`FRACC`/`SIRE`/`ACREDIT.MYPE`/`PDT 710`/`PLAME`/`OMNILIFE`), protege encabezados/previews sin filtrar secretos, ejecuta respaldo `PRE_IMPORT` (`RN-18`) y rollback `100 %` atómico en error; `build:desktop`/`format:check`/`audit:quality`/`typecheck`/`lint`/`check:deps` en verde y `53 / 53` pruebas Vitest aprobadas (`4` nuevas + `49` regresión). |
| **`v1.8`** | `2026-11-29` | `F1-S5` | Cierre certificado de `F1-S5` (`5043583`): Motor Multi-Portal `WebContentsView`, `Blind Auto-Login`, `portals.config.json` firmado `Ed25519`, preload endurecido dual (`preload-portal.js`) y Organizador Automático de Descargas `will-download`. Cubre los 18 portales canonificados sobre `@contabcore/shared` (`portals-catalog-data.ts` + `default-portals-config.ts`), endpoints REST seguros (`GET /api/v1/portals/config`, `POST /api/v1/vault/client/:id/inject-payload`, `PATCH /api/v1/vault/entries/:id/health`, `POST /api/v1/downloads/register`, `GET /api/v1/downloads/client/:id`), aislamiento por partición `persist:ruc_<RUC>`, política de memoria multi-pestaña (`6/7-8/>8`), `OverlayOcclusionGuard` z-order (`setVisible`), captura `before-input-event`, zeroización `fill(0)` de secretos, pausa CAPTCHA sin `SUBMIT`, archivado PDF inline y `.ccpart` atómico con anti *path-traversal* y `SHA-256`; `build:desktop`, `smoke:desktop` (`Electron 33` ABI), `format:check`, `audit:quality`, `typecheck`, `lint`, `check:deps` en verde y `60 / 60` pruebas Vitest aprobadas (`7` nuevas + `53` regresión). Lista para Rotación *Cold-Start* #3 -> capa UI Fase 1. |
| **`v1.9`** | `2026-11-29` | `F1-S6` | Cierre certificado de `F1-S6` (`0fb4e6a`): Primera entrega de la capa UI React + Tailwind CSS AA/AAA sin emojis (`lucide-react`). Implementa sistema de tokens en `tokens.css`/`index.css`, puente seguro `createDesktopBridge` (`desktop-bridge.ts`), store `useAuthSessionStore`, Asistente Onboarding 1-Clic (`OnboardingWizardCoordinator` + `RoleSelectStep`, `ServerSetupSteps` con Módulo 11 y contraste WCAG `>= 4.5:1`, `RecoveryKeyCeremonyStep` con autolimpieza `30 s` y verificación de últimos 4 dígitos, `ClientPairingSteps` 6 dígitos + TLS Pinning), Shell Persistente (`AppShellCoordinator`, `TopBar` con botón `SERVER_MAIN` exclusivo `topbar-server-1click-btn`, `SidebarNav` colapsable filtrada por 5 roles, `OmniSearchModal` `Ctrl+K`, `PinLockScreen` `Ctrl+L` inmune a `Esc` con fallback al 5.º fallo) y `OverlayOcclusionProvider` garantizando `portal.setPortalOverlayState({ occluded: true })` previo al montaje DOM y conteo anidado; `build:desktop`, `smoke:desktop` (`Electron 33`, `300 ms`), `format:check`, `audit:quality` (`EMOJI_VIOLATIONS=0`, `OVER_LIMIT_FILES=0`), `typecheck`, `lint`, `check:deps` en verde y `65 / 65` pruebas Vitest (`5` UI nuevas + `60` regresión). |
| **`v1.10`** | `2026-11-29` | `F1-S7A` (1/2 de `F1-S7`) | Cierre certificado de `F1-S7A` (`03c9c88`): Implementación de Pantalla 1 (`apps/desktop/src/renderer/features/board-0-9/`: `DailyBoardCoordinator`, `BoardFiltersBar`, `DigitGroupedList`, `DynamicClientsTable`, `ClientRowActions`, `board-filters`) y Pantalla 2 (`apps/desktop/src/renderer/features/portals/`: `MultiSessionCoordinator`, `CompanyTabsBar`, `PortalViewportAnchor`, `PortalContextBanner`, `DualPortalSelector16`, `PortalToolsRail`), más `useWorkspaceStore` / `workspace-tab-policy`, ampliación de `desktop-bridge.ts` (`launchBlindPortal`, `reinjectPortalCredentials`), `useOptionalOverlayOcclusion` e integración en `AppShellCoordinator`. Cubre pestañas `Activos`/`En Trámite`/`Renta 4ta`/`Suspendidos y Bajas`, chip `filter-posible-retorno`, bloqueo `Solo Mi Cartera` en `ACCOUNTANT_WORKER` (`RN-05`), densidad compacta `34 px` con `Enter`/`Doble Clic`/`Shift+Enter`, los `18` portales en rail con selector dual `#16` (`RNP/OSCE | SENCICO`), política de memoria (`1..6`/`<Moon />` `7..8`/`> 8`), `ResizeObserver` en enteros `Math.round`, lienzo neutro ante `OverlayOcclusionProvider` y separación estricta de botones por rol sin secretos en DOM; `build:desktop`, `smoke:desktop` (`292 ms`), `format:check`, `audit:quality`, `typecheck`, `lint`, `check:deps` en verde y `69 / 69` pruebas Vitest (`4` UI nuevas en `board-and-multisession.test.tsx` + `65` regresión). Pendiente `F1-S7B` (Pantalla 3 Ficha 360 + Bóveda + `role-visibility-matrix.test.tsx`). |
| **`v1.11`** | `2026-11-29` | `F1-S7B` (cierre de `F1-S7`) | Cierre completo y certificado de `F1-S7` (`b8dcf64` sobre base `03c9c88`): Controles compartidos de Bóveda RBAC (`apps/desktop/src/renderer/features/vault/`: `BlindActionRow`, `MemorySecretRevealRow`, `VaultAccessController`, `VaultHealthBadge`) con aislamiento Zero-Leak DOM, auto-enmascarado en memoria a los `30 s`, autolimpieza de portapapeles en `30 s` y expiración/revocación de Pase Temporal en `< 1 s`; Pantalla 3 — Ficha Integral 360 (`apps/desktop/src/renderer/features/clients/`: `ClientDrawer360Coordinator`, `ClientHeaderControls`, `LifecycleModal`, `TabTaxSummary`, `TabVaultEntries`, `TabNotesTimeline`, `TabObligationsEvidences`, `TabDynamicFields`) con 5 pestañas, `posible_retorno` ligado a `SUSPENDIDO_TEMPORAL` (`RF-08`), insignia de comentarios Excel (`Origen: <hoja>!<celda>`), formatos moneda `S/` (`formatPenCurrency`), bloqueo completo a `TECH_SUPPORT` y guardia `OverlayOcclusionProvider` estable por referencias; extensión de `useWorkspaceStore`, `client-360-store-types.ts`, `desktop-bridge.ts` (`revealVaultSecret`, `requestTempPass`, `updateClientLifecycle`, `openDownloadedFile`), `OverlayOcclusionProvider.tsx` y conexión bidireccional en `AppShellCoordinator`. Incluye matriz de visibilidad por rol en `tests/renderer/role-visibility-matrix.test.tsx` (`3` escenarios RBAC / Ficha 360 / Z-Order); `build:desktop`, `smoke:desktop`, `format:check`, `audit:quality`, `typecheck`, `lint`, `check:deps` y `72 / 72` pruebas Vitest en verde. Estado del Plan avanza a `10 / 24` y se recomienda Rotación *Cold-Start* #4 antes de iniciar `F1-S8`. |
| **`v1.12`** | `2026-11-30` | `F1-S8` (UI Pantalla 4 Wizard Importador 4 Pasos) | Cierre completo y certificado de `F1-S8` (`17b9997` sobre base `b8dcf64`): Implementación integral de Pantalla 4 — Asistente Universal de Importación Excel 4 Pasos en `apps/desktop/src/renderer/features/importer/` (`importer-ui-types.ts`, `importer-wizard-helpers.ts`, `XlsConversionNotice.tsx`, `Step1SheetsHeaders.tsx`, `Step2ColorsDividers.tsx`, `Step3ColumnsTemplates.tsx`, `DuplicateConsoleSideBySide.tsx`, `MissingRucAndDniTray.tsx`, `Step4DryRunSummary.tsx`, `ImportWizardCoordinator.tsx`), manteniendo frontera estricta `renderer` sin imports de `main/` ni `server/`, enmascaramiento de credenciales en Paso 3 (`******`) y Consola de Duplicados (`(Presente — Cifrada al grabar)`), guardia RBAC en DOM para `SUPERADMIN` y `OPERATIONAL_ADMIN`, bloqueo seguro de binarios `.xls` OLE2 (`LEGACY_XLS_DETECTED` + conversión local LibreOffice `$0/mes`), consola Lado a Lado con las `5` acciones (`Conservar A`, `Conservar B`, `Fusionar Inteligente (Recomendado)`, `Actualizar Existente (Upsert)`, `Omitir Ambas`), sub-bandeja interactiva RUC Módulo 11 (`isValidRucMod11`) / `EN_TRAMITE` / confirmación explícita DNI `7` dígitos (`0xxxxxxx`) / aviso `#REF!` y compuerta `PRE_IMPORT` (`RN-18`) + `OFFLINE_READONLY`. Integración en `desktop-bridge.ts` (`selectAndInspectExcel`, `runImportDryRun`, `commitImportBatch`, `listImportTemplates`, `saveImportTemplate`) y `AppShellCoordinator.tsx`, más suite `tests/renderer/importer-duplicates-ui.test.tsx` (`4` pruebas, `76 / 76` total Vitest). `build:desktop`, `smoke:desktop`, `format:check`, `audit:quality`, `typecheck`, `lint`, `check:deps` y `76 / 76` en verde; Estado del Plan avanza a `11 / 24` hacia `F1-S9`. |
| **`v1.13`** | `2026-11-30` | `F1-S9` (Cierre MVP Fase 1) | Cierre completo y certificación integral de la **Fase 1 — MVP Presentable de Producción Real** (`9eb5b03` sobre base `17b9997`): Dependencias dev (`electron-builder`, `tsx`), generador aislado `scripts/seed-dev.ts` (`RN-02`, nunca importado por `apps/` ni `packages/`, `25` empresas sintéticas RUCs `0..9` Módulo 11, `5` roles RBAC, `15` credenciales cifradas `AES-256-GCM` sin texto plano en `.sqlite` y libro `datos_prueba_anonimizados/cartera_sintetica_dev.xlsx` de 3 hojas `CLAVE 26`/`EN TRAMITE`/`RTA 4TA`), compuerta `scripts/verify-build-hygiene.mjs` (`auditPackagingConfig`, `auditBuildOutputDirectory`, `--require-unpacked`), copia y resolución determinística de `001_init.sql` (`apps/desktop/electron.vite.config.ts` + `migrator.ts` + `extraResources`), perfil limpio `electron-builder.yml` (`npmRebuild: false`, `asarUnpack: ["**/*.node"]`, `signAndEditExecutable: false`, exclusiones `!scripts/**`, `!datos_prueba_anonimizados/**`, `!tools/**`, `!**/*.xlsx`, `!**/*.sqlite*`, `!**/*.env*`, `!**/*.key`, etc.) y orquestador `scripts/build-pilot-release.mjs` (`dist:pilot` con `CONTABCORE_LICENSE_MODE=PILOT_OPEN`, instalador NSIS `ContabCore-Studio-Pilot-Setup-0.1.0.exe` + `latest.yml`, huella `SHA-256` oficial SmartScreen `$0` y restauración automática `rebuild:node`), además de suite `tests/build/package-hygiene.test.ts` (`3` pruebas nuevas, `24` archivos / `79 / 79` pruebas Vitest en verde). Certificados los 5 criterios DoD de Fase 1 (`DOC-01 §9.2`): arranque limpio `< 3 s` sin `seed:dev`, réplica piloto ~435 filas/`60/60` comentarios, concurrencia `15+` clientes WAL sin `SQLITE_BUSY`, Acceso Ciego `WebContentsView` + `will-download` sin secretos en DOM/logs y ausencia total de texto plano en `.sqlite`. Estado del Plan avanza a `12 / 24` y queda lista la **Rotación Cold-Start #5 obligatoria** antes de iniciar Fase 2 (`F2-S1`). |
| **`v1.14`** | `2026-11-30` | `F2-S1` (Pases Temporales, Socket.IO y Wipe `30 s`) | Cierre completo y certificado de **`F2-S1`** (`f701e48` sobre base `9eb5b03`): Implementación integral del ciclo de vida de Pases Temporales (`SocketHub` en `apps/desktop/src/server/realtime/socket-hub.ts` con salas autenticadas `user:<id>`/`role:<rol>`/`device:<id>` y emisores tipados `pass:requested`/`pass:resolved`/`pass:revoked` en `< 1 s`; `TempPassService` en `apps/desktop/src/server/vault/temp-pass-service.ts` implementando `PENDIENTE` → `APROBADO`/`RECHAZADO` y `APROBADO` → `EXPIRADO`/`REVOCADO`, cálculo servidor `America/Lima` para `15_MIN`/`30_MIN`/`2_HOURS`/`END_OF_SHIFT` con `19:00 PET` y tope nocturno `min(+2h, 23:59 PET)`, rehidratación de timers y `dispose()`; rutas REST `/api/v1/passes/*` en `passes.routes.ts` más validación en vivo de `expires_at` y `TRUSTED_REMOTE_ADMIN` `ASSIGNED`/`GLOBAL` en `vault-base.routes.ts` y `auth-middleware.ts`; `ClipboardGuard` en `apps/desktop/src/main/security/clipboard-guard.ts` reteniendo únicamente `SHA-256` del secreto con autolimpieza a `30,000 ms` y `wipeNowIfStillSecret()` conectado vía IPC/`Ctrl+L`; componentes UI `TempPassRequestModal.tsx` protegido por `OverlayOcclusionProvider` y `TempPassCountdownBadge.tsx` conectados en `VaultAccessController.tsx`, `MemorySecretRevealRow.tsx`, `desktop-bridge.ts` y `AppShellCoordinator.tsx`), además de suites `tests/security/passes-and-rbac.test.ts` y `tests/security/pass-ttl.test.ts` (`4` pruebas nuevas, `26` archivos / `83 / 83` pruebas Vitest en verde). Estado del Plan avanza a `13 / 24` hacia `F2-S2`. |
| **`v1.15`** | `2026-11-30` | `F2-S2` (Red Híbrida `LAN ↔ Tailscale` y Caché Offline `read-only`) | Cierre completo y certificado de **`F2-S2`** (`bbdffda` sobre base `f701e48`): Conmutación automática transparente `LAN ↔ Tailscale` en `apps/desktop/src/main/network/transport-switcher.ts` (`TransportSwitcher` con sondeo paralelo estricto a `2,000 ms`, prioridad `LAN`, conmutación a `TAILSCALE`, reintento rápido y transición `OFFLINE` con re-sondeo pasivo `15,000 ms`, firma `Ed25519` validada en actualización de endpoints y limpieza en `dispose()`); endpoints unidireccionales Servidor → Cliente en `apps/desktop/src/server/routes/sync.routes.ts` (`GET /api/v1/sync/snapshot`, `GET /api/v1/sync/delta?cursor=<seq>` con `revokedClientIds` y `GET /api/v1/sync/revocation-check` detectando `USER_INACTIVE`, `DEVICE_REVOKED`, `SESSION_REVOKED`, `POLICY_DISABLED` sobre firma `Ed25519`), bloqueando `TECH_SUPPORT` (`403`) y aislando estrictamente `ACCOUNTANT_WORKER` sin secretos (`vaultEntries: []`); almacén `OfflineCacheStore` en `apps/desktop/src/main/offline/offline-cache-store.ts` cifrado con doble factor Windows `DPAPI` + `PBKDF2-HMAC-SHA256` (`600,000` iteraciones) + `AES-256-GCM`, verificación `TTL 72 h` y reloj monotónico anti-retroceso (`> 5 min`), copia inmutable `Object.freeze` sin mutaciones offline (`RN-13`), rechazo `WORKER_SECRET_CACHE_FORBIDDEN`, `applyServerDelta`, `reconcileOnReconnect` y purga física con sobrescritura `0x00`; más capa UI/contingencia en `contingency-guard.ts`, `ContingencyReadOnlyBanner.tsx` (`data-testid="contingency-readonly-banner"`, botón `contingency-retry-btn`, modal de purga), `useAuthSessionStore.ts`, `TopBar.tsx`, `AppShellCoordinator.tsx`, `desktop-bridge.ts`, `preload-app.ts` y bloqueos `disabled` + `OFFLINE_READONLY_TOOLTIP` en Ficha 360 / Bóveda / Importador / Tablero / Multi-Sesión, además de suites `tests/security/offline-cache.test.ts`, `tests/security/revocation-purge.test.ts` y `tests/renderer/contingency-readonly.test.tsx` (`6` pruebas nuevas, `29` archivos / `89 / 89` pruebas Vitest en verde). Estado del Plan avanza a `14 / 24` hacia `F2-S3`. |
| **`v1.16`** | `2026-11-30` | `F2-S3` (Auto-Updater LAN `boot_canary` y Hot-Reload `Ed25519`) | Cierre completo y certificado de **`F2-S3`** (`d58ba72` sobre base `bbdffda`): Integración de `electron-updater` (`^6.8.11`) compatible con `electron-vite`; parser puro `parseLatestYml` (`packages/shared/src/utils/latest-yml.ts`) + contratos IPC `UPDATE_TRIGGER_INSTALL`/`system:update-available`/`portals:config-updated` (`packages/shared/src/contracts/ipc.ts`); resumen criptográfico `file-digest.ts`, emisores `emitUpdateAvailable` / `emitPortalsConfigUpdated` en `socket-hub.ts` y rutas `apps/desktop/src/server/routes/updates.routes.ts` (`GET /updates/*` con whitelist `latest.yml`/`*.exe`/`*.blockmap` y defensa anti path-traversal `400/403`, `POST /api/v1/updates/announce` exclusivo `SUPERADMIN` con verificación `SHA-512` y auditoría `SYSTEM_UPDATE_PUBLISHED`, y `PUT /api/v1/portals/config` firmado `Ed25519` persistiendo en `portal_definitions` vía `runImmediateTransaction` y actualizando `GET /api/v1/portals/config`); módulo cliente `apps/desktop/src/main/updater/lan-updater.ts` (`downloadAndVerifyLanUpdate` sobre TLS Pinning borrando binarios corruptos ante `UPDATE_SHA512_MISMATCH`, `BootCanaryManager` sobre `boot_canary.json` con rollback automático ante `2` fallos consecutivos en `< 30,000 ms`, `configureLanElectronUpdater`); controlador `PortalHotReloadController` (`portal-hot-reload.ts`) + `PortalViewManager.refreshPortalPolicies` aplicando selectores `Ed25519` en memoria sin cerrar ni recargar pestañas `WebContentsView`; y centro `NotificationPopover.tsx` (`Urgentes`, `Operativas`, `Sistema` con versión LAN y botón `Actualizar y Reiniciar` deshabilitado en `OFFLINE` vía `getMutationGuardProps`, protegido por `OverlayOcclusionProvider` antes del montaje) integrado en `TopBar.tsx`, `AppShellCoordinator.tsx`, `useAuthSessionStore.ts`, `desktop-bridge.ts`, `preload-app.ts` y `main/index.ts`, además de suites `tests/server/lan-updater-hotreload.test.ts` (`3` pruebas) y `tests/renderer/notification-popover.test.tsx` (`1` prueba UI Z-Order). Validados `build:desktop`, `rebuild:electron` + `smoke:desktop` (`SMOKE_BOOT_OK ELAPSED_MS=304`), `format:check`, `audit:quality`, `typecheck`, `tsc -p apps/desktop/tsconfig.json --noEmit`, `lint`, `check:deps` y `31` archivos / `93 / 93` Vitest en verde. Estado del Plan avanza a `15 / 24` y queda lista la **Rotación Cold-Start #6 recomendada** antes de iniciar `F2-S4`. |
| **`v1.17`** | `2026-11-30` | `F2-S4` (Triple Respaldo `.ccbak` y Restauración `< 15 min`) | Cierre completo y certificado de **`F2-S4`** (`847a8f2` sobre base `d58ba72`): Motor unificado de Triple Respaldo cifrado `.ccbak` (`apps/desktop/src/server/backups/ccbak-packager.ts`, `ccbak-types.ts`, `backup-history-repo.ts`: snapshot en caliente `createHotSqliteBackup`, compresión `gzipSync`, cifrado `AES-256-GCM` derivado con `PBKDF2-HMAC-SHA256` `600,000` iteraciones desde `Recovery Key`, cabecera `CCBAK1` + checksum + `AAD` + `wrappedVmkRecovery`, escritura atómica `.tmp` → rename, `0` bytes en claro, `inspectCcbakHeader`, `verifyCcbakSha256`, asiento `BACKUP_LOCAL_CREATED` en `audit_logs` y poda automática de `14` copias locales); asistente de Restauración ante Desastre `OBJ-06` (`apps/desktop/src/server/backups/disaster-restore.ts`: validación `CCBAK1` y `SHA-256` con `CCBAK_INTEGRITY_FAILED` ante 1 byte alterado, `INVALID_RECOVERY_KEY` ante llave incorrecta sin tocar destino, verificación `PRAGMA integrity_check === 'ok'`, respaldo preventivo `PRE_RESTORE`, re-envoltura `VMK` con Windows `DPAPI` mediante `saveWrappedVmk` y limpieza de `-wal`/`-shm`); watcher Windows no privilegiado de USB autorizadas (`apps/desktop/src/main/usb/authorized-usb-watcher.ts` y `usb-volume-provider.ts`: CIM/PowerShell `Win32_LogicalDisk` `DriveType=2` + `Win32_DiskDrive.SerialNumber` + `VolumeSerialNumber`, ignorando USB no registradas o revocadas con `0` bytes escritos, copia atómica `.tmp` → `.ccbak` con re-lectura verificada `SHA-256`, `BACKUP_USB_VERIFIED` y eventos `backup:usb_sync_started`/`completed`/`failed` en `packages/shared/src/contracts/realtime.ts` y `apps/desktop/src/server/realtime/socket-hub.ts`); cliente Google Drive OAuth 2.0 PKCE `S256` (`apps/desktop/src/server/backups/google-drive-client.ts` y `drive-token-store.ts`: loopback `127.0.0.1`, scope `drive.file`, tokens cifrados `AES-256-GCM` derivados de `VMK`, `ensureBackupFolder` `ContabCore_Backups`, `uploadCcbakResumable` y `enforceDriveRetention` `14` diarios / `4` semanales); y rutas REST `apps/desktop/src/server/routes/backups.routes.ts` montadas en `apps/desktop/src/server/index.ts` (`auth-middleware.ts`) imponiendo `RN-14` (`403 LOCAL_BACKUP_PC_MAIN_ONLY` fuera de `SERVER_MAIN` sin aprobación `SUPERADMIN`) y matriz RBAC de los 5 roles, además de suites `tests/server/backup-restore-e2e.test.ts` (`4` pruebas) y `tests/server/backup-rbac.test.ts` (`1` prueba integral). Validados `build:desktop`, `rebuild:electron` + `smoke:desktop` (`SMOKE_BOOT_OK ELAPSED_MS=286`), `format:check`, `audit:quality`, `typecheck`, `tsc -p apps/desktop/tsconfig.json --noEmit`, `lint`, `check:deps` y `33` archivos / `98 / 98` Vitest en verde (`0` fallos, `0` omitidas). Estado del Plan avanza a `16 / 24` hacia `F2-S5`. |
| **`v1.18`** | `2026-11-30` | `F2-S5A` (Parte 1/2: Consola SQLite `TECH_SUPPORT` y Pantalla 8 UI) | Implementación y verificación de la Parte 1 de 2 del sub-lote `F2-S5` (`dd0e75e` sobre base `847a8f2`): Contratos compartidos `SqliteDiagnosticCommandSchema` (`'quick_check' | 'integrity_check' | 'wal_checkpoint_truncate' | 'vacuum'`) y DTOs de auditoría/diagnóstico en `packages/shared/src/contracts/api.ts`; extensión temporal (`from`/`to`) y filtrado de alcance en `apps/desktop/src/server/audit/audit-service.ts`; servicio aislado `apps/desktop/src/server/audit/sqlite-diagnostics-service.ts` (rechazo estricto de SQL libre, scrubber regex de RUCs/DNIs/emails/Bearer/llaves sin alterar UUIDs, respaldo en caliente `PRE_MAINTENANCE` previo a `VACUUM` y ejecución exclusivamente de constantes whitelist); rutas REST `apps/desktop/src/server/routes/diagnostics.routes.ts` (`GET /api/v1/audit/logs` global para `SUPERADMIN` y filtrado de equipo para `OPERATIONAL_ADMIN`, `POST /api/v1/audit/verify-chain`, `GET /api/v1/diagnostics/sqlite/status`, `POST /api/v1/diagnostics/sqlite/run` con HTTP `400 SQLITE_COMMAND_NOT_WHITELISTED` auditado en `audit_logs`, y `POST /api/v1/diagnostics/logs/export-sanitized`) registradas modularmente vía `apps/desktop/src/server/routes/register-routes.ts` en `apps/desktop/src/server/index.ts` (`auth-middleware.ts`); puente cliente `apps/desktop/src/renderer/services/diagnostics-bridge.ts`; componentes Pantalla 8 en `apps/desktop/src/renderer/features/diagnostics/` (`AuditChainViewer.tsx`, `TechSupportLoginGate.tsx`, `SqliteMaintenanceConsole.tsx`, `ExternalSqlitePathCard.tsx` con URI `file:...?mode=ro` y nota `AES-256-GCM`, `DiagnosticsCoordinator.tsx`) enlazados en `apps/desktop/src/renderer/features/shell/AppShellCoordinator.tsx`; más suites `tests/server/tech-console-whitelist.test.ts` (`4` pruebas) y `tests/renderer/diagnostics-ui.test.tsx` (`3` pruebas). Validados `build:desktop`, `rebuild:electron` + `smoke:desktop` (`SMOKE_BOOT_OK ELAPSED_MS=460`), `format:check`, `audit:quality`, `typecheck`, `tsc -p apps/desktop/tsconfig.json --noEmit`, `lint`, `check:deps` y `35` archivos / `105 / 105` Vitest en verde (`0` fallos, `0` omitidas). Listo para ejecutar `F2-S5B` (Pantalla 7 `admin/` y cierre completo de Fase 2). |
| **`v1.19`** | `2026-11-30` | `F2-S5B` (Parte 2/2: Pantalla 7 `admin/`, `ShellContentRouter` y **Certificación 100 % Fase 2**) | Cierre completo del sub-lote `F2-S5` (`7cb9950` sobre base `dd0e75e`) y certificación integral `5/5` del DoD de Fase 2 (`DOC-01 §9.2`): Adaptador cliente modular `apps/desktop/src/renderer/services/admin-bridge.ts` + `admin-types.ts` (manteniendo intacto `desktop-bridge.ts` en `395` líneas y respetando la frontera `renderer-no-server-or-main`); feature Pantalla 7 en `apps/desktop/src/renderer/features/admin/` (`ServerOneClickCard.tsx` 1-clic WAL con manejo `EADDRINUSE` exclusivo `SERVER_MAIN` + `SUPERADMIN`, `PairingAndDevicesPanel.tsx` código `6 dígitos` `05:00` y offboarding 1-clic exclusivo `SUPERADMIN`, `UsersPermissionsPanel.tsx` con validación viva `isRolePolicyCombinationValid` y desbloqueo de PIN, `WhiteLabelSettingsForm.tsx` con RUC Módulo 11 + WCAG `>= 4.5:1` + tarjeta `PILOT_OPEN`, `TripleBackupPanel.tsx` + `RestoreCcbakModal.tsx` aplicando `canCreateLocalBackupOnDevice` / `RN-14`, gestión USB autorizadas, Google Drive OAuth PKCE `$0/mes` y restauración `.ccbak` protegida por `OverlayOcclusionProvider`, `UpdatesAndPortalsPanel.tsx` con LAN `/updates/` y validación Zod + `Ed25519` de `portals.config.json`, y `AdminCenterCoordinator.tsx` con guardia RBAC estricta en DOM para los 5 roles); desacoplamiento del enrutador del Shell en `ShellContentRouter.tsx` y `shell-bridge-handler.ts` reduciendo `AppShellCoordinator.tsx` a `329` líneas (`<= 380`); y suite `tests/renderer/admin-center-ui.test.tsx` (`4` pruebas integrales). Validados `build:desktop`, `rebuild:electron` + `smoke:desktop` (`SMOKE_BOOT_OK ELAPSED_MS=344`), `rebuild:node`, `format:check`, `audit:quality` (`AUDIT_RESULT=PASS`, `EMOJI_VIOLATIONS=0`, `OVER_LIMIT_FILES=0`), `typecheck`, `tsc -p apps/desktop/tsconfig.json --noEmit`, `lint`, `check:deps` y `36` archivos / `109 / 109` Vitest en verde (`0` fallos, `0` omitidas). **Fase 2 `100 % CERTIFICADA` (`17 / 24` sub-lotes)**; **Rotación *Cold-Start* #7 obligatoria** antes de iniciar Fase 3 (`F3-S1`). |
| **`v1.20`** | `2026-11-30` | `F3-S1` (Cronogramas SUNAT, Semáforo 6 estados y Campañas) | Cierre completo y certificado de **`F3-S1`** (`bb900fe` sobre base `7cb9950`): Contratos compartidos Zod puros en `packages/shared/src/contracts/operations.ts` (`SunatScheduleTypeSchema`, `CampaignTypeSchema`, `UpsertSunatScheduleEntrySchema`, `BulkImportSchedulesRequestSchema`, `CreateCampaignRequestSchema`, `LinkCampaignEvidenceRequestSchema`, `UpdateCampaignItemStatusSchema`, `Board09QuerySchema`, `SemaphoreSummaryDto`) reexportados en `packages/shared/src/index.ts`; calculadora determinística del Semáforo Tributario de 6 estados en zona fija `America/Lima` (`UTC-5`) `apps/desktop/src/server/operations/semaphore-calculator.ts` (`computeTaxSemaphoreStatus`, `computeDaysUntilDueLima`, `SEMAPHORE_RISK_PRIORITY`, `sortBySemaphoreRisk`, `summarizeSemaphoreStatuses`, `createSemaphoreEvaluator`); gestor anual e importador CSV estricto `sunat_schedules` (`sunat-schedules-repo.ts`, `sunat-schedules-csv.ts`, `operations-error.ts`) con upsert idempotente `IMMEDIATE`, incremento `sync_seq` y auditoría `SUNAT_SCHEDULE_UPDATED`; motor de campañas y tablero `0-9` (`campaigns-service.ts`, `campaign-queries.ts`, `board-09-service.ts`) con generación automática de universo de clientes activos (`PDT_621_SIRE`, `PLAME_AFP_ONP`, `RENTA_ANUAL`, `BENEFICIARIO_FINAL`, `BUZON_SUNAT_SUNAFIL`, `PERSONALIZADA`), cruce automático por `ultimo_digito` y prioridad `BUENOS_CONTRIBUYENTES` para `es_prico = 1`, vinculación estricta de evidencias `client_downloads` rechazando `400 EVIDENCE_CLIENT_MISMATCH` en otra empresa y aislando por cartera `RN-05`; rutas REST v1 `apps/desktop/src/server/routes/operations-campaigns.routes.ts` montadas vía `register-routes.ts`; y suite `tests/server/schedules-campaigns-semaphore.test.ts` + `operations-test-harness.ts` (`3` pruebas integrales cubriendo borde `22:30 PET` / `03:30 UTC`, 5 tipos de cronograma, CSV inválido, RBAC 5 roles, `EVIDENCE_CLIENT_MISMATCH`, tablero `0-9` y `verifyAuditChain`). Validados `build:desktop`, `rebuild:electron` + `smoke:desktop` (`SQLITE_ELECTRON_ABI=OK`, `SMOKE_BOOT_OK ELAPSED_MS=293`), `rebuild:node`, `format:check`, `audit:quality` (`AUDIT_RESULT=PASS`, `EMOJI_VIOLATIONS=0`, `OVER_LIMIT_FILES=0`), `typecheck`, `tsc -p apps/desktop/tsconfig.json --noEmit`, `lint`, `check:deps` y `37` archivos / `112 / 112` Vitest en verde (`0` fallos, `0` omitidas). Estado del Plan avanza a `18 / 24` hacia `F3-S2`. |
| **`v1.21`** | `2026-11-30` | `F3-S2` (Presencia Anti-Colisión, Triaje Hallazgos y Órdenes Directas) | Cierre completo y certificado de **`F3-S2`** (`CHECKPOINT_F3_S2` sobre base `bb900fe`): Contratos compartidos Zod puros en `packages/shared/src/contracts/hierarchy.ts` (`PresenceJoinPayloadSchema`, `PresenceLeavePayloadSchema`, `ActivePresenceSessionDto`, `CollisionCheckResponseSchema`, `CreateFindingRequestSchema`, `AddFindingCommentRequestSchema`, `TriageFindingRequestSchema`, `EscalateFindingRequestSchema`, `ResolveFindingRequestSchema`, `FindingCommentDto`, `FindingDetailDto`, `CreateDirectOrderRequestSchema`, `AckDirectOrderRequestSchema`, `CompleteDirectOrderRequestSchema`, `DirectOrderDto`, `ExecutiveReportQuerySchema`, `EnTramiteAlertDto`, `ExecutiveReportDto`) y `packages/shared/src/contracts/realtime.ts` (`finding:updated`, `order:updated`) reexportados en `packages/shared/src/index.ts`; rastreador de presencia en RAM `apps/desktop/src/server/realtime/presence-tracker.ts` (`joinSession`, `leaveSession`, `handleSocketDisconnect`, `checkCollision`, `listActivePresence`) + handlers `presence-socket-handlers.ts` integrados en `socket-hub.ts`, `auth-middleware.ts` y `server/index.ts` emitiendo alerta dual `presence:collision_warn` por colisión de otro usuario en el mismo `clientId + portalCode`; motor jerárquico de hallazgos (`hierarchy-error.ts`, `findings-queries.ts`, `findings-service.ts`) con creación en estado `ABIERTO`, bloqueo `403 DIRECT_BOSS_ESCALATION_FORBIDDEN` ante intento directo de Trabajador/Remoto hacia el Jefe, triaje CPA (`EN_TRIAJE_CONTADOR`), escalamiento filtrado CPA -> Jefe (`ESCALADO_JEFE`) con nota oculta `BOSS_ESCALATION_NOTE` invisible para trabajadores y resolución final exclusiva de `SUPERADMIN`; motor de órdenes directas (`direct-orders-queries.ts`, `direct-orders-service.ts`) con emisión exclusiva `SUPERADMIN`, acuse de lectura (`acked_at`) y cierre validado contra evidencia (`ORDER_EVIDENCE_REQUIRED` y `400 EVIDENCE_CLIENT_MISMATCH`); reporte ejecutivo (`executive-reports-service.ts` + barrel `findings-orders-service.ts`) con desglose por trabajador, dígito `0-9`, régimen y alertas `EN_TRAMITE > studio_settings.en_tramite_alert_days`; rutas REST v1 `apps/desktop/src/server/routes/hierarchy.routes.ts` registradas en `register-routes.ts`; y suite `tests/server/presence-findings-orders.test.ts` + `hierarchy-test-harness.ts` (`3` pruebas integrales). Validados `build:desktop`, `rebuild:electron` + `smoke:desktop`, `rebuild:node`, `format:check`, `audit:quality`, `typecheck`, `tsc -p apps/desktop/tsconfig.json --noEmit`, `lint`, `check:deps` y `38` archivos / `115 / 115` Vitest en verde (`0` fallos, `0` omitidas). Estado del Plan avanza a `19 / 24` hacia `F3-S3`. |

---

## 10. Checklist de Certificación Pre-Entrega a Producción Real (Estudio Piloto Piura)

Antes de instalar el MVP de Fase 1 (y sus ampliaciones de Fases 2 y 3) en la PC Principal real del cliente piloto en Piura, el responsable técnico debe verificar `100 %` de los siguientes puntos sin excepciones:

### A. Infraestructura Física y Red en Oficina Central (Piura)
- [ ] **PC Principal cableada:** Conectada directamente por cable Ethernet Cat5e/Cat6 al router de oficina (no depender únicamente de Wi-Fi).
- [ ] **IP fija reservada:** Reserva DHCP por dirección MAC asignada en el router para estabilizar `lanEndpoint` (`:4820`).
- [ ] **Energía y suspensión Windows:** Plan de energía configurado en **Suspender equipo = Nunca**, hibernación desactivada y **UPS físico operativo** conectado a PC Principal + router.
- [ ] **Tailscale instalado (Fase 2):** Sesión persistente como servicio de Windows en PC Principal y equipos remotos (`100.x.y.z`, costo `$0/mes`).

### B. Higiene del Instalador, Seguridad y Criptografía
- [ ] **Cero datos sintéticos (`RN-02`):** Verificado que `scripts/seed-dev.ts` y `datos_prueba_anonimizados/` están ausentes del `.exe` y que la instalación arranca limpia (`PILOT_OPEN`, `0` empresas ficticias).
- [ ] **Hash `SHA-256` verificado:** Huella del instalador `.exe` validada en la PC Principal frente a pantalla Windows SmartScreen sin desactivar Windows Defender.
- [ ] **Ceremonia `Recovery Key`:** El Jefe (`SUPERADMIN`) imprimió o resguardó físicamente la `Recovery Key` de 256 bits fuera de la PC Principal y superó la verificación de los últimos 4 dígitos.
- [ ] **Cero secretos en claro (`RN-04`, `RN-15`):** Comprobado que `contabcore.sqlite` abierto en `SQLite CLI` / `DB Browser for SQLite` (`?mode=ro`) exhibe únicamente blobs cifrados `AES-256-GCM` en `vault_entries`.
- [ ] **Acceso Ciego verificado (`RN-05`):** Comprobado con usuario `ACCOUNTANT_WORKER` que doble clic inyecta Clave SOL sin mostrar caracteres, sin botones Revelar/Copiar en DOM y con DevTools (`F12`) bloqueado.

### C. Migración Real del Libro Excel Piloto y Operación Diaria (`< 5 min`)
- [ ] **Respaldo `PRE_IMPORT` creado (`RN-18`):** Punto de restauración automático verificado antes del commit de las ~435 filas reales.
- [ ] **Saneamiento completo validado (`DX-01` a `DX-07`):** Rescatados los `60` comentarios ocultos con origen `Hoja!Celda`, limpiadas las credenciales con espacios invisibles, resueltos los `20` RUCs duplicados en Consola Lado a Lado, clasificadas las `18` filas sin RUC, recalculado el `ULTIMO DIGITO` (`0–9`), neutralizados `#REF!` y rescatadas filas `2–3` de `RTA 4TA`.
- [ ] **Organizador Automático `Carpeta_Estudio`:** Descarga real de prueba desde SUNAT SOL / visor PDF archivada automáticamente en `Carpeta_Estudio\[RUC] - [RAZON SOCIAL]\[AÑO]\[MM-Mes]\[archivo]`.
- [ ] **Inducción rápida (`< 5 min`, `RNF-08`):** Trabajador contable completa el flujo Tablero `0–9` → `Enter` Acceso Ciego → Descarga automática → Vinculación sin manual extenso.
- [ ] **Triple Respaldo probado (Fase 2):** Copia local exclusiva PC Principal (`14` rotativas), sincronización automática tras insertar `USB Autorizada` y subida cifrada a Google Drive validadas por `SHA-256` con prueba de restauración exitosa.
