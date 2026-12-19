import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { renderWithDraft, type RenderOptions } from '../canvas/canvas.test-support';
import { INSTANCE_ID, componentDraft, instance, instanceApi, pinnableVersions, plainDraft } from '../component-instance/properties/instance.test-support';
import { Layers } from './Layers';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function render(draft: Schemas['Draft'] = componentDraft(), readOnly = false) {
  // Only version 1 is published: a newer one would put the blue dot in the name of the item (its tests are in `version-notice`).
  const published = pinnableVersions().filter((version) => version.number === 1);
  const options: RenderOptions = { draft, readOnly, api: instanceApi({ pinnable: published }) as NonNullable<RenderOptions['api']> };
  return renderWithDraft(<Layers />, options);
}

function items(): string[] {
  return within(screen.getByRole('tree', { name: 'Camadas' }))
    .getAllByRole('treeitem')
    .map((item) => `${item.getAttribute('aria-level')} ${item.textContent}`);
}

describe('Camadas: o item do componente', () => {
  it('aparece na ordem de root.nodes, com o nome e o tipo "Componente", e o quadrado da categoria de grupo', () => {
    render();
    expect(items()).toContain('1 Pontuação, Componente');
    const row = screen.getByRole('treeitem', { name: 'Pontuação, Componente' });
    expect(row.querySelector('.fc-layers-category')).toHaveAttribute('data-kind', 'component');
    expect(items().indexOf('1 Pontuação, Componente')).toBeLessThan(items().indexOf('1 Bônus, Cálculo'));
    expect(row).not.toHaveAttribute('aria-expanded');
  });

  it('o clique e o Enter selecionam a instância, a mesma seleção do canvas e das propriedades', async () => {
    const { user, probe } = render();
    await user.click(screen.getByRole('treeitem', { name: 'Pontuação, Componente' }));
    expect(probe.selection.item).toEqual({ type: 'node', id: INSTANCE_ID });
    expect(screen.getByRole('treeitem', { name: 'Pontuação, Componente' })).toHaveAttribute('aria-selected', 'true');
    act(() => probe.select({ type: 'workflow' }));
    screen.getByRole('treeitem', { name: 'Pontuação, Componente' }).focus();
    await user.keyboard('{Enter}');
    expect(probe.selection.item).toEqual({ type: 'node', id: INSTANCE_ID });
  });

  it('marca com o ícone de problema a instância que tem problema da análise', () => {
    const problem: Schemas['WorkflowProblem'] = {
      code: 'component_input_missing',
      message: 'A entrada uf de Pontuação não está ligada.',
      path: 'root.nodes[0]',
      node_id: INSTANCE_ID,
      start: null,
      end: null,
      suggestion: null,
    };
    render(componentDraft(instance(), { problems: [problem] }));
    expect(within(screen.getByRole('treeitem', { name: /^Pontuação/ })).getByRole('img', { name: '1 problema' })).toBeInTheDocument();
    expect(within(screen.getByRole('treeitem', { name: /^Bônus/ })).queryByRole('img')).not.toBeInTheDocument();
  });
});

describe('Camadas: Adicionar › Inserir componente', () => {
  it('abre o diálogo pelo menu Adicionar, e o foco volta ao botão quando fecha', async () => {
    const { user } = render(plainDraft());
    const add = screen.getByRole('button', { name: 'Adicionar' });
    await user.click(add);
    await user.click(await screen.findByRole('menuitem', { name: 'Inserir componente' }));
    expect(await screen.findByRole('dialog', { name: 'Inserir componente' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(add).toHaveFocus();
  });

  it('escolher o componente põe a instância na árvore, selecionada', async () => {
    const { user, probe } = render(plainDraft());
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Inserir componente' }));
    await user.click(await screen.findByRole('button', { name: /^pontuacao/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(items()).toContain('1 pontuacao, Componente');
    expect(probe.selection.item).toEqual({ type: 'node', id: 'comp_1' });
    expect(screen.getByRole('treeitem', { name: 'pontuacao, Componente' })).toHaveAttribute('aria-selected', 'true');
  });

  it('abre o menu pelo teclado', async () => {
    const { user } = render(plainDraft());
    await user.tab();
    expect(screen.getByRole('button', { name: 'Adicionar' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('menuitem', { name: 'Inserir componente' })).toBeInTheDocument();
  });

  it('sem permissão para editar, não há Adicionar', () => {
    render(plainDraft(), true);
    expect(screen.queryByRole('button', { name: 'Adicionar' })).not.toBeInTheDocument();
  });
});
