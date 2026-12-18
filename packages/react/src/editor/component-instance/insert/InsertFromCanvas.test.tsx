import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkflowCanvas } from '../../canvas/WorkflowCanvas';
import { renderWithDraft, type RenderOptions } from '../../canvas/canvas.test-support';
import { FUNCTION_ID, instanceApi, plainDraft } from '../properties/instance.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderCanvas(readOnly = false) {
  const options: RenderOptions = { draft: plainDraft(), readOnly, api: instanceApi() as NonNullable<RenderOptions['api']> };
  return renderWithDraft(<WorkflowCanvas />, options);
}

describe('Inserir componente na barra do canvas', () => {
  it('o botão abre o diálogo; escolher o componente põe o nó no canvas, selecionado', async () => {
    const { user, probe } = renderCanvas();
    await user.click(screen.getByRole('button', { name: 'Inserir componente' }));
    const dialog = await screen.findByRole('dialog', { name: 'Inserir componente' });
    await user.click(await within(dialog).findByRole('button', { name: /^pontuacao/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(probe.definition.root.nodes).toHaveLength(1);
    expect(probe.definition.root.nodes[0]).toMatchObject({ type: 'component', ref: { workflow_id: FUNCTION_ID, version: 1 }, collapsed: true });
    expect(probe.selection.item).toEqual({ type: 'node', id: 'comp_1' });
    expect(await screen.findByRole('group', { name: /^pontuacao, Componente/ })).toBeInTheDocument();
  });

  it('Esc fecha o diálogo e o foco volta ao botão da barra, sem mexer no canvas', async () => {
    const { user, probe } = renderCanvas();
    const button = screen.getByRole('button', { name: 'Inserir componente' });
    await user.click(button);
    await screen.findByRole('dialog', { name: 'Inserir componente' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
    expect(probe.definition.root.nodes).toHaveLength(0);
  });

  it('as teclas do diálogo não chegam ao canvas: a seta e o Delete da busca ficam na busca', async () => {
    const { user, probe } = renderCanvas();
    await user.click(screen.getByRole('button', { name: 'Inserir componente' }));
    const search = await screen.findByRole('searchbox', { name: 'Buscar componente' });
    await user.type(search, 'abc{Backspace}{Delete}');
    expect(search).toHaveValue('ab');
    expect(probe.definition.root.nodes).toHaveLength(0);
  });

  it('sem permissão para editar, a barra não aparece', () => {
    renderCanvas(true);
    expect(screen.queryByRole('button', { name: 'Inserir componente' })).not.toBeInTheDocument();
  });
});
