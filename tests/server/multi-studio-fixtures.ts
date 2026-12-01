import crypto from 'node:crypto';
import { expect } from 'vitest';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { decryptVaultSecret } from '../../apps/desktop/src/server/crypto/vault-cipher';
import type { EmbeddedServerHandle } from '../../apps/desktop/src/server';
import type { TempWorkspaceHandle } from '../helpers/temp-workspace';

export async function apiJson(
  server: EmbeddedServerHandle,
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  payload?: unknown,
  token?: string,
) {
  const res = await server.app.inject({
    method,
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
  });
  return {
    status: res.statusCode,
    data: (res.body ? JSON.parse(res.body) : {}) as Record<string, unknown>,
  };
}

export async function bootStudio(
  server: EmbeddedServerHandle,
  ws: TempWorkspaceHandle,
  name: string,
  ruc: string,
  user: string,
  devId: string,
) {
  const boot = await apiJson(server, 'POST', '/api/v1/studio/bootstrap', {
    studioName: name,
    studioRuc: ruc,
    downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
    admin: { username: user, fullName: name, password: 'StudioPass#2026!' },
    serverDevice: {
      deviceId: devId,
      deviceName: `PC ${user}`,
      publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
    },
  });
  expect(boot.status).toBe(201);
  return {
    userId: String(boot.data.userId),
    token: String((boot.data.session as { token: string }).token),
  };
}

export async function seedPilotStudioA(
  server: EmbeddedServerHandle,
  wsA: TempWorkspaceHandle,
  nowIso: string,
): Promise<{ adminAUserId: string; clientAId: string; vaultEntryId: string }> {
  const { userId: adminAUserId, token } = await bootStudio(
    server,
    wsA,
    'Estudio Contable Piura A',
    '20100070970',
    'jefe_piura',
    'srv-piura-a-01',
  );
  const clientRes = await apiJson(
    server,
    'POST',
    '/api/v1/clients',
    {
      ruc: '20512345671',
      razonSocial: 'Agroindustrial Piura Alfa SAC',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RG',
      plameMode: 'PLAME',
    },
    token,
  );
  expect(clientRes.status).toBe(201);
  const clientAId = String(clientRes.data.id);

  const vaultRes = await apiJson(
    server,
    'POST',
    `/api/v1/vault/client/${clientAId}/entries`,
    {
      portalCode: 'SUNAT_SOL',
      label: 'Clave SOL Principal',
      usernamePlain: 'PIURAALFA',
      plaintextSecret: 'SolPiuraSecreto!26',
    },
    token,
  );
  expect(vaultRes.status).toBe(201);
  const vaultEntryId = String(vaultRes.data.id);

  server.db
    .prepare(
      "INSERT INTO custom_field_defs (id, field_key, label, field_type, options_json, is_required, display_order, is_active, created_at, updated_at, sync_seq) VALUES (?, 'sector_economico', 'Sector Economico', 'TEXT', NULL, 0, 1, 1, ?, ?, 99)",
    )
    .run(crypto.randomUUID(), nowIso, nowIso);

  const tpl = await apiJson(
    server,
    'POST',
    '/api/v1/importer/templates',
    {
      name: 'Plantilla Estudio Piura v1',
      description: 'Formato SUNAT + AFP Piura',
      sheetRules: { 'CLAVE 26': { profile: 'PRINCIPAL_ACTIVOS_BAJA', useColorRules: true } },
      columnMappings: {
        'CLAVE 26': [
          {
            columnIndex: 1,
            rawHeader: 'RUC',
            normalizedHeader: 'ruc',
            target: 'ruc',
            confidence: 1,
          },
          {
            columnIndex: 2,
            rawHeader: 'SECTOR',
            normalizedHeader: 'sector',
            target: 'custom:sector_economico',
            confidence: 0.95,
            customFieldLabel: 'Sector Economico',
            customFieldType: 'TEXT',
          },
        ],
      },
      isDefault: true,
    },
    token,
  );
  expect(tpl.status).toBe(201);

  const sched = await apiJson(
    server,
    'PUT',
    '/api/v1/schedules/2026',
    {
      entries: [
        {
          fiscalYear: 2026,
          periodYm: '2026-11',
          scheduleType: 'GENERAL',
          ultimoDigito: 0,
          dueDate: '2026-12-15',
        },
        {
          fiscalYear: 2026,
          periodYm: '2026-11',
          scheduleType: 'GENERAL',
          ultimoDigito: 1,
          dueDate: '2026-12-16',
        },
      ],
    },
    token,
  );
  expect(sched.status).toBe(200);
  return { adminAUserId, clientAId, vaultEntryId };
}

export function decryptRowWithKey(vmk: Buffer, row: Record<string, unknown>): Buffer {
  return decryptVaultSecret(
    vmk,
    {
      secretCiphertext: row.secret_ciphertext as Buffer,
      secretIv: row.secret_iv as Buffer,
      secretAuthTag: row.secret_auth_tag as Buffer,
      keyVersion: row.key_version as number,
    },
    {
      clientId: String(row.client_id),
      portalCode: String(row.portal_code),
      vaultEntryId: String(row.id),
      keyVersion: Number(row.key_version),
    },
  );
}
