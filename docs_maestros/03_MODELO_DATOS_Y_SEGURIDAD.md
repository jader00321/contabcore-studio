# 03. Modelo de Datos SQLite, Arquitectura Criptográfica y Seguridad — ContabCore Studio

## 1. Metadatos del Documento y Trazabilidad

| Campo | Valor de Especificación |
| :--- | :--- |
| **Proyecto** | **ContabCore Studio** — Plataforma de Escritorio Empresarial Local-First para Estudios Contables Peruanos |
| **Código de Documento** | `DOC-03` (`03_MODELO_DATOS_Y_SEGURIDAD.md`) |
| **Versión** | `v1.0` |
| **Fecha de Emisión** | `2026-11-28` |
| **Estado** | Línea Base Aprobada de Esquema SQLite, Criptografía, RBAC y Continuidad |
| **Documento Base 1 (SOLO LECTURA)** | `DOC-01 v1.1` (`01_VISION_Y_REQUERIMIENTOS_PRODUCTO.md`) — `SHA-256`: `8826EFBAEF78C89F9017F200E0D18A8A423605D7F4F07C3E407973F5EED5991A` |
| **Documento Base 2 (SOLO LECTURA)** | `DOC-02 v1.0` (`02_ARQUITECTURA_SISTEMA_Y_RED.md`) — `SHA-256`: `8B262D013F509586F9914A50858E1F60DE3A08C44B66A135315D774A7244A290` |
| **Repositorio GitHub Destino** | `https://github.com/jader00321/contabcore-studio` (inicialización programada en Fase 0) |
| **Estándar de Archivo** | Codificación `UTF-8` sin BOM (`HAS_UTF8_BOM = false`), saltos de línea `LF` (`\n`), cero marcadores incompletos |

### Control de Versiones

| Versión | Fecha | Autoría | Descripción del Cambio |
| :--- | :--- | :--- | :--- |
| `v1.0` | `2026-11-28` | Arquitectura SQLite, Criptografía y Seguridad Aplicada | Especificación completa del esquema SQLite `001_init.sql` (29 tablas, índices de rendimiento, constraints Módulo 11, triggers `append-only`), handoff `DPAPI` a `UtilityProcess`, `Recovery Key` para desastres, bóveda `AES-256-GCM` con AAD, RBAC en servidor, máquina de estados de Pases Temporales, Triple Respaldo `.ccbak`, protocolo `sync_seq`, modelo STRIDE y plan de pruebas Vitest. |

### Matriz de Trazabilidad `1:1` con `DOC-01 v1.1` y `DOC-02 v1.0`

| Dominio de Diseño | Requerimientos Cubiertos (`DOC-01 v1.1`) | Componentes Vinculados (`DOC-02 v1.0`) | Sección en `DOC-03` |
| :--- | :--- | :--- | :---: |
| **Configuración, Licencia y Arranque** | `RF-01` a `RF-07`, `RN-01` a `RN-03` | `studio_settings`, `ILicenseManager` (`PILOT_OPEN`), `paired_devices`, `user_sessions` | `3`, `5`, `8` |
| **Cartera, Ciclo de Vida y `posible_retorno`** | `RF-08` a `RF-14`, `RN-07` a `RN-09` | `clients` (`ruc` único parcial, `ultimo_digito` `STORED`, `posible_retorno`), `client_tags`, `client_assignments`, `client_notes`, `custom_field_defs` | `2`, `3` |
| **Bóveda, AAD, Handoff DPAPI y Descargas** | `RF-15` a `RF-22`, `RNF-01` a `RNF-03`, `RN-04` a `RN-06`, `RN-10`, `RN-11` | `vault_entries` (`AES-256-GCM` + AAD), `portal_definitions` (18 portales), `client_downloads`, `MessagePort` VMK | `3`, `4`, `5` |
| **Importador Excel y Operación Diaria** | `RF-23` a `RF-42`, `RN-16`, `RN-18` | `import_batches`, `import_templates`, `sunat_schedules`, `campaigns`, `campaign_items`, `findings`, `direct_orders` | `2`, `3` |
| **Auditoría, Consola SQLite y Triple Respaldo** | `RF-43` a `RF-49`, `RNF-04`, `RNF-05`, `RN-12` a `RN-15`, `RN-18` | `audit_logs` + triggers anti-alteración, `authorized_usb_devices`, `backup_history`, `.ccbak`, OAuth PKCE `drive.file`, `Recovery Key` | `3`, `6`, `7` |
| **Sincronización, Amenazas y Calidad** | `RNF-10` a `RNF-16`, `RN-02` | `sync_seq` unidireccional, `schema_migrations`, `seed:dev` aislado, STRIDE y suites Vitest en `os.tmpdir()` | `8`, `9`, `10` |

---

## 2. Diagrama Entidad-Relación Completo

El modelo relacional normaliza el dominio contable peruano separando identidad/permisos, contribuyentes con ciclo de vida estricto, bóveda cifrada por portal, operación tributaria por períodos, flujo jerárquico de control y trazabilidad inmutable.

```mermaid
erDiagram
    STUDIO_SETTINGS ||--o{ USERS : "configura"
    USERS ||--o{ PAIRED_DEVICES : "revoca"
    USERS ||--o{ USER_SESSIONS : "abre"
    PAIRED_DEVICES ||--o{ USER_SESSIONS : "aloja"
    USERS ||--o{ CLIENT_ASSIGNMENTS : "opera"
    CLIENTS ||--o{ CLIENT_ASSIGNMENTS : "asigna"
    CLIENTS ||--o{ CLIENT_TAG_LINKS : "etiqueta"
    CLIENT_TAGS ||--o{ CLIENT_TAG_LINKS : "agrupa"
    CLIENTS ||--o{ CLIENT_NOTES : "documenta"
    CLIENTS ||--o{ CLIENT_LIFECYCLE_HISTORY : "registra"
    CLIENTS ||--o{ CLIENT_CUSTOM_VALUES : "extiende"
    CUSTOM_FIELD_DEFS ||--o{ CLIENT_CUSTOM_VALUES : "define"
    CLIENTS ||--o{ VAULT_ENTRIES : "custodia"
    PORTAL_DEFINITIONS ||--o{ VAULT_ENTRIES : "tipifica"
    CLIENTS ||--o{ TEMP_ACCESS_PASSES : "habilita"
    VAULT_ENTRIES ||--o{ TEMP_ACCESS_PASSES : "revela"
    USERS ||--o{ TEMP_ACCESS_PASSES : "solicita_aprueba"
    CLIENTS ||--o{ CLIENT_DOWNLOADS : "archiva"
    USERS ||--o{ CLIENT_DOWNLOADS : "descarga"
    CAMPAIGNS ||--o{ CAMPAIGN_ITEMS : "contiene"
    CLIENTS ||--o{ CAMPAIGN_ITEMS : "cumple"
    CLIENT_DOWNLOADS ||--o{ CAMPAIGN_ITEMS : "evidencia"
    CLIENTS ||--o{ FINDINGS : "reporta"
    CAMPAIGN_ITEMS ||--o{ FINDINGS : "origina"
    FINDINGS ||--o{ FINDING_COMMENTS : "detalla"
    CLIENTS ||--o{ DIRECT_ORDERS : "vincula"
    USERS ||--o{ DIRECT_ORDERS : "emite_ejecuta"
    IMPORT_TEMPLATES ||--o{ IMPORT_BATCHES : "guia"
    BACKUP_HISTORY ||--o{ IMPORT_BATCHES : "respalda"
    AUTHORIZED_USB_DEVICES ||--o{ BACKUP_HISTORY : "sincroniza"
    USERS ||--o{ AUDIT_LOGS : "audita"
```

---

## 3. Esquema SQLite Completo y Ejecutable (DDL v1)

### 3.1 Convenciones Estructurales y Pragmas Obligatorios

1. **Claves Primarias y Orden Temporal:** Todas las entidades de negocio emplean claves primarias `TEXT` generadas mediante `UUIDv7` (ordenables cronológicamente con impacto mínimo en fragmentación de árboles B+ en SQLite). La tabla `audit_logs` añade además `seq INTEGER PRIMARY KEY AUTOINCREMENT` para garantizar encadenamiento secuencial determinístico.
2. **Temporalidad:** Todas las columnas de fecha-hora (`created_at`, `updated_at`, `expires_at`, `revoked_at`, `downloaded_at`) almacenan texto ISO-8601 en UTC (`YYYY-MM-DDTHH:MM:SS.SSSZ`). La conversión de presentación y el cálculo de corte `fin de turno` aplican zona horaria `America/Lima` (`UTC-5`).
3. **Inspección Técnica Externa (`SQLite CLI`, `DB Browser for SQLite`, `DBeaver`):** El esquema evita extensiones propietarias no estándar para que cualquier visor SQLite moderno lea estructura, conteos e índices sin errores cuando se abre bajo `?mode=ro`, manteniendo las columnas secretas de `vault_entries` cifradas en `BLOB` con `AES-256-GCM`.
4. **Soporte Delta Unidireccional (`Servidor → Cliente`):** Las tablas replicables al Caché Offline `read-only` incorporan `sync_seq INTEGER NOT NULL DEFAULT 0`, actualizado atómicamente mediante un contador monotónico gestionado en el servicio transaccional del servidor embebido.

### 3.2 Script DDL Completo (`001_init.sql`)

```sql
-- ============================================================================
-- ContabCore Studio - Migracion Inicial 001_init.sql
-- Motor objetivo: SQLite 3 (better-sqlite3 en modo WAL)
-- Codificacion: UTF-8 sin BOM | Saltos de linea: LF
-- ============================================================================

PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA temp_store = MEMORY;

-- ----------------------------------------------------------------------------
-- GRUPO 1: CONFIGURACION, MIGRACIONES Y LICENCIAMIENTO
-- ----------------------------------------------------------------------------

CREATE TABLE schema_migrations (
    version          TEXT PRIMARY KEY,
    name             TEXT NOT NULL,
    checksum_sha256  TEXT NOT NULL CHECK (length(checksum_sha256) = 64),
    applied_at       TEXT NOT NULL
);

CREATE TABLE studio_settings (
    id                           TEXT PRIMARY KEY CHECK (id = 'default'),
    studio_name                  TEXT NOT NULL CHECK (length(trim(studio_name)) > 0),
    studio_ruc                   TEXT CHECK (
        studio_ruc IS NULL OR (
            length(studio_ruc) = 11 AND
            studio_ruc GLOB '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'
        )
    ),
    commercial_brand             TEXT NOT NULL DEFAULT 'ContabCore Studio',
    logo_path                    TEXT,
    downloads_root_path          TEXT NOT NULL CHECK (length(trim(downloads_root_path)) > 0),
    shift_end_time_pet           TEXT NOT NULL DEFAULT '19:00' CHECK (shift_end_time_pet GLOB '[0-2][0-9]:[0-5][0-9]'),
    backup_retention_local       INTEGER NOT NULL DEFAULT 14 CHECK (backup_retention_local BETWEEN 3 AND 365),
    backup_retention_drive_daily INTEGER NOT NULL DEFAULT 14 CHECK (backup_retention_drive_daily BETWEEN 3 AND 180),
    backup_retention_drive_weekly INTEGER NOT NULL DEFAULT 4 CHECK (backup_retention_drive_weekly BETWEEN 1 AND 52),
    offline_cache_ttl_hours      INTEGER NOT NULL DEFAULT 72 CHECK (offline_cache_ttl_hours BETWEEN 1 AND 168),
    sqlite_sync_mode             TEXT NOT NULL DEFAULT 'NORMAL' CHECK (sqlite_sync_mode IN ('NORMAL', 'FULL')),
    en_tramite_alert_days        INTEGER NOT NULL DEFAULT 30 CHECK (en_tramite_alert_days BETWEEN 1 AND 365),
    updated_at                   TEXT NOT NULL,
    updated_by                   TEXT,
    sync_seq                     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE license_state (
    id                 TEXT PRIMARY KEY CHECK (id = 'active'),
    mode               TEXT NOT NULL CHECK (mode IN ('PILOT_OPEN', 'COMMERCIAL_SIGNED', 'COMMERCIAL_OFFLINE_GRACE')),
    license_id         TEXT,
    studio_ruc         TEXT,
    issued_at          TEXT,
    expires_at         TEXT,
    features_json      TEXT NOT NULL DEFAULT '{}',
    signature_ed25519  TEXT,
    last_verified_at   TEXT NOT NULL,
    updated_at         TEXT NOT NULL,
    sync_seq           INTEGER NOT NULL DEFAULT 0
);

-- ----------------------------------------------------------------------------
-- GRUPO 2: IDENTIDAD, DISPOSITIVOS EMPAREJADOS Y SESIONES
-- ----------------------------------------------------------------------------

CREATE TABLE users (
    id                      TEXT PRIMARY KEY,
    username                TEXT NOT NULL UNIQUE CHECK (length(trim(username)) >= 3),
    full_name               TEXT NOT NULL CHECK (length(trim(full_name)) >= 2),
    role                    TEXT NOT NULL CHECK (role IN (
        'SUPERADMIN',
        'OPERATIONAL_ADMIN',
        'TRUSTED_REMOTE_ADMIN',
        'ACCOUNTANT_WORKER',
        'TECH_SUPPORT'
    )),
    password_hash           TEXT NOT NULL,
    pin_hash                TEXT,
    pin_failed_attempts     INTEGER NOT NULL DEFAULT 0 CHECK (pin_failed_attempts >= 0),
    pin_locked_until        TEXT,
    can_view_secrets_direct INTEGER NOT NULL DEFAULT 0 CHECK (can_view_secrets_direct IN (0, 1)),
    secret_scope            TEXT NOT NULL DEFAULT 'NONE' CHECK (secret_scope IN ('NONE', 'ASSIGNED', 'SUPERVISED', 'GLOBAL')),
    offline_cache_policy    TEXT NOT NULL DEFAULT 'DIRECTORY_ONLY' CHECK (offline_cache_policy IN ('FULL_READONLY', 'DIRECTORY_ONLY', 'DISABLED')),
    is_active               INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at              TEXT NOT NULL,
    updated_at              TEXT NOT NULL,
    sync_seq                INTEGER NOT NULL DEFAULT 0,
    CHECK (
        role != 'ACCOUNTANT_WORKER' OR (can_view_secrets_direct = 0 AND offline_cache_policy != 'FULL_READONLY')
    ),
    CHECK (
        role != 'TECH_SUPPORT' OR (can_view_secrets_direct = 0 AND secret_scope = 'NONE' AND offline_cache_policy = 'DISABLED')
    )
);

CREATE TABLE paired_devices (
    id                  TEXT PRIMARY KEY,
    device_id           TEXT NOT NULL UNIQUE,
    device_name         TEXT NOT NULL,
    node_role           TEXT NOT NULL CHECK (node_role IN ('SERVER_MAIN', 'CLIENT_LAN', 'CLIENT_REMOTE', 'CLIENT_HYBRID_BOSS')),
    public_key_ed25519  TEXT NOT NULL,
    is_revoked          INTEGER NOT NULL DEFAULT 0 CHECK (is_revoked IN (0, 1)),
    revoked_at          TEXT,
    revoked_by          TEXT REFERENCES users(id),
    last_seen_at        TEXT,
    app_version         TEXT,
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL,
    sync_seq            INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE user_sessions (
    id                 TEXT PRIMARY KEY,
    user_id            TEXT NOT NULL REFERENCES users(id),
    device_id          TEXT NOT NULL REFERENCES paired_devices(id),
    token_hash_sha256  TEXT NOT NULL UNIQUE CHECK (length(token_hash_sha256) = 64),
    transport_mode     TEXT NOT NULL CHECK (transport_mode IN ('LOCAL_SERVER', 'LAN', 'TAILSCALE')),
    issued_at          TEXT NOT NULL,
    expires_at         TEXT NOT NULL,
    revoked_at         TEXT,
    last_activity_at   TEXT NOT NULL
);

-- ----------------------------------------------------------------------------
-- GRUPO 3: CARTERA DE CONTRIBUYENTES, CICLO DE VIDA Y CAMPOS DINAMICOS
-- ----------------------------------------------------------------------------

CREATE TABLE clients (
    id                       TEXT PRIMARY KEY,
    ruc                      TEXT CHECK (
        ruc IS NULL OR (
            length(ruc) = 11 AND
            ruc GLOB '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]' AND
            (
                11 - (
                    (
                        5 * CAST(substr(ruc, 1, 1) AS INTEGER) +
                        4 * CAST(substr(ruc, 2, 1) AS INTEGER) +
                        3 * CAST(substr(ruc, 3, 1) AS INTEGER) +
                        2 * CAST(substr(ruc, 4, 1) AS INTEGER) +
                        7 * CAST(substr(ruc, 5, 1) AS INTEGER) +
                        6 * CAST(substr(ruc, 6, 1) AS INTEGER) +
                        5 * CAST(substr(ruc, 7, 1) AS INTEGER) +
                        4 * CAST(substr(ruc, 8, 1) AS INTEGER) +
                        3 * CAST(substr(ruc, 9, 1) AS INTEGER) +
                        2 * CAST(substr(ruc, 10, 1) AS INTEGER)
                    ) % 11
                )
            ) % 10 = CAST(substr(ruc, 11, 1) AS INTEGER)
        )
    ),
    ultimo_digito            INTEGER GENERATED ALWAYS AS (
        CASE
            WHEN ruc IS NOT NULL AND length(ruc) = 11 THEN CAST(substr(ruc, 11, 1) AS INTEGER)
            ELSE NULL
        END
    ) STORED,
    razon_social             TEXT NOT NULL CHECK (length(trim(razon_social)) > 0),
    nombre_comercial         TEXT,
    dni_titular              TEXT CHECK (
        dni_titular IS NULL OR (
            length(dni_titular) = 8 AND
            dni_titular GLOB '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'
        )
    ),
    lifecycle_status         TEXT NOT NULL CHECK (lifecycle_status IN (
        'EN_TRAMITE',
        'ACTIVO',
        'SUSPENDIDO_TEMPORAL',
        'BAJA_DEFINITIVA',
        'BAJA_OFICIO'
    )),
    posible_retorno          INTEGER NOT NULL DEFAULT 0 CHECK (
        posible_retorno IN (0, 1) AND
        (posible_retorno = 0 OR lifecycle_status = 'SUSPENDIDO_TEMPORAL')
    ),
    regimen                  TEXT NOT NULL CHECK (regimen IN ('RMT', 'RE', 'RG', 'RUS', '1RA', '4TA', 'SIN_REGIMEN')),
    plame_mode               TEXT NOT NULL DEFAULT 'NO' CHECK (plame_mode IN ('NO', 'PLAME', 'PLAME_AFP', 'PLAME_RXH')),
    sire_afecto              INTEGER NOT NULL DEFAULT 0 CHECK (sire_afecto IN (0, 1)),
    sire_afecto_desde        TEXT,
    acreditacion_mype_fecha  TEXT,
    pdt_710_estado           TEXT NOT NULL DEFAULT 'NO_APLICA' CHECK (pdt_710_estado IN ('NO_APLICA', 'PENDIENTE', 'PRESENTADO', 'EXONERADO')),
    renta_anual_monto        REAL,
    beneficiario_final       INTEGER NOT NULL DEFAULT 0 CHECK (beneficiario_final IN (0, 1)),
    fraccionamiento_info     TEXT,
    es_prico                 INTEGER NOT NULL DEFAULT 0 CHECK (es_prico IN (0, 1)),
    direccion                TEXT,
    telefono                 TEXT,
    fecha_inicio             TEXT,
    cuentas_bancarias        TEXT,
    source_sheet             TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source_sheet IN ('PRINCIPAL', 'EN_TRAMITE', 'RTA_4TA', 'MANUAL', 'OTRO_ESTUDIO')),
    is_deleted               INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
    created_at               TEXT NOT NULL,
    updated_at               TEXT NOT NULL,
    sync_seq                 INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE client_tags (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
    color_hex    TEXT NOT NULL DEFAULT '#1E40AF' CHECK (color_hex GLOB '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'),
    description  TEXT,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    sync_seq     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE client_tag_links (
    client_id    TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    tag_id       TEXT NOT NULL REFERENCES client_tags(id) ON DELETE CASCADE,
    assigned_at  TEXT NOT NULL,
    assigned_by  TEXT REFERENCES users(id),
    PRIMARY KEY (client_id, tag_id)
);

CREATE TABLE client_assignments (
    id               TEXT PRIMARY KEY,
    client_id        TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    user_id          TEXT NOT NULL REFERENCES users(id),
    assignment_role  TEXT NOT NULL DEFAULT 'PRIMARY_ACCOUNTANT' CHECK (assignment_role IN ('PRIMARY_ACCOUNTANT', 'TRUSTED_ADMIN_SCOPE', 'BACKUP_SUPPORT')),
    assigned_by      TEXT NOT NULL REFERENCES users(id),
    is_active        INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    assigned_at      TEXT NOT NULL,
    revoked_at       TEXT,
    sync_seq         INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE client_notes (
    id            TEXT PRIMARY KEY,
    client_id     TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    note_type     TEXT NOT NULL CHECK (note_type IN ('EXCEL_COMMENT', 'OPERATIONAL', 'LIFECYCLE', 'TAX_ALERT')),
    origin_sheet  TEXT,
    origin_cell   TEXT,
    content       TEXT NOT NULL CHECK (length(trim(content)) > 0),
    created_by    TEXT REFERENCES users(id),
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    sync_seq      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE client_lifecycle_history (
    id                        TEXT PRIMARY KEY,
    client_id                 TEXT NOT NULL REFERENCES clients(id),
    previous_status           TEXT,
    new_status                TEXT NOT NULL CHECK (new_status IN ('EN_TRAMITE', 'ACTIVO', 'SUSPENDIDO_TEMPORAL', 'BAJA_DEFINITIVA', 'BAJA_OFICIO')),
    posible_retorno_snapshot  INTEGER NOT NULL DEFAULT 0 CHECK (posible_retorno_snapshot IN (0, 1)),
    reason                    TEXT NOT NULL CHECK (length(trim(reason)) > 0),
    changed_by                TEXT NOT NULL REFERENCES users(id),
    changed_at                TEXT NOT NULL,
    sync_seq                  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE custom_field_defs (
    id             TEXT PRIMARY KEY,
    field_key      TEXT NOT NULL UNIQUE CHECK (field_key GLOB '[a-z][a-z0-9_]*'),
    label          TEXT NOT NULL CHECK (length(trim(label)) > 0),
    field_type     TEXT NOT NULL CHECK (field_type IN ('TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'SELECT')),
    options_json   TEXT,
    is_required    INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0, 1)),
    display_order  INTEGER NOT NULL DEFAULT 0,
    is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL,
    sync_seq       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE client_custom_values (
    id            TEXT PRIMARY KEY,
    client_id     TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    field_def_id  TEXT NOT NULL REFERENCES custom_field_defs(id) ON DELETE CASCADE,
    value_text    TEXT,
    updated_at    TEXT NOT NULL,
    updated_by    TEXT REFERENCES users(id),
    sync_seq      INTEGER NOT NULL DEFAULT 0,
    UNIQUE (client_id, field_def_id)
);

-- ----------------------------------------------------------------------------
-- GRUPO 4: BOVEDA CIFRADA, PORTALES, PASES TEMPORALES Y DESCARGAS
-- ----------------------------------------------------------------------------

CREATE TABLE portal_definitions (
    portal_code           TEXT PRIMARY KEY,
    display_name          TEXT NOT NULL,
    category              TEXT NOT NULL CHECK (category IN ('SUNAT_SOL', 'SUNAT_NUEVA_PLATAFORMA', 'EXTERNO', 'CONSULTA_PUBLICA')),
    launch_url            TEXT NOT NULL,
    requires_credentials  INTEGER NOT NULL DEFAULT 1 CHECK (requires_credentials IN (0, 1)),
    credential_kind       TEXT NOT NULL CHECK (credential_kind IN (
        'SOL',
        'DNI_CLAVE',
        'AFPNET',
        'ONP',
        'DETRACCIONES_BN',
        'SUNAFIL',
        'RNP_OSCE',
        'SENCICO',
        'EMAIL_CLIENTE',
        'PUBLIC_RUC',
        'CUSTOM'
    )),
    selectors_json        TEXT NOT NULL,
    config_version        TEXT NOT NULL,
    sort_order            INTEGER NOT NULL,
    is_active             INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    updated_at            TEXT NOT NULL,
    sync_seq              INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE vault_entries (
    id                 TEXT PRIMARY KEY,
    client_id          TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    portal_code        TEXT NOT NULL CHECK (portal_code IN (
        'SUNAT_SOL',
        'SUNAT_DNI',
        'AFPNET',
        'ONP',
        'DETRACCIONES_BN',
        'SUNAFIL',
        'RNP_OSCE',
        'SENCICO',
        'EMAIL_CLIENTE',
        'CUSTOM'
    )),
    label              TEXT NOT NULL,
    username_plain     TEXT,
    secret_ciphertext  BLOB NOT NULL,
    secret_iv          BLOB NOT NULL CHECK (length(secret_iv) = 12),
    secret_auth_tag    BLOB NOT NULL CHECK (length(secret_auth_tag) = 16),
    key_version        INTEGER NOT NULL DEFAULT 1 CHECK (key_version >= 1),
    health_status      TEXT NOT NULL DEFAULT 'SIN_VERIFICAR' CHECK (health_status IN ('OK', 'RECHAZADA', 'SIN_VERIFICAR')),
    last_login_at      TEXT,
    created_at         TEXT NOT NULL,
    updated_at         TEXT NOT NULL,
    updated_by         TEXT REFERENCES users(id),
    sync_seq           INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE temp_access_passes (
    id                TEXT PRIMARY KEY,
    worker_user_id    TEXT NOT NULL REFERENCES users(id),
    approver_user_id  TEXT REFERENCES users(id),
    client_id         TEXT NOT NULL REFERENCES clients(id),
    vault_entry_id    TEXT NOT NULL REFERENCES vault_entries(id),
    reason            TEXT NOT NULL CHECK (length(trim(reason)) >= 5),
    duration_preset   TEXT NOT NULL CHECK (duration_preset IN ('15_MIN', '30_MIN', '2_HOURS', 'END_OF_SHIFT')),
    status            TEXT NOT NULL CHECK (status IN ('PENDIENTE', 'APROBADO', 'RECHAZADO', 'EXPIRADO', 'REVOCADO')),
    decision_note     TEXT,
    requested_at      TEXT NOT NULL,
    decided_at        TEXT,
    expires_at        TEXT,
    revoked_at        TEXT,
    revoked_by        TEXT REFERENCES users(id),
    updated_at        TEXT NOT NULL,
    sync_seq          INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE client_downloads (
    id               TEXT PRIMARY KEY,
    client_id        TEXT NOT NULL REFERENCES clients(id),
    portal_code      TEXT NOT NULL,
    period_ym        TEXT NOT NULL CHECK (period_ym GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
    file_name        TEXT NOT NULL,
    relative_path    TEXT NOT NULL,
    full_path        TEXT NOT NULL,
    file_size_bytes  INTEGER NOT NULL CHECK (file_size_bytes >= 0),
    sha256           TEXT NOT NULL CHECK (length(sha256) = 64),
    downloaded_by    TEXT NOT NULL REFERENCES users(id),
    downloaded_at    TEXT NOT NULL,
    sync_seq         INTEGER NOT NULL DEFAULT 0
);

-- ----------------------------------------------------------------------------
-- GRUPO 5: RESPALDOS, USB AUTORIZADAS E IMPORTADOR EXCEL
-- ----------------------------------------------------------------------------

CREATE TABLE authorized_usb_devices (
    id               TEXT PRIMARY KEY,
    hardware_serial  TEXT NOT NULL CHECK (length(trim(hardware_serial)) > 0),
    volume_serial    TEXT NOT NULL CHECK (length(trim(volume_serial)) > 0),
    label            TEXT NOT NULL,
    authorized_by    TEXT NOT NULL REFERENCES users(id),
    is_active        INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    last_sync_at     TEXT,
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL,
    UNIQUE (hardware_serial, volume_serial)
);

CREATE TABLE backup_history (
    id                   TEXT PRIMARY KEY,
    target_type          TEXT NOT NULL CHECK (target_type IN ('LOCAL', 'USB', 'GOOGLE_DRIVE')),
    file_name            TEXT NOT NULL,
    destination_path_or_id TEXT NOT NULL,
    size_bytes           INTEGER NOT NULL CHECK (size_bytes >= 0),
    sha256               TEXT NOT NULL CHECK (length(sha256) = 64),
    status               TEXT NOT NULL CHECK (status IN ('EXITOSO', 'FALLIDO', 'VERIFICADO')),
    trigger_mode         TEXT NOT NULL CHECK (trigger_mode IN ('AUTO_SCHEDULED', 'AUTO_USB_INSERT', 'PRE_IMPORT', 'PRE_RESTORE', 'MANUAL_SUPERADMIN')),
    usb_device_id        TEXT REFERENCES authorized_usb_devices(id),
    triggered_by         TEXT REFERENCES users(id),
    origin_device_id     TEXT NOT NULL,
    error_message        TEXT,
    created_at           TEXT NOT NULL
);

CREATE TABLE import_templates (
    id                   TEXT PRIMARY KEY,
    name                 TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
    description          TEXT,
    sheet_rules_json     TEXT NOT NULL,
    column_mapping_json  TEXT NOT NULL,
    is_default           INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    created_by           TEXT NOT NULL REFERENCES users(id),
    created_at           TEXT NOT NULL,
    updated_at           TEXT NOT NULL
);

CREATE TABLE import_batches (
    id                   TEXT PRIMARY KEY,
    source_filename      TEXT NOT NULL,
    source_sha256        TEXT NOT NULL CHECK (length(source_sha256) = 64),
    template_id          TEXT REFERENCES import_templates(id),
    pre_import_backup_id TEXT REFERENCES backup_history(id),
    total_rows_read      INTEGER NOT NULL CHECK (total_rows_read >= 0),
    created_count        INTEGER NOT NULL CHECK (created_count >= 0),
    updated_count        INTEGER NOT NULL CHECK (updated_count >= 0),
    duplicates_resolved  INTEGER NOT NULL CHECK (duplicates_resolved >= 0),
    comments_rescued     INTEGER NOT NULL CHECK (comments_rescued >= 0),
    spaces_trimmed       INTEGER NOT NULL CHECK (spaces_trimmed >= 0),
    formulas_handled     INTEGER NOT NULL CHECK (formulas_handled >= 0),
    ruc_errors_fixed     INTEGER NOT NULL CHECK (ruc_errors_fixed >= 0),
    rows_without_ruc     INTEGER NOT NULL CHECK (rows_without_ruc >= 0),
    status               TEXT NOT NULL CHECK (status IN ('DRY_RUN', 'COMMITTED', 'ROLLED_BACK', 'FAILED')),
    summary_json         TEXT NOT NULL,
    executed_by          TEXT NOT NULL REFERENCES users(id),
    executed_at          TEXT NOT NULL
);

-- ----------------------------------------------------------------------------
-- GRUPO 6: OPERACION CONTABLE, CAMPAÑAS Y FLUJO JERARQUICO
-- ----------------------------------------------------------------------------

CREATE TABLE sunat_schedules (
    id             TEXT PRIMARY KEY,
    fiscal_year    INTEGER NOT NULL CHECK (fiscal_year BETWEEN 2020 AND 2100),
    period_ym      TEXT NOT NULL CHECK (period_ym GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
    schedule_type  TEXT NOT NULL CHECK (schedule_type IN ('GENERAL', 'BUENOS_CONTRIBUYENTES', 'PLAME', 'SIRE', 'RENTA_ANUAL')),
    ultimo_digito  INTEGER NOT NULL CHECK (ultimo_digito BETWEEN 0 AND 9),
    due_date       TEXT NOT NULL CHECK (due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    updated_by     TEXT REFERENCES users(id),
    updated_at     TEXT NOT NULL,
    sync_seq       INTEGER NOT NULL DEFAULT 0,
    UNIQUE (period_ym, schedule_type, ultimo_digito)
);

CREATE TABLE campaigns (
    id                  TEXT PRIMARY KEY,
    name                TEXT NOT NULL CHECK (length(trim(name)) > 0),
    campaign_type       TEXT NOT NULL CHECK (campaign_type IN (
        'PDT_621_SIRE',
        'PLAME_AFP_ONP',
        'RENTA_ANUAL',
        'BENEFICIARIO_FINAL',
        'BUZON_SUNAT_SUNAFIL',
        'PERSONALIZADA'
    )),
    period_ym           TEXT NOT NULL CHECK (period_ym GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
    status              TEXT NOT NULL CHECK (status IN ('ACTIVA', 'CERRADA', 'ARCHIVADA')),
    target_filter_json  TEXT NOT NULL DEFAULT '{}',
    created_by          TEXT NOT NULL REFERENCES users(id),
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL,
    sync_seq            INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE campaign_items (
    id                TEXT PRIMARY KEY,
    campaign_id       TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    client_id         TEXT NOT NULL REFERENCES clients(id),
    assigned_user_id  TEXT REFERENCES users(id),
    due_date          TEXT,
    status            TEXT NOT NULL CHECK (status IN ('PENDIENTE', 'EN_PROCESO', 'PRESENTADO', 'NO_APLICA', 'OBSERVADO')),
    download_id       TEXT REFERENCES client_downloads(id),
    orden_numero      TEXT,
    note              TEXT,
    completed_by      TEXT REFERENCES users(id),
    completed_at      TEXT,
    updated_at        TEXT NOT NULL,
    sync_seq          INTEGER NOT NULL DEFAULT 0,
    UNIQUE (campaign_id, client_id)
);

CREATE TABLE findings (
    id                    TEXT PRIMARY KEY,
    client_id             TEXT NOT NULL REFERENCES clients(id),
    campaign_item_id      TEXT REFERENCES campaign_items(id),
    reported_by           TEXT NOT NULL REFERENCES users(id),
    triaged_by            TEXT REFERENCES users(id),
    escalated_to_boss_by  TEXT REFERENCES users(id),
    category              TEXT NOT NULL CHECK (category IN (
        'MULTA_TRIBUTARIA',
        'NOTIFICACION_SUNAFIL',
        'DEUDA_COACTIVA',
        'CLAVE_INVALIDA',
        'DETRACCION_OBSERVADA',
        'SOLICITUD_CAMBIO_ESTADO',
        'OTRO'
    )),
    severity              TEXT NOT NULL CHECK (severity IN ('BAJA', 'MEDIA', 'ALTA', 'CRITICA')),
    status                TEXT NOT NULL CHECK (status IN ('ABIERTO', 'EN_TRIAJE_CONTADOR', 'ESCALADO_JEFE', 'RESUELTO', 'CERRADO')),
    title                 TEXT NOT NULL CHECK (length(trim(title)) > 0),
    description           TEXT NOT NULL CHECK (length(trim(description)) > 0),
    resolution_summary    TEXT,
    created_at            TEXT NOT NULL,
    updated_at            TEXT NOT NULL,
    closed_at             TEXT,
    sync_seq              INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE finding_comments (
    id                TEXT PRIMARY KEY,
    finding_id        TEXT NOT NULL REFERENCES findings(id) ON DELETE CASCADE,
    author_user_id    TEXT NOT NULL REFERENCES users(id),
    visibility_scope  TEXT NOT NULL DEFAULT 'INTERNAL' CHECK (visibility_scope IN ('INTERNAL', 'BOSS_ESCALATION_NOTE')),
    body              TEXT NOT NULL CHECK (length(trim(body)) > 0),
    created_at        TEXT NOT NULL,
    sync_seq          INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE direct_orders (
    id                    TEXT PRIMARY KEY,
    issued_by             TEXT NOT NULL REFERENCES users(id),
    assigned_to           TEXT NOT NULL REFERENCES users(id),
    client_id             TEXT REFERENCES clients(id),
    title                 TEXT NOT NULL CHECK (length(trim(title)) > 0),
    instructions          TEXT NOT NULL CHECK (length(trim(instructions)) > 0),
    priority              TEXT NOT NULL CHECK (priority IN ('NORMAL', 'URGENTE', 'CRITICA')),
    status                TEXT NOT NULL CHECK (status IN ('EMITIDA', 'LEIDA', 'EN_PROGRESO', 'COMPLETADA', 'CANCELADA')),
    due_at                TEXT,
    acked_at              TEXT,
    completed_at          TEXT,
    evidence_note         TEXT,
    evidence_download_id  TEXT REFERENCES client_downloads(id),
    created_at            TEXT NOT NULL,
    updated_at            TEXT NOT NULL,
    sync_seq              INTEGER NOT NULL DEFAULT 0
);

-- ----------------------------------------------------------------------------
-- GRUPO 7: AUDITORIA INMUTABLE TAMPER-EVIDENT
-- ----------------------------------------------------------------------------

CREATE TABLE audit_logs (
    seq            INTEGER PRIMARY KEY AUTOINCREMENT,
    id             TEXT NOT NULL UNIQUE,
    event_type     TEXT NOT NULL,
    actor_user_id  TEXT REFERENCES users(id),
    actor_role     TEXT,
    device_id      TEXT,
    client_id      TEXT,
    entity_type    TEXT NOT NULL,
    entity_id      TEXT,
    summary        TEXT NOT NULL,
    metadata_json  TEXT NOT NULL DEFAULT '{}',
    prev_hash      TEXT NOT NULL CHECK (length(prev_hash) = 64),
    entry_hash     TEXT NOT NULL UNIQUE CHECK (length(entry_hash) = 64),
    created_at     TEXT NOT NULL
);

CREATE TRIGGER trg_audit_logs_prevent_update
BEFORE UPDATE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'AUDIT_LOGS_APPEND_ONLY_UPDATE_FORBIDDEN');
END;

CREATE TRIGGER trg_audit_logs_prevent_delete
BEFORE DELETE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'AUDIT_LOGS_APPEND_ONLY_DELETE_FORBIDDEN');
END;

-- ----------------------------------------------------------------------------
-- INDICES DE UNICIDAD PARCIAL, RENDIMIENTO (< 50 ms) Y SINCRONIZACION
-- ----------------------------------------------------------------------------

CREATE UNIQUE INDEX idx_clients_ruc_unique ON clients(ruc) WHERE ruc IS NOT NULL;
CREATE INDEX idx_clients_razon_social ON clients(razon_social COLLATE NOCASE);
CREATE INDEX idx_clients_lifecycle_digito ON clients(lifecycle_status, ultimo_digito);
CREATE INDEX idx_clients_posible_retorno ON clients(lifecycle_status, posible_retorno) WHERE lifecycle_status = 'SUSPENDIDO_TEMPORAL';
CREATE INDEX idx_clients_dni ON clients(dni_titular) WHERE dni_titular IS NOT NULL;
CREATE INDEX idx_clients_sync_seq ON clients(sync_seq);

CREATE UNIQUE INDEX idx_assignments_active_unique ON client_assignments(client_id, user_id, assignment_role) WHERE is_active = 1;
CREATE INDEX idx_assignments_user_active ON client_assignments(user_id, is_active);
CREATE INDEX idx_assignments_sync_seq ON client_assignments(sync_seq);

CREATE INDEX idx_notes_client_created ON client_notes(client_id, created_at DESC);
CREATE INDEX idx_lifecycle_hist_client ON client_lifecycle_history(client_id, changed_at DESC);
CREATE INDEX idx_custom_values_client ON client_custom_values(client_id);

CREATE INDEX idx_vault_client_portal ON vault_entries(client_id, portal_code);
CREATE INDEX idx_vault_sync_seq ON vault_entries(sync_seq);

CREATE INDEX idx_passes_worker_status ON temp_access_passes(worker_user_id, status, expires_at);
CREATE INDEX idx_passes_pending ON temp_access_passes(status, requested_at DESC) WHERE status = 'PENDIENTE';
CREATE INDEX idx_passes_sync_seq ON temp_access_passes(sync_seq);

CREATE INDEX idx_downloads_client_period ON client_downloads(client_id, period_ym, downloaded_at DESC);
CREATE INDEX idx_downloads_sync_seq ON client_downloads(sync_seq);

CREATE INDEX idx_campaign_items_status ON campaign_items(campaign_id, status, due_date);
CREATE INDEX idx_campaign_items_user ON campaign_items(assigned_user_id, status);
CREATE INDEX idx_campaign_items_sync_seq ON campaign_items(sync_seq);

CREATE INDEX idx_findings_status_sev ON findings(status, severity, created_at DESC);
CREATE INDEX idx_findings_client ON findings(client_id, created_at DESC);
CREATE INDEX idx_direct_orders_target ON direct_orders(assigned_to, status, priority);
CREATE INDEX idx_direct_orders_sync_seq ON direct_orders(sync_seq);

CREATE INDEX idx_sessions_user_active ON user_sessions(user_id, expires_at) WHERE revoked_at IS NULL;
CREATE INDEX idx_backup_history_target ON backup_history(target_type, created_at DESC);
CREATE INDEX idx_audit_created_at ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_client_event ON audit_logs(client_id, event_type, seq DESC);
```

---

## 4. Arquitectura Criptográfica, Handoff DPAPI y Protección de Bóveda

### 4.1 Jerarquía de Llaves y Handoff `Main Process (DPAPI)` → `UtilityProcess`

Electron restringe el uso de `safeStorage` (**Windows DPAPI**, `CryptProtectData` / `CryptUnprotectData`) al `Main Process` una vez completado `app.whenReady()`. Dado que el servidor embebido (`Fastify` + `better-sqlite3`) se ejecuta en un `UtilityProcess` aislado para no bloquear la interfaz (`DOC-02`), la entrega de la llave maestra sigue este protocolo estricto:

1. **Generación de la Vault Master Key (`VMK`):** Al inicializar la PC Principal por primera vez, el `Main Process` genera `VMK` de `256 bits` (`32 bytes`) con `crypto.randomBytes(32)`.
2. **Envoltura en Disco (`DPAPI`):** `Main Process` envuelve `VMK` usando `safeStorage.encryptString(vmkHex)` y persiste el blob en `%ProgramData%\ContabCoreStudio\keys\vmk.dpapi`.
3. **Transferencia en Memoria por `MessagePort` Privado:** Al iniciar el `UtilityProcess` servidor:
   - `Main Process` invoca `safeStorage.decryptString()` obteniendo `VMK` en memoria volátil (`Buffer` de 32 bytes).
   - Crea un `MessageChannelMain()`, envía `port2` al `UtilityProcess` mediante `serverProc.postMessage({ type: 'bootstrap:init' }, [port2])` y transmite `VMK` únicamente por `port1.postMessage({ vmk })`.
   - Inmediatamente tras la confirmación `bootstrap:ack`, `Main Process` sobrescribe su buffer temporal (`vmkBuffer.fill(0)`) y cierra el canal privado de arranque. **Jamás** se pasa `VMK` por argumentos CLI, variables de entorno (`process.env`), stdout, logs ni archivos temporales.
4. **Recovery Passphrase / Recovery Key del Jefe (Portabilidad Ante Desastres):**
   - Porque Windows `DPAPI` está ligado al equipo y usuario Windows de la PC Principal, una falla física total de hardware haría irrecuperable `vmk.dpapi`.
   - En la inicialización del estudio, el sistema genera una **Recovery Key** de `256 bits` (formateada en bloques alfanuméricos verificables para impresión y custodia física del Jefe, o protegida por frase de recuperación robusta).
   - Cada paquete `.ccbak` almacena una copia secundaria de `VMK` envuelta (`wrapped_vmk_recovery`) mediante `AES-256-GCM` cuya clave se deriva de la **Recovery Key** del Jefe con `PBKDF2-HMAC-SHA256` (`600,000` iteraciones, sal aleatoria de `16 bytes`) o `Argon2id` (`m=65536 KiB`, `t=3`, `p=1`). Esto habilita restauración total en una PC Windows nueva en menos de `15 minutos` (`OBJ-06`).

```mermaid
flowchart TB
    subgraph BOOT["Arranque PC Principal (Memoria Volatil)"]
        DPAPI_DISK["Archivo vmk.dpapi (Protegido por Windows DPAPI)"] --> MAIN_UNWRAP["Main Process: safeStorage.decryptString()"]
        MAIN_UNWRAP -- "MessageChannelMain privado (Unico uso)" --> SRV_VMK["UtilityProcess Servidor: VMK 256-bit en RAM"]
        MAIN_UNWRAP -. "vmkTemp.fill(0) tras ACK" .-> WIPE_MAIN["Buffer temporal limpiado en Main"]
    end

    subgraph VAULT_ENC["Cifrado por Columna en SQLite (vault_entries)"]
        SRV_VMK --> KDF_VER["Derivacion HKDF-SHA256 por key_version"]
        AAD_DATA["AAD: client_id | portal_code | vault_entry_id | key_version"] --> AES_GCM["AES-256-GCM (IV 96-bit aleatorio + AuthTag 128-bit)"]
        KDF_VER --> AES_GCM
        AES_GCM --> DB_BLOB[("secret_ciphertext + secret_iv + secret_auth_tag")]
    end

    subgraph RECOVERY_PATH["Recuperacion Ante Falla Fisica (.ccbak)"]
        JEFE_RK["Recovery Key Fisica del Jefe"] --> KDF_REC["Argon2id / PBKDF2-HMAC-SHA256 (600,000 iter)"]
        KDF_REC --> UNWRAP_BAK["Descifra wrapped_vmk_recovery dentro de .ccbak"]
        UNWRAP_BAK --> NEW_PC["Nueva PC Windows: re-envuelve VMK con nuevo DPAPI"]
    end
```

### 4.2 Cifrado Autenticado por Columna con AAD (`vault_entries`)

1. **Parámetros Criptográficos:** Algoritmo `aes-256-gcm` (`node:crypto`), IV aleatorio único de `12 bytes` (`96 bits`) por cada inserción o rotación, AuthTag de `16 bytes` (`128 bits`).
2. **Clave Derivada por Versión (`key_version`):** Mediante `crypto.hkdfSync('sha256', vmk, salt, info='contabcore-vault-v' + keyVersion, 32)` se deriva la Data Encryption Key (`DEK`) activa, permitiendo rotación ordenada de `key_version` por lote transaccional sin interrupción del servicio.
3. **Binding Estructural con `AAD` (Additional Authenticated Data):**
   - En cada cifrado y descifrado se pasa explícitamente como `AAD` la cadena UTF-8:
     `${client_id}|${portal_code}|${vault_entry_id}|v${key_version}`
   - Si un atacante con acceso físico al `.sqlite` copia el `secret_ciphertext`, `secret_iv` y `secret_auth_tag` de la Empresa A hacia la Empresa B (asignada a su usuario), la verificación GCM del `AuthTag` falla criptográficamente al instante porque el `AAD` no coincide, registrando alerta crítica en `audit_logs`.

### 4.3 Hashing de Contraseñas, PIN Rápido y Sesiones

| Credencial / Token | Algoritmo y Parámetros Exactos | Protección Contra Fuerza Bruta y Revocación |
| :--- | :--- | :--- |
| **Contraseña de Usuario (`users.password_hash`)** | `crypto.scrypt` (`N = 32768`, `r = 8`, `p = 1`, `keylen = 64`, sal aleatoria `16 bytes`) o `Argon2id` (`m = 65536`, `t = 3`, `p = 1`); verificación por `crypto.timingSafeEqual` | Límite de `5` intentos por minuto por IP/dispositivo con bloqueo progresivo (`60 s`, `5 min`, `15 min`) y asiento en `audit_logs`. |
| **PIN Rápido (`users.pin_hash`)** | `crypto.scrypt` con sal única `16 bytes` (para PIN numérico de `4` a `6` dígitos) | Contador `pin_failed_attempts` en SQLite; al `5.º` fallo consecutivo deshabilita PIN (`pin_locked_until`), exige contraseña completa y notifica auditoría. |
| **Token de Sesión (`user_sessions`)** | Token opaco de `32 bytes` aleatorios firmado con `Ed25519` (`serverIdentityPriv`), almacenado en servidor solo como `SHA-256` (`token_hash_sha256`) | Revocable al instante (`revoked_at`) por usuario o dispositivo; expiración configurable (`12 h` jornada, renovación activa solo con dispositivo no revocado). |
| **Caché Offline (`FULL_READONLY`)** | `AES-256-GCM` con clave combinada: `HKDF(DPAPI_cache_secret, PBKDF2(userPinOrPass, 600000))` | Monitoreo monotónico de timestamp para impedir manipulación de reloj sobre `TTL 72 h` y purga física ante revocación. |

---

## 5. Control de Acceso RBAC en Servidor y Máquina de Estados de Pases Temporales

### 5.1 Reglas de Autorización Server-Side (*Zero Trust* hacia el Renderer)

Ninguna pantalla React ni argumento enviado desde un cliente decide autorización. Cualquier endpoint de bóveda o datos sensibles ejecuta en el servidor embebido la siguiente cadena de verificación antes de tocar la `VMK`:

1. **Validación de Sesión y Dispositivo:** Token válido en `user_sessions` (`revoked_at IS NULL` y `expires_at > now`) + dispositivo activo en `paired_devices` (`is_revoked = 0`) + usuario activo (`users.is_active = 1`).
2. **Validación de Alcance de Cartera:**
   - `SUPERADMIN`: acceso global.
   - `OPERATIONAL_ADMIN`: acceso global operativo o cartera supervisada según configuración.
   - `TRUSTED_REMOTE_ADMIN`: acceso restringido a sus filas en `client_assignments` cuando `secret_scope = 'ASSIGNED'`, o global cuando el Jefe configuró `secret_scope = 'GLOBAL'`.
   - `ACCOUNTANT_WORKER`: acceso estricto únicamente a clientes con registro activo (`is_active = 1`) en `client_assignments` para su `user_id`.
   - `TECH_SUPPORT`: rechazo `403` automático sobre cualquier ruta de cartera de clientes o bóveda.
3. **Decisión de Entrega de Secreto:**
   - **Para inyección `Blind Auto-Login` (`POST /api/v1/vault/client/:id/inject-payload`):** Se envía únicamente al `Main Process` del cliente emparejado (sobre TLS Pinning) para inyección directa en `WebContentsView` (`Buffer.fill(0)` inmediato); el `Renderer` del `ACCOUNTANT_WORKER` nunca recibe el campo secreto.
   - **Para revelación en claro (`POST /api/v1/vault/client/:id/reveal`):** Permitida **solo** si el rol posee `can_view_secrets_direct = 1` dentro de su `secret_scope` **o** si existe una fila en `temp_access_passes` con `worker_user_id = actor`, `vault_entry_id = target`, `status = 'APROBADO'` y `expires_at > now_utc`.

### 5.2 Máquina de Estados de Pases Temporales (`temp_access_passes`)

```mermaid
stateDiagram-v2
    [*] --> PENDIENTE : "Trabajador solicita pase (motivo minimo 5 chars y duration_preset)"
    PENDIENTE --> APROBADO : "Contador Principal o Jefe aprueba y fija expires_at"
    PENDIENTE --> RECHAZADO : "Contador Principal o Jefe rechaza (decision_note)"
    APROBADO --> EXPIRADO : "Reloj servidor alcanza expires_at y oculta en menos de 1 s"
    APROBADO --> REVOCADO : "Contador Principal o Jefe revoca via evento Socket.IO pass:revoked"
    RECHAZADO --> [*]
    EXPIRADO --> [*]
    REVOCADO --> [*]
```

#### Reglas Temporales Exactas (`America/Lima`)
- **`15_MIN`:** `expires_at = decided_at + 15 minutos`.
- **`30_MIN`:** `expires_at = decided_at + 30 minutos`.
- **`2_HOURS`:** `expires_at = decided_at + 120 minutos`.
- **`END_OF_SHIFT`:** Se calcula tomando la hora configurada en `studio_settings.shift_end_time_pet` (por defecto `19:00` en `America/Lima` `UTC-5`) del día laboral actual y convirtiéndola a UTC. Si la aprobación ocurre después de esa hora (trabajo extraordinario nocturno), se fija un tope máximo de seguridad de `+2 horas` o fin del día calendario `23:59 PET` según lo menor, evitando pases perpetuos accidentales.
- **Ocultamiento `< 1 s` y Portapapeles `30 s`:** El servidor ejecuta un temporizador preciso que marca `EXPIRADO` en SQLite y emite `pass:revoked` / `pass:expired` por Socket.IO al vencer `expires_at`; el `Main Process` limpia la vista en `< 1 segundo` y limpia el portapapeles de Windows exactamente `30 segundos` después de cualquier copia autorizada comprobando que el contenido del portapapeles sigue siendo el secreto copiado antes de vaciarlo.

---

## 6. Auditoría Inmutable Tamper-Evident y Consola Técnica SQLite

### 6.1 Encadenamiento Criptográfico `append-only` (`audit_logs`)

Cada asiento en `audit_logs` protege su integridad frente a manipulaciones directas sobre SQLite mediante doble defensa:

1. **Bloqueo Estructural en SQLite:** Los triggers `trg_audit_logs_prevent_update` y `trg_audit_logs_prevent_delete` ejecutan `RAISE(ABORT, codigo)` ante cualquier intento de `UPDATE` o `DELETE` en la tabla.
2. **Cadena Hash Encadenada (`prev_hash` → `entry_hash`):**
   - Para `seq = 1` (asiento génesis), `prev_hash` toma el valor constante de 64 ceros (`'0'` repetido 64 veces, `0000000000000000000000000000000000000000000000000000000000000000`).
   - Para cada `seq > 1`, `prev_hash` copia el `entry_hash` exacto de `seq - 1` dentro de la misma transacción `IMMEDIATE`.
   - Cálculo determinístico:
     `entry_hash = SHA256(seq + '|' + id + '|' + created_at + '|' + event_type + '|' + COALESCE(actor_user_id, '') + '|' + entity_type + '|' + COALESCE(entity_id, '') + '|' + metadata_json + '|' + prev_hash)`
   - El Jefe (`SUPERADMIN`) o Soporte (`TECH_SUPPORT` mediante comando de verificación sin exponer detalles sensibles) puede ejecutar una verificación completa de la cadena que detecta al instante cualquier hueco de secuencia o alteración offline de un registro histórico.

### 6.2 Consola Técnica SQLite (`TECH_SUPPORT`) y Apertura Externa Segura

| Mecanismo | Alcance Autorizado para `TECH_SUPPORT` | Restricciones de Seguridad Estrictas |
| :--- | :--- | :--- |
| **Consola Integrada (`POST /api/v1/admin/sqlite/diagnostic`)** | Lista blanca cerrada de operaciones: `PRAGMA integrity_check`, `PRAGMA quick_check`, `PRAGMA wal_checkpoint(TRUNCATE)`, `VACUUM` (previo respaldo automático), verificación de cadena `audit_logs`, tamaño de `.sqlite`/`.sqlite-wal` y conteo de filas por tabla. | Prohibido ejecutar SQL arbitrario ingresado como texto libre (`SELECT`, `UPDATE`, `PRAGMA writable_schema`); exige autenticación previa con **clave técnica** independiente almacenada con `scrypt`. |
| **Exportación de Logs Sanitizados** | Genera paquete ZIP de logs técnicos de Fastify/Electron, métricas de uso de memoria y reporte `integrity_check`. | Pasa por filtro redactor que sustituye cadenas coincidentes con patrones de RUC completo, tokens o cabeceras `Authorization` antes de exportar. |
| **Apertura Externa en `SQLite CLI` / `DB Browser for SQLite` / `DBeaver`** | Soporte/Desarrollador autenticado puede consultar la ruta local del `.sqlite` en la PC Principal (`GET /api/v1/admin/sqlite/path`) y abrir el archivo en modo inspección (`file:C:/ProgramData/ContabCoreStudio/data/contabcore.sqlite?mode=ro` recomendado mientras el servidor está activo). | Todas las columnas secretas en `vault_entries` permanecen cifradas como blobs `AES-256-GCM`; la `VMK` reside únicamente en RAM del proceso servidor y en `vmk.dpapi` fuera de SQLite, haciendo imposible leer contraseñas desde visores externos. |

---

## 7. Diseño Completo del Triple Respaldo (Local, USB Autorizada y Google Drive)

### 7.1 Formato de Paquete Cifrado `.ccbak` y Snapshot en Caliente

1. **Snapshot Consistente Sin Corrupción (`db.backup()`):** Cada respaldo invoca primero la API nativa de respaldo en caliente de `better-sqlite3` (`await db.backup(stagingSqlitePath)`) hacia un directorio temporal de trabajo en la PC Principal, garantizando una copia ACID íntegra incluso con 25 usuarios leyendo o escribiendo simultáneamente. Jamás se usa `fs.copyFileSync` sobre un `.sqlite` vivo en modo `WAL`.
2. **Estructura del Archivo `.ccbak`:**
   - Empaqueta en un contenedor comprimido (`gzip`): `database.sqlite` (snapshot limpio), `studio_settings_snapshot.json`, `manifest.json` (`createdAt`, `schemaVersion`, `dbSha256`, `originDeviceId`, `wrappedVmkRecovery`).
   - Cifra el contenedor completo usando `AES-256-GCM` con clave derivada de la **Recovery Key / Passphrase del Jefe** (`PBKDF2-HMAC-SHA256`, `600,000` iteraciones, sal de `16 bytes`), prefijando cabecera binaria identificadora (`CCBAK1` + versión + salt + params + IV `12 bytes` + AuthTag `16 bytes` + ciphertext).
   - Calcula `SHA-256` final del archivo `.ccbak` y realiza escritura atómica (`archivo.ccbak.tmp` → `rename`).

### 7.2 Especificación de los 3 Niveles de Respaldo

| Nivel | Ubicación y Disparador | Regla de Control y Verificación | Retención (`$0/mes`) |
| :--- | :--- | :--- | :--- |
| **Nivel 1: Local Exclusivo en PC Principal** | `%ProgramData%\ContabCoreStudio\backups\` — Disparado por cronograma diario automático, previo a importación Excel (`RN-18`), previo a restauración o manual `SUPERADMIN`. | Peticiones de respaldo local desde PCs cliente devuelven **HTTP `403 FORBIDDEN`** salvo autorización/sesión fresca `SUPERADMIN` (`RF-46`, `RN-14`). Verifica `SHA-256` tras escritura. | `14` copias rotativas diarias + últimas `3` pre-importación. |
| **Nivel 2: USB Autorizada Automática en Segundo Plano** | Unidades removibles registradas en `authorized_usb_devices` (`hardware_serial` + `volume_serial`) — Disparado automáticamente al conectar la USB a la PC Principal o manualmente en 1 clic. | Sin privilegios de administrador; copia atómica `.tmp` → `.ccbak` en segundo plano mientras el equipo trabaja; calcula `SHA-256` sobre el archivo leído de regreso desde la USB y notifica discretamente al `SUPERADMIN` / PC Principal. | Configurable según capacidad de USB (por defecto conserva últimos `30` archivos). |
| **Nivel 3: Google Drive API v3 (`$0/mes`)** | Cuenta Google gratuita del estudio vinculada por `SUPERADMIN` mediante **OAuth 2.0 PKCE** con servidor loopback efímero (`127.0.0.1`) y scope mínimo `https://www.googleapis.com/auth/drive.file` (acceso restringido únicamente a la carpeta `ContabCore_Backups` creada por la app). | Sube el `.ccbak` ya cifrado con `AES-256-GCM` mediante carga resumible verificando tamaño y checksum. Si no hay Internet, encola subida para el próximo ciclo con red disponible. | `14` copias diarias + `4` cierres semanales dentro de la cuota gratuita de `15 GB`. |

### 7.3 Protocolo de Restauración Verificada ante Desastres (`< 15 minutos`)

1. **Escenario A — Misma PC Principal (corrupción o error humano antes de migración):** El Jefe selecciona `.ccbak` desde Local, USB o Google Drive → sistema valida `SHA-256` y prueba descifrado en directorio temporal → ejecuta `PRAGMA integrity_check` sobre la base extraída → crea backup preventivo del estado actual (`PRE_RESTORE`) → detiene escrituras REST/Socket.IO → reemplaza atómicamente `.sqlite` eliminando viejos `-wal`/`-shm` → reabre SQLite WAL y reanuda servicio.
2. **Escenario B — PC Windows Nueva tras Falla Física de PC Principal (`OBJ-06`):**
   - Instalar el único `.exe` universal de ContabCore Studio en la PC Windows de reemplazo y elegir **Modo Servidor (PC Principal)**.
   - Abrir **"Restaurar desde Respaldo ante Desastres"**, seleccionar `.ccbak` desde **USB autorizada** o **Google Drive** e ingresar la **Recovery Key física del Jefe**.
   - El sistema descifra el `.ccbak`, extrae `wrapped_vmk_recovery`, recupera la `VMK` original de `256 bits` usando la Recovery Key y la vuelve a envolver automáticamente con el **Windows `DPAPI` de la nueva PC** (`vmk.dpapi`), regenera certificado TLS/endpoints anunciando la nueva IP vía mDNS/Tailscale y deja operando al 100 % la bóveda y las fichas en menos de `15 minutos`.

---

## 8. Estrategia de Migraciones Versionadas, Sincronización `sync_seq` y Aislamiento `seed:dev`

### 8.1 Motor Determinístico de Migraciones SQLite

- Cada migración vive como archivo inmutable numerado (`001_init.sql`, `002_<nombre>.sql`) con hash `SHA-256` verificado al arranque de la PC Principal.
- Antes de aplicar cualquier migración nueva (`version > max(schema_migrations.version)`):
  1. Se ejecuta respaldo en caliente previo (`PRE_MIGRATION`).
  2. Se abre una transacción exclusiva; si ocurre cualquier error DDL/DML, hace `ROLLBACK` total dejando la base anterior intacta.
  3. Si en una versión futura fuera estrictamente necesario reconstruir `audit_logs`, la migración retira temporalmente los triggers de inmutabilidad → crea la tabla destino → migra íntegramente las filas verificando `entry_hash` → reinstala ambos triggers anti-alteración, garantizando continuidad de la cadena criptográfica.

### 8.2 Protocolo de Sincronización Unidireccional (`sync_seq`) para Caché Offline `read-only`

- **Generación de Secuencia:** Un contador transaccional en memoria inicializado en `MAX(sync_seq)` global al arrancar SQLite asigna `nextSyncSeq()` en cada `INSERT`/`UPDATE` sobre entidades sincronizables (`clients`, `client_assignments`, `client_notes`, `vault_entries`, `sunat_schedules`, `campaigns`, `campaign_items`, `findings`, `direct_orders`, `studio_settings`, `users`).
- **Filtrado Estricto en Servidor (`GET /api/v1/sync/delta?cursor=<seq>`):**
  - El servidor filtra cada fila donde `sync_seq > cursor` aplicando exactamente la matriz de permisos del usuario solicitante:
    - `ACCOUNTANT_WORKER`: solo clientes asignados, cero filas de `vault_entries` (ni siquiera cifradas).
    - `TRUSTED_REMOTE_ADMIN`: solo clientes y `vault_entries` de su `secret_scope` autorizado (entregando secretos re-cifrados para transporte hacia su caché `DPAPI`+PIN).
    - `SUPERADMIN`: catálogo completo y bóveda autorizada.
  - Si un trabajador pierde asignación sobre una empresa o cambia de política, el servidor envía una lista `revokedClientIds` para que el cliente elimine inmediatamente esos registros de su caché local.

### 8.3 Aislamiento Estricto de `seed:dev`

- El script `scripts/seed-dev.ts` genera datos 100 % ficticios (RUCs sintéticos válidos por Módulo 11 sin relación con contribuyentes reales, credenciales falsas marcadas como demo y 3 hojas Excel simuladas en `datos_prueba_anonimizados/`) únicamente cuando se ejecuta manualmente en máquina de desarrollo sobre una base de prueba.
- `electron-builder.yml` excluye `scripts/` y `datos_prueba_anonimizados/` del paquete instalador `.exe`. Al iniciar una instalación nueva en Piura, la base de datos nace vacía salvo el registro inicial de `studio_settings`, `license_state` en `PILOT_OPEN`, catálogo de los `18` portales en `portal_definitions` y el asistente de creación del primer `SUPERADMIN` + generación de su `Recovery Key`.

---

## 9. Modelo de Amenazas (STRIDE) y Matriz de Controles de Seguridad

| ID | Categoría STRIDE | Amenaza Concreta en Estudio Contable (Piura) | Contramedida Implementada en Arquitectura y Datos | Prueba Automatizada Obligatoria |
| :--- | :--- | :--- | :--- | :--- |
| **THR-01** | **Information Disclosure** | Robo de laptop del Jefe o PC remota y lectura del archivo de caché offline o base `.sqlite` | Cifrado `AES-256-GCM` en `vault_entries` (VMK en `DPAPI`), caché offline cifrado por doble factor `DPAPI` + PIN/sesión (`TTL 72 h`), y prohibición total de almacenar secretos en discos de `ACCOUNTANT_WORKER`. | `security/offline-cache.test.ts` + `server/vault-crypto.test.ts` |
| **THR-02** | **Information Disclosure / Elevation** | Trabajador Contable intenta extraer Clave SOL durante Acceso Ciego abriendo DevTools, inspeccionando DOM, copiando o interceptando IPC | `WebContentsView` endurecido (`devTools: false`, bloqueo `F12`/`Ctrl+Shift+I`/`Ctrl+U`/`context-menu`), observador anti-cambio de `type="password"`, cero envío de clave al `Renderer` en `Blind Auto-Login` y limpieza de buffers (`fill(0)`). | `security/blind-login-hardening.test.ts` |
| **THR-03** | **Tampering** | Alteración directa de filas en `audit_logs` desde consola externa o manipulación de fecha del sistema para extender caché/pases | Triggers SQLite `BEFORE UPDATE`/`DELETE` (`RAISE(ABORT, codigo)`), cadena `SHA-256` `prev_hash`/`entry_hash`, validación de vencimiento de Pases Temporales contra el reloj del servidor (no el del cliente) y reloj monotónico local en caché. | `server/audit-tamper.test.ts` + `security/pass-ttl.test.ts` |
| **THR-04** | **Tampering / Spoofing** | Intercambio de blobs `secret_ciphertext` entre dos empresas en SQLite para leer la clave de otra cartera asignada | Enlace criptográfico `AAD` (`client_id|portal_code|vault_entry_id|key_version`) verificado por `AuthTag` de 128 bits en `AES-256-GCM`; el descifrado falla inmediatamente ante cualquier trasplante de registro. | `server/vault-aad-swap.test.ts` |
| **THR-05** | **Spoofing / Tampering** | Ataque *Man-in-the-Middle* en Wi-Fi de oficina o red pública suplantando a la PC Principal | Emparejamiento único por código 6 dígitos (`TTL 5 min`) con **TLS Certificate Pinning** (`pinnedCertSha256`) verificado tanto en Node `https.Agent` como en Electron `setCertificateVerifyProc` sin desactivar validación jamás. | `security/tls-pinning.test.ts` |
| **THR-06** | **Elevation of Privilege** | Ex-trabajador remoto desvinculado sigue usando caché offline o intentando abrir sesiones con token anterior | Revocación inmediata en `users.is_active = 0`, `paired_devices.is_revoked = 1`, `user_sessions.revoked_at`, evento `sync:device_revoked` y comprobación obligatoria de revocación + purga automática al expirar `TTL 72 h`. | `security/revocation-purge.test.ts` |
| **THR-07** | **Repudiation / Elevation** | PC cliente intenta descargar copia local de la base completa o copiar claves desde consola técnica `TECH_SUPPORT` | Endpoint `/api/v1/backups/local` bloqueado con HTTP `403` fuera de PC Principal sin sesión `SUPERADMIN` fresca; `TECH_SUPPORT` restringido a whitelist sin descifrado de `VMK`; descarga de `.ccbak` requiere `Recovery Key` para abrir bóveda. | `server/backup-rbac.test.ts` + `server/tech-console-whitelist.test.ts` |
| **THR-08** | **Denial of Service** | Corrupción SQLite por corte eléctrico en Piura o `SQLITE_BUSY` con `15–25` trabajadores enviando declaraciones el día de vencimiento | Modo `WAL` + `busy_timeout = 5000` + serialización única en `UtilityProcess` con `db.transaction(fn).immediate()`, respaldo en caliente vía `db.backup()`, `PRAGMA quick_check` al arranque y Triple Respaldo verificable (`< 15 min` recuperación). | `server/sqlite-wal-concurrency.test.ts` + `server/backup-restore-e2e.test.ts` |

---

## 10. Plan de Pruebas de Seguridad, Integridad y Concurrencia SQLite

Todas las pruebas se ejecutan con **Vitest** dentro de directorios temporales aislados (`fs.mkdtempSync(path.join(os.tmpdir(), 'contabcore-test-'))`) con limpieza obligatoria en `afterEach`, ejecutando las suites de SQLite y sistema de archivos de forma secuencial para prevenir bloqueos cruzados de descriptores en Windows (`RNF-14`).

| Suite de Pruebas (`tests/`) | Escenarios Verificables Obligatorios | Criterio de Aprobación |
| :--- | :--- | :--- |
| **`shared/ruc-validator.test.ts`** | Validación Módulo 11 sobre RUCs válidos (`10`, `15`, `17`, `20`), rechazo de dígitos manipulados, derivación automática de `ultimo_digito` (`0–9`), sanitización de rutas Windows (`\ / : * ? " < > |`) y prevención de *path-traversal* (`..\`). | `100 %` de casos borde aprobados; `0` fugas fuera de `Carpeta_Estudio`. |
| **`server/schema-constraints.test.ts`** | Ejecución completa de `001_init.sql` en directorio temporal: unicidad parcial de `clients.ruc` permitiendo múltiples `EN_TRAMITE` con `ruc IS NULL`, rechazo de RUC duplicado, rechazo de `UPDATE ultimo_digito` (`STORED`), rechazo de `posible_retorno = 1` si `lifecycle_status != 'SUSPENDIDO_TEMPORAL'`, y aborto ante `UPDATE`/`DELETE` en `audit_logs`. | `100 %` de constraints y triggers disparando el error esperado sin afectar el resto del esquema. |
| **`server/sqlite-wal-concurrency.test.ts`** | Simulación concurrente con `20` clientes paralelos realizando lecturas intensivas de tablero `0-9` simultáneamente con `200` escrituras transaccionales (`campaign_items`, `findings`, `audit_logs`) y ejecución de `db.backup()` en caliente mientras ocurren escrituras. | `0` errores `SQLITE_BUSY` no manejados; `PRAGMA integrity_check` retorna `ok` al concluir. |
| **`server/vault-crypto.test.ts`** | Cifrado y descifrado `AES-256-GCM` con `AAD`, falla intencional tras modificar 1 bit de `ciphertext`, `auth_tag` o intercambiar fila entre clientes (`THR-04`), rotación de `key_version` y verificación de que inspección cruda SQLite sobre `vault_entries` no contiene ningún secreto legible. | Falla autenticada garantizada ante manipulación y `0` coincidencias en claro al escanear bytes del archivo `.sqlite`. |
| **`server/audit-tamper.test.ts`** | Inserción de `100` asientos encadenados, verificación de cadena `prev_hash`/`entry_hash` en verde, intento bloqueado por trigger de `UPDATE`/`DELETE` y detección matemática si se altera una fila simulada sin trigger. | Cadena válida al `100 %` y detección inmediata de ruptura ante cualquier byte alterado. |
| **`security/passes-and-rbac.test.ts`** | Solicitud de Pase Temporal por `ACCOUNTANT_WORKER`, aprobación en `15_MIN` y `END_OF_SHIFT` (`19:00 America/Lima`), ocultamiento automático tras expiración, revocación anticipada, bloqueo `403` para trabajador sobre empresa ajena o para `TECH_SUPPORT` intentando leer bóveda. | `0` filtraciones de secreto fuera de cartera o fuera de ventana de pase vigente. |
| **`server/backup-restore-e2e.test.ts`** | Generación de paquete `.ccbak` cifrado con `Recovery Key`, verificación de bloqueo `403` desde cliente no autorizado, simulación de sync hacia carpeta temporal USB con chequeo `SHA-256`, destrucción simulada de DB original y restauración íntegra en un nuevo directorio temporal comprobando recuperación de fichas, bóveda, `audit_logs` e índice de descargas. | Hash `SHA-256` idéntico y recuperación `100 %` funcional descifrando bóveda tras restaurar. |
| **`server/importer-forensics.test.ts`** | Importación de libro sintético estructuralmente equivalente a las 3 hojas (`Principal`, `EN TRAMITE`, `RTA 4TA` con encabezados en filas 2–3): rescate de comentarios ocultos, limpieza `trim` de espacios invisibles, descarte seguro de `#REF!`, recálculo de `ultimo_digito`, agrupación de duplicados y rollback atómico ante fallo simulado. | `100 %` de saneamiento aplicado, respaldo preventivo previo generado y estado intacto ante fallo forzado. |
