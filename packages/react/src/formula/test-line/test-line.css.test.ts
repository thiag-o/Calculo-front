import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The tests run from packages/react.
const css = readFileSync(resolve(process.cwd(), 'src/formula/test-line/test-line.css'), 'utf8');

describe('estilo da linha de teste', () => {
  it('a região viva vazia devolve os 6px do gap, sem display: none, para continuar anunciando', () => {
    const rule = /\.fc-test-line-status:empty\s*\{([^}]*)\}/.exec(css);
    expect(rule).not.toBeNull();
    expect(rule![1]).toContain('margin-block-start: -6px;');
    expect(rule![1]).not.toContain('display');
  });
});
