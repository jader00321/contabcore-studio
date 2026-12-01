import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SignedLicenseFileSchema, type SignedLicenseFile } from '@contabcore/shared';
import {
  buildLicenseSigningBytes,
  buildUnsignedLicensePayload,
  KEYGEN_DOMAIN_PREFIX,
  KeygenError,
  SCRYPT_PARAMS,
  VENDOR_KEY_AAD,
  verifySignedLicenseFile,
  type CommercialPlanTier,
  type EncryptedVendorKeyEnvelope,
  type GenerateVendorKeypairInput,
  type IssueSignedLicenseInput,
} from './keygen-plans';

export {
  buildLicenseSigningBytes,
  KEYGEN_DOMAIN_PREFIX,
  KeygenError,
  verifySignedLicenseFile,
  type CommercialPlanTier,
  type EncryptedVendorKeyEnvelope,
  type GenerateVendorKeypairInput,
  type IssueSignedLicenseInput,
};

function writeAtomicUtf8(targetPath: string, content: string): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
  fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, targetPath);
}

/** Genera par Ed25519 cifrado con scrypt + AES-256-GCM en vendor-private.enc.json y publica SPKI PEM. */
export function generateEncryptedVendorKeypair(input: GenerateVendorKeypairInput): {
  privateKeyPath: string;
  publicKeyPath: string;
  publicKeyPem: string;
} {
  if (input.passphrase.trim().length < 8) {
    throw new KeygenError('WEAK_PASSPHRASE', 'La passphrase maestra requiere minimo 8 caracteres.');
  }
  const privateKeyPath = path.join(input.outputDir, 'vendor-private.enc.json');
  const publicKeyPath = path.join(input.outputDir, 'vendor-public.pem');
  if (!input.overwrite && fs.existsSync(privateKeyPath)) {
    throw new KeygenError('KEYPAIR_EXISTS', `Ya existe ${privateKeyPath}; use overwrite.`);
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privPemBuf = Buffer.from(
    privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    'utf8',
  );
  const passBuf = Buffer.from(input.passphrase, 'utf8');
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  let derivedKey = Buffer.alloc(0);

  try {
    derivedKey = Buffer.from(crypto.scryptSync(passBuf, salt, SCRYPT_PARAMS.keyLen, SCRYPT_PARAMS));
    const cipher = crypto.createCipheriv('aes-256-gcm', derivedKey, iv, { authTagLength: 16 });
    cipher.setAAD(VENDOR_KEY_AAD);
    const ct = Buffer.concat([cipher.update(privPemBuf), cipher.final()]);
    const envelope: EncryptedVendorKeyEnvelope = {
      schemaVersion: 1,
      algorithm: 'ed25519',
      kdf: 'scrypt',
      kdfParams: { N: 32768, r: 8, p: 1, keyLen: 32 },
      saltBase64: salt.toString('base64'),
      cipher: 'aes-256-gcm',
      ivBase64: iv.toString('base64'),
      authTagBase64: cipher.getAuthTag().toString('base64'),
      ciphertextBase64: ct.toString('base64'),
      createdAt: (input.nowUtc ?? new Date()).toISOString(),
    };
    writeAtomicUtf8(privateKeyPath, `${JSON.stringify(envelope, null, 2)}\n`);
    writeAtomicUtf8(publicKeyPath, publicKeyPem);
    return { privateKeyPath, publicKeyPath, publicKeyPem };
  } finally {
    privPemBuf.fill(0);
    passBuf.fill(0);
    derivedKey.fill(0);
  }
}

function decryptVendorPrivateKey(encryptedKeyPath: string, passphrase: string): crypto.KeyObject {
  const env = JSON.parse(fs.readFileSync(encryptedKeyPath, 'utf8')) as EncryptedVendorKeyEnvelope;
  if (env.schemaVersion !== 1 || env.cipher !== 'aes-256-gcm' || env.kdf !== 'scrypt') {
    throw new KeygenError('INVALID_KEYFILE', 'Formato de llave cifrada invalido.');
  }
  const passBuf = Buffer.from(passphrase, 'utf8');
  let derivedKey = Buffer.alloc(0);
  let privPemBuf = Buffer.alloc(0);
  try {
    derivedKey = Buffer.from(
      crypto.scryptSync(passBuf, Buffer.from(env.saltBase64, 'base64'), env.kdfParams.keyLen, {
        ...env.kdfParams,
        maxmem: SCRYPT_PARAMS.maxmem,
      }),
    );
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      derivedKey,
      Buffer.from(env.ivBase64, 'base64'),
      { authTagLength: 16 },
    );
    decipher.setAAD(VENDOR_KEY_AAD);
    decipher.setAuthTag(Buffer.from(env.authTagBase64, 'base64'));
    privPemBuf = Buffer.concat([
      decipher.update(Buffer.from(env.ciphertextBase64, 'base64')),
      decipher.final(),
    ]);
    return crypto.createPrivateKey({ key: privPemBuf, format: 'pem' });
  } catch (err) {
    if (err instanceof KeygenError) throw err;
    throw new KeygenError('INVALID_PASSPHRASE', 'Passphrase incorrecta o archivo de llave danado.');
  } finally {
    passBuf.fill(0);
    derivedKey.fill(0);
    privPemBuf.fill(0);
  }
}

/** Emite archivo .lic firmado Ed25519, lo guarda atomicamente y registra entrada JSONL en ledger local. */
export function issueSignedLicenseFile(input: IssueSignedLicenseInput): {
  license: SignedLicenseFile;
  licenseFilePath: string;
  ledgerPath: string;
} {
  const unsigned = buildUnsignedLicensePayload(input);
  const privateKey = decryptVendorPrivateKey(input.encryptedKeyPath, input.passphrase);
  const sig = crypto.sign(null, buildLicenseSigningBytes(unsigned), privateKey).toString('base64');
  const license = SignedLicenseFileSchema.parse({ ...unsigned, signatureEd25519: sig });
  const licenseFilePath =
    input.licenseFilePath ?? path.join(input.outputDir, `${license.licenseId}.lic`);
  const ledgerPath = input.ledgerPath ?? path.join(input.outputDir, 'issuer-ledger.jsonl');

  writeAtomicUtf8(licenseFilePath, `${JSON.stringify(license, null, 2)}\n`);
  fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
  const entry = {
    licenseId: license.licenseId,
    studioName: license.studioName,
    studioRuc: license.studioRuc,
    planTier: license.planTier,
    billingCycle: license.billingCycle,
    issuedAt: license.issuedAt,
    expiresAt: license.expiresAt,
    hardwareHint:
      license.serverHardwareBinding.machineFingerprintSha256 ?? license.serverHardwareBinding.mode,
    licenseFilePath,
  };
  fs.appendFileSync(ledgerPath, `${JSON.stringify(entry)}\n`, 'utf8');
  return { license, licenseFilePath, ledgerPath };
}
