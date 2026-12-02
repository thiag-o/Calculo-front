import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithDraft, stateDraft } from '../canvas/canvas.test-support';
import { Layers } from './Layers';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function items(): string[] {
  return within(screen.getByRole('tree', { name: 'Camadas' }))
    .getAllByRole('treeitem')
    .map((item) => `${item.getAttribute('aria-level')} ${item.textContent}`);
}

describe('Layers com um bloco de Estado', () => {
  it('mostra o bloco na ordem da definição, com o quadrado cat-state', () => {
    renderWithDraft(<Layers />, { draft: stateDraft() });
    expect(items()).toEqual([
      '1 Entradas',
      '2 valor_item',
      '2 categoria',
      '2 compras[]',
      '3 valor_compra',
      '1 Elegibilidade, Tabela de Decisão',
      '1 Pontos, Cálculo',
      '1 Total de compras, Cálculo',
      '1 Orçamento, Estado',
      '1 Pontos finais, Cálculo',
      '1 Saída',
      '2 pontos',
    ]);
    const block = screen.getByRole('treeitem', { name: 'Orçamento, Estado' });
    expect(block.querySelector('.fc-layers-category')).toHaveAttribute('data-kind', 'state');
    expect(block).toHaveAttribute('aria-posinset', '5');
    expect(block).toHaveAttribute('aria-setsize', '7');
  });

  it('o quadrado do Estado usa a cor da categoria (--fc-cat-state)', () => {
    // The tests run from packages/react.
    const css = readFileSync(resolve(process.cwd(), 'src/editor/layers/layers.css'), 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain(".fc-layers-category[data-kind='state'] { background-color: var(--fc-cat-state); }");
  });

  it('o clique seleciona o bloco de Estado', async () => {
    const { user, probe } = renderWithDraft(<Layers />, { draft: stateDraft() });
    await user.click(screen.getByRole('treeitem', { name: 'Orçamento, Estado' }));
    expect(probe.selection.item).toEqual({ type: 'node', id: 'orcamento' });
    expect(screen.getByRole('treeitem', { name: 'Orçamento, Estado' })).toHaveAttribute('aria-selected', 'true');
  });

  it('com problemas, o bloco mostra o ícone e o número', () => {
    const draft = stateDraft();
    const problem = { code: 'state_outside_root' as const, message: 'O bloco de Estado só vale no grupo raiz.', path: 'root.nodes[3].type', node_id: 'orcamento', start: null, end: null, suggestion: null };
    renderWithDraft(<Layers />, { draft: { ...draft, problems: [problem] } });
    const block = screen.getByRole('treeitem', { name: /^Orçamento, Estado/ });
    expect(within(block).getByRole('img', { name: '1 problema' })).toBeInTheDocument();
  });
});
