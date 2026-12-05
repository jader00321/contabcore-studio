import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  archiveInlinePdf,
  attachSessionDownloadOrganizer,
  cleanupAbortedDownload,
  DownloadSecurityError,
  finalizeAtomicDownload,
  prepareAtomicDownloadTarget,
  resolveClientEvidenceRootDir,
  type DownloadItemLike,
  type ElectronSessionDownloadLike,
} from '../../apps/desktop/src/main/downloads/download-organizer';
import {
  buildPortalProxyCallbacks,
  registerPortalIpcHandlers,
} from '../../apps/desktop/src/main/ipc/portal-ipc';
import { PortalViewManager } from '../../apps/desktop/src/main/windows/portal-view-manager';
import { buildCanonicalDownloadPath, buildClientFolderName } from '@contabcore/shared';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

async function apiJson(
  agent: https.Agent,
  baseUrl: string,
  method: string,
  pathname: string,
  body?: unknown,
  token?: string,
) {
  const payload = body !== undefined ? JSON.stringify(body) : null;
  const headers: Record<string, string> = {};
  if (payload) {
    headers['content-type'] = 'application/json';
    headers['content-length'] = String(Buffer.byteLength(payload));
  }
  if (token) headers.authorization = `Bearer ${token}`;
  return new Promise<{ status: number; data: Record<string, unknown> }>((resolve, reject) => {
    const req = https.request(`${baseUrl}${pathname}`, { method, agent, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const txt = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode ?? 0, data: txt ? JSON.parse(txt) : {} });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('F1-S5 Organizador de Descargas will-download, Anti-Traversal, .ccpart y client_downloads', () => {
  const handles: Array<{
    ws: TempWorkspaceHandle;
    server?: EmbeddedServerHandle;
    agent?: https.Agent;
  }> = [];
  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      h.agent?.destroy();
      if (h.server) await h.server.stop();
      h.ws.cleanup();
    }
  });

  it('construye arbol America/Lima, neutraliza reservados/NTFS, bloquea path-traversal y resuelve colisiones', () => {
    const ws = createTempWorkspace('f1s5-dl-fs-');
    handles.push({ ws });
    const rootPath = ws.resolvePath('Carpeta_Estudio');
    const fixedDate = new Date('2026-11-15T20:00:00Z');

    const resNormal = prepareAtomicDownloadTarget({
      rootPath,
      ruc: '20100070970',
      razonSocial: 'COMERCIAL: NORTE/PIURA*SAC',
      fileName: 'constancia.pdf',
      dateUtc: fixedDate,
    });
    expect(resNormal.yearFolder).toBe('2026');
    expect(resNormal.monthFolder).toBe('11-Noviembre');
    expect(resNormal.periodYm).toBe('2026-11');
    expect(resNormal.relativePath).toMatch(
      /^20100070970 - COMERCIAL_ NORTE_PIURA_SAC\\2026\\11-Noviembre\\constancia\.pdf$/,
    );

    const resTram = prepareAtomicDownloadTarget({
      rootPath,
      ruc: null,
      razonSocial: 'CON',
      fileName: 'CON.pdf',
      dateUtc: fixedDate,
    });
    expect(resTram.folderClient).toBe('SIN_RUC - _CON');
    expect(resTram.fileName).toBe('_CON.pdf');

    expect(() =>
      prepareAtomicDownloadTarget({
        rootPath,
        ruc: '20100070970',
        razonSocial: 'A',
        fileName: '..\\..\\evil.exe',
      }),
    ).toThrow(DownloadSecurityError);
    expect(() =>
      prepareAtomicDownloadTarget({
        rootPath,
        ruc: '20100070970',
        razonSocial: 'A',
        fileName: '../evil.pdf',
      }),
    ).toThrow(DownloadSecurityError);

    const bytes = Buffer.from('%PDF-1.7 CONSTANCIA PDT 621', 'utf8');
    fs.writeFileSync(resNormal.tempPartPath, bytes);
    const fin = finalizeAtomicDownload(resNormal.tempPartPath, resNormal.fullPath);
    expect(fs.existsSync(resNormal.tempPartPath)).toBe(false);
    expect(fs.existsSync(resNormal.fullPath)).toBe(true);
    expect(fin.sha256).toBe(crypto.createHash('sha256').update(bytes).digest('hex'));

    const col2 = prepareAtomicDownloadTarget({
      rootPath,
      ruc: '20100070970',
      razonSocial: 'COMERCIAL: NORTE/PIURA*SAC',
      fileName: 'constancia.pdf',
      dateUtc: fixedDate,
    });
    expect(col2.fileName).toBe('constancia (2).pdf');
    fs.writeFileSync(col2.tempPartPath, bytes);
    finalizeAtomicDownload(col2.tempPartPath, col2.fullPath);

    const col3 = prepareAtomicDownloadTarget({
      rootPath,
      ruc: '20100070970',
      razonSocial: 'COMERCIAL: NORTE/PIURA*SAC',
      fileName: 'constancia.pdf',
      dateUtc: fixedDate,
    });
    expect(col3.fileName).toBe('constancia (3).pdf');
    fs.writeFileSync(col3.tempPartPath, Buffer.from('abort'));
    expect(cleanupAbortedDownload(col3.tempPartPath)).toBe(true);
    expect(fs.existsSync(col3.tempPartPath)).toBe(false);
    expect(fs.existsSync(col3.fullPath)).toBe(false);
  });

  it('engancha will-download 1 vez por sesion, archiva PDF inline y registra evidencia SHA-256 en SQLite', async () => {
    const ws = createTempWorkspace('f1s5-dl-api-');
    const rootPath = ws.resolvePath('Carpeta_Estudio');
    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data/contabcore.sqlite'),
      identityDir: ws.resolvePath('identity'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
    });
    const info = await server.start();
    const agent = createPinnedHttpsAgent({
      pinnedCertPem: info.certificatePem,
      pinnedCertSha256: info.pinnedCertSha256,
      serverIdentityPubPem: info.serverIdentityPubPem,
      allowedHosts: ['127.0.0.1'],
    });
    handles.push({ ws, server, agent });
    const call = (m: string, p: string, b?: unknown, t?: string) =>
      apiJson(agent, `https://127.0.0.1:${info.port}`, m, p, b, t);

    const boot = await call('POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Descargas SAC',
      studioRuc: '20100070970',
      downloadsRootPath: rootPath,
      admin: { username: 'admin', fullName: 'Admin', password: 'SuperPass#2026', pin: '246810' },
      serverDevice: {
        deviceId: 'srv-dl-01',
        deviceName: 'PC',
        publicKeyEd25519: Buffer.from(server.tlsIdentity.serverIdentityPubPem).toString('base64'),
      },
    });
    const token = (boot.data.session as { token: string }).token;
    const clientId = String(
      (
        await call(
          'POST',
          '/api/v1/clients',
          {
            ruc: '20100070970',
            razonSocial: 'EMPRESA DESCARGAS SAC',
            lifecycleStatus: 'ACTIVO',
            regimen: 'RG',
          },
          token,
        )
      ).data.id,
    );

    let dlListener!: (_evt: unknown, item: DownloadItemLike, wc: unknown) => void;
    const fakeSession: ElectronSessionDownloadLike = {
      on: (_ev, fn) => {
        dlListener = fn;
      },
    };
    const events: unknown[] = [];
    expect(
      attachSessionDownloadOrganizer(
        fakeSession,
        () => ({
          clientId,
          ruc: '20100070970',
          razonSocial: 'EMPRESA DESCARGAS SAC',
          portalCode: 'SUNAT_NP_DECLARA_FACIL',
          rootPath,
        }),
        async (e) => {
          events.push(e);
          if (e.type === 'COMPLETED') {
            await call(
              'POST',
              '/api/v1/downloads/register',
              {
                clientId: e.context.clientId,
                portalCode: e.context.portalCode,
                periodYm: e.target.periodYm,
                fileName: e.target.fileName,
                relativePath: e.target.relativePath,
                fullPath: e.target.fullPath,
                fileSizeBytes: e.fileSizeBytes,
                sha256: e.sha256,
              },
              token,
            );
          }
        },
      ),
    ).toBe(true);
    expect(
      attachSessionDownloadOrganizer(
        fakeSession,
        () => null,
        () => {},
      ),
    ).toBe(false);

    let savedPath = '';
    let doneCb!: (_ev: unknown, state: string) => void;
    dlListener(
      {},
      {
        getFilename: () => 'Constancia_621.pdf',
        setSavePath: (p) => {
          savedPath = p;
          fs.writeFileSync(p, Buffer.from('%PDF-1.4 PDT621 OK'));
        },
        cancel: () => {},
        once: (_ev, fn) => {
          doneCb = fn;
        },
      },
      {},
    );
    doneCb({}, 'completed');
    await new Promise((r) => setTimeout(r, 80));

    let canceledTrav = false;
    dlListener(
      {},
      {
        getFilename: () => '..\\evil.bat',
        setSavePath: () => {},
        cancel: () => {
          canceledTrav = true;
        },
        once: () => {},
      },
      {},
    );
    expect(canceledTrav).toBe(true);
    expect(savedPath).toContain('.ccpart');

    let triggeredUrl = '';
    archiveInlinePdf({
      downloadURL: (u) => {
        triggeredUrl = u;
      },
      getURL: () => 'https://ww1.sunat.gob.pe/visor/constancia.pdf',
    });
    expect(triggeredUrl).toBe('https://ww1.sunat.gob.pe/visor/constancia.pdf');

    const listRes = await call('GET', `/api/v1/downloads/client/${clientId}`, undefined, token);
    expect(listRes.status).toBe(200);
    const items = listRes.data.items as Array<Record<string, unknown>>;
    expect(items.length).toBe(1);
    expect(items[0]?.file_name).toBe('Constancia_621.pdf');
    expect(verifyAuditChain(server.db).valid).toBe(true);
  });

  it('resuelve carpeta real RUC - RAZON SOCIAL desde respuesta anidada y limpia o migra SIN_RUC - CLIENTE_<id>', async () => {
    const ws = createTempWorkspace('f1s5-folder-fix-');
    handles.push({ ws });
    const rootPath = ws.resolvePath('Carpeta_Estudio');
    const cid = '273fc1c0-1111-4111-8111-111111111111';
    const legacyDir = path.join(rootPath, `SIN_RUC - CLIENTE_${cid.slice(0, 8)}`);
    fs.mkdirSync(legacyDir, { recursive: true });

    expect(buildClientFolderName('   ', 'EMPRESA DEMO')).toBe('SIN_RUC - EMPRESA DEMO');
    expect(
      buildCanonicalDownloadPath({ rootPath, ruc: '', razonSocial: 'DEMO SAC', fileName: 'a.pdf' })
        .folderClient,
    ).toBe('SIN_RUC - DEMO SAC');
    expect(
      resolveClientEvidenceRootDir({ rootPath, ruc: '10038885010', razonSocial: 'ANCAJIMA ANA' }),
    ).toContain('10038885010 - ANCAJIMA ANA');

    const proxy = buildPortalProxyCallbacks({
      requestApi: async () => ({
        ok: true,
        status: 200,
        data: {
          client: {
            id: cid,
            ruc: '10038885010',
            razon_social: 'ANCAJIMA SOSA DE CORDOVA ANA ELIZABETH',
          },
        } as never,
      }),
      getServerIdentityPubPem: () => null,
      onCaptchaDetected: () => {},
    });
    const handlers = new Map<string, (e: never, raw: unknown) => Promise<unknown>>();
    const openedPaths: string[] = [];
    registerPortalIpcHandlers({
      ipcMain: { handle: (ch, h) => handlers.set(ch, h as never) },
      portalManager: new PortalViewManager({
        hostWindow: { contentView: { addChildView: () => {}, removeChildView: () => {} } },
        preloadPortalPath: 'preload.js',
        getDownloadsRootPath: () => rootPath,
      }),
      getDownloadsRootPath: () => rootPath,
      resolveClientMeta: proxy.resolveClientMeta,
      openFolderInOs: async (dir) => {
        openedPaths.push(dir);
        return '';
      },
    });

    const folderEmpty = String(
      await handlers.get('portal:open-client-folder')!({} as never, { clientId: cid }),
    );
    expect(folderEmpty).toContain('10038885010 - ANCAJIMA SOSA DE CORDOVA ANA ELIZABETH');
    expect(openedPaths[0]).toBe(folderEmpty);
    expect(fs.existsSync(legacyDir)).toBe(false);

    // Si existiera carpeta legacy con descarga previa, migra archivos sin colision y elimina legacy vacia
    const legacyPdf = path.join(legacyDir, '2026', '11-Noviembre', 'pdt.pdf');
    fs.mkdirSync(path.dirname(legacyPdf), { recursive: true });
    fs.writeFileSync(legacyPdf, Buffer.from('PDF'));
    const folderMigrated = String(
      await handlers.get('portal:open-client-folder')!({} as never, { clientId: cid }),
    );
    expect(fs.existsSync(path.join(folderMigrated, '2026', '11-Noviembre', 'pdt.pdf'))).toBe(true);
    expect(fs.existsSync(legacyDir)).toBe(false);
  });
});
