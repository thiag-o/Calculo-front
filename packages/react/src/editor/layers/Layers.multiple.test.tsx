import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { multipleDraft, renderWithDraft } from '../canvas/canvas.test-support';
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

describe('Layers com uma Fonte Múltiplo', () => {
  it('mostra o bloco com o quadrado cat-multi e, dentro dele, os campos da lista com []', () => {
    renderWithDraft(<Layers />, { draft: multipleDraft() });
    expect(items()).toEqual([
      '1 Entradas',
      '2 valor_item',
      '2 categoria',
      '2 compras[]',
      '3 valor_compra',
      '1 Elegibilidade, Tabela de Decisão',
      '1 Pontos, Cálculo',
      '1 Total de compras, Cálculo',
      '1 Pontuações anteriores, Fonte Múltiplo',
      '2 campanha_id[], campo da lista',
      '2 valor_ponto[], campo da lista',
      '1 Pontos já ganhos, Cálculo',
      '1 Compras no histórico, Cálculo',
      '1 Saída',
      '2 pontos',
    ]);
    const block = screen.getByRole('treeitem', { name: 'Pontuações anteriores, Fonte Múltiplo' });
    expect(block).toHaveAttribute('aria-expanded', 'true');
    expect(block.querySelector('.fc-layers-category')).toHaveAttribute('data-kind', 'multiple');
    const field = screen.getByRole('treeitem', { name: 'valor_ponto[], campo da lista' });
    expect(field.querySelector('.fc-layers-category')).toHaveAttribute('data-kind', 'list-field');
    expect(field).toHaveAttribute('aria-posinset', '2');
    expect(field).toHaveAttribute('aria-setsize', '2');
  });

  it('o campo seleciona o bloco; a seta para a esquerda fecha o bloco e esconde os campos', async () => {
    const { user, probe } = renderWithDraft(<Layers />, { draft: multipleDraft() });
    await user.click(screen.getByRole('treeitem', { name: 'campanha_id[], campo da lista' }));
    expect(probe.selection.item).toEqual({ type: 'node', id: 'pontuacoes' });
    expect(screen.getByRole('treeitem', { name: 'Pontuações anteriores, Fonte Múltiplo' })).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowLeft}');
    const block = screen.getByRole('treeitem', { name: 'Pontuações anteriores, Fonte Múltiplo' });
    expect(block).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(block).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('treeitem', { name: /campo da lista/ })).not.toBeInTheDocument();
  });

  it('o Delete num campo não remove nada', async () => {
    const { user, probe } = renderWithDraft(<Layers />, { draft: multipleDraft() });
    screen.getByRole('treeitem', { name: 'valor_ponto[], campo da lista' }).focus();
    await user.keyboard('{Delete}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(probe.definition.root.nodes.some((node) => node.id === 'pontuacoes')).toBe(true);
  });
});
