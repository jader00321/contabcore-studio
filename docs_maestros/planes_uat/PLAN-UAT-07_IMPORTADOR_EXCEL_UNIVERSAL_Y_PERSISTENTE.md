# PLAN-UAT-07: Importador Excel Universal, Desempate Forense y Persistencia en Memoria

## (a) Metadatos y Estado Vivo

| Campo                 | Valor                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Documento             | `docs_maestros/planes_uat/PLAN-UAT-07_IMPORTADOR_EXCEL_UNIVERSAL_Y_PERSISTENTE.md`                                                                                                                                                                                                                                                                                                                                                                            |
| Alcance               | Remediación universal de los 5 bloques de mejoras del Importador Excel detectados tras pruebas reales sobre `CLAVES SOL 2026.xlsx` (`3` hojas: `CLAVE 26`, `EN TRAMITE`, `RTA 4TA`; `60` comentarios ocultos): (1) persistencia temporal del borrador entre pestañas con `useImportWizardStore.ts` e indicador en `SidebarNav.tsx`, (2) auto-desempate contextual en Paso 3 + letra de columna `Col. X` + mapeo nativo hacia `1. Resumen` (`clients`), (3) detección de sub-tablas con encabezados repetidos + filtro de filas solo-título + limpieza de fechas `< 1950` (`1899-12-30`) y secretos en texto libre, (4) corrección crítica campo-por-campo de `Fusionar Inteligente` en Bóveda, y (5) claridad, guías en español y acciones masivas en Pasos 1–4 |
| Línea Base Git        | Rama `develop`, commit certificado `75a7edb` (inicio) -> `0d9b288` (`UAT-07A` certificado al 100 %, `54 / 54` suites y `181 / 181` pruebas Vitest en verde)                                                                                                                                                                                                                                                                                                 |
| Estado del Plan       | `100 % COMPLETADO — LISTO PARA PRUEBA MANUAL UAT`                                                                                                                                                                                                                                                                                                                                                                                                              |
| División en Sub-Lotes | **2 sub-lotes atómicos (`UAT-07A` + `UAT-07B`)** con presupuesto estricto `OVER_LIMIT_FILES=0` (`<= 550` coordinadores/rutas/`index`, `<= 600` submódulos) y `0` violaciones `dependency-cruiser`                                                                                                                                                                                                                                                              |
| `UAT-07A`             | `COMPLETADO` (`0d9b288`) — Motor Backend Forense (`importer-types.ts`, `column-mapper.ts`, `subtable-header-detector.ts`, `excel-inspector.ts`, `importer-colors.ts`, `observation-tokenizer.ts`, `forensic-sanitizer.ts`, `duplicates-resolver.ts`, `import-client-persister.ts`) + suites de servidor (`importer-pilot-replica.test.ts`, `importer-duplicates-upsert.test.ts`, `importer-universal-forensics.test.ts`)                                  |
| `UAT-07B`             | `COMPLETADO` — Persistencia Zustand en memoria (`useImportWizardStore.ts`), indicador discreto en `SidebarNav.tsx` / `AppShellCoordinator.tsx`, helpers (`importer-column-helpers.ts`, `importer-wizard-helpers.ts`, `ui-labels.ts`), verificación de `importer.routes.ts` (`columnLetter`), mejoras UX/guías/acciones masivas en `ImportWizardCoordinator.tsx`, `Step1..Step4`, `DuplicateConsoleSideBySide.tsx` y `MissingRucAndDniTray.tsx` + suites UI (`importer-duplicates-ui.test.tsx`, `importer-persistence-ux.test.tsx`, `contingency-readonly.test.tsx`, `runtime-hydration-ui.test.tsx`) y compilación dual `dist:pilot` + `dist:commercial` |

### Justificación de División (`UAT-07A` vs `UAT-07B`)

1. **`UAT-07A` (Motor Backend Forense y Contratos de Saneamiento):** concentra las reglas puras e independientes de UI dentro de `apps/desktop/src/server/importer/`: desempate contextual de columnas (`DETRACCIONES_BN`, prioridad del bloque `RUC + USUARIO`, vacías/decimales sin colisión), mapeo nativo hacia las columnas tributarias reales de `clients` (`001_init.sql`), detección de sub-tablas con cabeceras repetidas y remapeo dinámico de columnas desplazadas, filtro de filas solo-título, limpieza de fechas `< 1950` (`1899-12-30` / `1899-12-31`) y secretos en columnas no-clave, fusión campo-por-campo de bóveda (intra-archivo y `UPSERT`), y metadatos retrocompatibles en `SheetInspectionReport` / `PendingRucRowReport` / `DryRunReport`. Permite certificar por completo los algoritmos universales en Vitest servidor antes de conectar la interfaz.
2. **`UAT-07B` (Persistencia Zustand, Indicador de Barra Lateral y UX de Pasos 1–4):** consume los nuevos campos opcionales de `UAT-07A` en `importer-ui-types.ts`, extrae el estado volátil de `ImportWizardCoordinator.tsx` hacia el store Zustand `useImportWizardStore.ts`, integra el indicador de borrador en curso en `SidebarNav.tsx`, implementa el botón `Descartar e importar otro archivo`, las etiquetas `Col. X · Encabezado`, guías en español, acciones masivas de `Observaciones`, chips de color sin `[#Hex]` y vista previa campo-por-campo de `Fusionar Inteligente`, cerrando con pruebas UI, auditorías y compilación dual `dist:pilot` + `dist:commercial`.

### Límites Estrictos del Alcance

#### Incluido en `PLAN-UAT-07`

1. **Bloque 1 — Persistencia temporal entre pestañas (`useImportWizardStore.ts` + `SidebarNav.tsx` + `ImportWizardCoordinator.tsx`):** preservación íntegra en memoria del archivo cargado y su progreso (Pasos 1 a 4, decisiones de duplicados y RUC) al navegar a `Tablero 0-9`, `Usuarios y Roles` u otros módulos, más botón `Descartar e importar otro archivo` (con confirmación inline cuando exista avance posterior al Paso 1) e indicador discreto en `SidebarNav.tsx`.
2. **Bloque 2 — Desempate contextual, letra de columna `Col. X` y mapeo real a `1. Resumen`:** desempate automático `DETRACCIONES_BN` por vecindad junto a `DETRACC` / `BCO. NACION`, prioridad del bloque contiguo a `RUC` + `USUARIO` para `dni_titular` / `vault:SUNAT_SOL:secret`, tratamiento no bloqueante de repetidas vacías o montos decimales, letra Excel `Col. X` visible en Paso 3 y mapeo directo de `ACREDIT.MYPE`, `PDT 710`, `RENTA ANUAL`, `BENEFICIARIO FINAL`, `FRACC`, `SIRE > AFECTO` y `CTAS CTES > Y/O AHORROS` hacia columnas nativas existentes de `clients`.
3. **Bloque 3 — Sub-tablas apiladas, separadores solo-título y saneamiento de fechas/secretos:** omisión y remapeo dinámico de encabezados repetidos a mitad de hoja, filtro automático de filas solo-título reportadas en bloque informativo colapsado, descarte de fechas seriales `< 1950` (`1899-12-30` / `1899-12-31`), enmascaramiento de secretos (`CLAVE`, `PASS`, `CONTRASENA`, `PGTA SECTA`) aunque estén en otra columna, rescate de texto libre en `FECHA INICIO` como nota operacional y preservación intacta de los 60 comentarios ocultos.
4. **Bloque 4 — Fix crítico de `Fusionar Inteligente` en Bóveda:** combinación campo-por-campo (`usernamePlain` y `plaintextSecret`) tanto en la fusión intra-archivo como en la persistencia `UPSERT` contra `vault_entries` y en la vista previa de `DuplicateConsoleSideBySide.tsx`, evitando perder un usuario válido cuando la otra fila solo aporta la contraseña (y viceversa).
5. **Bloque 5 — Claridad y agilidad en Pasos 1–4:** mini-guía de 1 línea en Pasos 1–4, conteo real `X filas con datos`, columna `Fila` fija (`sticky left-0`), etiqueta `Títulos en 2 filas combinadas` con ayuda `?` y badge `"Detectado automáticamente"`, colapso de tonos menores en Paso 2 sin títulos en `Ej.:`, singular/plural en Paso 3, valor real prellenado en `Observaciones` sin códigos `(MISSING)` / `(INVALID_MOD11)`, tilde `Error de fórmula`, barra de acciones masivas en 1 clic en `Observaciones` y chips de color en español + tooltips en `Consola de Duplicados`.

#### Excluido e Inmutable

- **Prohibido incluir en `PLAN-UAT-07` (quedan para `PLAN-UAT-08` y `PLAN-UAT-09`):**
  - Tablero 0–9 (fechas de vencimiento, `Renta 4ta`, `Tabla Dinámica`), Ficha 360° o desplegables generales fuera del Importador Excel (`PLAN-UAT-08`).
  - Sistema global de Toasts o micro-animaciones globales (`PLAN-UAT-09`).
- **Inmutabilidad absoluta:** prohibido modificar `docs_maestros/01`..`07`, `001_init.sql`, `002_commercial_branding.sql` y `electron-builder.yml`.
- **Estándares:** español contable con tildes/`ñ` (sin marcadores ni vocablos bloqueados por `audit-quality.mjs`), `0` clases `blue-*`, `0` emojis, `OVER_LIMIT_FILES=0` (`<= 550` coordinadores/rutas/`index`, `<= 600` submódulos) y `0` violaciones `dependency-cruiser`.

---

## (b) Diagnóstico Forense Exacto

### 1. Persistencia Temporal del Asistente entre Pestañas (`ImportWizardCoordinator.tsx`, `ShellContentRouter.tsx`, `SidebarNav.tsx`)

| Archivo y Línea Exacta                                                                                            | Causa Raíz Observada en Disco                                                                                                                                                                                                                            | Impacto Real                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/desktop/src/renderer/features/shell/ShellContentRouter.tsx` (`L117-127`)                                    | El enrutador solo monta `<ImportWizardCoordinator ... />` mientras `activeRoute === 'importer'`. Al cambiar a `board`, `admin`, `workspace` u otra vista, el componente se desmonta por completo.                                                       | Cualquier cambio de pestaña destruye el árbol React del importador.                                                                        |
| `apps/desktop/src/renderer/features/importer/ImportWizardCoordinator.tsx` (`L64-83`)                              | El estado completo del flujo (`ui`, `templates`, `tplId`, `legacyXls`, `tplStatus`, `isDragActive`, `isReinspecting`, `w`) reside en `useState` local dentro del componente. No existe store Zustand para el borrador del importador.                     | El contador pierde archivo, mapeos de Paso 3, simulación Dry-Run y decisiones tomadas en Paso 4 al consultar otra pantalla del sistema.      |
| `apps/desktop/src/renderer/features/shell/SidebarNav.tsx` (`L15-84`) y `AppShellCoordinator.tsx` (`L241-247`)     | `SidebarNav` solo recibe `{ userRole, activeRoute, collapsed, onSelectRoute, onToggleCollapse }` y renderiza la lista fija `visibleItems` sin badge ni indicador de borrador activo en `'importer'`.                                                     | El usuario no percibe visualmente que dejó una importación pendiente en curso mientras trabaja en otra sección.                            |

### 2. Colisiones de Paso 3, Contexto de Columna (`Col. X`), Mapeo a `1. Resumen` y Hallazgo Crítico de Contrato SQLite

| Archivo y Línea Exacta                                                                                                                                               | Causa Raíz Observada en Disco                                                                                                                                                                                                                                                                                                                                                  | Impacto Real                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/desktop/src/server/db/migrations/001_init.sql` (`L312-323`) y `packages/shared/src/tax/constants.ts` (`L26-38, L220-230`)                                      | **Hallazgo crítico de esquema inmutable:** la tabla `vault_entries` (`001_init.sql:312-323`) y `VAULT_PORTAL_CODES` (`constants.ts:26-38`) definen el código canónico **`DETRACCIONES_BN`** (`OFFICIAL_PORTALS_CATALOG` en `L221-229`: `portalCode: 'EXT_BN_DETRACCIONES'`, `displayName: 'Banco de la Nación Detracciones'`, `primaryVaultCode: 'DETRACCIONES_BN'`). | Si el importador escribiera `'BN_DETRACCIONES'` en lugar de `'DETRACCIONES_BN'`, SQLite rechazaría el `INSERT` en `vault_entries` por violación de `CHECK`.    |
| `apps/desktop/src/server/importer/column-mapper.ts` (`L47-48, L62-72`)                                                                                               | `L47` exige `/(DETRACCION\|\bBN\b\|BANCO NACION)/ && (isPass \|\| isUser \|\| /CUENTA/)`, fallando ante encabezados reales abreviados como `DETRACC. BCO. NACION > N° DE CTA`. Además `suggestColumnTarget` (`L7-110`) evalúa cada columna aislada sin mirar vecindad: si aparece un segundo par `DNI` + `CLAVE` sin celdas combinadas a la derecha de `DETRACC. BCO. NACION`, `L65` devuelve `dni_titular` y `L71` devuelve `vault:SUNAT_SOL:secret` por segunda vez. | Bloquea las 3 hojas en Paso 3 por doble colisión en `DNI Titular` y `SUNAT SOL — Clave` y deja `DETRACC. BCO. NACION` fuera de bóveda.                         |
| `apps/desktop/src/server/importer/column-mapper.ts` (`L7-110`) y `excel-inspector.ts` (`L299`)                                                                       | No existe pasada posterior de resolución por vecindad ni regla de desempate para columnas repetidas: no prioriza la cercanía a `RUC` + `USUARIO`, ni degrada automáticamente a `ignore` las columnas repetidas vacías (`(Sin muestra)`) ni a `custom:*` único las columnas repetidas con montos decimales (ej. `552.24`).                                                         | Colisiones evitables bloquean el botón de avance en Paso 3 aunque una columna repetida esté vacía o represente un monto o segundo portal.                      |
| `apps/desktop/src/server/importer/importer-types.ts` (`L14-30`), `column-mapper.ts` (`L23-38`), `forensic-sanitizer.ts` (`L251-280`), `importer-wizard-helpers.ts` (`L63-117, L409-417`) | La tabla `clients` (`001_init.sql:179-190`), `SanitizedImportRow` (`importer-types.ts:155-166`) y `import-client-persister.ts` (`L8-10`) ya soportan nativamente `sire_afecto`, `sire_afecto_desde`, `acreditacion_mype_fecha`, `pdt_710_estado`, `renta_anual_monto`, `beneficiario_final`, `fraccionamiento_info`, `es_prico` y `cuentas_bancarias`; sin embargo `ImpliedTargetField` (`L14-30`) y `STATIC_MAPPING_OPTIONS` (`L409-417`) no exponen estos campos (solo `cuentas_bancarias`, cuyo regex `/CUENTA.*BANC\|CCI/` en `column-mapper.ts:37` tampoco captura `CTAS CTES > Y/O AHORROS`). | `ACREDIT.MYPE`, `PDT 710`, `RENTA ANUAL`, `BENEFICIARIO FINAL`, `FRACC`, `SIRE > AFECTO` y `CTAS CTES > Y/O AHORROS` caen a `custom:*` en vez de poblar `1. Resumen`. |
| `apps/desktop/src/renderer/features/importer/Step3ColumnsTemplates.tsx` (`L213-215, L248-255`) y `ui-labels.ts` (`L105`)                                            | La tabla de mapeo y la alerta de colisiones imprimen `col.rawHeader` sin la letra de columna Excel (`Col. L · DNI` vs `Col. T · DNI`). Asimismo `ui-labels.ts:105` muestra `'Detracciones BN'` en lugar de `'Banco de la Nación Detracciones'`. | El contador no distingue qué columna de Excel corresponde a cada fila de Paso 3 cuando hay encabezados iguales, induciendo a ignorar la clave SOL real.       |

### 3. Sub-Tablas con Encabezados Repetidos, Separadores Solo-Título y Saneamiento de Fechas/Secretos

| Archivo y Línea Exacta                                                                                                                | Causa Raíz Observada en Disco                                                                                                                                                                                                                                                                                                              | Impacto Real                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/desktop/src/server/importer/excel-inspector.ts` (`L179-191, L193-282, L294-372`) y `forensic-sanitizer.ts` (`L144-280`)        | `detectHeaderStructure()` escanea únicamente filas `1..10` y produce un arreglo fijo `cols`. Cuando una hoja (`EN TRAMITE` filas 15 y 38) repite encabezados (`RAZON SOCIAL \| RUC \| DNI \| USUARIO \| CONTRASEÑA`) con desplazamiento de columnas: (a) `extractFirstNonEmptySample` toma `"CONTRASEÑA"` como muestra en otras columnas, y (b) `forensic-sanitizer.ts` procesa la fila de encabezado como contribuyente sin RUC y lee las filas inferiores con los índices viejos de columna. | Se pierden las claves SOL reales de las sub-tablas desplazadas y aparecen muestras basura (`CONTRASEÑA`) y falsos clientes llamados `RAZON SOCIAL`.                    |
| `apps/desktop/src/server/importer/forensic-sanitizer.ts` (`L282`) y `importer-colors.ts` (`L112-132`)                                 | `forensic-sanitizer.ts:282` solo descarta una fila si `!hasAnyContent \|\| (!razonSocial && !rucRaw && rowNotes.length === 0)`. Además `unwrapCell` lee celdas combinadas horizontalmente sin descartar celdas esclavas. Filas solo-título (`PARA BALANCE 2017`, `1TA CATEGORIA`, `BAJA`, `DE BAJA`, `CLAVES NUEVAS OMNILINE`, `TRAMITES PENDIENTE`, `SOLICITAR PERCEPCIONES`) tienen texto en `RAZON SOCIAL` y `0` columnas de datos en el resto de la fila. | Las filas separadoras de sección aparecen como supuestos contribuyentes bloqueantes sin RUC en Paso 4.                                                                  |
| `apps/desktop/src/server/importer/importer-colors.ts` (`L32, L42`), `forensic-sanitizer.ts` (`L80, L90`) y `observation-tokenizer.ts` (`L27-32`) | `readCellTextRaw` y `unwrapCell` convierten cualquier `Date` de ExcelJS con `.toISOString().slice(0, 10)` sin filtrar años `< 1950`. Celdas con hora `00:00:00` en `SIRE > AFECTO` llegan como `Date(1899-12-30)` o `1899-12-31`. `normalizeDateToken` tampoco rechaza años `< 1950`.                                                                                                   | Aparecen fechas espurias `1899-12-30` / `1899-12-31` en muestras y campos de fecha.                                                                                     |
| `apps/desktop/src/server/importer/excel-inspector.ts` (`L172-176, L322, L370`) e `importer-wizard-helpers.ts` (`L425-440`)            | La detección de secretos solo revisa el nombre del encabezado o el `target` (`:secret`), nunca el contenido de la celda. Una anotación como `CLAVE OSCE ...` o `PGTA SECTA ...` dentro de `FECHA INICIO` se exhibe sin enmascarar.                                                                                                           | Exposición en pantalla de secretos escritos accidentalmente en columnas de fecha o texto.                                                                              |
| `apps/desktop/src/server/importer/forensic-sanitizer.ts` (`L260`)                                                                     | `fechaInicio = normalizeDateToken(val) ?? val;` guarda texto libre no-fecha en `clients.fecha_inicio` en lugar de rescatarlo en `client_notes`. En `L229` además escribe `'Error de formula'` sin tilde.                                                                                                                                    | Se contamina `fecha_inicio` con texto narrativo y se pierde el registro estructurado como nota operacional.                                                            |

### 4. Bug Crítico de `Fusionar Inteligente` en Bóveda (`DuplicateConsoleSideBySide.tsx`, `duplicates-resolver.ts`, `import-client-persister.ts`)

| Archivo y Línea Exacta                                                                                                       | Causa Raíz Observada en Disco                                                                                                                                                                                                                                                                     | Impacto Real                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/desktop/src/renderer/features/importer/DuplicateConsoleSideBySide.tsx` (`L71-88`, específicamente `L78-80`)              | `mergePreview()` filtra `[...g.sideA.vaultSummary, ...g.sideB.vaultSummary].filter((v) => v.endsWith(':SET'))`. Cuando `REGISTRO A` tiene `'SUNAT_SOL:45481427:EMPTY'` y `REGISTRO B` tiene `'SUNAT_SOL:-:SET'`, el filtro descarta la entrada `EMPTY` de A y muestra `SUNAT SOL (-): (Presente)`. | En la vista previa de `Fusionar Inteligente`, el usuario ve que se pierde el usuario `45481427`.                                      |
| `apps/desktop/src/server/importer/duplicates-resolver.ts` (`L90-113`)                                                        | `mergeRowsIntelligent` ordena las filas solo por `STATUS_PRIORITY` y fusiona `vaultItems` comprobando únicamente `!prev.usernamePlain`, sin normalizar valores vacíos/guion (`''`, `'-'`) ni priorizar integridad cuando ambos lados tienen datos.                                                | Riesgo de perder usuario o conservar credenciales incompletas si un valor placeholder o fila de menor integridad precede a la otra.   |
| `apps/desktop/src/server/importer/import-client-persister.ts` (`L276-305`)                                                   | En `UPSERT`, si la fila nueva aporta `plaintextSecret !== ''` pero `usernamePlain === null`, `L293` llama `saveEncryptedVaultEntry(..., { usernamePlain: null })` y sobreescribe con `NULL` el `username_plain` que ya existía en `vault_entries`. Si la nueva fila solo aporta usuario y la BD ya tenía secreto, `COALESCE(username_plain, ?)` (`L288`) falla si la BD guardaba `''`. | Pérdida real de `username_plain` al fusionar/actualizar contra registros existentes en SQLite.                                         |

### 5. Agilidad y Claridad UX en Pasos 1, 2, 3 y 4

| Archivo y Línea Exacta                                                                                    | Causa Raíz Observada en Disco                                                                                                                                                                                                                      | Impacto Real                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Step1SheetsHeaders.tsx` (`L47, L53, L107, L160-191, L198, L217`) y `excel-inspector.ts` (`L397`)        | No hay mini-guía de 1 línea. `L107` imprime `s.totalRows` (`ws.rowCount`, inflado por filas vacías con bordes). `L175` dice `Fusión 2 niveles (fila N)` sin ayuda `?` ni badge `"Detectado automáticamente"`. `Fila` (`L198, L217`) no usa `sticky left-0` y `L47` trunca la vista previa a 8 columnas. | Conteo irreal de filas, jerga poco intuitiva en encabezados de 2 niveles y pérdida de referencia de fila al hacer scroll horizontal.                  |
| `Step2ColorsDividers.tsx` (`L58, L104-153, L162-187`)                                                     | Sin mini-guía superior ni nota explicativa en el bloque de divisores automáticos. Lista tonos menores (`<= 2` filas sin regla) en plano principal, generando ruido visual.                                                                          | Desconfianza sobre si los divisores automáticos están activos y saturación visual por colores marginales.                                            |
| `Step3ColumnsTemplates.tsx` (`L98, L294-300`)                                                             | Sin mini-guía superior y botón de columnas vacías con plural fijo (`1 columnas vacías`).                                                                                                                                                           | Texto gramatical incorrecto en 1 columna vacía y ausencia de orientación breve antes de revisar mapeos.                                              |
| `Step4DryRunSummary.tsx` (`L79-132`), `MissingRucAndDniTray.tsx` (`L29-117`), `DuplicateConsoleSideBySide.tsx` (`L224-254`) | `MissingRucAndDniTray.tsx:61` expone `(MISSING)` / `(INVALID_MOD11)` sin mostrar ni prellenar el valor crudo leído del Excel, usa input estrecho `w-44` (`L80`) y carece de barra de acciones masivas (`Importar todos los sin RUC como En Trámite`, `Omitir todos los pendientes`). `DuplicateConsoleSideBySide.tsx` imprime `[#FFFF00]` literal y carece de tooltips (`title`) en los 5 botones. | Fricción operativa al corregir RUCs uno por uno, jerga técnica en inglés y poca claridad de qué hace cada botón o color en duplicados.                 |

### Cruce con Pruebas Existentes Impactadas

| Archivo de Prueba y Línea Exacta                                                                  | Comportamiento Actual                                                                                                                                   | Acción en `PLAN-UAT-07`                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/server/importer-pilot-replica.test.ts` (`L202-506`)                                        | Valida `435` filas, `60/60` comentarios rescatados, `24` fórmulas, `5` dígitos RUC, `18` filas sin RUC, `20` duplicados, `CLAVE > SENSICO` y `< 5 s`.    | Preservar al 100 % todas las aserciones y métricas (`totalRowsRead: 435`, `commentsRescued: 60`). Nuestros detectores de título-solo y sub-tablas no deben alterar ninguna fila del piloto.    |
| `tests/server/importer-duplicates-upsert.test.ts` (`L136-302`)                                    | Valida `CONSERVAR_A`, `FUSIONAR_INTELIGENTE`, `OMITIR_AMBAS`, `UPSERT`, plantillas y `PRE_IMPORT`.                                                      | Añadir prueba de regresión directa del bug Bóveda (`user + vacío` vs `- + clave`) tanto en `FUSIONAR_INTELIGENTE` intra-archivo como en `UPSERT` contra SQLite.                                |
| `tests/renderer/importer-duplicates-ui.test.tsx` (`L166, L210, L239-249, L521, L525-543`)         | `L166` pasa `Fila 10 PRINCIPAL [#FFFF00]`; `L210` pasa `Error de formula`; `L538` valida texto de `Observaciones`; no resetea `useImportWizardStore`.    | Resetear `useImportWizardStore.getState().resetWizard()` en `beforeEach`, mantener estables los `data-testid` clave y adaptar/verificar la nueva UI de chips de color, `Col. X` y `Observaciones`. |
| `tests/renderer/contingency-readonly.test.tsx` (`L237-256`) y `runtime-hydration-ui.test.tsx` (`L352-390`) | Renderizan `<ImportWizardCoordinator />` directamente en múltiples tests del mismo archivo sin desmontar estado global entre tests si hubiera store. | Resetear `useImportWizardStore.getState().resetWizard()` en `beforeEach` / `afterEach` de esas suites para aislamiento estricto entre pruebas.                                                 |
| `tests/renderer/webcontents-zorder-guard.test.tsx` (`L277-315`)                                   | Verifica `SidebarNav` filtrado por rol y `Ctrl+B`.                                                                                                      | Mantener intactos `data-testid="sidebar-nav-*"` y añadir cobertura específica del indicador de borrador activo en `tests/renderer/importer-persistence-ux.test.tsx`.                             |

---

## (c) Diseño Técnico Detallado

### Diagrama de Flujo Universal (`UAT-07A` + `UAT-07B`)

```mermaid
flowchart TD
    Excel["Libro Excel (.xlsx)"] --> Inspector["excel-inspector.ts + subtable-header-detector.ts"]
    Inspector -->|"Detecta sub-cabeceras, solo-titulo y filtra fechas < 1950"| Mapper["column-mapper.ts (Desempate Contextual + 1. Resumen)"]
    Mapper -->|"Expone dataRowCount, Col. X, muestras enmascaradas"| Sanitizer["forensic-sanitizer.ts"]
    Sanitizer -->|"Remapea sub-tablas, omite solo-titulo, rescata 60 notas y texto FECHA INICIO"| Resolver["duplicates-resolver.ts + import-client-persister.ts"]
    Resolver -->|"Fusion boveda campo-por-campo + rawRucValue + omittedTitleSeparators"| Store["useImportWizardStore.ts (Zustand en memoria)"]
    Store <-->|"Indicador discreto"| Sidebar["SidebarNav.tsx"]
    Store --> Wizard["ImportWizardCoordinator + Step1..Step4 + Consola + Bandeja"]
```

### 1. Motor Backend Forense (`UAT-07A`)

1. **Contratos retrocompatibles en `apps/desktop/src/server/importer/importer-types.ts`:**
   - Ampliar `ImpliedTargetField` con los campos reales de `clients` (`001_init.sql:179-186`):
     - `'sire_afecto'` (cubre `SIRE > AFECTO` y fecha `sire_afecto_desde` cuando contiene fecha válida)
     - `'acreditacion_mype_fecha'` (`ACREDIT.MYPE`)
     - `'pdt_710_estado'` (`PDT 710`)
     - `'renta_anual_monto'` (`RENTA ANUAL`)
     - `'beneficiario_final'` (`BENEFICIARIO FINAL`)
     - `'fraccionamiento_info'` (`FRACC` / `FRACCIONAMIENTO`)
     - `'es_prico'` (`PRICO`)
   - Extender de forma opcional/retrocompatible:
     - `ColumnMappingRule`: `columnLetter?: string`.
     - `SheetInspectionReport`: `dataRowCount?: number`, `repeatedHeaderRows?: number[]`, `titleOnlySeparatorRows?: number[]`.
     - `SanitizedImportRow`: `rawRucValue?: string | null`.
     - `DuplicateSideBySideRecord`: `fillHex?: string | null`, `fillFamily?: FillColorFamily | null`.
     - `PendingRucRowReport`: `rawRucValue?: string | null`.
     - `DryRunReport`: `omittedTitleSeparators?: Array<{ sheetName: string; rowNumber: number; text: string }>`.

2. **Detección universal de sub-tablas, filas solo-título y limpieza de fechas/secretos (`subtable-header-detector.ts`, `importer-colors.ts`, `observation-tokenizer.ts`):**
   - **Fechas seguras (`year >= 1950`):**
     - Crear helper `formatSafeExcelDate(d: Date): string` (reutilizado por `importer-colors.ts` en `readCellTextRaw` y `forensic-sanitizer.ts` en `unwrapCell`): si `d.getUTCFullYear() < 1950` o `d.getUTCFullYear() > 2100`, devolver `''` (elimina `1899-12-30` y `1899-12-31` generados por celdas de hora `00:00:00`).
     - En `observation-tokenizer.ts:normalizeDateToken(raw)`: exigir `year >= 1950 && year <= 2100` y mes/día válidos (`1..12`, `1..31`), devolviendo `null` ante cualquier fecha anterior a 1950.
   - **Secretos en columnas no-clave (`containsSensitiveSecretText(raw)`):**
     - Normalizar con NFD sin tildes a mayúsculas y detectar palabras clave `\b(CLAVE|PASS(?:WORD)?|CONTRASENA|SECRETO|PGTA\s*SECTA|PREGUNTA\s*SECRETA)\b` (cubre por ejemplo `"CLAVE OSCE 1234"` o `"PGTA SECTA: ..."` en `FECHA INICIO`). Aplicar en `excel-inspector.ts` (`previewRows` y `sampleValue`) y en `importer-column-helpers.ts`.
   - **Detección de sub-encabezados repetidos (`detectRepeatedSubHeaderAtRow(ws, rowIndex, maxCol)`):**
     - Un renglón dentro del cuerpo de datos (`r >= dataStartRow`) es un sub-encabezado repetido cuando:
       1. No contiene ningún número de 11 dígitos ni DNI válido de 8 dígitos.
       2. Contiene al menos `3` celdas no vacías con textos cortos (`<= 45` caracteres) que coinciden con tokens exactos o compuestos de cabecera (`RUC`, `RAZON SOCIAL`, `APELLIDOS Y NOMBRES`, `DNI`, `USUARIO`, `USER`, `CLAVE`, `CONTRASENA`, `PASSWORD`, `ULTIMO DIGITO`, `REGIMEN`, `OBSERVACIONES`, `FECHA INICIO`, `TELEFONO`, `DIRECCION`, `ESTADO`), incluyendo al menos `2` identificadores nucleares (`RUC`, `RAZON SOCIAL`/`APELLIDOS`, `DNI`, `USUARIO`, `CLAVE`/`CONTRASENA`).
       3. Si la fila siguiente `r + 1` cumple la misma heurística de sub-encabezado de 2 niveles que `detectHeaderStructure()` (`USUARIO`, `CLAVE`, `AFECTO`, `Y/O AHORROS`, etc.), consume 2 filas (`r` y `r + 1`) y construye encabezados compuestos `TOP > SUB`.
   - **Detección de filas solo-título (`isTitleOnlySeparatorRow(ws, row, maxCol, razonCol)`):**
     - Al leer la fila, se ignoran celdas esclavas de combinaciones horizontales (`cell.isMerged && cell.master && Number(cell.master.col) !== c`).
     - Si la fila no tiene RUC de 11 dígitos, no tiene `cell.note` en ninguna celda, tiene texto no vacío en la columna `razon_social` (o una única celda textual fusionada en la fila), y tiene **`0` celdas no vacías en el resto de columnas de datos** (`c !== razonCol`), se clasifica como **fila solo-título** (`omittedTitleSeparators`), se excluye de `pendingRucRows`, de `totalRowsRead` y de `sampleNames`, y se reporta al usuario en Paso 4.
     - Adicionalmente, si `detectDividerMarker` (como `CLIENTES DE BAJA`) ya la capturó como cambio de estado de bloque, mantiene el cambio de `blockStatus` antes de omitirse. Si es una fila solo-título `BAJA` / `DE BAJA` aislada, se omite como separador solo-título (documentado en sección `(f)` para confirmar si además debe cambiar `blockStatus` de filas posteriores).

3. **Desempate contextual en Paso 3 y mapeo hacia `1. Resumen` (`column-mapper.ts` + `excel-inspector.ts`):**
   - **Mapeo individual ampliado en `suggestColumnTarget`:**
     - `SIRE` / `SIRE > AFECTO` -> `'sire_afecto'` (`0.95`).
     - `ACREDIT` + `MYPE` -> `'acreditacion_mype_fecha'` (`0.95`).
     - `PDT` + `710` -> `'pdt_710_estado'` (`0.95`).
     - `RENTA` + `ANUAL` -> `'renta_anual_monto'` (`0.94`).
     - `BENEFICIARIO` + `FINAL` -> `'beneficiario_final'` (`0.95`).
     - `FRACC` / `FRACCIONAMIENTO` -> `'fraccionamiento_info'` (`0.94`).
     - `\bPRICO\b` -> `'es_prico'` (`0.94`).
     - `CUENTA.*BANC | CTAS?\s*CTES? | CUENTAS?\s*CORRIENTES? | AHORROS | \bCCI\b` -> `'cuentas_bancarias'` (`0.92`).
     - `DETRACC` / `BCO\.?\s*NACION` / `BANCO\s*(?:DE\s*LA\s*)?NACION` / `\bBN\b`:
       - Si menciona `CLAVE` / `PASS` -> `'vault:DETRACCIONES_BN:secret'`.
       - Si menciona `USU` / `USER` / `DNI` -> `'vault:DETRACCIONES_BN:username'`.
       - Si menciona `CTA` / `CUENTA` (ej. `DETRACC. BCO. NACION > N° DE CTA`): inicialmente marcado con señal contextual de cuenta BN (`custom:cuenta_detracciones_bn` si existe par `DNI`/`CLAVE` a su derecha o si ya existe `cuentas_bancarias`, o `vault:DETRACCIONES_BN:username` únicamente si no hay `DNI`/`USUARIO` contiguo a la derecha y su cabecera es explícita de acceso).
   - **Pasada 2 — Desempate contextual por vecindad (`resolveSheetColumnMappings(ws, headers, dataStartRow, skipRowsSet)`):**
     1. Asigna `columnLetter = toExcelColumnLetter(c)` y extrae `samples` reales (saltando `skipRowsSet` y descartando fechas `< 1950`).
     2. **Regla específica `DETRACCIONES_BN` por vecindad:** busca columnas de ancla `DETRACC` / `BCO. NACION` (ej. índice `i`). Si existe un bloque `SUNAT_SOL` a su izquierda (columnas con `ruc`, `vault:SUNAT_SOL:username`, `vault:SUNAT_SOL:secret` o `dni_titular` en índices `< i`) y en las posiciones inmediatamente contiguas a la derecha (`i + 1` y `i + 2`, o saltando 1 columna vacía entre ellas) aparece un par cuyo encabezado normalizado es `DNI` / `USUARIO` + `CLAVE` / `CONTRASENA` / `PASS`:
        - La columna ancla `N° DE CTA` se consolida como `custom:cuenta_detracciones_bn` (`Cuenta Detracciones BN`, preservando el número de cuenta bancaria sin colisionar con el usuario del portal).
        - La columna `DNI` / `USUARIO` contigua se reasigna automáticamente a **`vault:DETRACCIONES_BN:username`** (`confidence: 0.94`).
        - La columna `CLAVE` / `CONTRASENA` contigua se reasigna automáticamente a **`vault:DETRACCIONES_BN:secret`** (`confidence: 0.94`).
     3. **Regla general para cualquier otra columna repetida (`target !== 'ignore' && target !== 'observations_overloaded'`):**
        - Calcular distancia mínima de cada columna al bloque principal `RUC` + `USUARIO` (`sunatAnchorIndices`).
        - Para `dni_titular`, `vault:SUNAT_SOL:username`, `vault:SUNAT_SOL:secret` y `ruc`: **priorizar siempre la columna más cercana/contigua al bloque `RUC` + `USUARIO`** (penalizando columnas aisladas muy a la derecha).
        - Para cada columna secundaria que siga compitiendo por un mismo `target`:
          - Si no tiene muestras reales (`samples.length === 0`, es decir `(Sin muestra)`): reasignar automáticamente a **`'ignore'`** (`confidence: 0.9`).
          - Si contiene montos decimales en la mayoría de sus muestras (ej. `552.24`, `/^\d{1,3}(?:,\d{3})*\.\d{1,2}$/` o `/^\d+\.\d+$/`): si su encabezado corresponde a Renta Anual y `renta_anual_monto` está libre usar `renta_anual_monto`; de lo contrario convertir a campo personalizado único **`custom:<slug>_col_<letra>`** (`fieldType: 'NUMBER'`) para evitar cualquier conflicto bloqueante.
          - Si tras las dos reglas anteriores dos columnas no vacías aún comparten el mismo `target` único, la columna secundaria (menos prioritaria / más alejada del bloque principal) pasa a un `custom:<slug>_col_<letra>` único (conservando su dato sin bloquear al contador ni sobrescribir el campo principal).

4. **Saneamiento de campos `1. Resumen`, sub-tablas y notas en `forensic-sanitizer.ts`:**
   - Durante el recorrido de filas `r = effectiveDataStartRow .. ws.rowCount`:
     - **Primero:** si `detectRepeatedSubHeaderAtRow` detecta sub-encabezados repetidos en `r`, reconstruye el arreglo `activeCols` combinando reglas del usuario (por coincidencia de `normalizedHeader` cuando exista en `cfg.columns`) con `resolveSheetColumnMappings` sobre la nueva fila de cabecera (desplazando automáticamente `RUC`, `DNI`, `USUARIO`, `CLAVE`/`CONTRASEÑA`), avanza `r` al fin del sub-encabezado y continúa sin crear cliente fantasma.
     - **Segundo:** verificar `cell.note` en las celdas de la fila (preservando intactos los `60` comentarios ocultos).
     - **Tercero:** verificar `detectDividerMarker`, `extraDividerRule`, reglas de color y `isDigitSeparatorRow`.
     - **Cuarto:** si `!hasAnyContent`, continuar; si es fila solo-título (`isTitleOnlySeparatorRow` y `rowNotes.length === 0`), agregar `{ sheetName: ws.name, rowNumber: r, text: razonSocial }` a `omittedTitleSeparators` y omitir la fila.
   - Procesar explícitamente los nuevos targets nativos:
     - `sire_afecto`: si `normalizeDateToken(val)` es válido, setear `sireAfecto = true` y `sireAfectoDesde = fecha`; si indica afirmación (`SI`, `SÍ`, `AFECTO`, `X`, `1`, `ACTIVO`, `TRUE`), setear `sireAfecto = true`.
     - `acreditacion_mype_fecha`: `normalizeDateToken(val)` (si es texto libre informativo, conservar en `rowNotes` como nota operacional).
     - `pdt_710_estado`: normalizar a `'PRESENTADO' | 'PENDIENTE' | 'EXONERADO' | 'NO_APLICA'` (ej. `SI`/`PRESENTADO` -> `PRESENTADO`, `PENDIENTE` -> `PENDIENTE`, `EXONERADO` -> `EXONERADO`).
     - `renta_anual_monto`: extraer monto numérico válido (`Number(clean.replace(/,/g, ''))`), ignorando guiones/vacíos; si contiene texto descriptivo en lugar de número, rescatar como nota operacional.
     - `beneficiario_final`: booleano (`SI`, `SÍ`, `AFECTO`, `PRESENTADO`, `X`, `1`, `TRUE`).
     - `fraccionamiento_info`: texto limpio no vacío (excluyendo `NO`, `-`, `NINGUNO`).
     - `es_prico`: booleano (`SI`, `SÍ`, `PRICO`, `X`, `1`, `TRUE`).
     - `fecha_inicio`: si `normalizeDateToken(val)` es válido (`>= 1950`), asignar `fechaInicio`; si no es fecha válida (texto libre como `CLAVE OSCE ...`), mantener `fechaInicio = null` y rescatarlo en `rowNotes` (`noteType: 'OPERATIONAL'`, `originSheet: ws.name`, `originCell: cell.address`, `content: val`).
   - En `FORMULA_ERROR_DISCARDED`: corregir literal a `'Error de fórmula ...'`.
   - Guardar `rawRucValue: rucRaw || null` en `SanitizedImportRow` y propagarlo a `PendingRucRowReport`.

5. **Fix crítico de `Fusionar Inteligente` en Bóveda (`duplicates-resolver.ts` + `import-client-persister.ts`):**
   - Helper `cleanVaultToken(val: string | null | undefined): string | null`: devuelve `null` si es `null`, `undefined`, `''` tras `.trim()`, o `'-'`.
   - En `duplicates-resolver.ts` (`mergeRowsIntelligent`):
     - Reemplazar la fusión simple de `vaultItems` por `mergeVaultEntriesFieldByField(ranked)`:
       - Para cada `portalCode`, ordenar los ítems candidatos por prioridad combinada: `(isActive ? 10 : STATUS_PRIORITY[row.lifecycleStatus]) * 10 + (hasUser ? 2 : 0) + (hasSecret ? 2 : 0)`.
       - Combinar campo por campo: `usernamePlain` = primer `cleanVaultToken(item.usernamePlain)` no vacío; `plaintextSecret` = primer `cleanVaultToken(item.plaintextSecret)` no vacío; `label` = primer `label` no vacío.
       - Si queda al menos `usernamePlain` o `plaintextSecret`, emitir el ítem combinado.
     - En `toSideView(row)`: rellenar `fillHex: row.fillHex`, `fillFamily: classifyHexColor(row.fillHex)` y `originLabel: 'Fila ${row.rowNumber} · Hoja ${row.sheetName}'` (sin `[#Hex]`).
   - En `import-client-persister.ts` (`L276-305`):
     - Consultar `SELECT id, username_plain, label, length(secret_ciphertext) AS ct_len FROM vault_entries WHERE client_id=? AND portal_code=? ORDER BY updated_at DESC LIMIT 1`.
     - Calcular `mergedUser = cleanVaultToken(v.usernamePlain) ?? cleanVaultToken(exVault?.username_plain) ?? null`.
     - Si `exVault && !cleanVaultToken(v.plaintextSecret) && exVault.ct_len > 0`: actualizar `username_plain = ?` con `mergedUser` (solo si aporta o corrige usuario) conservando intacto el secreto cifrado actual.
     - Si `cleanVaultToken(v.plaintextSecret)` existe: invocar `saveEncryptedVaultEntry` pasando `usernamePlain: mergedUser`, evitando que un registro de Excel con `usernamePlain: null` destruya el `username_plain` ya almacenado en SQLite.

### 2. Persistencia Zustand y Mejoras UX de Pasos 1–4 (`UAT-07B`)

1. **Store Zustand en memoria (`apps/desktop/src/renderer/hooks/useImportWizardStore.ts`):**
   - Estado completo del asistente fuera de `useState`:
     - `phase`: `'empty' | 'loading' | 'legacy_xls' | 'wizard' | 'success'`
     - `step`: `1 | 2 | 3 | 4`
     - `statusMessage`: `string`
     - `error`: `string | null`
     - `converting`: `boolean`
     - `committing`: `boolean`
     - `isReinspecting`: `boolean`
     - `selectedTemplateId`: `string | null`
     - `templates`: `ImportTemplateRecord[]`
     - `legacyXls`: `LegacyXlsNoticePayload | null`
     - `templateStatus`: `{ saving: boolean; notice: string | null; error: string | null }`
     - `work`: `WizardWorkState` (`inspection`, `fileBase64`, `activeSheet`, `s1`, `s2`, `cols`, `customFields`, `dryRun`, `dupDecisions`, `rucResolutions`, `dniFixes`, `receipt`)
     - `ownerUserId`: `string | null` (si cambia el usuario autenticado o se cierra sesión con `clearAuthenticatedSession`, se resetea automáticamente el borrador).
   - Acciones claras (`beginLoading`, `applyInspectionResult`, `setWorkUpdater`, `setStep`, `setError`, `setTemplateId`, `setTemplates`, `setTemplateStatus`, `setReinspecting`, `setCommitting`, `setLegacyXls`, `resetWizard`).
   - Selector derivado `hasActiveImportDraft(state)`: `state.phase === 'wizard' && Boolean(state.work.inspection)`.

2. **Indicador discreto en `SidebarNav.tsx` y descarte seguro en `ImportWizardCoordinator.tsx`:**
   - `AppShellCoordinator.tsx` lee `hasActiveImportDraft` desde `useImportWizardStore` y lo pasa como prop opcional `hasImportDraft?: boolean` a `SidebarNav.tsx` (sin crear dependencias circulares).
   - `SidebarNav.tsx` muestra en el botón `sidebar-nav-importer`:
     - Cuando está expandido (`!collapsed`): pill discreto `En curso` (o punto indicador con `title="Importación en curso"`).
     - Cuando está colapsado (`collapsed`): punto indicador discreto en la esquina superior del ícono con `aria-label` y `title` actualizado.
   - En `ImportWizardCoordinator.tsx`:
     - Cuando `phase === 'wizard'` y `work.inspection`, renderizar una barra compacta superior de borrador activo con el nombre del libro (`work.inspection.fileName`), el paso actual (`Paso X de 4`) y el botón **`Descartar e importar otro archivo`** (`data-testid="importer-discard-draft-btn"`).
     - Si el usuario está en `step === 1` sin cambios relevantes (`dryRun === null`), descarta directamente (`resetWizard()`); si avanzó a `step >= 2` o tiene `dryRun` / decisiones cargadas, despliega una confirmación inline (`¿Descartar este borrador y empezar con otro archivo?` + `Confirmar descarte` + `Cancelar`).

3. **Módulo auxiliar de columnas y opciones (`apps/desktop/src/renderer/features/importer/importer-column-helpers.ts`) + `ui-labels.ts`:**
   - Extraer y ampliar aquí para mantener `importer-wizard-helpers.ts` muy por debajo de 600 líneas:
     - `toExcelColumnLetter(columnIndex: number): string` (`1 -> A`, `20 -> T`, `27 -> AA`).
     - `STATIC_MAPPING_OPTIONS` actualizado con los 7 campos de `1. Resumen`: `SIRE Afecto / Fecha`, `Acreditación MYPE`, `PDT 710`, `Renta Anual (S/)`, `Beneficiario Final`, `Fraccionamiento`, `PRICO`.
     - `containsSensitiveSecretSample(raw)` + `getMaskedColumnSample` (enmascara `CLAVE`, `PASS`, `CONTRASENA`, `PGTA SECTA` en muestras de cualquier columna).
     - `inferLocalTargetFromHeader` alineado con las nuevas reglas de `column-mapper.ts` y `DETRACCIONES_BN`.
   - En `ui-labels.ts:105`: actualizar `DETRACCIONES_BN` a `'Banco de la Nación Detracciones'`, y agregar helpers `formatEmptyColumnsToggleLabel(count, expanded)` (`1 columna vacía` vs `${count} columnas vacías`) y `resolveHexColorLabel(hex, family?)`.

4. **Pulido UX de Pasos 1, 2, 3 y 4:**
   - **Mini-guías de 1 línea en la cabecera de cada paso (`Step1`..`Step4`):**
     - Paso 1: *"Paso 1 de 4: Selecciona las hojas a importar y verifica en qué fila están los títulos de las columnas."*
     - Paso 2: *"Paso 2 de 4: Confirma qué significa cada color de fila y revisa los bloques divisores detectados."*
     - Paso 3: *"Paso 3 de 4: Revisa a qué campo de ContabCore irá cada columna de tu Excel antes de limpiar los datos."*
     - Paso 4: *"Paso 4 de 4: Resuelve los registros duplicados y los RUC observados para habilitar la importación."*
   - **Paso 1 (`Step1SheetsHeaders.tsx`):**
     - Conteo real de filas con datos: `${formatRowCount(s.dataRowCount ?? s.totalRows)} con datos`.
     - Columna `Fila` fija con `sticky left-0 z-10` y fondo sólido (`bg-slate-100` en cabecera, `bg-brand-soft` en filas marcadas como cabecera, `bg-white` en filas normales) y mostrar todas las columnas relevantes de la hoja en la vista previa para aprovechar el scroll horizontal.
     - Renombrar checkbox a **`Títulos en 2 filas combinadas`**, agregar botón inline `?` con texto explicativo (*"Déjelo marcado si su Excel agrupa columnas con un título arriba y sub-títulos abajo, como AFP NET -> Usuario / Clave"*) y badge **`Detectado automáticamente`** junto a `Filas X-Y` cuando `cfg.subHeaderRowIndex !== null && active.subHeaderRowIndex === cfg.subHeaderRowIndex`.
   - **Paso 2 (`Step2ColorsDividers.tsx`):**
     - Separar paleta en `primaryColors` (`rowCount > 2` o con regla distinta de `'NONE'`) y `minorColors` (`rowCount <= 2` y acción `'NONE'`), ocultando `minorColors` tras un desplegable colapsado (`Mostrar N tonos menores (<= 2 filas)`).
     - Añadir nota guía breve en el panel derecho indicando que los bloques divisores detectados arriba ya clasifican automáticamente las filas de baja o suspensión sin requerir regla manual.
   - **Paso 3 (`Step3ColumnsTemplates.tsx`):**
     - Mostrar `Col. ${toExcelColumnLetter(col.columnIndex)} · ${col.rawHeader}` en la tabla principal y en la alerta de conflictos.
     - Corregir singular/plural del botón de columnas vacías (`Ocultar 1 columna vacía sin datos` / `Mostrar 1 columna vacía sin datos (COL_XX)` vs plural).
   - **Paso 4 (`Step4DryRunSummary.tsx`, `MissingRucAndDniTray.tsx`, `DuplicateConsoleSideBySide.tsx`):**
     - En `MissingRucAndDniTray.tsx`:
       - Mostrar barra superior de acciones masivas en 1 clic cuando existan pendientes: **`Importar todos los sin RUC como En Trámite`** (aplica sobre filas pendientes con `reason === 'MISSING'`) y **`Omitir todos los pendientes`** (aplica sobre todas las filas RUC pendientes), ambas con confirmación inline antes de aplicar.
       - Eliminar `({row.reason})` (`MISSING` / `INVALID_MOD11`); mostrar explicación clara en español con el valor leído del Excel (`Valor en Excel: 103879432 · Faltan 2 dígitos` o `Valor en Excel: 2024-08-01 · No es un RUC` o `Sin RUC en Excel`).
       - Prellenar el input de corrección con `row.rawRucValue ?? ''` y ampliar su ancho a `w-60` para evitar recorte de `"Corregir RUC (11 dígitos)"`.
       - Incluir bloque colapsado informativo para `omittedTitleSeparators`: *"X separadores/títulos omitidos automáticamente"* con detalle de hoja, fila y texto al expandirlo.
       - Asegurar tilde `Error de fórmula` tanto en backend como en renderizado UI.
     - En `DuplicateConsoleSideBySide.tsx`:
       - Reemplazar `[#FFFF00]` / `[#66FF66]` en `REGISTRO A` / `REGISTRO B` por chip visual de color (`w-3 h-3 rounded-sm border`) + nombre en español (`Amarillo`, `Verde`, etc.), limpiando `[#XXXXXX]` de `originLabel` legado.
       - Corregir `mergePreview()` para combinar `vaultSummary` campo-por-campo por `portalCode` (conservando usuario no vacío aunque el secreto esté vacío en un lado y combinándolo con el secreto presente del otro lado).
       - Añadir atributo `title` explicativo en español a los 5 botones de decisión (`Conservar A`, `Conservar B`, `Fusionar Inteligente`, `Actualizar Existente`, `Omitir Ambas`).

---

## (d) Mapa Exacto de Archivos a Crear/Modificar por Sub-Lote con Presupuesto de Líneas

### Sub-Lote `UAT-07A`: Motor Backend Forense y Pruebas de Servidor

| Archivo                                                              | Acción    | Líneas Actuales | Límite | Presupuesto Estimado | Responsabilidad en `UAT-07A`                                                                                                               |
| -------------------------------------------------------------------- | --------- | --------------- | ------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/desktop/src/server/importer/importer-types.ts`                 | Modificar | 298             | 600    | ~335                 | Nuevos targets de `1. Resumen` en `ImpliedTargetField` + campos opcionales `columnLetter`, `dataRowCount`, `rawRucValue`, `fillHex`/`fillFamily`, `omittedTitleSeparators` |
| `apps/desktop/src/server/importer/importer-colors.ts`                | Modificar | 141             | 600    | ~165                 | `formatSafeExcelDate` (`year >= 1950`), `toExcelColumnLetter` y filtro `1899-12-30` en `readCellTextRaw`                                   |
| `apps/desktop/src/server/importer/observation-tokenizer.ts`          | Modificar | 109             | 600    | ~145                 | Rechazo de años `< 1950` en `normalizeDateToken` y helpers reutilizables de parseo `PDT 710` / `SIRE` / `MYPE` / `Renta`                   |
| `apps/desktop/src/server/importer/subtable-header-detector.ts`       | Crear     | 0               | 600    | ~155                 | Detección universal de encabezados repetidos en sub-tablas (`detectRepeatedSubHeaderAtRow`), filas solo-título y detector de texto secreto |
| `apps/desktop/src/server/importer/column-mapper.ts`                  | Modificar | 110             | 600    | ~275                 | Mapeo hacia `1. Resumen`, soporte `DETRACC. BCO. NACION`, pasada contextual de desempate `DETRACCIONES_BN`, prioridad `RUC+USUARIO` y vacías/decimales |
| `apps/desktop/src/server/importer/excel-inspector.ts`                | Modificar | 419             | 600    | ~475                 | Uso de `resolveSheetColumnMappings`, exclusión de sub-tablas/títulos en muestras y `sampleNames`, cálculo de `dataRowCount` y enmascarado por contenido |
| `apps/desktop/src/server/importer/forensic-sanitizer.ts`             | Modificar | 419             | 600    | ~510                 | Remapeo dinámico de sub-tablas, omisión de filas solo-título con `omittedTitleSeparators`, manejo `1. Resumen`, nota desde `FECHA INICIO`, tilde `fórmula` y preservación de `60` notas |
| `apps/desktop/src/server/importer/duplicates-resolver.ts`            | Modificar | 308             | 600    | ~360                 | Fusión de bóveda campo-por-campo (`mergeVaultEntriesFieldByField`), `fillHex`/`fillFamily` limpio en `toSideView`, `rawRucValue` y `omittedTitleSeparators` |
| `apps/desktop/src/server/importer/import-client-persister.ts`        | Modificar | 307             | 600    | ~335                 | Fusión campo-por-campo de `username_plain` y `secret_ciphertext` durante `UPSERT` en `vault_entries`                                       |
| `tests/server/importer-duplicates-upsert.test.ts`                    | Modificar | 441             | 600    | ~515                 | Regresión de fusión campo-por-campo `SUNAT_SOL` (`user + vacío` vs `- + clave`) en `FUSIONAR_INTELIGENTE` y `UPSERT` contra SQLite         |
| `tests/server/importer-universal-forensics.test.ts`                  | Crear     | 0               | 600    | ~260                 | Suite dedicada para desempate `DETRACCIONES_BN`, mapeo `1. Resumen`, sub-tablas desplazadas, filas solo-título, `1899-12-30`, secretos en `FECHA INICIO` y rescate de notas |

### Sub-Lote `UAT-07B`: Persistencia Zustand, Indicador Sidebar, UX Pasos 1–4 y Build Dual

| Archivo                                                                          | Acción    | Líneas Actuales | Límite | Presupuesto Estimado | Responsabilidad en `UAT-07B`                                                                                                               |
| -------------------------------------------------------------------------------- | --------- | --------------- | ------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/desktop/src/renderer/services/ui-labels.ts`                                | Modificar | 237             | 600    | ~260                 | `DETRACCIONES_BN: 'Banco de la Nación Detracciones'`, pluralización de columnas vacías y formato de color desde hex                        |
| `apps/desktop/src/renderer/features/importer/importer-ui-types.ts`               | Modificar | 229             | 600    | ~268                 | Sincronización de tipos UI con `UAT-07A` (`dataRowCount`, `columnLetter`, `rawRucValue`, `fillHex`, `omittedTitleSeparators`, nuevos targets) |
| `apps/desktop/src/renderer/features/importer/importer-column-helpers.ts`         | Crear     | 0               | 600    | ~165                 | `toExcelColumnLetter`, `STATIC_MAPPING_OPTIONS` ampliado, `inferLocalTargetFromHeader`, detector de secreto en muestras y `getMaskedColumnSample` |
| `apps/desktop/src/renderer/features/importer/importer-wizard-helpers.ts`         | Modificar | 501             | 600    | ~420                 | Re-exportación modular desde `importer-column-helpers.ts` y helpers limpios para mantener margen amplio bajo 600 líneas                   |
| `apps/desktop/src/renderer/hooks/useImportWizardStore.ts`                        | Crear     | 0               | 600    | ~185                 | Store Zustand en memoria para borrador de importación, propietario de sesión y acciones de ciclo de vida                                   |
| `apps/desktop/src/renderer/features/shell/SidebarNav.tsx`                        | Modificar | 84              | 600    | ~105                 | Indicador discreto de importación en curso en `sidebar-nav-importer`                                                                       |
| `apps/desktop/src/renderer/features/shell/AppShellCoordinator.tsx`               | Modificar | 392             | 550    | ~410                 | Conectar `hasActiveImportDraft` hacia `SidebarNav` y limpiar borrador si cambia `currentUser`                                              |
| `apps/desktop/src/renderer/features/importer/ImportWizardCoordinator.tsx`        | Modificar | 495             | 550    | ~420                 | Consumir `useImportWizardStore`, barra superior de borrador activo con botón `Descartar e importar otro archivo` y confirmación inline     |
| `apps/desktop/src/renderer/features/importer/Step1SheetsHeaders.tsx`             | Modificar | 249             | 600    | ~310                 | Mini-guía, conteo `X filas con datos`, columna `Fila` fija (`sticky left-0`), `Títulos en 2 filas combinadas` + `?` + `"Detectado automáticamente"` |
| `apps/desktop/src/renderer/features/importer/Step2ColorsDividers.tsx`            | Modificar | 249             | 600    | ~300                 | Mini-guía, colapso de tonos menores `<= 2` filas y nota aclaratoria en bloques divisores automáticos                                       |
| `apps/desktop/src/renderer/features/importer/Step3ColumnsTemplates.tsx`          | Modificar | 329             | 600    | ~360                 | Mini-guía, formato `Col. X · Encabezado` en tabla y alertas de colisión, y corrección singular/plural de columnas vacías                   |
| `apps/desktop/src/renderer/features/importer/Step4DryRunSummary.tsx`             | Modificar | 168             | 600    | ~195                 | Mini-guía y propagación de `onResolveRucsBatch` + `omittedTitleSeparators` hacia `MissingRucAndDniTray`                                    |
| `apps/desktop/src/renderer/features/importer/DuplicateConsoleSideBySide.tsx`     | Modificar | 298             | 600    | ~360                 | Chips visuales + nombre en español sin `[#Hex]`, tooltips `title` en los 5 botones y `mergePreview()` campo-por-campo de bóveda            |
| `apps/desktop/src/renderer/features/importer/MissingRucAndDniTray.tsx`           | Modificar | 184             | 600    | ~310                 | Barra de acciones masivas 1-clic con confirmación inline, valor real prellenado sin códigos `(MISSING)`/`(INVALID_MOD11)`, bloque de títulos omitidos y tilde en `fórmula` |
| `tests/renderer/importer-duplicates-ui.test.tsx`                                 | Modificar | 545             | 600    | ~565                 | Reset de `useImportWizardStore` en `beforeEach` y verificación de chips de color / `Observaciones`                                         |
| `tests/renderer/importer-persistence-ux.test.tsx`                                | Crear     | 0               | 600    | ~250                 | Pruebas de persistencia entre rutas (`SidebarNav`), descarte con confirmación, `Col. X`, guías Pasos 1–4, vista previa fusión y acciones masivas RUC |
| `tests/renderer/contingency-readonly.test.tsx` & `runtime-hydration-ui.test.tsx` | Modificar | 257 / 449       | 600    | ~260 / ~452          | Agregar `useImportWizardStore.getState().resetWizard()` en `beforeEach`/`afterEach` para aislamiento entre pruebas                         |

---

## (e) Plan de Pruebas y Compuertas DoD

### Pruebas Nuevas y Actualizadas

1. **Sub-lote `UAT-07A`:**
   - `tests/server/importer-pilot-replica.test.ts`: ejecutar íntegro sin alteraciones destructivas (`435` filas, `60/60` comentarios rescatados, `< 5 s`, `CHECK` auditoría).
   - `tests/server/importer-duplicates-upsert.test.ts`: añadir caso intra-archivo y `UPSERT` donde `REGISTRO A` tiene usuario `'45481427'` sin clave y `REGISTRO B` tiene clave sin usuario, comprobando que la BD persiste `'45481427'` + la clave cifrada descifrable.
   - `tests/server/importer-universal-forensics.test.ts`:
     - Desempate automático de `Col. L · DNI` (`dni_titular`) + `Col. O · CLAVE` (`vault:SUNAT_SOL:secret`) frente a `Col. S · DETRACC. BCO. NACION > N° DE CTA` + `Col. T · DNI` (`vault:DETRACCIONES_BN:username`) + `Col. U · CLAVE` (`vault:DETRACCIONES_BN:secret`).
     - Columnas repetidas vacías (`ignore`) y montos decimales (`552.24` -> campo personalizado único) sin generar colisión.
     - Auto-mapeo de `ACREDIT.MYPE`, `PDT 710`, `RENTA ANUAL`, `BENEFICIARIO FINAL`, `FRACC`, `SIRE > AFECTO` y `CTAS CTES > Y/O AHORROS` hacia columnas reales de `clients`.
     - Sub-tablas apiladas con cabeceras repetidas desplazadas (ej. `EN TRAMITE` filas 15 y 38): cero muestras `"CONTRASEÑA"`, cero clientes falsos `"RAZON SOCIAL"` y rescate real de claves SOL desplazadas y comentarios ocultos.
     - Omisión automática de filas solo-título (`PARA BALANCE 2017`, `1TA CATEGORIA`, `BAJA`, `DE BAJA`, `CLAVES NUEVAS OMNILINE`, `TRAMITES PENDIENTE`, `SOLICITAR PERCEPCIONES`) reportadas en `omittedTitleSeparators`.
     - Filtrado de `Date(1899-12-30)` en `SIRE > AFECTO`, enmascaramiento de `"CLAVE OSCE..."` / `"PGTA SECTA..."` en `FECHA INICIO` dentro de inspección y rescate como nota operacional en `client_notes`.

2. **Sub-lote `UAT-07B`:**
   - `tests/renderer/importer-persistence-ux.test.tsx`:
     - Avanzar en el asistente hasta Paso 3/4, navegar a `board` y `admin` vía `SidebarNav`, verificar indicador visual de importación en curso en `sidebar-nav-importer`, regresar a `importer` y comprobar que preserva archivo, mapeos, Dry-Run y decisiones; probar botón `Descartar e importar otro archivo` con confirmación inline.
     - Verificar `Col. X · Encabezado` en Paso 3, singular/plural en columnas vacías, conteo `X filas con datos`, `sticky left-0`, ayuda `?` y `"Detectado automáticamente"` en Paso 1, colapso de tonos menores en Paso 2, mini-guías en Pasos 1–4.
     - Verificar en Paso 4: valor real prellenado en `Observaciones` sin `(MISSING)`/`(INVALID_MOD11)`, acciones masivas `Importar todos los sin RUC como En Trámite` y `Omitir todos los pendientes` con confirmación inline, bloque colapsado de títulos omitidos, vista previa `Fusionar Inteligente` conservando usuario + clave, tooltips y chips visuales de color sin `[#FFFF00]`.
   - `tests/renderer/importer-duplicates-ui.test.tsx`, `contingency-readonly.test.tsx`, `runtime-hydration-ui.test.tsx`, `webcontents-zorder-guard.test.tsx`: regresión completa en verde con aislamiento de store.

### Compuertas Obligatorias de Cierre (`Definition of Done`)

1. `npm run audit:quality` -> `AUDIT_RESULT=PASS`, `OVER_LIMIT_FILES=0`, `EMOJI_VIOLATIONS=0`, `PLACEHOLDER_VIOLATIONS=0`, `BOM_VIOLATIONS=0`, `CRLF_VIOLATIONS=0`.
2. `npm run check:deps` -> `0` violaciones arquitectónicas `dependency-cruiser`.
3. `npm run typecheck` y `npm run lint` -> exit code `0`.
4. `npm run test` -> 100 % de suites y pruebas Vitest en verde (bajo ABI Node y posterior restauración ABI Electron).
5. `npm run dist:pilot` y `npm run dist:commercial` -> compilación dual exitosa + `smoke:desktop` (`SMOKE_BOOT_OK`, `SQLITE_ELECTRON_ABI=OK`).

---

## (f) Decisiones Cerradas en Ejecución (`UAT-07A`)

1. **Código canónico de portal en Bóveda para Banco de la Nación (`CONFIRMADO`):**
   - **Resolución:** Mantener internamente `vault:DETRACCIONES_BN:username` y `vault:DETRACCIONES_BN:secret` (100 % compatible con `CHECK (portal_code IN (...))` de `001_init.sql:312-323` y `VAULT_PORTAL_CODES`). En `UAT-07B` se actualizará la etiqueta visible en `ui-labels.ts:105` a **`Banco de la Nación Detracciones`**.
2. **Clasificación de filas solo-título `BAJA` / `DE BAJA` aisladas (`CONFIRMADO`):**
   - **Resolución:** Además de omitirse como separadores solo-título en `omittedTitleSeparators` (ignorando celdas esclavas y columnas con target `'ignore'` como `ITEM`), activan `isolatedBajaStatus = 'BAJA_DEFINITIVA'` para filas posteriores sin regla de color explícita ni observación contraria, respetando overrides visuales como `#FFFF00 -> ACTIVO` y reseteándose ante un nuevo separador o sub-tabla.
3. **Resolución de la columna `DETRACC. BCO. NACION > N° DE CTA` (`CONFIRMADO`):**
   - **Resolución:** Mapeada a `custom:cuenta_detracciones_bn` (`Cuenta Detracciones BN`) cuando existe el par contiguo `DNI` + `CLAVE` a su derecha (asignado a `vault:DETRACCIONES_BN:username` / `secret`), preservando `cuentas_bancarias` para `CTAS CTES > Y/O AHORROS`.
4. **Límite de columnas visibles en la tabla previa del Paso 1 (`CONFIRMADO PARA UAT-07B`):**
   - **Resolución:** En `UAT-07B`, `Step1SheetsHeaders.tsx:47` ampliará la vista previa de 8 hasta 25 columnas relevantes para aprovechar `sticky left-0` en la columna `Fila`.

---

## (g) Bitácora de Ejecución y Hallazgos

| Fecha / Fase                      | Estado       | Detalle de Inspección o Ejecución                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2026-12-02` / Inspección Forense | `COMPLETADO` | Auditoría de rama `develop` (`75a7edb`), verificación de `001_init.sql`, constantes compartidas (`constants.ts`), backend del importador (`importer-types.ts`, `excel-inspector.ts`, `column-mapper.ts`, `forensic-sanitizer.ts`, `duplicates-resolver.ts`, `import-client-persister.ts`, `import-committer.ts`, `importer.routes.ts`, `importer-colors.ts`, `observation-tokenizer.ts`), frontend (`ImportWizardCoordinator.tsx`, `importer-wizard-helpers.ts`, `importer-ui-types.ts`, `Step1..Step4`, `DuplicateConsoleSideBySide.tsx`, `MissingRucAndDniTray.tsx`, `SidebarNav.tsx`, `AppShellCoordinator.tsx`, `TabTaxSummary.tsx`, `ui-labels.ts`) y suites de pruebas (`importer-pilot-replica.test.ts`, `importer-duplicates-upsert.test.ts`, `importer-duplicates-ui.test.tsx`, `contingency-readonly.test.tsx`, `runtime-hydration-ui.test.tsx`). Creación exclusiva de `PLAN-UAT-07_IMPORTADOR_EXCEL_UNIVERSAL_Y_PERSISTENTE.md`. |
| `2026-12-02` / `UAT-07A`          | `COMPLETADO` | Implementación íntegra del Motor Backend Forense (`importer-types.ts`, `importer-colors.ts`, `observation-tokenizer.ts`, `subtable-header-detector.ts`, `column-mapper.ts`, `excel-inspector.ts`, `forensic-sanitizer.ts`, `duplicates-resolver.ts`, `import-client-persister.ts`) con las 3 precisiones quirúrgicas: (1) exclusión de columnas `'ignore'` como `ITEM` y celdas esclavas en `isTitleOnlySeparatorRow` más `isolatedBajaStatus = 'BAJA_DEFINITIVA'` respetando color `#FFFF00`, (2) soporte `'OK'` en `beneficiario_final` / `pdt_710_estado` y rescate de texto operativo libre en `PDT 710`, `ACREDIT.MYPE`, `RENTA ANUAL` y `FECHA INICIO` hacia `rowNotes`, y (3) rescate híbrido de `vault:SUNAT_SOL:secret` cuando una sub-tabla remapea `CONTRASEÑA`/`CLAVE` a otra columna pero filas posteriores escriben en la columna original. Certificado en commit `0d9b288` (`54 / 54` suites, `181 / 181` pruebas). |
| `2026-12-02` / `UAT-07B`          | `COMPLETADO` | Verificación de `importer.routes.ts` (`ColumnRuleSchema` acepta `z.string().min(1)` para los 7 targets de `1. Resumen` y preserva `columnLetter`), implementación de `useImportWizardStore.ts` con reset automático al cambiar/cerrar sesión, indicador discreto en `SidebarNav.tsx` / `AppShellCoordinator.tsx`, desglose modular en `importer-column-helpers.ts` / `importer-wizard-helpers.ts` / `ui-labels.ts` (`'Banco de la Nación Detracciones'`, pluralización singular/plural, `resolveHexColorLabel`), barra de borrador activo y descarte con confirmación inline en `ImportWizardCoordinator.tsx`, mejoras UX en `Step1..Step4` (mini-guías, `X filas con datos`, `sticky left-0`, 25 columnas relevantes, `?` + badge `'Detectado automáticamente'`, tonos menores colapsados, `Col. X · Encabezado`, acciones masivas RUC sin códigos `MISSING`/`INVALID_MOD11`, bloque colapsado `omittedTitleSeparators`), vista previa campo-por-campo y chips sin `[#Hex]` en `DuplicateConsoleSideBySide.tsx`, aislamiento de store en suites previas, nueva suite `importer-persistence-ux.test.tsx` y empaquetado dual `dist:commercial` + `dist:pilot`. |
