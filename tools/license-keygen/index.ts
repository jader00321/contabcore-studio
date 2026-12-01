import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BillingCycle, LicenseFeatureKey } from '@contabcore/shared';
import {
  generateEncryptedVendorKeypair,
  issueSignedLicenseFile,
  verifySignedLicenseFile,
  type CommercialPlanTier,
} from './keygen-core';

export {
  buildLicenseSigningBytes,
  generateEncryptedVendorKeypair,
  issueSignedLicenseFile,
  KEYGEN_DOMAIN_PREFIX,
  KeygenError,
  verifySignedLicenseFile,
  type CommercialPlanTier,
  type EncryptedVendorKeyEnvelope,
  type GenerateVendorKeypairInput,
  type IssueSignedLicenseInput,
} from './keygen-core';

const VALID_PLANS = new Set<CommercialPlanTier>([
  'TRIAL',
  'INICIAL',
  'ESTUDIO_PRO',
  'CORPORATIVA',
  'FUNDADOR',
]);
const VALID_CYCLES = new Set<BillingCycle>(['TRIAL', 'MONTHLY', 'ANNUAL', 'PERPETUAL']);

function parseFlags(argv: string[]): Map<string, string> {
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] ?? '';
    if (!token.startsWith('--')) continue;
    const eqIdx = token.indexOf('=');
    if (eqIdx > 2) {
      flags.set(token.slice(2, eqIdx), token.slice(eqIdx + 1));
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      flags.set(key, next);
      i += 1;
    } else {
      flags.set(key, 'true');
    }
  }
  return flags;
}

function reqFlag(flags: Map<string, string>, key: string): string {
  const val = flags.get(key)?.trim();
  if (!val) throw new Error(`Falta parametro obligatorio --${key}`);
  return val;
}

function resolvePassphrase(flags: Map<string, string>): string {
  const raw = flags.get('passphrase') ?? process.env.CONTABCORE_KEYGEN_PASSPHRASE ?? '';
  if (!raw.trim()) {
    throw new Error('Indique --passphrase o variable de entorno CONTABCORE_KEYGEN_PASSPHRASE.');
  }
  return raw;
}

function parseOptionalInt(flags: Map<string, string>, key: string): number | undefined {
  const raw = flags.get(key);
  if (!raw) return undefined;
  const num = Number.parseInt(raw, 10);
  if (!Number.isFinite(num)) throw new Error(`Valor numerico invalido para --${key}: ${raw}`);
  return num;
}

function parseFeatureOverrides(
  raw: string | undefined,
): Partial<Record<LicenseFeatureKey, boolean>> | undefined {
  if (!raw) return undefined;
  return JSON.parse(raw) as Partial<Record<LicenseFeatureKey, boolean>>;
}

function printUsage(): void {
  console.log(
    [
      'Uso CLI ContabCore Keygen (offline):',
      '  init-keypair --out <dir> --passphrase <secreto> [--overwrite]',
      '  issue --key <vendor-private.enc.json> --passphrase <secreto> --out-dir <dir> \\',
      '        --plan <TRIAL|INICIAL|ESTUDIO_PRO|CORPORATIVA|FUNDADOR> \\',
      '        --studio-name <razon> --studio-ruc <ruc11> [--billing <MONTHLY|ANNUAL|PERPETUAL|TRIAL>] \\',
      '        [--expires-at <iso>] [--grace-days <n>] [--max-devices <n>] [--max-users <n>] \\',
      '        [--hw-mode <OPTIONAL|SOFT_BIND>] [--hw-fingerprint <sha256>] [--ledger <path>]',
      '  verify --lic <archivo.lic> --pub <vendor-public.pem>',
    ].join('\n'),
  );
}

/** Ejecuta los subcomandos offline init-keypair, issue y verify para archivos .lic Ed25519. */
export async function runKeygenCli(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') {
    printUsage();
    return 0;
  }
  const flags = parseFlags(rest);

  if (command === 'init-keypair') {
    const outputDir = path.resolve(reqFlag(flags, 'out'));
    const result = generateEncryptedVendorKeypair({
      outputDir,
      passphrase: resolvePassphrase(flags),
      overwrite: flags.get('overwrite') === 'true',
    });
    console.log(JSON.stringify({ ok: true, command, ...result }, null, 2));
    return 0;
  }

  if (command === 'issue') {
    const planRaw = reqFlag(flags, 'plan') as CommercialPlanTier;
    if (!VALID_PLANS.has(planRaw)) throw new Error(`Plan no soportado: ${planRaw}`);
    const billingRaw = flags.get('billing') as BillingCycle | undefined;
    if (billingRaw && !VALID_CYCLES.has(billingRaw)) {
      throw new Error(`Ciclo de facturacion invalido: ${billingRaw}`);
    }
    const hwMode = flags.get('hw-mode') as 'OPTIONAL' | 'SOFT_BIND' | undefined;
    const outDir = path.resolve(reqFlag(flags, 'out-dir'));
    const issued = issueSignedLicenseFile({
      encryptedKeyPath: path.resolve(reqFlag(flags, 'key')),
      passphrase: resolvePassphrase(flags),
      outputDir: outDir,
      planTier: planRaw,
      studioName: reqFlag(flags, 'studio-name'),
      studioRuc: reqFlag(flags, 'studio-ruc'),
      billingCycle: billingRaw,
      expiresAt: flags.get('expires-at') === 'null' ? null : flags.get('expires-at'),
      graceDays: parseOptionalInt(flags, 'grace-days'),
      maxPairedDevices: parseOptionalInt(flags, 'max-devices'),
      maxActiveUsers: parseOptionalInt(flags, 'max-users'),
      hardwareBindingMode: hwMode,
      machineFingerprintSha256: flags.get('hw-fingerprint'),
      allowDisasterRecoveryGraceHours: parseOptionalInt(flags, 'hw-grace-hours'),
      features: parseFeatureOverrides(flags.get('features-json')),
      ledgerPath: flags.get('ledger') ? path.resolve(flags.get('ledger')!) : undefined,
      licenseFilePath: flags.get('out-file') ? path.resolve(flags.get('out-file')!) : undefined,
    });
    console.log(
      JSON.stringify(
        {
          ok: true,
          command,
          licenseId: issued.license.licenseId,
          planTier: issued.license.planTier,
          licenseFilePath: issued.licenseFilePath,
          ledgerPath: issued.ledgerPath,
        },
        null,
        2,
      ),
    );
    return 0;
  }

  if (command === 'verify') {
    const verified = verifySignedLicenseFile({
      licensePathOrContent: path.resolve(reqFlag(flags, 'lic')),
      publicKeyPathOrPem: path.resolve(reqFlag(flags, 'pub')),
    });
    console.log(JSON.stringify(verified, null, 2));
    return verified.valid ? 0 : 1;
  }

  throw new Error(`Subcomando desconocido: ${command}`);
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  runKeygenCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    });
}
