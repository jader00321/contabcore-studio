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
