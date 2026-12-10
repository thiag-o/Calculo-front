import { describe, expect, it } from 'vitest';
import { breadcrumbFor, crumbIds, middleCut, type CrumbContext } from './breadcrumbPath';

const WORKFLOW = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d01';
const STATE = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

function context(screens: string[], names: Partial<{ workflow: string; state: string }> = {}): CrumbContext {
  const labels: Record<string, string> = {
    home: 'Início',
    catalog: 'Catálogo',
    workflows: 'Workflows',
    executions: 'Execuções',
    states: 'Estados',
    reviews: 'Revisões',
    audit: 'Auditoria',
    users: 'Usuários',
  };
  return {
    screenLabels: new Map(screens.map((id) => [id, labels[id] ?? id])),
    workflowName: (id) => (id === WORKFLOW ? names.workflow : undefined),
    execution: () => undefined,
    stateName: (id) => (id === STATE ? names.state : undefined),
  };
}

const ALL = ['home', 'catalog', 'workflows', 'executions', 'states', 'reviews', 'audit', 'users'];

describe('caminho de cada rota', () => {
  it('as páginas de um workflow ficam sob Workflows e o nome dele', () => {
    const named = context(ALL, { workflow: 'Campanha de referência — versões' });
    expect(breadcrumbFor(`/workflows/${WORKFLOW}/versions/2`, named)).toEqual([
      { label: 'Workflows', path: '/workflows' },
      { label: 'Campanha de referência — versões', path: `/workflows/${WORKFLOW}` },
      { label: 'Versões', path: `/workflows/${WORKFLOW}/versions` },
      { label: 'v2' },
    ]);
    expect(breadcrumbFor(`/workflows/${WORKFLOW}/executions/schedules`, named).map((crumb) => crumb.label)).toEqual([
      'Workflows',
      'Campanha de referência — versões',
      'Execuções',
      'Agendamentos',
    ]);
    expect(breadcrumbFor(`/workflows/${WORKFLOW}`, named)).toEqual([
      { label: 'Workflows', path: '/workflows' },
      { label: 'Campanha de referência — versões' },
    ]);
  });

  it('um nome que a tela ainda não leu mostra o tipo da coisa', () => {
    expect(breadcrumbFor(`/workflows/${WORKFLOW}/tests`, context(ALL)).map((crumb) => crumb.label)).toEqual([
      'Workflows',
      'Workflow',
      'Testes',
    ]);
    expect(breadcrumbFor(`/states/${STATE}/cascades/9`, context(ALL))).toEqual([
      { label: 'Estados', path: '/states' },
      { label: 'Estado', path: `/states/${STATE}` },
      { label: 'Simulação de cascata' },
    ]);
  });

  it('as abas do Catálogo, da Auditoria e as áreas da Administração', () => {
    expect(breadcrumbFor('/catalog/datasets', context(ALL))).toEqual([{ label: 'Catálogo', path: '/catalog' }, { label: 'Datasets' }]);
    expect(breadcrumbFor('/catalog/datasets/abc', context(ALL)).map((crumb) => crumb.label)).toEqual(['Catálogo', 'Datasets', 'Dataset']);
    expect(breadcrumbFor('/audit/configuration', context(ALL))).toEqual([{ label: 'Auditoria', path: '/audit' }, { label: 'Configuração' }]);
    expect(breadcrumbFor('/admin/users', context(ALL))).toEqual([{ label: 'Administração', path: '/admin' }, { label: 'Usuários' }]);
    expect(breadcrumbFor('/reviews', context(ALL))).toEqual([{ label: 'Revisões' }]);
  });

  it('o estado aberto mostra o nome lido pela tela', () => {
    expect(breadcrumbFor(`/states/${STATE}`, context(ALL, { state: 'Saldo de pontos' }))).toEqual([
      { label: 'Estados', path: '/states' },
      { label: 'Saldo de pontos' },
    ]);
  });

  it('as ids de onde o caminho lê os nomes', () => {
    expect(crumbIds(`/workflows/${WORKFLOW}/versions`)).toEqual({ workflowId: WORKFLOW });
    expect(crumbIds('/executions/schedules')).toEqual({});
    expect(crumbIds('/executions/e1')).toEqual({ executionId: 'e1' });
    expect(crumbIds(`/states/${STATE}`)).toEqual({ stateId: STATE });
    expect(crumbIds('/home')).toEqual({});
  });
});

describe('corte no meio', () => {
  const four = [{ label: 'A', path: '/a' }, { label: 'B', path: '/b' }, { label: 'C', path: '/c' }, { label: 'D' }];

  it('com espaço, mostra todos os níveis', () => {
    expect(middleCut(four, false)).toEqual({ head: four, hidden: [], tail: [] });
  });

  it('estreito, deixa o primeiro e os dois últimos, e esconde o meio', () => {
    expect(middleCut(four, true)).toEqual({ head: [four[0]], hidden: [four[1]], tail: [four[2], four[3]] });
  });

  it('estreito com três níveis ou menos, não corta', () => {
    expect(middleCut(four.slice(1), true).hidden).toEqual([]);
  });
});
