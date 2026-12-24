import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithDraft } from '../canvas/canvas.test-support';
import { originDraft } from '../dependencies/version-notice/version-notice.test-support';
import { Layers } from './Layers';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function render(latest: number, draft = originDraft({ latest })) {
  const requested: string[] = [];
  renderWithDraft(<Layers />, {
    draft,
    api: (_request, url) => {
      requested.push(url.pathname);
      return null;
    },
  });
  return requested;
}

const tree = () => within(screen.getByRole('tree', { name: 'Camadas' }));

/** The example with the batch source over the result of "campanha". */
function batchDraft(latest: number) {
  const draft = originDraft({ latest });
  const batchSource = { dataset_id: null, dependency: 'campanha', key: [], filters: [], order_by: [], outputs: [] };
  return { ...draft, definition: { ...draft.definition, root: { ...draft.definition.root, inputs: [], batch_source: batchSource } } };
}

describe('Camadas com uma Fonte sobre um resultado', () => {
  it('o item tem a origem depois do nome e o ponto da versão nova, sem ler a lista de versões', () => {
    const requested = render(2);
    const row = tree().getByRole('treeitem', { name: /^Do resultado/ });

    expect(row).toHaveTextContent('Do resultado, campanha · v1, Fonte Múltiplo');
    expect(row).toHaveAccessibleName(expect.stringContaining('campanha · v1'));
    expect(within(row).getByRole('img', { name: 'v2 disponível' })).toBeInTheDocument();
    expect(requested.filter((path) => path.endsWith('/versions'))).toEqual([]);
  });

  it('sem versão nova não há ponto, e a fonte com dataset continua igual', () => {
    render(1);
    expect(tree().queryByRole('img', { name: /disponível/ })).not.toBeInTheDocument();
    expect(tree().getByRole('treeitem', { name: /^Do dataset/ }).textContent).toBe('Do dataset, Fonte Múltiplo');
  });
});

describe('Camadas: a linha Fonte do lote sobre um resultado', () => {
  it('tem o ponto da versão nova, sem repetir a origem', () => {
    const requested = render(2, batchDraft(2));
    const row = tree().getByRole('treeitem', { name: /^Fonte do lote/ });

    expect(within(row).getByRole('img', { name: 'v2 disponível' })).toBeInTheDocument();
    expect(row.textContent).toBe('Fonte do lote');
    expect(requested.filter((path) => path.endsWith('/versions'))).toEqual([]);
  });

  it('sem versão nova não há ponto', () => {
    render(1, batchDraft(1));
    expect(within(tree().getByRole('treeitem', { name: /^Fonte do lote/ })).queryByRole('img')).not.toBeInTheDocument();
  });
});
