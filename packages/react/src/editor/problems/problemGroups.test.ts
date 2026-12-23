import { describe, expect, it } from 'vitest';
import type { WorkflowProblem } from '../draft';
import { DRAFT, TYPE_MISMATCH } from '../draft/editor.test-support';
import { countProblems, groupProblems, problemCountText, problemItem } from './problemGroups';

const definition = DRAFT.definition;
const at = (path: string | null, nodeId: string | null = null): WorkflowProblem => ({
  code: 'syntax_error',
  message: 'Fórmula incompleta.',
  path,
  node_id: nodeId,
  start: null,
  end: null,
  suggestion: null,
});

describe('Problemas: dono de cada problema', () => {
  it('é o bloco do node_id, ou o do root.nodes[i] do caminho, ou as entradas, a saída e o workflow', () => {
    expect(problemItem(TYPE_MISMATCH, definition)).toEqual({ type: 'node', id: 'calc_pontos' });
    expect(problemItem(at('root.nodes[0].rules[2].then[0]'), definition)).toEqual({ type: 'node', id: 'td_elegibilidade' });
    expect(problemItem(at('root.inputs[1].name'), definition)).toEqual({ type: 'inputs' });
    expect(problemItem(at('root.output.fields[0].variable'), definition)).toEqual({ type: 'output' });
    expect(problemItem(at('settings.rounding.scale'), definition)).toEqual({ type: 'workflow' });
    expect(problemItem(at(null), definition)).toEqual({ type: 'workflow' });
    // A path to a block that is no longer there belongs to the workflow.
    expect(problemItem(at('root.nodes[9].expression'), definition)).toEqual({ type: 'workflow' });
  });
});

describe('Problemas: grupos e contagem', () => {
  const problems = [at('root.inputs[0].name'), TYPE_MISMATCH, at('root.nodes[1].output.type'), at('root.nodes[0].conditions[0].expression')];

  it('agrupa por bloco na ordem em que vêm, com o nome e o tipo do bloco', () => {
    const groups = groupProblems(problems, definition);
    expect(groups.map((group) => [group.key, group.kind, group.title, group.problems.length])).toEqual([
      ['inputs', 'inputs', 'Entradas', 1],
      ['node:calc_pontos', 'calculation', 'Pontos', 2],
      ['node:td_elegibilidade', 'decision_table', 'Elegibilidade', 1],
    ]);
  });

  it('conta por bloco, para o canvas e as camadas', () => {
    const counts = countProblems([...problems, at('root.output.fields[0].name'), at('settings.error_policy')], definition);
    expect(counts.total).toBe(6);
    expect(Object.fromEntries(counts.byNode)).toEqual({ calc_pontos: 2, td_elegibilidade: 1 });
    expect([counts.inputs, counts.output, counts.workflow]).toEqual([1, 1, 1]);
  });

  it('escreve a quantidade no singular e no plural', () => {
    expect(problemCountText(1)).toBe('1 problema');
    expect(problemCountText(2)).toBe('2 problemas');
    expect(problemCountText(1200)).toBe('1.200 problemas');
  });
});

describe('Problemas: achados numa definição que já mudou', () => {
  it('o bloco sai da definição analisada, e o nome, da atual', () => {
    // Analyzed with the blocks in the other order, and "Pontos" renamed since then.
    const [table, calculation] = definition.root.nodes;
    const analyzed = { ...definition, root: { ...definition.root, nodes: [calculation!, table!] } };
    const current = {
      ...definition,
      root: {
        ...definition.root,
        nodes: definition.root.nodes.map((node) => (node.id === 'calc_pontos' ? { ...node, name: 'Pontos novos' } : node)),
      },
    };
    const problems = [at('root.nodes[0].expression')];

    expect(problemItem(problems[0]!, analyzed)).toEqual({ type: 'node', id: 'calc_pontos' });
    const [group] = groupProblems(problems, analyzed, current);
    expect(group).toMatchObject({ item: { type: 'node', id: 'calc_pontos' }, kind: 'calculation', title: 'Pontos novos' });
    expect(countProblems(problems, analyzed).byNode.get('calc_pontos')).toBe(1);
  });
});

describe('Problemas: blocos dentro de grupos e fonte do lote', () => {
  const [table, calculation] = definition.root.nodes;
  const inner = { ...calculation!, id: 'calc_dentro' };
  const group = (id: string, nodes: typeof definition.root.nodes): (typeof definition.root.nodes)[number] => ({
    id,
    type: 'group',
    name: id,
    description: null,
    position: { x: 0, y: 0 },
    collapsed: false,
    nodes,
    outputs: [],
  });
  const grouped = {
    ...definition,
    root: { ...definition.root, nodes: [table!, group('grupo_a', [table!, group('grupo_b', [inner])])] },
  };

  it('um problema sem node_id cai no bloco de dentro do grupo, em qualquer nível, não no grupo', () => {
    expect(problemItem(at('root.nodes[1].nodes[0].conditions[0].expression'), grouped)).toEqual({ type: 'node', id: 'td_elegibilidade' });
    expect(problemItem(at('root.nodes[1].nodes[1].nodes[0].expression'), grouped)).toEqual({ type: 'node', id: 'calc_dentro' });
    expect(problemItem(at('root.nodes[1].nodes[1]'), grouped)).toEqual({ type: 'node', id: 'grupo_b' });
    expect(problemItem(at('root.nodes[1].nodes[5].expression'), grouped)).toEqual({ type: 'workflow' });
    expect(problemItem(at('root.nodes[0].nodes[0].expression'), grouped)).toEqual({ type: 'workflow' });
  });

  it('o nome e o tipo do bloco de dentro do grupo saem da definição', () => {
    const [found] = groupProblems([at('root.nodes[1].nodes[1].nodes[0].expression')], grouped);
    expect(found).toMatchObject({ key: 'node:calc_dentro', kind: 'calculation', title: 'Pontos' });
    const [tableGroup] = groupProblems([at('root.nodes[1].nodes[0].rules[0]')], grouped);
    expect(tableGroup).toMatchObject({ kind: 'decision_table', title: 'Elegibilidade' });
  });

  it('o problema da fonte do lote sem path cai no item das entradas, quando a definição tem fonte do lote', () => {
    const withSource = {
      ...definition,
      root: {
        ...definition.root,
        batch_source: { dataset_id: '3c9d1e2f-7a8b-4c5d-9e0f-1a2b3c4d5e6f', key: [], filters: [], order_by: [], outputs: [] },
      },
    };
    const problem = (code: WorkflowProblem['code'], path: string | null): WorkflowProblem => ({ ...at(path), code });
    expect(problemItem(problem('missing_batch_source_key', null), withSource)).toEqual({ type: 'inputs' });
    expect(problemItem(problem('missing_order_by', null), withSource)).toEqual({ type: 'inputs' });
    expect(problemItem(problem('unknown_variable', 'root.batch_source.filters[0].variable'), withSource)).toEqual({ type: 'inputs' });
    // Without a batch source in the definition, it stays with the workflow.
    expect(problemItem(problem('missing_batch_source_key', null), definition)).toEqual({ type: 'workflow' });
    // A block problem of the same code keeps its block.
    expect(problemItem({ ...problem('missing_order_by', null), node_id: 'calc_pontos' }, withSource)).toEqual({ type: 'node', id: 'calc_pontos' });
  });
});

describe('Problemas: parâmetros de execução', () => {
  const parameter = (name: string) => ({
    name,
    type: 'text' as const,
    required: false,
    list: false,
    scale: null,
    default: null,
    allowed_values: null,
    description: null,
  });
  const withParameters = { ...definition, parameters: [parameter('periodo'), parameter('categorias')] };
  const coded = (code: WorkflowProblem['code'], path: string): WorkflowProblem => ({ ...at(path), code });

  it('o problema com path parameters[i] cai no item do parâmetro, no painel do workflow', () => {
    const problems = [
      coded('invalid_parameter_default', 'parameters[0].default'),
      coded('invalid_allowed_value', 'parameters[1].allowed_values[1]'),
      coded('invalid_parameter_default', 'parameters[1].default.value[0]'),
      at('settings.error_limit_percent'),
    ];
    const groups = groupProblems(problems, withParameters);
    expect(groups.map((group) => [group.key, group.title, group.problems.length])).toEqual([
      ['parameter:0', 'Parâmetro periodo', 1],
      ['parameter:1', 'Parâmetro categorias', 2],
      ['workflow', 'Workflow', 1],
    ]);
    // The selection is the workflow panel, which focuses the field of the path.
    expect(groups.every((group) => group.item.type === 'workflow')).toBe(true);
    expect(countProblems(problems, withParameters).workflow).toBe(4);
  });

  it('um índice que não é de parâmetro nenhum fica no grupo do workflow', () => {
    const groups = groupProblems([at('parameters[5].name'), at('parameters')], withParameters);
    expect(groups.map((group) => group.key)).toEqual(['workflow']);
  });
});

describe('Problemas: dependências de outros workflows (épico 13)', () => {
  const declared = (alias: string) => ({ alias, workflow_id: '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', version: 1, parameters: [] });
  const withDependencies = { ...definition, dependencies: [declared('campanha'), declared('frete')] };
  const coded = (code: WorkflowProblem['code'], path: string | null, nodeId: string | null = null): WorkflowProblem => ({
    ...at(path, nodeId),
    code,
    message: `Texto da API de ${code}.`,
  });

  it('o problema com path dependencies[n] cai no item da dependência, no painel do workflow, um grupo por dependência', () => {
    const problems = [
      coded('dependency_version_missing', 'dependencies[0].version'),
      coded('dependency_parameter_missing', 'dependencies[1].parameters'),
      coded('dependency_parameter_type_mismatch', 'dependencies[1].parameters[0].value'),
      at('settings.error_limit_percent'),
    ];
    const groups = groupProblems(problems, withDependencies);

    expect(groups.map((group) => [group.key, group.title, group.problems.length])).toEqual([
      ['dependency:0', 'Dependência campanha', 1],
      ['dependency:1', 'Dependência frete', 2],
      ['workflow', 'Workflow', 1],
    ]);
    expect(groups.every((group) => group.item.type === 'workflow')).toBe(true);
    expect(countProblems(problems, withDependencies).workflow).toBe(4);
  });

  it('ciclo, profundidade e total aparecem uma vez só na lista, no grupo da dependência', () => {
    const problems = [
      coded('dependency_cycle', 'dependencies[0]'),
      coded('dependency_depth_exceeded', 'dependencies[0].version'),
      coded('dependency_total_exceeded', 'dependencies[1]'),
    ];
    const groups = groupProblems(problems, withDependencies);

    expect(groups.map((group) => [group.key, group.problems.map((problem) => problem.code)])).toEqual([
      ['dependency:0', ['dependency_cycle', 'dependency_depth_exceeded']],
      ['dependency:1', ['dependency_total_exceeded']],
    ]);
  });

  it('um índice que não é de dependência nenhuma, e o problema sem path, ficam no grupo do workflow', () => {
    const groups = groupProblems([coded('dependency_in_function', null), at('dependencies[7].alias')], withDependencies);
    expect(groups.map((group) => group.key)).toEqual(['workflow']);
  });

  it('o problema da fonte (dependency_links_missing, unknown_dependency) leva ao bloco, e o de dentro de um grupo também', () => {
    const [table, calculation] = definition.root.nodes;
    const inner = { ...table!, id: 'itens' };
    const grouped = {
      ...withDependencies,
      root: {
        ...definition.root,
        nodes: [calculation!, { id: 'grp', type: 'group', name: 'Grupo', description: null, position: { x: 0, y: 0 }, collapsed: false, nodes: [inner], outputs: [] } as (typeof definition.root.nodes)[number]],
      },
    };

    expect(problemItem(coded('dependency_links_missing', 'root.nodes[1].nodes[0].links', 'itens'), grouped)).toEqual({ type: 'node', id: 'itens' });
    // Without the id, the path still finds the block, at any depth.
    expect(problemItem(coded('dependency_links_missing', 'root.nodes[1].nodes[0].links'), grouped)).toEqual({ type: 'node', id: 'itens' });
    expect(problemItem(coded('unknown_dependency', 'root.nodes[0].dependency', 'calc_pontos'), grouped)).toEqual({ type: 'node', id: 'calc_pontos' });
    const [group] = groupProblems([coded('dependency_links_missing', 'root.nodes[1].nodes[0].links', 'itens')], grouped);
    expect(group).toMatchObject({ key: 'node:itens', title: 'Elegibilidade' });
  });
});
