// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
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
  it('não há ciclo entre arquivos', { timeout: 60_000 }, () => {
    const files = sourceFiles(ROOT);
    const known = new Set(files);
    const name = (file: string) => relative(ROOT, file).replaceAll('\\', '/');
    const graph = new Map(
      files.map((file) => {
        const targets = loadedSpecifiers(readFileSync(file, 'utf8'))
          .filter((specifier) => specifier.startsWith('.'))
          .flatMap((specifier) => {
            const base = resolve(dirname(file), specifier);
            const target = [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find((path) => known.has(path));
            return target ? [name(target)] : [];
          });
        return [name(file), targets] as const;
      }),
    );

    expect(files.length).toBeGreaterThan(100);
    expect(cycles(graph)).toEqual([]);
  });
});
