// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The tests run from packages/react.
const EDITOR = resolve(process.cwd(), 'src/editor');

function files(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'fields' ? [] : files(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('interface de editor/fields (ADR 0120)', () => {
  // It reads every file of the editor: more than the default 5 s on a loaded machine.
  it('quem está fora importa só pelo index.ts', { timeout: 60_000 }, () => {
    const inside = files(EDITOR).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/(?:from\s+|import\(\s*)'((?:\.\.?\/)+fields\/[^']*)'/g)].map(
        (match) => `${relative(EDITOR, file).replaceAll('\\', '/')} -> ${match[1]}`,
      ),
    );

    expect(inside).toEqual([]);
  });

  it('os limites das casas que ninguém usa não são exportados', () => {
    const rules = readFileSync(join(EDITOR, 'fields/rules.ts'), 'utf8');

    expect(rules).not.toMatch(/export const SCALE_(MIN|MAX)/);
  });
});
