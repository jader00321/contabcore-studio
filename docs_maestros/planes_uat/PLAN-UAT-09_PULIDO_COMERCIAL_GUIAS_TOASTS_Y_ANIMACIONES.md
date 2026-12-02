# PLAN-UAT-09: Pulido Final Comercial, Guías Contextuales (`InfoTip`), Notificaciones `Toast` y Micro-Animaciones CSS

## (a) Metadatos y Estado Vivo

| Campo                 | Valor                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Documento             | `docs_maestros/planes_uat/PLAN-UAT-09_PULIDO_COMERCIAL_GUIAS_TOASTS_Y_ANIMACIONES.md`                                                                                                                                                                                                                                                                                                  |
| Alcance               | Noveno y último plan de la etapa UAT previo a la validación manual final de entrega comercial sobre la rama `develop` (`e33046f`): **(A) Pulido Final de Onboarding, `LoginScreen` y `TopBar`** (selector nativo `.ccbak` + llave 16 bloques/64 hex + nota de uso en restauración; vinculación cliente sin IP fija `'192.168.1.50'` + guías de código/perfil/puerto; mejoras en Inicio y Pasos 1–4 con `Copiar IP` y ruta completa; ayuda de recuperación y foco automático en `LoginScreen`; `Servidor Local Activo` en `TopBar` para PC Principal sin latencia inventada), **(B) Componente Reutilizable `InfoTip` (`?`) y Guías Contextuales para Contadores** (en Importador Excel, Tablero 0–9, `PortalToolsRail` de Multi-Sesión, Campañas y Semáforo, Centro Jerárquico y Triple Respaldo), y **(C) Sistema Global de Notificaciones `Toast` (`useToastStore` + `ToastViewport`) y Micro-Animaciones CSS Puras a 60 fps** (`animate-view-enter`, `animate-modal-enter`, `animate-drawer-enter`, `animate-toast-enter`, feedback táctil en botones primarios y anulación completa bajo `@media (prefers-reduced-motion: reduce)`) |
| Línea Base Git        | Rama `develop`, commit certificado `e33046f` (`PLAN-UAT-01` a `PLAN-UAT-08` cerrados al 100 %, `58 / 58` suites y `192 / 192` pruebas Vitest en verde, árbol de trabajo limpio)                                                                                                                                                                                                         |
| Estado del Plan       | `100 % COMPLETADO — LISTO PARA VALIDACIÓN MANUAL FINAL DE ENTREGA`                                                                                                                                                                                                                                                                                                                        |
| División en Sub-Lotes | **2 sub-lotes atómicos (`UAT-09A` + `UAT-09B`)** con presupuesto estricto `OVER_LIMIT_FILES=0` (`<= 550` coordinadores/rutas/`index`, `<= 600` submódulos), `0` violaciones `dependency-cruiser`, `0` emojis, `0` palabras bloqueadas por `audit-quality.mjs` y `REMAINING_BLUE_CLASSES=0`                                                                                              |
| `UAT-09A`             | `COMPLETADO` (`develop` commit `99a5032`) — Bloque A completo: `RestoreCcbakStep.tsx` (`Examinar archivo .ccbak...` vía `system:select-file`, formato/placeholder 16 bloques 64 hex con pegado inteligente + `PasswordInput` y nota de uso), `OnboardingWizardCoordinator.tsx` (Paso 4 `Copiar IP` con feedback inline 2 s, `title` completo sin recorte agresivo en descargas y recomendación de siguiente paso), `RoleSelectStep.tsx`, `ServerSetupSteps.tsx` (stepper 3 pasos visibles, subtítulo descargas, rótulo `"Elegir color"` y guía PIN), `RecoveryKeyCeremonyStep.tsx` (espaciado compacto sin scroll innecesario), `ClientPairingSteps.tsx` (sin IP fija `'192.168.1.50'` y guías de código/perfil/puerto), `PasswordInput.tsx` (`inputRef`), `LoginScreen.tsx` (foco automático y ayuda de recuperación) y `TopBar.tsx` (`Servidor Local Activo` en PC Principal) + pruebas unitarias/UI |
| `UAT-09B`             | `COMPLETADO` — Bloque B (`InfoTip.tsx` + guías contextuales en `ImporterEmptyDropzone.tsx` / `ImportWizardCoordinator.tsx`, `Step1SheetsHeaders.tsx`, `BoardFiltersBar.tsx`, `ClientRowActions.tsx`, `PortalToolsRail.tsx`, `CampaignSelectorHeader.tsx`, `HierarchyHubCoordinator.tsx` y `TripleBackupPanel.tsx`) + Bloque C (`useToastStore.ts`, `ToastViewport.tsx` con posicionamiento seguro frente a `WebContentsView`, conexión de toasts en las 6 áreas clave y micro-animaciones CSS puras en `styles/index.css` con `prefers-reduced-motion`) + pruebas UI + compilación dual final `dist:pilot` y `dist:commercial` |

### Justificación de División (`UAT-09A` vs `UAT-09B`)

1. **`UAT-09A` (Bloque A — Flujos Críticos de Arranque, Acceso y Estado de Red en `TopBar`):** estabiliza primero la experiencia de primera impresión y autenticación (`Onboarding`, `LoginScreen` y `TopBar`), incluyendo la corrección criptográfica visual de 16 bloques (64 hex) en restauración `.ccbak`, la eliminación de `'192.168.1.50'` por defecto en vinculación de estaciones y la actualización de `tests/renderer/webcontents-zorder-guard.test.tsx`. Cerrar y certificar este bloque en un commit independiente evita mezclar cambios en la compuerta de arranque con la capa transversal de ayudas, toasts y animaciones.
2. **`UAT-09B` (Bloques B y C — Capa Comercial de Acabado, Guías `?`, Toasts y Micro-Animaciones CSS):** introduce los primitivos compartidos `InfoTip.tsx`, `useToastStore.ts`, `ToastViewport.tsx` y las utilidades CSS en `styles/index.css`, los conecta de forma quirúrgica en los 6 módulos operativos y modales clave (extrayendo `ImporterEmptyDropzone.tsx` para mantener `ImportWizardCoordinator.tsx` holgado bajo `550` líneas), y culmina con la batería Vitest completa y el empaquetado dual `dist:pilot` + `dist:commercial`.

### Límites Estrictos del Alcance

#### Incluido en `PLAN-UAT-09`

1. **Bloque A — Pulido Final de Onboarding, `LoginScreen` y `TopBar`:** botón nativo `Examinar archivo .ccbak...` (`system:select-file`, `mode: 'PATH_ONLY'`, filtro `.ccbak`), placeholder/formato 16 bloques (64 hex) con pegado inteligente tolerante a guiones/espacios y visibilidad controlada + nota de uso; `ClientPairingSteps.tsx` sin IP por defecto `'192.168.1.50'` + guías de código (6 dígitos), perfil del equipo y puerto `4820`; Inicio y Pasos 1–4 de Onboarding (`1. Estudio · 2. Jefe del Estudio · 3. Resguardo`, subtítulo descargas, `"Elegir color"`, explicación PIN rápido, espaciado compacto en Paso 3, botón `Copiar IP`, ruta completa con `title` sin recorte agresivo y recomendación en Paso 4); `LoginScreen` con desplegable de recuperación y foco automático entre pestañas; y `TopBar` mostrando `Servidor Local Activo` en PC Principal sin latencia inventada.
2. **Bloque B — Componente Reutilizable `InfoTip` (`?`) y Guías Contextuales para Contadores:** botón compacto `?` accesible y respetuoso de Marca Blanca y `WebContentsView`, integrado junto con textos guía breves en Importador Excel (4 pasos/beneficios en dropzone + `InfoTip` en Plantilla), Tablero 0–9 (`Solo Mi Cartera`, `Vista: Grupos 0-9 / Tabla Dinámica`, `Posible Retorno`, tooltips en `Lanzar` y `360`), Multi-Sesión (`PortalToolsRail`), Campañas y Semáforo, Centro Jerárquico y Triple Respaldo.
3. **Bloque C — Notificaciones `Toast` (`useToastStore` + `ToastViewport`) y Micro-Animaciones CSS Puras:** store Zustand (máx. 3 simultáneos, auto-cierre `3500 ms`), viewport montado en `AppShellCoordinator` y `OnboardingWizardCoordinator` con posicionamiento seguro frente a `WebContentsView`, toasts en las acciones clave indicadas, y utilidades CSS `@keyframes` (`animate-view-enter`, `animate-modal-enter`, `animate-drawer-enter`, `animate-toast-enter`, feedback `active:scale-[0.98]`) anuladas bajo `@media (prefers-reduced-motion: reduce)`.

#### Excluido e Inmutable (Prohibido en `PLAN-UAT-09`)

- **Prohibido instalar librerías externas** (cero `framer-motion`, `gsap`, `sonner`, `react-hot-toast` ni modificaciones a `package.json` o `package-lock.json`).
- **Prohibido modificar lógica de negocio del servidor Fastify, motor del Importador o `PortalViewManager`**, ya certificados entre `PLAN-UAT-01` y `PLAN-UAT-08`.
- **Inmutabilidad absoluta:** prohibido modificar `docs_maestros/01`..`07`, `apps/desktop/src/server/db/migrations/001_init.sql`, `002_commercial_branding.sql` y `electron-builder.yml`.
- **Estándares obligatorios:** español contable con tildes/`ñ`, `0` palabras bloqueadas por `audit-quality.mjs`, `REMAINING_BLUE_CLASSES=0`, `0` emojis crudos, `OVER_LIMIT_FILES=0` (`<= 550` coordinadores/rutas/`index`, `<= 600` submódulos), `0` violaciones `dependency-cruiser` y preservación intacta de `OverlayOcclusionProvider`.

---

## (b) Diagnóstico Forense Exacto

### 1. Bloque A — Onboarding, `LoginScreen` y `TopBar`

| Archivo y Línea Exacta                                                                            | Hallazgo Real Observado en Disco                                                                                                                                                                                                                                             | Impacto Operativo                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/desktop/src/renderer/features/onboarding/OnboardingWizardCoordinator.tsx` (`L48-50, L101-105, L270-317`) | La etapa `restore-ccbak` está incrustada en el coordinador sin botón `Examinar archivo .ccbak...` (a pesar de existir `bridge.selectFile` y `system:select-file` con `mode: 'PATH_ONLY'`). El input de Llave de Recuperación (`L298-305`) es `type="text"` abierto y muestra `placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"` (**8 bloques = 32 caracteres / 128 bits**), no tiene pegado normalizado ni nota explicando cuándo usar esta pantalla. Además `handleRestoreSubmit` carece de `try/catch` e indicador de carga. | Obliga a teclear rutas Windows manualmente, confunde al usuario al comparar 8 bloques del placeholder contra los 16 bloques impresos en la Hoja de Resguardo y expone caracteres sensibles en texto claro. |
| `apps/desktop/src/server/crypto/recovery-key.ts` (`L39-61`) y `RecoveryKeyCeremonyStep.tsx` (`L29-36, L100-108, L237-243`) | `generateRecoveryKey()` genera 32 bytes (64 hex) en 8 grupos de 8, mientras `RecoveryKeyCeremonyStep` normaliza y divide cada 4 caracteres (`normalizedKey.match(/.{1,4}/g)`), mostrando e imprimiendo **16 bloques de 4 caracteres**. `normalizeRecoveryKey` limpia guiones/espacios y pasa a mayúsculas. | Confirma compatibilidad total del backend al formatear o normalizar la llave de 64 hex en 16 bloques de 4 en la UI de restauración.                                     |
| `apps/desktop/src/renderer/features/onboarding/ClientPairingSteps.tsx` (`L25, L124-179`)         | `useState('192.168.1.50')` precarga una IP fija como texto oscuro (`L25`). El puerto `4820` (`L135-145`) carece de nota preventiva, `Perfil del Equipo` (`L148-159`) no explica las 3 modalidades (`CLIENT_LAN`, `CLIENT_REMOTE`, `CLIENT_HYBRID_BOSS`), y el bloque del código de 6 dígitos (`L161-178`) no indica que se genera en `Administración → Red y Servidor`. | Induce errores de conexión en redes reales (ej. `10.46.84.180`) y deja sin orientación al contador que instala una PC cliente por primera vez.                        |
| `apps/desktop/src/renderer/features/onboarding/RoleSelectStep.tsx` (`L24-42`)                     | La tarjeta izquierda `CONFIGURAR COMO PC PRINCIPAL` no muestra la etiqueta orientativa inicial (*"Empiece aquí si esta es la primera computadora del estudio"*).                                                                                                               | Un usuario nuevo puede dudar qué tarjeta elegir en el primer arranque.                                                                                                |
| `apps/desktop/src/renderer/features/onboarding/ServerSetupSteps.tsx` (`L180-187, L230-255, L277-296, L385-410`) | El indicador superior (`L180-187`) solo exhibe `1. Estudio` y `2. Jefe del Estudio` (oculta `3. Resguardo`). `Carpeta de Descargas Tributarias` (`L230-255`) no explica su propósito; el selector `<input type="color">` (`L279-286`) comparte el rótulo `Código hex:` sin etiqueta `"Elegir color"`; y `PIN Rápido` (`L385-410`) no explica que permite bloqueo rápido `Ctrl+L` e inicio de sesión diario. | Oculta el paso 3 hasta enviar el formulario y reduce la claridad de campos clave de personalización y acceso.                                                          |
| `apps/desktop/src/renderer/features/onboarding/RecoveryKeyCeremonyStep.tsx` (`L71-142, L141-205`) | Contenedores con `space-y-5` y `p-4` (`L71-72`, `L101`, `L141`) generan altura vertical excesiva en laptops `1366x768`, forzando scroll para alcanzar el botón `Confirmar y Activar Servidor`.                                                                                  | Puede ocultar el botón de confirmación final debajo del pliegue vertical.                                                                                             |
| `apps/desktop/src/renderer/features/onboarding/OnboardingWizardCoordinator.tsx` (`L180-252`)      | En `server-ready` (`Paso 4`), la dirección LAN (`L223-229`) no tiene botón `Copiar IP` en 1 clic; la ruta de descargas (`L215-220`) usa `truncate` dentro de `sm:grid-cols-2` recortando rutas Windows; y los botones finales (`L231-250`) carecen de recomendación clara de importar primero el libro Excel. | Dificulta compartir la IP al momento de vincular las demás estaciones y recorta la ruta real de descargas.                                                            |
| `apps/desktop/src/renderer/features/auth/LoginScreen.tsx` (`L141-212`) y `PasswordInput.tsx` (`L4-26, L56-75`) | `LoginScreen` alterna `authMode` (`Contraseña` / `PIN Rápido`) limpiando `secret`, pero no traslada el foco al input de credencial porque `PasswordInput` no recibe `inputRef`. Tampoco existe enlace/desplegable *"¿Olvidó su contraseña o PIN?"*.                    | Fricción al cambiar de modo de autenticación con el mouse y ausencia de guía ante olvido de credenciales.                                                             |
| `apps/desktop/src/renderer/features/shell/TopBar.tsx` (`L102-124`) y `useAuthSessionStore.ts` (`L118-119`) | `TopBar` (`L118-123`) evalúa `(p.transportMode === 'LAN' || p.transportMode === 'LOCAL_SERVER')` imprimiendo `LAN {p.latencyMs ?? 2} ms`, mientras `useAuthSessionStore` inicializa `transportMode: 'LOCAL_SERVER', latencyMs: 2`.                                       | En la propia PC Principal (`SERVER_MAIN` / `LOCAL_SERVER`) el badge superior muestra `LAN 2 ms` con una latencia ficticia en lugar de `Servidor Local Activo`.        |

### 2. Bloque B — Guías Contextuales (`InfoTip`) en los 6 Módulos

| Archivo y Línea Exacta                                                                                | Hallazgo Real Observado en Disco                                                                                                                                                         | Oportunidad de Guía Comercial                                                                                                              |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/desktop/src/renderer/components/`                                                               | Solo existe `PasswordInput.tsx`; no existe componente reutilizable `InfoTip.tsx`. En `Step1SheetsHeaders.tsx` (`L195-204`) hay un botón ad-hoc `HelpCircle` para cabeceras de 2 filas. | Centralizar `InfoTip.tsx` accesible (`Esc`, clic fuera, `0` `blue-*`, compatible con `WebContentsView`).                                  |
| `apps/desktop/src/renderer/features/importer/ImportWizardCoordinator.tsx` (`L315-362`, `509` líneas) y `Step1SheetsHeaders.tsx` (`L79-92`) | La pantalla inicial vacía (`importer-dropzone`) solo muestra texto descriptivo y botón de selección sin la barra horizontal de 4 pasos/beneficios. En Paso 1, el `<select>` de `Plantilla` (`L79-92`) no explica cómo opera frente a la detección automática. | Barra horizontal limpia de 4 pasos/beneficios en pantalla inicial + `InfoTip` junto a `Plantilla` (extrayendo `ImporterEmptyDropzone.tsx`). |
| `apps/desktop/src/renderer/features/board-0-9/BoardFiltersBar.tsx` (`L96-140, L271-285`) y `ClientRowActions.tsx` (`L157-212`) | `Solo Mi Cartera`, `Vista: Grupos 0-9 / Tabla Dinámica` y `Posible Retorno` carecen de `InfoTip` explicativo. Los tooltips de `Lanzar` (`L167`) y `360` (`L205`) son mínimos y no destacan el acceso ciego sin exponer claves ni la bóveda/constancias. | `InfoTip` en los 3 controles clave + `title` descriptivo enriquecido en `Lanzar` y `360`.                                                  |
| `apps/desktop/src/renderer/features/portals/PortalToolsRail.tsx` (`L109-123`)                         | El encabezado `Lanzador 18 Portales` (`L109-122`) no incluye guía breve sobre aislamiento de sesión ni acciones 1-clic.                                                                  | Texto guía inline dentro del riel derecho (`w-[280px]`) sin solapar nunca `PortalViewportAnchor` (`WebContentsView`).                      |
| `apps/desktop/src/renderer/features/campaigns/CampaignSelectorHeader.tsx` (`L66-69`)                  | El título `Campañas y Semáforo Tributario` no ofrece `InfoTip` explicando las 4 categorías del semáforo ni cómo vincular constancias PDF.                                               | `InfoTip` junto al título explicando semáforo de vencimientos y vinculación de constancias.                                                |
| `apps/desktop/src/renderer/features/hierarchy/HierarchyHubCoordinator.tsx` (`L57-59, L175-188`)       | No hay guía superior explicando el flujo jerárquico entre roles (`Trabajador -> Contador Principal -> Jefe`).                                                                            | Guía breve de 1 línea en cabecera para todos los roles operativos del módulo.                                                              |
| `apps/desktop/src/renderer/features/admin/TripleBackupPanel.tsx` (`L148-156`)                         | El panel entra directo en la tarjeta `1. Respaldo Local` sin un encabezado general ni `InfoTip` explicando qué cifra el archivo `.ccbak` y por qué requiere la Hoja de Resguardo de 256 bits. | Cabecera compacta de `Triple Respaldo` con `InfoTip` explicativo antes de las 3 tarjetas.                                                  |

### 3. Bloque C — Sistema Global de Toasts y Micro-Animaciones CSS Puras

| Archivo y Línea Exacta                                                                                | Hallazgo Real Observado en Disco                                                                                                                                                  | Impacto / Acción Requerida                                                                                                                  |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/desktop/src/renderer/hooks/` y `apps/desktop/src/renderer/components/`                           | No existe `useToastStore.ts` ni `ToastViewport.tsx`. Acciones críticas (`Copiar IP`, altas/acciones masivas del Tablero, Ficha 360°, Importador, Marca Blanca, Respaldos, Campañas y Órdenes Directas) solo dejan avisos estáticos locales o silenciosos. | Crear `useToastStore.ts` + `ToastViewport.tsx`, montarlo en `AppShellCoordinator` y `OnboardingWizardCoordinator`, y conectar los 12+ puntos clave. |
| `apps/desktop/src/renderer/styles/index.css` (`L1-83`)                                                | Solo contiene `@keyframes cc-eye-pop` (`L43-60`). No existen utilidades `animate-view-enter`, `animate-modal-enter`, `animate-drawer-enter`, `animate-toast-enter`, feedback táctil ni `@media (prefers-reduced-motion: reduce)`. | Añadir los 4 `@keyframes`, utilidades a 60 fps (`opacity` + `transform`) y anulación obligatoria bajo `prefers-reduced-motion: reduce`.     |
| `ShellContentRouter.tsx` (`L72-162`), `ClientDrawer360Coordinator.tsx` (`L112-120`) y 7 modales clave | Cambios de ruta, pasos de Onboarding/Importador, Drawer 360° y los 7 modales (`CreateClientModal`, `AssignRucModal`, `VaultEntryFormModal`, `EmitDirectOrderModal`, `CreateCampaignModal`, `RestoreCcbakModal`, `UserInspectorEditModal`) montan sin transición visual. | Aplicar `animate-view-enter`, `animate-drawer-enter`, `animate-modal-enter` y feedback `active:scale-[0.98]` en botones primarios clave.   |

### 4. Cruce con Pruebas Existentes Impactadas

| Archivo de Prueba y Líneas Exactas                                             | Comportamiento Actual Verificado                                                                                                                                                              | Acción Requerida en `PLAN-UAT-09`                                                                                                                                            |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/renderer/webcontents-zorder-guard.test.tsx` (`L266-273`)                | En la prueba de `Onboarding Cliente`, hace clic en `onboarding-select-client-btn`, escribe `'654321'` en `onboarding-pairing-code-input` y pulsa enviar **sin ingresar IP**, confiando en el valor fijo `'192.168.1.50'`. | **Impacto directo en `UAT-09A`:** al dejar `host` vacío por defecto, la prueba debe escribir una IP (ej. `10.46.84.180`) en `onboarding-pairing-host-input` antes de enviar. |
| `tests/renderer/onboarding-and-create-client.test.tsx` (`L144-246, L248-335`)  | Verifica Pasos 1–4 de Onboarding (que Paso 3 no tenga botón `Volver`, presencia de `onboarding-step-3-badge`, `title` en descargas y resumen LAN) y `CreateClientModal`.                        | Preservar `onboarding-step-3-badge` (`Paso 3 de 3`), ausencia de `Volver` en Paso 3, `title` completo en Paso 4 y añadir pruebas para `RestoreCcbakStep`, `Copiar IP` y `"Elegir color"`. |
| `tests/renderer/runtime-hydration-ui.test.tsx` (`L180-183, L395-451`)          | Valida `LoginScreen` (cambio a PIN, toggle visibilidad, errores IPC) y ausencia de `'192.168.1.50'` en Admin.                                                                                  | Preservar `testId`s actuales de `LoginScreen`; sumar aserción de foco automático al alternar `Contraseña` <-> `PIN Rápido` y apertura del desplegable de recuperación.       |
| `tests/renderer/board-and-multisession.test.tsx` & `board-09-uat08.test.tsx`   | Valida Tablero 0–9, `PortalToolsRail` y lanzamientos a Multi-Sesión.                                                                                                                          | Mantener intactos todos los `data-testid` y textos validados; probar nuevos `InfoTip`s y que los toasts de creación/asignación RUC/acciones masivas se disparen correctamente. |
| `tests/renderer/admin-center-ui.test.tsx` (`L348-527`)                         | Prueba copia IP en `ServerOneClickCard`, `WhiteLabelSettingsForm`, `TripleBackupPanel` (`Examinar archivo .ccbak...`, USB 1-clic).                                                            | Limpiar `useToastStore` en `beforeEach`/`afterEach` y verificar emisión de toasts al copiar IP, guardar Marca Blanca, crear respaldo local y autorizar USB.                   |
| `tests/renderer/importer-persistence-ux.test.tsx` (`L228-295`)                 | Verifica `importer-dropzone`, Pasos 1–4 y `commit`.                                                                                                                                           | Conservar `data-testid="importer-dropzone"` y `importer-select-file-btn` al extraer `ImporterEmptyDropzone.tsx`; validar barra de 4 pasos/beneficios y toast en `commit`.     |
| `tests/renderer/responsive-anti-overflow.test.tsx` (`L66-147`)                 | Verifica `shellRoot.scrollWidth <= shellRoot.clientWidth`, clases de `main` y `0` emojis en `1280x720`, `1366x768` y `1920x1080` sobre las 5 rutas principales.                               | Mantener `InfoTip` cerrado inicialmente, `ToastViewport` con `fixed` sin alterar `scrollWidth` del shell y `0` emojis en nuevos textos/componentes.                           |

---

## (c) Diseño Técnico Detallado

### Arquitectura Transversal de Pulido Comercial (`UAT-09A` + `UAT-09B`)

```mermaid
flowchart LR
    Boot["Onboarding (Inicio, Pasos 1-4, ClientPairing, RestoreCcbakStep) + LoginScreen"] -->|"Foco auto + 16 bloques 64 hex + Sin IP fija"| Auth["useAuthSessionStore + TopBar (Servidor Local Activo)"]
    Auth --> Shell["AppShellCoordinator (ToastViewport + ShellContentRouter animate-view-enter)"]
    Info["InfoTip.tsx (? accesible, Esc/clic fuera, 0 blue-*)"] --> Modules["Importador, Tablero 0-9, Campañas, Triple Respaldo"]
    RailGuide["Guías inline seguras (PortalToolsRail, HierarchyHub, ImporterEmptyDropzone)"] --> Modules
    ToastStore["useToastStore.ts (max 3, 3.5s, dismiss/clear)"] --> ToastUI["ToastViewport.tsx (bottom-right o top-bar fuera de WebContentsView)"]
    Actions["Acciones clave: Copiar IP, Tablero, Ficha 360, Bóveda, Importador, Admin, Campañas, Jerarquía"] --> ToastStore
    CSS["styles/index.css (@keyframes 60fps + prefers-reduced-motion: reduce)"] --> Shell
    CSS --> Modals["7 Modales + ClientDrawer360 + ToastViewport"]
```

### 1. Sub-Lote `UAT-09A`: Bloque A — Onboarding, `LoginScreen` y `TopBar`

1. **Restauración desde Respaldo `.ccbak` (`RestoreCcbakStep.tsx` + `OnboardingWizardCoordinator.tsx`):**
   - Extraer la etapa `'restore-ccbak'` de `OnboardingWizardCoordinator.tsx` a `apps/desktop/src/renderer/features/onboarding/RestoreCcbakStep.tsx`:
     - Añadir nota informativa breve en la parte superior (estilo neutro/ámbar institucional sin `blue-*`): *"Use esta opción solo si formateó la PC o migró a un equipo nuevo y cuenta con su archivo .ccbak y su Hoja de Resguardo impresa."*
     - En el campo **Ruta del Archivo `.ccbak`**, mantener input controlado + agregar botón nativo **`Examinar archivo .ccbak...`** (`data-testid="onboarding-restore-browse-btn"`) conectado en `OnboardingWizardCoordinator` a:
       `bridge.selectFile({ title: 'Seleccionar respaldo cifrado .ccbak', mode: 'PATH_ONLY', filters: [{ name: 'Respaldos ContabCore', extensions: ['ccbak'] }] })`.
     - En el campo **Llave de Recuperación Física (256 bits)**:
       - Reemplazar `<input type="text">` por `<PasswordInput testId="onboarding-restore-key-input" toggleTestId="onboarding-restore-key-toggle" ... />` con visibilidad controlada (oculta por defecto y con botón ojo accesible).
       - Usar placeholder de **16 bloques de 4** (`XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX`).
       - Helper puro `formatRecoveryKeyInput(raw: string): string` (en `RestoreCcbakStep.tsx`): tolera cualquier guion, espacio o salto de línea al pegar/escribir, filtra caracteres hex válidos (`/[^0-9A-Fa-f]/g`), limita a 64 caracteres hexadecimales y agrupa automáticamente cada 4 caracteres con guiones (`XXXX-XXXX-...` hasta 16 bloques). Mostrar contador discreto `N/64 caracteres hex (16 bloques)` debajo del input.
       - Enviar `restoreFromBackupFile(restorePath.trim(), normalizedOrFormattedKey)` dentro de `try/catch` con estado `submitting`, banner claro para éxito vs error, y refresco `bridge.getBootstrap().then(applyBootstrap)` cuando `res.ok === true`.

2. **Vincular Estación de Trabajo (`ClientPairingSteps.tsx`):**
   - Cambiar `useState('192.168.1.50')` a `useState('')`.
   - En el input de IP (`data-testid="onboarding-pairing-host-input"`): usar `placeholder="Ej.: 10.46.84.180"`. Al hacer clic en un servidor autodetectado (`L107-111`), rellenar `host` y `port` automáticamente. En `handleSubmit`, validar `if (!host.trim()) return setErrorMessage('Ingrese la dirección IP de la PC Principal o seleccione un equipo detectado.');`.
   - Junto al campo de puerto `4820`: añadir nota discreta `No modifique el puerto salvo indicación técnica`.
   - Debajo de `<select>` **Perfil del Equipo**: mostrar una línea explicativa dinámica o comparativa concisa:
     - `CLIENT_LAN`: *Estación de Oficina — conecta directo por cable o Wi-Fi dentro de la red local del estudio.*
     - `CLIENT_REMOTE`: *Estación Remota — conecta cifrada desde fuera de la oficina mediante red privada Tailscale.*
     - `CLIENT_HYBRID_BOSS`: *Equipo Híbrido — laptop de gerencia que alterna oficina y acceso remoto con caché offline ampliada.*
   - Dentro del bloque **Código de Vinculación (6 dígitos)**: agregar guía de 1 línea: *"En la PC Principal, vaya a Administración → Red y Servidor y genere un código de 6 dígitos."*

3. **Inicio y Pasos 1 a 4 de Onboarding (`RoleSelectStep.tsx`, `ServerSetupSteps.tsx`, `RecoveryKeyCeremonyStep.tsx`, `OnboardingWizardCoordinator.tsx`):**
   - **Inicio (`RoleSelectStep.tsx`):** añadir píldora/etiqueta breve en la cabecera de la tarjeta izquierda: `"Empiece aquí si esta es la primera computadora del estudio"`.
   - **Paso 1 (`ServerSetupSteps.tsx`):**
     - Mostrar los 3 pasos desde el inicio en la barra de progreso superior (`1. Estudio · 2. Jefe del Estudio · 3. Resguardo`), con `3. Resguardo` en estilo inactivo/pendiente durante las fases 1 y 2.
     - Bajo **Carpeta de Descargas Tributarias**, añadir subtítulo corto: *"Aquí se organizarán automáticamente las constancias PDF por empresa"*.
     - Junto al `<input type="color" data-testid="onboarding-brand-color-picker" />`, añadir rótulo discreto `"Elegir color"` (manteniendo `onboarding-brand-hex-input` limpio a la derecha).
   - **Paso 2 (`ServerSetupSteps.tsx`):**
     - Bajo **PIN Rápido (4–6 dígitos)**, añadir 1 línea explicativa: *"Permite bloquear su pantalla en segundos con Ctrl+L o iniciar sesión diaria más rápido"*.
   - **Paso 3 (`RecoveryKeyCeremonyStep.tsx`):**
     - Compactar espaciado vertical (`space-y-5` -> `space-y-3`, alertas `p-3.5` -> `p-2.5`, bloque oscuro `p-4` -> `p-3`, celdas `py-2` -> `py-1.5`, cuadro de confirmación `p-4 space-y-3` -> `p-3 space-y-2`) para que quepa holgado en `1366x768` sin scroll innecesario, reforzando el aviso de resguardo físico fuera de la PC y conservando `data-testid="onboarding-step-3-badge"` (`Paso 3 de 3`) sin botón `Volver`.
   - **Paso 4 (`OnboardingWizardCoordinator.tsx`):**
     - En la ruta de descargas (`L214-220`), reemplazar `truncate` por `break-all` preservando `title={readyDownloadsPath}` completo para lectura íntegra sin recorte agresivo.
     - En **Dirección LAN para otras PCs** (`L222-229`), agregar botón **`Copiar IP`** (`data-testid="onboarding-copy-lan-ip-btn"`) en 1 clic junto a `${readyLanIp}:${readyPort}` (cuando `readyLanIp` existe) con feedback visual inmediato (`Copiado`) + disparo de `pushToast` (`success`) y limpieza segura de `setTimeout` al desmontar.
     - Encima de los botones finales, agregar línea de recomendación clara: *"Recomendado: importe ahora su libro Excel para cargar todas sus empresas en segundos"*.

4. **`LoginScreen.tsx` y `PasswordInput.tsx`:**
   - En `PasswordInput.tsx`: aceptar prop opcional `inputRef?: Ref<HTMLInputElement>` y reenviarla al `<input ref={inputRef} ... />`.
   - En `LoginScreen.tsx`:
     - Mantener `secretInputRef = useRef<HTMLInputElement | null>(null)` pasado a `PasswordInput`. Al hacer clic en `Contraseña` o `PIN Rápido`, ejecutar `queueMicrotask(() => secretInputRef.current?.focus())` (o `requestAnimationFrame`) para enfocar inmediatamente el campo de clave/PIN.
     - Debajo del botón `Iniciar Sesión Segura`, añadir botón discreto **`¿Olvidó su contraseña o PIN?`** (`data-testid="login-recovery-help-btn"`, `aria-expanded={recoveryHelpOpen}`) que despliega un panel compacto (`data-testid="login-recovery-help-box"`):
       - Usuario estándar / contador: *"Solicite al Jefe del Estudio restablecer su contraseña o desbloquear su PIN desde Administración → Usuarios y Roles."*
       - Único Jefe del Estudio sin acceso: *"Si perdió el acceso en esta PC Principal, use su archivo de respaldo cifrado (.ccbak) y su Hoja de Resguardo de 256 bits para restaurar el estudio."*

5. **`TopBar.tsx` — Indicador de Transporte en PC Principal vs Estación:**
   - En `TopBar.tsx` (`L102-124`):
     - Evaluar en orden estricto:
       1. `offline` (`OFFLINE_READONLY` / `OFFLINE`): mantiene el badge ámbar `Offline - Solo Lectura`.
       2. `p.transportMode === 'TAILSCALE'`: mantiene `Remoto Tailscale (${p.latencyMs ?? 34} ms)`.
       3. `p.transportMode === 'LOCAL_SERVER' || p.bootstrap.nodeRole === 'SERVER_MAIN'`: renderiza badge esmeralda con icono `Server` y texto exacto **`Servidor Local Activo`** (sin latencia inventada `2 ms`).
       4. `p.transportMode === 'LAN'` (estaciones cliente `CLIENT_LAN` / `CLIENT_HYBRID_BOSS`): preserva `LAN ${p.latencyMs ?? 2} ms`.

---

### 2. Sub-Lote `UAT-09B`: Bloque B (`InfoTip` + Guías) y Bloque C (`Toast` + Micro-Animaciones CSS)

#### B.1 Componente `apps/desktop/src/renderer/components/InfoTip.tsx`
- Props:
  ```ts
  export interface InfoTipProps {
    label: string;
    content: string;
    testId?: string;
    align?: 'start' | 'end';
    placement?: 'bottom' | 'top';
    nativeTitleOnly?: boolean;
  }
  ```
- Comportamiento:
  - Si `nativeTitleOnly` es `true`, renderiza un indicador compacto con `title={content}` y `aria-label={label}` sin popover flotante en DOM.
  - Por defecto renderiza botón compacto `<button type="button" aria-label={label} aria-expanded={open} ...>` con icono `?` (`HelpCircle` `h-3.5 w-3.5`) en tonos neutros (`text-slate-500 hover:border-brand-border hover:bg-brand-soft hover:text-brand-text`, `0` clases `blue-*`).
  - Clic abre/cierra el popover (`role="tooltip"` o contenedor contextual `z-40 w-64 max-w-[85vw] rounded-lg border border-brand-border bg-white p-2.5 text-left text-[11px] font-normal leading-relaxed text-slate-700 shadow-lg`).
  - Cierra automáticamente con tecla `Escape` o clic fuera (`pointerdown` en `document` mientras `open === true`).
  - Para prevenir choque con `OverlayOcclusionProvider`, cuando el clic es dentro del contenedor no propaga a filas/controles padre (`e.stopPropagation()`).

#### B.2 Integración en los 6 Módulos
1. **Importador Excel (`ImporterEmptyDropzone.tsx` + `ImportWizardCoordinator.tsx` + `Step1SheetsHeaders.tsx`):**
   - Extraer el bloque `st.phase === 'empty'` de `ImportWizardCoordinator.tsx` (`L315-362`) hacia `ImporterEmptyDropzone.tsx`, manteniendo intactos `data-testid="importer-dropzone"`, `importer-select-file-btn` e `importer-file-input`.
   - Incluir debajo de la descripción una grilla horizontal limpia de 4 pasos/beneficios (`data-testid="importer-benefits-strip"`):
     - `1. Detecta sus hojas`
     - `2. Clasifica activos y bajas`
     - `3. Cifra sus claves`
     - `4. Nada se guarda hasta su confirmación final`
   - En `Step1SheetsHeaders.tsx` (`L79-92`), agregar `<InfoTip testId="importer-template-infotip" label="Ayuda sobre plantillas de importación" align="end" content="Detección automática analiza su Excel cada vez. Si elige una plantilla guardada, aplica al instante el mapeo de columnas y reglas de colores de un formato previo." />` junto a `importer-template-select`.
2. **Tablero 0–9 (`BoardFiltersBar.tsx` + `ClientRowActions.tsx`):**
   - En `BoardFiltersBar.tsx`:
     - Junto a `Solo Mi Cartera`: `<InfoTip testId="board-infotip-only-mine" align="end" label="Ayuda sobre Solo Mi Cartera" content="Muestra solo las empresas asignadas a su usuario. Los Contadores Operativos ven únicamente su cartera; Gerencia puede alternar para ver la cartera completa del estudio." />`.
     - Junto a `Vista: Grupos 0-9 / Tabla Dinámica`: `<InfoTip testId="board-infotip-view-mode" align="end" label="Ayuda sobre modos de vista" content="Grupos 0-9 organiza por último dígito del RUC con vencimientos SUNAT. Tabla Dinámica permite ordenar columnas y aplicar acciones masivas por lote." />`.
     - Junto a `Posible Retorno` (pestaña `SUSPENDIDOS`): `<InfoTip testId="board-infotip-posible-retorno" align="end" label="Ayuda sobre Posible Retorno" content="Marca empresas en suspensión temporal que podrían reactivar actividades próximamente para hacerles seguimiento." />`.
   - En `ClientRowActions.tsx`:
     - Tooltip en `Lanzar` (cuando habilitado y clave sana): `"Abre el portal con inicio de sesión automático sin mostrar la clave (Enter / Doble clic)"`.
     - Tooltip en `360`: `"Abre la ficha integral, bóveda cifrada, notas y constancias (Shift+Enter)"`.
3. **Multi-Sesión (`PortalToolsRail.tsx`):**
   - Debajo de `Lanzador 18 Portales` (`L109-122`), dentro del riel lateral (`w-[280px]` fuera de `WebContentsView`), añadir texto guía conciso: *"Cada empresa abre en una sesión aislada. Use las acciones 1-clic para re-inyectar o archivar constancias."*
4. **Campañas y Semáforo (`CampaignSelectorHeader.tsx`):**
   - Junto al título `Campañas y Semáforo Tributario` (`L66-69`), agregar `<InfoTip testId="campaigns-infotip-semaphore" align="start" label="Ayuda sobre Semáforo y Constancias" content="El semáforo compara la fecha de vencimiento SUNAT por dígito 0-9: Rojo vencido, Naranja vence hoy, Ámbar por vencer y Verde presentado al vincular la constancia PDF o número de orden." />`.
5. **Centro Jerárquico (`HierarchyHubCoordinator.tsx`):**
   - En cabecera (`L57-59`, visible tanto para Jefe/CPA como para Trabajador), agregar barra discreta de 1 línea (`data-testid="hierarchy-flow-guide"`): *"Flujo operativo: Trabajador reporta → Contador Principal revisa/escala → Jefe decide y emite Órdenes Directas."*
6. **Administración → Triple Respaldo (`TripleBackupPanel.tsx`):**
   - Añadir barra superior compacta antes de las 3 tarjetas (`data-testid="backups-header-guide"`) con título `Triple Respaldo Cifrado (.ccbak)` + `<InfoTip testId="backups-infotip-ccbak" align="start" label="Ayuda sobre respaldo .ccbak y Hoja de Resguardo" content="Un archivo .ccbak protege la base SQLite completa, empresas, bóveda cifrada de claves y configuraciones. Requiere su Hoja de Resguardo física de 256 bits para descifrarse si cambia o formatea la PC." />`.

#### C.1 Store Global `useToastStore.ts` y `ToastViewport.tsx`
- **`apps/desktop/src/renderer/hooks/useToastStore.ts`:**
  - `export type ToastTone = 'success' | 'info' | 'warning' | 'error';`
  - `export interface PushToastInput { tone: ToastTone; title: string; description?: string; durationMs?: number; }`
  - `export interface ToastRecord extends PushToastInput { id: string; durationMs: number; }`
  - Máximo `3` toasts visibles simultáneos (`[...s.toasts, next].slice(-3)`), auto-cierre por defecto `3500 ms` mediante `Map<string, ReturnType<typeof setTimeout>>` con limpieza determinista en `dismissToast(id)` y `clearToasts()`.
- **`apps/desktop/src/renderer/components/ToastViewport.tsx`:**
  - Prop opcional `portalWorkspaceVisible?: boolean` (calculada en `AppShellCoordinator` como `s.activeRoute === 'workspace' && workspaceTabsCount > 0 && !hasActiveOverlay`).
  - Cuando `portalWorkspaceVisible` es `true`, posiciona los toasts en `top-2 right-4` (estrictamente sobre la franja de `TopBar` de `56 px`, nunca invadiendo el rectángulo nativo `WebContentsView` que empieza debajo de las pestañas y barra de navegación del portal). En el resto de pantallas o cuando hay un overlay ocluyendo el portal, posiciona en `bottom-4 right-4`.
  - Renderiza `aria-live="polite"` (`data-testid="toast-viewport"`), cada tarjeta con `role="status"`, `animate-toast-enter`, borde lateral por tono (`emerald` / `brand` / `amber` / `red`, `0` clases `blue-*`) y botón cerrar `×` (`aria-label="Cerrar notificación"`).
- **Conexión de toasts en acciones clave:**
  1. `ServerOneClickCard.tsx` (`handleCopyIp`) y `OnboardingWizardCoordinator.tsx` (Paso 4 `Copiar IP`).
  2. `useBoardActions.ts`: `submitCreateClient` (`success` o `warning` si falló Clave SOL parcial), `submitAssignRuc`, `runBulkAssign`, `runBulkLifecycle`, `runBulkAddTag`.
  3. `ClientDrawer360Coordinator.tsx` (`onSaveSummary`, `onSaveFields`) y `TabVaultEntries.tsx` (`handleSubmitForm` crear/editar, `handleRehabilitate`, `handleDelete`).
  4. `ImportWizardCoordinator.tsx` (`commitBatch`).
  5. `WhiteLabelSettingsForm.tsx` (`handleSubmit`) y `TripleBackupPanel.tsx` (`onCreateLocalBackup`, `handleAuthorizeDetected`).
  6. `useCampaignsBoardController.ts` (`createCampaignConfirm`) y `useHierarchyHubController.ts` (`confirmEmitOrder`).

#### C.2 Tabla de Micro-Animaciones CSS Puras (`apps/desktop/src/renderer/styles/index.css`)

| Clase Utilidad          | Keyframe CSS        | Curva y Duración           | Puntos de Aplicación Exactos                                                                                                            |
| ----------------------- | ------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `.animate-view-enter`   | `cc-view-enter`     | `180ms ease-out both` (`opacity: 0; translateY(6px)` -> `1; 0`) | `ShellContentRouter.tsx` (cambio de ruta con `key={activeRoute}`), etapas de `OnboardingWizardCoordinator.tsx` (`key={stage}`), fases de `ServerSetupSteps.tsx` (`key={phase}`) y pasos de `ImportWizardCoordinator.tsx` (`key={`${st.phase}-${st.step}`}`) |
| `.animate-modal-enter`  | `cc-modal-enter`    | `160ms ease-out both` (`opacity: 0; scale(0.97)` -> `1; 1`) | `CreateClientModal.tsx`, `AssignRucModal.tsx`, `VaultEntryFormModal.tsx`, `EmitDirectOrderModal.tsx`, `CreateCampaignModal.tsx`, `RestoreCcbakModal.tsx`, `UserInspectorEditModal.tsx` |
| `.animate-drawer-enter` | `cc-drawer-enter`   | `200ms ease-out both` (`opacity: 0; translateX(16px)` -> `1; 0`) | `<aside data-testid="client-360-drawer">` en `ClientDrawer360Coordinator.tsx`                                                           |
| `.animate-toast-enter`  | `cc-toast-enter`    | `180ms ease-out both` (`opacity: 0; translateY(8px) scale(0.98)` -> `1; 0 scale(1)`) | Cada tarjeta de notificación dentro de `ToastViewport.tsx`                                                                              |
| `.cc-btn-press` / Tailwind | Transición `transform` | `active:scale-[0.98] disabled:active:scale-100 transition-transform` | Botones primarios (`bg-brand`) en Onboarding, Login, Tablero 0–9, Ficha 360°, Campañas, Jerarquía, Importador y Administración           |
| Accesibilidad Windows   | `@media (prefers-reduced-motion: reduce)` | `animation: none !important; transition: none !important` | Anula `.animate-view-enter`, `.animate-modal-enter`, `.animate-drawer-enter`, `.animate-toast-enter`, `.cc-eye-toggle-active` y `.cc-btn-press` |

---

## (d) Mapa Exacto de Archivos a Crear/Modificar por Sub-Lote con Presupuesto de Líneas

### Sub-Lote `UAT-09A`: Bloque A (Onboarding, `LoginScreen` y `TopBar`) — `COMPLETADO`

| Archivo                                                                          | Acción    | Líneas Base | Límite | Líneas Finales | Responsabilidad en `UAT-09A`                                                                                                                               |
| -------------------------------------------------------------------------------- | --------- | ----------- | ------ | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/desktop/src/renderer/components/PasswordInput.tsx`                         | Modificar | 107         | 600    | 110            | Agregar prop opcional `inputRef?: Ref<HTMLInputElement>` para enfocar desde `LoginScreen` y `RestoreCcbakStep`                                             |
| `apps/desktop/src/renderer/features/onboarding/RestoreCcbakStep.tsx`             | Crear     | 0           | 180    | 171            | Paso `.ccbak` con botón nativo `Examinar archivo .ccbak...`, llave 16 bloques (64 hex) con pegado inteligente + `PasswordInput`, nota de uso y feedback    |
| `apps/desktop/src/renderer/features/onboarding/OnboardingWizardCoordinator.tsx`  | Modificar | 321         | 330    | 325            | Conectar `RestoreCcbakStep` + `bridge.selectFile` (`PATH_ONLY`), añadir `Copiar IP` (feedback inline 2 s) en Paso 4, `break-all` con `title` completo y recomendación Importador |
| `apps/desktop/src/renderer/features/onboarding/RoleSelectStep.tsx`               | Modificar | 103         | 600    | 109            | Añadir etiqueta orientativa breve en tarjeta izquierda (`PC Principal`)                                                                                    |
| `apps/desktop/src/renderer/features/onboarding/ServerSetupSteps.tsx`             | Modificar | 447         | 600    | 466            | Stepper con 3 pasos visibles (`1. Estudio · 2. Jefe del Estudio · 3. Resguardo`), subtítulo descargas, `"Elegir color"` y nota de PIN rápido               |
| `apps/desktop/src/renderer/features/onboarding/RecoveryKeyCeremonyStep.tsx`      | Modificar | 247         | 600    | 247            | Compactar espaciado vertical para pantallas estándar sin scroll innecesario y reforzar aviso de resguardo externo                                          |
| `apps/desktop/src/renderer/features/onboarding/ClientPairingSteps.tsx`           | Modificar | 207         | 600    | 231            | Quitar `'192.168.1.50'` fijo (`useState('')` + placeholder `Ej.: 10.46.84.180`), guía de código 6 dígitos, explicación de perfiles y nota en puerto `4820` |
| `apps/desktop/src/renderer/features/auth/LoginScreen.tsx`                        | Modificar | 216         | 600    | 247            | Foco automático al alternar `Contraseña` / `PIN Rápido` vía `inputRef` y desplegable discreto `"¿Olvidó su contraseña o PIN?"`                              |
| `apps/desktop/src/renderer/features/shell/TopBar.tsx`                            | Modificar | 224         | 600    | 234            | Mostrar `Servidor Local Activo` cuando `transportMode === 'LOCAL_SERVER'` o `nodeRole === 'SERVER_MAIN'`, preservando `LAN`/`Tailscale`/`Offline`          |
| `tests/renderer/webcontents-zorder-guard.test.tsx`                               | Modificar | 345         | 600    | 358            | Validar campo vacío e ingresar IP en `onboarding-pairing-host-input` en prueba de emparejamiento cliente tras retirar el valor fijo `'192.168.1.50'`        |
| `tests/renderer/onboarding-and-create-client.test.tsx`                           | Modificar | 336         | 600    | 459            | Probar `Examinar archivo .ccbak...`, llave 16 bloques con pegado inteligente, `ClientPairingSteps` sin IP fija, stepper 3 pasos y `Copiar IP` en Paso 4     |
| `tests/renderer/runtime-hydration-ui.test.tsx`                                   | Modificar | 452         | 600    | 468            | Probar foco automático en `LoginScreen`, ayuda de recuperación y badge `Servidor Local Activo` vs `LAN` en `TopBar`                                        |

### Sub-Lote `UAT-09B`: Bloque B (`InfoTip` + Guías) y Bloque C (`Toast` + Micro-Animaciones CSS) — `COMPLETADO`

| Archivo                                                                          | Acción    | Líneas Base | Límite | Líneas Finales | Responsabilidad en `UAT-09B`                                                                                                                 |
| -------------------------------------------------------------------------------- | --------- | ----------- | ------ | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/desktop/src/renderer/styles/index.css`                                     | Modificar | 83          | N/A    | 167            | Añadir `@keyframes` (`cc-view-enter`, `cc-modal-enter`, `cc-drawer-enter`, `cc-toast-enter`), `.cc-btn-press` y `@media (prefers-reduced-motion: reduce)` |
| `apps/desktop/src/renderer/components/InfoTip.tsx`                               | Crear     | 0           | 110    | 90             | Botón `?` compacto y accesible (`Esc`, clic fuera, `0` `blue-*`, soporte `nativeTitleOnly`)                                                  |
| `apps/desktop/src/renderer/hooks/useToastStore.ts`                               | Crear     | 0           | 95     | 82             | Store Zustand de notificaciones (`pushToast`, `dismissToast`, `clearToasts`, máx. 3 simultáneos, auto-cierre 3.5 s y limpieza en `Map`)     |
| `apps/desktop/src/renderer/components/ToastViewport.tsx`                         | Crear     | 0           | 125    | 76             | Viewport flotante `role="status"` / `aria-live="polite"`, cierre `×`, `animate-toast-enter` y ubicación segura frente a `WebContentsView`    |
| `apps/desktop/src/renderer/features/shell/AppShellCoordinator.tsx`               | Modificar | 399         | 430    | 411            | Montar `<ToastViewport portalWorkspaceVisible={...} />` respetando oclusión de `WebContentsView`                                             |
| `apps/desktop/src/renderer/features/shell/ShellContentRouter.tsx`                | Modificar | 163         | 600    | 159            | Envolver vistas por `key={activeRoute}` con `animate-view-enter` preservando geometría flex de `workspace`                                   |
| `apps/desktop/src/renderer/features/onboarding/OnboardingWizardCoordinator.tsx`  | Modificar | 325         | 350    | 333            | Montar `<ToastViewport />`, emitir toast en `Copiar IP` (Paso 4) y aplicar `animate-view-enter` por etapa                                    |
| `apps/desktop/src/renderer/features/onboarding/ServerSetupSteps.tsx`             | Modificar | 466         | 600    | 466            | Aplicar `animate-view-enter` al cambiar fase 1 -> 2 y `.cc-btn-press` en botones primarios                                                   |
| `apps/desktop/src/renderer/features/importer/ImporterEmptyDropzone.tsx`          | Crear     | 0           | 95     | 86             | Extraer dropzone vacía del Importador añadiendo la barra horizontal de 4 pasos/beneficios clave                                              |
| `apps/desktop/src/renderer/features/importer/ImportWizardCoordinator.tsx`        | Modificar | 509         | 500    | 477            | Delegar dropzone en `ImporterEmptyDropzone`, aplicar `animate-view-enter` por paso y disparar toast en `commitBatch`                         |
| `apps/desktop/src/renderer/features/importer/Step1SheetsHeaders.tsx`             | Modificar | 313         | 600    | 320            | Añadir `InfoTip` junto al selector **Plantilla**                                                                                             |
| `apps/desktop/src/renderer/features/board-0-9/BoardFiltersBar.tsx`               | Modificar | 309         | 600    | 334            | Añadir `InfoTip` en `Solo Mi Cartera`, `Vista: Grupos 0-9 / Tabla Dinámica` y `Posible Retorno` + `.cc-btn-press`                            |
| `apps/desktop/src/renderer/features/board-0-9/ClientRowActions.tsx`              | Modificar | 289         | 600    | 289            | Tooltips descriptivos enriquecidos en `Lanzar` y `360`                                                                                       |
| `apps/desktop/src/renderer/features/board-0-9/useBoardActions.ts`                | Modificar | 333         | 600    | 369            | Conectar `pushToast` al crear cliente, asignar RUC y ejecutar acciones masivas en lote                                                       |
| `apps/desktop/src/renderer/features/board-0-9/CreateClientModal.tsx`             | Modificar | 466         | 600    | 466            | Añadir `animate-modal-enter` al diálogo y `.cc-btn-press` en guardar                                                                         |
| `apps/desktop/src/renderer/features/board-0-9/AssignRucModal.tsx`                | Modificar | 192         | 600    | 192            | Añadir `animate-modal-enter` al diálogo                                                                                                      |
| `apps/desktop/src/renderer/features/clients/ClientDrawer360Coordinator.tsx`     | Modificar | 387         | 420    | 398            | Añadir `animate-drawer-enter` al `<aside>` y `pushToast` al guardar Ficha Tributaria y Campos Dinámicos                                      |
| `apps/desktop/src/renderer/features/clients/TabVaultEntries.tsx`                 | Modificar | 182         | 600    | 199            | Conectar `pushToast` al guardar, editar, rehabilitar o eliminar credenciales de Bóveda                                                         |
| `apps/desktop/src/renderer/features/vault/VaultEntryFormModal.tsx`               | Modificar | 227         | 600    | 227            | Añadir `animate-modal-enter` al diálogo                                                                                                      |
| `apps/desktop/src/renderer/features/portals/PortalToolsRail.tsx`                 | Modificar | 269         | 600    | 277            | Añadir guía breve de sesión aislada y acciones 1-clic en el encabezado del riel derecho                                                      |
| `apps/desktop/src/renderer/features/campaigns/CampaignSelectorHeader.tsx`        | Modificar | 183         | 600    | 190            | Añadir `InfoTip` junto al título explicando semáforo y vinculación de constancias                                                            |
| `apps/desktop/src/renderer/features/campaigns/useCampaignsBoardController.ts`    | Modificar | 410         | 600    | 416            | Conectar `pushToast` al crear campaña                                                                                                        |
| `apps/desktop/src/renderer/features/campaigns/CreateCampaignModal.tsx`           | Modificar | 152         | 600    | 152            | Añadir `animate-modal-enter` al diálogo                                                                                                      |
| `apps/desktop/src/renderer/features/hierarchy/HierarchyHubCoordinator.tsx`       | Modificar | 330         | 355    | 337            | Añadir guía operativa de 1 línea en cabecera (`Trabajador -> CPA -> Jefe`)                                                                   |
| `apps/desktop/src/renderer/features/hierarchy/useHierarchyHubController.ts`      | Modificar | 295         | 600    | 301            | Conectar `pushToast` al emitir Orden Directa                                                                                                 |
| `apps/desktop/src/renderer/features/hierarchy/EmitDirectOrderModal.tsx`          | Modificar | 248         | 600    | 248            | Añadir `animate-modal-enter` al diálogo                                                                                                      |
| `apps/desktop/src/renderer/features/admin/ServerOneClickCard.tsx`               | Modificar | 202         | 600    | 208            | Conectar `pushToast` al copiar IP LAN o Tailscale                                                                                            |
| `apps/desktop/src/renderer/features/admin/WhiteLabelSettingsForm.tsx`            | Modificar | 344         | 600    | 350            | Conectar `pushToast` al guardar configuración Marca Blanca                                                                                   |
| `apps/desktop/src/renderer/features/admin/TripleBackupPanel.tsx`                 | Modificar | 346         | 600    | 371            | Añadir cabecera con `InfoTip` de `.ccbak` / 256 bits y conectar `pushToast` en respaldo local y autorización USB 1-clic                      |
| `apps/desktop/src/renderer/features/admin/RestoreCcbakModal.tsx`                 | Modificar | 108         | 600    | 109            | Añadir `animate-modal-enter` al diálogo y placeholder no bloqueante de 16 bloques                                                            |
| `apps/desktop/src/renderer/features/admin/UserInspectorEditModal.tsx`            | Modificar | 312         | 600    | 312            | Añadir `animate-modal-enter` al diálogo                                                                                                      |
| `tests/renderer/commercial-polish-uat09.test.tsx`                                | Crear     | 0           | 380    | 369            | Pruebas de `InfoTip` (`Esc`, clic fuera, `0` `blue-*`), guías en los 6 módulos, `useToastStore` (máx. 3, auto-cierre 3.5 s, cierre `×`, seguridad `WebContentsView`), toasts integrados y presencia de clases/keyframes CSS + `prefers-reduced-motion` |
| `tests/renderer/admin-center-ui.test.tsx`                                        | Modificar | 528         | 565    | 543            | Limpiar `useToastStore` y validar disparo de toasts en copia IP, Marca Blanca, respaldo local y USB 1-clic                                   |
| `tests/renderer/importer-persistence-ux.test.tsx`                                | Modificar | 371         | 600    | 437            | Validar barra de 4 pasos/beneficios en pantalla inicial, `InfoTip` en Plantilla y toast en `commit`                                          |

---

## (e) Plan de Pruebas y Compuertas DoD

### Pruebas Nuevas y de Regresión

1. **Sub-lote `UAT-09A`:**
   - `tests/renderer/onboarding-and-create-client.test.tsx`:
     - Restauración `.ccbak`: botón `Examinar archivo .ccbak...` invoca `selectFile` con `mode: 'PATH_ONLY'` y filtro `extensions: ['ccbak']`; pegado de llave con guiones/espacios la normaliza en 16 bloques (64 caracteres hex); `PasswordInput` oculta y alterna visibilidad; muestra nota explicativa de uso.
     - Inicio (`RoleSelectStep`): verifica etiqueta orientativa en tarjeta izquierda.
     - Pasos 1–4: barra superior con `1. Estudio · 2. Jefe del Estudio · 3. Resguardo` visible desde el Paso 1, subtítulo en descargas, rótulo `"Elegir color"`, explicación de `PIN Rápido`, Paso 3 compacto sin `Volver`, Paso 4 con botón `Copiar IP` + feedback inmediato, `title` completo sin `truncate` en ruta de descargas y recomendación de importar libro Excel.
   - `tests/renderer/webcontents-zorder-guard.test.tsx`:
     - `ClientPairingSteps`: campo IP inicia vacío (`value === ''`) con placeholder `Ej.: 10.46.84.180`, se autorrellena al hacer clic en equipo autodetectado, muestra guías de código 6 dígitos, perfil del equipo y nota en puerto `4820`.
   - `tests/renderer/runtime-hydration-ui.test.tsx`:
     - `LoginScreen`: alternar entre `Contraseña` y `PIN Rápido` mueve el foco (`document.activeElement`) al input `login-secret-input`; desplegable `¿Olvidó su contraseña o PIN?` muestra instrucciones claras para usuario y único Jefe del Estudio.
     - `TopBar`: con `nodeRole === 'SERVER_MAIN'` y `transportMode === 'LOCAL_SERVER'` muestra `Servidor Local Activo` sin `LAN 2 ms`; con `CLIENT_LAN` preserva `LAN 2 ms`; con `OFFLINE_READONLY` preserva `Offline - Solo Lectura`.

2. **Sub-lote `UAT-09B`:**
   - `tests/renderer/commercial-polish-uat09.test.tsx`:
     - `InfoTip`: abre por clic (`aria-expanded="true"`), cierra con `Escape` y clic fuera, sin clases `blue-*`.
     - Guías contextuales presentes en Importador (barra 4 pasos/beneficios + `InfoTip` Plantilla), Tablero 0–9 (`Solo Mi Cartera`, `Vista`, `Posible Retorno`, tooltips `Lanzar` y `360`), Multi-Sesión (`PortalToolsRail`), Campañas y Semáforo, Centro Jerárquico y Triple Respaldo.
     - `useToastStore` + `ToastViewport`: máximo 3 toasts visibles simultáneos, auto-cierre a `3500 ms` (con `vi.useFakeTimers()`), cierre manual `×`, posicionamiento seguro en la franja superior derecha cuando `activeRoute === 'workspace'` con portal visible sin oclusión, y disparo real en Ficha 360°, Bóveda, Tablero 0–9, Campañas y Jerarquía.
     - CSS y Micro-Animaciones: verificar que `styles/index.css` define `cc-view-enter`, `cc-modal-enter`, `cc-drawer-enter`, `cc-toast-enter` y `@media (prefers-reduced-motion: reduce)`, y que las vistas/modales/drawer aplican las clases esperadas.
   - Regresión obligatoria tras `UAT-09B`: `tests/renderer/admin-center-ui.test.tsx`, `tests/renderer/importer-persistence-ux.test.tsx`, `tests/renderer/board-and-multisession.test.tsx`, `tests/renderer/board-09-uat08.test.tsx`, `tests/renderer/ficha360-and-dropdowns-uat08.test.tsx`, `tests/renderer/responsive-anti-overflow.test.tsx`, `tests/renderer/contingency-readonly.test.tsx`.

### Compuertas Obligatorias de Cierre (`Definition of Done`)

1. `npm run audit:quality` -> `AUDIT_RESULT=PASS`, `OVER_LIMIT_FILES=0`, `EMOJI_VIOLATIONS=0`, `PLACEHOLDER_VIOLATIONS=0`, `BOM_VIOLATIONS=0`, `CRLF_VIOLATIONS=0`.
2. `npm run check:deps` -> `0` violaciones arquitectónicas `dependency-cruiser`.
3. `npm run typecheck` y `npm run lint` -> exit code `0`, `REMAINING_BLUE_CLASSES=0`.
4. `npm run format:check` -> formato Prettier validado.
5. `npm run test` -> 100 % de suites y pruebas Vitest en verde (bajo ABI Node y posterior restauración ABI Electron).
6. `npm run dist:pilot` y `npm run dist:commercial` -> compilación dual exitosa + `npm run smoke:desktop` (`SMOKE_BOOT_OK`, `SQLITE_ELECTRON_ABI=OK`).

---

## (f) Decisiones o Riesgos Confirmados

1. **Formato de 16 bloques (64 hex) en restauración `.ccbak` frente a `generateRecoveryKey()` (`8 x 8` vs `16 x 4`) — `CONFIRMADO`:**
   - En `UAT-09A` se implementó en `RestoreCcbakStep.tsx` el placeholder de 16 bloques, contador `N/64 caracteres hex (16 bloques)` y `formatRecoveryKeyInput` tolerante a guiones, espacios y saltos de línea. En `UAT-09B` se evaluará homologar el placeholder/ayuda en `RestoreCcbakModal.tsx` respetando las claves simuladas de `admin-center-ui.test.tsx`.
2. **Actualización de prueba existente `tests/renderer/webcontents-zorder-guard.test.tsx` (`L266-273`) al eliminar `'192.168.1.50'` — `CONFIRMADO`:**
   - Actualizada en `UAT-09A` para validar que `onboarding-pairing-host-input` inicia vacío y luego ingresar una IP válida (`10.46.84.180`) antes de enviar.
3. **Visibilidad de `ToastViewport` en `OnboardingWizardCoordinator` + `AppShellCoordinator` — `CONFIRMADO PARA UAT-09B`:**
   - En `UAT-09A`, Paso 4 usa feedback inline temporal (`Copiado` 2 s con limpieza segura en desmontaje); `ToastViewport` y la conexión con `pushToast` se montarán en `UAT-09B`.
4. **Posicionamiento adaptativo de `ToastViewport` en ruta `'workspace'` con `WebContentsView` activo — `CONFIRMADO PARA UAT-09B`:**
   - Dado que `WebContentsView` nativo cubre el área inferior derecha dentro de `PortalViewportAnchor`, cuando `activeRoute === 'workspace' && workspaceTabsCount > 0 && !hasActiveOverlay` `ToastViewport` se ubicará en `top-2 right-4` (banda superior de `TopBar`, fuera del rectángulo del portal) en lugar de `bottom-4 right-4`.
5. **Extracción modular en `RestoreCcbakStep.tsx` (`UAT-09A`) e `ImporterEmptyDropzone.tsx` (`UAT-09B`) — `CONFIRMADO`:**
   - `RestoreCcbakStep.tsx` (`171 / 180`) mantiene `OnboardingWizardCoordinator.tsx` (`325 / 330`) e `ImporterEmptyDropzone.tsx` mantendrá `ImportWizardCoordinator.tsx` (`<= 550`) dentro del presupuesto `OVER_LIMIT_FILES=0`.

---

## (g) Bitácora de Ejecución y Hallazgos

| Fecha / Fase                      | Estado       | Detalle de Inspección o Ejecución                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2026-12-02` / Inspección Forense | `COMPLETADO` | Verificación Git (`develop`, commit `e33046f`, árbol limpio). Auditoría completa en disco de `onboarding/` (`OnboardingWizardCoordinator.tsx`, `RoleSelectStep.tsx`, `ServerSetupSteps.tsx`, `RecoveryKeyCeremonyStep.tsx`, `ClientPairingSteps.tsx`), `recovery-key.ts`, `system-files-usb-ipc.ts`, `onboarding-auth-ipc.ts`, `onboarding-flows.ts`, `LoginScreen.tsx`, `PasswordInput.tsx`, `TopBar.tsx`, `AppShellCoordinator.tsx`, `ShellContentRouter.tsx`, `OverlayOcclusionProvider.tsx`, `styles/index.css`, `styles/tokens.css`, `PortalViewportAnchor.tsx`, `PortalToolsRail.tsx`, `ImportWizardCoordinator.tsx`, `Step1SheetsHeaders.tsx`, `BoardFiltersBar.tsx`, `ClientRowActions.tsx`, `useBoardActions.ts`, `ClientDrawer360Coordinator.tsx`, `TabVaultEntries.tsx`, `CampaignsBoardCoordinator.tsx`, `CampaignSelectorHeader.tsx`, `useCampaignsBoardController.ts`, `HierarchyHubCoordinator.tsx`, `useHierarchyHubController.ts`, `AdminCenterCoordinator.tsx`, `ServerOneClickCard.tsx`, `WhiteLabelSettingsForm.tsx`, `TripleBackupPanel.tsx`, `RestoreCcbakModal.tsx`, modales clave y pruebas (`webcontents-zorder-guard.test.tsx`, `onboarding-and-create-client.test.tsx`, `runtime-hydration-ui.test.tsx`, `board-and-multisession.test.tsx`, `admin-center-ui.test.tsx`, `importer-persistence-ux.test.tsx`, `responsive-anti-overflow.test.tsx`). Creación exclusiva de `docs_maestros/planes_uat/PLAN-UAT-09_PULIDO_COMERCIAL_GUIAS_TOASTS_Y_ANIMACIONES.md`. |
| `UAT-09A`                         | `COMPLETADO` (`99a5032`) | Implementación del Bloque A completo (`PasswordInput.tsx` `inputRef`, `RestoreCcbakStep.tsx` `171` líneas con selector nativo `.ccbak` y llave 16 bloques / 64 hex, `OnboardingWizardCoordinator.tsx` `325` líneas con Paso 4 `Copiar IP` inline, `RoleSelectStep.tsx`, `ServerSetupSteps.tsx`, `RecoveryKeyCeremonyStep.tsx`, `ClientPairingSteps.tsx` sin IP fija `'192.168.1.50'`, `LoginScreen.tsx` foco + recuperación y `TopBar.tsx` `Servidor Local Activo`) y cobertura de pruebas UI en `webcontents-zorder-guard.test.tsx`, `onboarding-and-create-client.test.tsx` y `runtime-hydration-ui.test.tsx`. Verificado con `58 / 58` suites (`193 / 193` tests) en verde y commit `99a5032` en `develop`. |
| `UAT-09B`                         | `COMPLETADO` | Implementación completa de Bloques B y C (`InfoTip.tsx` `90` líneas + guías en los 6 módulos con `ImporterEmptyDropzone.tsx` `86` líneas, `useToastStore.ts` `82` líneas + `ToastViewport.tsx` `76` líneas con posicionamiento seguro frente a `WebContentsView`, conexión de toasts en las 6 áreas clave y micro-animaciones CSS puras en `styles/index.css` con `@media (prefers-reduced-motion: reduce)`), pruebas `commercial-polish-uat09.test.tsx` (`369` líneas) + actualización de `admin-center-ui.test.tsx` e `importer-persistence-ux.test.tsx` y empaquetado dual final `dist:commercial` + `dist:pilot`. |
