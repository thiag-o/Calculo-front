import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { originDraft } from '../dependencies/version-notice/version-notice.test-support';
import { renderWithDraft } from './canvas.test-support';
import { WorkflowCanvas } from './WorkflowCanvas';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function render(latest: number) {
  const requested: string[] = [];
  renderWithDraft(<WorkflowCanvas />, {
    draft: originDraft({ latest }),
    api: (_request, url) => {
      requested.push(url.pathname);
      return null;
    },
  });
  return requested;
}

describe('bloco Fonte sobre um resultado no canvas', () => {
  it('mostra o apelido e a versão depois do nome, também no nome acessível do bloco, e o ponto da versão nova', async () => {
    const requested = render(2);
    const block = await screen.findByRole('group', { name: 'Do resultado, campanha · v1, Fonte Múltiplo' });

    // On its own line under the head, so the name keeps its room; the whole text is in the title.
    const origin = within(block).getByTitle('campanha · v1');
    expect(origin).toHaveTextContent('campanha · v1');
    expect(block.querySelector('.fc-canvas-block-head')).not.toContainElement(origin);
    expect(within(block).getByRole('img', { name: 'v2 disponível' })).toBeInTheDocument();
    expect(requested.filter((path) => path.endsWith('/versions'))).toEqual([]);
  });

  it('sem versão nova não há ponto, e a fonte com dataset continua só com o nome e o tipo', async () => {
    render(1);
    const block = await screen.findByRole('group', { name: 'Do resultado, campanha · v1, Fonte Múltiplo' });
    expect(within(block).queryByRole('img', { name: /disponível/ })).not.toBeInTheDocument();

    const plain = screen.getByRole('group', { name: 'Do dataset, Fonte Múltiplo' });
    expect(plain.querySelector('.fc-dependencies-source-mark')).not.toBeInTheDocument();
  });
});
