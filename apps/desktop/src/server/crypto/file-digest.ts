import crypto from 'node:crypto';
import fs from 'node:fs';

/** Calcula en streaming el digest SHA-512 en Base64 de un archivo en disco. */
export async function computeFileSha512Base64(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha512');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('base64')));
  });
}

/** Compara en tiempo constante el SHA-512 Base64 real de un archivo contra el esperado. */
export async function verifyFileSha512(
  filePath: string,
  expectedSha512Base64: string,
): Promise<boolean> {
  const normalizedExpected = expectedSha512Base64.trim();
  if (!normalizedExpected) return false;
  const actualSha512 = await computeFileSha512Base64(filePath);
  const actualBuf = Buffer.from(actualSha512, 'utf8');
  const expectedBuf = Buffer.from(normalizedExpected, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}
