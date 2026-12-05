import https from 'node:https';
import type { PortalsConfigManifest, UserRole } from '@contabcore/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BlindLoginError,
  buildDomProbeScript,
  executeBlindAutoLogin,
  selectTargetFrame,
  waitForPortalDomReady,
  type WebFrameLike,
} from '../../apps/desktop/src/main/security/blind-login-injector';
import { resolveWebmailLaunchConfig } from '../../apps/desktop/src/main/security/webmail-resolver';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { seedInitialCatalogs } from '../../apps/desktop/src/server/db/portal-seed';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { verifyPortalsConfigSignature } from '../../apps/desktop/src/server/portals/default-portals-config';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

async function apiJson(agent: https.Agent, url: string, body?: unknown, t?: string, m = 'POST') {
  const payload = body !== undefined ? JSON.stringify(body) : null;
  const headers: Record<string, string> = {};
  if (payload) {
    headers['content-type'] = 'application/json';
    headers['content-length'] = String(Buffer.byteLength(payload));
  }
  if (t) headers.authorization = `Bearer ${t}`;
  return new Promise<{ status: number; data: Record<string, unknown> }>((resolve, reject) => {
    const req = https.request(url, { method: m, agent, headers }, (res) => {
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

describe('F1-S5 Blind Auto-Login Payload, Ed25519 Manifest, RBAC y Cross-Origin Frames', () => {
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

  async function setupEnv() {
    const ws = createTempWorkspace('f1s5-payload-');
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
    const base = `https://127.0.0.1:${info.port}`;
    const call = (m: string, p: string, b?: unknown, t?: string) =>
      apiJson(agent, `${base}${p}`, b, t, m);

    const pubB64 = Buffer.from(info.serverIdentityPubPem).toString('base64');
    const boot = await call('POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Piura Blind SAC',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'admin', fullName: 'Jefe', password: 'SuperPass#2026', pin: '246810' },
      serverDevice: { deviceId: 'server-pc-01', deviceName: 'PC', publicKeyEd25519: pubB64 },
    });
    expect(boot.status).toBe(201);
    const adminTok = (boot.data.session as { token: string }).token;

    const mkUser = async (
      u: string,
      role: UserRole,
      offlineCachePolicy: 'DIRECTORY_ONLY' | 'DISABLED',
    ) => {
      const cu = await call(
        'POST',
        '/api/v1/users',
        {
          username: u,
          fullName: `User ${u}`,
          role,
          password: 'RolePass#2026!',
          canViewSecretsDirect: false,
          secretScope: 'NONE',
          offlineCachePolicy,
          portfolioScope: role === 'ACCOUNTANT_WORKER' ? 'ASSIGNED_ONLY' : undefined,
        },
        adminTok,
      );
      expect(cu.status).toBe(201);
      const lg = await call('POST', '/api/v1/auth/login', {
        username: u,
        password: 'RolePass#2026!',
        deviceId: 'server-pc-01',
      });
      return { id: String(cu.data.id), token: String(lg.data.token) };
    };
    const worker = await mkUser('worker_a', 'ACCOUNTANT_WORKER', 'DIRECTORY_ONLY');
    const tech = await mkUser('tech_sop', 'TECH_SUPPORT', 'DISABLED');

    const cAssigned = String(
      (
        await call(
          'POST',
          '/api/v1/clients',
          {
            ruc: '20100070970',
            razonSocial: 'ASIGNADA SAC',
            lifecycleStatus: 'ACTIVO',
            regimen: 'RG',
          },
          adminTok,
        )
      ).data.id,
    );
    const cOther = String(
      (
        await call(
          'POST',
          '/api/v1/clients',
          {
            ruc: '20100066603',
            razonSocial: 'AJENA SAC',
            lifecycleStatus: 'ACTIVO',
            regimen: 'RMT',
          },
          adminTok,
        )
      ).data.id,
    );
    await call(
      'POST',
      '/api/v1/clients/assign',
      { clientIds: [cAssigned], userId: worker.id },
      adminTok,
    );
    for (const [portalCode, label, usernamePlain, plaintextSecret] of [
      ['SUNAT_SOL', 'SOL', 'USER_SOL_1', 'SolClaveSecreta#99'],
      ['RNP_OSCE', 'RNP', 'USER_RNP', 'RnpPass1'],
      ['SENCICO', 'SEN', 'USER_SEN', 'SenPass1'],
    ] as const) {
      expect(
        (
          await call(
            'POST',
            `/api/v1/vault/client/${cAssigned}/entries`,
            { portalCode, label, usernamePlain, plaintextSecret },
            adminTok,
          )
        ).status,
      ).toBe(201);
    }
    return {
      server,
      info,
      call,
      adminTok,
      workerToken: worker.token,
      techToken: tech.token,
      cAssigned,
      cOther,
    };
  }

  it('verifica firma Ed25519 de los 18 portales, RBAC por cartera, equivalencia dual y bloqueo tras RECHAZADA', async () => {
    const { info, call, adminTok, workerToken, techToken, cAssigned, cOther } = await setupEnv();
    const cfgRes = await call('GET', '/api/v1/portals/config', undefined, workerToken);
    expect(cfgRes.status).toBe(200);
    const manifest = cfgRes.data as unknown as PortalsConfigManifest;
    expect(manifest.portals.length).toBe(18);
    expect(verifyPortalsConfigSignature(manifest, info.serverIdentityPubPem)).toBe(true);
    const tampered = structuredClone(manifest);
    tampered.portals[0]!.launchUrl = 'https://evil-phishing.example.com/steal';
    expect(verifyPortalsConfigSignature(tampered, info.serverIdentityPubPem)).toBe(false);

    const inj = (cid: string, body: unknown, tok = workerToken) =>
      call('POST', `/api/v1/vault/client/${cid}/inject-payload`, body, tok);
    expect((await inj(cOther, { portalCode: 'SUNAT_SOL_BUZON' })).status).toBe(403);
    expect((await inj(cAssigned, { portalCode: 'SUNAT_SOL_BUZON' }, techToken)).status).toBe(403);

    const sunafilPay = await inj(cAssigned, { portalCode: 'EXT_SUNAFIL' });
    expect(sunafilPay.status).toBe(200);
    expect(sunafilPay.data.resolvedVaultCode).toBe('SUNAT_SOL');

    const senPay = await inj(cAssigned, {
      portalCode: 'EXT_RNP_OSCE_SENCICO',
      dualChoice: 'SENCICO',
    });
    expect(senPay.status).toBe(200);
    expect(senPay.data.resolvedVaultCode).toBe('SENCICO');

    const pubPay = await inj(cAssigned, { portalCode: 'PUB_CONSULTA_RUC' });
    expect(pubPay.status).toBe(200);
    expect(pubPay.data).toMatchObject({
      requiresCredentials: false,
      secretPlain: null,
      ruc: '20100070970',
    });

    const solId = String(sunafilPay.data.vaultEntryId);
    expect(
      (
        await call(
          'PATCH',
          `/api/v1/vault/entries/${solId}/health`,
          { healthStatus: 'RECHAZADA', reason: 'Clave invalida' },
          adminTok,
        )
      ).status,
    ).toBe(200);
    expect((await inj(cAssigned, { portalCode: 'SUNAT_SOL_BUZON' })).status).toBe(423);
  });

  it('selecciona iframe cross-origin, zeroiza buffer RAM, pausa en CAPTCHA, soporta SSO y detecta clave rechazada', async () => {
    const { server, info, call, adminTok, workerToken, cAssigned } = await setupEnv();
    const manifest = (await call('GET', '/api/v1/portals/config', undefined, workerToken))
      .data as unknown as PortalsConfigManifest;
    const payRes = await call(
      'POST',
      `/api/v1/vault/client/${cAssigned}/inject-payload`,
      { portalCode: 'SUNAT_SOL_BUZON' },
      workerToken,
    );
    const vaultId = String(payRes.data.vaultEntryId);
    const execScripts: string[] = [];
    const mainFrame: WebFrameLike & { framesInSubtree: WebFrameLike[] } = {
      url: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm',
      executeJavaScript: async () => ({ isLoggedIn: false, captchaSel: null, errorText: null }),
      framesInSubtree: [],
    };
    const childFrame: WebFrameLike = {
      url: 'https://api-seguridad.sunat.gob.pe/oauth2/login',
      executeJavaScript: async (c: string) => {
        execScripts.push(c);
        return c.includes('captchaSel')
          ? { isLoggedIn: false, captchaSel: '#txtCodigoCaptcha', errorText: null }
          : true;
      },
    };
    mainFrame.framesInSubtree = [mainFrame, childFrame];
    expect(selectTargetFrame(mainFrame.framesInSubtree, manifest.portals[0]!.frameTarget)).toBe(
      childFrame,
    );

    const basePayload = {
      clientId: cAssigned,
      ruc: '20100070970',
      portalCode: 'SUNAT_SOL_BUZON' as const,
      vaultEntryId: vaultId,
      usernamePlain: 'USER_SOL_1',
    };
    const pubPem = info.serverIdentityPubPem;
    await expect(
      executeBlindAutoLogin({
        viewId: 'v1',
        webContents: { mainFrame },
        manifest: { ...manifest, signatureEd25519: 'bad' },
        serverIdentityPubPem: pubPem,
        payload: { ...basePayload, secretBuffer: Buffer.from('x') },
      }),
    ).rejects.toBeInstanceOf(BlindLoginError);

    const secretBuf = Buffer.from(String(payRes.data.secretPlain), 'utf8');
    const captchaRes = await executeBlindAutoLogin({
      viewId: 'v1',
      webContents: { mainFrame },
      manifest,
      serverIdentityPubPem: pubPem,
      payload: { ...basePayload, secretBuffer: secretBuf },
    });
    expect(captchaRes.status).toBe('CAPTCHA_REQUIRED');
    expect(secretBuf.every((b) => b === 0)).toBe(true);
    expect(
      execScripts.some(
        (s) => s.includes('HTMLInputElement?.prototype') && s.includes('data-cc-blind-pw'),
      ),
    ).toBe(true);
    expect(execScripts.some((s) => s.includes('#btnAceptar'))).toBe(false);
    expect(JSON.stringify(captchaRes)).not.toContain('SolClaveSecreta#99');

    const ssoRes = await executeBlindAutoLogin({
      viewId: 'v-sso',
      webContents: {
        mainFrame: {
          url: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm',
          executeJavaScript: async (c) =>
            c.includes('isLoggedIn')
              ? { isLoggedIn: true, captchaSel: null, errorText: null }
              : true,
          framesInSubtree: [],
        },
      },
      manifest,
      serverIdentityPubPem: pubPem,
      payload: {
        ...basePayload,
        portalCode: 'SUNAT_NP_SIRE',
        secretBuffer: Buffer.from('SolClaveSecreta#99'),
      },
    });
    expect(ssoRes.status).toBe('ALREADY_AUTHENTICATED');

    let probeCount = 0;
    const rejectBuf = Buffer.from('SolClaveSecreta#99', 'utf8');
    const rejFrame: WebFrameLike = {
      url: 'https://api-seguridad.sunat.gob.pe/oauth2/login',
      executeJavaScript: async (c: string) =>
        c.includes('captchaSel') && ++probeCount >= 3
          ? { isLoggedIn: false, captchaSel: null, errorText: 'Clave invalida' }
          : c.includes('captchaSel')
            ? { isLoggedIn: false, captchaSel: null, errorText: null }
            : true,
    };
    const rejRes = await executeBlindAutoLogin({
      viewId: 'v2',
      webContents: { mainFrame: rejFrame },
      manifest,
      serverIdentityPubPem: pubPem,
      payload: { ...basePayload, secretBuffer: rejectBuf },
      onHealthUpdate: async (healthStatus, reason) => {
        await call(
          'PATCH',
          `/api/v1/vault/entries/${vaultId}/health`,
          { healthStatus, reason: reason ?? undefined },
          adminTok,
        );
      },
    });
    expect(rejRes.status).toBe('CREDENTIALS_REJECTED');
    expect(rejectBuf.every((b) => b === 0)).toBe(true);
    expect(JSON.stringify(rejRes)).not.toContain('SolClaveSecreta#99');
    expect(
      (
        server.db.prepare('SELECT health_status FROM vault_entries WHERE id = ?').get(vaultId) as {
          health_status: string;
        }
      ).health_status,
    ).toBe('RECHAZADA');

    const portal17 = manifest.portals.find((p) => p.portalCode === 'EXT_EMAIL_CLIENTE')!;
    const msMail = resolveWebmailLaunchConfig('contabilidad@hotmail.com', portal17);
    expect(msMail.provider).toBe('MICROSOFT');
    expect(msMail.launchUrl).toBe('https://outlook.live.com/owa/?nlp=1');
    const gmailMail = resolveWebmailLaunchConfig('cliente@gmail.com', portal17);
    expect(gmailMail.provider).toBe('GMAIL');
    expect(gmailMail.launchUrl).toContain('accounts.google.com/ServiceLogin');
    const corpMail = resolveWebmailLaunchConfig('gerencia@estudio.pe', portal17);
    expect(corpMail.provider).toBe('CORPORATE');
    expect(corpMail.launchUrl).toBe('https://webmail.estudio.pe/');

    const healthSpy = vi.fn();
    const rucScripts: string[] = [];
    const rucRes = await executeBlindAutoLogin({
      viewId: 'v-ruc-18',
      webContents: {
        mainFrame: {
          url: 'https://e-consultaruc.sunat.gob.pe/cl-ti-itmrconsruc/FrameCriterioBusquedaWeb.jsp',
          executeJavaScript: async (code) => {
            rucScripts.push(code);
            return code.includes('captchaSel')
              ? { isLoggedIn: false, captchaSel: '#btnAceptar', errorText: null }
              : true;
          },
        },
      },
      manifest,
      serverIdentityPubPem: pubPem,
      isPublicLookup: true,
      payload: {
        clientId: cAssigned,
        ruc: '20100070970',
        portalCode: 'PUB_CONSULTA_RUC',
        vaultEntryId: null,
        usernamePlain: null,
        secretBuffer: null,
      },
      onHealthUpdate: healthSpy,
    });
    expect(rucRes.status).toBe('CAPTCHA_REQUIRED');
    expect(rucScripts.some((s) => s.includes('20100070970'))).toBe(true);
    expect(healthSpy).not.toHaveBeenCalled();

    const probeCode = buildDomProbeScript({
      captchaSelectors: [],
      errorSelectors: ['.alert-danger'],
      successUrlContains: [],
      successDomSelectors: [],
    });
    expect(probeCode).toContain('aria-hidden');
    expect(probeCode).toContain('rejRx');
  });

  it('migra portales 2026.12.02.1 -> 2026.12.05.1 con URLs OAuth2, soporta SUNAT_DNI, waitForPortalDomReady y evita falso OK', async () => {
    const { server, info, call, workerToken, cAssigned } = await setupEnv();
    server.db
      .prepare(
        "UPDATE portal_definitions SET launch_url = 'https://api-seguridad.sunat.gob.pe/v1/clientessol/x/oauth2/loginMenuSol', config_version = '2026.12.02.1' WHERE portal_code = 'SUNAT_SOL_BUZON'",
      )
      .run();
    seedInitialCatalogs(server.db);

    const cfgRes = await call('GET', '/api/v1/portals/config', undefined, workerToken);
    expect(cfgRes.status).toBe(200);
    const manifest = cfgRes.data as unknown as PortalsConfigManifest;
    expect(verifyPortalsConfigSignature(manifest, info.serverIdentityPubPem)).toBe(true);
    const rowVer = server.db
      .prepare(
        "SELECT config_version, launch_url FROM portal_definitions WHERE portal_code = 'SUNAT_SOL_BUZON'",
      )
      .get() as { config_version: string; launch_url: string };
    expect(rowVer.config_version).toBe('2026.12.05.1');
    expect(rowVer.launch_url).toBe(
      'https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm?pestana=*&agrupa=*',
    );

    const byCode = new Map(manifest.portals.map((p) => [p.portalCode, p]));
    expect(byCode.get('SUNAT_SOL_BUZON')?.allowedDomains).toContain('*.sunat.gob.pe');
    expect(byCode.get('SUNAT_NP_DECLARA_FACIL')?.launchUrl).toBe(
      'https://e-renta.sunat.gob.pe/loader/recaudaciontributaria/declaracionpago/formularios',
    );
    expect(byCode.get('SUNAT_NP_RENTA_ANUAL')?.launchUrl).toBe('https://renta.sunat.gob.pe/');

    const dniScripts: string[] = [];
    const dniBuf = Buffer.from('ClaveDni4ta#1', 'utf8');
    const dniRes = await executeBlindAutoLogin({
      viewId: 'v-dni',
      webContents: {
        mainFrame: {
          url: 'https://api-seguridad.sunat.gob.pe/oauth2/loginMenuSol?originalUrl=x',
          executeJavaScript: async (c) => {
            dniScripts.push(c);
            return c.includes('captchaSel')
              ? { isLoggedIn: false, captchaSel: null, errorText: null }
              : true;
          },
        },
      },
      manifest,
      serverIdentityPubPem: info.serverIdentityPubPem,
      payload: {
        clientId: cAssigned,
        ruc: '10401234561',
        dniTitular: '40123456',
        portalCode: 'SUNAT_SOL_BUZON',
        resolvedVaultCode: 'SUNAT_DNI',
        vaultEntryId: 've-dni',
        usernamePlain: null,
        secretBuffer: dniBuf,
      },
    });
    expect(dniRes.status).toBe('AUTHENTICATED');
    expect(dniBuf.every((b) => b === 0)).toBe(true);
    expect(dniScripts.some((s) => s.includes('#btnPorDni'))).toBe(true);
    expect(dniScripts.some((s) => s.includes('40123456'))).toBe(true);
    expect(dniScripts.some((s) => s.includes('#txtRuc'))).toBe(false);

    const healthSpy = vi.fn();
    const blankRes = await executeBlindAutoLogin({
      viewId: 'v-blank',
      webContents: {
        mainFrame: {
          url: 'https://api-seguridad.sunat.gob.pe/',
          executeJavaScript: async (c) =>
            c.includes('captchaSel')
              ? { isLoggedIn: false, captchaSel: null, errorText: null }
              : false,
        },
      },
      manifest,
      serverIdentityPubPem: info.serverIdentityPubPem,
      onHealthUpdate: healthSpy,
      payload: {
        clientId: cAssigned,
        ruc: '10038885010',
        portalCode: 'SUNAT_SOL_BUZON',
        vaultEntryId: 've-sol',
        usernamePlain: 'USER',
        secretBuffer: Buffer.from('Secret#1'),
      },
    });
    expect(blankRes.status).toBe('FAILED');
    expect(blankRes.code).toBe('LOGIN_FORM_NOT_FOUND');
    expect(healthSpy).not.toHaveBeenCalled();

    let ticks = 0;
    const ready = await waitForPortalDomReady(
      {
        mainFrame: {
          url: 'https://api-seguridad.sunat.gob.pe/oauth2/loginMenuSol?state=1',
          executeJavaScript: async () => ++ticks >= 2,
          framesInSubtree: [],
        },
      },
      byCode.get('SUNAT_SOL_BUZON')!,
      { pollIntervalMs: 5, timeoutMs: 200 },
    );
    expect(ready).toBe(true);
    expect(ticks).toBe(2);
  });
});
