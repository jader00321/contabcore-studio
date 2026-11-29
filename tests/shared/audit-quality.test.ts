import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auditDirectory } from '../../scripts/audit-quality.mjs';

let tempRoot = '';

/**
 * Escribe un archivo UTF-8 sin BOM dentro del directorio temporal de prueba.
 * @param {string} relPath
 * @param {string | Buffer} content
 */
function writeTempFile(relPath: string, content: string | Buffer): void {
  const fullPath = path.join(tempRoot, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  if (Buffer.isBuffer(content)) {
    fs.writeFileSync(fullPath, content);
    return;
  }
  fs.writeFileSync(fullPath, content, 'utf8');
}

describe('auditDirectory (scripts/audit-quality.mjs)', () => {
  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'contabcore-f0s1-'));
  });

  afterEach(() => {
    if (tempRoot && fs.existsSync(tempRoot)) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('aprueba un proyecto limpio con configuracion y archivos conformes', () => {
    writeTempFile('package.json', '{\n  "name": "sample"\n}\n');
    writeTempFile('docs_maestros/01_sample.md', '# Titulo Limpio\n\nTexto valido sin alertas.\n');
    writeTempFile('scripts/helper.mjs', 'export const ok = true;\n');
    writeTempFile(
      'apps/desktop/src/renderer/SampleView.tsx',
      'export function SampleView() {\n  return <span>Acceso Seguro</span>;\n}\n',
    );

    const report = auditDirectory(tempRoot);

    expect(report.passed).toBe(true);
    expect(report.filesScanned).toBe(4);
    expect(report.bomViolations).toHaveLength(0);
    expect(report.crlfViolations).toHaveLength(0);
    expect(report.overLimitFiles).toHaveLength(0);
    expect(report.placeholderViolations).toHaveLength(0);
    expect(report.emojiViolations).toHaveLength(0);
  });

  it('detecta archivo con prefijo UTF-8 BOM', () => {
    const bomBytes = Buffer.from([0xef, 0xbb, 0xbf]);
    const body = Buffer.from('export const bomTest = 1;\n', 'utf8');
    writeTempFile('scripts/with-bom.mjs', Buffer.concat([bomBytes, body]));

    const report = auditDirectory(tempRoot);

    expect(report.passed).toBe(false);
    expect(report.bomViolations).toHaveLength(1);
    expect(report.bomViolations[0]?.file).toBe('scripts/with-bom.mjs');
  });

  it('detecta archivo con saltos de linea CRLF', () => {
    writeTempFile('tests/sample.test.ts', 'export const a = 1;\r\nexport const b = 2;\r\n');

    const report = auditDirectory(tempRoot);

    expect(report.passed).toBe(false);
    expect(report.crlfViolations).toHaveLength(1);
    expect(report.crlfViolations[0]?.file).toBe('tests/sample.test.ts');
  });

  it('detecta coordinador > 550 lineas y submodulo > 600 lineas sin penalizar .md extensos', () => {
    const lines551 = Array.from({ length: 551 }, (_, i) => `const c${i} = ${i};`).join('\n');
    const lines601 = Array.from({ length: 601 }, (_, i) => `const s${i} = ${i};`).join('\n');
    const md700 = Array.from({ length: 700 }, (_, i) => `Linea documental ${i}`).join('\n');

    writeTempFile('apps/desktop/src/renderer/MainCoordinator.tsx', `${lines551}\n`);
    writeTempFile('packages/shared/src/large-module.ts', `${lines601}\n`);
    writeTempFile('docs_maestros/01_extenso.md', `${md700}\n`);

    const report = auditDirectory(tempRoot);

    expect(report.passed).toBe(false);
    expect(report.overLimitFiles).toHaveLength(2);
    expect(report.overLimitFiles.map((item) => item.file)).toEqual([
      'apps/desktop/src/renderer/MainCoordinator.tsx',
      'packages/shared/src/large-module.ts',
    ]);
  });

  it('detecta marcadores prohibidos generados dinamicamente', () => {
    const markerTodo = ['TO', 'DO'].join('');
    const markerTbd = ['TB', 'D'].join('');
    const markerFixme = ['FIX', 'ME'].join('');
    const markerSpanish = ['por ', 'def', 'inir'].join('');

    writeTempFile('scripts/m1.mjs', `// ${markerTodo}: pendiente\n`);
    writeTempFile('scripts/m2.mjs', `// ${markerTbd}\n`);
    writeTempFile('scripts/m3.mjs', `// ${markerFixme}\n`);
    writeTempFile('docs_maestros/m4.md', `Seccion ${markerSpanish} luego.\n`);

    const report = auditDirectory(tempRoot);

    expect(report.passed).toBe(false);
    expect(report.placeholderViolations).toHaveLength(4);
  });

  it('detecta emojis crudos dentro de renderer JSX y dentro de docs_maestros', () => {
    const rocket = String.fromCodePoint(0x1f680);
    const warning = String.fromCodePoint(0x26a0);

    writeTempFile(
      'apps/desktop/src/renderer/BadButton.tsx',
      `export const BadButton = () => <button>${rocket} Lanzar</button>;\n`,
    );
    writeTempFile('docs_maestros/bad-doc.md', `# Alerta ${warning} no permitida\n`);

    const report = auditDirectory(tempRoot);

    expect(report.passed).toBe(false);
    expect(report.emojiViolations).toHaveLength(2);
    expect(report.emojiViolations.map((item) => item.file)).toEqual([
      'apps/desktop/src/renderer/BadButton.tsx',
      'docs_maestros/bad-doc.md',
    ]);
  });
});
