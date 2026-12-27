import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exampleBatchSource, exampleDraft, renderWithDraft, simulateApi } from '../../sources/batch-source/batch-source.test-support';
import { OriginField } from './OriginField';

vi.mock('../../../formula', () => ({ FormulaEditor: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const WORKFLOW = '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const NAME = 'Campanha de referência — origem com um nome bem comprido';
const TEXT = `campanha · ${NAME} · v1`;

function open(scope?: string, error?: string) {
  const draft = exampleDraft({ batchSource: exampleBatchSource() });
  draft.definition = {
    ...draft.definition,
    schema_version: 8,
    dependencies: [{ alias: 'campanha', workflow_id: WORKFLOW, version: 1, parameters: [] }],
  };
  draft.workflow_dependencies = [
    { alias: 'campanha', workflow_id: WORKFLOW, workflow_name: NAME, version: 1, latest_version: 1, newer_available: false },
  ];
  const problems =
    error === undefined
      ? []
      : [{ code: 'unknown_dependency' as const, message: error, path: 'batch_source.dependency', node_id: null, start: null, end: null, suggestion: null }];
  simulateApi({ analysis: { problems: [], workflow_dependencies: draft.workflow_dependencies } });
  renderWithDraft(
    <OriginField
      source={{ dataset_id: null, dependency: 'campanha' }}
      dataset={null}
      onChange={() => {}}
      scope={scope}
      path="batch_source.dependency"
      problems={problems}
    />,
    { draft },
  );
}

describe('caixa Dependência', () => {
  it('dá o texto inteiro no title do valor escolhido e no nome acessível do grupo', () => {
    open();

    const group = screen.getByRole('group', { name: `Dependência: ${TEXT}` });
    const box = within(group).getByRole('combobox', { name: 'Dependência' });
    expect(box).toHaveTextContent(TEXT);
    expect(within(box).getByTitle(TEXT)).toHaveClass('fc-select-value');
  });

  it('não cobre com o title as mensagens de erro nem o resto da caixa', async () => {
    open(undefined, 'A dependência não existe mais.');

    const message = await screen.findByText('A dependência não existe mais.');
    expect(message.closest('[title]')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Dependência' }).closest('[title]')).toBeNull();
  });

  it('leva o nome do bloco no nome do grupo', () => {
    open('Itens da nota');

    const group = screen.getByRole('group', { name: `Dependência (Itens da nota): ${TEXT}` });
    expect(within(group).getByTitle(TEXT)).toHaveClass('fc-select-value');
  });
});
