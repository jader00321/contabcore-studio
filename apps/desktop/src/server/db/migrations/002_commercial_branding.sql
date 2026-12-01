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
