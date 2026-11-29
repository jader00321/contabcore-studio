# 04. Motor Multi-Portal (`WebContentsView`) e Importador Universal de Excel (`ExcelJS`) — ContabCore Studio

## 1. Metadatos del Documento y Trazabilidad

| Campo | Valor de Especificación |
| :--- | :--- |
| **Proyecto** | **ContabCore Studio** — Plataforma de Escritorio Empresarial Local-First para Estudios Contables Peruanos |
| **Código de Documento** | `DOC-04` (`04_MOTOR_MULTIPORTAL_E_IMPORTADOR_EXCEL.md`) |
| **Versión** | `v1.0` |
| **Fecha de Emisión** | `2026-11-28` |
| **Estado** | Línea Base Aprobada de Automatización Multi-Portal e Ingesta Universal Excel |
| **Documento Base 1 (SOLO LECTURA)** | `DOC-01 v1.1` (`01_VISION_Y_REQUERIMIENTOS_PRODUCTO.md`) — `SHA-256`: `8826EFBAEF78C89F9017F200E0D18A8A423605D7F4F07C3E407973F5EED5991A` |
| **Documento Base 2 (SOLO LECTURA)** | `DOC-02 v1.0` (`02_ARQUITECTURA_SISTEMA_Y_RED.md`) — `SHA-256`: `8B262D013F509586F9914A50858E1F60DE3A08C44B66A135315D774A7244A290` |
| **Documento Base 3 (SOLO LECTURA)** | `DOC-03 v1.0` (`03_MODELO_DATOS_Y_SEGURIDAD.md`) — `SHA-256`: `702FE353142D4C3D4F4924AAE51A0B4A84D47969F7D8E6D3B8FE3666AD1F90C9` |
| **Estándar de Archivo** | Codificación `UTF-8` sin BOM (`HAS_UTF8_BOM = false`), saltos de línea `LF` (`\n`), cero marcadores incompletos |

### Control de Versiones

| Versión | Fecha | Autoría | Descripción del Cambio |
| :--- | :--- | :--- | :--- |
| `v1.0` | `2026-11-28` | Arquitectura Electron `WebContentsView` e Ingesta `ExcelJS` | Especificación técnica ejecutable del navegador embebido aislado para los 18 portales SUNAT/externos, esquema completo `portals.config.json`, flujo `Blind Auto-Login`, organizador determinístico `will-download` y pipeline universal en 4 pasos de `ExcelJS` con saneamiento de los 7 defectos forenses y consola de duplicados. |

### Trazabilidad Técnica `1:1` con `DOC-01 v1.1`, `DOC-02 v1.0` y `DOC-03 v1.0`

| Capacidad del Motor | Requerimientos (`DOC-01 v1.1`) | Tablas y Contratos (`DOC-02` / `DOC-03`) | Sección en `DOC-04` |
| :--- | :--- | :--- | :---: |
| **Particiones Aisladas, Iframes y Popups** | `RF-16`, `RF-19`, `RNF-03`, `RN-11` | `WebContentsView` + `persist:ruc_<RUC>`, `preload-portal.ts`, `portal:launch-blind` | `2` |
| **Catálogo 18 Portales y `SUNAT_DNI`** | `RF-11`, `RF-15`, `RF-19` | `portal_definitions.credential_kind` ↔ `vault_entries.portal_code` | `3` |
| **Manifiesto en Caliente y Selectores** | `RF-20`, `RSK-01` | `portals.config.json`, `GET/PUT /api/v1/portals/config`, `portals:config_updated` | `4` |
| **Acceso Ciego, CAPTCHA y Salud de Clave** | `RF-16`, `RF-17`, `RF-20`, `RNF-02`, `RN-05` | `POST /api/v1/vault/client/:id/inject-payload`, `vault_entries.health_status`, `findings` | `5` |
| **Organizador Automático de Descargas** | `RF-21`, `RF-22`, `RF-34`, `RN-10` | `will-download`, `packages/shared/utils/path-sanitizer.ts`, `client_downloads` | `6` |
| **Importador Universal (`ExcelJS`) y Consola Duplicados** | `RF-23` a `RF-29`, `RN-07`, `RN-08`, `RN-18` | `ExcelJS`, `clients`, `client_notes`, `client_tags`, `custom_field_defs`, `import_templates`, `import_batches` | `7`, `8`, `9`, `10` |

---

## 2. Arquitectura del Navegador Embebido Multi-Sesión (`WebContentsView`)

### 2.1 Particiones Aisladas por Contribuyente y Flujo SSO Intra-Empresa

Cada contribuyente opera sobre una instancia dedicada de `Electron.Session` creada mediante `session.fromPartition(partitionId)`:

1. **Regla de Nomenclatura de Partición (`RN-11`):**
   - Contribuyentes con RUC validado: `persist:ruc_<RUC>` (ejemplo sintético: `persist:ruc_20000000001`).
   - Contribuyentes `EN_TRAMITE` sin RUC asignado todavía: `persist:client_<clientId>` (al asignarse el RUC oficial posteriormente, la sesión temporal se limpia y transiciona a `persist:ruc_<RUC>`).
2. **Aislamiento Entre Empresas + Reutilización SSO Intra-Empresa:**
   - Dos empresas distintas jamás comparten almacenamiento `Cookies`, `LocalStorage`, `SessionStorage`, `IndexedDB` ni caché HTTP, permitiendo mantener abiertas de `4` a `8` pestañas de diferentes RUCs simultáneamente sin expulsiones cruzadas en SUNAT.
   - Dentro de una **misma empresa (`persist:ruc_<RUC>`)**, todos los portales SUNAT SOL (`01–06`), SUNAT Nueva Plataforma (`07–11`) y Pasarela SUNAFIL (`15`) comparten esa partición específica. Si el contador ya inició sesión en `Buzón Electrónico` para el RUC `20000000001` y luego abre `SIRE` o `Declara Fácil` para ese mismo RUC, el motor detecta la sesión SSO vigente (`api-seguridad.sunat.gob.pe` / `successIndicator`) y navega directamente sin re-autenticación innecesaria.
3. **Configuración de Seguridad por Defecto en cada `WebContentsView`:**
   - `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity: true`, `devTools: false` (habilitable únicamente fuera de modo Acceso Ciego para depuración técnica en entorno de desarrollo, nunca en sesiones de `ACCOUNTANT_WORKER`), `spellcheck: false`, `disableDialogs: false` (para alertas legítimas de SUNAT).
   - Bloqueo en `webContents.session.setPermissionRequestHandler` de permisos innecesarios (cámara, micrófono, geolocalización, notificaciones web no autorizadas), permitiendo únicamente descarga controlada de archivos y portapapeles restringido según rol.

### 2.2 Gestión de Memoria Multi-Pestaña (`4` a `8+` Empresas en Paralelo)

Para evitar saturación de RAM en estaciones de oficina de `8 GB` a `16 GB` cuando un contador opera múltiples RUCs simultáneamente:

| Umbral de Pestañas Abiertas | Política de Memoria Aplicada por `WindowManager` (`Main Process`) | Impacto en Sesión Activa |
| :---: | :--- | :--- |
| **`1` a `6` pestañas** | Todas las instancias `WebContentsView` permanecen activas en memoria para cambio instantáneo (`< 50 ms`). | Cero recarga al alternar pestañas. |
| **`7` a `8` pestañas (Límite suave)** | Al abrir la 7.ª u 8.ª pestaña, las vistas inactivas por más de `10 minutos` pasan a estado **Hibernado**: se destruye la vista visual liberando memoria de renderizado Chromium (`~150–250 MB` por pestaña), conservando su URL actual y cookies en la partición `persist:ruc_<RUC>`. | Al volver a hacer clic en la pestaña hibernada, recarga la URL restaurando la sesión SSO desde la partición persistida. |
| **`> 8` pestañas (Tope operativo)** | El sistema notifica al usuario con un aviso no intrusivo sugiriendo cerrar o hibernar pestañas ociosas antes de abrir una nueva, evitando degradación del sistema operativo. | Protege estabilidad de la PC de trabajo. |
| **Cierre de pestaña / fin de turno** | Al cerrar una pestaña individual, ejecuta `ses.clearCache()` (caché estático HTTP) preservando cookies hasta el cierre de jornada, o ejecuta `ses.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb'] })` al cerrar sesión en ContabCore Studio según política configurada por `studio_settings`. | Garantiza limpieza higiénica entre turnos y cero acumulación de archivos temporales. |

### 2.3 Manejo de Iframes Anidados de SUNAT y Ventanas Emergentes (`setWindowOpenHandler`)

1. **Soporte Nativo de Iframes Cross-Origin (`framesInSubtree`):**
   - SUNAT SOL (`e-menu.sunat.gob.pe` y `ww1.sunat.gob.pe`) incrusta tanto el formulario de login como los módulos internos (`Buzón`, `Ficha RUC`, `SEE-SOL`) dentro de elementos `<iframe>` (por ejemplo `iframe#iframeApplication` o `iframePrincipal`) con subdominios distintos al marco padre.
   - En Electron `Main Process`, la inyección **nunca** asume acceso síncrono desde el script del documento padre hacia `iframe.contentDocument` (que fallaría por *Same-Origin Policy* en subdominios distintos). En su lugar, el orquestador recorre `webContents.mainFrame.framesInSubtree`, ubica el `WebFrameMain` cuya URL o selector coincide con `frameTarget` declarado en `portals.config.json`, y ejecuta la inyección directamente dentro de ese sub-frame privilegiado (`targetFrame.executeJavaScript(injectionScript)`).
2. **Ventanas Emergentes (`setWindowOpenHandler`):**
   - Cuando SUNAT, AFPnet o Banco de la Nación invocan `window.open(targetUrl)` para mostrar una constancia PDF, boleta de pago o sub-aplicativo:
     - `webContents.setWindowOpenHandler(({ url }) => handlerPolicy)` valida que el destino pertenezca a dominios permitidos (`*.sunat.gob.pe`, `*.sunafil.gob.pe`, `*.afpnet.com.pe`, `*.onp.gob.pe`, `*.bn.com.pe`, `*.osce.gob.pe`, `*.sencico.gob.pe`, webmail configurado o `blob:`/`about:blank` de descarga).
     - En lugar de abrir Google Chrome o crear una ventana huérfana sin controles, devuelve `{ action: 'allow', overrideBrowserWindowOptions: { webPreferences: { partition, preload: preloadPortalPath, sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false } } }` o la redirige como **sub-pestaña modal dentro de ContabCore Studio heredando exactamente la misma `partition`**.
     - De ese modo, el interceptor `will-download` registrado sobre la `session` de la partición captura también cualquier archivo descargado desde la ventana emergente.

---

## 3. Catálogo Completo de los 18 Portales y Equivalencia Canónica de Bóveda

### 3.1 Mapa de Equivalencia `portal_definitions.credential_kind` ↔ `vault_entries.portal_code`

En `DOC-03`, `portal_definitions` registra los **18 accesos directos funcionales**, mientras `vault_entries` agrupa las credenciales únicas por contribuyente para evitar duplicar la Clave SOL 11 veces por empresa:

| `portal_definitions.credential_kind` | `vault_entries.portal_code` | Regla de Resolución en Tiempo de Lanzamiento |
| :--- | :--- | :--- |
| `SOL` | `SUNAT_SOL` | Lee la entrada `SUNAT_SOL` del cliente (`RUC + Usuario SOL + Clave SOL`). |
| `DNI_CLAVE` | `SUNAT_DNI` | Lee la entrada secundaria `SUNAT_DNI` (`DNI 8 dígitos + Clave`) presente en 43 registros. |
| `AFPNET` | `AFPNET` | Lee `AFPNET` (`Usuario AFPnet + Clave AFPnet`). |
| `ONP` | `ONP` | Lee `ONP` (`DNI/Documento + Clave Virtual ONP`); si no existe entrada `ONP` específica, ofrece usar `clients.dni_titular` + nota de orientación. |
| `DETRACCIONES_BN` | `DETRACCIONES_BN` | Lee `DETRACCIONES_BN` (`Cuenta/Usuario + Clave BN`). |
| `SUNAFIL` | `SUNAFIL` (primario) o `SUNAT_SOL` (fallback SSO) | Si el cliente tiene credencial propia `SUNAFIL`, usa esa entrada; en interoperabilidad estándar peruana, inicia sesión mediante `SUNAT_SOL` en la pasarela Casilla Electrónica SUNAFIL. |
| `RNP_OSCE` | `RNP_OSCE` | Lee `RNP_OSCE` (`RUC + Clave RNP/OSCE`). |
| `SENCICO` | `SENCICO` | Lee `SENCICO` (`Usuario/RUC + Clave SENCICO`). |
| `EMAIL_CLIENTE` | `EMAIL_CLIENTE` | Lee `EMAIL_CLIENTE` (`Correo electrónico + Clave de correo`). |
| `PUBLIC_RUC` | Sin entrada obligatoria en `vault_entries` | No requiere contraseña; inyecta `clients.ruc` desde `clients` directamente. |
| `CUSTOM` | `CUSTOM` | Credenciales adicionales definidas por otros estudios contables. |

### 3.2 Catálogo Completo de los 18 Accesos Directos Planificados

| # | `portal_code` (`portal_definitions`) | Categoría | Nombre Oficial en UI | Flujo de Entrada y Navegación | Credencial Primaria (`vault_entries`) | Credencial Alternativa / Soporte |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **01** | `SUNAT_SOL_BUZON` | `SUNAT_SOL` | **Buzón Electrónico** | Login SSO `api-seguridad.sunat.gob.pe` → menú SOL / acceso directo Buzón Electrónico (`iframeApplication`). | `SUNAT_SOL` | `SUNAT_DNI` (persona natural con DNI) |
| **02** | `SUNAT_SOL_FICHA_RUC` | `SUNAT_SOL` | **Ficha RUC** | Login SSO SUNAT SOL → ruta menú Mi RUC y Otros Registros → Ficha RUC (descarga PDF). | `SUNAT_SOL` | `SUNAT_DNI` |
| **03** | `SUNAT_SOL_SEE` | `SUNAT_SOL` | **SEE-SOL (Facturas / Boletas / RHE / GRE)** | Login SSO SUNAT SOL → selector sub-opción (`Factura/Boleta`, `RHE`, `GRE`); para RHE 4ta puede priorizar `SUNAT_DNI`. | `SUNAT_SOL` | `SUNAT_DNI` (43 registros `DNI + Clave`) |
| **04** | `SUNAT_SOL_DEUDA_FRACC` | `SUNAT_SOL` | **Consulta de Deuda / Valores / Fraccionamientos** | Login SSO SUNAT SOL → menú Revisión de Deudas, Valores Coactivos y Estado de Fraccionamiento (`FRACC`). | `SUNAT_SOL` | `SUNAT_DNI` |
| **05** | `SUNAT_SOL_T_REGISTRO` | `SUNAT_SOL` | **T-Registro** | Login SSO SUNAT SOL → menú Mi RUC → T-Registro (alta/baja trabajadores y derechohabientes). | `SUNAT_SOL` | No aplica |
| **06** | `SUNAT_SOL_RUC_TRAMITES` | `SUNAT_SOL` | **Suspensión / Reactivación / Modificación RUC** | Login SSO SUNAT SOL → menú Mis Trámites y Consultas → Suspensión Temporal, Reactivación o Modificación de Datos RUC. | `SUNAT_SOL` | `SUNAT_DNI` |
| **07** | `SUNAT_NP_DECLARA_FACIL` | `SUNAT_NUEVA_PLATAFORMA` | **Declara Fácil (PDT 621 + NPS)** | Acceso Nueva Plataforma `e-renta.sunat.gob.pe` / Mis Declaraciones y Pagos (PDT 621 IGV-Renta y generación de NPS). | `SUNAT_SOL` | No aplica |
| **08** | `SUNAT_NP_SIRE` | `SUNAT_NUEVA_PLATAFORMA` | **SIRE (RVIE / RCE)** | Acceso Nueva Plataforma / Portal SIRE (`api-sire.sunat.gob.pe` / módulo RVIE y RCE); resalta badge en clientes `sire_afecto = 1`. | `SUNAT_SOL` | No aplica |
| **09** | `SUNAT_NP_RENTA_ANUAL` | `SUNAT_NUEVA_PLATAFORMA` | **Renta Anual (Form. 710 / 709)** | Acceso Plataforma Renta Anual (`renta.sunat.gob.pe`): Formulario 710 Empresas (`RMT`/`RG`) y Formulario 709 Personas Naturales (`4TA`/`1RA`). | `SUNAT_SOL` | `SUNAT_DNI` (habitual en Form. 709) |
| **10** | `SUNAT_NP_PLAME` | `SUNAT_NUEVA_PLATAFORMA` | **PLAME (PDT 601)** | Acceso Nueva Plataforma / módulo PLAME (PDT 601 y constancias R01-R15) para `PLAME`, `PLAME_AFP` y `PLAME_RXH`. | `SUNAT_SOL` | No aplica |
| **11** | `SUNAT_NP_LIBERACION_DETRAC` | `SUNAT_NUEVA_PLATAFORMA` | **Liberación de Fondos de Detracciones** | Login SSO SUNAT SOL / Nueva Plataforma → Solicitud de Libre Disposición de Fondos de Detracciones (Form. 1697). | `SUNAT_SOL` | No aplica |
| **12** | `EXT_AFPNET` | `EXTERNO` | **AFPnet** | Navegación directa a `afpnet.com.pe` → inyección de usuario y clave AFPnet (~60 clientes). | `AFPNET` | No aplica |
| **13** | `EXT_ONP` | `EXTERNO` | **Clave ONP** | Navegación a portal Tu Zona Segura ONP (`onpvirtual.pe`) → ingreso por tipo documento (`DNI`) y Clave Virtual ONP (8 registros). | `ONP` | `SUNAT_DNI` / `dni_titular` |
| **14** | `EXT_BN_DETRACCIONES` | `EXTERNO` | **Banco de la Nación Detracciones** | Navegación a portal SPOT / Banco de la Nación (`bn.com.pe`) → cuenta de detracciones/usuario + clave (~94 clientes). | `DETRACCIONES_BN` | No aplica |
| **15** | `EXT_SUNAFIL` | `EXTERNO` | **Casilla Electrónica SUNAFIL** | Navegación a Casilla Electrónica SUNAFIL (`casillaelectronica.sunafil.gob.pe`) → botón de ingreso con Clave SOL (SSO SUNAT) o credencial específica. | `SUNAT_SOL` (SSO) | `SUNAFIL` (credencial dedicada si existe) |
| **16** | `EXT_RNP_OSCE_SENCICO` | `EXTERNO` | **RNP / OSCE y SENCICO** | Lanzador con **selector dual integrado** en la cabecera de la vista: pestaña `RNP / OSCE` (9 registros, portal `rnp.gob.pe`) o pestaña `SENCICO` (portal de aportes/declaraciones `sencico.gob.pe`). | `RNP_OSCE` o `SENCICO` según selector | Cambio instantáneo dentro de la misma ficha |
| **17** | `EXT_EMAIL_CLIENTE` | `EXTERNO` | **Correo Electrónico del Cliente (Webmail)** | Detecta dominio del correo (`gmail.com`, `outlook.com`, `hotmail.com`, webmail corporativo/cPanel configurable) y abre interfaz de acceso con el correo y clave guardados (76 correos / 16 claves). | `EMAIL_CLIENTE` | En modo ciego inyecta clave si el dominio está en plantilla |
| **18** | `PUB_CONSULTA_RUC` | `CONSULTA_PUBLICA` | **Consulta RUC Pública SUNAT** | Navega a `e-consultaruc.sunat.gob.pe`, rellena el número de RUC (`clients.ruc`) y enfoca el botón/CAPTCHA de consulta sin requerir contraseña. | Sin credencial (`PUBLIC_RUC`) | Usa `clients.ruc` |

---

## 4. Esquema de `portals.config.json` y Actualización en Caliente

### 4.1 Contrato Estructural y Política de Resiliencia ante Cambios DOM (`RSK-01`)

El manifiesto `portals.config.json` desacopla la lógica de selectores HTML respecto al código compilado de Electron. Su estructura se valida con Zod tanto en la PC Principal antes de publicar como en cada PC Cliente tras recibir la notificación Socket.IO `portals:config_updated`:

- **`schemaVersion`:** Entero de versión del formato (`1`).
- **`configVersion`:** Versión semántica de contenido (ejemplo: `2026.11.28.1`).
- **`issuedAt` y `signatureEd25519`:** Firma criptográfica de integridad generada por la llave privada `serverIdentityPriv` de la PC Principal (o por el canal oficial de actualizaciones del producto), impidiendo que un tercero inyecte URLs maliciosas de phishing modificando el JSON en disco.
- **Lista ordenada de `selectors`:** Cada campo (`ruc`, `username`, `password`, `submit`, `captchaInput`, `errorBanner`, `successIndicator`) acepta un arreglo ordenado de selectores CSS (`string[]`). El motor prueba el primer selector visible y habilitado; si SUNAT cambia un `id`, recurre automáticamente al segundo o tercer selector de respaldo.
- **`frameTarget`:** Expresión opcional (`main` o coincidencia parcial de URL/id de `<iframe>`) para que `Main Process` localice el `WebFrameMain` correcto dentro de `framesInSubtree`.

### 4.2 Manifiesto JSON Completo de Ejemplo (3 Portales Representativos)

```json
{
  "schemaVersion": 1,
  "configVersion": "2026.11.28.1",
  "issuedAt": "2026-11-28T18:00:00.000Z",
  "signatureEd25519": "BASE64_ED25519_SIGNATURE_OVER_CANONICAL_PORTALS_ARRAY",
  "portals": [
    {
      "portalCode": "SUNAT_SOL_BUZON",
      "displayName": "SUNAT SOL - Buzon Electronico",
      "category": "SUNAT_SOL",
      "credentialKind": "SOL",
      "vaultCode": "SUNAT_SOL",
      "alternativeVaultCode": "SUNAT_DNI",
      "launchUrl": "https://api-seguridad.sunat.gob.pe/v1/clientessol/4f3b88b3-d9d6-402a-b85d-6a0bc85774e2/oauth2/loginMenuSol",
      "allowedDomains": [
        "api-seguridad.sunat.gob.pe",
        "e-menu.sunat.gob.pe",
        "ww1.sunat.gob.pe",
        "ww3.sunat.gob.pe"
      ],
      "frameTarget": {
        "mode": "ANY_MATCHING_FRAME",
        "urlContains": [
          "api-seguridad.sunat.gob.pe",
          "e-menu.sunat.gob.pe"
        ]
      },
      "authMode": "RUC_USER_PASS",
      "loginSteps": [
        {
          "action": "CLICK_IF_PRESENT",
          "selectors": [
            "#btnPorRuc",
            "button[data-mode='ruc']"
          ]
        },
        {
          "action": "FILL_FIELD",
          "field": "ruc",
          "selectors": [
            "#txtRuc",
            "input[name='txtRuc']",
            "input[placeholder*='RUC']"
          ]
        },
        {
          "action": "FILL_FIELD",
          "field": "username",
          "selectors": [
            "#txtUsuario",
            "input[name='txtUsuario']"
          ]
        },
        {
          "action": "FILL_SECRET",
          "field": "password",
          "selectors": [
            "#txtContrasena",
            "input[name='txtContrasena']",
            "input[type='password']"
          ]
        },
        {
          "action": "SUBMIT",
          "selectors": [
            "#btnAceptar",
            "button[type='submit']"
          ]
        }
      ],
      "captchaSelectors": [
        "#txtCodigoCaptcha",
        "img[src*='captcha']"
      ],
      "errorSelectors": [
        ".alert-danger",
        "#spanMensajeError",
        "div[role='alert']"
      ],
      "successIndicator": {
        "urlContains": [
          "e-menu.sunat.gob.pe/cl-ti-itmenu",
          "MenuInternet.htm"
        ],
        "domSelectors": [
          "#divUsuario",
          "#iframeApplication"
        ]
      },
      "postLoginNavigation": {
        "menuClickSequence": [
          "#nivel1_buzon",
          "a[data-menu='buzon-electronico']"
        ]
      }
    },
    {
      "portalCode": "SUNAT_NP_SIRE",
      "displayName": "SUNAT Nueva Plataforma - SIRE (RVIE / RCE)",
      "category": "SUNAT_NUEVA_PLATAFORMA",
      "credentialKind": "SOL",
      "vaultCode": "SUNAT_SOL",
      "alternativeVaultCode": null,
      "launchUrl": "https://api-seguridad.sunat.gob.pe/v1/clientessol/4f3b88b3-d9d6-402a-b85d-6a0bc85774e2/oauth2/loginMenuSol?originalUrl=https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm",
      "allowedDomains": [
        "api-seguridad.sunat.gob.pe",
        "e-menu.sunat.gob.pe",
        "api-sire.sunat.gob.pe",
        "ww1.sunat.gob.pe"
      ],
      "frameTarget": {
        "mode": "ANY_MATCHING_FRAME",
        "urlContains": [
          "api-seguridad.sunat.gob.pe",
          "e-menu.sunat.gob.pe"
        ]
      },
      "authMode": "RUC_USER_PASS",
      "loginSteps": [
        {
          "action": "FILL_FIELD",
          "field": "ruc",
          "selectors": [
            "#txtRuc",
            "input[name='txtRuc']"
          ]
        },
        {
          "action": "FILL_FIELD",
          "field": "username",
          "selectors": [
            "#txtUsuario",
            "input[name='txtUsuario']"
          ]
        },
        {
          "action": "FILL_SECRET",
          "field": "password",
          "selectors": [
            "#txtContrasena",
            "input[type='password']"
          ]
        },
        {
          "action": "SUBMIT",
          "selectors": [
            "#btnAceptar",
            "button[type='submit']"
          ]
        }
      ],
      "captchaSelectors": [
        "#txtCodigoCaptcha"
      ],
      "errorSelectors": [
        ".alert-danger",
        "#spanMensajeError"
      ],
      "successIndicator": {
        "urlContains": [
          "MenuInternet.htm",
          "sire"
        ],
        "domSelectors": [
          "#iframeApplication",
          ".sire-workspace"
        ]
      },
      "postLoginNavigation": {
        "menuClickSequence": [
          "li[data-module='empresas']",
          "a[data-submodule='sire']"
        ]
      }
    },
    {
      "portalCode": "EXT_AFPNET",
      "displayName": "AFPnet - Planilla Electronica AFP",
      "category": "EXTERNO",
      "credentialKind": "AFPNET",
      "vaultCode": "AFPNET",
      "alternativeVaultCode": null,
      "launchUrl": "https://www.afpnet.com.pe/seguridad/login",
      "allowedDomains": [
        "www.afpnet.com.pe",
        "afpnet.com.pe"
      ],
      "frameTarget": {
        "mode": "MAIN_FRAME",
        "urlContains": [
          "afpnet.com.pe"
        ]
      },
      "authMode": "USER_PASS",
      "loginSteps": [
        {
          "action": "FILL_FIELD",
          "field": "username",
          "selectors": [
            "#txtUsuario",
            "input[name='Usuario']",
            "input[formcontrolname='usuario']"
          ]
        },
        {
          "action": "FILL_SECRET",
          "field": "password",
          "selectors": [
            "#txtClave",
            "input[name='Clave']",
            "input[type='password']"
          ]
        },
        {
          "action": "SUBMIT",
          "selectors": [
            "#btnIngresar",
            "button[type='submit']"
          ]
        }
      ],
      "captchaSelectors": [
        "#txtCaptcha",
        "div.g-recaptcha",
        "iframe[src*='recaptcha']"
      ],
      "errorSelectors": [
        ".validation-summary-errors",
        ".alert-error",
        "#lblMensajeError"
      ],
      "successIndicator": {
        "urlContains": [
          "afpnet.com.pe/inicio",
          "afpnet.com.pe/planillas"
        ],
        "domSelectors": [
          "#menuPrincipal",
          ".afpnet-user-header"
        ]
      },
      "postLoginNavigation": {
        "menuClickSequence": []
      }
    }
  ]
}
```

### 4.3 Mecanismo de Firma y Hot-Reload en Caliente

1. Al cargar o actualizar `portals.config.json` en la PC Principal (`PUT /api/v1/portals/config`), el servidor valida el JSON contra el esquema Zod estricto, verifica que todos los `allowedDomains` usen HTTPS válido (salvo loopback de pruebas), incrementa `configVersion`, firma el arreglo canónico `portals` con `serverIdentityPriv` (`Ed25519`), actualiza la tabla `portal_definitions` en SQLite y difunde `portals:config_updated`.
2. Cada PC Cliente verifica `signatureEd25519` usando `serverIdentityPub` antes de sustituir su caché de adaptadores en memoria. Cualquier portal ya abierto sigue operando sin reinicio y el siguiente clic usa instantáneamente la definición actualizada.

---

## 5. Flujo Blindado de `Blind Auto-Login`, CAPTCHA y Salud de Credenciales

### 5.1 Secuencia Completa de Acceso Ciego (`Blind Auto-Login`)

```mermaid
sequenceDiagram
    autonumber
    participant R as Renderer UI (Trabajador Contable)
    participant M as Main Process (Blind Injector)
    participant S as Servidor Embebido (:4820 TLS)
    participant W as WebContentsView (persist:ruc_20000000001)
    participant P as Portal SUNAT / Externo

    R->>M: ipcRenderer.invoke("portal:launch-blind", clientId, portalCode)
    M->>S: POST /api/v1/vault/client/:id/inject-payload (TLS Pinning + Token)
    S->>S: Valida RBAC + client_assignments + presencia anti-colision
    S->>S: Descifra vault_entries (AES-256-GCM + AAD) y registra audit_logs
    S-->>M: Retorna payload cifrado en transito TLS (nunca enviado al Renderer)
    M->>W: Crea/activa WebContentsView (devTools: false, preload-portal.ts)
    W->>P: Carga launchUrl (reutiliza cookies SSO si sesion valida)
    alt Sesion SSO ya activa (successIndicator presente)
        M->>W: Ejecuta postLoginNavigation sin re-inyectar clave
    else Formulario de login detectado
        M->>M: Localiza WebFrameMain objetivo en framesInSubtree
        M->>W: Inyecta RUC/usuario y clave (value descriptor + eventos input/change)
        M->>M: Sobrescribe buffers temporales en RAM (buffer.fill(0))
        alt CAPTCHA detectado (captchaSelectors)
            M-->>R: Muestra barra de asistencia "Complete el CAPTCHA" (sin clave)
        else Sin CAPTCHA
            M->>W: Dispara SUBMIT y monitorea resultado (timeout 10 s)
        end
        alt errorSelectors detecta clave invalida
            M->>S: PATCH health_status = RECHAZADA + crea alerta/hallazgo
            M-->>R: Aviso "Credencial rechazada por portal; reportar a Contador"
        else Login exitoso
            M->>S: Actualiza last_login_at y health_status = OK
            M-->>R: Barra estado "Sesion activa y protegida" + boton Re-inyectar
        end
    end
```

### 5.2 Compatibilidad de Inyección con Frameworks React, Angular y jQuery de SUNAT

Los portales peruanos combinan formularios jQuery clásicos (`SUNAT SOL`), Angular (`AFPnet`, `SIRE`) y React (`Nueva Plataforma`, `SUNAFIL`). Asignar `el.value = valor` directamente falla en componentes controlados porque no dispara actualización de estado interno. El motor `Blind Auto-Login` ejecuta en el frame objetivo la secuencia estándar de React/Angular:

1. Obtiene el descriptor nativo `Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set`.
2. Enfoca el elemento (`el.focus()`), asigna el valor mediante `nativeInputValueSetter.call(el, value)` y despacha eventos reales `{ bubbles: true }` en orden `input`, `change` y `blur`.
3. Mantiene `el.type === 'password'` protegido mediante `MutationObserver` en `preload-portal.ts`: si cualquier script intentase cambiar el atributo `type` a `'text'`, lo revierte instantáneamente a `'password'` y bloquea `copy`/`cut`/`contextmenu`.
4. **Sobrescritura de Memoria:** El argumento temporal pasado al script de inyección y el `Buffer` descifrado en `Main Process` se limpian inmediatamente (`fill(0)`) tras confirmar la escritura en el campo.

### 5.3 Manejo de CAPTCHA, Expiración de Sesión y Salud de Credenciales

1. **Manejo de CAPTCHA:** Si `captchaSelectors` coincide en el DOM tras cargar la página (por ejemplo, Consulta RUC pública o validación puntual de AFPnet/ONP), el motor **sí rellena RUC, usuario y contraseña**, NO pulsa `SUBMIT`, coloca el foco del cursor dentro del campo CAPTCHA y muestra un indicador SVG discreto en la barra superior de la vista: *"Complete la verificación humana y pulse Ingresar en la página"*. Si el usuario se equivoca en el CAPTCHA y el portal recarga o borra el password, el usuario dispone del botón **"Re-inyectar credenciales"** en la barra superior sin cerrar la pestaña ni revelar la clave (cada clic genera evento `BLIND_REINJECT` en `audit_logs`).
2. **Detección Automática de Clave Inválida:** Si tras el `SUBMIT` aparece alguno de los `errorSelectors` (textos coincidentes con *"Clave inválida"*, *"Usuario o clave incorrectos"*, *"Usuario bloqueado"*), `Main Process` envía notificación al servidor para marcar `vault_entries.health_status = 'RECHAZADA'`, muestra aviso claro en UI (bloqueando reintentos automáticos ciegos repetitivos para no bloquear la Clave SOL ante SUNAT) y ofrece botón de 1 clic **"Reportar Clave Inválida al Contador Principal"** que prellena un hallazgo en `findings` (`category = 'CLAVE_INVALIDA'`).

---

## 6. Organizador Automático de Descargas (`will-download`)

### 6.1 Algoritmo Completo sobre `session.on('will-download')`

Cada partición `session.fromPartition(partitionId)` registra una única vez el manejador `will-download`, cubriendo descargas iniciadas desde la vista principal, iframes de SUNAT SOL, enlaces `blob:` generados en JavaScript (SIRE/Declara Fácil) y ventanas emergentes heredadas.

```mermaid
flowchart TD
    EVT["Evento session.on('will-download') en WebContentsView"] --> META["Obtiene contexto activo (clientId, ruc, razonSocial, portalCode, userId)"]
    META --> PERIOD["Determina AÑO y MM-Mes en zona America/Lima (ej. 2026 / 11-Noviembre)"]
    PERIOD --> ROOT_DIR{"Contribuyente tiene RUC?"}
    ROOT_DIR -- "Si" --> FOLDER_RUC["Carpeta = '[RUC] - [RAZON SOCIAL]'"]
    ROOT_DIR -- "No (EN_TRAMITE)" --> FOLDER_NORUC["Carpeta = 'SIN_RUC - [RAZON SOCIAL]'"]
    FOLDER_RUC --> SAN["Sanitiza caracteres Windows + nombres reservados + MAX_PATH"]
    FOLDER_NORUC --> SAN
    SAN --> TRAV{"Verifica path.resolve dentro de Carpeta_Estudio?"}
    TRAV -- "Fuera de raiz" --> CANCEL["Cancela descarga y audita bloqueo path-traversal"]
    TRAV -- "Valido" --> COLLISION{"Archivo existe en carpeta destino?"}
    COLLISION -- "No" --> TEMP_PATH["Define ruta temporal '.ccpart' en destino"]
    COLLISION -- "Si" --> RENAME_INC["Agrega sufijo incremental 'archivo (2).pdf'"]
    RENAME_INC --> TEMP_PATH
    TEMP_PATH --> SAVE["item.setSavePath(tempPartPath)"]
    SAVE --> DONE{"item.on('done') state == completed?"}
    DONE -- "No" --> CLEAN_PART["Elimina '.ccpart' huerfano y notifica error"]
    DONE -- "Si" --> ATOMIC["Renombra atomicamente '.ccpart' hacia archivo final y calcula SHA-256"]
    ATOMIC --> INDEX["POST /api/v1/downloads/register hacia tabla client_downloads"]
    INDEX --> TOAST["Aviso discreto 'Archivo guardado' + accion 'Vincular a Obligacion / Campana'"]
```

### 6.2 Reglas Determinísticas de Sanitización de Rutas en Windows (`packages/shared`)

La función pura `buildCanonicalDownloadPath` en `packages/shared/src/utils/path-sanitizer.ts` aplica estrictamente:

1. **Árbol Canónico Obligatorio (`RN-10`):**
   `Carpeta_Estudio\[RUC] - [RAZON SOCIAL]\[AÑO]\[MM-Mes]\[archivo]`
   donde `MM-Mes` se resuelve en español en zona horaria `America/Lima`: `01-Enero`, `02-Febrero`, `03-Marzo`, `04-Abril`, `05-Mayo`, `06-Junio`, `07-Julio`, `08-Agosto`, `09-Septiembre`, `10-Octubre`, `11-Noviembre`, `12-Diciembre`.
2. **Saneamiento de Razón Social y Nombre de Archivo:**
   - Reemplaza caracteres ilegales en NTFS (`\ / : * ? " < > |` y caracteres de control `0x00–0x1F`) por espacio o guion (`_`).
   - Elimina espacios y puntos finales en nombres de carpeta o archivo (Windows rechaza carpetas terminadas en `.`).
   - Neutraliza nombres reservados de dispositivos DOS/Windows (`CON`, `PRN`, `AUX`, `NUL`, `COM1..COM9`, `LPT1..LPT9`) anteponiendo prefijo `_`.
   - Limita la carpeta `[RUC] - [RAZON SOCIAL]` a máximo `80` caracteres y la ruta total por debajo de `240` caracteres (`MAX_PATH` seguro en Windows sin requerir política `LongPathsEnabled`), truncando la razón social limpiamente antes del cierre sin recortar jamás el RUC ni la extensión del archivo.
3. **Anti *Path-Traversal* y Visores PDF Inline:**
   - Comprueba `path.resolve(finalPath).startsWith(path.resolve(downloadsRoot) + path.sep)`; ante cualquier desvío, aborta la descarga con registro crítico en `audit_logs`.
   - Cuando un portal abre una constancia PDF dentro del visor inline de Chromium (en lugar de disparar descarga directa), la barra superior de ContabCore Studio ofrece el botón **"Archivar PDF en Expediente"**, que invoca `webContents.downloadURL(currentPdfUrl)` o exportación controlada enrutándola por el mismo pipeline `will-download` hacia `Carpeta_Estudio`.

---

## 7. Arquitectura del Importador Universal de Excel (`ExcelJS`) y Pipeline de 4 Pasos

### 7.1 Soporte `.xlsx` vs `.xls` Binario Antiguo (`D0 CF 11 E0`)

1. **Motor Principal OOXML (`.xlsx`):** El importador utiliza `ExcelJS` (`Workbook.xlsx.readFile` / streaming) porque expone nativamente los metadatos críticos del flujo heredado: color de fondo sólido o por tema (`cell.fill.fgColor`), color de fuente, comentarios ocultos (`cell.note`), rangos combinados (`worksheet.model.merges`), fórmulas (`cell.formula`) y resultados cacheados o errores (`cell.result`).
2. **Detección Segura de Binarios Legados `.xls` (`BIFF8`):**
   - `ExcelJS` no lee el formato binario `.xls` anterior a Excel 2007. Al seleccionar un archivo, el importador lee los primeros `8 bytes` antes de invocar `ExcelJS`.
   - Si detecta firma mágica OLE2 (`D0 CF 11 E0 A1 B1 1A E1`), evita un error críptico de descompresión ZIP y presenta al usuario un cuadro claro con dos rutas a costo `` `$0/mes` ``:
     - **Ruta Recomendada (100 % Fidelidad Forense):** Si Windows detecta Excel o LibreOffice Calc local (`soffice --headless --convert-to xlsx` en carpeta temporal aislada), ofrece convertir automáticamente el archivo a `.xlsx` temporal preservando colores amarillos, franjas rojas y los 60 comentarios ocultos; si no está instalado, muestra guía visual de 2 pasos (*Abrir en Excel/Calc → Guardar como Libro de Excel `.xlsx`*).
     - **Regla de Transparencia:** Queda prohibido importar a ciegas un `.xls` perdiendo comentarios ocultos o colores sin advertencia explícita al Contador Principal o Jefe.

### 7.2 Pipeline Completo del Asistente Universal en 4 Pasos

```mermaid
flowchart LR
    XLSX["Archivo .xlsx externo"] --> MAGIC{"Firma ZIP/OOXML valida?"}
    MAGIC -- "Binario .xls" --> CONV["Auto-conversion local LibreOffice o guia Guardar como .xlsx"]
    MAGIC -- "Si (.xlsx)" --> P1["Paso 1: Inspeccion Multi-Hoja y Encabezados Desplazados"]
    CONV --> P1
    P1 --> P2["Paso 2: Interprete Universal de Colores, Divisorias y Ciclo de Vida"]
    P2 --> P3["Paso 3: Mapeo Inteligente, Columnas Sobrecargadas y Campos Dinamicos"]
    P3 --> P4["Paso 4: Saneamiento Forense + Consola Duplicados + Dry-Run"]
    P4 --> BAK["Respaldo Previo Automatico PRE_IMPORT (RN-18)"]
    BAK --> COMMIT["Transaccion IMMEDIATE: clients + vault_entries (AES-256-GCM) + notes + tags + import_batches"]
```

1. **Paso 1 — Inspección Multi-Hoja y Detección de Encabezados Desplazados:**
   - Lee todas las pestañas visibles y ocultas del libro mostrando conteo estimado de filas y vista previa de las primeras `10` filas.
   - El **Detector Heurístico de Cabeceras** evalúa cada una de las filas `1` a `10` sumando coincidencias contra un diccionario ponderado (`RUC`, `RAZON SOCIAL`, `NOMBRE`, `USUARIO`, `CLAVE`, `SOL`, `REGIMEN`, `DIGITO`, `DNI`, `CORREO`, `TELEFONO`, `DIRECCION`).
   - En la hoja piloto `RTA 4TA` (encabezados desplazados a filas `2` y `3`) o en encabezados agrupados de 2 niveles (`CLAVE 26` filas `1–2` donde la fila 1 combinada dice `AFP NET` y la fila 2 dice `USUARIO` / `CLAVE`), el detector **fusiona verticalmente** el rango combinado con su sub-encabezado generando nombres inequívocos (`AFP NET > USUARIO`, `AFP NET > CLAVE`, `CORREO > EMAIL`, `CORREO > CLAVE`).
   - Permite asignar por hoja el perfil base: `PRINCIPAL_ACTIVOS_BAJA`, `EN_TRAMITE`, `RTA_4TA`, `ESTUDIO_EXTERNO` o `IGNORAR`.
2. **Paso 2 — Intérprete Universal de Colores, Separadores y Ciclo de Vida:**
   - Escanea la paleta de rellenos usada en cada hoja resolviendo colores RGB directos y referencias de tema Excel (`theme` + `tint` hacia hex estándar), agrupando visualmente cuántos registros comparten cada color (ejemplo: `78 filas Amarillo`, `10 filas Rojo`, `296 filas Sin relleno`).
   - Aplica reglas sugeridas 100 % editables para el piloto y configurables para cualquier otro estudio:
     - Relleno amarillo (`#FFFF00`, `#FFFF99`, `#FFC000` o saturación amarilla equivalente) → estado inicial `ACTIVO` (o `EN_TRAMITE` si proviene de la hoja `EN TRAMITE`).
     - Filas con relleno rojo (`#FF0000`) o separadores numéricos de dígito sin RUC ni razón social → acción `IGNORAR_SEPARADOR`.
     - Fila marcadora literal `CLIENTES DE BAJA O SUSPENSION` (o coincidencia configurable como `BAJA`, `SUSPENDIDOS`, `INACTIVOS`) → cambia el estado por defecto de todas las filas posteriores a `SUSPENDIDO_TEMPORAL` / `BAJA_DEFINITIVA` según análisis de texto de la fila.
     - Para otro estudio contable que use relleno verde o columna explícita `ESTADO`, basta ajustar la regla en pantalla o elegir *"Ignorar colores y usar columna de Estado"*.
3. **Paso 3 — Mapeo Inteligente de Columnas y Campos Dinámicos:**
   - Sugiere automáticamente el mapeo analizando hasta `30` filas de muestra por columna: `>= 70 %` de valores de `11` dígitos Módulo 11 → `ruc`; `8` dígitos → `dni_titular`; formato email → `EMAIL_CLIENTE`; tokens `RMT`/`RE`/`RG`/`RUS`/`4TA` → `regimen`.
   - Permite crear **campos dinámicos (`custom_field_defs`)** en 1 clic directamente desde el selector de columna destino cuando un estudio externo posee columnas propias (por ejemplo `SECTOR_ECONOMICO`, `HONORARIO_MENSUAL` o `RESPONSABLE_ANTERIOR`).
   - Permite guardar el mapeo completo de hojas, colores y columnas en `import_templates`.
4. **Paso 4 — Saneamiento Forense, Consola de Duplicados y `Dry-Run` → `Commit`:**
   - Presenta reporte cuantitativo exacto antes de escribir un solo byte en producción: registros nuevos, actualizaciones (`Upsert`), comentarios rescatados, espacios saneados, fórmulas descartadas, errores Módulo 11/sin RUC y duplicados pendientes de decisión.

---

## 8. Reglas de Saneamiento Forense, Colores, Comentarios y Columnas Sobrecargadas

El motor de saneamiento procesa determinísticamente los **7 defectos forenses** documentados en `DOC-01 v1.1`:

| # | Defecto del Excel | Algoritmo Exacto de Saneamiento en `ExcelJS` | Resultado en Base de Datos (`DOC-03`) |
| :---: | :--- | :--- | :--- |
| **1** | **Comentarios ocultos en celdas (`60` casos)** | Lee `cell.note` soportando texto plano y arreglos `note.texts` (`RichText` concatenado por `text`). Ignora encabezados vacíos de autor automático como `Note:` o `Comentario:` cuando proceda, preservando el contenido íntegro. | Crea filas en `client_notes` con `note_type = 'EXCEL_COMMENT'`, `origin_sheet = ws.name` y `origin_cell = cell.address` (ejemplo: `'PRINCIPAL!F42'`). |
| **2** | **Credenciales con espacios invisibles (`7` casos)** | Aplica normalización a RUCs, DNIs, usuarios, contraseñas y correos: elimina espacios ASCII iniciales/finales, espacio de no ruptura (`\u00A0`), espacios de ancho cero (`\u200B`, `\uFEFF`), tabulaciones y saltos de línea (`\r`, `\n`). Registra alerta informativa en el reporte `dry-run` sin imprimir nunca la contraseña saneada. | Almacena usuario limpio en `username_plain` y contraseña limpia cifrada en `vault_entries` (`spaces_trimmed++`). |
| **3** | **Fórmulas sueltas y errores `#REF!` (`24` casos)** | Evalúa `cell.type === ExcelJS.ValueType.Formula` (o objeto `{ formula, result }`): si `result` es objeto `{ error: '#REF!' \| '#VALUE!' \| '#NAME?' \| '#N/A' \| '#DIV/0!' }`, descarta el texto corrupto, deja el campo destino en `NULL` y marca advertencia en la fila para revisión humana. Si `result` es texto o número válido, toma únicamente el valor evaluado excluyendo la fórmula literal (ej. `=A12+B12`). | Cero fórmulas rotas o `#REF!` grabadas en `clients` o `vault_entries` (`formulas_handled++`). |
| **4** | **Errores en `ULTIMO DIGITO` (`5` casos)** | Ignora cualquier columna manual `ULTIMO DIGITO` del Excel durante la escritura en tabla `clients`; valida el RUC de `11` dígitos con **Módulo 11 SUNAT** y verifica si el valor que traía el Excel discrepaba del dígito real (`substr(ruc, 11, 1)`), reportándolo como corrección automática en `ruc_errors_fixed`. | `clients.ultimo_digito` siempre se deriva automáticamente como columna `STORED` (`RN-07`). |
| **5** | **Filas sin RUC (`18` casos) o RUC inválido** | Toda fila sin RUC o con RUC inválido por Módulo 11 pasa a la pestaña de **"Pendientes de RUC / Corrección"** del Paso 4, donde el usuario decide por fila o en lote: (a) corregir dígitos manualmente con validación en vivo, (b) importar como `EN_TRAMITE` con `ruc = NULL` (`rows_without_ruc++`), o (c) omitir la fila si es basura residual. | Cero inserciones silenciosas de RUCs inválidos (`RN-08`); las filas `EN_TRAMITE` sin RUC conviven gracias al índice único parcial `WHERE ruc IS NOT NULL`. |
| **6** | **Pérdida de cero inicial en DNI (`Excel` numérico)** | Cuando una celda mapeada a `dni_titular` o usuario numérico DNI contiene `7` dígitos numéricos (porque Excel eliminó el cero a la izquierda de DNIs `0xxxxxxx`), el analizador marca alerta amarilla **"Posible 0 inicial perdido en DNI"** ofreciendo corrección asistida (`padStart(8, '0')`) previa confirmación humana, evitando modificar contraseñas silenciosamente sin certeza. | Garantiza integridad de los `43` registros con par `DNI + Clave` (`DOC-01`). |
| **7** | **Columnas sobrecargadas** | Ejecuta un tokenizador de reglas por expresiones regulares insensibles a mayúsculas sobre columnas de estado/observación/régimen: detecta y extrae `PRICO` → `es_prico = 1`; `FRACC` → `fraccionamiento_info`; `SIRE AFECTO` + fecha opcional → `sire_afecto = 1` + `sire_afecto_desde`; `ACREDIT.MYPE` + fecha → `acreditacion_mype_fecha`; `PDT 710` / `RENTA ANUAL` / `BENEFICIARIO FINAL`; variantes `PLAME + AFP` (`PLAME_AFP`), `PLAME (RXH)` (`PLAME_RXH`); `OMNILIFE` → etiqueta en `client_tags`; `SUSP.TEMPORAL` / `BAJA` → `lifecycle_status` (con sugerencia `posible_retorno = 1` si indica retorno probable); y preserva cualquier texto narrativo remanente como nota `OPERATIONAL` en `client_notes`. | Desagregación limpia en atributos consultables, etiquetas y notas sin pérdida de contexto. |

---

## 9. Consola de Duplicados, Modo Upsert, Plantillas Reutilizables y Commit Atómico

### 9.1 Consola Interactiva de Resolución de Duplicados (`20` casos piloto + re-importaciones)

Cuando el motor detecta dos o más filas con el mismo RUC válido dentro del Excel (como los `20` RUCs duplicados del libro piloto) o coincidencia con un RUC ya almacenado en SQLite, bloquea el botón de confirmar importación hasta que el Contador Principal o Jefe resuelva cada grupo en la **Consola de Duplicados**:

1. **Agrupación Visual Lado a Lado:** Muestra el RUC en cabecera, la fuente de cada ocurrencia (ejemplo: `Fila 18 Hoja Principal [Amarillo]` vs `Fila 294 Hoja Principal [Bloque Baja]` vs `Registro Actual en Base de Datos`), resaltando en ámbar únicamente los campos que difieren (razón social, régimen, credenciales de bóveda, teléfono, notas rescatadas).
2. **Acciones Disponibles por Grupo:**
   - **`CONSERVAR_A` / `CONSERVAR_B`:** Elige una fila íntegra y descarta la otra.
   - **`FUSIONAR_INTELIGENTE` (Acción recomendada para duplicados entre hojas/bloques):** Toma estado y datos maestros del registro principal elegido (priorizando `ACTIVO` sobre `EN_TRAMITE` o bloque histórico si la copia está vigente), **une sin duplicar** todas las credenciales no vacías de `vault_entries` (por ejemplo, si una fila tenía la Clave SOL y la copia tenía la clave AFPnet o Banco de la Nación), concatena todos los comentarios ocultos en `client_notes` con su origen y conserva todas las etiquetas (`client_tags`).
   - **`UPSERT_ACTUALIZAR_EXISTENTE`:** Cuando la coincidencia es contra un cliente ya existente en SQLite (re-importación de actualización de un estudio), permite actualizar únicamente atributos tributarios vacíos o nuevos, o sobrescribir campos seleccionados respetando la trazabilidad en `client_lifecycle_history` y `audit_logs`.
   - **`OMITIR_AMBAS`:** Excluye el grupo completo si correspondía a registros obsoletos de prueba.

### 9.2 Plantillas Reutilizables (`import_templates`) y Commit Atómico Seguro (`RN-18`)

1. **Plantillas Reutilizables para Terceros:** La configuración aprobada en los Pasos 1, 2 y 3 (reglas por hoja, reglas de color, mapeo de columnas estándar y `custom_field_defs`) se guarda en `import_templates` como JSON portable. Esto permite a cualquier nuevo estudio contable cliente (Fase 4) guardar su propio formato Excel y ejecutar re-importaciones periódicas en segundos.
2. **Transacción de Commit Atómico (`POST /api/v1/importer/commit`):**
   - **Paso Previo Inmutable (`RN-18`):** Antes de abrir la transacción de escritura, el servidor invoca `createLocalBackup({ triggerMode: 'PRE_IMPORT' })` usando `db.backup()`, registrando el punto de restauración en `backup_history` (`pre_import_backup_id`). Si falla la creación del backup previo, aborta la importación inmediatamente.
   - **Transacción Única `IMMEDIATE`:** Dentro de `db.transaction(fn).immediate()`:
     1. Inserta/actualiza `clients` (validando Módulo 11 y `posible_retorno`), `client_tags` / `client_tag_links`, `client_custom_values`, `client_notes` (incluidos los 60 comentarios) y `client_lifecycle_history`.
     2. Cifra al vuelo cada credencial saneada con la `VMK` (`AES-256-GCM` + `AAD`) escribiéndola en `vault_entries` (cero secretos en claro en disco).
     3. Inserta la ficha de resumen en `import_batches` (`status = 'COMMITTED'`, contadores exactos) y sella el asiento en `audit_logs` con cadena `prev_hash`/`entry_hash`.
   - **Manejo de Fallo y Rollback:** Si cualquier constraint SQLite o error inesperado ocurre en la fila 400 de 435, SQLite ejecuta `ROLLBACK` completo de los 435 registros en milisegundos, marca el lote como `FAILED` en registro separado de intento fallido y deja la base productiva 100 % intacta y sin datos parciales.

---

## 10. Plan de Pruebas de Automatización Multi-Portal e Importación Excel

Todas las pruebas se ejecutan con **Vitest** sobre directorios temporales aislados (`fs.mkdtempSync(path.join(os.tmpdir(), 'contabcore-test-'))`) y libros Excel sintéticos generados programáticamente con `ExcelJS` (cero archivos de clientes reales).

| Suite de Pruebas (`tests/`) | Cobertura de Escenarios Obligatorios | Criterio de Aprobación Medible |
| :--- | :--- | :--- |
| **`security/blind-login-payload.test.ts`** | Simulación completa de `portals.config.json` con `framesInSubtree`, verificación de firma `Ed25519` (rechazo de JSON adulterado), validación de `Blind Auto-Login` (nunca retorna contraseña al Renderer), bloqueo de inyección tras `RECHAZADA` y limpieza de buffers (`fill(0)`). | `100 %` de JSONs sin firma válida rechazados; `0` contraseñas expuestas en payload UI. |
| **`main/downloads-organizer.test.ts`** | Construcción de rutas `Carpeta_Estudio/[RUC] - [RAZON SOCIAL]/[AÑO]/[MM-Mes]/[archivo]` en zona `America/Lima`, manejo de `EN_TRAMITE` (`SIN_RUC - [RAZON SOCIAL]`), sanitización de caracteres NTFS ilegales y nombres reservados (`CON`, `NUL`), bloqueo de *path-traversal* (`..\`), resolución de colisiones (`(2)`, `(3)`), escritura `.ccpart` + rename atómico y cálculo `SHA-256`. | `100 %` de archivos archivados dentro de raíz autorizada; `0` sobrescrituras accidentales. |
| **`server/importer-pilot-replica.test.ts`** | Fixture sintético generado por `ExcelJS` replicando exactamente las anomalías piloto: hoja principal (`ACTIVO` amarillo `0–9` + franjas rojas + divisor `CLIENTES DE BAJA O SUSPENSION` + `SUSPENDIDO_TEMPORAL`), hoja `EN TRAMITE`, hoja `RTA 4TA` (encabezados desplazados filas 2–3), `60` comentarios ocultos (texto y `RichText`), `7` credenciales con espacios/NBSP, `20` RUCs duplicados, `18` filas sin RUC, `5` errores en `ULTIMO DIGITO`, `24` fórmulas y `#REF!`, DNI de 7 dígitos y columnas sobrecargadas (`PRICO`, `FRACC`, `PLAME + AFP`, `OMNILIFE`). | `100 %` de saneamientos verificados, `60/60` comentarios rescatados con hoja/celda de origen y `0` `#REF!` persistidos. |
| **`server/importer-duplicates-upsert.test.ts`** | Prueba de Consola de Duplicados (`CONSERVAR_A`, `FUSIONAR_INTELIGENTE` uniendo SOL + AFPnet + notas de ambas filas, `UPSERT_ACTUALIZAR_EXISTENTE`), detección de binario `.xls` (`D0 CF 11 E0`), creación automática de `PRE_IMPORT` en `backup_history` y prueba de fallo forzado en la fila final verificando `ROLLBACK` atómico íntegro. | Fusión sin pérdida de credenciales/notas y `0` filas parciales tras fallo simulado. |
| **`shared/portals-equivalence.test.ts`** | Verificación `1:1` de los `18` portales en `portal_definitions` contra el catálogo `DOC-01 v1.1` y mapa de `credential_kind` hacia `vault_entries.portal_code` (incluyendo fallback `SUNAFIL` → `SUNAT_SOL`, `SUNAT_DNI` y selector dual #16 `RNP/OSCE` + `SENCICO`). | `18/18` códigos cubiertos sin claves huérfanas ni inconsistencias de catálogo. |
