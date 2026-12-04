import https from 'node:https';
import net from 'node:net';
import {
  NetworkTestConnectionRequestSchema,
  type NetworkConnectionStatus,
  type NetworkTestConnectionResult,
} from '@contabcore/shared';

const HOST_RE =
  /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

export function isValidProbeHost(rawHost: string): string | null {
  const t = rawHost.trim();
  if (!t || t.length > 255 || /[\s/\\?#@]/.test(t) || /^https?:/i.test(t)) return null;
  const unb = t.startsWith('[') && t.endsWith(']') ? t.slice(1, -1) : t;
  return net.isIP(unb) !== 0 ? unb : HOST_RE.test(t) ? t : null;
}

const fail = (status: NetworkConnectionStatus, message: string): NetworkTestConnectionResult => ({
  reachable: false,
  status,
  latencyMs: null,
  message,
});

function readErr(err: unknown): string {
  const e = err as NodeJS.ErrnoException & { cause?: unknown; errors?: unknown[] };
  const nested = Array.isArray(e?.errors) ? e.errors.map(readErr) : [];
  const cause = e?.cause ? readErr(e.cause) : '';
  return [e?.code, e?.message, ...nested, cause].filter(Boolean).join(' ').toUpperCase();
}

/** Sonda HTTPS segura previa al TOFU contra /api/v1/health sin enviar tokens ni credenciales. */
export async function probeServerHealthConnection(
  rawInput: unknown,
  timeoutMs = 4000,
): Promise<NetworkTestConnectionResult> {
  const parsed = NetworkTestConnectionRequestSchema.safeParse(rawInput);
  const host = parsed.success ? isValidProbeHost(parsed.data.host) : null;
  if (!parsed.success || !host) {
    return fail('INVALID_INPUT', 'Ingrese una IP o nombre de equipo válido (ej.: 10.46.84.180).');
  }
  const { port } = parsed.data;
  const opts = {
    host,
    port,
    path: '/api/v1/health',
    method: 'GET',
    rejectUnauthorized: false,
    agent: false,
  };
  const t0 = Date.now();
  return new Promise((resolve) => {
    let settled = false;
    const done = (out: NetworkTestConnectionResult) => !settled && ((settled = true), resolve(out));
    const req = https.request(opts, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer | string) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
      res.once('end', () => {
        const latencyMs = Math.max(0, Date.now() - t0);
        try {
          const j = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
          if (res.statusCode === 200 && j.status === 'ok' && j.service === 'contabcore-server') {
            return done({
              reachable: true,
              status: 'RUNNING',
              latencyMs,
              message: `PC Principal respondió correctamente en el puerto ${port} (${latencyMs} ms).`,
            });
          }
        } catch {
          // Cuerpo no JSON
        }
        done(fail('ECONNREFUSED', `Puerto ${port} activo, pero no es ContabCore Server.`));
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('ETIMEDOUT')));
    req.once('error', (err) => {
      const c = readErr(err);
      if (c.includes('TIMEOUT')) {
        return done(
          fail(
            'TIMEOUT',
            `Sin respuesta en ${Math.round(timeoutMs / 1000)} s: revise IP o Firewall (${port}).`,
          ),
        );
      }
      if (c.includes('ECONNREFUSED')) {
        return done(
          fail('ECONNREFUSED', `Puerto ${port} cerrado o servidor detenido en PC Principal.`),
        );
      }
      done(fail('HOST_UNREACHABLE', `No se pudo alcanzar ${host}:${port}.`));
    });
    req.end();
  });
}
