import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exampleDraft, renderPanel, simulateApi } from './properties.test-support';

vi.mock('../../formula', () => ({ FormulaEditor: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The draft of a workflow função: the same inputs and output, `kind: 'function'` (E12-24). */
function functionDraft() {
  const draft = exampleDraft();
  draft.definition.kind = 'function';
  return draft;
}

describe('Propriedades de um workflow função: títulos e notas', () => {
  it('as entradas se chamam "Entradas do componente", com o mesmo editor de entradas', () => {
    simulateApi();
    renderPanel({ draft: functionDraft(), item: { type: 'inputs' } });

    expect(screen.getByRole('heading', { name: 'Entradas do componente' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Entradas' })).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Entradas declaradas' });
    expect(within(list).getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^Incluir entrada/ })).toBeInTheDocument();
  });

  it('a saída se chama "Saídas do componente", com a nota "Só saída linear."', () => {
    simulateApi();
    renderPanel({ draft: functionDraft(), item: { type: 'output' } });

    expect(screen.getByRole('heading', { name: 'Saídas do componente' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Saída' })).not.toBeInTheDocument();
    expect(screen.getByText('Só saída linear.')).toBeInTheDocument();
  });

  it('sem campos, o texto do vazio fala do componente', () => {
    simulateApi();
    const draft = functionDraft();
    draft.definition.root.inputs = [];
    draft.definition.root.output.fields = [];
    renderPanel({ draft, item: { type: 'inputs' } });
    expect(screen.getByText('Declare os valores que o componente recebe de quem o usa.')).toBeInTheDocument();
    cleanup();

    renderPanel({ draft, item: { type: 'output' } });
    expect(screen.getByText('Escolha as variáveis que o componente entrega.')).toBeInTheDocument();
  });

  it('um workflow de lote fica como era: "Entradas", "Saída" e sem a nota', () => {
    simulateApi();
    renderPanel({ item: { type: 'inputs' } });
    expect(screen.getByRole('heading', { name: 'Entradas' })).toBeInTheDocument();
    cleanup();

    renderPanel({ item: { type: 'output' } });
    expect(screen.getByRole('heading', { name: 'Saída' })).toBeInTheDocument();
    expect(screen.queryByText('Só saída linear.')).not.toBeInTheDocument();
  });

  it('o painel do workflow da função não tem a seção de parâmetros, e o do lote tem', () => {
    simulateApi();
    renderPanel({ draft: functionDraft() });
    expect(screen.getByRole('heading', { name: 'Workflow' })).toBeInTheDocument();
    expect(screen.queryByText('Parâmetros')).not.toBeInTheDocument();
    expect(screen.queryByText('Execução')).not.toBeInTheDocument();
    expect(screen.queryByText('Registros')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adicionar parâmetro' })).not.toBeInTheDocument();
    cleanup();

    renderPanel();
    expect(screen.getByText('Parâmetros')).toBeInTheDocument();
    expect(screen.getByText('Execução')).toBeInTheDocument();
    expect(screen.getByText('Registros')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar parâmetro' })).toBeInTheDocument();
  });
});
