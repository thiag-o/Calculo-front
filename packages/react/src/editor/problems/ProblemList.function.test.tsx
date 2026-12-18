import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { exampleDraft, problem, renderPanel, simulateApi } from '../properties/properties.test-support';
import { ProblemList } from './ProblemList';

vi.mock('../../formula', () => ({ FormulaEditor: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Code = Schemas['ProblemCode'];

/** The instance of a component (E12-2): the problems of its codes come with its `node_id`. */
const INSTANCE: Extract<Schemas['WorkflowDefinition']['root']['nodes'][number], { type: 'component' }> = {
  id: 'pontuacao',
  type: 'component',
  name: 'Pontuação da campanha',
  description: null,
  position: { x: 0, y: 0 },
  collapsed: true,
  ref: { workflow_id: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a', version: 1 },
  inputs: [{ name: 'categoria', variable: 'categoria' }],
  outputs: [{ field: 'pontos', name: 'pontos' }],
};

/** Each code of the instance, with the text the API gives it (Contratos, `ProblemCode`). */
const INSTANCE_PROBLEMS: readonly (readonly [Code, string])[] = [
  ['unknown_component', 'O workflow função 9d8c7b6a não existe mais.'],
  ['component_not_function', 'Pontuação é um workflow de lote e não pode ser usado como componente.'],
  ['component_without_version', 'Publique o componente Pontuação e escolha a versão.'],
  ['component_version_unavailable', 'A versão 3 de Pontuação não foi publicada.'],
  ['component_input_missing', 'A entrada quantidade de Pontuação não tem ligação.'],
  ['component_input_unknown', 'Pontuação não tem a entrada desconto.'],
  ['component_input_type_mismatch', 'A entrada uf de Pontuação é texto; quantidade é inteiro.'],
  ['component_input_cardinality', 'A entrada itens de Pontuação é uma lista; valor_item é linear.'],
  ['component_input_fields', 'Falta o campo taxa na lista que alimenta itens.'],
  ['component_output_unknown', 'Pontuação não tem a saída bonus.'],
  ['component_output_empty', 'A instância precisa usar ao menos uma saída.'],
  ['component_cycle', 'Ciclo entre workflows: Pontuação → Bônus → Pontuação.'],
  ['component_too_deep', 'Grupos e componentes aninhados passam de 5 níveis.'],
  ['too_many_components', 'O workflow passa de 20 componentes.'],
];

/** A group of the Problems tab, by the name in its title (the properties panel has its own headings). */
function groupOf(name: RegExp): HTMLElement {
  return within(screen.getByRole('list', { name: 'Problemas por bloco' })).getByRole('heading', { name }).closest('li')!;
}

function functionDraft(problems: Schemas['WorkflowProblem'][]) {
  const draft = exampleDraft({ problems });
  draft.definition.kind = 'function';
  draft.definition.root.nodes = [...draft.definition.root.nodes, INSTANCE];
  return draft;
}

describe('aba Problemas: códigos do workflow função e da instância', () => {
  it.each(INSTANCE_PROBLEMS)('%s aparece no grupo do componente, com o texto da API', (code, message) => {
    simulateApi();
    renderPanel({ draft: functionDraft([problem(code, message, 'root.nodes[3]', 'pontuacao')]), extra: <ProblemList /> });

    const group = groupOf(/Pontuação da campanha/);
    expect(within(group).getByText('Componente')).toBeInTheDocument();
    expect(within(group).getByText('1 problema')).toBeInTheDocument();
    expect(within(group).getByText(code)).toBeInTheDocument();
    expect(within(group).getByText(message)).toBeInTheDocument();
  });

  it('batch_source_in_function cai no grupo do workflow', () => {
    simulateApi();
    const message = 'Um workflow função não tem fonte de registros.';
    renderPanel({ draft: functionDraft([problem('batch_source_in_function', message, 'root.batch_source')]), extra: <ProblemList /> });

    const group = groupOf(/^Workflow/);
    expect(within(group).getByText('batch_source_in_function')).toBeInTheDocument();
    expect(within(group).getByText(message)).toBeInTheDocument();
  });

  it('parameter_in_function cai no grupo do parâmetro', () => {
    simulateApi();
    const draft = functionDraft([
      problem('parameter_in_function', 'Um workflow função não tem parâmetros. Receba o valor por uma entrada.', 'parameters[0]'),
    ]);
    draft.definition.parameters = [{ name: 'periodo', type: 'date', required: false, default: null, allowed_values: null } as never];
    renderPanel({ draft, extra: <ProblemList /> });

    const group = groupOf(/Parâmetro periodo/);
    expect(within(group).getByText('parameter_in_function')).toBeInTheDocument();
    expect(within(group).getByText('Um workflow função não tem parâmetros. Receba o valor por uma entrada.')).toBeInTheDocument();
  });

  it.each([
    ['filter_in_function', 'O modo Filtro não existe num workflow função.'],
    ['state_in_function', 'Um workflow função não tem bloco de Estado.'],
  ] as const)('%s cai no bloco que o causa', (code, message) => {
    simulateApi();
    renderPanel({ draft: functionDraft([problem(code, message, 'root.nodes[2]', 'calc_pontos')]), extra: <ProblemList /> });

    const group = groupOf(/Pontos/);
    expect(within(group).getByText(code)).toBeInTheDocument();
    expect(within(group).getByText(message)).toBeInTheDocument();
  });

  it('function_without_output cai nas "Saídas do componente"', () => {
    simulateApi();
    const message = 'A função precisa entregar ao menos uma saída.';
    renderPanel({ draft: functionDraft([problem('function_without_output', message, 'root.output')]), extra: <ProblemList /> });

    const group = groupOf(/Saídas do componente/);
    expect(within(group).getByText('function_without_output')).toBeInTheDocument();
    expect(within(group).getByText(message)).toBeInTheDocument();
  });

  it('num workflow de lote, a saída segue "Saída" e as entradas "Entradas"', () => {
    simulateApi();
    const draft = exampleDraft({
      problems: [problem('duplicate_name', 'Nome repetido.', 'root.output.fields[0].name'), problem('duplicate_name', 'Nome repetido.', 'root.inputs[0].name')],
    });
    renderPanel({ draft, extra: <ProblemList /> });

    expect(groupOf(/^Saída/)).toBeInTheDocument();
    expect(groupOf(/^Entradas/)).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Problemas por bloco' })).queryByRole('heading', { name: /do componente/ })).not.toBeInTheDocument();
  });
});
