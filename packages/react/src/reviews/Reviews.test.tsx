import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Reviews } from './Reviews';
import {
  ADMIN,
  APPROVER,
  AUDITOR,
  NOW,
  OTHER_WORKFLOW_ID,
  PUBLISHER,
  V1_PUBLISHED,
  V2_IN_REVIEW,
  V3_APPROVED,
  V4_RETURNED,
  WORKFLOW_ID,
  json,
  page,
  problem,
  renderScreen,
  simulateApi,
  type Version,
} from './reviews.test-support';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

interface Lists {
  inReview?: Version[];
  approved?: Version[];
  decided?: Version[];
}

function setup(permissions: readonly string[] = ADMIN, lists: Lists = {}) {
  const api = simulateApi(permissions);
  api.respond('in_review', json(page(lists.inReview ?? [V2_IN_REVIEW])));
  api.respond('approved', json(page(lists.approved ?? [V3_APPROVED])));
  api.respond('published+returned', json(page(lists.decided ?? [V4_RETURNED, V1_PUBLISHED])));
  const onOpenVersion = vi.fn();
  const view = renderScreen(<Reviews onOpenVersion={onOpenVersion} />);
  return { api, onOpenVersion, ...view };
}

async function section(name: string) {
  return screen.findByRole('region', { name });
}

describe('Revisões', () => {
  it('mostra as três seções com a v2 em revisão do exemplo', async () => {
    setup();
    const inReview = await section('Em revisão');
    expect(await within(inReview).findByText('Campanha de referência — versões')).toBeInTheDocument();
    expect(within(inReview).getByText('v2')).toBeInTheDocument();
    expect(within(inReview).getByText('Ajusta multiplicador de PE para 1,25')).toBeInTheDocument();
    expect(within(inReview).getByText('enviada por Carla Dias há 30 min')).toBeInTheDocument();
    expect(within(inReview).getByText('4 de 5 testes passando')).toBeInTheDocument();
    expect(within(inReview).getByText('Em revisão', { selector: 'span' })).toBeInTheDocument();

    const approved = await section('Aprovadas sem publicar');
    expect(await within(approved).findByText('Campanha de verão')).toBeInTheDocument();
    expect(within(approved).getByText('3 de 3 testes passando')).toBeInTheDocument();
    expect(within(approved).getByText('Aprovada')).toBeInTheDocument();

    const decided = await section('Decididas recentemente');
    expect(await within(decided).findByText('Atualiza o objetivo')).toBeInTheDocument();
    expect(within(decided).getByText('Devolvida')).toBeInTheDocument();
    expect(within(decided).getByText('Publicada')).toBeInTheDocument();
    expect(within(decided).getByText(/devolvida por Bruno Lima/)).toBeInTheDocument();
    expect(within(decided).getByText(/publicada por Bruno Lima/)).toBeInTheDocument();
    expect(within(decided).getByText('sem testes')).toBeInTheDocument();
  });

  it('pede cada seção à API pelos estados dela', async () => {
    const { api } = setup();
    await section('Decididas recentemente');
    await waitFor(() => expect(api.versionCalls()).toHaveLength(3));
    const statuses = api.versionCalls().map((request) => new URL(request.url).searchParams.getAll('status'));
    expect(statuses).toContainEqual(['in_review']);
    expect(statuses).toContainEqual(['approved']);
    expect(statuses).toContainEqual(['published', 'returned']);
  });

  it('oferece Revisar versão só com versions.approve', async () => {
    setup(APPROVER);
    const inReview = await section('Em revisão');
    expect(await within(inReview).findByRole('button', { name: /^Revisar versão/ })).toBeInTheDocument();
    const approved = await section('Aprovadas sem publicar');
    await within(approved).findByText('Campanha de verão');
    expect(within(approved).queryByRole('button', { name: /^Publicar versão/ })).not.toBeInTheDocument();
  });

  it('oferece Publicar versão só com versions.publish', async () => {
    setup(PUBLISHER);
    const approved = await section('Aprovadas sem publicar');
    expect(await within(approved).findByRole('button', { name: /^Publicar versão/ })).toBeInTheDocument();
    const inReview = await section('Em revisão');
    await within(inReview).findByText('Campanha de referência — versões');
    expect(within(inReview).queryByRole('button', { name: /^Revisar versão/ })).not.toBeInTheDocument();
  });

  it('não oferece ação ao Auditor, mas cada linha abre a versão', async () => {
    const { user, onOpenVersion } = setup(AUDITOR);
    const inReview = await section('Em revisão');
    await within(inReview).findByText('Campanha de referência — versões');
    expect(screen.queryByRole('button', { name: /^(Revisar|Publicar) versão/ })).not.toBeInTheDocument();
    await user.click(within(inReview).getByRole('button', { name: /^Campanha de referência — versões/ }));
    expect(onOpenVersion).toHaveBeenCalledWith(WORKFLOW_ID, 2);
  });

  it('abre a versão pela ação, com o workflow e o número', async () => {
    const { user, onOpenVersion } = setup();
    const approved = await section('Aprovadas sem publicar');
    await user.click(await within(approved).findByRole('button', { name: /^Publicar versão/ }));
    expect(onOpenVersion).toHaveBeenCalledWith(OTHER_WORKFLOW_ID, 3);
    const inReview = await section('Em revisão');
    await user.click(await within(inReview).findByRole('button', { name: /^Revisar versão/ }));
    expect(onOpenVersion).toHaveBeenLastCalledWith(WORKFLOW_ID, 2);
  });

  it('chega à ação e abre a versão só pelo teclado', async () => {
    const { user, onOpenVersion } = setup(APPROVER, { approved: [], decided: [] });
    const inReview = await section('Em revisão');
    const row = await within(inReview).findByRole('button', { name: /^Campanha de referência — versões/ });
    await user.tab();
    expect(row).toHaveFocus();
    await user.tab();
    const action = within(inReview).getByRole('button', { name: /^Revisar versão/ });
    expect(action).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onOpenVersion).toHaveBeenCalledWith(WORKFLOW_ID, 2);
    await user.tab({ shift: true });
    await user.keyboard(' ');
    expect(onOpenVersion).toHaveBeenCalledTimes(2);
  });

  it('mostra o vazio quando nada espera revisão, e as decididas continuam', async () => {
    setup(ADMIN, { inReview: [], approved: [] });
    expect(await screen.findByText('Nenhuma versão esperando revisão')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Em revisão' })).not.toBeInTheDocument();
    const decided = await section('Decididas recentemente');
    expect(await within(decided).findByText('Atualiza o objetivo')).toBeInTheDocument();
  });

  it('mostra o vazio de cada seção quando só uma está vazia', async () => {
    setup(ADMIN, { approved: [], decided: [] });
    const approved = await section('Aprovadas sem publicar');
    expect(await within(approved).findByText('Nenhuma versão aprovada esperando publicação.')).toBeInTheDocument();
    const decided = await section('Decididas recentemente');
    expect(await within(decided).findByText('Nenhuma versão publicada ou devolvida ainda.')).toBeInTheDocument();
  });

  it('mostra o carregamento enquanto a API não responde', async () => {
    const api = simulateApi();
    api.respond('in_review', () => new Promise<Response>(() => {}));
    renderScreen(<Reviews onOpenVersion={vi.fn()} />);
    expect(await screen.findByText('Carregando: em revisão')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Revisões' })).toBeInTheDocument();
  });

  it('mostra o erro da seção com Tentar de novo e lê de novo', async () => {
    const { api, user } = setup();
    api.respond('in_review', problem(500, 'internal_error'));
    cleanup();
    renderScreen(<Reviews onOpenVersion={vi.fn()} />);
    const inReview = await section('Em revisão');
    expect(await within(inReview).findByText('Não foi possível carregar: em revisão')).toBeInTheDocument();
    expect(within(inReview).getByText('Texto do servidor para internal_error.')).toBeInTheDocument();
    api.respond('in_review', json(page([V2_IN_REVIEW])));
    await user.click(within(inReview).getByRole('button', { name: 'Tentar de novo' }));
    expect(await within(inReview).findByText('Campanha de referência — versões')).toBeInTheDocument();
    expect(within(inReview).queryByText(/Não foi possível carregar/)).not.toBeInTheDocument();
  });

  it('explica a falta de permissão sem oferecer Tentar de novo', async () => {
    const api = simulateApi();
    api.respond('in_review', problem(403, 'no_permission'));
    renderScreen(<Reviews onOpenVersion={vi.fn()} />);
    const inReview = await section('Em revisão');
    expect(await within(inReview).findByText(/Você não tem permissão para ver as versões deste tenant/)).toBeInTheDocument();
    expect(within(inReview).queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('carrega mais versões em revisão pelo cursor, mas só as 20 últimas decididas', async () => {
    const api = simulateApi();
    const second: Version = { ...V2_IN_REVIEW, number: 5, message: 'Segunda página' };
    api.respond('in_review', (request) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      return json(cursor === 'p2' ? page([second]) : page([V2_IN_REVIEW], 'p2'));
    });
    api.respond('published+returned', json(page([V1_PUBLISHED], 'mais')));
    const { user } = renderScreen(<Reviews onOpenVersion={vi.fn()} />);
    const inReview = await section('Em revisão');
    await within(inReview).findByText('Ajusta multiplicador de PE para 1,25');
    await user.click(within(inReview).getByRole('button', { name: 'Carregar mais' }));
    expect(await within(inReview).findByText('Segunda página')).toBeInTheDocument();
    expect(within(inReview).queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
    const decided = await section('Decididas recentemente');
    await within(decided).findByText('Versão inicial');
    expect(within(decided).queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('mostra no máximo as 20 últimas decididas', async () => {
    const many = Array.from({ length: 25 }, (_, index) => ({ ...V4_RETURNED, number: 100 + index, message: `Devolvida ${index}` }));
    setup(ADMIN, { decided: many });
    const decided = await section('Decididas recentemente');
    await within(decided).findByText('Devolvida 0');
    expect(within(decided).getAllByRole('button')).toHaveLength(20);
  });
});
