import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The tests run from packages/react.
const FILE = resolve(process.cwd(), 'src/editor/component-instance/node/component-node.css');
const css = readFileSync(FILE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const match = new RegExp(`(?:^|\\})\\s*${selector.replace(/[.[\]'=()]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  expect(match, selector).not.toBeNull();
  return match![1]!;
}

describe('estilo do nó do componente', () => {
  it('o bloco tem borda contínua de 1px (o grupo é que é tracejado) e raio de 6px', () => {
    const declarations = rule('.fc-component');
    expect(declarations).toContain('0 0 0 1px var(--fc-border)');
    expect(declarations).toContain('border-radius: 6px');
    expect(css).not.toMatch(/dashed|dotted/);
  });

  it('o quadrado da categoria usa a cor do grupo e do componente', () => {
    expect(css).toMatch(/\.fc-component-category\[data-kind='component'\],\s*\.fc-component-category\[data-kind='group'\]\s*\{\s*background-color: var\(--fc-cat-group\);/);
  });

  it('o selecionado usa o contorno gray-1000 dos blocos', () => {
    expect(rule(".fc-component[data-selected='true']")).toContain('var(--fc-gray-1000)');
  });
});
