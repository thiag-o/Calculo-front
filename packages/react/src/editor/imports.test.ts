// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// The tests run from packages/react.
const ROOT = resolve(process.cwd(), 'src/editor');

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test(-support)?\./.test(entry.name) ? [path] : [];
  });
}

/** The specifiers the file really loads: a type-only import is erased, and a dynamic `import()` loads later. */
function loadedSpecifiers(code: string): string[] {
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.Preserve },
  });
  return ts.createSourceFile('file.jsx', outputText, ts.ScriptTarget.ESNext).statements.flatMap((statement) =>
    (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) &&
    statement.moduleSpecifier &&
    ts.isStringLiteral(statement.moduleSpecifier)
      ? [statement.moduleSpecifier.text]
      : [],
  );
}

const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

/**
 * Which file imports which, by the names relative to `root`. A relative import that no file answers is not left out: it is
 * listed in `unresolved`, with the path, or the graph would miss an edge (and a cycle) without anyone knowing.
 */
function importGraph(root: string) {
  const files = sourceFiles(root);
  const known = new Set(files);
  const name = (file: string) => relative(root, file).replaceAll('\\', '/');
  const unresolved: string[] = [];
  const graph = new Map(
    files.map((file) => {
      const targets = loadedSpecifiers(readFileSync(file, 'utf8'))
        .filter((specifier) => specifier.startsWith('.'))
        .flatMap((specifier) => {
          // Without the query of the bundler (`?worker`, `?url`).
          const base = resolve(dirname(file), specifier.split('?')[0]!);
          const target = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')].find(isFile);
          if (!target) unresolved.push(`${name(file)} importa '${specifier}', que não existe`);
          return target && known.has(target) ? [name(target)] : [];
        });
      return [name(file), targets] as const;
    }),
  );
  return { files, graph, unresolved };
}

/** The groups of files that import each other (strongly connected components with more than one file). */
function cycles(graph: ReadonlyMap<string, readonly string[]>): string[][] {
  const order = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const found: string[][] = [];
  function visit(file: string) {
    order.set(file, order.size);
    low.set(file, order.get(file)!);
    stack.push(file);
    for (const next of graph.get(file) ?? []) {
      if (!order.has(next)) visit(next);
      if (stack.includes(next)) low.set(file, Math.min(low.get(file)!, low.get(next)!));
    }
    if (low.get(file) !== order.get(file)) return;
    const group = stack.splice(stack.indexOf(file));
    if (group.length > 1) found.push(group.sort());
  }
  for (const file of graph.keys()) if (!order.has(file)) visit(file);
  return found;
}

describe('imports do editor (ADR 0114)', () => {
  // It reads and transpiles every file of the editor: more than the default 5 s on a loaded machine.
  it('não há ciclo entre arquivos, e todo import relativo existe', { timeout: 60_000 }, () => {
    const { files, graph, unresolved } = importGraph(ROOT);

    expect(files.length).toBeGreaterThan(100);
    expect(unresolved).toEqual([]);
    expect(cycles(graph)).toEqual([]);
  });

  // The forms of `properties` put the other sub-verticals together: a piece they share lives in `fields` (ADRs 0052, 0068).
  it('só a tela e o canvas importam as formas de properties; as peças vêm de fields', { timeout: 60_000 }, () => {
    const { graph } = importGraph(ROOT);
    const uses = [...graph].flatMap(([file, targets]) =>
      file.startsWith('properties/')
        ? []
        : targets.filter((target) => target.startsWith('properties/') && target !== 'properties/PropertiesPanel.tsx').map((target) => `${file} -> ${target}`),
    );

    expect(uses).toEqual([]);
  });

  it('um import que não resolve falha com o caminho no texto', () => {
    const root = mkdtempSync(join(tmpdir(), 'fc-imports-'));
    try {
      writeFileSync(join(root, 'a.ts'), "import { b } from './nada';\nimport './estilo.css';\nb();\n");
      writeFileSync(join(root, 'estilo.css'), '');

      expect(importGraph(root).unresolved).toEqual(["a.ts importa './nada', que não existe"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
