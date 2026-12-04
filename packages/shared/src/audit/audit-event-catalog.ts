import { z } from 'zod';

export const AUDIT_EVENT_CATEGORIES = [
  'AUTH_SESSIONS',
  'CLIENTS',
  'VAULT_PASSES',
  'IMPORTER',
  'USERS_PERMISSIONS',
  'BACKUPS',
  'TECH_MAINTENANCE',
  'LICENSING',
] as const;

export type AuditEventCategory = (typeof AUDIT_EVENT_CATEGORIES)[number];
export const AuditEventCategorySchema = z.enum(AUDIT_EVENT_CATEGORIES);

interface CategoryDef {
  label: string;
  superadminOnly: boolean;
  events: string;
}

const RAW_SPECS: Readonly<Record<AuditEventCategory, CategoryDef>> = {
  AUTH_SESSIONS: {
    label: 'Acceso y Sesiones',
    superadminOnly: false,
    events:
      'AUTH_LOGIN_SUCCESS AUTH_LOGIN_FAILED AUTH_LOGOUT AUTH_PIN_UNLOCK_SUCCESS AUTH_PIN_UNLOCK_FAILED SUPERADMIN_RECOVERY_KEY_RESET PAIRING_CODE_ISSUED PAIRING_FAILED PAIRING_CODE_LOCKED DEVICE_PAIRED DEVICE_REVOKED OFFLINE_SYNC_SNAPSHOT',
  },
  CLIENTS: {
    label: 'Contribuyentes y Cartera',
    superadminOnly: false,
    events:
      'CLIENT_CREATED CLIENT_UPDATED CLIENT_RUC_ASSIGNED CLIENT_LIFECYCLE_CHANGED CLIENT_BATCH_LIFECYCLE_CHANGED CLIENT_BATCH_TAG_ADDED PORTFOLIO_ASSIGNED DOWNLOAD_ARCHIVED CAMPAIGN_CREATED CAMPAIGN_ITEM_PRESENTED CAMPAIGN_ITEM_STATUS_UPDATED SUNAT_SCHEDULE_UPDATED FINDING_CREATED FINDING_COMMENT_ADDED FINDING_TRIAGED FINDING_ESCALATED_TO_BOSS FINDING_BOSS_DECIDED DIRECT_BOSS_ESCALATION_FORBIDDEN DIRECT_ORDER_ISSUED DIRECT_ORDER_ACKNOWLEDGED DIRECT_ORDER_COMPLETED',
  },
  VAULT_PASSES: {
    label: 'Bóveda, Portales y Pases Temporales',
    superadminOnly: true,
    events:
      'VAULT_ENTRY_SAVED VAULT_ENTRY_DELETED VAULT_SECRET_REVEALED VAULT_REVEAL_DENIED VAULT_HEALTH_UPDATED BLIND_LOGIN_REQUESTED BLIND_REINJECT BLIND_LOGIN_DENIED PASS_REQUESTED PASS_APPROVED PASS_REJECTED PASS_REVOKED PASS_EXPIRED',
  },
  IMPORTER: {
    label: 'Importador Excel y Portabilidad',
    superadminOnly: false,
    events:
      'EXCEL_IMPORT_COMMITTED EXCEL_IMPORT_FAILED IMPORT_TEMPLATE_SAVED IMPORT_TEMPLATE_DELETED PORTABILITY_SCHEDULES_IMPORTED PORTABILITY_TEMPLATES_IMPORTED',
  },
  USERS_PERMISSIONS: {
    label: 'Usuarios, Estudio y Portales',
    superadminOnly: false,
    events:
      'STUDIO_BOOTSTRAPPED STUDIO_SETTINGS_UPDATED USER_CREATED USER_UPDATED USER_PIN_UNLOCKED SYSTEM_UPDATE_PUBLISHED PORTALS_CONFIG_UPDATED PORTALS_CONFIG_REJECTED',
  },
  BACKUPS: {
    label: 'Respaldos y USB',
    superadminOnly: true,
    events:
      'BACKUP_LOCAL_CREATED BACKUP_LOCAL_BLOCKED BACKUP_USB_VERIFIED BACKUP_USB_FAILED BACKUP_DRIVE_LINKED BACKUP_DRIVE_UPLOADED BACKUP_RESTORED BACKUP_RESTORE_FAILED BACKUP_PRE_MAINTENANCE_CREATED USB_DEVICE_AUTHORIZED USB_DEVICE_REVOKED',
  },
  TECH_MAINTENANCE: {
    label: 'Mantenimiento Técnico',
    superadminOnly: true,
    events: 'TECH_SQLITE_DIAGNOSTIC TECH_SQLITE_COMMAND_REJECTED TECH_LOGS_EXPORTED',
  },
  LICENSING: {
    label: 'Licencia y Seguridad Reloj',
    superadminOnly: true,
    events:
      'LICENSE_ACTIVATED LICENSE_ACTIVATION_REJECTED LICENSE_TRIAL_STARTED TRIAL_ALREADY_USED CLOCK_ROLLBACK',
  },
};

const toSpec = (cat: AuditEventCategory) => ({
  label: RAW_SPECS[cat].label,
  superadminOnly: RAW_SPECS[cat].superadminOnly,
  eventTypes: RAW_SPECS[cat].events.split(' '),
});

export const AUDIT_CATEGORY_SPECS: Readonly<
  Record<
    AuditEventCategory,
    { label: string; superadminOnly: boolean; eventTypes: readonly string[] }
  >
> = {
  AUTH_SESSIONS: toSpec('AUTH_SESSIONS'),
  CLIENTS: toSpec('CLIENTS'),
  VAULT_PASSES: toSpec('VAULT_PASSES'),
  IMPORTER: toSpec('IMPORTER'),
  USERS_PERMISSIONS: toSpec('USERS_PERMISSIONS'),
  BACKUPS: toSpec('BACKUPS'),
  TECH_MAINTENANCE: toSpec('TECH_MAINTENANCE'),
  LICENSING: toSpec('LICENSING'),
};

const EVENT_LABELS: Readonly<Record<string, string>> = {
  AUTH_LOGIN_SUCCESS: 'Inicio de sesión exitoso',
  AUTH_LOGIN_FAILED: 'Intento de acceso fallido',
  AUTH_LOGOUT: 'Cierre de sesión',
  AUTH_PIN_UNLOCK_SUCCESS: 'Desbloqueo por PIN exitoso',
  AUTH_PIN_UNLOCK_FAILED: 'Fallo al validar PIN',
  SUPERADMIN_RECOVERY_KEY_RESET: 'Acceso del Jefe restablecido con Hoja de Resguardo',
  PAIRING_CODE_ISSUED: 'Código de vinculación emitido',
  PAIRING_FAILED: 'Error en vinculación de equipo',
  PAIRING_CODE_LOCKED: 'Código de vinculación bloqueado',
  DEVICE_PAIRED: 'Equipo vinculado al estudio',
  DEVICE_REVOKED: 'Acceso de equipo revocado',
  OFFLINE_SYNC_SNAPSHOT: 'Sincronización de respaldo sin conexión',
  CLIENT_CREATED: 'Empresa cliente registrada',
  CLIENT_UPDATED: 'Ficha de empresa actualizada',
  CLIENT_RUC_ASSIGNED: 'RUC asignado a contribuyente en trámite',
  CLIENT_LIFECYCLE_CHANGED: 'Estado operativo de empresa cambiado',
  CLIENT_BATCH_LIFECYCLE_CHANGED: 'Cambio masivo de estado de contribuyentes',
  CLIENT_BATCH_TAG_ADDED: 'Etiqueta agregada masivamente a contribuyentes',
  PORTFOLIO_ASSIGNED: 'Cartera asignada a responsable',
  DOWNLOAD_ARCHIVED: 'Constancia PDF archivada',
  CAMPAIGN_CREATED: 'Campaña mensual generada',
  CAMPAIGN_ITEM_PRESENTED: 'Obligación tributaria marcada Presentada',
  CAMPAIGN_ITEM_STATUS_UPDATED: 'Estado de obligación tributaria actualizado',
  SUNAT_SCHEDULE_UPDATED: 'Cronograma SUNAT actualizado',
  FINDING_CREATED: 'Hallazgo tributario registrado',
  FINDING_COMMENT_ADDED: 'Comentario agregado en hallazgo',
  FINDING_TRIAGED: 'Hallazgo revisado por Contador Principal',
  FINDING_ESCALATED_TO_BOSS: 'Hallazgo escalado a Gerencia',
  FINDING_BOSS_DECIDED: 'Decisión gerencial emitida sobre hallazgo',
  DIRECT_BOSS_ESCALATION_FORBIDDEN: 'Escalamiento directo a Jefe bloqueado',
  DIRECT_ORDER_ISSUED: 'Orden directa emitida por el Jefe',
  DIRECT_ORDER_ACKNOWLEDGED: 'Lectura de orden directa confirmada',
  DIRECT_ORDER_COMPLETED: 'Orden directa completada con evidencia',
  VAULT_ENTRY_SAVED: 'Credencial de portal guardada en bóveda',
  VAULT_ENTRY_DELETED: 'Credencial eliminada de la bóveda',
  VAULT_SECRET_REVEALED: 'Clave de portal revelada con permiso',
  VAULT_REVEAL_DENIED: 'Acceso a clave de bóveda denegado',
  VAULT_HEALTH_UPDATED: 'Salud de credencial de portal actualizada',
  BLIND_LOGIN_REQUESTED: 'Acceso automático ciego iniciado',
  BLIND_REINJECT: 'Re-inyección de credenciales en portal',
  BLIND_LOGIN_DENIED: 'Acceso automático a portal denegado',
  PASS_REQUESTED: 'Pase temporal solicitado',
  PASS_APPROVED: 'Pase temporal aprobado',
  PASS_REJECTED: 'Pase temporal rechazado',
  PASS_REVOKED: 'Pase temporal revocado',
  PASS_EXPIRED: 'Pase temporal expirado automáticamente',
  EXCEL_IMPORT_COMMITTED: 'Importación Excel confirmada',
  EXCEL_IMPORT_FAILED: 'Importación Excel fallida o revertida',
  IMPORT_TEMPLATE_SAVED: 'Plantilla de importación guardada',
  IMPORT_TEMPLATE_DELETED: 'Plantilla de importación eliminada',
  PORTABILITY_SCHEDULES_IMPORTED: 'Cronogramas portables importados',
  PORTABILITY_TEMPLATES_IMPORTED: 'Plantillas portables importadas',
  STUDIO_BOOTSTRAPPED: 'Estudio contable inicializado',
  STUDIO_SETTINGS_UPDATED: 'Configuración de estudio actualizada',
  USER_CREATED: 'Usuario de equipo creado',
  USER_UPDATED: 'Perfil o permisos de usuario actualizados',
  USER_PIN_UNLOCKED: 'PIN de usuario desbloqueado',
  SYSTEM_UPDATE_PUBLISHED: 'Actualización LAN anunciada a oficinas',
  PORTALS_CONFIG_UPDATED: 'Definiciones de portales actualizadas',
  PORTALS_CONFIG_REJECTED: 'Manifiesto de portales rechazado',
  BACKUP_LOCAL_CREATED: 'Respaldo local .ccbak generado',
  BACKUP_LOCAL_BLOCKED: 'Respaldo local bloqueado fuera de PC Principal',
  BACKUP_USB_VERIFIED: 'Respaldo copiado y verificado en USB',
  BACKUP_USB_FAILED: 'Fallo al sincronizar respaldo en USB',
  BACKUP_DRIVE_LINKED: 'Cuenta Google Drive vinculada',
  BACKUP_DRIVE_UPLOADED: 'Respaldo subido a Google Drive',
  BACKUP_RESTORED: 'Base de datos restaurada desde .ccbak',
  BACKUP_RESTORE_FAILED: 'Error durante restauración .ccbak',
  BACKUP_PRE_MAINTENANCE_CREATED: 'Respaldo preventivo previo a mantenimiento',
  USB_DEVICE_AUTHORIZED: 'Memoria USB autorizada para respaldos',
  USB_DEVICE_REVOKED: 'Memoria USB revocada',
  TECH_SQLITE_DIAGNOSTIC: 'Diagnóstico técnico SQLite ejecutado',
  TECH_SQLITE_COMMAND_REJECTED: 'Comando SQLite fuera de lista blanca rechazado',
  TECH_LOGS_EXPORTED: 'Registros técnicos sanitizados exportados',
  LICENSE_ACTIVATED: 'Licencia comercial verificada y activada',
  LICENSE_ACTIVATION_REJECTED: 'Activación de licencia rechazada',
  LICENSE_TRIAL_STARTED: 'Periodo de evaluación iniciado',
  TRIAL_ALREADY_USED: 'Intento de reutilización de evaluación bloqueado',
  CLOCK_ROLLBACK: 'Alerta de retroceso en reloj del sistema',
};

/** Traduce código técnico de evento de auditoría a descripción legible en español. */
export function formatAuditEventLabel(eventType: string): string {
  return EVENT_LABELS[eventType] ?? eventType.replace(/_/g, ' ');
}

/** Devuelve los eventType exactos pertenecientes a una categoría operativa oficial. */
export function getEventTypesForAuditCategory(category: AuditEventCategory): readonly string[] {
  return AUDIT_CATEGORY_SPECS[category].eventTypes;
}

/** Lista categorías operativas visibles según el rol del visor (oculta técnicas a OPERATIONAL_ADMIN). */
export function getAuditEventCategoryOptionsForRole(
  role: string,
): Array<{ value: AuditEventCategory; label: string }> {
  const isSuperAdmin = role === 'SUPERADMIN';
  return AUDIT_EVENT_CATEGORIES.filter(
    (cat) => isSuperAdmin || !AUDIT_CATEGORY_SPECS[cat].superadminOnly,
  ).map((cat) => ({ value: cat, label: AUDIT_CATEGORY_SPECS[cat].label }));
}
