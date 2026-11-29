# 02. Arquitectura del Sistema y Topología de Red — ContabCore Studio

## 1. Metadatos del Documento y Trazabilidad

| Campo | Valor de Especificación |
| :--- | :--- |
| **Proyecto** | **ContabCore Studio** — Plataforma de Escritorio Empresarial Local-First para Estudios Contables Peruanos |
| **Código de Documento** | `DOC-02` (`02_ARQUITECTURA_SISTEMA_Y_RED.md`) |
| **Versión** | `v1.0` |
| **Fecha de Emisión** | `2026-11-28` |
| **Estado** | Línea Base Aprobada de Arquitectura de Sistema, Procesos y Red |
| **Documento Base Certificado** | `DOC-01 v1.1` (`01_VISION_Y_REQUERIMIENTOS_PRODUCTO.md`) — `SHA-256`: `8826EFBAEF78C89F9017F200E0D18A8A423605D7F4F07C3E407973F5EED5991A` |
| **Repositorio GitHub Destino** | `https://github.com/jader00321/contabcore-studio` (inicialización y enlace remoto programados para Fase 0) |
| **Workspace Local** | `C:\Users\vjuli\Documents\ContabCore_Studio` |
| **Estándar de Archivo** | Codificación `UTF-8` sin BOM (`HAS_UTF8_BOM = false`), saltos de línea `LF` (`\n`), cero marcadores incompletos |

### Control de Versiones

| Versión | Fecha | Autoría | Descripción del Cambio |
| :--- | :--- | :--- | :--- |
| `v1.0` | `2026-11-28` | Arquitectura de Sistemas Distribuidos Principal | Especificación completa de procesos Electron (`WebContentsView`), servidor embebido 1-clic (Fastify + Socket.IO + `better-sqlite3` WAL), emparejamiento seguro con TLS Pinning, conmutación híbrida `LAN ↔ Tailscale`, auto-actualización en red local, caché offline estrictamente `read-only`, gobernanza anti-monolitos y estructura oficial del monorepo. |

### Trazabilidad Arquitectónica `1:1` con `DOC-01 v1.1`

| Bloque de Requerimientos (`DOC-01 v1.1`) | Mecanismo Arquitectónico Asignado en `DOC-02` | Sección |
| :--- | :--- | :---: |
| `RF-01` a `RF-07`, `RNF-07`, `RN-01` a `RN-03` | Instalador universal único (`.exe`), arranque 1-clic de servidor SQLite WAL, mDNS + Tailscale (`$0/mes`), `ILicenseManager` (`PILOT_OPEN`), `studio_settings` y `seed:dev` aislado | `2`, `3`, `5`, `6`, `9` |
| `RF-08` a `RF-14`, `RN-07` a `RN-09` | Capa compartida `packages/shared` (Módulo 11 SUNAT, `ULTIMO DIGITO`, `posible_retorno`) + endpoints tipados Fastify | `6`, `9` |
| `RF-15` a `RF-22`, `RNF-01` a `RNF-03`, `RN-04` a `RN-06`, `RN-10`, `RN-11` | `Main Process` + `WebContentsView` aislado (`partition: persist:ruc_<RUC>`), bóveda `AES-256-GCM` + `safeStorage` (DPAPI), inyección `Blind Auto-Login` y `will-download` hacia `Carpeta_Estudio` | `4`, `6` |
| `RF-23` a `RF-29`, `RN-18` | Motor `ExcelJS` con respaldo preventivo automático y transacciones `IMMEDIATE` en `better-sqlite3` | `3`, `6` |
| `RF-30` a `RF-42`, `RN-16` | Eventos en tiempo real Socket.IO (presencia anti-colisión, Pases Temporales, hallazgos y Órdenes Directas) | `6` |
| `RF-43` a `RF-49`, `RNF-04`, `RNF-05`, `RN-12` a `RN-15`, `RN-18` | Caché offline `read-only`, auditoría `append-only`, triple respaldo (Local exclusivo en PC Principal + USB autorizada en segundo plano + Google Drive API v3) y apertura controlada externa de `.sqlite` | `6`, `8`, `10` |
| `RNF-08` a `RNF-16`, `RN-17` | Límites estrictos de líneas (`<400–550` / `<600`), cero dependencias circulares, cero emojis en UI (Lucide SVG), Vitest en directorios temporales | `3`, `9` |

---

## 2. Visión Arquitectónica General y Diagrama de Componentes

ContabCore Studio adopta una arquitectura **Local-First Híbrida de Binario Único y Doble Rol (*Single Binary, Dual Role*)** sobre Windows. Un único instalador universal `.exe` contiene tanto la interfaz de escritorio contable (Electron + React + `WebContentsView`) como el motor de servidor embebido (Fastify + Socket.IO + `better-sqlite3` WAL).

1. **En la PC Principal (Oficina Central de Piura):** El sistema activa el modo **Servidor + Estación Contable**. El motor servidor opera en un `UtilityProcess` aislado con control 1-clic desde la barra superior o bandeja del sistema (*System Tray*), exponiendo la API TLS, Socket.IO, descubrimiento mDNS, distribución `/updates/` y sincronización automática de respaldos hacia unidades **USB autorizadas** y **Google Drive**, mientras el usuario local continúa trabajando en la misma PC con total normalidad.
2. **En las PCs de Oficina (LAN) y Equipos Remotos (Tailscale):** El mismo binario opera en modo **Cliente**. Se conecta por red local en Piura o mediante la malla privada cifrada Tailscale (`100.x.y.z`) para trabajadores remotos en otras ciudades, Administrativo Remoto de Confianza y la laptop del Jefe (`50 %` oficina / `50 %` reuniones externas), manteniendo un costo recurrente estricto de `` `$0/mes` ``.
3. **Soberanía de Navegación Integrada (`WebContentsView`):** Ningún flujo depende de Google Chrome ni de navegadores externos del sistema. El `Main Process` instancia vistas embebidas aisladas por contribuyente (`partition: persist:ruc_<RUC>`) para lanzar los 18 portales SUNAT y externos, inyectar credenciales en Acceso Ciego e interceptar descargas hacia `Carpeta_Estudio`.

```mermaid
flowchart TB
    subgraph OFICINA["Oficina Central Piura (LAN Ethernet + mDNS)"]
        subgraph PC_MAIN["PC Principal (Windows 10/11 - Binario Unico Modo Servidor)"]
            UI_MAIN["Electron Renderer (React + Lucide SVG)"]
            MAIN_MAIN["Electron Main Process (WebContentsView + DPAPI + USB Watcher)"]
            SRV_PROC["UtilityProcess Servidor Embebido (Fastify TLS :4820 + Socket.IO)"]
            SQLITE_DB[("SQLite WAL (.sqlite) - Boveda AES-256-GCM")]
            UPDATES_DIR["Repositorio Local /updates/ (latest.yml + .exe)"]
            LOCAL_BAK["Respaldos Locales Exclusivos (Retencion 14)"]
            UI_MAIN <--> MAIN_MAIN
            MAIN_MAIN <--> SRV_PROC
            SRV_PROC <--> SQLITE_DB
            SRV_PROC --> UPDATES_DIR
            SRV_PROC --> LOCAL_BAK
        end
        PC_LAN["PCs Contables Oficina (Modo Cliente LAN)"]
        USB_AUTH[("USB Autorizada (Serial Hardware + Volume ID)")]
        MAIN_MAIN -- "Sync Auto Segundo Plano (SHA-256)" --> USB_AUTH
        PC_LAN -- "HTTPS + WSS TLS Pinning (:4820)" --> SRV_PROC
    end

    subgraph REMOTO["Conectividad Remota Cifrada ($0/mes - Malla Tailscale WireGuard)"]
        PC_WORKER["Trabajador Contable Remoto (Solo Acceso Ciego / Sin Cache Secretos)"]
        PC_ADMIN["Administrativo Remoto de Confianza (Descifrado Memoria Segun Alcance)"]
        LAPTOP_JEFE["Laptop del Jefe (50% Oficina / 50% Externa - Switch LAN/Tailscale)"]
        CACHE_JEFE[("Cache Offline FULL_READONLY (DPAPI + PIN + TTL 72h)")]
        LAPTOP_JEFE <--> CACHE_JEFE
    end

    subgraph EXTERNO["Servicios Externos y Ecosistema Tributario"]
        GDRIVE["Google Drive API v3 (OAuth 2.0 PKCE - Backup Cifrado)"]
        PORTALES["18 Portales SUNAT SOL / SIRE / PLAME / SUNAFIL / AFPnet / ONP / BN / Webmail"]
        DISCO_ESTUDIO["Carpeta_Estudio/[RUC] - [RAZON SOCIAL]/[ANO]/[MM-Mes]"]
    end

    PC_WORKER -- "Tailscale 100.x.y.z + TLS Pinning" --> SRV_PROC
    PC_ADMIN -- "Tailscale 100.x.y.z + TLS Pinning" --> SRV_PROC
    LAPTOP_JEFE -- "Auto-Switch LAN o Tailscale" --> SRV_PROC
    SRV_PROC -- "Subida Paquete Cifrado + SHA-256" --> GDRIVE
    MAIN_MAIN -- "WebContentsView Particion Aislada" --> PORTALES
    MAIN_MAIN -- "Interceptor will-download" --> DISCO_ESTUDIO
```

---

## 3. Justificación del Stack Tecnológico ($0/mes)

Cada componente del stack ha sido seleccionado bajo cinco criterios estrictos: licencia permisiva gratuita (`$0/mes`), ejecución 100 % autocontenida en Windows sin dependencias externas como Chrome o servidores pagos, madurez criptográfica y compatibilidad con pruebas aisladas en Fase 0.

| Capa | Tecnología Seleccionada | Versión Objetivo | Justificación Técnica y Alineación `DOC-01` | Restricciones y Alternativas Descartadas |
| :--- | :--- | :---: | :--- | :--- |
| **Shell de Escritorio y Navegador Embebido** | **Electron** (`WebContentsView` + `safeStorage` + `net`) | `33.x` LTS | Empaqueta motor Chromium moderno autocontenido sin depender de Chrome instalado; `WebContentsView` permite particiones web aisladas por RUC (`persist:ruc_<RUC>`), interceptación nativa de descargas (`will-download`), bloqueo de DevTools en Acceso Ciego y acceso nativo a Windows `DPAPI` vía `safeStorage`. | Se prohíbe `<webview>` (obsoleto en Electron) y se descarta Tauri/WebView2 por inconsistencias en inyección aislada multiparticón y bloqueo estricto de DevTools entre versiones de WebView2 del sistema. |
| **Interfaz Gráfica (Renderer)** | **React** + **TypeScript** + **Vite** + **Tailwind CSS** + **Lucide Icons** | React `19.x` / TS `5.7+` / Vite `6.x` / Tailwind `4.x` | Tipado estricto de punta a punta con `packages/shared`, compilación rápida de bundles estáticos para CSP estricta y renderizado exclusivo de iconografía SVG vectorial con `lucide-react` cumpliendo `RN-17` y `RNF-09`. | Se prohíbe el uso de caracteres emoji crudos en controles interactivos y cualquier dependencia de CDNs externos en runtime. |
| **Estado y Sincronización UI** | **Zustand** + **TanStack Query** | Zustand `5.x` / Query `5.x` | Zustand gestiona estado local de navegación, sesión y presencia; TanStack Query gestiona invalidación determinística ante eventos Socket.IO y transición automática a Caché Offline `read-only`. | Se descarta Redux por exceso de código repetitivo (*boilerplate*) incompatible con los límites de tamaño de archivo (`RNF-10`). |
| **Servidor Embebido LAN/Remoto** | **Node.js** (`UtilityProcess`) + **Fastify** + **Socket.IO** | Node `22.x` (Electron ABI) / Fastify `5.x` / Socket.IO `4.x` | Fastify ofrece alto rendimiento con validación por esquema (Zod/JSON Schema) y Socket.IO entrega notificaciones bidireccionales en tiempo real (presencia anti-colisión, Pases Temporales, alertas y avisos de actualización). Al correr en `UtilityProcess` evita bloquear el hilo visual de la PC Principal. | Se descarta Express por menor rendimiento de validación tipada y menor orden modular en rutas tipadas. |
| **Motor de Base de Datos** | **`better-sqlite3`** (SQLite 3 en modo `WAL`) | `11.x` | Motor embebido síncrono de altísima velocidad (`< 50 ms` en búsquedas sobre 2,000 empresas), cero administración para el estudio, soporte ACID robusto ante cortes eléctricos en Piura (`WAL`) y lectura concurrente técnica externa desde `SQLite CLI` / `DB Browser` / `DBeaver`. | Prohibido abrir el `.sqlite` por carpetas compartidas SMB; toda PC cliente consume API/WebSocket del servidor embebido. Requiere `@electron/rebuild` contra el ABI exacto de Electron. |
| **Importador Excel** | **`ExcelJS`** | `4.x` | Lee propiedades reales de celda requeridas por `DOC-01`: rellenos amarillos y franjas rojas (`cell.fill`), comentarios ocultos XML (`cell.note`), fórmulas evaluadas y errores (`#REF!`), además de encabezados desplazados (`RTA 4TA` filas 2–3). | Se descarta `xlsx`/SheetJS Community porque la edición gratuita omite lectura completa de estilos/colores y presenta historial de restricciones de licenciamiento. |
| **Criptografía y Protección Local** | **`node:crypto`** + **`safeStorage` (DPAPI)** | Nativo Node/Electron | `AES-256-GCM` con nonce aleatorio de `96 bits` por secreto, firmas `Ed25519` para manifiestos e identidad de servidor, `PBKDF2-HMAC-SHA256` (`>= 600,000` iteraciones) o `Argon2id` para paquetes portables, y `safeStorage` sobre Windows `DPAPI` (`CryptProtectData`) sin compilación nativa adicional. | Cero almacenamiento en texto plano (`RN-04`). Los secretos de clientes nunca salen del servidor hacia terminales en modo Acceso Ciego. |
| **Descubrimiento y Auto-Actualización LAN** | **`bonjour-service`** (mDNS) + **`electron-updater`** (`generic`) | `1.x` / `6.x` | Descubrimiento cero-configuración en subred LAN de oficina y distribución interna de binarios `.exe` + `latest.yml` (`SHA-512`) desde `https://<host>:4820/updates/` sin consumo redundante de Internet. | Requiere política `setCertificateVerifyProc` en Electron para respetar TLS Certificate Pinning al descargar desde la PC Principal. |
| **Red Remota y Respaldo Cloud (`$0/mes`)** | **Tailscale** (WireGuard personal/equipo gratis) + **Google Drive API v3** | Plan gratuito Tailscale / Drive v3 | Tailscale crea malla cifrada punto a punto (`100.x.y.z`) sin abrir puertos en el router de Piura ni pagar VPS. Google Drive API v3 con OAuth 2.0 PKCE sube paquetes ya cifrados a la cuenta gratuita de `15 GB` del estudio. | Se descarta abrir puertos públicos (`port forwarding` + DDNS) en el router de oficina por exposición directa de superficie de ataque. |
| **Calidad, Linter y Pruebas** | **Vitest** + **ESLint** + **`dependency-cruiser`** | Vitest `3.x` / ESLint `9.x` | Vitest ejecuta pruebas en directorios temporales aislados (secuencial para SQLite/FS); ESLint + `dependency-cruiser` automatizan el control de líneas (`<400–550` / `<600`), cero dependencias circulares y cero emojis en UI. | Prohibido usar datos reales de clientes en suites de prueba o ejecutar tests sobre rutas persistentes de usuario. |

---

## 4. Arquitectura de Procesos Electron, Sandboxing y Contratos IPC

### 4.1 Fronteras de Seguridad y Sandboxing

La arquitectura de procesos aplica el principio de mínimo privilegio entre la capa visual y la capa privilegiada que custodia llaves criptográficas, sesiones `WebContentsView` y sistema de archivos:

1. **Renderer Process (UI React):** Ejecuta con `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true` y política CSP estricta (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'`). Nunca recibe el archivo maestro de llaves, nunca invoca APIs Node/FS y nunca recibe contraseñas en claro cuando el usuario opera bajo rol `ACCOUNTANT_WORKER` sin Pase Temporal vigente.
2. **`preload-app.ts` (Puente Tipado de la Aplicación):** Expone únicamente un objeto `window.contabCore` mediante `contextBridge.exposeInMainWorld`, validando canales permitidos y rechazando argumentos malformados antes de enviar por `ipcRenderer.invoke`. Jamás expone `ipcRenderer` genérico.
3. **Main Process (Orquestador de Seguridad y `WebContentsView`):** Custodia las sesiones web aisladas (`session.fromPartition('persist:ruc_<RUC>')`), solicita al servidor o caché autorizado las credenciales cifradas al vuelo, descifra únicamente dentro de memoria volátil en el instante de inyección `Blind Auto-Login`, sobrescribe buffers (`buffer.fill(0)`) inmediatamente tras el envío del formulario, intercepta descargas (`will-download`) y gobierna las actualizaciones de ventana.
4. **`preload-portal.ts` (Preload Endurecido para Portales Externos):** Cargado exclusivamente en las instancias `WebContentsView` de los 18 portales con `contextIsolation: true` y `sandbox: true`. En modo **Acceso Ciego**:
   - Bloquea menú contextual (`context-menu` prevenido), apertura de DevTools (`devTools: false`), atajos de inspección (`F12`, `Ctrl+Shift+I`, `Ctrl+Shift+J`, `Ctrl+U`) y eventos `copy`/`cut` sobre campos `input[type="password"]`.
   - Bloquea mediante observador DOM cualquier script de página o intento del usuario de cambiar `type="password"` a `type="text"` durante la sesión ciega.
   - Gobierna ventanas emergentes (`setWindowOpenHandler`) abriendo sub-ventanas controladas dentro de la **misma partición `persist:ruc_<RUC>`** para que constancias PDF o sub-módulos de SUNAT/AFPnet conserven la sesión sin mezclarse con otros RUCs.
5. **`UtilityProcess` (Servidor Embebido en PC Principal):** Corre separado del hilo principal de ventanas de Electron cuando la instancia está en Modo Servidor, garantizando que consultas pesadas de `better-sqlite3` o subidas a Google Drive jamás congelen la UI ni muestren consolas negras.

```mermaid
flowchart LR
    subgraph RENDERER["Renderer Process (UI React - sandbox: true, nodeIntegration: false)"]
        UI_VIEWS["Tablero 0-9 / Fichas / Importador / Pases / Auditoria"]
    end

    subgraph PRELOAD_UI["preload-app.ts (contextBridge tipado)"]
        API_BRIDGE["window.contabCore.*"]
    end

    subgraph MAIN["Electron Main Process (Contexto Privilegiado)"]
        IPC_ROUTER["Enrutador IPC Validado (Zod)"]
        BLIND_INJECTOR["Motor Blind Auto-Login (Buffer Volatil + Wipe)"]
        DL_INTERCEPTOR["Interceptor will-download -> Carpeta_Estudio"]
        CRYPTO_LOCAL["Modulo crypto + safeStorage (DPAPI)"]
        TLS_CLIENT["Cliente HTTPS/WSS (TLS Pinning + Auto-Switch)"]
        UPDATER["electron-updater (generic LAN)"]
        USB_MONITOR["Monitor USB Autorizadas (Serial + Volume ID)"]
    end

    subgraph PORTAL_VIEW["WebContentsView (partition: persist:ruc_<RUC>, sandbox: true)"]
        PRELOAD_PORTAL["preload-portal.ts (Anti-DevTools / Anti-Copy)"]
        PORTAL_DOM["Portal SUNAT / SUNAFIL / AFPnet / ONP / BN / Webmail"]
    end

    subgraph SERVER_PROC["UtilityProcess (Solo en PC Principal)"]
        FASTIFY_APP["Fastify REST + Socket.IO (:4820 TLS)"]
        SQLITE_ENGINE[("better-sqlite3 WAL")]
    end

    UI_VIEWS <--> API_BRIDGE
    API_BRIDGE <--> IPC_ROUTER
    IPC_ROUTER <--> BLIND_INJECTOR
    IPC_ROUTER <--> CRYPTO_LOCAL
    IPC_ROUTER <--> TLS_CLIENT
    BLIND_INJECTOR --> PRELOAD_PORTAL
    PRELOAD_PORTAL <--> PORTAL_DOM
    PORTAL_VIEW -- "Evento will-download" --> DL_INTERCEPTOR
    TLS_CLIENT -- "HTTPS/WSS TLS Pinning" --> FASTIFY_APP
    UPDATER -- "GET /updates/" --> FASTIFY_APP
    FASTIFY_APP <--> SQLITE_ENGINE
    USB_MONITOR --> FASTIFY_APP
```

### 4.2 Catálogo de Contratos IPC Tipados (`Main <-> Renderer`)

| Canal IPC | Dirección | Propósito Funcional | Validación y Regla de Secretos |
| :--- | :---: | :--- | :--- |
| `app:get-bootstrap` | `Renderer -> Main` | Obtiene rol del nodo (`SERVER` o `CLIENT`), estado del servidor embebido 1-clic, versión, licencia (`ILicenseManager`) y `studio_settings` públicos. | Nunca incluye llaves maestras ni secretos de bóveda. |
| `server:toggle-state` | `Renderer -> Main` | Ejecuta arranque/detención limpia 1-clic del servidor embebido en PC Principal y devuelve estado (`RUNNING`, `STOPPED`, puerto `4820`, clientes conectados). | Solo disponible en instancia configurada como `PC Principal` (`SUPERADMIN` / arranque autorizado). |
| `network:discover-and-pair` | `Renderer -> Main` | Escanea nodos vía mDNS (`bonjour-service`) o recibe IP/Tailscale + código de 6 dígitos para ejecutar emparejamiento y guardar TLS Pinning en `DPAPI`. | Exige código de 6 dígitos vigente (`TTL 5 min`). |
| `auth:login` / `auth:logout` | `Renderer -> Main` | Autentica usuario contra servidor (o caché offline `read-only` si sin red) y establece sesión con token firmado en `Main Process`. | El token de sesión y claves de caché permanecen en `Main Process`; el Renderer solo recibe perfil y permisos de UI. |
| `portal:launch-blind` | `Renderer -> Main` | Abre `WebContentsView` con `partition: persist:ruc_<RUC>` para uno de los 18 portales, inyecta credencial en memoria y registra auditoría. | **Cero retorno de contraseña al Renderer.** Bloquea DevTools, copiar e inspección para `ACCOUNTANT_WORKER`. |
| `vault:reveal-secret` | `Renderer -> Main` | Solicita lectura temporal o copia al portapapeles (`autolimpieza 30 s`) de una credencial puntual. | Rechaza en `Main` si es `ACCOUNTANT_WORKER` sin Pase Temporal activo o fuera de cartera; audita evento. |
| `portal:close-view` | `Renderer -> Main` | Cierra o alterna pestaña `WebContentsView` de cliente, liberando foco y actualizando presencia anti-colisión. | Mantiene partición limpia sin cruzar cookies entre RUCs. |
| `downloads:configure-root` | `Renderer -> Main` | Selecciona/valida ruta raíz `Carpeta_Estudio` para el organizador automático de descargas. | Valida permisos de escritura y bloquea rutas de sistema. |
| `importer:parse-xlsx` | `Renderer -> Main` | Selecciona archivo `.xlsx`/`.xls` local y ejecuta análisis `ExcelJS` (`dry-run`: colores, 60 comentarios ocultos, fórmulas, Módulo 11, duplicados). | No persiste el archivo Excel dentro del repositorio ni copia credenciales en logs. |
| `backup:manage` | `Renderer -> Main` | Configura USB autorizadas (serial/ID de volumen), dispara respaldo manual, vincula OAuth Google Drive o ejecuta restauración verificada. | Bloqueado fuera de PC Principal salvo sesión/autorización explícita `SUPERADMIN` (`RN-14`). |
| `sqlite:diagnostic` | `Renderer -> Main` | Ejecuta `integrity_check`, `quick_check`, `wal_checkpoint(TRUNCATE)`, `VACUUM` o entrega ruta local controlada para `SQLite CLI` / `DB Browser` / `DBeaver`. | Exige autenticación de clave técnica `TECH_SUPPORT`; nunca expone columnas descifradas. |
| `event:push` | `Main -> Renderer` | Canal unidireccional de notificaciones de estado (presencia en vivo, solicitud/expiración de Pase Temporal, aviso discreto de USB autorizada, actualización disponible). | Payload tipado libre de secretos en claro. |

### 4.3 Matriz de Aislamiento de Secretos por Proceso

| Tipo de Dato Sensible | `UtilityProcess` Servidor / SQLite | `Main Process` (PC Cliente / Principal) | `Preload` (`app` / `portal`) | `Renderer` (React UI) | `WebContentsView` (DOM Portal) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Clave Maestra de Bóveda (`AES-256-GCM`)** | Descifrada en memoria solo bajo petición autorizada; protegida en disco con `DPAPI` | Protegida por `safeStorage` (`DPAPI`) en caché autorizado | Nunca accesible | Nunca accesible | Nunca accesible |
| **Claves SOL / Portales de Clientes** | Cifradas en disco (`AES-256-GCM`); descifrado al vuelo solo al autenticar petición válida | En memoria volátil únicamente durante milisegundos de inyección o revelación autorizada (`buffer.fill(0)`) | Solo canal de tránsito hacia input específico en `preload-portal` | Invisible en Acceso Ciego; solo visible temporalmente para roles autorizados o Pase Temporal activo | Inyectada en `input[type="password"]` con bloqueo de copia, DevTools y cambio de atributo `type` |
| **Huella TLS Pinned (`pinnedCertSha256`)** | Posee clave privada TLS del servidor protegida por `DPAPI` | Guardada en almacén local cifrado con `DPAPI` | Nunca accesible | Solo lectura booleana de estado (`TLS Verificado`) | Nunca accesible |
| **Tokens de Sesión y Google Drive OAuth** | Guardados cifrados (`DPAPI` + `AES-256-GCM`) | Custodiados en `Main Process` | Nunca expuestos como strings libres | Nunca accesibles | Nunca accesibles |

---

## 5. Topología de Red Híbrida, Emparejamiento Seguro y Conmutación LAN-Tailscale

### 5.1 Emparejamiento Seguro por Código de 6 Dígitos y TLS Certificate Pinning

Para evitar ataques *Man-in-the-Middle* en la red Wi-Fi de oficina o en redes externas cuando el Jefe usa su laptop, sin comprar dominios públicos ni certificados SSL comerciales (`$0/mes`):

1. **Autogeneración de Identidad TLS y Firma en PC Principal:** Al inicializar el Modo Servidor por primera vez, el sistema genera:
   - Un par de llaves `Ed25519` de identidad del servidor (`serverIdentityPub` / `serverIdentityPriv` protegida por `DPAPI`).
   - Un certificado TLS autofirmado (`ECDSA P-256`, vigencia 10 años, renovación automática asistida antes de expirar) cuyo campo `SAN` incluye `DNS:contabcore.local`, `IP:127.0.0.1`, la IP LAN vigente y la IP Tailscale vigente.
   - Su huella criptográfica exacta `pinnedCertSha256` (hash `SHA-256` del certificado DER).
2. **Emparejamiento en 1 Paso con Código de 6 Dígitos:**
   - El Jefe o Contador Principal solicita en la PC Principal **"Vincular Nueva PC"**, generando un código numérico criptográficamente aleatorio de **6 dígitos**, de **un solo uso**, con expiración estricta de **`5 minutos`** y límite de `3` intentos fallidos por IP.
   - La PC Cliente descubre la PC Principal vía mDNS (`_contabcore._tcp.local` mediante `bonjour-service`) o recibe manualmente la IP LAN / IP Tailscale (`100.x.y.z`).
   - El cliente realiza una petición de emparejamiento inicial obteniendo el certificado TLS presentado, calcula su huella `SHA-256` y la muestra junto al código de 6 dígitos (o la confirma contra la PC Principal al enviar el código + `devicePublicKey` + `deviceId`).
   - Al validarse el código, la PC Principal entrega los endpoints firmados (`lanEndpoint`, `tailscaleEndpoint`) y registra el dispositivo autorizado. La PC Cliente persiste `pinnedCertSha256` protegido con `DPAPI`.
3. **Validación ante Cambios de IP (`LAN ↔ Tailscale`) sin Errores Falsos de SAN:**
   - Tanto las conexiones Node/Fastify/Socket.IO (mediante `https.Agent` personalizado con `ca: [pinnedCertPem]`, `rejectUnauthorized: true` y hook `checkServerIdentity`) como las descargas Chromium/`electron-updater` (mediante `session.defaultSession.setCertificateVerifyProc`) aplican una regla idéntica y estricta:
     - Se acepta la conexión **únicamente** si la huella `SHA-256` del certificado hoja presentado coincide bit a bit con `pinnedCertSha256` **y** el `host` destino pertenece a los endpoints registrados y firmados por `serverIdentityPub` (`lanEndpoint` o `tailscaleEndpoint`).
     - De esta forma, si la IP Tailscale (`100.x.y.z`) o la IP LAN del servidor se actualiza y el servidor anuncia los nuevos endpoints firmados con su llave `Ed25519`, el *pinning* continúa validando la identidad real del servidor sin fallar por discrepancia de SAN ni desactivar jamás la verificación criptográfica (`rejectUnauthorized` nunca se coloca en `false`).

### 5.2 Algoritmo de Conmutación Automática Transparente (`LAN ↔ Tailscale`)

Cada terminal móvil o remota (especialmente la laptop del Jefe en su flujo `50 %` oficina / `50 %` reuniones externas) mantiene en su configuración local los dos endpoints firmados: `lanEndpoint` (`https://192.168.x.y:4820`) y `tailscaleEndpoint` (`https://100.x.y.z:4820`).

```
Algoritmo de Selección de Transporte (Al iniciar, cambio de interfaz de red Windows o pérdida de heartbeat):
1. Disparar en paralelo (Promise.any / carrera controlada) dos sondeos HTTPS TLS-Pinned hacia /api/v1/health con timeout estricto de 2,000 ms:
   - Sonda A -> lanEndpoint
   - Sonda B -> tailscaleEndpoint
2. Si Sonda A (LAN) responde HTTP 200 con firma válida de serverIdentityPub:
   - Seleccionar LAN como transporte activo (prioridad por latencia sub-milisegundo y ancho de banda local para updates/descargas).
3. Si Sonda A expira (> 2,000 ms) o falla, y Sonda B (Tailscale) responde HTTP 200 válido:
   - Conmutar automáticamente a Tailscale sin modal bloqueante ni intervención del Jefe.
4. Si ambas sondas fallan tras reintento rápido (1,000 ms):
   - Activar automáticamente "Modo Contingencia" (Caché Offline estrictamente read-only según política del rol) y programar re-sondeo pasivo cada 15 segundos para reconectar de forma transparente al recuperar red.
```

```mermaid
sequenceDiagram
    autonumber
    participant C as PC Cliente / Laptop Jefe
    participant M as mDNS LAN (bonjour-service)
    participant S as PC Principal (Fastify TLS :4820)
    participant T as Malla Tailscale (100.x.y.z)

    Note over C,S: Fase A - Emparejamiento Inicial Seguro (Una sola vez por equipo)
    S->>S: Genera Cert TLS local + Par Ed25519 + Codigo 6 digitos (TTL 5 min)
    C->>M: Descubre servicio _contabcore._tcp.local (o ingreso manual IP)
    M-->>C: Retorna lanEndpoint (:4820)
    C->>S: POST /api/v1/pairing/complete (codigo 6 digitos + deviceId + devicePubKey)
    S-->>C: HTTP 200 + Cert PEM + Endpoints Firmados (lanEndpoint, tailscaleEndpoint)
    C->>C: Valida codigo y fija pinnedCertSha256 en DPAPI (TLS Pinning)

    Note over C,T: Fase B - Conmutacion Automatica Transparente (Oficina y Reuniones Externas)
    par Health-Check Paralelo (Timeout 2,000 ms)
        C->>S: GET /api/v1/health (via LAN, verificando pinnedCertSha256)
    and
        C->>T: GET /api/v1/health (via Tailscale, verificando pinnedCertSha256)
    end
    alt En Oficina Central Piura
        S-->>C: 200 OK (latencia baja) - Usa LAN prioritario y Socket.IO WSS
    else Jefe en Reunion Externa (LAN inalcanzable tras 2 s)
        T-->>C: 200 OK (via WireGuard) - Auto-switch transparente a Tailscale
    else Sin Internet ni LAN
        C->>C: Activa Cache Offline Strictly Read-Only segun rol y re-sondeo cada 15 s
    end
```

### 5.3 Requisitos Físicos, de Red y Eléctricos de la PC Principal (Piura)

| Parámetro de Infraestructura | Requisito Obligatorio en Oficina | Justificación Operativa |
| :--- | :--- | :--- |
| **Conexión Física de Red** | Cable Ethernet Cat5e/Cat6 directo al router/switch de oficina (prohibido operar la PC Principal solo por Wi-Fi) | Estabilidad de paquetes para `10–25` sesiones LAN concurrentes y transferencias `/updates/` sin pérdida por interferencia inalámbrica. |
| **Direccionamiento IP** | Reserva de IP fija en DHCP del router asociada a la dirección MAC de la tarjeta Ethernet | Evita cambios aleatorios de `lanEndpoint` tras reinicios del router en Piura. |
| **Gestión de Energía Windows** | Plan **Alto Rendimiento / Equilibrado** con suspensión de equipo = **Nunca**, hibernación desactivada y disco sin apagado | Garantiza disponibilidad continua para trabajadores remotos y laptop del Jefe aunque nadie toque teclado en oficina. |
| **Protección Eléctrica** | **UPS físico interactivo** (respaldo de batería mínimo `15–20 min` recomendado para PC Principal + router) | Mitiga cortes eléctricos frecuentes en Piura permitiendo ejecutar `graceful shutdown` con `PRAGMA wal_checkpoint(TRUNCATE)`. |
| **Identidad Tailscale** | Cuenta Tailscale dedicada en la PC Principal con arranque automático como servicio del sistema en Windows | Mantiene la IP `100.x.y.z` persistente incluso tras reinicios sin intervención de usuarios contables. |

---

## 6. Arquitectura del Servidor Embebido (Fastify + Socket.IO + SQLite WAL)

### 6.1 Arranque "1-Clic", Operación Silenciosa y Apagado Limpio

El servidor embebido reside dentro del mismo ejecutable de ContabCore Studio cuando el nodo fue configurado como **PC Principal**, ejecutándose dentro de un `UtilityProcess` aislado administrado por el `Main Process`:

1. **Arranque 1-Clic sin Consolas Negras:** Al iniciar sesión Windows (autoarranque en segundo plano configurable) o al abrir la aplicación, el sistema levanta automáticamente SQLite WAL + Fastify + Socket.IO + mDNS sin mostrar ninguna ventana de terminal (`cmd.exe`/`powershell.exe`). En la vista de administración de la PC Principal y en el icono de bandeja (*System Tray*), existe un **único botón grande de encendido/estado** (`Servidor Activo en :4820` / `Iniciar Servidor` / `Detener Servidor`) con indicador SVG verde/ámbar/rojo para diagnóstico visual inmediato por parte de contadores o del Jefe.
2. **Bandeja del Sistema (*System Tray*):** Al cerrar la ventana principal de ContabCore Studio en la PC Principal, el cliente visual se cierra pero el proceso servidor permanece minimizado en la bandeja del sistema (con opción explícita de apagado total para mantenimiento), manteniendo vivos el acceso remoto por Tailscale, la atención LAN y el monitor en segundo plano de USB autorizadas.
3. **Apagado Limpio (*Graceful Shutdown*):** Al recibir `SIGINT`, `SIGTERM`, cierre de Windows (`session-end`) o comando de detención desde el botón 1-clic:
   - Rechaza nuevas escrituras REST y emite aviso `system:server_stopping` por Socket.IO.
   - Espera el drenaje de transacciones SQLite activas (máximo `5,000 ms`).
   - Ejecuta `PRAGMA wal_checkpoint(TRUNCATE);` para volcar íntegramente el archivo `.sqlite-wal` al archivo principal `.sqlite`.
   - Cierra el descriptor de `better-sqlite3` (`db.close()`) y finaliza ordenadamente.

### 6.2 Persistencia SQLite WAL y Apertura Técnica Externa Controlada

- **Configuración Obligatoria de Conexión:**
  - `PRAGMA journal_mode = WAL;`
  - `PRAGMA synchronous = NORMAL;` (o `FULL` configurable en `studio_settings` si no existe UPS)
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA busy_timeout = 5000;`
  - `PRAGMA temp_store = MEMORY;`
  - Todas las mutaciones envueltas en `db.transaction(fn).immediate()` para serializar escrituras determinísticamente dentro del proceso único servidor, eliminando contención `SQLITE_BUSY` para `10–25` usuarios simultáneos.
- **Apertura Controlada Externa (`RF-49`, `RN-15`):**
  - Además de la consola integrada (`integrity_check`, `quick_check`, `wal_checkpoint(TRUNCATE)`, `VACUUM`), Soporte Técnico (`TECH_SUPPORT`) o el Desarrollador conserva la capacidad de localizar la ruta exacta del archivo `.sqlite` (por ejemplo, `%ProgramData%\ContabCoreStudio\data\contabcore.sqlite`) y abrirlo desde **`SQLite CLI`**, **`DB Browser for SQLite`** o **`DBeaver`** en modo de inspección estructural (recomendado en modo solo lectura `?mode=ro` mientras el servidor está activo para no interferir con checkpoints).
  - **Blindaje Criptográfico por Cifrado Selectivo a Nivel de Aplicación:** Aunque un visor externo abra el `.sqlite` completo para revisar tablas, índices, integridad o conteos, las columnas de secretos de la bóveda (`secret_ciphertext`, `secret_iv`, `secret_auth_tag`, `key_wrap_metadata`) almacenan blobs binarios/Base64 cifrados con `AES-256-GCM` cuya llave maestra está protegida por Windows `DPAPI` del contexto autorizado; en consecuencia, ningún visor SQLite externo ni `SELECT` directo puede revelar contraseñas SOL o claves de clientes en texto plano.

### 6.3 Mapa de Endpoints REST Tipados (Fastify v1 sobre HTTPS :4820)

| Grupo Funcional | Rutas Base Principales | Descripción y Control de Acceso |
| :--- | :--- | :--- |
| **Salud y Descubrimiento** | `GET /api/v1/health` · `GET /api/v1/network/endpoints` | Latido para auto-switch `LAN ↔ Tailscale` (`2 s`) y firma `Ed25519` de endpoints actualizados. |
| **Emparejamiento** | `POST /api/v1/pairing/code` · `POST /api/v1/pairing/complete` · `DELETE /api/v1/pairing/devices/:id` | Generación de código 6 dígitos (`SUPERADMIN`/`OPERATIONAL_ADMIN`), validación, entrega de cert y revocación de equipos. |
| **Autenticación y Roles** | `POST /api/v1/auth/login` · `POST /api/v1/auth/refresh` · `POST /api/v1/auth/logout` · `GET /api/v1/users` | Emisión de sesiones JWT/opacas firmadas con `Ed25519`, gestión de los 5 roles y cambio de estado de usuario. |
| **Estudio y Licencias** | `GET/PUT /api/v1/studio/settings` · `GET /api/v1/license/status` · `POST /api/v1/license/activate` | Gestión Marca Blanca (`studio_settings`) y consulta desacoplada a `ILicenseManager` (`PILOT_OPEN` en piloto). |
| **Clientes y Cartera** | `GET/POST /api/v1/clients` · `GET/PATCH /api/v1/clients/:id` · `PATCH /api/v1/clients/:id/lifecycle` · `POST /api/v1/clients/assign` · `GET/POST /api/v1/custom-fields` | CRUD completo, ciclo de vida con **`posible_retorno`** (`RF-08`/`RF-14`), validación Módulo 11, campos dinámicos y asignación masiva de carteras. |
| **Bóveda y Pases Temporales** | `GET /api/v1/vault/client/:id/entries` · `POST /api/v1/vault/client/:id/inject-payload` · `POST /api/v1/vault/client/:id/reveal` · `POST/PATCH /api/v1/passes/*` | Descifrado al vuelo según matriz de rol, emisión efímera para `Blind Auto-Login` (nunca visible en UI de trabajador) y flujo completo de Pases Temporales (`15m`/`30m`/`2h`/`fin_turno`). |
| **Portales y Descargas** | `GET/PUT /api/v1/portals/config` · `POST /api/v1/downloads/register` · `GET /api/v1/downloads/client/:id` | Distribución en caliente de `portals.config.json` (18 accesos) e indexación de constancias archivadas en `Carpeta_Estudio`. |
| **Importador Excel** | `POST /api/v1/importer/commit` · `GET/POST /api/v1/importer/templates` | Commit transaccional atómico con punto de restauración automático previo (`RN-18`) y plantillas reutilizables. |
| **Operación 0-9 y Campañas** | `GET /api/v1/operations/board` · `GET/PUT /api/v1/schedules/:year` · `GET/POST/PATCH /api/v1/campaigns/*` | Tablero `0-9`, semáforo automático, cronogramas SUNAT y cumplimiento con constancia vinculada. |
| **Jerarquía (Hallazgos y Órdenes)** | `GET/POST/PATCH /api/v1/findings/*` · `GET/POST/PATCH /api/v1/orders/*` · `GET /api/v1/reports/executive` | Bandeja trabajador → triaje Contador Principal → escalamiento Jefe, Órdenes Directas prioritarias y tablero ejecutivo. |
| **Sincronización Offline (`read-only`)** | `GET /api/v1/sync/snapshot` · `GET /api/v1/sync/delta?cursor=<seq>` · `GET /api/v1/sync/revocation-check` | Descarga diferencial unidireccional **Servidor → Cliente** filtrada estrictamente por rol y alcance para el Caché Offline `read-only`. |
| **Triple Respaldo y USB Autorizada** | `GET/POST /api/v1/backups/local` · `GET/POST/DELETE /api/v1/backups/usb-devices` · `POST /api/v1/backups/google-drive` · `POST /api/v1/backups/restore` | Exclusivo en PC Principal (`SUPERADMIN` requerido si es excepción); registro de USBs por serial/ID de volumen, sync en segundo plano y restauración verificada. |
| **Auditoría y Diagnóstico SQLite** | `GET /api/v1/audit/events` · `POST /api/v1/admin/sqlite/diagnostic` · `GET /api/v1/admin/sqlite/path` | Lectura inmutable `append-only` (`SUPERADMIN`) y comandos controlados de `TECH_SUPPORT` (`integrity_check`, `VACUUM`, ubicación `.sqlite`). |
| **Actualizaciones LAN** | `GET /updates/latest.yml` · `GET /updates/:filename` | Servidor estático seguro para `electron-updater` en modo `generic` bajo TLS Pinning. |

### 6.4 Catálogo de Eventos en Tiempo Real (`Socket.IO`)

| Evento | Emisor | Receptores | Función Operativa |
| :--- | :---: | :---: | :--- |
| `presence:join` / `presence:leave` | Cliente | Servidor → Todos en línea | Registra y difunde qué usuario abrió la ficha o sesión `WebContentsView` de un RUC y portal específico. |
| `presence:collision_warn` | Servidor | Cliente solicitante | Advierte antes de abrir una segunda sesión simultánea sobre el mismo RUC + portal (`RF-35`). |
| `pass:requested` / `pass:resolved` / `pass:revoked` | Cliente / Servidor | Contadores / Jefe / Solicitante | Notifica solicitud inmediata de Pase Temporal, aprobación con expiración exacta o revocación instantánea. |
| `finding:created` / `finding:escalated` | Cliente | Contador Principal / Jefe | Notifica hallazgos entrantes para triaje y escalamientos depurados al Jefe. |
| `order:issued` / `order:acked` | Jefe / Trabajador | Destinatario / Jefe | Entrega inmediata de Órdenes Directas (`NORMAL`, `URGENTE`, `CRITICA`) y confirmación de acuse/cierre. |
| `backup:usb_detected` / `backup:usb_done` | Servidor (`USB Watcher`) | Sesión `SUPERADMIN` / PC Principal | Notifica conexión de USB autorizada, copia en segundo plano y aviso discreto al validar `SHA-256`. |
| `portals:config_updated` | Servidor | Todos los clientes | Fuerza recarga en caliente de `portals.config.json` en memoria sin reiniciar Electron. |
| `system:update_available` | Servidor | Todos los clientes | Dispara descarga silenciosa de la nueva versión desde `/updates/` vía `electron-updater`. |
| `sync:device_revoked` | Servidor | Dispositivo afectado | Ordena purga inmediata del Caché Offline y cierre forzoso de sesión al revocar un equipo o usuario. |

### 6.5 Monitor Automático de USB Autorizada y Respaldos Sin Privilegios de Admin

1. **Detección de USB Autorizada en Segundo Plano:** En la PC Principal, un observador liviano integrado al `Main Process` monitorea eventos de montaje de unidades removibles en Windows (`DriveType = 2`) sin requerir privilegios de administrador ni consolas visibles. Consulta simultáneamente el serial físico del controlador USB (`Win32_DiskDrive.SerialNumber` / `PNPDeviceID`) y el identificador lógico del volumen (`Win32_LogicalDisk.VolumeSerialNumber`).
2. **Flujo Automático de Respaldo:** Al detectar coincidencia exacta contra la tabla `authorized_usb_devices` registrada por el Jefe (`SUPERADMIN`), encola un trabajador en segundo plano que genera/toma el paquete `.ccbak` cifrado (`AES-256-GCM`), lo escribe mediante archivo temporal atómico hacia la USB, calcula y valida el hash `SHA-256` tras la escritura y emite `backup:usb_done` para mostrar una notificación discreta sin bloquear ningún trámite contable activo.
3. **Bloqueo en PCs Cliente:** Cualquier petición de respaldo local (`POST /api/v1/backups/local`) originada desde una IP o sesión distinta a la PC Principal es rechazada con HTTP `403` salvo que incluya autenticación fresca de un usuario `SUPERADMIN` explícitamente autorizando la excepción (`RF-46`, `RN-14`).

---

## 7. Arquitectura de Auto-Actualización en Red Local y Configuración en Caliente

ContabCore Studio separa estrictamente las actualizaciones del **binario nativo Electron** (poco frecuentes, requieren reinicio controlado) de las actualizaciones de **adaptadores y selectores de portales SUNAT/externos** (frecuentes ante cambios de HTML de SUNAT, aplicadas en caliente sin reiniciar ni cortar sesiones).

### 7.1 Auto-Actualización de Binario 100 % en Red Local (`electron-updater`)

1. **Publicación Local en PC Principal:** El Jefe o Soporte coloca (o descarga una sola vez) el nuevo instalador firmado `ContabCore-Studio-Setup-<version>.exe` junto con su manifiesto `latest.yml` (`sha512` generado en build) en la carpeta protegida `%ProgramData%\ContabCoreStudio\updates\` de la PC Principal.
2. **Anuncio y Descarga TLS-Pinned:** El servidor expone `https://<activeHost>:4820/updates/` (respetando `setCertificateVerifyProc` con `pinnedCertSha256`) y emite el evento Socket.IO `system:update_available`. Las PCs cliente en oficina descargan por LAN (y los remotos por Tailscale) sin saturar la salida a Internet con descargas repetitivas.
3. **Verificación Criptográfica y Rollback Automático:**
   - `electron-updater` verifica obligatoriamente la suma `SHA-512` declarada en `latest.yml` antes de permitir la instalación.
   - Previo a ejecutar el reemplazo binario, el cliente copia la referencia de versión estable previa y crea un marcador `boot_canary.json` (`attempts: 0`, `previousVersion`).
   - Al arrancar la nueva versión, si `Main Process` completa `ready` + verificación de integridad de arranque dentro de `30 segundos`, limpia `boot_canary.json` confirmando éxito.
   - Si el nuevo binario sufre dos caídas consecutivas antes de completar el arranque saludable, el lanzador/instalador ejecuta rollback automático hacia el instalador previo almacenado localmente en caché de actualizaciones (`%LocalAppData%\contabcore-updater\rollback\`), registrando el incidente para soporte técnico.

```mermaid
flowchart TD
    PUB["PC Principal recibe Setup.exe + latest.yml (SHA-512)"] --> NOTIFY["Emite Socket.IO system:update_available"]
    NOTIFY --> CHECK["PC Cliente consulta GET /updates/latest.yml (TLS Pinning)"]
    CHECK --> HASH_NEW{"Version mayor a la instalada?"}
    HASH_NEW -- "No" --> IDLE["Permanece en version actual"]
    HASH_NEW -- "Si" --> DOWNLOAD["Descarga Setup.exe por LAN / Tailscale"]
    DOWNLOAD --> VERIFY{"SHA-512 coincide con latest.yml?"}
    VERIFY -- "No" --> ABORT["Descarta descarga corrupta y alerta en log tecnico"]
    VERIFY -- "Si" --> STAGE["Respalda instalador previo + escribe boot_canary.json"]
    STAGE --> INSTALL["Usuario pulsa Actualizar y Reiniciar (o al cerrar app)"]
    INSTALL --> BOOT{"Arranca sano en hasta 30 s?"}
    BOOT -- "Si" --> CLEAN["Limpia boot_canary.json: Version activa"]
    BOOT -- "No (2 fallos seguidos)" --> ROLLBACK["Rollback automatico a version previa estable"]
```

### 7.2 Actualización en Caliente de Selectores de Portales (`portals.config.json`)

Ante un cambio repentino en el DOM de ingreso de SUNAT SOL, Nueva Plataforma, SIRE, SUNAFIL o AFPnet (`RSK-01` de `DOC-01`):

1. El archivo estructurado `portals.config.json` (que contiene únicamente URLs oficiales, selectores CSS/XPath de usuario/clave/botón enviar, pasos de espera y reglas de detección de error de sesión — jamás contraseñas) se actualiza en la PC Principal desde archivo validado por esquema Zod y firma `Ed25519`/`SHA-256`.
2. El servidor difunde `portals:config_updated` por Socket.IO.
3. Cada cliente descarga `GET /api/v1/portals/config`, valida esquema y firma, reemplaza la configuración en memoria y caché local de UI y aplica los nuevos selectores en la siguiente apertura de `WebContentsView` **sin cerrar la aplicación ni interrumpir otras pestañas activas**.

---

## 8. Diseño del Caché Offline Seguro ("Modo Contingencia" Solo Lectura)

Cuando la laptop del Jefe sale a reuniones sin cobertura de red, o cuando una estación remota pierde conectividad temporalmente hacia la PC Principal, ContabCore Studio conmuta automáticamente al **"Modo Contingencia"**, gobernado por una invariante absoluta: **operación 100 % solo lectura (`read-only`) para todos los roles habilitados**, eliminando por diseño conflictos de escritura distribuida, colisiones de correlativos o duplicación de registros al reconectar.

### 8.1 Matriz de Políticas de Caché Offline por Rol

| Rol | Nivel de Caché Permitido | Contenido Replicado en Disco (Cifrado) | Operaciones Permitidas Offline | Restricción Crítica |
| :--- | :--- | :--- | :--- | :--- |
| **Jefe / Gerente (`SUPERADMIN`)** | `FULL_READONLY` | Cartera completa, atributos tributarios, notas, estado de semáforo, historial reciente y entradas de bóveda cifradas (`DPAPI` + PIN/sesión) | Consulta de fichas, tablero `0-9`, auditoría descargada y acceso de lectura controlada a bóveda autorizada | Cero edición, cero altas/bajas, cero aprobación de pases offline; TTL máximo `72 h` |
| **Contador Principal (`OPERATIONAL_ADMIN`)** | `FULL_READONLY` (si habilitado por Jefe) o `DIRECTORY_ONLY` | Cartera supervisada, tablero `0-9`, semáforo, hallazgos descargados y bóveda de cartera supervisada solo si el Jefe habilitó visibilidad directa | Consulta operativa completa en modo lectura | Prohibido reasignar carteras, aprobar pases o editar fichas sin conexión; TTL máximo `72 h` |
| **Administrativo Remoto (`TRUSTED_REMOTE_ADMIN`)** | `FULL_READONLY` (acotado al alcance autorizado por Jefe) | Únicamente fichas y credenciales dentro de su cartera asignada (o global si fue explícitamente otorgada por Jefe) | Lectura de fichas y consulta al vuelo en memoria dentro de su alcance | Bloqueo estricto de mutaciones y TTL máximo `72 h` |
| **Trabajador Contable (`ACCOUNTANT_WORKER`)** | `DIRECTORY_ONLY` (por defecto) o `DISABLED` | Únicamente directorio básico de su cartera asignada (RUC, Razón Social, último dígito, régimen, pendientes del período) | Consulta de directorio y lista de pendientes | **PROHIBICIÓN ABSOLUTA** de guardar Claves SOL, contraseñas, tokens de bóveda ni datos descifrables en disco |
| **Soporte Técnico (`TECH_SUPPORT`)** | `DISABLED` | Ninguno | Ninguna | No requiere datos contables offline |

### 8.2 Ciclo Criptográfico, Expiración (`TTL`) y Sincronización Unidireccional (`Servidor → Cliente`)

1. **Cifrado de Doble Factor Local en Disco:** Para roles con `FULL_READONLY`, la réplica SQLite/JSON local se cifra íntegramente con `AES-256-GCM` cuya clave se construye combinando un secreto local protegido por **Windows `DPAPI`** (`safeStorage`) y un derivado `PBKDF2-HMAC-SHA256` (`600,000` iteraciones) de la contraseña/PIN del usuario. Sin inicio de sesión válido del usuario en ese equipo Windows exacto, el archivo en disco es ruido criptográfico.
2. **Expiración `TTL` y Purga Automática por Revocación:**
   - Cada snapshot de caché almacena marca de tiempo firmada por el servidor (`issuedAt`, `ttlHours: 72`, `syncCursor`).
   - Si el reloj del dispositivo detecta más de `72 horas` desde la última sincronización verificada con la PC Principal (o manipulación regresiva del reloj respecto al último timestamp monotonicamente guardado), el `Main Process` bloquea la lectura del caché y purga la copia cifrada local (`unlink` + sobrescritura segura).
   - Al recuperar red (o recibir `sync:device_revoked`), antes de mostrar datos al usuario, el cliente consulta `GET /api/v1/sync/revocation-check`. Si el usuario o dispositivo fue revocado o perdió acceso a una cartera, el cliente ejecuta purga total inmediata del caché local.
3. **Sincronización Diferencial Unidireccional (`Servidor → Cliente`):**
   - El servidor mantiene un contador monotónico global de cambios (`sync_seq`).
   - Cada vez que el cliente conectado opera en línea o reconecta tras contingencia, solicita `GET /api/v1/sync/delta?cursor=<lastSyncSeq>`, recibiendo únicamente los registros creados/actualizados/eliminados pertenecientes a su rol y alcance.
   - Al no existir cola de escrituras locales pendientes, la convergencia tras reconectar es determinística, instantánea y libre de conflictos.

---

## 9. Gobernanza de Código Limpio, Capa DRY y Estructura Oficial del Monorepo

### 9.1 Reglas Estrictas de Gobernanza de Código

1. **Límites de Tamaño por Archivo (post-formato Prettier):**
   - Coordinadores, fachadas IPC, controladores de rutas y orquestadores principales: **`< 400–550` líneas** máximo (límite duro de fallo en CI/lint a `550` líneas).
   - Submódulos de dominio, adaptadores de infraestructura y componentes React individuales: **`< 600` líneas** máximo.
   - Excepción única: archivos de diccionario declarativo estático (por ejemplo, definiciones de esquemas iniciales de portales o tablas de cronogramas).
2. **Cero Dependencias Circulares:** La arquitectura impone grafo dirigido acíclico (`DAG`) estricto:
   - `packages/shared` no importa de `apps/desktop`.
   - Dentro de `apps/desktop`: `domain` → `application` → `infrastructure` → `ipc/routes` → `renderer`.
   - Verificado automáticamente en Fase 0 mediante `dependency-cruiser` (falla con código de salida distinto de cero ante cualquier ciclo).
3. **Control Anti-Emojis y Estética Vectorial:** Script verificador en Fase 0 + regla ESLint sobre `apps/desktop/src/renderer/` que rechaza rangos Unicode de emojis en JSX, etiquetas, botones o mensajes de interfaz, imponiendo iconos vectoriales de `lucide-react` o SVGs dedicados.
4. **Higiene de Archivo y Cero Marcadores Incompletos:** Verificación automatizada en repositorio de codificación `UTF-8` sin BOM, saltos de línea `LF` y cero marcadores de código incompleto en `.ts`, `.tsx`, `.sql`, `.json` y `.md`.
5. **Estrategia de Pruebas Aisladas en Directorios Temporales (`Vitest`):**
   - Cada suite de integración (`better-sqlite3`, `ExcelJS`, criptografía, organizador de descargas, backups) crea su propio directorio aislado en `os.tmpdir()` vía `fs.mkdtempSync(prefix)` dentro de `beforeEach` y lo elimina íntegramente en `afterEach`.
   - Las suites que ejercitan SQLite WAL o sistema de archivos se configuran en Vitest en ejecución secuencial controlada por archivo para prevenir interferencia de descriptores en Windows.
   - El script `seed:dev` vive exclusivamente en `scripts/seed-dev.ts` para entornos de desarrollo y queda excluido explícitamente en `electron-builder.yml` del instalador de producción (`RN-02`).

### 9.2 Contenido Obligatorio de la Capa Compartida DRY (`packages/shared`)

| Submódulo en `packages/shared/src/` | Responsabilidad Única Compartida (DRY) | Consumidores |
| :--- | :--- | :--- |
| `tax/ruc-validator.ts` | Validación exacta de `11` dígitos, cálculo del dígito verificador **Módulo 11 SUNAT** y derivación automática e inmutable de `ULTIMO DIGITO` (`0–9`) | Importador Excel, Fastify API, Renderer React, Pruebas |
| `tax/constants.ts` | Catálogos canónicos de regímenes (`RMT`, `RE`, `RG`, `RUS`, `1RA`, `4TA`), estados del ciclo de vida (`EN_TRAMITE`, `ACTIVO`, `SUSPENDIDO_TEMPORAL`, `BAJA_DEFINITIVA`, `BAJA_OFICIO`), variantes `PLAME`, etiquetas (`OMNILIFE`) y catálogo maestro de los 18 portales | Base SQLite, UI Tablero `0-9`, Lanzador, Importador |
| `security/roles-matrix.ts` | Definición de los 5 roles jerárquicos, capacidades permitidas, duraciones cerradas de Pase Temporal (`15 min`, `30 min`, `2 h`, `fin de turno`) y política de Caché Offline | Fastify Auth/RBAC, Main Process IPC, UI React |
| `utils/path-sanitizer.ts` | Saneamiento determinístico de nombres Windows (`\ / : * ? " < > |`, espacios/puntos finales), construcción canónica `Carpeta_Estudio/[RUC] - [RAZON SOCIAL]/[AÑO]/[MM-Mes]/[archivo]` y protección anti *path-traversal* | Interceptor `will-download` (Main), Módulo Descargas, Pruebas |
| `utils/lima-date-currency.ts` | Formateo de fechas en zona horaria `America/Lima`, cálculo de períodos `AAAA-MM`, nombres `MM-Mes` y formato monetario `PEN` (`S/`) | Semáforo Tributario, Campañas, Organizador Descargas, UI |
| `contracts/*.ts` | Esquemas Zod y tipos TypeScript para peticiones REST, contratos IPC, eventos Socket.IO, configuración `studio_settings`, interfaz `ILicenseManager` y manifiesto `portals.config.json` | Fastify, Main Process, Preload, Renderer |

### 9.3 Estructura Oficial del Monorepo

```text
C:\Users\vjuli\Documents\ContabCore_Studio\   (Repo GitHub Fase 0: https://github.com/jader00321/contabcore-studio)
├── .gitignore                                (Blindado en Fase 0 contra .xlsx, .sqlite, .db, .env, llaves y dist)
├── package.json                              (Workspaces npm/pnpm + scripts calidad, dev, build, test, seed:dev)
├── tsconfig.base.json                        (Configuracion TypeScript strict compartida)
├── eslint.config.mjs                         (Reglas estrictas + limite de lineas + bloqueo emojis UI)
├── dependency-cruiser.cjs                    (Validacion DAG cero dependencias circulares)
├── electron-builder.yml                      (Empaquetado instalador unico universal .exe sin seed:dev ni datos reales)
├── datos_prueba_anonimizados\                (Carpeta local ignorada por Git para insumos sinteticos de prueba)
├── docs_maestros\                            (Documentacion maestra v1.x del proyecto)
│   ├── 01_VISION_Y_REQUERIMIENTOS_PRODUCTO.md
│   └── 02_ARQUITECTURA_SISTEMA_Y_RED.md
├── packages\
│   └── shared\                               (Capa compartida DRY sin dependencias de Electron ni Node FS)
│       ├── package.json
│       └── src\
│           ├── contracts\                    (Esquemas Zod + tipos API, IPC, Socket.IO, ILicenseManager)
│           ├── security\                     (Roles, permisos, duraciones Pase Temporal, politicas cache)
│           ├── tax\                          (Validador RUC Modulo 11, ULTIMO DIGITO, regimenes, 18 portales)
│           └── utils\                        (Sanitizador rutas Windows, America/Lima, moneda PEN, trim invisible)
├── apps\
│   └── desktop\                              (Aplicacion Electron Unica Universal)
│       ├── package.json
│       └── src\
│           ├── main\                         (Electron Main Process)
│           │   ├── index.ts                  (Bootstrap app, single-instance lock, lifecycle, System Tray)
│           │   ├── windows\                  (Ventana principal + gestor WebContentsView particionado por RUC)
│           │   ├── security\                 (safeStorage DPAPI, Blind Auto-Login injector, pinning verifier, TLS agent)
│           │   ├── downloads\                (Interceptor will-download hacia arbol Carpeta_Estudio)
│           │   ├── importer\                 (Orquestacion lectura local ExcelJS y dialogos seguros)
│           │   ├── usb\                      (Observador Windows USB autorizada por serial + Volume ID)
│           │   ├── updater\                  (electron-updater generic LAN + boot canary rollback)
│           │   ├── offline\                  (Cache Offline read-only cifrado DPAPI + PIN + TTL + purga)
│           │   └── ipc\                      (Registro modular de handlers IPC tipados por dominio)
│           ├── preload\
│           │   ├── preload-app.ts            (Puente contextBridge para UI React)
│           │   └── preload-portal.ts         (Puente blindado para WebContentsView portales externos)
│           ├── server\                       (UtilityProcess - Servidor Embebido PC Principal)
│           │   ├── index.ts                  (Arranque 1-clic, mDNS bonjour-service, graceful shutdown)
│           │   ├── db\                       (Conexion better-sqlite3 WAL, migraciones, consola diagnostica TECH_SUPPORT)
│           │   ├── crypto\                   (Boveda AES-256-GCM, firmas Ed25519, TLS cert self-gen)
│           │   ├── routes\                   (Endpoints Fastify v1 modulados por dominio + /updates/)
│           │   ├── realtime\                 (Handlers Socket.IO presencia, pases, hallazgos, ordenes, avisos)
│           │   ├── importer\                 (Motor ExcelJS colores/comentarios/Modulo 11/duplicados/commit)
│           │   ├── backups\                  (Paquete .ccbak cifrado, retencion PC Principal, USB, Google Drive v3)
│           │   └── licensing\                (Implementacion PILOT_OPEN y adaptador comercial ILicenseManager)
│           └── renderer\                     (UI React + Vite + Tailwind + Lucide SVG)
│               ├── features\                 (Modulos UI: board-0-9, clients, vault, portals, importer, campaigns, hierarchy, admin)
│               ├── components\               (Componentes UI reutilizables 100 % SVG sin emojis)
│               ├── hooks\                    (Zustand stores, TanStack Query hooks, listener eventos Socket/IPC)
│               └── services\                 (Adaptador llamadas window.contabCore + conmutador Modo Contingencia)
├── scripts\                                  (Scripts de ingenieria - excluidos del instalador productivo)
│   ├── seed-dev.ts                           (Semilla sintetica aislada para PC de desarrollo)
│   └── audit-quality.mjs                     (Verificador BOM, LF, lineas maximas, placeholders y emojis)
└── tests\                                    (Suites Vitest aisladas en os.tmpdir())
    ├── shared\                               (Pruebas Modulo 11, sanitizador rutas, semaforo, contratos)
    ├── server\                               (Pruebas SQLite WAL concurrencia, AES-256-GCM, ExcelJS, backups)
    └── security\                             (Pruebas Blind Auto-Login, TLS pinning, cache read-only TTL)
```

---

## 10. Matriz de Resiliencia ante Fallos y Recuperación Operativa

| ID | Escenario de Fallo | Mecanismo de Detección Automática | Comportamiento Inmediato del Sistema | Procedimiento de Recuperación y Garantía de Datos |
| :--- | :--- | :--- | :--- | :--- |
| **RES-01** | **Corte de Wi-Fi en oficina o desconexión momentánea en laptop externa** | Falla de ping Socket.IO o fallo de sonda en `2,000 ms` durante cambio de interfaz Windows | El conmutador ejecuta sondeo paralelo `LAN ↔ Tailscale`; si no hay red alguna, pasa automáticamente a **Modo Contingencia (`read-only`)** según el rol y re-sondea cada `15 s`. | Al volver la señal Wi-Fi o LAN, reconecta sin cerrar ventanas ni perder trabajo en portales abiertos y sincroniza delta **Servidor → Cliente** (`0` conflictos de escritura). |
| **RES-02** | **Corte eléctrico repentino en oficina de Piura** | Pérdida abrupta de energía o activación de batería de UPS | El UPS da ventana de `15–20 min` para apagado limpio con `PRAGMA wal_checkpoint(TRUNCATE)`. Sin UPS, SQLite conserva integridad ACID mediante el diario `WAL` y las escrituras de descargas/respaldos se realizan vía archivo temporal + renombrado atómico. | Al restaurar energía e iniciar la PC Principal, ejecuta `PRAGMA quick_check` automático previo a abrir Fastify en `:4820` (`0` transacciones confirmadas perdidas). |
| **RES-03** | **Caída temporal de Tailscale en trabajador remoto o laptop del Jefe** | Timeout de sonda Tailscale (`> 2,000 ms`) o estado de interfaz Tailscale caída | Si el equipo está físicamente en Piura, conmuta a LAN automáticamente. Fuera de oficina, activa **Modo Contingencia (`read-only`)** si el rol lo tiene habilitado y muestra aviso no intrusivo de reconexión pendiente. | Al restablecer servicio Tailscale (`100.x.y.z`), valida `pinnedCertSha256`, verifica lista de revocación y retoma operación completa en línea automáticamente. |
| **RES-04** | **Paquete de auto-actualización LAN corrupto o binario fallido al arrancar** | Fallo de verificación `SHA-512` contra `latest.yml`, o dos fallos seguidos de arranque antes de `30 s` registrados en `boot_canary.json` | Rechaza instalación si el `SHA-512` no coincide. Si falló tras actualizar, dispara rollback automático hacia la copia local del instalador previo estable y alerta al Jefe/Soporte. | La PC Cliente vuelve a operar en minutos con la versión estable anterior sin tocar base de datos ni perder acceso al servidor. |
| **RES-05** | **Bloqueo o colisión del puerto `4820` en la PC Principal** | Fastify captura error `EADDRINUSE` al iniciar `UtilityProcess` en puerto `4820` | Verifica si existe otra instancia propia activa mediante `single-instance lock` de Electron; si es otro proceso externo ocupando el puerto, muestra alerta clara en la pantalla 1-clic con diagnóstico del proceso conflictivo sin consolas negras. | Permite liberar el puerto o reasignar puerto alternativo desde configuración administrativa anunciando el nuevo puerto vía mDNS y firma `Ed25519`. |
| **RES-06** | **PC Principal apagada o falla física severa de disco duro en Piura** | Sonda LAN y Tailscale sin respuesta tras reintentos; alerta de latido ausente | Estaciones autorizadas operan en **Modo Contingencia (`read-only`)** hasta por `72 h`; Trabajadores Contables visualizan su directorio básico sin acceso a bóveda hasta restablecer servidor. | El Jefe toma el paquete `.ccbak` cifrado más reciente desde **USB autorizada** o **Google Drive** y ejecuta el Asistente de Restauración Verificada (`SHA-256`) en otra PC Windows de oficina en menos de `15 minutos`. |
| **RES-07** | **Falla de escritura, extracción prematura o extravío de USB autorizada** | Desajuste de hash `SHA-256` posterior a copia, error `EIO` del sistema de archivos o ausencia física de la unidad | Aborta y borra archivo temporal incompleto en la USB sin tocar respaldos anteriores sanos en la USB; emite alerta discreta al Jefe manteniendo intactos el respaldo local rotativo y la copia en Google Drive. | El respaldo local (retención 14 copias en PC Principal) y el respaldo cifrado en Google Drive permanecen íntegros; el Jefe puede revocar el serial de la USB extraviada y registrar una nueva unidad en segundos. |
