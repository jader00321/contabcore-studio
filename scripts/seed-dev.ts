import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { computeRucCheckDigit, type TaxRegime, type UserRole } from '@contabcore/shared';
import ExcelJS from 'exceljs';
import { hashPassword, hashPin } from '../apps/desktop/src/server/crypto/password-hasher';
import {
  saveEncryptedVaultEntry,
  VAULT_KEY_BYTES,
  wipeBuffer,
} from '../apps/desktop/src/server/crypto/vault-cipher';
import { closeDatabaseCleanly } from '../apps/desktop/src/server/db/connection';
import { initializeServerDatabase } from '../apps/desktop/src/server/db/migrator';

export interface RunDevSeedOptions {
  outputDir: string;
  dbPath: string;
  masterKeyHex?: string;
}

export interface DevSeedSummary {
  outputDir: string;
  dbPath: string;
  excelPath: string;
  clientsCount: number;
  usersCount: number;
  vaultEntriesCount: number;
  syntheticSecrets: string[];
}

const DEV_USERS: ReadonlyArray<[string, string, UserRole, number, string, string]> = [
  ['demo_superadmin', 'Jefe Estudio Sintetico', 'SUPERADMIN', 1, 'GLOBAL', 'FULL_READONLY'],
  ['demo_contador', 'Contador Principal', 'OPERATIONAL_ADMIN', 1, 'GLOBAL', 'FULL_READONLY'],
  ['demo_remoto', 'Confianza Remota', 'TRUSTED_REMOTE_ADMIN', 1, 'SUPERVISED', 'FULL_READONLY'],
  ['demo_asistente', 'Trabajador Contable', 'ACCOUNTANT_WORKER', 0, 'ASSIGNED', 'DIRECTORY_ONLY'],
  ['demo_soporte', 'Soporte Tecnico', 'TECH_SUPPORT', 0, 'NONE', 'DISABLED'],
];

const REGIMES: TaxRegime[] = ['RMT', 'RE', 'RG', 'RUS', '4TA'];

function makeSyntheticRucForDigit(targetDigit: number, rank: number): string {
  let hits = 0;
  for (let offset = 0; offset < 5000; offset++) {
    const base10 = String(2055100000 + offset);
    const check = computeRucCheckDigit(base10);
    if (Number(check) === targetDigit) {
      if (hits === rank) return `${base10}${check}`;
      hits++;
    }
  }
  throw new Error(`No se pudo derivar RUC sintetico para digito ${targetDigit}`);
}

function resolveVmkBuffer(masterKeyHex?: string): Buffer {
  if (!masterKeyHex) return crypto.randomBytes(VAULT_KEY_BYTES);
  const hex = masterKeyHex.trim();
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('masterKeyHex debe ser hexadecimal de exactamente 64 caracteres (32 bytes).');
  }
  return Buffer.from(hex, 'hex');
}

function pickStatus(i: number) {
  if (i < 13) return 'ACTIVO' as const;
  if (i < 17) return 'SUSPENDIDO_TEMPORAL' as const;
  if (i < 20) return 'BAJA_DEFINITIVA' as const;
  return i === 20 ? ('BAJA_OFICIO' as const) : ('EN_TRAMITE' as const);
}

function buildSyntheticCompanies() {
  const rankByDigit = new Array<number>(10).fill(0);
  return Array.from({ length: 25 }, (_, i) => {
    const digit = i % 10;
    const rank = rankByDigit[digit] ?? 0;
    rankByDigit[digit] = rank + 1;
    const noRuc = i === 21 || i === 22;
    const lifecycleStatus = pickStatus(i);
    const regimen = i === 12 ? '4TA' : REGIMES[i % REGIMES.length]!;
    return {
      id: crypto.randomUUID(),
      ruc: noRuc ? null : makeSyntheticRucForDigit(digit, rank),
      razonSocial: `EMPRESA SINTETICA DEMO ${String(i + 1).padStart(2, '0')} SAC`,
      lifecycleStatus,
      posibleRetorno: lifecycleStatus === 'SUSPENDIDO_TEMPORAL' && i % 2 === 0 ? 1 : 0,
      regimen,
      sourceSheet: noRuc ? 'EN_TRAMITE' : regimen === '4TA' ? 'RTA_4TA' : 'PRINCIPAL',
      dniTitular: `41${String(100000 + i).slice(0, 6)}`,
      esPrico: i === 0 ? 1 : 0,
      sireAfecto: i < 15 ? 1 : 0,
      omnilife: i === 1 || i === 6,
    };
  });
}

type SyntheticCompanySpec = ReturnType<typeof buildSyntheticCompanies>[number];

function paintRow(row: ExcelJS.Row, argb: string): ExcelJS.Row {
  row.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
  });
  return row;
}

async function writeSyntheticExcel(excelPath: string, companies: SyntheticCompanySpec[]) {
  const wb = new ExcelJS.Workbook();
  const wsMain = wb.addWorksheet('CLAVE 26');
  wsMain.addRow(
    'RUC|ULTIMO DIGITO|RAZON SOCIAL|REGIMEN|USUARIO SOL|CLAVE SOL|DNI TITULAR|TELEFONO|OBSERVACIONES'.split(
      '|',
    ),
  );
  paintRow(wsMain.addRow(['SEPARADOR ROJO INICIAL']), 'FFFF0000');

  const activos = companies.filter((c) => c.lifecycleStatus === 'ACTIVO' && c.ruc);
  activos.forEach((c, idx) => {
    const dig = Number(c.ruc!.slice(-1));
    const tel =
      idx === 2
        ? { formula: 'Z99+1', result: { error: '#REF!' as const } }
        : `990001${String(idx).padStart(3, '0')}`;
    const row = paintRow(
      wsMain.addRow([
        c.ruc,
        idx === 1 ? (dig + 3) % 10 : dig,
        c.razonSocial,
        c.regimen,
        idx === 0 ? `\u00A0DEMO_SOL_${idx}\u200B ` : `DEMO_SOL_${idx}`,
        `SinteticoSol#${String(idx + 1).padStart(2, '0')}!Demo`,
        idx === 3 ? 4567891 : c.dniTitular,
        tel,
        c.omnilife ? 'PRICO, SIRE AFECTO DESDE 01/03/2025, OMNILIFE' : 'Control sintetico',
      ]),
      'FFFFFF00',
    );
    if (idx === 0) row.getCell(3).note = { texts: [{ text: 'Comentario sintetico RichText' }] };
    if (idx === 1) row.getCell(5).note = 'Comentario oculto sintetico plano';
  });

  if (activos[0]) {
    const a = activos[0];
    const dig = a.ruc!.slice(-1);
    wsMain.addRow(
      `${a.ruc}|${dig}|${a.razonSocial} DUPLICADO|RMT|DEMO_SOL_DUP|SinteticoSol#Dup!Demo|42000111|990009999|Duplicado`.split(
        '|',
      ),
    );
  }
  wsMain.addRow(['CLIENTES DE BAJA O SUSPENSION']);
  for (const c of companies.filter((x) => x.lifecycleStatus === 'SUSPENDIDO_TEMPORAL')) {
    wsMain.addRow([c.ruc, Number(c.ruc!.slice(-1)), c.razonSocial, c.regimen, '', '', '', '', '']);
  }

  const wsTram = wb.addWorksheet('EN TRAMITE');
  wsTram.addRow(['RUC', 'RAZON SOCIAL', 'REGIMEN', 'OBSERVACIONES']);
  for (const c of companies.filter((x) => x.lifecycleStatus === 'EN_TRAMITE')) {
    wsTram.addRow([c.ruc ?? '', c.razonSocial, c.regimen, 'Empresa sintetica en tramite']);
  }

  const ws4ta = wb.addWorksheet('RTA 4TA');
  ws4ta.addRow(['CUADRO SINTETICO RENTA 4TA']);
  ws4ta.addRow('RUC / DNI|APELLIDOS Y NOMBRES|AFP NET|AFP NET|SUNAT SOL|SUNAT SOL'.split('|'));
  ws4ta.addRow('DOCUMENTO|TITULAR|USUARIO|CLAVE|USUARIO|CLAVE'.split('|'));
  ws4ta.mergeCells('C2:D2');
  ws4ta.mergeCells('E2:F2');
  ws4ta.addRow(
    `${makeSyntheticRucForDigit(8, 5)}|CONTRIBUYENTE SINTETICO CUARTA|AFP_DEMO_01|SinteticoAfp#01!Demo|SOL_4TA_01|Sintetico4ta#01!Demo`.split(
      '|',
    ),
  );
  await wb.xlsx.writeFile(excelPath);
}

/** Genera entorno aislado de desarrollo (SQLite + Excel sintetico) sin contaminar el instalador. */
export async function runDevSeed(options: RunDevSeedOptions): Promise<DevSeedSummary> {
  const outputDir = path.resolve(options.outputDir);
  const dbPath = path.resolve(options.dbPath);
  fs.mkdirSync(path.join(outputDir, 'downloads'), { recursive: true });
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  for (const s of ['', '-wal', '-shm']) {
    if (fs.existsSync(`${dbPath}${s}`)) fs.rmSync(`${dbPath}${s}`, { force: true });
  }

  const vmk = resolveVmkBuffer(options.masterKeyHex);
  const nowIso = new Date().toISOString();
  const { db } = await initializeServerDatabase({ dbPath, nowIso });
  const syntheticSecrets: string[] = [];

  try {
    db.prepare(
      "INSERT INTO studio_settings (id, studio_name, studio_ruc, commercial_brand, downloads_root_path, updated_at, sync_seq) VALUES ('default', 'Estudio Sintetico Dev', ?, 'ContabCore Dev', ?, ?, 0)",
    ).run(makeSyntheticRucForDigit(0, 4), path.join(outputDir, 'downloads'), nowIso);

    const insertUser = db.prepare(
      'INSERT INTO users (id, username, full_name, role, password_hash, pin_hash, can_view_secrets_direct, secret_scope, offline_cache_policy, is_active, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 0)',
    );
    const userIds: Record<string, string> = {};
    for (const [uname, fname, role, canView, scope, cache] of DEV_USERS) {
      const uid = crypto.randomUUID();
      userIds[role] = uid;
      const pwdPlain = `DevPass!${role}_2026`;
      syntheticSecrets.push(pwdPlain);
      const pinHash = role === 'TECH_SUPPORT' ? null : await hashPin('847291');
      insertUser.run(
        uid,
        uname,
        fname,
        role,
        await hashPassword(pwdPlain),
        pinHash,
        canView,
        scope,
        cache,
        nowIso,
        nowIso,
      );
    }

    const omniTagId = crypto.randomUUID();
    db.prepare(
      "INSERT INTO client_tags (id, name, color_hex, description, created_at, updated_at, sync_seq) VALUES (?, 'OMNILIFE', '#1E40AF', 'Etiqueta sintetica', ?, ?, 0)",
    ).run(omniTagId, nowIso, nowIso);

    const insertClient = db.prepare(
      'INSERT INTO clients (id, ruc, razon_social, dni_titular, lifecycle_status, posible_retorno, regimen, plame_mode, sire_afecto, es_prico, source_sheet, is_deleted, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0)',
    );
    const insertTagLink = db.prepare(
      'INSERT INTO client_tag_links (client_id, tag_id, assigned_at, assigned_by) VALUES (?, ?, ?, ?)',
    );
    const insertAssign = db.prepare(
      'INSERT INTO client_assignments (id, client_id, user_id, assignment_role, assigned_by, is_active, assigned_at, sync_seq) VALUES (?, ?, ?, ?, ?, 1, ?, 0)',
    );

    const companies = buildSyntheticCompanies();
    let vaultEntriesCount = 0;
    const superId = userIds.SUPERADMIN ?? null;
    const workerId = userIds.ACCOUNTANT_WORKER ?? null;

    companies.forEach((c, idx) => {
      insertClient.run(
        c.id,
        c.ruc,
        c.razonSocial,
        c.dniTitular,
        c.lifecycleStatus,
        c.posibleRetorno,
        c.regimen,
        idx % 3 === 0 ? 'PLAME' : 'NO',
        c.sireAfecto,
        c.esPrico,
        c.sourceSheet,
        nowIso,
        nowIso,
      );
      if (c.omnilife) insertTagLink.run(c.id, omniTagId, nowIso, superId);
      if (idx < 8 && workerId && superId) {
        insertAssign.run(
          crypto.randomUUID(),
          c.id,
          workerId,
          'PRIMARY_ACCOUNTANT',
          superId,
          nowIso,
        );
      }
      if (idx < 15) {
        const plain = `SinteticoSol#${String(idx + 1).padStart(2, '0')}!Demo`;
        syntheticSecrets.push(plain);
        saveEncryptedVaultEntry(db, vmk, {
          id: crypto.randomUUID(),
          clientId: c.id,
          portalCode: idx % 5 === 0 ? 'AFPNET' : 'SUNAT_SOL',
          label: idx % 5 === 0 ? 'AFPNET Sintetico' : 'SUNAT SOL Sintetico',
          usernamePlain: `DEMO_SOL_${String(idx + 1).padStart(2, '0')}`,
          plaintextSecret: plain,
          healthStatus: 'OK',
          updatedBy: superId,
          nowIso,
        });
        vaultEntriesCount++;
      }
    });

    const excelPath = path.join(outputDir, 'cartera_sintetica_dev.xlsx');
    await writeSyntheticExcel(excelPath, companies);
    db.pragma('wal_checkpoint(TRUNCATE)');
    return {
      outputDir,
      dbPath,
      excelPath,
      clientsCount: companies.length,
      usersCount: DEV_USERS.length,
      vaultEntriesCount,
      syntheticSecrets,
    };
  } finally {
    wipeBuffer(vmk);
    closeDatabaseCleanly(db);
  }
}

const isDirect =
  typeof process.argv[1] === 'string' &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirect) {
  const defaultOut = path.resolve(process.cwd(), 'datos_prueba_anonimizados');
  const s = await runDevSeed({
    outputDir: defaultOut,
    dbPath: path.join(defaultOut, 'dev-sandbox.sqlite'),
  });
  console.log(`SEED_DEV_OK=True dir=${s.outputDir}`);
  console.log(
    `SEED_CLIENTS=${s.clientsCount} SEED_USERS=${s.usersCount} SEED_VAULT=${s.vaultEntriesCount}`,
  );
}
