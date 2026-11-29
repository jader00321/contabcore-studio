# 05. Diseño UX/UI, Wireframes y Flujos Interactivos — ContabCore Studio

## 1. Metadatos del Documento y Trazabilidad

| Campo | Valor de Especificación |
| :--- | :--- |
| **Proyecto** | **ContabCore Studio** — Plataforma de Escritorio Empresarial Local-First para Estudios Contables Peruanos |
| **Código de Documento** | `DOC-05` (`05_DISENO_UX_UI_Y_FLUJOS_INTERACTIVOS.md`) |
| **Versión** | `v1.0` |
| **Fecha de Emisión** | `2026-11-28` |
| **Estado** | Línea Base Aprobada de Diseño Visual, Wireframes y Flujos Interactivos |
| **Documento Base 1 (SOLO LECTURA)** | `DOC-01 v1.1` (`01_VISION_Y_REQUERIMIENTOS_PRODUCTO.md`) — `SHA-256`: `8826EFBAEF78C89F9017F200E0D18A8A423605D7F4F07C3E407973F5EED5991A` |
| **Documento Base 2 (SOLO LECTURA)** | `DOC-02 v1.0` (`02_ARQUITECTURA_SISTEMA_Y_RED.md`) — `SHA-256`: `8B262D013F509586F9914A50858E1F60DE3A08C44B66A135315D774A7244A290` |
| **Documento Base 3 (SOLO LECTURA)** | `DOC-03 v1.0` (`03_MODELO_DATOS_Y_SEGURIDAD.md`) — `SHA-256`: `702FE353142D4C3D4F4924AAE51A0B4A84D47969F7D8E6D3B8FE3666AD1F90C9` |
| **Documento Base 4 (SOLO LECTURA)** | `DOC-04 v1.0` (`04_MOTOR_MULTIPORTAL_E_IMPORTADOR_EXCEL.md`) — `SHA-256`: `329435B8CDE8222144CA5A3B248398FDCC8E92679E6B2959A1E3B0CE40ABE3CC` |
| **Repositorio GitHub Destino** | `https://github.com/jader00321/contabcore-studio` (inicialización programada en Fase 0) |
| **Estándar de Archivo** | Codificación `UTF-8` sin BOM (`HAS_UTF8_BOM = false`), saltos de línea `LF` (`\n`), cero emojis crudos (`EMOJI_HITS = 0`), cero marcadores incompletos |

### Control de Versiones

| Versión | Fecha | Autoría | Descripción del Cambio |
| :--- | :--- | :--- | :--- |
| `v1.0` | `2026-11-28` | Arquitectura Principal UX/UI para Aplicaciones de Escritorio Empresariales | Emisión inicial completa: sistema de diseño empresarial de alto contraste para jornadas de 8+ horas, catálogo 100 % vectorial `lucide-react`, solución de z-order nativo para `WebContentsView`, mapa de navegación para 5 roles, onboarding 1-clic, wireframes ASCII completos de las 8 pantallas clave, 3 diagramas Mermaid, arquitectura modular `apps/desktop/src/renderer/features/` (`< 400–550` / `< 600` líneas), convención `data-testid` y plan de validación UX `< 5 minutos`. |

### Trazabilidad `1:1` con la Línea Base Certificada (`DOC-01` a `DOC-04`)

| Dominio UX/UI | Requerimientos y Reglas (`DOC-01 v1.1`) | Contratos Técnicos (`DOC-02` / `DOC-03` / `DOC-04`) | Sección en `DOC-05` |
| :--- | :--- | :--- | :---: |
| **Estética Vectorial, Marca Blanca y Ergonomía** | `RF-06`, `RNF-08`, `RNF-09`, `RN-17` | `studio_settings`, Tailwind CSS + `lucide-react`, resolución `WebContentsView` z-order | `2` |
| **Navegación Jerárquica y Teclado Rápido** | `RF-01`, `RNF-08`, `RN-05`, `RN-06` | Matriz de 5 roles (`packages/shared/src/security/roles-matrix.ts`), `before-input-event` | `3` |
| **Arranque 1-Clic, Red Híbrida y Contingencia** | `RF-02`, `RF-03`, `RF-44`, `RN-01`, `RN-13` | `app:get-bootstrap`, `server:toggle-state`, mDNS + Tailscale, `Recovery Key`, caché `read-only` | `4` |
| **Tablero 0-9, Multi-Sesión 18 Portales y Ficha 360** | `RF-08` a `RF-22`, `RF-30`, `RF-35`, `RN-05` a `RN-11` | `clients` (`posible_retorno`, `ultimo_digito`), `WebContentsView` (`persist:ruc_<RUC>`), `vault_entries`, `will-download` | `5` |
| **Importador Universal Excel y Duplicados** | `RF-23` a `RF-29`, `RN-07`, `RN-08`, `RN-18` | Pipeline 4 pasos `ExcelJS`, `import_templates`, `CONSERVAR_A/B`, `FUSIONAR_INTELIGENTE`, `PRE_IMPORT` | `6` |
| **Campañas, Semáforo, Pases y Cadena de Mando** | `RF-17`, `RF-31` a `RF-42`, `RN-16` | `sunat_schedules`, `campaigns`, `campaign_items`, `temp_access_passes`, `findings`, `direct_orders`, Socket.IO | `7` |
| **Administración, Triple Respaldo y Consola SQLite** | `RF-04`, `RF-43`, `RF-45` a `RF-49`, `RN-12`, `RN-14`, `RN-15` | `paired_devices`, `authorized_usb_devices`, `.ccbak`, Google Drive OAuth, `audit_logs`, `sqlite:diagnostic` | `8` |
| **Gobernanza React, `data-testid` y QA UX** | `RNF-10`, `RNF-13`, `RNF-14`, `RNF-08` | `apps/desktop/src/renderer/features/` (`< 400–550` / `< 600` líneas), Vitest + Testing Library | `9`, `10` |

---

## 2. Sistema de Diseño Visual, Iconografía Vectorial Lucide y Reglas de Accesibilidad

### 2.1 Identidad Visual Empresarial, Marca Blanca (`studio_settings`) y Ergonomía de 8+ Horas

ContabCore Studio está diseñado para sesiones continuas de más de `8 horas` diarias durante vencimientos mensuales SUNAT. La interfaz rechaza el exceso ornamental y replica la inmediatez visual de una hoja de cálculo estructurada, corrigiendo su fragilidad mediante jerarquía tipográfica, espaciado constante y contraste WCAG `AA`/`AAA`.

| Token Semántico | Variable CSS / Tailwind | Valor Base (Piloto) | Contraste vs Fondo | Uso Exacto en Interfaz |
| :--- | :--- | :---: | :---: | :--- |
| **Lienzo Base (*App Canvas*)** | `--cc-bg-canvas` | `#F8FAFC` | N/A | Fondo general de aplicación y contenedores neutros (reduce deslumbramiento frente a `#FFFFFF` puro). |
| **Superficie Elevada (*Card / Table*)** | `--cc-bg-surface` | `#FFFFFF` | `1.04:1` sobre canvas | Tarjetas, filas de Tablero `0-9`, cuerpo del Drawer 360 y paneles del Importador. |
| **Superficie Sutil (*Subtle / Header*)** | `--cc-bg-subtle` | `#F1F5F9` | `1.12:1` | Cabeceras fijas de tabla, grupos de dígito `0-9`, barra lateral colapsable y rail de herramientas. |
| **Borde Estructural** | `--cc-border-default` | `#CBD5E1` / `#E2E8F0` | `>= 1.6:1` | Líneas divisorias finas de `1 px` para tablas densas y separación de bloques sin ruido visual. |
| **Texto Primario (*Ink*)** | `--cc-text-primary` | `#0F172A` | `17.4:1` (`AAA`) | Razón social, RUC, montos, etiquetas de control y cabeceras de sección. |
| **Texto Secundario** | `--cc-text-secondary` | `#475569` | `7.1:1` (`AAA`) | Metadatos de fila, fechas de descarga, subtítulos, etiquetas de formulario. |
| **Texto Atenuado / Deshabilitado** | `--cc-text-muted` | `#64748B` | `4.8:1` (`AA`) | Estados `NO_APLICA`, placeholders y botones deshabilitados en `Modo Contingencia`. |
| **Acento Primario (*Marca Blanca*)** | `--cc-brand-primary` | `#1E40AF` (personalizable) | `8.6:1` con `#FFFFFF` | Botón primario, pestaña activa, foco de teclado y barra superior de marca del estudio. |
| **Acento Primario Hover** | `--cc-brand-primary-hover` | `#1D4ED8` | `6.7:1` con `#FFFFFF` | Estado hover de botones primarios y enlaces interactivos. |
| **Acento Tintado Suave** | `--cc-brand-soft` | `#EFF6FF` | `12.8:1` con `#1E40AF` | Resaltado de fila seleccionada por teclado (`↑`/`↓`) y chip de filtro activo. |
| **Éxito / Presentado / Online** | `--cc-status-ok` / `-bg` | `#15803D` / `#DCFCE7` | `5.0:1` (`AA`) | Estado `PRESENTADO`, servidor activo, USB sincronizada, RUC Módulo 11 válido. |
| **Advertencia / Por Vencer / Contingencia** | `--cc-status-warn` / `-bg` | `#B45309` / `#FEF3C7` | `5.0:1` (`AA`) | `POR_VENCER`, diferencias en Consola de Duplicados, banner **Modo Contingencia**, alerta DNI 7 dígitos. |
| **Crítico Hoy** | `--cc-status-due-today` / `-bg` | `#C2410C` / `#FFEDD5` | `5.1:1` (`AA`) | Estado `CRITICO_HOY` del Semáforo Tributario (vencimiento exacto del día en `America/Lima`). |
| **Error / Vencido / Bloqueado** | `--cc-status-danger` / `-bg` | `#B91C1C` / `#FEE2E2` | `6.4:1` (`AA`) | `VENCIDO`, clave `RECHAZADA`, orden `CRITICA`, revocación de dispositivo, errores `#REF!`. |

#### Reglas de Marca Blanca (`studio_settings`) y Densidad Dual
1. **Personalización desde `studio_settings`:**
   - La Top Bar renderiza `logo_path` (SVG/PNG escalado a `28x28 px` con relación de aspecto preservada) junto a `studio_name` y `commercial_brand` configurados en `studio_settings` (`DOC-03`).
   - El acento primario personalizable por estudio admite selección entre 6 paletas sobrias certificadas (Azul Institucional `#1E40AF`, Índigo Contable `#3730A3`, Verde Esmeralda `#047857`, Pizarra Carbón `#334155`, Borgoña Jurídico `#881337`, Petróleo `#0F766E`) o color hexadecimal personalizado validado en vivo contra la regla de contraste WCAG `>= 4.5:1` sobre texto blanco (`#FFFFFF`), bloqueando colores pálidos (como amarillo claro) como fondo de botones primarios. El almacenamiento de preferencia de acento complementa `studio_settings` mediante configuración local/migración aditiva de tema sin alterar los constraints de `001_init.sql`.
2. **Tipografía Tabular:**
   - Fuente UI: `'Inter', 'Segoe UI Variable', 'Segoe UI', sans-serif` (`13 px` en controles y tablas compactas, `14 px` en formularios y texto narrativo).
   - Fuente Monospace Fiscal: `'JetBrains Mono', 'Cascadia Mono', 'Consolas', monospace` con `font-variant-numeric: tabular-nums` en RUCs de `11` dígitos, DNIs de `8` dígitos, códigos de emparejamiento de `6` dígitos, temporizadores de Pases Temporales, rutas de `Carpeta_Estudio`, huellas `SHA-256` y montos en `S/` (`PEN`).
3. **Densidad Dual (`Compacta` vs `Cómoda`):**
   - **Modo Compacto (predeterminado para carteras de `300+` empresas):** altura de fila `34 px`, padding vertical `4 px`, padding horizontal `8 px`, fuente de tabla `12.5 px`. En `1920x1080` muestra entre `20` y `23` clientes simultáneamente sin scroll horizontal.
   - **Modo Cómodo (preferencia local de usuario):** altura de fila `44 px`, padding vertical `8 px`, fuente `13.5 px`.

### 2.2 Catálogo Maestro de Iconografía 100 % Vectorial (`lucide-react`) y Cero Emojis

Cumpliendo estrictamente `RNF-09` y `RN-17`, queda **prohibido** el uso de emojis crudos en JSX, títulos, botones, chips, notificaciones, cabeceras de tabla o documentación de pantallas. Toda señal visual combina **icono SVG de `lucide-react` (`strokeWidth={1.75}`) + etiqueta textual clara + color de alto contraste**.

#### Catálogo A — Roles del Sistema (`5` Roles)

| Rol (`users.role`) | Etiqueta UI | Icono `lucide-react` | Color Token |
| :--- | :--- | :--- | :--- |
| `SUPERADMIN` | `Jefe / Gerente` | `<Crown />` | `--cc-brand-primary` (`#1E40AF`) |
| `OPERATIONAL_ADMIN` | `Contador Principal` | `<BriefcaseBusiness />` | `#0F766E` |
| `TRUSTED_REMOTE_ADMIN` | `Admin. Remoto Confianza` | `<UserCheck />` | `#4338CA` |
| `ACCOUNTANT_WORKER` | `Trabajador Contable` | `<Calculator />` | `#334155` |
| `TECH_SUPPORT` | `Soporte Técnico` | `<Wrench />` | `#6D28D9` |

#### Catálogo B — Ciclo de Vida del Contribuyente (`5` Estados + Bandera `posible_retorno`)

| Estado (`clients.lifecycle_status`) | Etiqueta Badge UI | Icono `lucide-react` | Estilo Visual |
| :--- | :--- | :--- | :--- |
| `ACTIVO` | `Activo` | `<CheckCircle2 />` | Fondo `#DCFCE7`, borde `#86EFAC`, texto `#166534` |
| `EN_TRAMITE` | `En Trámite` | `<Clock3 />` | Fondo `#E0F2FE`, borde `#7DD3FC`, texto `#075985` |
| `SUSPENDIDO_TEMPORAL` | `Suspendido` | `<PauseCircle />` | Fondo `#FEF3C7`, borde `#FCD34D`, texto `#92400E` |
| `SUSPENDIDO_TEMPORAL` + `posible_retorno = 1` | `Posible Retorno` (chip secundario) | `<RotateCcw />` | Fondo `#FFFBEB`, borde punteado `#D97706`, texto `#92400E` |
| `BAJA_DEFINITIVA` | `Baja Definitiva` | `<Ban />` | Fondo `#F1F5F9`, borde `#CBD5E1`, texto `#475569` |
| `BAJA_OFICIO` | `Baja de Oficio` | `<FileX2 />` | Fondo `#FEE2E2`, borde `#FCA5A5`, texto `#991B1B` |

#### Catálogo C — Semáforo Tributario (`6` Estados con Triple Codificación Daltónica)

Ningún estado de vencimiento depende únicamente de rojo/verde. Cada indicador renderiza **fondo + borde + icono SVG único por forma + texto explícito**.

| Estado Semáforo | Regla Temporal (`America/Lima`) | Color Texto / Fondo | Icono `lucide-react` (Forma Distintiva) | Etiqueta Textual Exacta |
| :--- | :--- | :--- | :--- | :--- |
| `PRESENTADO` | Constancia o cierre registrado | `#15803D` / `#DCFCE7` | `<CheckCircle2 />` (Círculo con check) | `Presentado` |
| `NO_APLICA` | Exonerado o no afecto en campaña | `#475569` / `#F1F5F9` | `<MinusCircle />` (Círculo con guion) | `No aplica` |
| `PENDIENTE_LEJANO` | Vence en `> 3` días hábiles | `#0369A1` / `#E0F2FE` | `<CalendarClock />` (Calendario) | `Pendiente` |
| `POR_VENCER` | Vence entre `1` y `3` días | `#B45309` / `#FEF3C7` | `<AlertTriangle />` (Triángulo alerta) | `Por vencer` |
| `CRITICO_HOY` | Vence exactamente hoy (`due_date = hoy`) | `#C2410C` / `#FFEDD5` | `<Flame />` (Llama urgente) | `Vence hoy` |
| `VENCIDO` | `due_date < hoy` sin presentar | `#B91C1C` / `#FEE2E2` | `<XOctagon />` (Octágono con X) | `Vencido` |

#### Catálogo D — Conectividad, Seguridad de Bóveda, Portales y Respaldos

| Concepto Operativo | Icono `lucide-react` | Etiqueta / Tooltip Obligatorio |
| :--- | :--- | :--- |
| Conexión `LAN` Oficina | `<Wifi />` | `LAN Oficina` (latencia en `ms`) |
| Conexión `Remoto Tailscale` | `<ShieldCheck />` + `<Globe />` | `Remoto Tailscale (Cifrado)` |
| `Offline Read-Only` / Modo Contingencia | `<WifiOff />` + `<Eye />` | `Modo Contingencia — Solo Lectura` |
| Acceso Ciego (`Blind Auto-Login`) | `<EyeOff />` + `<Lock />` | `Acceso Ciego Protegido` |
| Pase Temporal Activo / Solicitar | `<KeyRound />` + `<Timer />` | `Pase Temporal Activo (MM:SS)` |
| Credencial Salud `OK` / `RECHAZADA` / `SIN_VERIFICAR` | `<ShieldCheck />` / `<ShieldAlert />` / `<Shield />` | `Clave Verificada` / `Clave Rechazada` / `Sin Verificar` |
| Copiar al Portapapeles (`30 s` auto-wipe) | `<Copy />` + `<Check />` | `Copiar (se limpia en 30 s)` |
| Descarga Archivada / Abrir Carpeta | `<FolderDown />` / `<FolderOpen />` | `Archivado en Carpeta_Estudio` / `Abrir Carpeta` |
| USB Autorizada | `<Usb />` | `USB Autorizada` (serial verificado) |
| Google Drive (`$0/mes`) | `<CloudUpload />` / `<Cloud />` | `Google Drive Cifrado` |
| Respaldo Local PC Principal | `<HardDrive />` | `Respaldo Local (Solo PC Principal)` |
| Presencia en Vivo / Advertencia Colisión | `<Users />` / `<UserCheck />` | `En línea operando portal` |
| Hallazgo / Escalamiento / Orden Directa | `<Flag />` / `<ArrowUpRight />` / `<Megaphone />` | `Hallazgo` / `Escalado a Jefe` / `Orden Directa` |
| Diagnóstico SQLite / Auditoría Inmutable | `<Database />` / `<FileCheck2 />` | `Consola SQLite` / `Auditoría SHA-256` |

### 2.3 Resoluciones Objetivo y Regla Anti-Overflow

Todas las vistas principales de ContabCore Studio deben operar con **cero scroll horizontal en el contenedor de la aplicación** (`overflow-x: hidden` en el Shell; únicamente las matrices extensas de Campañas o Previsualización Excel con > 12 columnas permiten desplazamiento horizontal interno contenido dentro de su tarjeta con primera columna `RUC + Razón Social` fija `sticky left-0`).

| Resolución Ventana Windows | Sidebar Módulos | Top Bar | Tablero `0-9` (Pantalla 1) | Espacio Multi-Sesión (Pantalla 2) |
| :--- | :--- | :--- | :--- | :--- |
| **`1280 x 720`** (Mínima) | Colapsada por defecto a `64 px` (expandible como overlay protegido) | `52 px` alto; buscador compacto `280 px` | `1,216 px` útiles: oculta columnas secundarias (`Teléfono`, `F. Inicio`) accesibles en Ficha 360; mantiene `Dígito`, `RUC`, `Razón Social`, `Régimen`, `Semáforo`, `Presencia`, `Lanzar`. | `portalViewportRect`: `956 x 592 px` + Rail herramientas compacto `260 px` (plegable a `40 px` para dar `1,176 px` al portal). |
| **`1366 x 768`** (Laptop Estándar) | Colapsada `64 px` por defecto; texto completo al expandir `216 px` | `54 px` alto; buscador `340 px` | `1,302 px` útiles: agrega columna `Responsable` y `Etiquetas`. | `portalViewportRect`: `1,022 x 638 px` + Rail herramientas `280 px`. |
| **`1920 x 1080`** (Monitor Oficina) | Expandida por defecto `228 px` | `56 px` alto; buscador `440 px` | `1,692 px` útiles: todas las columnas clave + Drawer 360 acoplable de `560 px` sin comprimir legibilidad. | `portalViewportRect`: `1,412 x 948 px` + Rail herramientas `280 px` abierto simultáneamente. |

### 2.4 Solución Arquitectónica Definitiva al Z-Order Nativo de `WebContentsView` en Electron

En Electron `33.x`, las vistas nativas `WebContentsView` de los portales SUNAT/externos se componen a nivel de sistema operativo **por encima** del DOM HTML/CSS del `Renderer` cuando comparten coordenadas dentro de `BaseWindow`. Consecuentemente, un modal React, el buscador `Ctrl+K`, un dropdown de la Top Bar o la pantalla de bloqueo `Ctrl+L` con `z-index: 9999` quedaría visualmente oculto detrás de SUNAT si ocupase el mismo rectángulo.

Para garantizar **cero oclusión y seguridad hermética** sin abandonar `WebContentsView`:

1. **Aislamiento Geométrico en Reposo (`ResizeObserver` → `portal:resize-bounds`):**
   - En la Pantalla 2, el `Renderer` renderiza un contenedor vacío `[data-testid="portal-viewport-anchor"]` estrictamente separado de la Top Bar (`56 px`), la Sidebar (`64–228 px`), la Barra de Pestañas de Empresa (`40 px`), el Banner Contextual superior (`36 px`) y el Rail Lateral de Herramientas Contables (`280 px`).
   - Un `ResizeObserver` calcula `getBoundingClientRect()` exacto en píxeles enteros (`Math.round`) y sincroniza vía IPC `portal:resize-bounds` hacia `Main Process` (`activeView.setBounds(rect)`).
   - **Resultado:** En operación normal (`95 %` del tiempo), todos los botones de los 18 portales, `"Re-inyectar credenciales"`, `"Archivar PDF en Expediente"`, `"Solicitar Pase Temporal"` y los banners de CAPTCHA/descarga viven **fuera** del rectángulo nativo del portal y nunca compiten por `z-order`.
2. **Protocolo Coordinado de Ocultamiento ante Overlays (`OverlayOcclusionGuard`):**
   - Se implementa un contexto global `OverlayOcclusionProvider` en React que envuelve a cualquier overlay capaz de invadir el viewport central: Buscador `Ctrl+K`, Popover de Notificaciones, Menú de Usuario/Servidor, Drawer 360 cuando se abre encima del portal, Modal de Solicitud de Pase, Diálogo Anti-Colisión, Reporte de Clave Inválida y Pantalla de Bloqueo `Ctrl+L`.
   - **Secuencia determinística antes de montar el overlay:**
     1. El componente overlay llama síncronamente a `acquireOcclusion(overlayId)` antes de pintar su backdrop.
     2. `Renderer` invoca `window.contabCore.portal.setOverlayState({ occluded: true, reason })`.
     3. `Main Process` ejecuta `activePortalView.setVisible(false)` en menos de `16 ms` (**sin destruir** la instancia `WebContentsView` ni cerrar la sesión en SUNAT) y confirma el ACK al `Renderer`.
     4. Dentro de `[data-testid="portal-viewport-anchor"]`, el `Renderer` muestra un lienzo neutro seguro (`bg-slate-100` con icono `<Shield />` y texto `"Vista de portal pausada temporalmente mientras completa la acción"` — sin exponer jamás capturas de pantalla si el usuario opera en Acceso Ciego).
     5. Al cerrar el overlay (`Esc`, clic fuera o confirmar), cuando el contador de overlays activos llega a `0`, `Renderer` llama `setOverlayState({ occluded: false })` y `Main Process` restablece `activePortalView.setVisible(true)` + `setBounds(rect)` en `< 16 ms`, manteniendo intacto el formulario de SUNAT o SIRE.
3. **Captura Global de Atajos dentro de `WebContentsView` (`before-input-event`):**
   - Cuando el foco del teclado reside dentro de la página de SUNAT, los eventos `keydown` no llegan al `window` de React. Por ello, `Main Process` registra `view.webContents.on('before-input-event', ...)` en cada portal para interceptar `Ctrl+K`, `Ctrl+L`, `Ctrl+1..9`, `Ctrl+Shift+R`, `Ctrl+B` y `Esc` (cuando hay un overlay abierto), ejecutando `event.preventDefault()` y enviando `shortcut:triggered` por `event:push` al `Renderer`. Así, `Ctrl+K` y `Ctrl+L` funcionan en `< 50 ms` incluso mientras el contador escribe dentro del portal SUNAT.

---

## 3. Mapa de Navegación por Rol y Atajos de Teclado

### 3.1 Árbol de Navegación y Visibilidad por los 5 Roles (`Diagrama Mermaid 1`)

```mermaid
flowchart LR
    LOGIN["Inicio de Sesion / Desbloqueo PIN"] --> ROLE{"Rol Autenticado"}

    ROLE -- "SUPERADMIN (Jefe)" --> NAV_BOSS["Navegacion Global Completa"]
    ROLE -- "OPERATIONAL_ADMIN (Contador Principal)" --> NAV_CPA["Navegacion Operativa + Triaje"]
    ROLE -- "TRUSTED_REMOTE_ADMIN (Admin Remoto)" --> NAV_ADMIN["Navegacion Alcance Asignado/Global"]
    ROLE -- "ACCOUNTANT_WORKER (Trabajador)" --> NAV_WORKER["Navegacion Estricta Mi Cartera"]
    ROLE -- "TECH_SUPPORT (Clave Tecnica)" --> P8_TECH["Pantalla 8B: Consola Diagnostica SQLite"]

    NAV_BOSS --> P1["Pantalla 1: Tablero 0-9 y Cartera"]
    NAV_BOSS --> P2["Pantalla 2: Multi-Sesion WebContentsView"]
    NAV_BOSS --> P4["Pantalla 4: Importador Excel 4 Pasos"]
    NAV_BOSS --> P5["Pantalla 5: Campanas y Semaforo"]
    NAV_BOSS --> P6_BOSS["Pantalla 6C: Decisiones + Ordenes Directas"]
    NAV_BOSS --> P7["Pantalla 7: Admin, Red, Backups y Updates"]
    NAV_BOSS --> P8_AUD["Pantalla 8A: Auditoria SHA-256"]

    NAV_CPA --> P1
    NAV_CPA --> P2
    NAV_CPA --> P4
    NAV_CPA --> P5
    NAV_CPA --> P6_CPA["Pantalla 6B: Pases Temporales + Triaje + Asignacion"]
    NAV_CPA --> P7_OP["Pantalla 7 (Acotada): Codigo Pairing + Backup PC Principal"]

    NAV_ADMIN --> P1
    NAV_ADMIN --> P2
    NAV_ADMIN --> P5
    NAV_ADMIN --> P6_ADM["Pantalla 6A (Acotada): Hallazgos y Ordenes"]

    NAV_WORKER --> P1_W["Pantalla 1: Solo Mi Cartera (Acceso Ciego)"]
    NAV_WORKER --> P2_W["Pantalla 2: Portales Aislados + Solicitar Pase"]
    NAV_WORKER --> P5_W["Pantalla 5: Mis Vencimientos y Evidencias"]
    NAV_WORKER --> P6_W["Pantalla 6A: Mis Ordenes, Hallazgos y Pases"]

    P1 --> P3["Pantalla 3: Drawer Ficha 360"]
    P1_W --> P3_W["Pantalla 3: Ficha 360 (Boveda Bloqueada)"]
    P5 --> P3
    P5_W --> P3_W
```

### 3.2 Matriz Detallada de Rutas de Sidebar y Capacidades por Rol

| Ruta / Ítem de Barra Lateral | Icono `lucide-react` | `SUPERADMIN` | `OPERATIONAL_ADMIN` | `TRUSTED_REMOTE_ADMIN` | `ACCOUNTANT_WORKER` | `TECH_SUPPORT` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`Tablero 0-9`** (`/board`) | `<LayoutGrid />` | Total + Filtros globales | Total o supervisada | Según `secret_scope` | **Solo Mi Cartera** (bloqueado) | Oculto |
| **`Multi-Sesión`** (`/workspace`) | `<AppWindow />` | Directo / En memoria | Directo (si habilitado) o Ciego | Directo en su alcance | **Acceso Ciego** (o Pase activo) | Oculto |
| **`Campañas y Semáforo`** (`/campaigns`) | `<CalendarCheck2 />` | Crea, edita y cronogramas | Crea, edita y cronogramas | Consulta / Vincula | Vincula sus constancias | Oculto |
| **`Centro Jerárquico`** (`/hierarchy`) | `<GitBranch />` | Decisiones + Emitir Órdenes | Pases + Triaje + Asignación | Reportar / Órdenes | Órdenes + Hallazgos + Mis Pases | Oculto |
| **`Importador Excel`** (`/importer`) | `<FileSpreadsheet />` | Completo + Commit | Completo + Commit | Oculto | Oculto | Oculto |
| **`Administración y Backups`** (`/admin`) | `<Settings2 />` | Control Total (Marca Blanca, USB, Drive, Revocar) | Código Emparejamiento + Trigger Backup en PC Principal | Oculto | Oculto | Oculto |
| **`Auditoría Inmutable`** (`/audit`) | `<FileCheck2 />` | Global + Verificador SHA-256 | Operativa de su equipo | Oculto (solo propio en perfil) | Oculto | Oculto |
| **`Consola SQLite`** (`/sqlite-console`) | `<Database />` | Solo supervisión estado | Oculto | Oculto | Oculto | **Pantalla principal única** |

### 3.3 Catálogo Completo de Atajos de Teclado de Alta Productividad

| Atajo de Teclado | Ámbito de Acción | Comportamiento Exacto | Criterio de Seguridad / Z-Order |
| :--- | :--- | :--- | :--- |
| **`Ctrl + K`** | Global (incluso dentro de `WebContentsView`) | Abre el **Buscador Universal Omni-Search** (`RUC`, `Razón Social`, `DNI`, `Etiqueta` o comando rápido como `"Importar Excel"` / `"Emitir Orden"`). | Activa `OverlayOcclusionGuard` ocultando temporalmente el `WebContentsView` mientras está abierto. |
| **`Enter` o `Doble Clic`** | Fila enfocada en Tablero `0-9` / Omni-Search | Lanza inmediatamente `SUNAT_SOL` (o portal primario según régimen `4TA`) en Espacio Multi-Sesión. | Verifica presencia anti-colisión antes de abrir; ejecuta `Blind Auto-Login` en `ACCOUNTANT_WORKER`. |
| **`Shift + Enter`** | Fila enfocada en Tablero `0-9` | Abre la **Ficha Integral 360°** del contribuyente en Drawer derecho (`560 px`). | Si está en `Multi-Sesión`, activa `OverlayOcclusionGuard`. |
| **`Ctrl + 1` a `Ctrl + 8`** | Espacio Multi-Sesión (o Global con pestañas) | Cambia instantáneamente a la pestaña de empresa abierta `1..8` (`< 50 ms` para activas; despierta hibernadas `7–8`). | Interceptado por `before-input-event` para que el portal no lo bloquee. |
| **`Ctrl + 9`** | Espacio Multi-Sesión | Salta directamente a la **última pestaña** de empresa abierta. | Misma intercepción prioritaria en `Main Process`. |
| **`Ctrl + Shift + R`** | Espacio Multi-Sesión activo | Ejecuta **"Re-inyectar credenciales"** en el formulario actual del portal sin recargar dominio completo ni revelar clave. | Registra evento `BLIND_REINJECT` en `audit_logs`. |
| **`Ctrl + W`** | Espacio Multi-Sesión activo | Cierra la pestaña de portal activa, libera presencia en vivo y vuelve a la pestaña previa o al Tablero `0-9`. | Ejecuta limpieza de caché HTTP (`ses.clearCache()`). |
| **`Ctrl + L`** | Global (máxima prioridad) | Bloquea instantáneamente la sesión mostrando la **Pantalla de Bloqueo Rápido por PIN**. | Oculta `WebContentsView`, limpia portapapeles si contiene secreto copiado y oculta cualquier texto revelado. |
| **`Ctrl + B`** | Global / Espacio Multi-Sesión | Colapsa o expande la barra lateral de módulos (en Tablero) o el rail lateral de herramientas (en Multi-Sesión). | Dispara `ResizeObserver` ajustando `portalViewportRect` limpiamente. |
| **`↑` / `↓` y `Tab`** | Tablero `0-9` / Omni-Search / Consola Duplicados | Desplazamiento fluido de filas estilo Excel sin necesidad de usar el mouse. | Mantiene foco visual claro (`ring-2 ring-blue-600`). |
| **`Esc`** | Cualquier overlay activo | Cierra Omni-Search, modal, popover o Drawer activo y restaura visibilidad del `WebContentsView`. | Si está en Pantalla de Bloqueo `Ctrl+L`, no cierra: exige PIN válido. |

---

## 4. Onboarding 1-Clic, Shell Persistente y Estados de Red / Modo Contingencia

### 4.1 Asistente de Primer Arranque (Onboarding Técnico 1-Clic — Cero Consolas Negras)

Al abrir ContabCore Studio por primera vez en una PC limpia sin base configurada (`bootstrap.isConfigured === false`), se muestra el asistente unificado sin ventanas negras de terminal ni scripts manuales.

```text
+------------------------------------------------------------------------------------------------------+
|  [ContabCore Studio]  Asistente de Configuracion Inicial (v1.0)                     [ Modo: PILOT_OPEN ]|
+------------------------------------------------------------------------------------------------------+
|                                                                                                      |
|          Bienvenido a ContabCore Studio. Seleccione como operara este equipo Windows:                |
|                                                                                                      |
|   +--------------------------------------------+    +--------------------------------------------+   |
|   |  <Server />  CONFIGURAR COMO PC PRINCIPAL  |    |  <Laptop />  CONECTAR COMO PC DE TRABAJO   |   |
|   |              (Servidor de Oficina)         |    |              (Cliente LAN o Remoto)        |   |
|   |                                            |    |                                            |   |
|   |  * Aloja la base SQLite WAL y la Boveda    |    |  * Se conecta a la PC Principal en oficina |   |
|   |  * Recomendado en PC fija con cable LAN    |    |    o mediante red segura Tailscale ($0/mes)|   |
|   |  * Opera tambien como estacion contable    |    |  * Ideal para contadores y laptop del Jefe |   |
|   |                                            |    |                                            |   |
|   |      [ Configurar PC Principal -> ]        |    |       [ Conectar a PC Principal -> ]       |   |
|   +--------------------------------------------+    +--------------------------------------------+   |
|                                                                                                      |
|   ------------------------------------------------------------------------------------------------   |
|   <RotateCcw /> Desea recuperar un estudio tras falla fisica?  [ Restaurar desde Respaldo (.ccbak) ] |
+------------------------------------------------------------------------------------------------------+
```

#### Rama A — Configuración como PC Principal (`SERVER_MAIN`)
1. **Paso 1 — Identidad del Estudio y Ruta de Descargas (`studio_settings`):**
   - Campos: `Razón Social / Nombre del Estudio` (`studio_name`), `RUC del Estudio` (`studio_ruc`, validación Módulo 11 opcional), `Nombre Comercial en Ventana` (`commercial_brand`), selector de imagen `Logotipo` (`logo_path`), selector de carpeta Windows nativa para `downloads_root_path` (ejemplo predeterminado `C:\Estudio_Archivos_Tributarios`, verificando permisos de escritura en tiempo real).
2. **Paso 2 — Creación del Administrador Principal (`SUPERADMIN`):**
   - Campos: `Nombre Completo`, `Usuario`, `Contraseña Maestra` (indicador de robustez en vivo), `PIN Rápido de 4 a 6 dígitos` (para `Ctrl+L`), y campo opcional **"Establecer Clave Técnica Inicial (`TECH_SUPPORT`)"**.
3. **Paso 3 — Generación y Confirmación Obligatoria de la `Recovery Key` Física del Jefe:**
   - El `Main Process` genera la `VMK` (`256 bits`) envuelta con Windows `DPAPI` (`vmk.dpapi`) y muestra la **Recovery Key** formateada en 8 grupos legibles (`XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX`).
   - Incluye botones **`<Printer /> Imprimir Hoja de Resguardo`** y **`<Copy /> Copiar (autolimpieza 30 s)`**, más una compuerta de verificación obligatoria: el usuario debe marcar *"Confirmo que guardé la Recovery Key fuera de esta PC"* e ingresar los **últimos 4 caracteres** de la llave para habilitar el paso final.
4. **Paso 4 — Encendido Silencioso 1-Clic:**
   - Ejecuta la migración `001_init.sql` (modo `WAL`, `portal_definitions` con los 18 portales y `license_state = PILOT_OPEN` sin datos de prueba), inicia Fastify TLS `:4820` + Socket.IO + mDNS dentro de `UtilityProcess` sin consolas negras, y presenta dos acciones inmediatas: **`<FileSpreadsheet /> Importar Libro Excel Ahora`** o **`<LayoutGrid /> Ir al Tablero 0-9`**.

#### Rama B — Conexión como PC de Trabajo (`CLIENT_LAN` / `CLIENT_REMOTE` / `CLIENT_HYBRID_BOSS`)
1. **Paso 1 — Descubrimiento Automático o Conexión Manual:**
   - Escanea en vivo vía mDNS (`_contabcore._tcp.local`) mostrando tarjetas clicables de servidores hallados (`<Wifi /> Estudio Contable Piura — 192.168.1.50:4820`).
   - Debajo ofrece entrada manual directa para conexión remota (`IP LAN fija o IP Tailscale 100.x.y.z` + puerto `4820`), junto al selector de perfil del equipo (`Estación Oficina LAN`, `Trabajador Remoto`, `Laptop Híbrida del Jefe 50/50`).
2. **Paso 2 — Código de Emparejamiento de 6 Dígitos y Verificación TLS Pinning:**
   - Campo numérico de 6 cajas individuales (`[_][_][_][_][_][_]`) con indicador de intentos restantes (`3` máx) y estado en vivo de verificación criptográfica (`<ShieldCheck /> Huella TLS Verificada y Fijada en DPAPI`).
   - Al completar `POST /api/v1/pairing/complete`, persiste `pinnedCertSha256` + endpoints firmados (`lanEndpoint`, `tailscaleEndpoint`) y transiciona a la pantalla de inicio de sesión.

### 4.2 Shell Persistente, Barra Superior (`Top Bar`) y Banner de Modo Contingencia

```text
+------------------------------------------------------------------------------------------------------+
| [Logo] Estudio Contable Piura  |  [<Search /> Buscar RUC, Empresa, DNI o Comando... (Ctrl+K)]        |
|        (Top Bar 56 px)         |  [<Wifi /> LAN 2ms] [<Server /> Servidor:4820 (6 PCs)] [<Bell /> 3] |
|                                |  [<Lock /> PIN (Ctrl+L)]  [J. Mendoza - SUPERADMIN v]               |
+======================================================================================================+
| <WifiOff /> MODO CONTINGENCIA - SOLO LECTURA | Ultima sync: hace 12 min | Cache valido: 71h 48m     |
| (Solo visible cuando LAN y Tailscale fallan)                              [ Reintentar Conexion ]    |
+------+-----------------------------------------------------------------------------------------------+
| Side |                                                                                               |
| bar  |                                                                                               |
| 64px |                        AREA DE CONTENIDO ACTIVA (PANTALLAS 1 A 8)                             |
| o    |                                                                                               |
| 228  |                                                                                               |
| px   |                                                                                               |
+------+-----------------------------------------------------------------------------------------------+
```

#### Comportamiento Estricto de los Controles del Shell
1. **Buscador Universal (`Ctrl + K`):** Modal centrado (`640 px` ancho) con `OverlayOcclusionGuard` activo. Permite saltar en `< 50 ms` a: cualquier cliente por RUC/Razón Social/DNI/etiqueta (`Enter` → abre portal, `Shift+Enter` → abre Ficha 360), cualquier portal de los 18 accesos directos, o cualquier pantalla administrativa autorizada para el rol actual.
2. **Indicador de Transporte en Vivo (Top Bar):**
   - `<Wifi /> LAN Oficina (2 ms)` en verde `#15803D`: conectado directamente por red cableada/Wi-Fi de Piura.
   - `<ShieldCheck /> Remoto Tailscale (34 ms)` en azul `#0369A1`: auto-switch transparente activo para trabajador remoto o laptop del Jefe fuera de oficina.
   - `<WifiOff /> Offline — Solo Lectura` en ámbar `#B45309`: dispara inmediatamente el **Banner Persistente de Modo Contingencia**.
3. **Botón 1-Clic de Estado del Servidor (Solo PC Principal):**
   - Visible únicamente cuando el equipo opera como `SERVER_MAIN`. Muestra `<Server /> Activo :4820 · 6 PCs`. Al hacer clic abre popover compacto con: botón grande **`Detener / Iniciar Servidor`**, IP LAN actual, IP Tailscale actual y acceso directo **`Generar Código 6 Dígitos`**. Si ocurre error `EADDRINUSE` (`RES-05`), muestra diálogo claro sin consolas negras para diagnosticar o cambiar puerto.
4. **Centro de Notificaciones en Tiempo Real (`Socket.IO`):**
   - Agrupa en 3 pestañas internas: *Urgentes* (Pases Temporales solicitados, Órdenes Directas recibidas, vencimientos `CRITICO_HOY`), *Operativas* (Hallazgos escalados, constancias descargadas) y *Sistema* (Sync USB autorizada completada, actualización LAN disponible con botón **`Actualizar y Reiniciar`**).
5. **Comportamiento Estricto en Modo Contingencia (`read-only` Offline — `RF-44`, `RN-13`):**
   - Cuando el banner ámbar **`MODO CONTINGENCIA — SOLO LECTURA`** está activo:
     - **Botones deshabilitados globalmente (`disabled` + tooltip `"No disponible en Modo Contingencia — Solo Lectura"`):** Crear/Editar cliente, Cambiar Ciclo de Vida, Importar Excel, Lanzar Portal con `Blind Auto-Login` (para `ACCOUNTANT_WORKER`), Solicitar/Aprobar Pase Temporal, Emitir Orden Directa, Crear Hallazgo, Marcar Campaña Presentada, Asignar Carteras, Crear Backup/Restaurar.
     - **Habilitado en Solo Lectura:**
       - `ACCOUNTANT_WORKER` (`DIRECTORY_ONLY`): Navegar Tablero `0-9` básico de su cartera asignada, consultar Ficha 360 (sin sección de contraseñas), revisar sus pendientes y descargar/abrir constancias ya existentes localmente en disco si están en su equipo.
       - `SUPERADMIN` / `OPERATIONAL_ADMIN` autorizado / `TRUSTED_REMOTE_ADMIN` (`FULL_READONLY`): Consultar toda su cartera autorizada, notas, historial, semáforo local en caché y visualizar/copiar secretos del caché cifrado `DPAPI + PIN` (`TTL 72 h`) con autolimpieza de portapapeles a `30 s`.
     - **Purga Automática (`TTL` / Revocación):** Si al vencer las `72 h` o al reconectar se detecta revocación (`sync:device_revoked`), la UI muestra pantalla modal bloqueante limpia informando cierre de sesión y purga física completada del caché local.

---

## 5. Pantallas Operativas Principales: Tablero 0-9, Espacio Multi-Sesión y Ficha 360

### 5.1 Pantalla 1 — Tablero Operativo Diario `0–9` y Cartera de Clientes

```text
+------------------------------------------------------------------------------------------------------+
|  TABLERO OPERATIVO DIARIO (Periodo: [ 2026-11 v ] | Cronograma: [ General SUNAT v ])                 |
+------------------------------------------------------------------------------------------------------+
|  Pestanas: [ (*) Activos (78) ] [ En Tramite (29) ] [ Renta 4ta (32) ] [ Suspendidos y Bajas (296) ] |
|            [x] Solo Mi Cartera (Oculto/Fijo para Trabajador)   Vista: [ (*) Grupos 0-9 | Tabla ]     |
+------------------------------------------------------------------------------------------------------+
|  Filtros: [Buscar RUC/Nombre/DNI...] [Regimen v] [PLAME v] [SIRE v] [Etiqueta v] [Semaforo v] [Resp] |
|  Chip Contextual (en Suspendidos): [ ] Solo Posible Retorno (posible_retorno = 1)                    |
+------------------------------------------------------------------------------------------------------+
|  v  DIGITO 0  |  Vence: 14-Dic-2026  |  8 empresas (5 Presentadas, 2 Por Vencer, 1 Vencida)          |
|  +-----+--------------+-----------------------------+------+-------+----------+-----------+--------+ |
|  | Dig | RUC          | Razon Social / Etiquetas    | Reg. | Oblig | Semaforo | Presencia | Accion | |
|  +-----+--------------+-----------------------------+------+-------+----------+-----------+--------+ |
|  |  0  | 20000000010  | COMERCIAL NORTE PIURA SAC   | RMT  | SIRE  | [!] Por  | Ana M.    | [Lanz] | |
|  |     |              | [PRICO] [OMNILIFE]          |      | PLAME | vencer   | en SIRE   | [360]  | |
|  +-----+--------------+-----------------------------+------+-------+----------+-----------+--------+ |
|  |  0  | 20000000020  | SERVICIOS LOGISTICOS GRAU   | RG   | SIRE  | [X] Clave| Libre     | [Lanz] | |
|  |     |              | [! Clave Rechazada]         |      |       | Rechazada|           | [360]  | |
|  +-----+--------------+-----------------------------+------+-------+----------+-----------+--------+ |
|  >  DIGITO 1  |  Vence: 15-Dic-2026  |  9 empresas (9 Presentadas)                          [Al Dia]|
|  v  DIGITO 2  |  Vence: 16-Dic-2026  |  7 empresas (1 Vence hoy, 6 Pendientes)                       |
+------------------------------------------------------------------------------------------------------+
|  Tip: Doble clic o [Enter] lanza SUNAT SOL | [Shift+Enter] abre Ficha 360 | [>] Menu 18 Portales     |
+------------------------------------------------------------------------------------------------------+
```

#### Especificación Interactiva de Pantalla 1
1. **Alternador de Vista (`Grupos 0-9` vs `Tabla Dinámica`):**
   - **`Grupos 0-9` (Predeterminada):** Agrupa automáticamente los clientes por `clients.ultimo_digito` (`0` al `9`). Cada cabecera de bloque muestra: número de dígito, fecha oficial exacta de vencimiento para el período consultado según `sunat_schedules`, barra de avance mini (`Presentados / Total`) y botones rápidos para expandir o colapsar los 10 bloques. Elimina las franjas divisorias rojas y rellenos amarillos manuales del Excel heredado.
   - **`Tabla Dinámica`:** Lista plana virtualizada (`@tanstack/react-virtual`) para ordenar por cualquier columna y ejecutar selección múltiple (reasignación masiva de carteras o etiquetas por `OPERATIONAL_ADMIN` / `SUPERADMIN`).
2. **Pestañas Superiores y Bandera `posible_retorno`:**
   - `Activos`: `lifecycle_status = 'ACTIVO'`.
   - `En Trámite`: `lifecycle_status = 'EN_TRAMITE'`. Muestra badge `SIN RUC` en filas con `ruc IS NULL` y badge ámbar `<Clock3 /> > 30d` cuando supera `studio_settings.en_tramite_alert_days`.
   - `Renta 4ta`: `regimen = '4TA'` y `lifecycle_status IN ('ACTIVO', 'EN_TRAMITE')`, mostrando columna `DNI Titular` (`dni_titular`) y par `DNI + Clave`.
   - `Suspendidos y Bajas`: `lifecycle_status IN ('SUSPENDIDO_TEMPORAL', 'BAJA_DEFINITIVA', 'BAJA_OFICIO')`. Despliega el chip de filtro rápido **`<RotateCcw /> Posible Retorno`** (`posible_retorno = 1`), permitiendo a `SUPERADMIN` y `OPERATIONAL_ADMIN` aislar en un clic los clientes recuperables comercialmente.
   - `Solo Mi Cartera`: Toggle superior; para `ACCOUNTANT_WORKER` aparece fijo y bloqueado en activo (`RN-05`).
3. **Interacciones por Fila:**
   - **Doble Clic / `Enter`:** Si no hay colisión activa, lanza `SUNAT_SOL_BUZON` (o `SUNAT_SOL_SEE` para `4TA`) en la Pantalla 2.
   - **Botón `Lanzador Rápido` (`[Lanz v]`):** Despliega menú categorizado de los 18 portales; si se elige `#16`, permite elegir directo `RNP / OSCE` o `SENCICO`.
   - **Presencia en Vivo y Diálogo Anti-Colisión (`RF-35`):** Si otro usuario figura operando el mismo `client_id` + `portal_code` (ej. `<Users /> Ana M. en SIRE`), al intentar abrirlo se muestra el **Diálogo Modal Anti-Colisión** (protegido por `OverlayOcclusionGuard`) con dos opciones: **`Cancelar y Volver`** (recomendado) o **`Abrir de Todas Formas (Asumo riesgo de expulsar sesión SUNAT)`**.
   - **Indicador de Salud de Clave (`RECHAZADA`):** Si `vault_entries.health_status = 'RECHAZADA'`, el botón de lanzamiento muestra advertencia ámbar/roja explicando que la clave falló recientemente para evitar bloqueo por intentos fallidos en SUNAT, ofreciendo acceso directo al modal **`Reportar / Actualizar Clave`**.
4. **Estados Vacío, Carga y Error:**
   - *Carga:* Esqueletos de tabla compacta de `34 px` (cero saltos de layout).
   - *Vacío Inicial (`0` clientes post-instalación):* Muestra tarjeta centrada con dos acciones claras para `SUPERADMIN`/`OPERATIONAL_ADMIN`: **`Importar Libro Excel`** y **`Registrar Primer Contribuyente`**. Para `ACCOUNTANT_WORKER` sin cartera asignada: *"Aún no tiene empresas asignadas en su cartera. Solicite asignación al Contador Principal."*
   - *Sin coincidencias de filtro:* Botón **`Limpiar todos los filtros`**.
   - *Error de consulta o pérdida de red:* Si falla la carga en vivo y existe caché autorizado, conmuta a **Modo Contingencia (`read-only`)**; si el servidor responde error de consulta, muestra banner inline con botón **`Reintentar`**.

### 5.2 Pantalla 2 — Espacio de Trabajo Multi-Sesión (`WebContentsView`)

```text
+------------------------------------------------------------------------------------------------------+
| Pestanas Empresa: [ [0] COMERCIAL NORTE SAC (x) ] [ [4] SERVICIOS BETA EIRL (x) ] [ [7] ALPHA (Moon)]|
|                   (Barra 40 px - Ctrl+1..9)                                        [ + Abrir RUC ]   |
+-------------------------------------------------------------------+----------------------------------+
| Banner Contexto (36 px):                                          | RAIL HERRAMIENTAS (280 px) [<>]  |
| <ShieldCheck /> Sesion Aislada: persist:ruc_20000000010           |----------------------------------|
| <Timer /> Pase Temporal Activo: 14:32  | <ScanEye /> Complete el  | LANZADOR 18 PORTALES             |
| CAPTCHA y pulse Ingresar en pagina                                | > SUNAT SOL (01-06)              |
|-------------------------------------------------------------------|   [01] Buzon Electronico         |
|                                                                   |   [02] Ficha RUC                 |
|                                                                   |   [03] SEE-SOL (Fact/RHE/GRE)    |
|                                                                   |   [04] Deuda / Valores / Fracc   |
|       AREA NATIVA WebContentsView (portalViewportRect)            |   [05] T-Registro                |
|                                                                   |   [06] Susp/Reactivacion RUC     |
|       * Fuera del dominio React durante operacion normal          | > NUEVA PLATAFORMA (07-11)       |
|       * Oculta en <16 ms via OverlayOcclusionGuard si se abre     |   [07] Declara Facil (PDT 621)   |
|         Ctrl+K, Modal Pase, Lock PIN o Notificaciones             |   [08] SIRE (RVIE / RCE) [AFECTO]|
|                                                                   |   [09] Renta Anual (710 / 709)   |
|                                                                   |   [10] PLAME (PDT 601)           |
|                                                                   |   [11] Liberacion Detracciones   |
|                                                                   | > EXTERNOS (12-18 + Cons. RUC)   |
|                                                                   |   [12] AFPnet    [13] Clave ONP  |
|                                                                   |   [14] BN Detrac [15] SUNAFIL    |
|                                                                   |   [16] Dual: [RNP/OSCE | SENCICO]|
|                                                                   |   [17] Correo    [18] Cons. RUC  |
|                                                                   |----------------------------------|
|                                                                   | ACCIONES 1-CLIC                  |
|                                                                   | [<RefreshCw/> Re-inyectar Clave] |
|                                                                   | [<FileDown/> Archivar PDF]       |
|                                                                   | [<FolderOpen/> Abrir Carpeta]    |
|                                                                   | [<Flag/> Reportar Clave/Hallazgo]|
|                                                                   | [<KeyRound/> Solicitar Pase Temp]|
+-------------------------------------------------------------------+----------------------------------+
| Aviso Descarga: <FolderDown /> Guardado: ...\2026\11-Noviembre\Constancia_621.pdf [Vincular Campana] |
+------------------------------------------------------------------------------------------------------+
```

#### Especificación Interactiva de Pantalla 2
1. **Barra de Pestañas Multi-Sesión (`40 px`):**
   - Muestra hasta `6` sesiones vivas con cambio en `< 50 ms`. Al abrir la pestaña `7` u `8`, las vistas con más de `10 min` de inactividad muestran icono `<Moon />` (**Hibernada**); hacer clic vuelve a cargar su URL conservando cookies en `persist:ruc_<RUC>`. Si se intenta abrir una `9.ª` pestaña, aparece aviso discreto sugiriendo cerrar una pestaña ociosa.
2. **Banners Contextuales No Invasivos (`36 px`, fuera de `portalViewportRect`):**
   - **Asistencia de CAPTCHA:** Aparece automáticamente cuando `captchaSelectors` coincide en el DOM: `"Complete la verificación en pantalla y pulse Ingresar en la página"`.
   - **Temporizador de Pase Temporal:** Si el trabajador tiene un pase aprobado en esa empresa, muestra reloj en vivo `<Timer /> 14:32` sincronizado con servidor; al expirar o recibir `pass:revoked`, limpia cualquier popover abierto en `< 1 s`.
   - **Confirmación de Descarga (`will-download`):** Muestra ruta relativa exacta `2026\11-Noviembre\archivo.pdf` + botón **`Vincular a Campaña/Obligación`**.
3. **Rail Lateral Plegable de Herramientas Contables (`280 px`, fuera de `portalViewportRect`):**
   - **Catálogo de los 18 Portales:** Agrupado en 3 bloques (`SUNAT SOL` [01–06], `Nueva Plataforma` [07–11] y `Externos` [12–18, incluyendo `#18 Consulta RUC Pública`]). El acceso `#16` presenta un control segmentado dual **`[RNP/OSCE | SENCICO]`** en línea. Los portales para los que el cliente no tiene credencial configurada muestran indicador neutro `<CircleSlash /> Sin credencial` (salvo `#15 SUNAFIL` con fallback `SUNAT_SOL` y `#18 Consulta RUC`).
   - **Botones de Acción 1-Clic:**
     - `Re-inyectar credenciales` (`Ctrl+Shift+R`): útil tras error de CAPTCHA que borra el formulario.
     - `Archivar PDF en Expediente`: activo cuando la URL/MIME corresponde a visor PDF inline de Chromium; dispara descarga hacia el pipeline canónico `will-download`.
     - `Abrir Carpeta del Cliente`: abre `Carpeta_Estudio\[RUC] - [RAZON SOCIAL]\` en el Explorador de Windows.
     - `Reportar Clave Inválida / Crear Hallazgo`: abre modal prellenado (disparando `OverlayOcclusionGuard`).
     - `Solicitar Pase Temporal` (solo `ACCOUNTANT_WORKER`): abre formulario rápido de solicitud con motivo (`>= 5` chars). Para roles con acceso directo (`SUPERADMIN` / `TRUSTED_REMOTE_ADMIN` dentro de alcance), este bloque muestra un botón **`Ver Credenciales en Memoria`**.
4. **Estados Vacío, Carga y Error de Pantalla 2:**
   - *Vacío:* Si no hay pestañas abiertas, muestra selector rápido `"Elija un cliente con Ctrl+K o desde el Tablero 0-9 para abrir una sesión aislada"`.
   - *Carga:* Barra de progreso fina (`2 px`) bajo la pestaña mientras el portal navega e inyecta credenciales sin exponer URLs sensibles.
   - *Error:* Si el portal cae, rechaza la clave (`errorSelectors`) o falla la conexión a Internet/SUNAT, muestra tarjeta de diagnóstico en el banner superior con botón **`Reportar Clave Inválida`** o **`Reintentar Carga`**, bloqueando reintentos automáticos ciegos.

### 5.3 Pantalla 3 — Ficha Integral 360° del Contribuyente (Drawer / Vista Completa)

```text
+------------------------------------------------------------------------------------------------------+
| [Drawer 560 px o Vista Completa]  COMERCIAL NORTE PIURA SAC                        [Abrir Multi-Ses] |
| RUC: 20000000010 [<Copy/>] | Digito: [0] | Estado: [ ACTIVO v ] | Resp: [ Ana Morales ]             |
| (Si estado = SUSPENDIDO_TEMPORAL -> [x] Posible Retorno (seguimiento comercial))  Tags: [OMNILIFE] + |
+------------------------------------------------------------------------------------------------------+
| [1. Resumen] [2. Boveda Multi-Portal] [3. Notas e Historial] [4. Obligaciones/Evidencias] [5. Dinam] |
+------------------------------------------------------------------------------------------------------+
|  EJEMPLO PESTAÑA 2 (BOVEDA) — DIFERENCIA ESTRICTA POR ROL                                            |
|                                                                                                      |
|  (A) Vista Trabajador Contable (SIN Pase Temporal activo):                                           |
|  +------------------------------------------------------------------------------------------------+  |
|  | <Lock /> SUNAT SOL (Clave Principal)       Estado: <ShieldCheck /> OK                          |  |
|  | Usuario: MOD*** (oculto/protegido)         Clave: [Protegida - Acceso Ciego]                   |  |
|  | [ <EyeOff /> Abrir en Acceso Ciego ]       [ <KeyRound /> Solicitar Pase Temporal ]            |  |
|  +------------------------------------------------------------------------------------------------+  |
|  (NOTA DE SEGURIDAD: El DOM de Trabajador NO renderiza botones Revelar/Copiar ni secreto en RAM)     |
|                                                                                                      |
|  (B) Vista Jefe / Admin Remoto en Alcance / Trabajador CON Pase Temporal Vigente (08:41 restantes):  |
|  +------------------------------------------------------------------------------------------------+  |
|  | <KeyRound /> SUNAT SOL                     <Timer /> Pase Temporal: 08:41                      |  |
|  | Usuario: USUARIO_SOL                       Clave: [ •••••••••• ]  [<Eye/> Revelar] [<Copy/>]   |  |
|  | (Al pulsar Copiar: barra "Portapapeles se autolimpiara en 27 s")                               |  |
|  +------------------------------------------------------------------------------------------------+  |
|  | <KeyRound /> Par Adicional DNI + Clave     DNI: 40000001  [<Eye/> Revelar] [<Copy/> 30s]       |  |
|  | <KeyRound /> Banco Nacion Detracciones     Cta: 00-631-000000  [<Eye/> Revelar] [<Copy/> 30s]  |  |
|  +------------------------------------------------------------------------------------------------+  |
+------------------------------------------------------------------------------------------------------+
```

#### Especificación de las 5 Pestañas de Pantalla 3
1. **Pestaña 1 — Resumen Tributario y General:** Muestra todos los atributos del estudio piloto (`regimen`, `plame_mode`, `sire_afecto` + fecha, `acreditacion_mype_fecha`, `pdt_710_estado`, `renta_anual_monto` en `S/`, `beneficiario_final`, `fraccionamiento_info`, `es_prico`), datos maestros (`dni_titular`, `direccion`, `telefono`, `fecha_inicio`, `cuentas_bancarias`) con botones `<Copy />` en RUC/DNI/teléfono/cuentas. Solo roles autorizados ven botón **`Editar Ficha`** (bloqueado en Modo Contingencia).
2. **Pestaña 2 — Bóveda Multi-Portal:**
   - **Regla Cero Fugas (`ACCOUNTANT_WORKER`):** Sin Pase Temporal aprobado vigente, **no existe en el árbol React** el botón `Revelar` ni `Copiar`; solo se muestran las entradas disponibles (`SUNAT_SOL`, `SUNAT_DNI`, `AFPNET`, `ONP`, `DETRACCIONES_BN`, `SUNAFIL`, `RNP_OSCE`, `SENCICO`, `EMAIL_CLIENTE`), su estado de salud (`OK`/`RECHAZADA`/`SIN_VERIFICAR`), el botón **`Abrir en Acceso Ciego`** y **`Solicitar Pase Temporal`**.
   - **Roles Autorizados / Pase Temporal Vigente:** Botón **`Revelar`** solicita descifrado al vuelo en servidor (`POST /api/v1/vault/client/:id/reveal`), muestra la clave durante un máximo visible de `30 s` antes de auto-enmascarar y ofrece botón **`Copiar`** con barra regresiva visible de `30 s` hasta limpieza verificada del portapapeles de Windows.
3. **Pestaña 3 — Notas e Historial:** Lista combinada de notas operativas, alertas tributarias y comentarios rescatados del Excel piloto con badge explícito **`Origen: Hoja!Celda`** (por ejemplo `Origen: PRINCIPAL!F42`), compositor de nueva nota y línea de tiempo gerencial (`client_lifecycle_history` + `direct_orders` cerradas) ordenados cronológicamente.
4. **Pestaña 4 — Obligaciones, Campañas y Evidencias:** Estado mensual de campañas activas del cliente + tabla filtrable de archivos archivados en `client_downloads` (`Período`, `Portal`, `Archivo`, `Usuario`, `Fecha`, botón `<ExternalLink /> Abrir Archivo`, botón `<FolderOpen /> Abrir Carpeta`).
5. **Pestaña 5 — Campos Dinámicos:** Controles renderizados dinámicamente desde `custom_field_defs` (`TEXT`, `NUMBER`, `DATE`, `BOOLEAN`, `SELECT`).
6. **Estados Vacío, Carga y Error de Pantalla 3:**
   - *Vacío:* Pestañas de Bóveda, Notas, Evidencias o Campos Dinámicos sin registros muestran mensaje orientador limpio (ej. `"Sin constancias descargadas en 2026-11"` o `"Sin campos dinámicos configurados por el estudio"`).
   - *Carga:* Esqueleto en cabecera y cuerpo del Drawer `560 px`.
   - *Error:* Si el descifrado de secreto falla por revocación o expiración de Pase Temporal, oculta el valor inmediatamente y muestra alerta de autorización; si se intenta guardar `posible_retorno = 1` sin estado `SUSPENDIDO_TEMPORAL`, valida inline antes de enviar.

---

## 6. Experiencia Interactiva del Importador Universal Excel (Wizard 4 Pasos y Consola de Duplicados)

### 6.1 Flujo Interactivo del Usuario en el Importador (`Diagrama Mermaid 2`)

```mermaid
flowchart TD
    START["Seleccionar Archivo Excel (.xlsx o .xls)"] --> CHECK_BIN{"Firma binaria .xls (OLE2)?"}
    CHECK_BIN -- "Si (.xls)" --> XLS_BOX["Aviso 0 Fugas: Auto-convertir con LibreOffice o Guia Guardar .xlsx"]
    CHECK_BIN -- "No (.xlsx)" --> STEP1["Paso 1: Seleccion de Hojas y Deteccion de Cabeceras (Filas 1 o 2-3)"]
    XLS_BOX --> STEP1
    STEP1 --> STEP2["Paso 2: Reglas de Colores (Amarillo/Rojo) y Filas Divisorias"]
    STEP2 --> STEP3["Paso 3: Mapeo Inteligente, Columnas Mixtas y Campos Dinamicos"]
    STEP3 --> SAVE_TPL["Opcional: Guardar Plantilla Reutilizable (import_templates)"]
    STEP3 --> STEP4["Paso 4: Saneamiento Automatico + Consola Duplicados + Pendientes RUC"]
    SAVE_TPL --> STEP4
    STEP4 --> CHECK_BLOCK{"Duplicados o RUC invalidos pendientes?"}
    CHECK_BLOCK -- "Si" --> CONSOLE["Resolver en Consola Lado a Lado y Sub-bandeja RUC/DNI"]
    CONSOLE --> CHECK_BLOCK
    CHECK_BLOCK -- "No (0 bloqueantes)" --> DRYRUN["Resumen Cuantitativo Dry-Run (Confirmar Importacion)"]
    DRYRUN --> BACKUP["Respaldo Automatico Obligatorio PRE_IMPORT (RN-18)"]
    BACKUP --> COMMIT["Transaccion Atomica SQLite + Boveda AES-256-GCM"]
```

### 6.2 Pantalla 4 — Wizard de 4 Pasos, Consola de Duplicados y Sub-Bandeja de Saneamiento

```text
+------------------------------------------------------------------------------------------------------+
|  IMPORTADOR UNIVERSAL EXCEL  |  Archivo: Cartera_Estudio_2026.xlsx        [ Cargar Plantilla v ]     |
|  (1) Hojas y Cabeceras  --->  (2) Colores y Divisores  --->  (3) Mapeo  --->  (*) (4) Duplicados/Run |
+------------------------------------------------------------------------------------------------------+
|  RESUMEN DE SANEAMIENTO AUTOMATICO (Dry-Run):                                                        |
|  [+382 Nuevos] [~12 Actualiz.] [60 Comentarios Rescatados] [7 Espacios Limpios] [24 Formulas/#REF!]  |
|  [5 Digitos Corregidos]  |  BLOQUEANTES: [! 20 Duplicados RUC] [! 18 Sin RUC / Mod 11] [! 3 DNI 7d] |
+------------------------------------------------------------------------------------------------------+
|  PESTANAS PASO 4:  [ (*) Consola Duplicados (20) ]  [ Pendientes RUC / Mod 11 / DNI 7d (21) ]        |
+---------------------------------+--------------------------------------------------------------------+
|  COLA DE DUPLICADOS (1 de 20)   |  COMPARACION LADO A LADO — RUC: 20000000119 (Faltan 20 por decid.) |
|  -----------------------------  |  +-----------------------------+  +-----------------------------+  |
|  (*) 20000000119  [Pendiente]   |  | REGISTRO A                  |  | REGISTRO B                  |  |
|  ( ) 20000000241  [Pendiente]   |  | Origen: PRINCIPAL Fila 18   |  | Origen: PRINCIPAL Fila 294  |  |
|  [OK] 20000000399 [Fusionado]   |  | Pista: Relleno Amarillo     |  | Pista: Bloque Baja/Susp     |  |
|  ...                            |  +-----------------------------+  +-----------------------------+  |
|                                 |  | Razon Soc: INVERSIONES SOL  |  | Razon Soc: INVERSIONES SOL  |  |
|                                 |  | [!] Estado: ACTIVO          |  | [!] Estado: SUSPENDIDO_TEMP |  |
|                                 |  | [!] Regimen: RMT            |  | [!] Regimen: RE             |  |
|                                 |  | [!] Clave SOL: (Presente)   |  | [!] Clave SOL: (Vacia)      |  |
|                                 |  | [!] Clave AFP: (Vacia)      |  | [!] Clave AFP: (Presente)   |  |
|                                 |  | [!] Notas: 1 comentario     |  | [!] Notas: 1 comentario     |  |
|                                 |  +-----------------------------+  +-----------------------------+  |
|                                 |  Acciones: [ Conservar A ] [ Conservar B ]                         |
|                                 |            [ (*) Fusionar Inteligente (Recomendado) ]              |
|                                 |            [ Actualizar Existente ] [ Omitir Ambas ]               |
+---------------------------------+--------------------------------------------------------------------+
|  <HardDrive /> Al confirmar se creara automaticamente Respaldo Preventivo PRE_IMPORT (RN-18).         |
|  [<-- Paso 3]                                       [ Confirmar Importacion (Deshab. hasta 0 bloqu.)]|
+------------------------------------------------------------------------------------------------------+
```

#### Reglas Interactivas de los 4 Pasos del Wizard
1. **Paso 1 — Hojas y Cabeceras (`ExcelJS`):** Lista todas las hojas detectadas con selector de perfil (`PRINCIPAL_ACTIVOS_BAJA`, `EN_TRAMITE`, `RTA_4TA`, `ESTUDIO_EXTERNO`, `IGNORAR`) y selector de **fila de cabecera** sobre vista previa de las primeras 10 filas (preseleccionando automáticamente filas `2–3` en `RTA 4TA` y fusionando encabezados de 2 niveles como `AFP NET > USUARIO` / `AFP NET > CLAVE`).
   - *Protección `.xls` (`D0 CF 11 E0`):* Si el usuario elige un `.xls` antiguo, el diálogo detiene la lectura ciega y ofrece conversión local automática vía LibreOffice Calc (`soffice --headless --convert-to xlsx` en carpeta temporal) o guía de 2 clics para guardarlo como `.xlsx` sin perder los 60 comentarios ni colores.
2. **Paso 2 — Colores y Separadores:** Agrupa visualmente los colores de relleno hallados (`78 filas Amarillo -> ACTIVO`, `10 filas Rojo -> IGNORAR_SEPARADOR`, filas tras divisor textual `CLIENTES DE BAJA O SUSPENSION -> SUSPENDIDO_TEMPORAL / BAJA_DEFINITIVA`), permitiendo editar cada regla o activar la casilla *"Ignorar colores y usar columna Estado"* para otros estudios contables.
3. **Paso 3 — Mapeo y Campos Dinámicos:** Presenta tabla `Columna Excel -> Muestra Real -> Campo ContabCore` con auto-detección porcentual (`RUC`, `DNI`, `Correo`, `Régimen`, `Bóveda`), opción inline **`+ Nuevo Campo Dinámico`** (`custom_field_defs`) y botón **`Guardar Plantilla (`import_templates`)`**.
4. **Paso 4 — Saneamiento, Consola de Duplicados y `Dry-Run`:**
   - **Consola Lado a Lado:** Resalta exclusivamente los campos divergentes en fondo ámbar (`#FEF3C7` + icono `<AlertTriangle />`), ocultando valores crudos de contraseña bajo indicador `(Presente — Cifrada al grabar)` para mantener higiene visual. La acción **`Fusionar Inteligente`** muestra vista previa en vivo combinando estado vigente, todas las credenciales complementarias y los comentarios rescatados con su `origin_sheet` y `origin_cell`.
   - **Sub-bandeja de Pendientes de RUC / DNI 7 dígitos / `#REF!`:**
     - Filas sin RUC (`18` casos piloto) o con Módulo 11 inválido muestran input inline con validador Módulo 11 en vivo, botón **`Importar como EN_TRAMITE (Sin RUC)`** y botón **`Omitir Fila`**.
     - Celdas numéricas de `7` dígitos en columna DNI muestran alerta ámbar **"Posible cero inicial perdido por Excel"** con botón de confirmación individual **`Aplicar 0xxxxxxx`**.
     - Fórmulas rotas (`#REF!`, `#VALUE!`) se muestran como advertencia informativa ya neutralizada (`NULL` en destino).
   - **Compuerta Final (`RN-18`):** El botón **`Confirmar Importación`** permanece bloqueado hasta llegar a `0` duplicados pendientes y `0` RUCs sin resolver.
5. **Estados Vacío, Carga y Error de Pantalla 4:**
   - *Vacío:* Zona de arrastre/selección de archivo Excel (`.xlsx`) + selector de plantillas previas (`import_templates`).
   - *Carga:* Barra de progreso determinística durante lectura `ExcelJS` (`< 5 s` para 500 filas) y durante el commit transaccional post-respaldo `PRE_IMPORT`.
   - *Error:* Si el archivo está protegido con contraseña de apertura, corrupto o falla `PRE_IMPORT`, aborta sin escribir ni un byte en SQLite y muestra diagnóstico accionable. Si ocurre un fallo en la transacción final, informa **`Rollback Atómico Completado — Base intacta`**.

---

## 7. Flujos Interactivos de Campañas, Pases Temporales y Cadena Jerárquica

### 7.1 Cadena Operativa Trabajador ↔ Contador Principal ↔ Jefe (`Diagrama Mermaid 3`)

```mermaid
sequenceDiagram
    autonumber
    actor W as Trabajador Contable
    actor CPA as Contador Principal
    actor BOSS as Jefe / Gerente
    participant SRV as Servidor PC Principal (Socket.IO)

    Note over W,SRV: Flujo 1 - Pase Temporal de Credencial
    W->>SRV: Solicita Pase Temporal (client_id, vault_entry_id, motivo)
    SRV-->>CPA: Notificacion prioritaria pass:requested (En tiempo real)
    SRV-->>BOSS: Copia en bandeja ejecutiva
    CPA->>SRV: Aprueba con 1 clic (15 min | 30 min | 2 h | Fin de turno)
    SRV-->>W: pass:resolved -> Habilita vista memoria + contador vivo
    Note over SRV,W: Al vencer expires_at o pulsar Revocar -> oculta clave en menos de 1 s

    Note over W,BOSS: Flujo 2 - Hallazgos, Triaje y Escalamiento Filtrado
    W->>SRV: Registra Hallazgo (ej. Multa, SUNAFIL, Clave Invalida)
    SRV-->>CPA: Bandeja Triaje Contador Principal (finding:created)
    alt Resoluble operativamente
        CPA->>SRV: Solicita aclaracion o cierra incidencia (RESUELTO)
    else Amerita decision gerencial / impacto economico
        CPA->>SRV: Escalar Filtrado al Jefe (nota BOSS_ESCALATION_NOTE)
        SRV-->>BOSS: Centro de Decisiones Finales (finding:escalated)
        BOSS->>SRV: Decide y registra resolucion final
    end

    Note over BOSS,W: Flujo 3 - Orden Directa del Jefe
    BOSS->>SRV: Emite Orden Directa (CRITICA/URGENTE/NORMAL + RUC + fecha limite)
    SRV-->>W: Notificacion prioritaria order:issued
    W->>SRV: Pulsa Acusar Lectura y adjunta evidencia de client_downloads
    SRV-->>BOSS: Orden COMPLETADA con trazabilidad en linea de tiempo
```

### 7.2 Pantalla 5 — Tablero de Campañas y Semáforo Tributario

```text
+------------------------------------------------------------------------------------------------------+
|  CAMPANAS Y SEMAFORO TRIBUTARIO    Periodo: [ 2026-11 v ]   [ + Nueva Campana ]  [ Editar Cronograma ]|
+------------------------------------------------------------------------------------------------------+
|  Campanas Activas: [(*) PDT 621 / SIRE (64/78)] [PLAME/AFP/ONP (28/35)] [Buzon SUNAT/SUNAFIL (70/78)]|
|                    [Renta Anual 710/709]        [Beneficiario Final]                                  |
+------------------------------------------------------------------------------------------------------+
|  Avance: [=========================--------] 82 %  |  Vencidos: 2  |  Vence Hoy: 4  |  Por Vencer: 8 |
+------------------------------------------------------------------------------------------------------+
|  Filtros: [Todos Estados v] [Digito 0-9 v] [Responsable v] [Buscar cliente...]                       |
|  +-----+-------------+------------------------+------------+-------------------+-------------------+ |
|  | Dig | RUC         | Razon Social           | Vencimiento| Estado Semaforo   | Evidencia / Acc.  | |
|  +-----+-------------+------------------------+------------+-------------------+-------------------+ |
|  |  1  | 20000000011 | TRANSPORTES GRAU EIRL  | 12-Nov-26  | [X] Vencido       | [Vincular Const.] | |
|  |  2  | 20000000022 | AGROPIURA EXPORT SAC   | 28-Nov-26  | [!] Vence hoy     | [Lanzar] [Vinc.]  | |
|  |  3  | 20000000033 | CLINICA DEL NORTE SRL  | 30-Nov-26  | [!] Por vencer    | [Vincular Const.] | |
|  |  0  | 20000000010 | COMERCIAL NORTE SAC    | 14-Nov-26  | [OK] Presentado   | PDF #492102 [Ver] | |
|  +-----+-------------+------------------------+------------+-------------------+-------------------+ |
+------------------------------------------------------------------------------------------------------+
```

#### Interacciones de Campañas y Cronogramas (`sunat_schedules`)
1. **Matriz Cliente × Obligación:** Ordena automáticamente por prioridad de riesgo (`VENCIDO` → `CRITICO_HOY` → `POR_VENCER` → `PENDIENTE_LEJANO` → `PRESENTADO`).
2. **Popover de Vinculación Rápida de Constancia:** Al pulsar **`Vincular Constancia`**, muestra automáticamente las últimas descargas del cliente en ese período registradas en `client_downloads` (ejemplo: `2026\11-Noviembre\Constancia_PDT621.pdf`) + campo opcional `Número de Orden` y `Nota`. Al guardar, el estado transiciona inmediatamente a `<CheckCircle2 /> Presentado`.
3. **Editor Anual de Cronogramas SUNAT (`sunat_schedules`):** Accesible a `OPERATIONAL_ADMIN` y `SUPERADMIN`. Presenta matriz editable `Mes 01..12` × `Último Dígito 0..9` con selector de tipo (`GENERAL`, `BUENOS_CONTRIBUYENTES`, `PLAME`, `SIRE`, `RENTA_ANUAL`) e importación CSV anual para actualizar vencimientos oficiales sin tocar código.
4. **Estados Vacío, Carga y Error de Pantalla 5:**
   - *Vacío:* Si el período `AAAA-MM` no tiene campañas creadas ni cronograma cargado, ofrece CTA **`Generar Campañas Mensuales`** / **`Cargar Cronograma SUNAT`**.
   - *Carga:* Esqueletos tabulares en matriz sin desplazar la cabecera sticky.
   - *Error:* Validación inline de fechas inválidas en el editor de cronogramas y bloqueo de vinculación de constancias en `Modo Contingencia`.

### 7.3 Pantalla 6 — Centro Jerárquico de Trabajo, Pases Temporales y Decisiones

La Pantalla 6 adapta dinámicamente su diseño de entrada según el rol autenticado (`ACCOUNTANT_WORKER`, `OPERATIONAL_ADMIN` o `SUPERADMIN`):

```text
+------------------------------------------------------------------------------------------------------+
|  CENTRO JERARQUICO DE TRABAJO  (Vista adaptativa segun rol activo)                                   |
+------------------------------------------------------------------------------------------------------+
|  [A] VISTA CONTADOR PRINCIPAL (OPERATIONAL_ADMIN):                                                   |
|  +------------------------------------------------+  +---------------------------------------------+ |
|  | SOLICITUDES DE PASES TEMPORALES (Prioritario)  |  | TRIAJE DE HALLAZGOS (Trabajador -> Contador)| |
|  |                                                |  |                                             | |
|  | Solicitante: Carlos R. | RUC: 20000000020      |  | [! ALTA] Multa detectada en Buzon SUNAT   | |
|  | Portal: Banco Nacion Detracciones              |  | Cliente: AGROPIURA EXPORT SAC               | |
|  | Motivo: "Pago urgente SPOT cliente solicita"   |  | Reporto: Ana M. (hace 18 min)             | |
|  | Aprobar: [15 min][30 min][2 h][Fin turno]      |  | Resumen: Resolucion Nro 084-024-0011223     | |
|  |          [Rechazar]                            |  |                                             | |
|  +------------------------------------------------+  | [Pedir Aclaracion] [Resolver Aqui]          | |
|  | Pases Activos: 1  | Ana M. (08:15) [Revocar]   |  | [Escalar Filtrado al Jefe ->]               | |
|  +------------------------------------------------+  +---------------------------------------------+ |
+------------------------------------------------------------------------------------------------------+
|  [B] VISTA JEFE / GERENTE (SUPERADMIN — Dashboard Ejecutivo):                                        |
|  +-------------------------------------------------------------------------------------------------+ |
|  | Avance Global Mes: 82 % | Pases Pendientes: 1 | Escalados al Jefe: 2 | [ + Emitir Orden Directa]| |
|  +-------------------------------------------------------------------------------------------------+ |
|  | CENTRO DE DECISIONES FINALES (Unicamente casos filtrados y escalados por Contador Principal)    | |
|  | * [ESCALADO_JEFE] AGROPIURA EXPORT SAC — Resolucion de Multa S/ 4,950 (Nota CPA: "Requiere ...") | |
|  +-------------------------------------------------------------------------------------------------+ |
|  | AVANCE POR TRABAJADOR:  Ana M. [========--] 85%  |  Carlos R. [======----] 62%  |  Alertas Seg: 0 | |
|  +-------------------------------------------------------------------------------------------------+ |
+------------------------------------------------------------------------------------------------------+
```

1. **Vista Trabajador Contable (`6A`):**
   - **Mis Órdenes Directas:** Tarjetas ordenadas por prioridad (`CRITICA` en rojo `#B91C1C`, `URGENTE` en naranja `#C2410C`, `NORMAL` en azul `#0369A1`), con botones **`Acusar Lectura`** y **`Completar con Evidencia`** (seleccionando archivo desde `client_downloads` o nota de cierre).
   - **Mis Hallazgos Enviados:** Permite crear nuevo hallazgo (`MULTA_TRIBUTARIA`, `NOTIFICACION_SUNAFIL`, `DEUDA_COACTIVA`, `CLAVE_INVALIDA`, `DETRACCION_OBSERVADA`, `SOLICITUD_CAMBIO_ESTADO`, `OTRO`) y seguir su estado sin ruido gerencial.
   - **Mis Pases Temporales:** Lista de solicitudes activas, aprobadas (con reloj vivo) y expiradas.
2. **Vista Contador Principal (`6B`):**
   - **Aprobación 1-Clic de Pases Temporales:** Botones explícitos `15 min` | `30 min` | `2 h` | `Fin de turno` (resuelto en `America/Lima` con `studio_settings.shift_end_time_pet`) | `Rechazar` (exige motivo breve). Lista inferior de pases vigentes con botón **`Revocar Ahora`** (`< 1 s` propagado por `pass:revoked`).
   - **Bandeja de Triaje de Hallazgos:** Filtra incidencias operativas menores antes de llegar al Jefe; al pulsar **`Escalar Filtrado al Jefe`**, exige redactar `BOSS_ESCALATION_NOTE`.
   - **Asignación Masiva de Carteras:** Sub-pestaña para asignar empresas por selección, por dígito `0-9` o por etiqueta (ejemplo: `OMNILIFE` → `Trabajador X`).
3. **Vista Jefe / Gerente (`6C` — Dashboard Ejecutivo):**
   - **Centro de Decisiones Finales:** Exhibe exclusivamente casos en estado `ESCALADO_JEFE`, protegiendo el tiempo del Jefe frente a preguntas operativas rutinarias.
   - **Botón `+ Emitir Orden Directa`:** Abre modal seleccionando destinatario (cualquier trabajador, remoto o Contador Principal), cliente(s) vinculado(s), prioridad (`NORMAL`, `URGENTE`, `CRITICA`), fecha/hora límite e instrucciones.
   - **Indicadores de Avance:** Barras por trabajador, régimen y dígito `0-9` para detectar cuellos de botella antes del vencimiento.
4. **Estados Vacío, Carga y Error de Pantalla 6:**
   - *Vacío:* Bandejas limpias con icono `<CheckCircle2 />` (*"Sin Pases Temporales pendientes"*, *"Sin hallazgos escalados al Jefe"* o *"Sin Órdenes Directas pendientes"*).
   - *Carga:* Esqueletos en tarjetas de cola y split-view.
   - *Error:* Si un Pase Temporal fue aprobado o revocado concurrentemente por otro administrador antes de pulsar, muestra toast informativo `"Pase ya gestionado"` y actualiza la lista vía Socket.IO.

---

## 8. Pantallas de Administración, Triple Respaldo, Auditoría y Consola Técnica SQLite

### 8.1 Pantalla 7 — Centro de Administración, Red, Triple Respaldo y Auto-Actualización

```text
+------------------------------------------------------------------------------------------------------+
|  CENTRO DE ADMINISTRACION, RED Y TRIPLE RESPALDO                                                     |
|  Sub-vistas: [(*) Red y Servidor] [Usuarios y Roles] [Marca Blanca] [Triple Respaldo] [Updates/Port.]|
+------------------------------------------------------------------------------------------------------+
|  +----------------------------------------------------+  +-----------------------------------------+ |
|  | <Server /> ESTADO DEL SERVIDOR (Solo PC Principal) |  | <Link2 /> EMPAREJAMIENTO DE EQUIPOS      | |
|  | Estado: [(*) ACTIVO] Puerto: 4820 (TLS Pinned)     |  | Codigo Vigente (Expira en 04:41):       | |
|  | IP LAN: 192.168.1.50 | Tailscale: 100.88.14.22     |  |          [  4 8 2   9 1 5  ]            | |
|  | Equipos conectados en vivo: 6                      |  | [ Generar Nuevo Codigo 6 Digitos ]      | |
|  | [ Detener Servidor (Apagado Limpio WAL) ]          |  | --------------------------------------- | |
|  +----------------------------------------------------+  | EQUIPOS EMPAREJADOS (Offboarding 1-Clic)| |
|                                                          | * PC-CONTADOR-01 (LAN)  [Revocar Equipo]| |
|  +----------------------------------------------------+  | * LAPTOP-JEFE (Hibrida) [Revocar Equipo]| |
|  | <ShieldCheck /> TRIPLE RESPALDO ($0/mes)           |  | * REMOTO-LIMA (Tailsc.) [Revocar Equipo]| |
|  | 1. Local (PC Principal): 14/14 copias [Crear Ahora]|  +-----------------------------------------+ |
|  |    (Bloqueado HTTP 403 en PCs Cliente)             |                                              |
|  | 2. USB Autorizada: <Usb /> KINGSTON_64GB (Conect.) |  +-----------------------------------------+ |
|  |    Ultimo sync auto SHA-256: Hoy 16:40 [Registrar] |  | <Palette /> MARCA BLANCA Y LICENCIA     | |
|  | 3. Google Drive (OAuth): estudio@gmail.com [Subir] |  | Modo Licencia: PILOT_OPEN (Sin limites) | |
|  |    [ <RotateCcw /> Restaurar desde Respaldo .ccbak]|  | Carpeta_Estudio: C:\Estudio_Archivos    | |
|  +----------------------------------------------------+  +-----------------------------------------+ |
+------------------------------------------------------------------------------------------------------+
```

#### Especificación Operativa de Pantalla 7
1. **Tarjeta 1-Clic de Servidor y Emparejamiento:**
   - Solo en PC Principal permite encender/detener limpiamente (`graceful shutdown` con `wal_checkpoint(TRUNCATE)`).
   - Genera código de `6 dígitos` (`TTL 5:00`) y lista los equipos autorizados (`paired_devices`) con botón rojo **`Revocar Equipo`** para offboarding inmediato (revoca sesiones, marca `is_revoked = 1` y purga caché offline vía `sync:device_revoked`).
2. **Gestión de Usuarios y Alcance de Secretos:** Permite crear usuarios en los 5 roles, alternar `can_view_secrets_direct`, seleccionar `secret_scope` (`NONE`/`ASSIGNED`/`SUPERVISED`/`GLOBAL`), configurar `offline_cache_policy` (`FULL_READONLY`/`DIRECTORY_ONLY`/`DISABLED`) y desbloquear PIN tras 5 intentos fallidos.
3. **Panel de Triple Respaldo (`.ccbak` `AES-256-GCM`):**
   - **Local Exclusivo PC Principal:** Si un usuario `OPERATIONAL_ADMIN` abre la pantalla desde una PC Cliente de red, el botón local muestra bloqueo informativo (`"Respaldos locales exclusivos en PC Principal"` — HTTP `403` reforzado en backend).
   - **USB Autorizada en Segundo Plano:** Muestra el serial físico y Volume ID de cada USB autorizada; al insertarse en la PC Principal, muestra badge en tiempo real `<Usb /> Sincronizando en segundo plano...` → `<CheckCircle2 /> Verificado SHA-256`. Permite registrar o revocar seriales USB.
   - **Google Drive (`$0/mes`):** Flujo OAuth 2.0 PKCE estándar (`drive.file`), estado de retención (`14` diarios / `4` semanales) y botón **`Restaurar desde Respaldo (.ccbak)`** (guiando paso a paso con verificación `SHA-256` y entrada de `Recovery Key` en caso de PC nueva en `< 15 min`).
4. **Actualizaciones LAN y Selectores en Caliente:**
   - Carga instalador `.exe` + `latest.yml` (`SHA-512`) al directorio `/updates/` y emite notificación Socket.IO `system:update_available`.
   - Carga y valida JSON/firma de `portals.config.json` con botón **`Difundir Selectores en Caliente`** (`portals:config_updated`).
5. **Estados Vacío, Carga y Error de Pantalla 7:**
   - *Vacío:* Sin USBs registradas (`"Conecte una USB y pulse Registrar para habilitar sync automática"`) o Google Drive sin vincular (`"Vincular Cuenta Google del Estudio ($0/mes)"`).
   - *Carga:* Indicador de progreso en tiempo real durante generación de `.ccbak`, verificación `SHA-256` o subida resumible a Drive.
   - *Error:* Captura y explica errores de puerto ocupado (`EADDRINUSE`), discrepancia `SHA-256` en USB/Drive, fallo de validación Zod en `portals.config.json` o contraseña/Recovery Key incorrecta en restauración.

### 8.2 Pantalla 8 — Auditoría Inmutable y Consola Técnica SQLite (`TECH_SUPPORT`)

```text
+------------------------------------------------------------------------------------------------------+
|  AUDITORIA INMUTABLE (SUPERADMIN)   |   CONSOLA TECNICA SQLITE (TECH_SUPPORT - CLAVE TECNICA)        |
+------------------------------------------------------------------------------------------------------+
|  [PESTAÑA 8A: BITACORA TAMPER-EVIDENT (append-only)]                                                 |
|  Estado Cadena: <FileCheck2 /> 1,482 asientos verificados (0 alteraciones)  [ Verificar Cadena SHA ] |
|  Filtros: [Fecha Desde/Hasta] [Usuario v] [Evento v] [RUC]                                           |
|  +------+---------------------+--------------+------------------------+----------------------------+ |
|  | Seq  | Fecha/Hora (PET)    | Actor / Rol  | Tipo Evento            | Resumen                    | |
|  +------+---------------------+--------------+------------------------+----------------------------+ |
|  | 1482 | 2026-11-28 16:42:10 | C. Ruiz(WORK)| BLIND_LOGIN_SUCCESS    | SUNAT_NP_SIRE RUC 20...010 | |
|  | 1481 | 2026-11-28 16:40:02 | Sistema      | BACKUP_USB_VERIFIED    | USB KINGSTON SHA-256 OK    | |
|  +------+---------------------+--------------+------------------------+----------------------------+ |
+------------------------------------------------------------------------------------------------------+
|  [PESTAÑA / ACCESO 8B: CONSOLA DIAGNOSTICA SQLITE — TECH_SUPPORT]                                    |
|  Salud DB: [WAL Activo] | Tamano .sqlite: 4.8 MB | .sqlite-wal: 320 KB | Version Esquema: 001        |
|  Operaciones Whitelist:                                                                              |
|  [ <Activity /> PRAGMA quick_check ]  [ <ShieldCheck /> PRAGMA integrity_check ]                     |
|  [ <Layers /> wal_checkpoint(TRUNCATE) ]  [ <Sparkles /> VACUUM (con Respaldo Previo) ]              |
|  [ <FileArchive /> Exportar Logs Sanitizados (.zip) ]                                                |
|  --------------------------------------------------------------------------------------------------- |
|  APERTURA CONTROLADA EXTERNA (SQLite CLI / DB Browser for SQLite / DBeaver)                          |
|  Ruta Local (.sqlite):  C:\ProgramData\ContabCoreStudio\data\contabcore.sqlite    [ Copiar Ruta ]    |
|  URI Solo Lectura RO:   file:C:/ProgramData/ContabCoreStudio/data/contabcore.sqlite?mode=ro [Copiar] |
|  <Lock /> Nota de Blindaje: Las columnas de secretos en vault_entries permanecen cifradas en reposo  |
|  con AES-256-GCM y llave DPAPI externa; ningun visor externo puede leer claves de clientes.          |
+------------------------------------------------------------------------------------------------------+
```

#### Reglas de Seguridad de Pantalla 8
- **8A (Auditoría `SUPERADMIN`):** Prohibido editar o eliminar registros (la UI no renderiza botones de edición/borrado y SQLite los bloquea vía triggers). Botón **`Verificar Cadena SHA-256`** recorre `prev_hash` → `entry_hash` mostrando sello verde íntegro o indicando el `seq` exacto alterado.
- **8B (`TECH_SUPPORT`):** Requiere autenticación separada con la **Clave Técnica**. Rechaza SQL arbitrario; ejecuta únicamente los `PRAGMA` y utilidades de la lista blanca (`quick_check`, `integrity_check`, `wal_checkpoint(TRUNCATE)`, `VACUUM` con `PRE_RESTORE`/`PRE_MAINTENANCE` previo, exportación de logs sanitizados sin RUCs/tokens). Provee la ruta exacta y el URI `?mode=ro` para inspección en `SQLite CLI`, `DB Browser for SQLite` o `DBeaver`, recordando que `vault_entries` conserva cifrado selectivo `AES-256-GCM` en disco (`RF-49`, `RN-15`).
- **Estados Vacío, Carga y Error de Pantalla 8:**
  - *Vacío:* Filtros de auditoría sin coincidencias muestran `"Sin eventos para el criterio seleccionado"` + botón **`Limpiar filtros`**.
  - *Carga:* Spinner no bloqueante durante verificación completa de cadena `SHA-256` o ejecución de `PRAGMA integrity_check` / `VACUUM`.
  - *Error:* Si la verificación de cadena detecta ruptura de `entry_hash` o si la clave técnica falla, despliega alerta crítica en rojo con número de secuencia `seq` afectado (sin revelar secretos).

---

## 9. Arquitectura Modular de Componentes React y Convención `data-testid`

### 9.1 Estructura Desacoplada en `apps/desktop/src/renderer/features/` (`RNF-10`)

Para cumplir estrictamente el tope de **`400–550` líneas en archivos coordinadores** y **`< 600` líneas en submódulos** (`RNF-10`, `DOC-02 §9.1`), ninguna de las 8 pantallas puede implementarse como un archivo único. Cada carpeta separa un coordinador ligero de sus subcomponentes especializados y hooks de datos:

| Carpeta Feature (`apps/desktop/src/renderer/features/`) | Pantalla / Módulo | Archivo Coordinador (`<= 450` líneas) | Submódulos Especializados (`< 600` líneas c/u) |
| :--- | :--- | :--- | :--- |
| `onboarding/` | Asistente Primer Arranque | `OnboardingWizardCoordinator.tsx` (`~320`) | `RoleSelectStep.tsx`, `ServerSetupSteps.tsx`, `RecoveryKeyCeremonyStep.tsx`, `ClientPairingSteps.tsx`, `RestoreFromBackupStep.tsx` |
| `shell/` | Shell Persistente + Z-Order | `AppShellCoordinator.tsx` (`~380`) | `TopBar.tsx`, `SidebarNav.tsx`, `ContingencyReadOnlyBanner.tsx`, `OmniSearchModal.tsx`, `NotificationPopover.tsx`, `PinLockScreen.tsx`, `OverlayOcclusionProvider.tsx` |
| `board-0-9/` | Pantalla 1 (Tablero `0-9`) | `DailyBoardCoordinator.tsx` (`~420`) | `BoardFiltersBar.tsx`, `DigitGroupedList.tsx`, `DynamicClientsTable.tsx`, `ClientRowActions.tsx`, `CollisionWarningDialog.tsx` |
| `portals/` | Pantalla 2 (Multi-Sesión) | `MultiSessionCoordinator.tsx` (`~440`) | `CompanyTabsBar.tsx`, `PortalViewportAnchor.tsx`, `PortalContextBanner.tsx`, `PortalToolsRail.tsx`, `DualPortalSelector16.tsx`, `SessionDownloadsMiniList.tsx` |
| `clients/` | Pantalla 3 (Ficha 360°) | `ClientDrawer360Coordinator.tsx` (`~390`) | `ClientHeaderControls.tsx`, `TabTaxSummary.tsx`, `TabVaultEntries.tsx`, `TabNotesTimeline.tsx`, `TabObligationsEvidences.tsx`, `TabDynamicFields.tsx`, `LifecycleModal.tsx` |
| `vault/` | Controles Compartidos Bóveda | `VaultAccessController.tsx` (`~260`) | `BlindActionRow.tsx`, `MemorySecretRevealRow.tsx`, `TempPassRequestModal.tsx`, `TempPassCountdownBadge.tsx` |
| `importer/` | Pantalla 4 (Importador Excel) | `ImportWizardCoordinator.tsx` (`~450`) | `XlsConversionNotice.tsx`, `Step1SheetsHeaders.tsx`, `Step2ColorsDividers.tsx`, `Step3ColumnsTemplates.tsx`, `Step4DryRunSummary.tsx`, `DuplicateConsoleSideBySide.tsx`, `MissingRucAndDniTray.tsx` |
| `campaigns/` | Pantalla 5 (Campañas/Semáforo) | `CampaignsBoardCoordinator.tsx` (`~410`) | `CampaignSelectorHeader.tsx`, `ClientCampaignMatrix.tsx`, `SemaphoreBadge.tsx`, `LinkEvidencePopover.tsx`, `SunatScheduleEditorModal.tsx` |
| `hierarchy/` | Pantalla 6 (Cadena Jerárquica) | `HierarchyHubCoordinator.tsx` (`~430`) | `WorkerOrdersAndFindingsView.tsx`, `TempPassApprovalQueue.tsx`, `FindingsTriageSplitView.tsx`, `BulkPortfolioAssignModal.tsx`, `BossExecutiveDashboard.tsx`, `EmitDirectOrderModal.tsx` |
| `admin/` | Pantalla 7 (Admin/Red/Backup) | `AdminCenterCoordinator.tsx` (`~440`) | `ServerOneClickCard.tsx`, `PairingAndDevicesPanel.tsx`, `UsersPermissionsPanel.tsx`, `WhiteLabelSettingsForm.tsx`, `TripleBackupPanel.tsx`, `UpdatesAndPortalsPanel.tsx` |
| `diagnostics/` | Pantalla 8 (Auditoría/SQLite) | `DiagnosticsCoordinator.tsx` (`~380`) | `AuditChainViewer.tsx`, `TechSupportLoginGate.tsx`, `SqliteMaintenanceConsole.tsx`, `ExternalSqlitePathCard.tsx` |

### 9.2 Convención Obligatoria de Atributos `data-testid` y Contratos de Visibilidad

Convención canónica: **`<feature>-<component>-<action|state>`** en `kebab-case`, estable e independiente del texto personalizable por Marca Blanca (`studio_settings`).

| Ámbito | `data-testid` Obligatorio | Elemento Asociado y Regla de Visibilidad por Rol |
| :--- | :--- | :--- |
| **Onboarding** | `onboarding-select-server-btn`, `onboarding-select-client-btn`, `onboarding-recovery-confirm-input`, `onboarding-pairing-code-input` | Solo visibles antes de completar la configuración inicial del equipo. |
| **Shell y Red** | `topbar-omnisearch-trigger`, `topbar-transport-badge`, `topbar-server-1click-btn`, `topbar-pin-lock-btn`, `contingency-readonly-banner` | `topbar-server-1click-btn` montado solo en `SERVER_MAIN`; `contingency-readonly-banner` montado cuando `transport === 'OFFLINE'`. |
| **Pantalla 1** | `board-view-toggle`, `board-tab-activos`, `board-tab-tramite`, `board-tab-4ta`, `board-tab-suspendidos`, `filter-posible-retorno`, `client-row-<ruc>` | `board-tab-suspendidos` y `filter-posible-retorno` visibles según alcance del rol; `ACCOUNTANT_WORKER` bloquea `filter-only-my-portfolio` en `true`. |
| **Pantalla 2** | `portal-tabs-strip`, `portal-viewport-anchor`, `portal-tools-rail`, `portal-btn-reinject`, `portal-btn-archive-pdf`, `portal-dual-16-toggle`, `portal-collision-dialog` | `portal-btn-request-pass` visible en `ACCOUNTANT_WORKER`; `portal-btn-memory-vault` montado únicamente en roles con acceso directo autorizado. |
| **Pantalla 3** | `client-360-drawer`, `client-lifecycle-select`, `client-posible-retorno-checkbox`, `vault-blind-launch-btn`, `vault-request-pass-btn`, `vault-reveal-secret-btn`, `vault-copy-secret-btn`, `vault-pass-countdown` | **Regla Estricta:** `vault-reveal-secret-btn` y `vault-copy-secret-btn` **NO se montan en el DOM** para `ACCOUNTANT_WORKER` sin Pase Temporal aprobado y vigente en reloj servidor. |
| **Pantalla 4** | `importer-step-indicator`, `importer-xls-warning`, `importer-dup-console`, `importer-dup-btn-merge`, `importer-dup-btn-keep-a`, `importer-dup-btn-keep-b`, `importer-missing-ruc-tray`, `importer-commit-btn` | El módulo completo `importer/` **NO se monta** ni es navegable para `ACCOUNTANT_WORKER`, `TRUSTED_REMOTE_ADMIN` o `TECH_SUPPORT`. |
| **Pantalla 5** | `campaigns-matrix-table`, `semaphore-badge-<status>`, `campaign-link-evidence-btn`, `schedule-editor-open-btn` | `schedule-editor-open-btn` montado únicamente para `SUPERADMIN` y `OPERATIONAL_ADMIN`. |
| **Pantalla 6** | `hierarchy-pass-approve-15m`, `hierarchy-pass-revoke-btn`, `hierarchy-triage-escalate-btn`, `hierarchy-boss-emit-order-btn`, `hierarchy-worker-ack-order-btn` | `hierarchy-boss-emit-order-btn` y `Centro de Decisiones Finales` exclusivos de `SUPERADMIN`; fila de aprobación de pases exclusiva de `OPERATIONAL_ADMIN` y `SUPERADMIN`. |
| **Pantalla 7** | `admin-server-toggle-btn`, `admin-pairing-generate-btn`, `admin-device-revoke-btn`, `admin-backup-local-btn`, `admin-usb-register-btn`, `admin-restore-ccbak-btn` | `admin-backup-local-btn` deshabilitado/bloqueado fuera de PC Principal; `admin-device-revoke-btn` y `admin-restore-ccbak-btn` exclusivos de `SUPERADMIN`. |
| **Pantalla 8** | `audit-verify-chain-btn`, `audit-logs-table`, `tech-login-gate-form`, `sqlite-btn-quick-check`, `sqlite-btn-integrity-check`, `sqlite-btn-vacuum`, `sqlite-external-path-copy` | `audit-logs-table` exclusiva de `SUPERADMIN` (y vista filtrada operativa en `OPERATIONAL_ADMIN`); `sqlite-*` exclusivamente tras autenticación `TECH_SUPPORT`. |

---

## 10. Plan de Validación UX, Pruebas de Visibilidad por Rol y Verificación Anti-Emojis

### 10.1 Criterios de Aceptación de Curva de Aprendizaje `< 5 Minutos` (`RNF-08`, `OBJ-05`)

Para certificar la adopción inmediata por parte de un contador acostumbrado al libro Excel piloto sin capacitación extensa, se ejecuta el **Protocolo Cronometrado de 5 Tareas Core** en entorno piloto:

| Tarea Cronometrada (Usuario `ACCOUNTANT_WORKER` Nuevo) | Flujo Esperado en Interfaz | Tiempo Objetivo | Criterio de Éxito |
| :--- | :--- | :---: | :--- |
| **1. Ubicar empresa por último dígito o buscador** | Abrir Tablero `0-9`, pulsar dígito del día o `Ctrl+K` escribiendo nombre/RUC parcial. | `<= 15 s` | Fila enfocada sin usar menú complejo ni barra horizontal. |
| **2. Ingresar a SUNAT SOL / SIRE en Acceso Ciego** | `Enter` o doble clic sobre fila (o seleccionar SIRE en Rail). | `<= 25 s` | Sesión iniciada sin copiar ni ver contraseña manual. |
| **3. Descargar constancia y verificar archivado** | Descargar PDF en portal → leer banner `"Guardado en 2026\11-Noviembre\..."`. | `<= 45 s` | Archivo ubicado automáticamente en `Carpeta_Estudio` sin `Guardar como...`. |
| **4. Vincular constancia y cerrar obligación** | Clic en `Vincular a Campaña` desde toast o Pantalla 5 → elegir descarga. | `<= 30 s` | Semáforo cambia a `<CheckCircle2 /> Presentado`. |
| **5. Reportar clave inválida o solicitar Pase Temporal** | Clic en `<Flag />` o `<KeyRound />` en Rail lateral → enviar motivo. | `<= 45 s` | Notificación llega instantáneamente al Contador Principal (`<= 180 s` total acumulado `< 5 min`). |

### 10.2 Suite Automatizada de Pruebas UI, Z-Order y Seguridad de Roles (Vitest + React Testing Library)

Todas las pruebas de interfaz se ejecutan con Vitest en aislamiento sin tocar el disco productivo (`RNF-14`), mediante mocks tipados de `window.contabCore`:

| Archivo de Prueba (`tests/renderer/`) | Escenarios Verificables | Aserción Obligatoria |
| :--- | :--- | :--- |
| **`role-visibility-matrix.test.tsx`** | Renderiza Fichas 360, Tablero, Administración y Centro Jerárquico bajo los 5 roles (`SUPERADMIN`, `OPERATIONAL_ADMIN`, `TRUSTED_REMOTE_ADMIN`, `ACCOUNTANT_WORKER`, `TECH_SUPPORT`). | Para `ACCOUNTANT_WORKER` sin pase activo: `queryByTestId('vault-reveal-secret-btn') === null`, `queryByTestId('vault-copy-secret-btn') === null`, `0` strings de contraseña en `container.innerHTML`; tras emitir evento `pass:resolved` aprobado se monta el contador regresivo y tras `pass:expired` desaparece en `< 1 s`. |
| **`webcontents-zorder-guard.test.tsx`** | Simula Pantalla 2 activa y dispara `Ctrl+K` (Omni-Search), `Ctrl+L` (PIN Lock), Popover de Notificaciones y Diálogo Anti-Colisión. | Verifica orden estricto de llamadas: `portal.setOverlayState({ occluded: true })` se invoca **antes** de montar el modal/overlay en DOM y `portal.setOverlayState({ occluded: false })` se invoca al pulsar `Esc`. |
| **`contingency-readonly.test.tsx`** | Conmuta estado de transporte a `OFFLINE` en el store Zustand. | Verifica presencia de `contingency-readonly-banner` y atributo `disabled` en el `100 %` de botones mutadores (crear, editar, importar, solicitar/aprobar pase, emitir orden, respaldar). |
| **`responsive-anti-overflow.test.tsx`** | Evalúa layouts de Shell y Pantallas 1–8 en viewports `1280x720`, `1366x768` y `1920x1080`. | Cero desbordamiento horizontal del Shell (`scrollWidth <= clientWidth`) y presencia continua de controles primarios de lanzamiento. |
| **`importer-duplicates-ui.test.tsx`** | Carga fixture simulado con `20` duplicados, `18` sin RUC y alerta de DNI `7` dígitos en Pantalla 4. | `importer-commit-btn` permanece `disabled` hasta resolver los `20` grupos y validar/clasificar las `18` filas sin RUC; al resolver muestra aviso obligatorio de backup `PRE_IMPORT`. |

### 10.3 Verificación Estática Anti-Emojis, Límites de Archivo y Calidad (`RNF-09`, `RNF-10`, `RNF-13`)

1. **Bloqueo Automático de Emojis Crudos (`audit-quality.mjs` + ESLint):** Cada commit o build verifica que `apps/desktop/src/renderer/` y `docs_maestros/` tengan `0` coincidencias contra rangos Unicode de emojis y símbolos pictográficos (`[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]`), exigiendo componentes `<Icon />` importados de `lucide-react`.
2. **Control Estricto de Líneas de Código (`RNF-10`):** Regla ESLint `max-lines` configurada en `550` líneas (objetivo `<= 450`) para archivos `*Coordinator.tsx` y `600` líneas (límite estricto) para cualquier submódulo de `features/` o `components/`.
3. **Higiene Binaria y Documental (`RNF-13`):** Toda entrega de código y documentación se valida automáticamente asegurando `UTF-8` sin BOM, saltos de línea `LF` (`\n`), bloques de código cerrados y cero marcadores de definición pendiente.
