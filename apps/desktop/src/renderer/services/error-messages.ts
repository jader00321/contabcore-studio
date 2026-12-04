const ELECTRON_IPC_PREFIX_RE =
  /^(?:Error invoking remote method '[^']+':\s*)+(?:[A-Za-z0-9_]*Error:\s*)?/i;

const KNOWN_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  INVALID_CREDENTIALS:
    'Usuario, contraseña o PIN incorrecto. Verifique sus credenciales e intente nuevamente.',
  PIN_LOCKED:
    'PIN bloqueado temporalmente por seguridad tras intentos fallidos. Ingrese con su contraseña o solicite desbloqueo al administrador.',
  NO_PIN_CONFIGURED:
    'Este usuario no tiene un PIN rápido configurado. Inicie sesión con su contraseña.',
  AUTH_RATE_LIMITED:
    'Demasiados intentos de acceso en poco tiempo. Espere un minuto antes de volver a intentar.',
  INVALID_RECOVERY_KEY:
    'La Hoja de Resguardo de 256 bits ingresada no coincide con la bóveda de este estudio.',
  INVALID_ADMIN_CREDENTIALS:
    'El usuario o la contraseña maestra del Jefe no coinciden con este respaldo.',
  CCBAK_LEGACY_RECOVERY_KEY_ONLY:
    'Este respaldo fue creado con una versión anterior y solo admite la Hoja de Resguardo de 16 códigos. Los respaldos nuevos ya permiten restaurar con Usuario y Contraseña Maestra.',
  CCBAK_NOT_FOUND: 'No se encontró el archivo de respaldo .ccbak en la ruta indicada.',
  CCBAK_INTEGRITY_FAILED:
    'El archivo .ccbak está dañado o no coincide con su huella criptográfica SHA-256.',
  RECOVERY_RATE_LIMITED:
    'Demasiados intentos fallidos con Hoja de Resguardo. Espere 5 minutos antes de volver a intentar.',
  RECOVERY_NOT_ALLOWED_REMOTE:
    'La recuperación de acceso con Hoja de Resguardo solo está disponible directamente en la PC Principal.',
  SUPERADMIN_NOT_FOUND:
    'No se encontró una cuenta activa de Jefe del Estudio para restablecer en este equipo.',
  VAULT_CREDENTIAL_REJECTED:
    'La credencial guardada en bóveda fue rechazada por el portal. Actualice la clave o rehabilítela en Ficha 360°.',
  VAULT_ENTRY_NOT_FOUND:
    'No existe una credencial registrada en bóveda para este portal. Regístrela en Ficha 360°.',
  VAULT_ENTRY_IN_USE_BY_PASSES:
    'Esta credencial tiene historial de pases temporales y no puede eliminarse; utilice Editar Clave.',
  LICENSE_EXPIRED_READONLY:
    'Licencia vencida en modo solo lectura. Active una licencia vigente en Administración para continuar.',
  OFFLINE_READONLY:
    'Modo Contingencia sin conexión activo. Conéctese al servidor principal para guardar cambios.',
  EADDRINUSE: 'El puerto local configurado ya está ocupado por otra aplicación en este equipo.',
  SERVER_UNAVAILABLE:
    'El servidor del estudio no se encuentra disponible. Verifique que esté iniciado y accesible en red.',
  FORBIDDEN_ROLE: 'Su rol actual no tiene autorización para realizar esta operación.',
  FORBIDDEN_CLIENT: 'No tiene acceso asignado para operar sobre este contribuyente.',
  FORBIDDEN_CLIENT_OR_ROLE: 'No tiene permisos para abrir portales de este contribuyente.',
  FORBIDDEN_VAULT_ACCESS: 'No tiene autorización para consultar la bóveda de este contribuyente.',
  FORBIDDEN_VAULT_REVEAL:
    'No cuenta con permiso directo ni Pase Temporal vigente para ver esta clave.',
  PORTAL_INJECTION_BACKEND_UNAVAILABLE:
    'El motor de acceso automático a portales no está conectado al servidor del estudio.',
  PORTAL_VIEW_NOT_ACTIVE: 'La vista web del portal aún se está preparando o fue cerrada.',
  EXTERNAL_URL_INVALID: 'La dirección web del portal no es válida para apertura externa.',
  EXTERNAL_URL_HTTPS_ONLY: 'Por seguridad, solo se permite abrir externamente direcciones HTTPS.',
  PORTAL_URL_INVALID: 'La URL ingresada no tiene un formato HTTPS válido.',
  PORTAL_DOMAIN_NOT_ALLOWED:
    'El dominio de destino no pertenece a los dominios oficiales permitidos para este portal.',
  PORTAL_NOT_FOUND: 'El portal solicitado no existe en el catálogo oficial vigente.',
  CLIENT_NOT_FOUND: 'No se encontró el contribuyente seleccionado.',
  CLIENT_RUC_DUPLICATE: 'Ya existe un contribuyente registrado con ese número de RUC.',
  RUC_REQUIRED_FOR_ACTIVE:
    'Uno o más contribuyentes seleccionados no tienen RUC. Use Asignar RUC antes de pasarlos a Activo.',
  UNAUTHORIZED: 'Su sesión expiró o fue revocada. Inicie sesión nuevamente.',
  VALIDATION_ERROR: 'Verifique que los datos ingresados cumplan el formato requerido.',
  NO_LIVE_TRANSPORT: 'No hay conexión activa con el servidor local o de oficina.',
};

const KNOWN_CODES_ORDERED = Object.keys(KNOWN_ERROR_MESSAGES);

/** Elimina prefijos tecnicos de Electron IPC como `Error invoking remote method '...': Error:`. */
export function stripElectronIpcPrefix(rawMessage: string): string {
  return rawMessage.replace(ELECTRON_IPC_PREFIX_RE, '').trim();
}

/** Extrae el codigo de error conocido desde Error, BridgeTransportError o mensaje IPC crudo. */
export function extractErrorCode(err: unknown): string | null {
  if (err && typeof err === 'object') {
    const rec = err as { code?: unknown; error?: unknown };
    if (typeof rec.code === 'string' && rec.code.trim()) {
      return rec.code.trim();
    }
    if (typeof rec.error === 'string' && rec.error.trim()) {
      return rec.error.trim();
    }
  }
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const cleaned = stripElectronIpcPrefix(raw);
  if (!cleaned) return null;
  if (KNOWN_ERROR_MESSAGES[cleaned]) return cleaned;
  for (const code of KNOWN_CODES_ORDERED) {
    if (cleaned.includes(code)) return code;
  }
  if (/ZodError|Expected string|Invalid input/i.test(cleaned)) {
    return 'VALIDATION_ERROR';
  }
  return null;
}

/** Traduce errores tecnicos IPC / HTTP / Zod a mensajes claros en español contable. */
export function formatUiErrorMessage(
  err: unknown,
  fallback = 'Ocurrió un error al completar la operación.',
): string {
  const code = extractErrorCode(err);
  if (code && KNOWN_ERROR_MESSAGES[code]) {
    return KNOWN_ERROR_MESSAGES[code];
  }
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const cleaned = stripElectronIpcPrefix(raw);
  if (!cleaned) return fallback;
  if (/^HTTP \d{3}$/i.test(cleaned)) return fallback;
  return cleaned;
}
