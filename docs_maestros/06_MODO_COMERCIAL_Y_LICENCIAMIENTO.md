# 06. Modo Comercial Multi-Estudio y Arquitectura de Licenciamiento — ContabCore Studio

## 1. Metadatos del Documento y Trazabilidad

| Campo | Valor de Especificación |
| :--- | :--- |
| **Proyecto** | **ContabCore Studio** — Plataforma de Escritorio Empresarial Local-First para Estudios Contables Peruanos |
| **Código de Documento** | `DOC-06` (`06_MODO_COMERCIAL_Y_LICENCIAMIENTO.md`) |
| **Versión** | `v1.0` |
| **Fecha de Emisión** | `2026-11-28` |
| **Estado** | Línea Base Aprobada de Estrategia Comercial, Licenciamiento Offline `Ed25519` y Despliegue Multi-Estudio |
| **Documento Base 1 (SOLO LECTURA)** | `DOC-01 v1.1` (`01_VISION_Y_REQUERIMIENTOS_PRODUCTO.md`) — `SHA-256`: `8826EFBAEF78C89F9017F200E0D18A8A423605D7F4F07C3E407973F5EED5991A` |
| **Documento Base 2 (SOLO LECTURA)** | `DOC-02 v1.0` (`02_ARQUITECTURA_SISTEMA_Y_RED.md`) — `SHA-256`: `8B262D013F509586F9914A50858E1F60DE3A08C44B66A135315D774A7244A290` |
| **Documento Base 3 (SOLO LECTURA)** | `DOC-03 v1.0` (`03_MODELO_DATOS_Y_SEGURIDAD.md`) — `SHA-256`: `702FE353142D4C3D4F4924AAE51A0B4A84D47969F7D8E6D3B8FE3666AD1F90C9` |
| **Documento Base 4 (SOLO LECTURA)** | `DOC-04 v1.0` (`04_MOTOR_MULTIPORTAL_E_IMPORTADOR_EXCEL.md`) — `SHA-256`: `329435B8CDE8222144CA5A3B248398FDCC8E92679E6B2959A1E3B0CE40ABE3CC` |
| **Documento Base 5 (SOLO LECTURA)** | `DOC-05 v1.0` (`05_DISENO_UX_UI_Y_FLUJOS_INTERACTIVOS.md`) — `SHA-256`: `B02E5117F4FE2796FD13523CD79CEA9697786D1754DEAE144D6127FD8A69027D` |
| **Repositorio GitHub Destino** | `https://github.com/jader00321/contabcore-studio` (inicialización programada en Fase 0) |
| **Estándar de Archivo** | Codificación `UTF-8` sin BOM (`HAS_UTF8_BOM = false`), saltos de línea `LF` (`\n`), cero emojis crudos (`EMOJI_HITS = 0`), cero marcadores incompletos |

### Control de Versiones

| Versión | Fecha | Autoría | Descripción del Cambio |
| :--- | :--- | :--- | :--- |
| `v1.0` | `2026-11-28` | Arquitectura Comercial SaaS/Desktop y Criptografía de Licenciamiento | Especificación maestra de transición `PILOT_OPEN` → `COMMERCIAL_SIGNED`, contrato `ILicenseManager`, esquema de licencia offline `.lic` con firma `Ed25519` (`$0/mes` en servidores de licencias), herramienta aislada `tools/license-keygen`, ciclo de vida con prueba (`TRIAL`), anti-manipulación de reloj y degradación ética (`EXPIRED_READONLY`), migración aditiva `002_commercial_branding.sql`, planes comerciales Perú (`PEN`/`USD`), perfiles `electron-builder.yml` + SmartScreen, playbook de implantación `< 30 min` y suites de pruebas Vitest. |

### Trazabilidad `1:1` con la Línea Base Documental (`DOC-01` a `DOC-05`)

| Dominio Comercial / Técnico | Requerimientos y Reglas (`DOC-01 v1.1`) | Puntos de Acoplamiento (`DOC-02` / `DOC-03` / `DOC-04` / `DOC-05`) | Sección en `DOC-06` |
| :--- | :--- | :--- | :---: |
| **Transición Piloto → Comercial y Fundador** | `RF-05`, `RN-01`, `RN-03`, `Fase 4 DoD` | `PILOT_OPEN` vs `COMMERCIAL_SIGNED`, conservación íntegra de datos piloto | `2` |
| **Interfaz `ILicenseManager` y Criptografía `Ed25519`** | `RF-05`, `RNF-11`, `RN-01` | `packages/shared/src/contracts/`, `apps/desktop/src/server/licensing/`, `GET /api/v1/license/status`, `POST /api/v1/license/activate` | `3`, `4` |
| **Modo Prueba, Anti-Reloj y Degradación Ética** | `RF-05`, `RN-03`, `RN-09`, `Fase 4 DoD` | `license_state`, `app:get-bootstrap`, ancla monotónica DPAPI, acceso `EXPIRED_READONLY` + export/respaldo | `5` |
| **Marca Blanca, Aislamiento y Portabilidad** | `RF-06`, `RF-12`, `RF-23`, `RF-31`, `Fase 4 DoD` | `studio_settings`, `import_templates`, `sunat_schedules`, migración aditiva `002_commercial_branding.sql` | `6` |
| **Planes, Feature Flags y Monetización Perú** | `RF-05`, `RF-20`, `RSK-01` | `license_state.features_json`, actualización en caliente `portals.config.json`, planes `PEN`/`USD` | `7` |
| **Empaquetado `.exe`, SmartScreen e Implantación** | `RF-04`, `RF-07`, `RNF-15`, `RNF-16`, `RN-02` | `electron-builder.yml`, exclusión `seed-dev.ts` y `tools/license-keygen`, `/updates/`, `Recovery Key` | `8`, `9` |
| **Pruebas Automatizadas de Licenciamiento** | `RNF-14`, `Fase 4 DoD` | Suites Vitest aisladas en `os.tmpdir()` validando firmas, expiración, reloj y aislamiento multi-estudio | `10` |

---

## 2. Estrategia de Transición: Piloto Gratuito (`PILOT_OPEN`) hacia Producto Comercial

### 2.1 Principio Rector: Cero Fricción en Piloto y Cero Reescritura en Fase 4

ContabCore Studio nace como software de producción real desde la Fase 1. La separación entre el despliegue gratuito para el estudio piloto en Piura y la comercialización masiva a otros estudios del Perú se resuelve exclusivamente mediante **inyección de dependencias detrás de la interfaz única `ILicenseManager`**, manteniendo idénticas las entidades de negocio (`clients`, `vault_entries`, `client_downloads`, `campaigns`, `findings`, `direct_orders`, `audit_logs`).

| Dimensión | Etapa Piloto Real (Fases 1–3) | Etapa Comercial Multi-Estudio (Fase 4+) |
| :--- | :--- | :--- |
| **Implementación Activa de `ILicenseManager`** | `PilotOpenLicenseProvider` (compilada por perfil `dist:pilot`) | `Ed25519OfflineLicenseProvider` (compilada por perfil `dist:commercial`) |
| **Modo en `license_state.mode`** | `PILOT_OPEN` | `COMMERCIAL_SIGNED` (o `COMMERCIAL_OFFLINE_GRACE` durante días de gracia) |
| **Restricciones por Cobro o Nodos** | Ninguna (`RN-03`): 100 % de capacidades habilitadas conforme se completan las Fases 1, 2 y 3, sin muros de pago ni marcas de agua. | Gobernadas determinísticamente por `features_json`, `maxPairedDevices`, `maxActiveUsers` y `expiresAt` firmados en el archivo `.lic`. |
| **Dependencia de Servidores Externos** | `$0/mes` (`RN-01`) | `$0/mes`: validación criptográfica 100 % offline mediante clave pública `Ed25519` embebida en el binario. |
| **Datos de Prueba (`seed:dev`)** | Excluidos del instalador (`RN-02`) | Excluidos del instalador (`RN-02`), más modo `TRIAL` real con el propio Excel del prospecto. |

### 2.2 Política de Protección al Estudio Piloto en Piura ("Licencia Fundador")

Cuando el estudio piloto de Piura concluya la validación en producción real de las Fases 1–3 y el proyecto entre en comercialización formal (Fase 4), la transición comercial protege íntegramente la continuidad operativa y la confianza del primer cliente:

1. **Cero Pérdida ni Migración Traumática de Datos:** El estudio piloto no reinstala desde cero ni re-importa su Excel. Al actualizar su PC Principal al binario de Fase 4 (vía instalador o `/updates/` LAN), conserva su archivo `contabcore.sqlite`, su `vmk.dpapi`, su `Recovery Key` física, sus `client_downloads` en `Carpeta_Estudio` y su bitácora `audit_logs`.
2. **Emisión de Licencia Fundador (`planTier: "FUNDADOR"`):**
   - **Modalidad Base Perpetua de Uso del Motor:** Se entrega al estudio piloto una licencia `FUNDADOR` con `billingCycle: "PERPETUAL"`, `expiresAt: null`, `maxPairedDevices: 25` y `maxActiveUsers: 25`, como reconocimiento a su validación operativa real.
   - **Activación en 1 Clic:** El Jefe o Contador Principal carga el archivo `estudio_piura_fundador.lic` desde la Pantalla 7 (`POST /api/v1/license/activate`) en menos de `5 segundos`, pasando de `PILOT_OPEN` a `COMMERCIAL_SIGNED` sin detener el trabajo de oficina.
   - **Servicios Opcionales de Continuidad:** Si el estudio piloto contrata soporte prioritario o paquetes continuos de actualización de selectores `portals.config.json` y cronogramas `sunat_schedules`, dichos servicios se acuerdan comercialmente sin afectar jamás la perpetuidad operativa del núcleo ya instalado en Piura.

---

## 3. Arquitectura de `ILicenseManager` y Licenciamiento Offline `Ed25519` (`$0/mes`)

### 3.1 Flujo Criptográfico Offline End-to-End (`Diagrama Mermaid 1`)

```mermaid
flowchart LR
    subgraph VENDOR["Entorno Aislado del Vendedor (Nunca en Instalador)"]
        KEYGEN["tools/license-keygen (CLI Offline)"]
        PRIV_KEY[("Llave Privada Ed25519 (Cifrada en Boveda Local)")]
        PRIV_KEY --> KEYGEN
        KEYGEN -- "Firma Payload Canonico UTF-8" --> LIC_FILE["Archivo Portable .lic (JSON + signatureEd25519)"]
    end

    subgraph PC_MAIN["PC Principal del Estudio Cliente ($0/mes Offline)"]
        UPLOAD["Pantalla 7 / Onboarding: Cargar Archivo .lic"] --> API_ACT["POST /api/v1/license/activate"]
        PUB_KEY[("Llave Publica Ed25519 Embebida en Binario")] --> VERIFY["Ed25519OfflineLicenseProvider"]
        API_ACT --> VERIFY
        VERIFY -- "Verifica Firma + Clock Anchor + Hardware Suave" --> DB_LIC[("SQLite: license_state")]
        DB_LIC --> MANAGER["ILicenseManager (Singleton en UtilityProcess)"]
    end

    subgraph ENFORCE["Aplicacion Zero Trust en Tiempo de Ejecucion"]
        MANAGER --> FASTIFY["Middlewares Fastify REST (:4820)"]
        MANAGER --> PAIRING["Control de Nodos (/api/v1/pairing/complete)"]
        MANAGER --> BOOTSTRAP["IPC app:get-bootstrap -> Renderer UI"]
    end

    LIC_FILE -- "Entrega por Correo / WhatsApp / USB" --> UPLOAD
```

### 3.2 Contrato Exacto de `ILicenseManager` (`packages/shared`)

Toda verificación de licencia, límite de PCs emparejadas, habilitación de módulos y degradación ética consume exclusivamente esta interfaz definida en `packages/shared/src/contracts/license.ts` e implementada en `apps/desktop/src/server/licensing/`:

```typescript
export type PlanTier = 'PILOT_OPEN' | 'TRIAL' | 'INICIAL' | 'ESTUDIO_PRO' | 'CORPORATIVA' | 'FUNDADOR';
export type BillingCycle = 'PILOT' | 'TRIAL' | 'MONTHLY' | 'ANNUAL' | 'PERPETUAL';
export type LicenseMode = 'PILOT_OPEN' | 'COMMERCIAL_SIGNED' | 'COMMERCIAL_OFFLINE_GRACE';
export type LicenseLifecycleState =
  | 'PILOT_OPEN'
  | 'TRIAL'
  | 'ACTIVE'
  | 'EXPIRING_SOON'
  | 'COMMERCIAL_OFFLINE_GRACE'
  | 'EXPIRED_READONLY';

export type LicenseFeatureKey =
  | 'lanSync'
  | 'remoteTailscale'
  | 'tempAccessPasses'
  | 'offlineCache'
  | 'hierarchyWorkflow'
  | 'googleDriveBackup'
  | 'lanAutoUpdater'
  | 'whiteLabelBranding'
  | 'executiveReports'
  | 'auditExport'
  | 'portalHotUpdates';

export interface LicenseStatusSnapshot {
  mode: LicenseMode;
  lifecycleState: LicenseLifecycleState;
  planTier: PlanTier;
  billingCycle: BillingCycle;
  licenseId: string | null;
  studioName: string | null;
  studioRuc: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  daysRemaining: number | null;
  graceDaysRemaining: number;
  clockTamperDetected: boolean;
  hardwareMismatchWarning: boolean;
  features: Record<LicenseFeatureKey, boolean>;
}

export interface NodeLimitStatus {
  maxPairedDevices: number;
  maxActiveUsers: number;
}

export interface PairingAllowanceResult {
  allowed: boolean;
  currentCount: number;
  maxAllowed: number;
  reason?: string;
}

export interface LicenseActivationResult {
  success: boolean;
  status: LicenseStatusSnapshot;
  errorCode?:
    | 'INVALID_FORMAT'
    | 'INVALID_SIGNATURE'
    | 'CLOCK_ROLLBACK'
    | 'ALREADY_EXPIRED'
    | 'TRIAL_ALREADY_USED';
  message: string;
}

export interface GraceReadOnlyState {
  isGrace: boolean;
  isReadOnly: boolean;
  graceDaysRemaining: number;
}

export interface ILicenseManager {
  getStatus(): LicenseStatusSnapshot;
  hasFeature(featureKey: LicenseFeatureKey): boolean;
  getNodeLimit(): NodeLimitStatus;
  canPairNewDevice(activeCount: number): PairingAllowanceResult;
  activateLicense(licContentOrPath: string): Promise<LicenseActivationResult>;
  startTrialIfEligible(): Promise<LicenseActivationResult>;
  isGraceOrReadOnly(): GraceReadOnlyState;
}
```

### 3.3 Principios de Implementación Segura (`Zero Trust` sobre la Red LAN)

1. **Verificación Exclusiva en el Servidor de la PC Principal:** Las terminales cliente (`CLIENT_LAN`, `CLIENT_REMOTE`, `CLIENT_HYBRID_BOSS`) nunca deciden derechos comerciales por sí mismas ni verifican archivos locales. Consultan al servidor embebido mediante `GET /api/v1/license/status`, el cual firma su respuesta dentro de la sesión TLS con *Certificate Pinning* (`DOC-02`).
2. **Bloqueo de Reglas en Fastify antes que en UI:** Aunque el `Renderer` oculte o marque botones según `features`, cada ruta protegida de Fastify ejecuta el guard `requireLicenseFeature(featureKey)` y `requireWriteAccess()` (que devuelve HTTP `402` o `403` estructurado si el estado es `EXPIRED_READONLY` o si el plan no incluye la función).
3. **Resiliencia en Caché Offline (`read-only`):** El Caché Offline de la laptop del Jefe o trabajador remoto opera estrictamente en solo lectura (`DOC-02`, `DOC-03`), por lo que jamás abre una brecha para ejecutar operaciones comerciales mutables sin pasar por la PC Principal.

---

## 4. Especificación del Archivo `.lic` y Herramienta Interna `license-keygen`

### 4.1 Estructura Canónica de un Archivo `.lic` Comercial (Ejemplo Válido)

El archivo `.lic` tiene extensión legible UTF-8 (`.lic` / `.json`), es auto-contenido, fácil de enviar al cliente por correo electrónico, WhatsApp o USB, y su autenticidad depende íntegramente de `signatureEd25519`:

```json
{
  "schemaVersion": 1,
  "licenseId": "019375a8-4c20-7b10-9a4e-8f12c09d4401",
  "planTier": "ESTUDIO_PRO",
  "studioName": "Estudio Contable Noroeste SAC",
  "studioRuc": "20600000013",
  "maxPairedDevices": 12,
  "maxActiveUsers": 15,
  "billingCycle": "ANNUAL",
  "issuedAt": "2026-11-28T15:00:00.000Z",
  "expiresAt": "2027-11-28T23:59:59.000Z",
  "graceDays": 7,
  "serverHardwareBinding": {
    "mode": "SOFT_BIND",
    "machineFingerprintSha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "allowDisasterRecoveryGraceHours": 168
  },
  "features": {
    "lanSync": true,
    "remoteTailscale": true,
    "tempAccessPasses": true,
    "offlineCache": true,
    "hierarchyWorkflow": true,
    "googleDriveBackup": true,
    "lanAutoUpdater": true,
    "whiteLabelBranding": true,
    "executiveReports": false,
    "auditExport": true,
    "portalHotUpdates": true
  },
  "signatureEd25519": "bW9ja19lZDI1NTE5X3NpZ25hdHVyZV82NF9ieXRlc19iYXNlNjRfZW5jb2RlZF9mb3Jfc3BlY192MV8wMDAwMDA="
}
```

### 4.2 Serialización Canónica Determinística y Algoritmo de Firma `Ed25519`

1. **Mensaje Canónico Firmado:** Para impedir divergencias por orden de propiedades o indentación al copiar/pegar el `.lic`:
   - Se clona el objeto JSON eliminando el campo `signatureEd25519`.
   - Se serializan las llaves recursivamente en orden lexicográfico estricto sin espacios superfluos (`canonicalJson`).
   - Se antepone un separador de dominio fijo: `payloadBytes = Buffer.from("CONTABCORE-LIC-V1\n" + canonicalJson, "utf8")`.
2. **Firma en Herramienta del Vendedor (`tools/license-keygen`):**
   - `crypto.sign(null, payloadBytes, vendorPrivateKeyEd25519).toString('base64')`.
3. **Verificación en Binario del Cliente (`Ed25519OfflineLicenseProvider`):**
   - `crypto.verify(null, payloadBytes, EMBEDDED_VENDOR_PUBLIC_KEY_SPKI, Buffer.from(lic.signatureEd25519, 'base64'))`.
   - Si falla por un solo bit alterado (por ejemplo, cambiar `maxPairedDevices` de `12` a `25` o extender `expiresAt`), el servidor rechaza la activación con `INVALID_SIGNATURE` y registra el intento en `audit_logs`.

### 4.3 Política de Vinculación Suave de Hardware (`serverHardwareBinding`)

Los estudios contables peruanos cambian de disco duro, tarjeta madre o migran su PC Principal tras fallas eléctricas (`RSK-02`, `RSK-03`). Un bloqueo rígido (*hard-lock*) por hardware dejaría inoperativo un estudio el día de vencimiento SUNAT.

- **`mode: "OPTIONAL"` (para planes `INICIAL` / `ESTUDIO_PRO` confiables):** Valida unicidad de `licenseId` y límite de nodos en la PC Principal sin bloquear reemplazo de disco duro.
- **`mode: "SOFT_BIND"` (estándar comercial recomendado):** El instalador calcula una huella `SHA-256` local derivada de `MachineGuid` de Windows + identificador de placa base (`serverHardwareBinding.machineFingerprintSha256`).
  - Si el estudio restaura su `.ccbak` con la `Recovery Key` en una **PC Principal de reemplazo** (`OBJ-06 < 15 min`), la huella difiere, pero el motor entra automáticamente en una ventana de **migración de hardware de `168 horas` (`7 días`)** operando al `100 %` con aviso discreto para solicitar al proveedor la reemisión gratuita del `.lic` vinculado al nuevo equipo. Así se evita la clonación masiva de una sola licencia en diez estudios distintos sin castigar jamás una emergencia real.

### 4.4 Seguridad y Aislamiento de `tools/license-keygen`

1. **Aislamiento Total del Repositorio Cliente:** La clave privada `Ed25519` (`vendor-license-signing.key.enc`) jamás se guarda en `apps/`, `packages/` ni en el repositorio público/cliente; reside cifrada con frase maestra robusta (`scrypt` + `AES-256-GCM`) en el equipo maestro del desarrollador.
2. **Registro Histórico de Emisión:** `tools/license-keygen` mantiene un libro maestro local de licencias emitidas (`licenseId`, `studioRuc`, `planTier`, `expiresAt`, `issuedAt`, `hardwareHint`) para facilitar renovaciones, reemisiones ante falla de hardware y soporte comercial en minutos.

---

## 5. Ciclo de Vida de Licencias, Modo Prueba, Anti-Reloj y Degradación Ética

### 5.1 Máquina de Estados Completa (`Diagrama Mermaid 2`)

```mermaid
stateDiagram-v2
    [*] --> PILOT_OPEN : "Build dist:pilot (Fases 1-3)"
    [*] --> TRIAL : "Build dist:commercial + startTrialIfEligible()"

    PILOT_OPEN --> ACTIVE : "Carga licencia FUNDADOR o Comercial .lic"

    TRIAL --> ACTIVE : "Activa archivo .lic firmado valido"
    TRIAL --> EXPIRED_READONLY : "Vence plazo prueba (15 o 30 dias) sin renovar"

    ACTIVE --> EXPIRING_SOON : "Faltan <= 15 dias para expiresAt"
    EXPIRING_SOON --> ACTIVE : "Renueva archivo .lic antes del corte"
    EXPIRING_SOON --> COMMERCIAL_OFFLINE_GRACE : "Supera expiresAt (inicia gracia 7 dias)"

    COMMERCIAL_OFFLINE_GRACE --> ACTIVE : "Carga archivo .lic renovado"
    COMMERCIAL_OFFLINE_GRACE --> EXPIRED_READONLY : "Supera graceDays (7 dias) sin renovacion"

    EXPIRED_READONLY --> ACTIVE : "Carga archivo .lic valido en cualquier momento"
```

### 5.2 Modo Prueba (`TRIAL` 15 / 30 Días) para Evaluación Real

1. **Evaluación con Datos Reales del Prospecto:** Un estudio interesado descarga e instala la edición comercial, elige **"Iniciar Prueba Gratuita (15 / 30 días)"** en la Pantalla 7 o tras el Onboarding, importa su propio archivo Excel real con el Asistente de 4 Pasos y prueba el Lanzador de 18 Portales + Organizador Automático de Descargas.
2. **Prevención de Re-activación Infinita de Trial:**
   - Al activar `TRIAL`, el `Main Process` de la PC Principal escribe un sello local protegido con Windows `DPAPI` en `%ProgramData%\ContabCoreStudio\keys\trial_anchor.dpapi` (registrando `trialStartedAt`, `trialExpiresAt` y `installUuid`).
   - Incluso si el usuario desinstala la app o borra la base SQLite para reiniciar desde cero, el ancla DPAPI en `%ProgramData%` identifica que la prueba en ese equipo ya fue consumida (`TRIAL_ALREADY_USED`).
   - En la compra posterior, **cada registro y configuración creada** durante el Trial (clientes importados, notas, bóveda, descargas) queda intacto al cargar el `.lic`.

### 5.3 Protección Anti-Manipulación de Reloj (`last_seen_monotonic_utc`)

Para evitar que un usuario retrase el reloj de Windows con el fin de prolongar indefinidamente un `TRIAL` o una suscripción `ANNUAL`:

1. **Doble Ancla Temporal Monotónica:** Cada arranque del servidor, cada login exitoso y cada intervalo horario de latido actualiza `last_seen_monotonic_utc` en la tabla `license_state` de SQLite **y** en el sello local cifrado `%ProgramData%\ContabCoreStudio\keys\clock_anchor.dpapi`.
2. **Regla de Tolerancia Legítima:** Todas las comparaciones ocurren en **UTC puro**. Se permite un margen de retroceso benigno de hasta **`5 minutos`** para acomodar ajustes automáticos menores de sincronización NTP de Windows sin falsos positivos.
3. **Respuesta ante Regresión Maliciosa (`nowUtc < maxAnchorUtc - 5 min`):**
   - El sistema marca `clockTamperDetected = true`, bloquea la transición optimista de vigencia y muestra un aviso claro sin agresividad: *"La fecha del equipo es anterior al último registro operativo verificado. Ajuste la fecha del sistema o cargue una licencia actualizada."*
   - En cuanto el usuario restablece la hora real de Windows (o carga un `.lic` con `issuedAt` vigente), el flag se limpia automáticamente.

### 5.4 Degradación Ética y Soberanía Absoluta de Datos (`EXPIRED_READONLY`)

Ningún esquema comercial de ContabCore Studio puede secuestrar, corromper o eliminar la contabilidad, constancias tributarias o bóveda de un estudio contable (`Bloque 3 #4`):

| Fase de Vencimiento | Duración / Gatillo | Experiencia en UI y Operación Permitida | Operaciones Bloqueadas |
| :--- | :--- | :--- | :--- |
| **`EXPIRING_SOON`** | `15`, `7` y `1` día antes de `expiresAt` | Banner discreto informativo en Pantalla 7 y Top Bar (visible solo para `SUPERADMIN` / `OPERATIONAL_ADMIN`, sin molestar a trabajadores). `100 %` operativo. | Ninguna. |
| **`COMMERCIAL_OFFLINE_GRACE`** | `7 días` calendario posteriores a `expiresAt` | Banner ámbar no bloqueante: *"Licencia vencida — Período de gracia operativa (quedan X días) para no interrumpir vencimientos SUNAT"*. Opera al `100 %` para cubrir cierres mensuales. | Ninguna durante los `7 días` de gracia. |
| **`EXPIRED_READONLY`** | Desde el día `8` tras `expiresAt` sin renovación `.lic` | **Modo Consulta y Exportación Ética:** Banner fijo con botón **`Cargar Licencia (.lic)`**. Permite consultar el `100 %` de fichas 360, notas, historial, semáforos, abrir `Carpeta_Estudio`, ejecutar exportaciones estándar (Excel/CSV de cartera), **revelar/copiar sus propias credenciales autorizadas (`SUPERADMIN`)** y generar/descargar respaldos `.ccbak` completos de su estudio. | Bloquea altas/ediciones de clientes, importación de nuevos Excel, creación de campañas/órdenes directas, emparejamiento de nuevas PCs y lanzamientos masivos `Blind Auto-Login` productivos. |

---

## 6. Onboarding Marca Blanca Multi-Estudio y Migración Aditiva de Fase 4

### 6.1 Coherencia Esquema `DOC-03` (`001_init.sql`) y Migración Aditiva `002_commercial_branding.sql`

Durante la auditoría cruzada entre `DOC-03 v1.0` (`001_init.sql`) y los requisitos comerciales de Fase 4 (`DOC-05` y `DOC-06`), se identifican dos extensiones estructurales necesarias que se resuelven mediante una **migración aditiva limpia (`002_commercial_branding.sql`) en Fase 4**, manteniendo intacto el script sellado `001_init.sql`:

1. **Acento Primario Marca Blanca en `studio_settings`:** `001_init.sql` incluye `studio_name`, `studio_ruc`, `commercial_brand` y `logo_path`, pero no una columna para el acento hexadecimal personalizable (`brand_accent_hex`) definido en `DOC-05 §2.1`.
2. **Campos Comerciales Extendidos en `license_state`:** `001_init.sql` define `mode IN ('PILOT_OPEN', 'COMMERCIAL_SIGNED', 'COMMERCIAL_OFFLINE_GRACE')`, `license_id`, `studio_ruc`, `issued_at`, `expires_at`, `features_json`, `signature_ed25519`, `last_verified_at`, `updated_at`, `sync_seq`. Para persistir el ciclo completo (`TRIAL`, `EXPIRING_SOON`, `EXPIRED_READONLY`), el `plan_tier`, el reloj monotónico `last_seen_monotonic_utc`, los días de gracia y el `.lic` completo firmado sin romper compatibilidad con el `CHECK` de `mode`, la migración aditiva incorpora columnas dedicadas manteniendo el `CHECK` original de `mode` válido.

```sql
-- ============================================================================
-- ContabCore Studio - Migracion Aditiva Fase 4: 002_commercial_branding.sql
-- Ejecucion precedida obligatoriamente por respaldo PRE_MIGRATION (DOC-03)
-- ============================================================================

ALTER TABLE studio_settings
    ADD COLUMN brand_accent_hex TEXT NOT NULL DEFAULT '#1E40AF'
    CHECK (brand_accent_hex GLOB '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]');

ALTER TABLE license_state
    ADD COLUMN commercial_lifecycle_state TEXT NOT NULL DEFAULT 'PILOT_OPEN'
    CHECK (commercial_lifecycle_state IN (
        'PILOT_OPEN', 'TRIAL', 'ACTIVE', 'EXPIRING_SOON', 'COMMERCIAL_OFFLINE_GRACE', 'EXPIRED_READONLY'
    ));

ALTER TABLE license_state
    ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'PILOT_OPEN'
    CHECK (plan_tier IN ('PILOT_OPEN', 'TRIAL', 'INICIAL', 'ESTUDIO_PRO', 'CORPORATIVA', 'FUNDADOR'));

ALTER TABLE license_state
    ADD COLUMN billing_cycle TEXT NOT NULL DEFAULT 'PILOT'
    CHECK (billing_cycle IN ('PILOT', 'TRIAL', 'MONTHLY', 'ANNUAL', 'PERPETUAL'));

ALTER TABLE license_state
    ADD COLUMN grace_days INTEGER NOT NULL DEFAULT 7 CHECK (grace_days BETWEEN 0 AND 30);

ALTER TABLE license_state
    ADD COLUMN grace_started_at TEXT;

ALTER TABLE license_state
    ADD COLUMN last_seen_monotonic_utc TEXT;

ALTER TABLE license_state
    ADD COLUMN trial_started_at TEXT;

ALTER TABLE license_state
    ADD COLUMN trial_expires_at TEXT;

ALTER TABLE license_state
    ADD COLUMN server_hardware_fingerprint TEXT;

ALTER TABLE license_state
    ADD COLUMN raw_license_payload_json TEXT;
```

### 6.2 Aislamiento Total entre Estudios Clientes y Portabilidad de Plantillas

1. **Soberanía y Cero Mezcla entre Estudios (`Fase 4 DoD #2`):**
   - Cada estudio contable cliente instala ContabCore Studio en su propia PC Principal de oficina. Genera su propia `VMK` (`DPAPI`), su propia `Recovery Key`, su propio par `Ed25519` de identidad de red LAN/Tailscale, su propio certificado TLS y su propia carpeta Google Drive OAuth. No existe base de datos compartida en la nube entre estudios competidores.
   - La identidad visual completa (logotipo en Top Bar, `commercial_brand` en título de ventana, `brand_accent_hex` validado WCAG `>= 4.5:1`, `downloads_root_path`, `shift_end_time_pet` y `custom_field_defs`) se configura sin compilar código desde Pantalla 7.
2. **Portabilidad entre Estudios (`import_templates` y `sunat_schedules`):**
   - **Paquete Portable de Plantilla Excel (`.cctpl`):** Exporta un JSON limpio con `name`, `description`, `sheet_rules_json`, `column_mapping_json` y definiciones referenciadas de `custom_field_defs` — excluyendo estrictamente IDs internos, `created_by`, clientes, credenciales o notas. Al importar en un estudio destino nuevo, el backend valida por esquema Zod, crea las definiciones de campos dinámicos faltantes y asigna `created_by` al `SUPERADMIN` / `OPERATIONAL_ADMIN` autenticado que ejecuta la importación (respetando la llave foránea `REFERENCES users(id)` de `DOC-03`).
   - **Paquete Portable de Cronograma SUNAT (`.ccsched`):** Exporta e importa la tabla anual completa de `sunat_schedules` (`fiscal_year`, `period_ym`, `schedule_type`, `ultimo_digito`, `due_date`) permitiendo que cualquier estudio nuevo quede parametrizado en segundos al inicio de cada año fiscal.

---

## 7. Catálogo de Planes Comerciales, Feature Flags y Modelo de Monetización (Perú)

### 7.1 Estructura de Planes Comerciales para el Mercado Contable Peruano

Valores referenciales calibrados a la realidad económica de estudios contables en Piura y regiones del Perú (`PEN` `S/` y referencia `USD` `$`), manteniendo el costo de infraestructura para el estudio en `$0/mes` (cero servidores cloud):

| Plan Comercial (`planTier`) | Público Objetivo | Nodos (`maxPairedDevices`) | Usuarios (`maxActiveUsers`) | Precio Referencial Sugerido (Perú) | Alcance Funcional Principal |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **`TRIAL` (Prueba 15/30 d)** | Prospectos evaluando su Excel real | `3` PCs | `5` usuarios | **`S/ 0`** (`15` a `30` días) | Evaluación real completa (Importador, Acceso Ciego, 18 portales, Organizador Descargas, Tablero `0–9`). |
| **`INICIAL`** | Contador independiente o micro-estudio (1–3 puestos) | `3` PCs | `5` usuarios | **`S/ 99 / mes`** o **`S/ 950 / año`** (`~$26` / `~$255 USD`) | Bóveda `AES-256-GCM`, Multi-Sesión 18 Portales, Organizador de Descargas, Importador Excel, Tablero `0–9`, Respaldos Local + USB autorizada, operación LAN básica. |
| **`ESTUDIO_PRO`** *(Perfil Piloto)* | Estudio contable PYME (oficina + remotos + laptop Jefe, 4–12 puestos) | `12` PCs | `15` usuarios | **`S/ 229 / mes`** o **`S/ 2,190 / año`** (`~$60` / `~$585 USD`) | **Incluye `INICIAL` +** Acceso Remoto Tailscale, Pases Temporales, Caché Offline `read-only` (laptop Jefe), Flujo Jerárquico + Órdenes Directas, Campañas/Semáforo, Google Drive, Auto-Updater LAN, Marca Blanca. |
| **`CORPORATIVA`** | Estudios medianos/grandes o redes multi-sede (`13–30+` puestos) | `35` PCs (ampliable) | `40` usuarios | **`S/ 449 / mes`** o **`S/ 4,290 / año`** (`~$119` / `~$1,140 USD`) | **Incluye `ESTUDIO_PRO` +** Reportes ejecutivos avanzados, exportación filtrada de auditoría, soporte prioritario de selectores `portals.config.json` e implantación asistida personalizada. |
| **`FUNDADOR`** *(Solo Piloto)* | Cliente Piloto de Piura (validación Fases 1–3) | `25` PCs | `25` usuarios | Acordado por convenio piloto | Acceso perpetuo completo al núcleo validado + actualizaciones opcionales por plan de mantenimiento. |

### 7.2 Matriz Exacta de Feature Flags (`license_state.features_json`)

| Feature Flag Key | `TRIAL` | `INICIAL` | `ESTUDIO_PRO` | `CORPORATIVA` | `FUNDADOR` / `PILOT_OPEN` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `lanSync` | `true` | `true` | `true` | `true` | `true` |
| `remoteTailscale` | `true` | `false` | `true` | `true` | `true` |
| `tempAccessPasses` | `true` | `false` | `true` | `true` | `true` |
| `offlineCache` | `true` | `false` | `true` | `true` | `true` |
| `hierarchyWorkflow` | `true` | `false` | `true` | `true` | `true` |
| `googleDriveBackup` | `true` | `false` | `true` | `true` | `true` |
| `lanAutoUpdater` | `true` | `true` | `true` | `true` | `true` |
| `whiteLabelBranding` | `true` | `false` | `true` | `true` | `true` |
| `executiveReports` | `true` | `false` | `false` | `true` | `true` |
| `auditExport` | `false` | `false` | `true` | `true` | `true` |
| `portalHotUpdates` | `true` | `true` | `true` | `true` | `true` |

### 7.3 Modelos de Monetización y Valor Recurrente Sostenible

El mercado contable peruano combina estudios que prefieren gasto operativo mensual predecible y estudios tradicionales reacios a suscripciones indefinidas que valoran la propiedad de la licencia. ContabCore Studio soporta ambos esquemas con el mismo archivo `.lic`:

1. **Opción A — Suscripción Anual o Mensual (`billingCycle: "ANNUAL"` / `"MONTHLY"`):** Incluye uso completo según plan, actualizaciones binarias, cronogramas SUNAT anuales y hotfixes continuos de `portals.config.json`.
2. **Opción B — Licencia Perpetua + Plan Anual de Mantenimiento de Portales (`billingCycle: "PERPETUAL"`):**
   - El estudio adquiere una licencia perpetua del núcleo (ejemplo referencial `ESTUDIO_PRO` perpetua `S/ 3,600` pago único).
   - Adicionalmente contrata un **Plan Anual de Mantenimiento Tributario (`S/ 600–900 / año`)** que entrega actualizaciones verificadas de `portals.config.json` ante cambios frecuentes de HTML/DOM de SUNAT SOL, Nueva Plataforma, SIRE, SUNAFIL y AFPnet (`RSK-01`), junto con los cronogramas `sunat_schedules` de cada nuevo ejercicio fiscal y soporte preventivo.
   - **Ventaja Estratégica:** Dado que SUNAT modifica selectores de login o rutas de menú varias veces al año, el mantenimiento de `portals.config.json` justifica ingresos recurrentes legítimos sin necesidad de bloquear la base local del cliente si este decide no renovar al tercer año.

---

## 8. Empaquetado Profesional (`.exe`), Perfiles de Build y Estrategia Windows SmartScreen

### 8.1 Perfiles de Compilación y Control de Higiene (`electron-builder.yml`)

Un único código fuente genera dos instaladores NSIS para Windows (`x64`) mediante variables de compilación inyectadas en el build de Vite/Electron (`CONTABCORE_LICENSE_MODE`):

| Parámetro de Build | Perfil Piloto (`npm run dist:pilot`) | Perfil Comercial (`npm run dist:commercial`) |
| :--- | :--- | :--- |
| **Artefacto Generado** | `ContabCore-Studio-Pilot-Setup-<ver>.exe` + `latest.yml` | `ContabCore-Studio-Setup-<ver>.exe` + `latest.yml` |
| **`CONTABCORE_LICENSE_MODE`** | `PILOT_OPEN` | `ED25519_OFFLINE` |
| **Proveedor Activo (`ILicenseManager`)** | `PilotOpenLicenseProvider` | `Ed25519OfflineLicenseProvider` + clave pública SPKI embebida |
| **Exclusiones Obligatorias (`electron-builder.yml`)** | `!scripts/**`, `!datos_prueba_anonimizados/**`, `!tools/**`, `!**/*.xlsx`, `!**/*.xls`, `!**/*.sqlite`, `!**/*.db`, `!**/*.env*`, `!**/*.key`, `!**/*.pem` | Misma lista estricta de exclusiones + prohibición absoluta de incluir `seed-dev.ts` o llaves privadas de firma. |
| **Verificación Pre-Empaquetado** | Script automatizado que inspecciona el directorio `dist/` antes de crear el `.exe` fallando con código distinto de cero si detecta datos de prueba o llaves privadas. | Misma inspección + prueba de verificación con clave pública comercial real sobre un `.lic` de humo temporal. |

### 8.2 Estrategia Pragmática de Windows SmartScreen (`$0` Inicial → Code Signing Escalado)

1. **Realidad Técnica a Costo `$0` (Piloto y Primeras Ventas):**
   - Un instalador `.exe` de Windows distribuido sin certificado comercial de firma de código (*Code Signing*) activa la pantalla azul preventiva **"Windows protegió su PC" (Microsoft Defender SmartScreen)** en instalaciones nuevas.
   - **Mitigación Transparente en Piloto (`$0/mes`):** Nunca se recomienda desactivar el antivirus ni Windows Defender. El desarrollador entrega al estudio el instalador junto con su huella `SHA-256` oficial (`Get-FileHash ContabCore-Studio-Setup.exe -Algorithm SHA256`), instruyendo al Jefe o Contador a verificar el hash y pulsar *"Más información → Ejecutar de todas formas"* únicamente tras confirmar la coincidencia exacta. Una vez instalado en la PC Principal, las actualizaciones internas por LAN (`/updates/`) van verificadas por `SHA-512` + `TLS Certificate Pinning` (`DOC-02`).
2. **Hoja de Ruta de Reinversión Comercial (Eliminación de SmartScreen):**
   - Con los ingresos de las primeras `2` a `3` ventas del plan `ESTUDIO_PRO`, el proyecto adquiere firma de código oficial para eliminar por completo la advertencia SmartScreen frente a nuevos prospectos `TRIAL`:
     - **Opción Recomendada (Costo Eficiencia):** **Azure Trusted Signing** (anteriormente *Artifact Signing*, tarifa mensual accesible sin token físico USB, firma automatizable en GitHub Actions durante `npm run dist:commercial`).
     - **Alternativa Tradicional:** Certificado **OV / EV Code Signing** emitido por autoridad certificadora reconocida (DigiCert / Sectigo / GlobalSign) custodiado en HSM o token FIPS.

---

## 9. Playbook de Implantación y Soporte Comercial (`< 30 Minutos` por Estudio)

Procedimiento estándar repetible para poner en producción un estudio contable nuevo desde cero:

| Ventana de Tiempo | Fase Operativa | Acciones Exactas y Criterio de Verificación |
| :--- | :--- | :--- |
| **`00–08 min`** | **1. Preparación de PC Principal** | Verificar cable Ethernet Cat5e/Cat6 al router (`DOC-02 §5.3`), fijar reserva DHCP por MAC, ajustar Plan de Energía de Windows (`Suspender = Nunca`), validar UPS físico, ejecutar `.exe` verificando `SHA-256`. |
| **`08–16 min`** | **2. Onboarding y Ceremonia `Recovery Key`** | Elegir **"Configurar como PC Principal"** (`DOC-05 §4.1`), ingresar `studio_settings` (logotipo, `brand_accent_hex`, `Carpeta_Estudio`), crear usuario `SUPERADMIN`, imprimir/guardar la **`Recovery Key`** física con confirmación de 4 dígitos, activar licencia `.lic` o `TRIAL` en 1 clic. |
| **`16–24 min`** | **3. Ingesta Excel y Triple Respaldo** | Cargar plantilla portable `.cctpl` si aplica o ejecutar Wizard 4 Pasos (`DOC-04` / `DOC-05 §6`), resolver duplicados/Módulo 11, confirmar commit (`PRE_IMPORT`), importar cronograma anual `.ccsched` (`sunat_schedules`), registrar `USB Autorizada` (probar inserción y sync `SHA-256`) y vincular Google Drive OAuth (`$0/mes`). |
| **`24–30 min`** | **4. Emparejamiento y Capacitación Express (`< 5 min`)** | Generar código de `6 dígitos` en Pantalla 7, emparejar estaciones de oficina (mDNS) y equipos remotos (Tailscale `100.x.y.z`), validar TLS Pinning y realizar recorrido práctico de `5 minutos` con los contadores: Tablero `0–9` → `Enter` Acceso Ciego → descarga en `Carpeta_Estudio` → vincular constancia en Campaña. |

### Protocolo Comercial de Distribución de Actualizaciones (`portals.config.json` y Binarios)

1. **Ante Cambios Urgentes en SUNAT/SIRE/SUNAFIL (`RSK-01`):** Se actualiza y firma con `Ed25519` el archivo `portals.config.json` en el canal de soporte, se entrega al estudio (o se descarga al servidor del estudio) y el Jefe/Contador pulsa **`Difundir Selectores en Caliente`** en Pantalla 7 (`portals:config_updated`). Todas las PCs conectadas aplican los nuevos selectores CSS/XPath al instante sin reiniciar ni cortar sesiones.
2. **Ante Nuevas Versiones Binarias:** Se entrega el nuevo `ContabCore-Studio-Setup-<ver>.exe` + `latest.yml` (`SHA-512`) para depositarlo en `%ProgramData%\ContabCoreStudio\updates\` de la PC Principal; la red local entera actualiza sin descargas redundantes desde Internet.

---

## 10. Plan de Pruebas de Licenciamiento, Feature Flags y Aislamiento Multi-Estudio

Todas las pruebas se ejecutan con **Vitest** en directorios temporales aislados (`fs.mkdtempSync(path.join(os.tmpdir(), 'contabcore-lic-'))`, limpieza en `afterEach`), sin dependencias externas pagas (`RNF-14`, `Fase 4 DoD`):

| Suite de Pruebas (`tests/`) | Escenarios Obligatorios Verificados | Criterio de Aprobación |
| :--- | :--- | :--- |
| **`server/license-ed25519.test.ts`** | Verificación de `.lic` firmado con par `Ed25519` de pruebas; rechazo ante modificación de 1 byte en `maxPairedDevices`, `expiresAt`, `planTier` o `features`; invariancia ante reordenamiento de propiedades JSON y espacios en blanco; validación de `002_commercial_branding.sql` tras `001_init.sql`. | `100 %` de manipulaciones rechazadas con `INVALID_SIGNATURE`; `0` falsos negativos por formato JSON. |
| **`server/license-lifecycle-grace.test.ts`** | Comportamiento `PilotOpenLicenseProvider` (`PILOT_OPEN` con 100 % habilitado sin `.lic`); ciclo `TRIAL` (15/30 d) + bloqueo `TRIAL_ALREADY_USED` tras borrar SQLite preservando `trial_anchor.dpapi`; transición `EXPIRING_SOON` → `COMMERCIAL_OFFLINE_GRACE` (7 días operativos) → `EXPIRED_READONLY` (permite lectura, exportación y `.ccbak`; bloquea HTTP `402`/`403` nuevas escrituras de clientes/campañas). | `100 %` de transiciones exactas y soberanía de lectura/respaldo intacta al expirar. |
| **`server/license-clock-tamper.test.ts`** | Tolerancia de `<= 5 min` ante ajuste NTP benigno; detección inmediata de retroceso simulado de `-2 horas` o `-30 días` respecto a `last_seen_monotonic_utc` y `clock_anchor.dpapi`, con restauración automática al corregir reloj o activar `.lic` nuevo. | `0` falsos bloqueos en `<= 5 min` y `100 %` de detección en regresiones maliciosas. |
| **`server/license-feature-flags.test.ts`** | Prueba de integración Fastify con licencia `INICIAL` (`remoteTailscale: false`, `tempAccessPasses: false`, `maxPairedDevices: 3`): intento de emparejar 4.º dispositivo y llamadas a `/api/v1/passes/*` o `/api/v1/hierarchy/*` retornan rechazo controlado sin afectar funciones habilitadas. | `100 %` de endpoints respetando `ILicenseManager` sin filtrado lógico solo en UI. |
| **`server/multi-studio-isolation.test.ts`** | Instanciación paralela de dos directorios temporales independientes (`Estudio A` con `INICIAL` y acento `#047857` vs `Estudio B` con `ESTUDIO_PRO` y acento `#881337`): distintas llaves `VMK`, distintos clientes, exportación de plantilla `.cctpl` desde Estudio A e importación limpia en Estudio B reasignando `created_by`. | Cero mezcla de secretos/clientes entre estudios y `100 %` portabilidad de plantillas y cronogramas. |
| **`build/package-hygiene.test.ts`** | Escaneo del manifiesto `electron-builder.yml` y árbol de salida simulado `dist/` para ambos perfiles (`dist:pilot` y `dist:commercial`). | `0` archivos coincidiendo con `seed-dev.ts`, `datos_prueba_anonimizados`, `tools/license-keygen`, llaves privadas `.key`, `.xlsx` o `.sqlite`. |
