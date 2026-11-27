import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The tests run from packages/react.
const FILE = resolve(process.cwd(), 'src/editor/sources/filters/filters.css');

describe('estilo dos filtros', () => {
  it('não usa px crus fora da escala de texto e das bordas de 1px: espaços e larguras vêm dos tokens --fc-*', () => {
    const css = readFileSync(FILE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const raw = css
      .split('\n')
      .filter((line) => /\d+px/.test(line))
      // The type scale (font-size, line-height) has no token, and the hairline border is 1px (estilos §3 and §4).
      .filter((line) => !/^\s*(font-size|line-height):/.test(line) && !/^\s*border[a-z-]*: 1px solid /.test(line));
    expect(raw).toEqual([]);
  });

  it('a coluna dos dias da data relativa sai dos tokens de espaço', () => {
    const css = readFileSync(FILE, 'utf8');
    expect(css).toContain('grid-template-columns: calc(var(--fc-space-48) * 2) minmax(0, 1fr);');
  });
});
