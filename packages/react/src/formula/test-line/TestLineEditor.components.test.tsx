import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestLineEditor, type TestLineEditorProps } from '..';
import { renderWithProviders, type FakeMonaco } from '../formula.test-support';
import { loadMonaco } from '../loadMonaco';
import { createLineMonaco, labels, NAMES, simulateLineAnalysis, unknownInput, WORKFLOW_ID } from './test-line.test-support';
import type { TestLineNames } from './queries';

vi.mock('../loadMonaco', () => ({ loadMonaco: vi.fn() }));
const load = vi.mocked(loadMonaco);

let fake: FakeMonaco;

beforeEach(() => {
  fake = createLineMonaco();
  load.mockReset();
  load.mockResolvedValue(fake.monaco);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The names of the workflow that uses the component "Pontuação" (E12-31): the read inside it comes qualified. */
const COMPONENT_NAMES: TestLineNames = {
  ...NAMES,
  inputs: [
    ...NAMES.inputs,
    { name: 'grp_pontuacao.fator', type: 'decimal', scale: 2, cardinality: 'linear', fields: [], component_path: ['grp_pontuacao'] },
    { name: 'grp_pontuacao.bonus.taxa', type: 'decimal', scale: 4, cardinality: 'linear', fields: [], component_path: ['grp_pontuacao', 'bonus'] },
  ],
};

function Controlled(props: Partial<TestLineEditorProps> & { initial?: string }) {
  const { initial = '', ...rest } = props;
  const [value, setValue] = useState(initial);
  return (
    <>
      <TestLineEditor workflowId={WORKFLOW_ID} revision={31} aria-label="Linha do teste" {...rest} value={value} onChange={setValue} />
      <output aria-label="Valor da linha">{value}</output>
    </>
  );
}

async function suggestionsAfterTyping(text: string, bodies: { line: string }[]) {
  await waitFor(() => expect(fake.state.editors).toHaveLength(1));
  act(() => fake.editor().model.type(text));
  await waitFor(() => expect(bodies.at(-1)?.line).toBe(text));
  let suggestions: Record<string, unknown>[] = [];
  await waitFor(() => {
    suggestions = fake.complete();
    expect(suggestions.length).toBeGreaterThan(0);
  });
  return suggestions;
}

describe('Linha do teste com componentes (E12-31)', () => {
  it('"grp_" sugere grp_pontuacao.fator com "Pontuação" como detalhe', async () => {
    const { bodies } = simulateLineAnalysis(() => ({ problems: [], names: COMPONENT_NAMES }));
    renderWithProviders(<Controlled componentNames={{ grp_pontuacao: 'Pontuação', bonus: 'Bônus' }} />);
    const suggestions = await suggestionsAfterTyping('grp_', bodies);

    expect(labels(suggestions)).toEqual(expect.arrayContaining(['grp_pontuacao.fator', 'grp_pontuacao.bonus.taxa']));
    const item = suggestions.find((suggestion) => labels([suggestion])[0] === 'grp_pontuacao.fator')!;
    expect(item.label).toEqual({ label: 'grp_pontuacao.fator', detail: ' decimal(2)', description: 'Entrada de Pontuação' });
    expect(item.detail).toBe('decimal(2) · Entrada de Pontuação');
    expect(item.insertText).toBe('grp_pontuacao.fator');
    const nested = suggestions.find((suggestion) => labels([suggestion])[0] === 'grp_pontuacao.bonus.taxa')!;
    expect(nested.detail).toBe('decimal(4) · Entrada de Pontuação › Bônus');
  });

  it('sem o nome no mapa mostra o id do componente; sem caminho segue "Entrada"', async () => {
    const { bodies } = simulateLineAnalysis(() => ({ problems: [], names: COMPONENT_NAMES }));
    renderWithProviders(<Controlled />);
    const suggestions = await suggestionsAfterTyping('grp_', bodies);

    const item = suggestions.find((suggestion) => labels([suggestion])[0] === 'grp_pontuacao.fator')!;
    expect(item.detail).toBe('decimal(2) · Entrada de grp_pontuacao');
    const plain = suggestions.find((suggestion) => labels([suggestion])[0] === 'valor_item')!;
    expect(plain.detail).toBe('decimal(2) · Entrada');
  });

  it('a sugestão do test_unknown_input vem como ação "Usar grp_pontuacao.fator" e troca o nome', async () => {
    const line = 'grp_pontuacao.fatr = 1.25 => pontos = 16.50';
    const problem = unknownInput('grp_pontuacao.fatr', 0, 'grp_pontuacao.fator');
    simulateLineAnalysis((sent) => ({ problems: sent === line ? [problem] : [], names: COMPONENT_NAMES }));
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<Controlled initial={line} />);
    await waitFor(() => expect(fake.state.editors).toHaveLength(1));
    await waitFor(() => expect(fake.markers()).toHaveLength(1));

    const editor = fake.editor();
    const actions = fake.state.codeActionProviders[0]!.provideCodeActions(editor.model, fake.markers()[0]!, { markers: fake.markers() }).actions;
    expect(actions.map((action) => action.title)).toEqual(['Usar grp_pontuacao.fator']);

    await user.click(screen.getByRole('button', { name: 'Usar grp_pontuacao.fator' }));
    expect(screen.getByRole('status', { name: 'Valor da linha' })).toHaveTextContent('grp_pontuacao.fator = 1.25 => pontos = 16.50');
  });
});
