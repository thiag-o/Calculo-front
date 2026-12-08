import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { workflowVersionListKey } from '../queries';
import { WorkflowVersions } from './WorkflowVersions';
import {
  AUDITOR,
  BASE,
  CONFIGURATOR,
  NOW,
  PUBLISHED_WORKFLOW,
  V1_SUPERSEDED,
  V2_PUBLISHED,
  VERSION_LIST,
  WORKFLOW_ID,
  json,
  problem,
  renderScreen,
  simulateApi,
  versionRoute,
} from './versions.test-support';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const DESCRIPTION_V2: Schemas['Description'] = {
  target: { kind: 'version', revision: 31, version: 2 },
  workflow: { id: WORKFLOW_ID, name: PUBLISHED_WORKFLOW.name },
  objective: 'Pontos da campanha de fevereiro por item vendido.',
  sections: [],
};

function setup(permissions: readonly string[] = CONFIGURATOR, list: Schemas['WorkflowVersionList'] = VERSION_LIST) {
  const api = simulateApi(permissions);
  api.respond(`GET ${BASE}`, json(PUBLISHED_WORKFLOW));
  api.respond(`GET ${BASE}/versions`, json(list));
  api.respond(`GET ${versionRoute(2, '/description')}`, json(DESCRIPTION_V2));
  const props = {
    onOpenVersion: vi.fn(),
    onBack: vi.fn(),
    onOpenEditor: vi.fn(),
    onOpenDescription: vi.fn(),
    onOpenAudit: vi.fn(),
  };
  const view = renderScreen(<WorkflowVersions workflowId={WORKFLOW_ID} {...props} />);
  return { api, props, ...view };
}

async function rows() {
  const list = await screen.findByRole('region', { name: 'Todas as versões' });
  return within(await within(list).findByRole('list')).getAllByRole('button');
}

describe('Versões: a lista', () => {
  it('mostra a v4 "Em revisão", a v3 "Devolvida", a v2 "Publicada" e a v1 "Substituída", da mais nova para a mais velha', async () => {
    setup();
    const [v4, v3, v2, v1] = await rows();
    expect(v4).toHaveTextContent('v4');
    expect(v4).toHaveTextContent('Em revisão');
    expect(v3).toHaveTextContent('v3');
    expect(v3).toHaveTextContent('Devolvida');
    expect(v2).toHaveTextContent('v2');
    expect(v2).toHaveTextContent('Publicada');
    expect(v1).toHaveTextContent('v1');
    expect(v1).toHaveTextContent('Substituída');
  });

  it('cada linha diz a mensagem, quem enviou e quando, e o resumo dos testes', async () => {
    setup();
    const [v4, , v2] = await rows();
    expect(v2).toHaveTextContent('Ajusta multiplicador de PE para 1,25');
    expect(v2).toHaveTextContent('Carla Dias · ontem');
    expect(v2).toHaveTextContent('5 de 5 testes passando');
    expect(v4).toHaveTextContent('4 de 5 testes passando');
    expect(v4).toHaveTextContent('Carla Dias · há 30 min');
  });

  it('a linha abre a tela da versão, também pelo teclado', async () => {
    const { props, user } = setup();
    const [, , v2, v1] = await rows();
    await user.click(v2!);
    expect(props.onOpenVersion).toHaveBeenCalledWith(2);
    v1!.focus();
    await user.keyboard('{Enter}');
    expect(props.onOpenVersion).toHaveBeenLastCalledWith(1);
  });

  it('no topo, a versão publicada em resumo, com o objetivo da descrição e "Ver descrição"', async () => {
    const { props, user } = setup();
    const published = await screen.findByRole('region', { name: 'Versão em produção' });
    expect(within(published).getByText('v2')).toBeInTheDocument();
    expect(within(published).getByText('Ajusta multiplicador de PE para 1,25')).toBeInTheDocument();
    expect(within(published).getByText(/^publicada por Bruno Lima/)).toBeInTheDocument();
    expect(await within(published).findByText('Pontos da campanha de fevereiro por item vendido.')).toBeInTheDocument();
    await user.click(within(published).getByRole('button', { name: 'Ver descrição' }));
    expect(props.onOpenDescription).toHaveBeenCalled();
  });

  it('sem versão publicada, não há resumo no topo', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(`GET ${BASE}`, json({ ...PUBLISHED_WORKFLOW, published_version: null }));
    api.respond(`GET ${BASE}/versions`, json({ items: [{ ...V2_PUBLISHED, status: 'in_review' }], next_cursor: null }));
    renderScreen(<WorkflowVersions workflowId={WORKFLOW_ID} onOpenVersion={vi.fn()} onBack={vi.fn()} onOpenEditor={vi.fn()} />);
    await rows();
    expect(screen.queryByRole('region', { name: 'Versão em produção' })).not.toBeInTheDocument();
  });

  it('vazia, diz "Nenhuma versão ainda" e oferece Abrir editor', async () => {
    const { props, user } = setup(CONFIGURATOR, { items: [], next_cursor: null });
    expect(await screen.findByText('Nenhuma versão ainda')).toBeInTheDocument();
    expect(screen.getByText('Envie o rascunho para revisão no editor.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir editor' }));
    expect(props.onOpenEditor).toHaveBeenCalled();
  });

  it('mostra o carregando e, no erro, "Tentar de novo"', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(`GET ${BASE}`, json(PUBLISHED_WORKFLOW));
    api.respond(`GET ${BASE}/versions`, problem(500, 'internal_error'), json(VERSION_LIST));
    api.respond(`GET ${versionRoute(2, '/description')}`, json(DESCRIPTION_V2));
    const { user } = renderScreen(<WorkflowVersions workflowId={WORKFLOW_ID} onOpenVersion={vi.fn()} onBack={vi.fn()} onOpenEditor={vi.fn()} />);
    expect(screen.getByText('Carregando as versões')).toBeInTheDocument();
    expect(await screen.findByText('Não foi possível carregar as versões')).toBeInTheDocument();
    expect(screen.getByText('Texto do servidor para internal_error.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await rows()).toHaveLength(4);
  });

  it('"Carregar mais" pede a página seguinte pelo cursor', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(`GET ${BASE}`, json(PUBLISHED_WORKFLOW));
    api.respond(`GET ${versionRoute(2, '/description')}`, json(DESCRIPTION_V2));
    api.respond(
      `GET ${BASE}/versions`,
      json({ items: [V2_PUBLISHED], next_cursor: 'cursor-2' }),
      json({ items: [V1_SUPERSEDED], next_cursor: null }),
    );
    const { user } = renderScreen(<WorkflowVersions workflowId={WORKFLOW_ID} onOpenVersion={vi.fn()} onBack={vi.fn()} onOpenEditor={vi.fn()} />);
    expect(await rows()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByText('Versão inicial criada pelo prepare-local')).toBeInTheDocument();
    const calls = api.callsTo(`GET ${BASE}/versions`);
    expect(new URL(calls[1]!.url).searchParams.get('cursor')).toBe('cursor-2');
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('uma recarga que falha diz que não atualizou, e "Tentar de novo" recarrega a lista (não pagina)', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(`GET ${BASE}`, json(PUBLISHED_WORKFLOW));
    api.respond(`GET ${versionRoute(2, '/description')}`, json(DESCRIPTION_V2));
    api.respond(`GET ${BASE}/versions`, json({ items: [V2_PUBLISHED], next_cursor: 'cursor-2' }), problem(500, 'internal_error'), json({ items: [V2_PUBLISHED], next_cursor: 'cursor-2' }));
    const { user, queryClient } = renderScreen(<WorkflowVersions workflowId={WORKFLOW_ID} onOpenVersion={vi.fn()} onBack={vi.fn()} onOpenEditor={vi.fn()} />);
    expect(await rows()).toHaveLength(1);

    await queryClient.invalidateQueries({ queryKey: workflowVersionListKey(WORKFLOW_ID) });

    expect(await screen.findByText('Não foi possível atualizar as versões')).toBeInTheDocument();
    expect(screen.queryByText('Não foi possível carregar mais versões')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await vi.waitFor(() => expect(screen.queryByText('Não foi possível atualizar as versões')).not.toBeInTheDocument());
    expect(api.callsTo(`GET ${BASE}/versions`).map((call) => new URL(call.url).searchParams.get('cursor'))).toEqual([null, null, null]);
  });

  it('"Ver histórico na auditoria" só aparece com audit.view', async () => {
    const { props, user } = setup(AUDITOR);
    await rows();
    await user.click(screen.getByRole('button', { name: 'Ver histórico na auditoria' }));
    expect(props.onOpenAudit).toHaveBeenCalled();
    cleanup();
    setup(CONFIGURATOR);
    await rows();
    expect(screen.queryByRole('button', { name: 'Ver histórico na auditoria' })).not.toBeInTheDocument();
  });

  it('"Voltar para a visão geral" volta ao workflow', async () => {
    const { props, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Voltar para a visão geral' }));
    expect(props.onBack).toHaveBeenCalled();
  });
});
