-- ============================================================================
-- ContabCore Studio - Migracion Aditiva UAT-10B: 003_worker_portfolio_scope.sql
-- Ejecucion precedida obligatoriamente por respaldo PRE_MIGRATION (DOC-03)
-- ============================================================================

ALTER TABLE users
    ADD COLUMN portfolio_scope TEXT NOT NULL DEFAULT 'ALL_CLIENTS'
    CHECK (portfolio_scope IN ('ALL_CLIENTS', 'ASSIGNED_ONLY'));
