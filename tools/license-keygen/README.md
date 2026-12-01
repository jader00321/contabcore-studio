# ContabCore Studio - Utilidad Offline de Licenciamiento (`tools/license-keygen`)

Herramienta aislada de administracion del proveedor para generar llaves maestras `Ed25519` cifradas en reposo y emitir archivos de licencia `.lic` verificables sin servidor en la nube (`$0/mes`).

## Reglas de Seguridad y Aislamiento

- Esta carpeta queda excluida de todos los instaladores por `electron-builder.yml` (`!tools/**`) y auditada por `dependency-cruiser` para impedir importaciones desde `apps/` o `packages/`.
- Nunca guarde `vendor-private.enc.json`, archivos `.lic`, archivos `.pem` ni `issuer-ledger.jsonl` dentro del repositorio Git. Conserve la llave privada cifrada unicamente en su medio maestro cifrado fuera del proyecto.
- La llave privada PKCS#8 se protege con `scrypt` (`N=32768`, `r=8`, `p=1`) y `AES-256-GCM` autenticado. El dominio de firma `.lic` usa prefijo fijo `CONTABCORE-LIC-V1\n` sobre JSON canonico ordenado lexicograficamente.

## Subcomandos CLI

### 1. Generar par maestro `Ed25519` cifrado (`init-keypair`)

```powershell
npx tsx tools/license-keygen/index.ts init-keypair `
  --out C:\ContabCore_MasterKeys `
  --passphrase "MiFraseMaestraRobusta2026!"
```

Salida en `--out`:
- `vendor-private.enc.json`: sobre cifrado `scrypt + AES-256-GCM` sin texto plano PEM.
- `vendor-public.pem`: clave publica SPKI para embeber en builds comerciales.

### 2. Emitir licencia comercial o Fundador (`issue`)

```powershell
npx tsx tools/license-keygen/index.ts issue `
  --key C:\ContabCore_MasterKeys\vendor-private.enc.json `
  --passphrase "MiFraseMaestraRobusta2026!" `
  --out-dir C:\ContabCore_MasterKeys\issued `
  --plan FUNDADOR `
  --billing PERPETUAL `
  --studio-name "Estudio Contable Piloto Piura" `
  --studio-ruc 20100070970
```

Planes soportados: `TRIAL`, `INICIAL`, `ESTUDIO_PRO`, `CORPORATIVA`, `FUNDADOR`.
Ciclos soportados: `TRIAL`, `MONTHLY`, `ANNUAL`, `PERPETUAL` (`expiresAt: null`).
Vinculacion de hardware: `--hw-mode OPTIONAL` o `--hw-mode SOFT_BIND --hw-fingerprint <sha256>`.
Cada emision registra una linea auditable en `issuer-ledger.jsonl`.

### 3. Verificar firma y esquema `.lic` (`verify`)

```powershell
npx tsx tools/license-keygen/index.ts verify `
  --lic C:\ContabCore_MasterKeys\issued\<licenseId>.lic `
  --pub C:\ContabCore_MasterKeys\vendor-public.pem
```
