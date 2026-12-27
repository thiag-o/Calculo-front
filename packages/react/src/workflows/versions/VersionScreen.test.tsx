import { cleanup, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Workflows, type WorkflowsLocation } from '../Workflows';
import { VersionScreen } from './VersionScreen';
import {
  APPROVER,
  AUDITOR,
  BASE,
  CONFIGURATOR,
  NOW,
  PUBLISHER,
  V1_PUBLISHED,
  V1_SUPERSEDED,
  DIFF_V2,
  V2_APPROVED,
  V2_IN_REVIEW,
  V2_PUBLISHED,
  V2_RETURNED,
  WORKFLOW_ID,
  WORKFLOW_V2_OPEN,
  json,
  problem,
  renderScreen,
  respondVersion,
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

function setup(permissions: readonly string[], version = V2_IN_REVIEW, renderUnitRun?: Parameters<typeof VersionScreen>[0]['renderUnitRun']) {
  const api = simulateApi(permissions);
  respondVersion(api, version);
  const onBack = vi.fn();
  const view = renderScreen(<VersionScreen workflowId={WORKFLOW_ID} number={version.number} onBack={onBack} renderUnitRun={renderUnitRun} />);
  return { api, onBack, ...view };
}

/** The API text of a 409 of the contract. */
function conflict(code: string, detail: string): Response {
  return new Response(JSON.stringify({ type: 'about:blank', title: 'Conflito', status: 409, detail, code }), {
    status: 409,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

/** The title of the loaded version (the loading one has the same title, without the details). */
async function title() {
  await screen.findByText('Enviada por');
  return screen.getByRole('heading', { level: 1, name: 'Versão 2' });
}

describe('Versão: o que a tela mostra', () => {
  it('mostra o título, o badge, a mensagem, quem enviou e a base', async () => {
    setup(APPROVER);
    const header = (await title()).closest('header')!;
    expect(within(header).getByText('Em revisão')).toBeInTheDocument();
    expect(within(header).getByText('Ajusta multiplicador de PE para 1,25')).toBeInTheDocument();
    expect(screen.getByText('Enviada por').nextSibling).toHaveTextContent(/^Carla Dias · ontem/);
    expect(screen.getByText('contra a v1')).toBeInTheDocument();
  });

  it('a devolvida mostra quem devolveu e o motivo', async () => {
    setup(APPROVER, V2_RETURNED);
    await title();
    expect(screen.getByText('Devolvida por').nextSibling).toHaveTextContent(/^Bruno Lima · ontem/);
    expect(screen.getByText('Motivo da devolução').nextSibling).toHaveTextContent('Falta o aceite do cliente.');
    expect(screen.queryByRole('button', { name: 'Aprovar' })).not.toBeInTheDocument();
  });

  it('a substituída diz por qual versão', async () => {
    setup(APPROVER, V1_SUPERSEDED);
    await screen.findByText('Enviada por');
    expect(screen.getByText('Substituída', { selector: 'dt' }).nextSibling).toHaveTextContent(/^pela v2 · ontem/);
    expect(screen.getByText('primeira versão, sem outra publicada')).toBeInTheDocument();
  });

  it('os testes vêm do resultado gravado na versão', async () => {
    const { api } = setup(APPROVER);
    const tests = await screen.findByRole('region', { name: 'Testes do workflow' });
    expect(await within(tests).findByText(/^2 passando/)).toBeInTheDocument();
    expect(api.callsTo(`GET ${versionRoute(2, '/test-results')}`)).toHaveLength(1);
    expect(within(tests).getByRole('button', { name: 'Rodar testes' })).toBeInTheDocument();
  });

  it('o que muda: o diff em texto e o teste do cliente em destaque, com a justificativa, quem e quando', async () => {
    setup(APPROVER);
    const changes = await screen.findByRole('region', { name: 'O que muda' });
    expect(await within(changes).findByText('Mudou')).toBeInTheDocument();
    const tests = within(changes).getByRole('region', { name: 'Testes que mudaram' });
    const [first, second] = within(tests).getAllByRole('listitem');
    // The client's with the expected output changed comes first, in highlight.
    expect(first).toHaveTextContent('PE com 2 unidades');
    expect(within(first!).getByText('Cliente')).toHaveClass('fc-badge-blue');
    expect(within(first!).getByText('saída esperada alterada')).toHaveClass('fc-badge-amber');
    expect(first).toHaveTextContent('Justificativa: Cliente aprovou o multiplicador de 1,25 para PE.');
    expect(first).toHaveTextContent('Bruno Lima · ontem');
    expect(first).toHaveClass('fc-version-test-change-highlighted');
    expect(second).toHaveTextContent('Categoria sem fator');
    expect(within(second!).getByText('Configurador')).toBeInTheDocument();
    expect(within(second!).getByText('Novo')).toHaveClass('fc-badge-gray');
    expect(second).not.toHaveClass('fc-version-test-change-highlighted');
  });

  it('a versão que não existe diz isso e volta para a lista', async () => {
    const api = simulateApi(APPROVER);
    api.respond(`GET ${versionRoute(9)}`, new Response(JSON.stringify({ type: 'about:blank', title: 'Não encontrado', status: 404, detail: 'Este workflow não tem essa versão.', code: 'version_not_found' }), { status: 404, headers: { 'Content-Type': 'application/problem+json' } }));
    const onBack = vi.fn();
    const { user } = renderScreen(<VersionScreen workflowId={WORKFLOW_ID} number={9} onBack={onBack} />);
    expect(await screen.findByText('Versão não encontrada')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Versão 9' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('alert').parentElement!).getByRole('button', { name: 'Voltar para versões' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('mostra o carregando e, no erro, "Tentar de novo"', async () => {
    const api = simulateApi(APPROVER);
    respondVersion(api, V2_IN_REVIEW);
    api.respond(`GET ${versionRoute(2)}`, problem(500, 'internal_error'), json(V2_IN_REVIEW));
    const { user } = renderScreen(<VersionScreen workflowId={WORKFLOW_ID} number={2} onBack={vi.fn()} />);
    expect(screen.getByText('Carregando a versão')).toBeInTheDocument();
    expect(await screen.findByText('Não foi possível abrir a versão')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Em revisão')).toBeInTheDocument();
  });
});

describe('Versão: as ações por permissão', () => {
  it('em revisão, Aprovar e Devolver só com versions.approve', async () => {
    setup(APPROVER);
    expect(await screen.findByRole('button', { name: 'Aprovar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Devolver' })).toBeInTheDocument();
    cleanup();
    setup(CONFIGURATOR);
    await title();
    expect(screen.queryByRole('button', { name: 'Aprovar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Devolver' })).not.toBeInTheDocument();
  });

  it('aprovada, Publicar versão só com versions.publish', async () => {
    setup(PUBLISHER, V2_APPROVED);
    expect(await screen.findByRole('button', { name: 'Publicar versão' })).toBeInTheDocument();
    cleanup();
    setup(APPROVER, V2_APPROVED);
    await title();
    expect(screen.queryByRole('button', { name: 'Publicar versão' })).not.toBeInTheDocument();
  });

  it('o Auditor não tem nenhuma ação: nem Aprovar, Devolver, Publicar versão ou Calcular', async () => {
    const renderUnitRun = vi.fn(() => <p>Calcular da versão</p>);
    setup(AUDITOR, V2_IN_REVIEW, renderUnitRun);
    await title();
    await screen.findByRole('region', { name: 'Testes do workflow' });
    for (const name of ['Aprovar', 'Devolver', 'Publicar versão']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('region', { name: 'Calcular' })).not.toBeInTheDocument();
    expect(renderUnitRun).not.toHaveBeenCalled();
    cleanup();
    setup(AUDITOR, V2_APPROVED, renderUnitRun);
    await title();
    expect(screen.queryByRole('button', { name: 'Publicar versão' })).not.toBeInTheDocument();
  });

  it('Calcular usa a render prop com a versão, com simulations.run ou workflows.edit', async () => {
    const renderUnitRun = vi.fn(({ version }: { workflowId: string; version: number }) => <p>{`Calcular na v${version}`}</p>);
    setup(APPROVER, V2_IN_REVIEW, renderUnitRun);
    const section = await screen.findByRole('region', { name: 'Calcular' });
    expect(within(section).getByText('Calcular na v2')).toBeInTheDocument();
    expect(renderUnitRun).toHaveBeenCalledWith({ workflowId: WORKFLOW_ID, version: 2 });
  });
});

describe('Versão: Aprovar', () => {
  it('fica desabilitado com "1 teste falhando nesta versão." quando a última rodada não passou', async () => {
    const failing = { ...V2_IN_REVIEW, test_run: { ...V2_IN_REVIEW.test_run, passed: 4, failed: 1 } };
    const { api, user } = setup(APPROVER, failing);
    const approve = await screen.findByRole('button', { name: 'Aprovar' });
    expect(approve).toHaveAttribute('aria-disabled', 'true');
    expect(approve).toHaveAccessibleDescription('1 teste falhando nesta versão.');
    expect(screen.getByText('1 teste falhando nesta versão.')).toBeVisible();
    await user.click(approve);
    expect(api.callsTo(`POST ${versionRoute(2, '/approval')}`)).toHaveLength(0);
  });

  it('aprova sem corpo, mostra "Aprovada" e lê de novo o resultado gravado dos testes', async () => {
    const { api, user } = setup(APPROVER);
    api.respond(`POST ${versionRoute(2, '/approval')}`, json(V2_APPROVED));
    api.respond(`GET ${versionRoute(2)}`, json(V2_IN_REVIEW), json(V2_APPROVED));
    await screen.findByText(/^2 passando/);
    await user.click(await screen.findByRole('button', { name: 'Aprovar' }));
    expect(await screen.findByText('A v2 foi aprovada.')).toBeInTheDocument();
    const header = (await title()).closest('header')!;
    expect(within(header).getByText('Aprovada')).toBeInTheDocument();
    const [call] = api.callsTo(`POST ${versionRoute(2, '/approval')}`);
    expect(await call!.text()).toBe('');
    expect(screen.queryByRole('button', { name: 'Aprovar' })).not.toBeInTheDocument();
    expect(screen.getByText('Aprovada por').nextSibling).toHaveTextContent(/^Bruno Lima/);
    await vi.waitFor(() => expect(api.callsTo(`GET ${versionRoute(2, '/test-results')}`).length).toBeGreaterThan(1));
    // The title gets the focus: the button that had it went away.
    expect(await title()).toHaveFocus();
  });

  it('o 409 test_cases_failing mostra o texto da API e recarrega a tela', async () => {
    const { api, user } = setup(APPROVER);
    api.respond(`POST ${versionRoute(2, '/approval')}`, conflict('test_cases_failing', 'Há testes que não passam nesta versão; ela continua em revisão.'));
    await user.click(await screen.findByRole('button', { name: 'Aprovar' }));
    expect(await screen.findByText('Há testes que não passam nesta versão; ela continua em revisão.')).toBeInTheDocument();
    expect(screen.getByText('Não foi possível aprovar a versão')).toBeInTheDocument();
    await vi.waitFor(() => expect(api.callsTo(`GET ${versionRoute(2)}`)).toHaveLength(2));
  });

  it('o 409 version_not_in_review mostra o texto da API, e a tela recarregada já não oferece Aprovar', async () => {
    const { api, user } = setup(APPROVER);
    api.respond(`POST ${versionRoute(2, '/approval')}`, conflict('version_not_in_review', 'Esta versão não está mais em revisão: ela já foi decidida.'));
    api.respond(`GET ${versionRoute(2)}`, json(V2_IN_REVIEW), json(V2_RETURNED));
    await user.click(await screen.findByRole('button', { name: 'Aprovar' }));
    expect(await screen.findByText('Esta versão não está mais em revisão: ela já foi decidida.')).toBeInTheDocument();
    expect(await screen.findByText('Motivo da devolução')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprovar' })).not.toBeInTheDocument();
  });
});

describe('Versão: Devolver', () => {
  it('o motivo é obrigatório, com o contador, e o envio é {reason}', async () => {
    const { api, user } = setup(APPROVER);
    api.respond(`POST ${versionRoute(2, '/return')}`, json(V2_RETURNED));
    api.respond(`GET ${versionRoute(2)}`, json(V2_IN_REVIEW), json(V2_RETURNED));
    await user.click(await screen.findByRole('button', { name: 'Devolver' }));
    const dialog = await screen.findByRole('dialog', { name: 'Devolver versão' });
    const send = within(dialog).getByRole('button', { name: 'Devolver' });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByText('Escreva o motivo da devolução')).toBeVisible();
    expect(within(dialog).getByText('0/500 caracteres')).toBeInTheDocument();
    await user.click(send);
    expect(api.callsTo(`POST ${versionRoute(2, '/return')}`)).toHaveLength(0);

    // Blank text does not count.
    await user.type(within(dialog).getByLabelText('Motivo'), '   ');
    expect(within(dialog).getByRole('button', { name: 'Devolver' })).toHaveAttribute('aria-disabled', 'true');
    await user.clear(within(dialog).getByLabelText('Motivo'));
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('  Falta o aceite do cliente.  ');
    expect(within(dialog).getByText('30/500 caracteres')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Devolver' }));

    expect(await screen.findByText('A v2 foi devolvida para quem enviou.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const [call] = api.callsTo(`POST ${versionRoute(2, '/return')}`);
    expect(await call!.json()).toEqual({ reason: 'Falta o aceite do cliente.' });
    expect(within((await title()).closest('header')!).getByText('Devolvida')).toBeInTheDocument();
  });

  it('o 409 version_not_in_review fica no modal com o texto da API, e a devolução fica desabilitada', async () => {
    const { api, user } = setup(APPROVER);
    api.respond(`POST ${versionRoute(2, '/return')}`, conflict('version_not_in_review', 'Esta versão não está mais em revisão: ela já foi decidida.'));
    await user.click(await screen.findByRole('button', { name: 'Devolver' }));
    const dialog = await screen.findByRole('dialog', { name: 'Devolver versão' });
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Falta o aceite do cliente.');
    await user.click(within(dialog).getByRole('button', { name: 'Devolver' }));
    expect(await within(dialog).findByText('Esta versão não está mais em revisão: ela já foi decidida.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Devolver' })).toHaveAccessibleDescription('Esta versão já foi decidida');
    await vi.waitFor(() => expect(api.callsTo(`GET ${versionRoute(2)}`)).toHaveLength(2));
  });

  it('Cancelar fecha sem devolver e devolve o foco ao botão', async () => {
    const { api, user } = setup(APPROVER);
    const open = await screen.findByRole('button', { name: 'Devolver' });
    await user.click(open);
    const dialog = await screen.findByRole('dialog', { name: 'Devolver versão' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(open).toHaveFocus();
    expect(api.callsTo(`POST ${versionRoute(2, '/return')}`)).toHaveLength(0);
  });
});

describe('Versão: Publicar versão', () => {
  it('pede a confirmação com o que muda e publica sem corpo', async () => {
    const { api, user } = setup(PUBLISHER, V2_APPROVED);
    api.respond(`POST ${versionRoute(2, '/publication')}`, json(V2_PUBLISHED));
    api.respond(`GET ${versionRoute(2)}`, json(V2_APPROVED), json(V2_PUBLISHED));
    await user.click(await screen.findByRole('button', { name: 'Publicar versão' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publicar versão' });
    expect(dialog).toHaveAccessibleDescription('A v1 deixa de rodar. A v2 passa a ser a versão dos lotes e dos agendamentos.');
    await user.click(within(dialog).getByRole('button', { name: 'Publicar versão' }));
    expect(await screen.findByText('A v2 foi publicada. Os lotes e os agendamentos passam a rodar com ela.')).toBeInTheDocument();
    expect(within((await title()).closest('header')!).getByText('Publicada')).toBeInTheDocument();
    expect(api.callsTo(`POST ${versionRoute(2, '/publication')}`)).toHaveLength(1);
  });

  it('sem versão publicada, a confirmação só diz que a v2 passa a rodar', async () => {
    const api = simulateApi(PUBLISHER);
    respondVersion(api, { ...V2_APPROVED, base_version: null }, { ...WORKFLOW_V2_OPEN, published_version: null });
    const { user } = renderScreen(<VersionScreen workflowId={WORKFLOW_ID} number={2} onBack={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Publicar versão' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publicar versão' });
    await vi.waitFor(() => expect(dialog).toHaveAccessibleDescription('A v2 passa a ser a versão dos lotes e dos agendamentos.'));
  });

  it('o 409 version_not_approved fica na confirmação com o texto da API', async () => {
    const { api, user } = setup(PUBLISHER, V2_APPROVED);
    api.respond(`POST ${versionRoute(2, '/publication')}`, conflict('version_not_approved', 'Só uma versão aprovada pode ser publicada.'));
    await user.click(await screen.findByRole('button', { name: 'Publicar versão' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publicar versão' });
    await user.click(within(dialog).getByRole('button', { name: 'Publicar versão' }));
    expect(await within(dialog).findByText('Só uma versão aprovada pode ser publicada.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Publicar versão' })).toHaveAccessibleDescription('Esta versão não está aprovada');
    await vi.waitFor(() => expect(api.callsTo(`GET ${versionRoute(2)}`)).toHaveLength(2));
  });

  it('o 409 workflow_busy mostra a mensagem de workflow ocupado, e não a genérica', async () => {
    const { api, user } = setup(PUBLISHER, V2_APPROVED);
    api.respond(`POST ${versionRoute(2, '/publication')}`, conflict('workflow_busy', 'texto cru do servidor'));
    await user.click(await screen.findByRole('button', { name: 'Publicar versão' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publicar versão' });
    await user.click(within(dialog).getByRole('button', { name: 'Publicar versão' }));
    expect(await within(dialog).findByText('O workflow está ocupado com outra mudança. Tente de novo em instantes.')).toBeInTheDocument();
    expect(within(dialog).queryByText('texto cru do servidor')).not.toBeInTheDocument();
  });

  it('depois de publicar, a lista mostra a v2 "Publicada" e a v1 "Substituída"', async () => {
    const api = simulateApi(PUBLISHER);
    respondVersion(api, V2_APPROVED);
    api.respond(`POST ${versionRoute(2, '/publication')}`, json(V2_PUBLISHED));
    api.respond(
      `GET ${BASE}/versions`,
      json({ items: [V2_APPROVED, V1_PUBLISHED], next_cursor: null }),
      json({ items: [V2_PUBLISHED, V1_SUPERSEDED], next_cursor: null }),
    );
    api.respond(`GET ${versionRoute(2, '/description')}`, json({ target: { kind: 'version', revision: 31, version: 2 }, workflow: { id: WORKFLOW_ID, name: 'x' }, objective: null, sections: [] }));
    api.respond(`GET ${versionRoute(1, '/description')}`, json({ target: { kind: 'version', revision: 12, version: 1 }, workflow: { id: WORKFLOW_ID, name: 'x' }, objective: null, sections: [] }));

    function Harness() {
      const [location, setLocation] = useState<WorkflowsLocation>({ view: 'versions', id: WORKFLOW_ID });
      return <Workflows location={location} onLocationChange={setLocation} renderEditor={() => null} />;
    }
    const { user } = renderScreen(<Harness />);

    const list = await screen.findByRole('region', { name: 'Todas as versões' });
    const [v2Before, v1Before] = await within(list).findAllByRole('button');
    expect(v2Before).toHaveTextContent('Aprovada');
    expect(v1Before).toHaveTextContent('Publicada');

    await user.click(v2Before!);
    await user.click(await screen.findByRole('button', { name: 'Publicar versão' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publicar versão' });
    await user.click(within(dialog).getByRole('button', { name: 'Publicar versão' }));
    await screen.findByText('A v2 foi publicada. Os lotes e os agendamentos passam a rodar com ela.');

    await user.click(screen.getByRole('button', { name: 'Voltar para versões' }));
    const after = await screen.findByRole('region', { name: 'Todas as versões' });
    await vi.waitFor(() => expect(within(after).getAllByRole('button')[1]).toHaveTextContent('Substituída'));
    expect(within(after).getAllByRole('button')[0]).toHaveTextContent('Publicada');
  });
});

describe('Versão: O que muda', () => {
  it('o nome de outro workflow no diff abre a versão do trecho pelo <Workflows>', async () => {
    const api = simulateApi(PUBLISHER);
    respondVersion(api, V2_APPROVED);
    const origin = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31';
    api.respond(
      `GET ${versionRoute(2, '/diff')}`,
      json({
        ...DIFF_V2,
        changes: [
          {
            section: 'sources',
            node_id: 'itens',
            kind: 'changed',
            segments: [{ kind: 'link', text: 'Campanha de referência — origem', workflow_id: origin, version: 2 }],
          },
        ],
      }),
    );
    const onLocationChange = vi.fn();
    const { user } = renderScreen(
      <Workflows location={{ view: 'version', id: WORKFLOW_ID, number: 2 }} onLocationChange={onLocationChange} renderEditor={() => null} />,
    );

    await user.click(await screen.findByRole('button', { name: 'Campanha de referência — origem' }, { timeout: 4000 }));
    expect(onLocationChange).toHaveBeenCalledWith({ view: 'version', id: origin, number: 2 });
  });
});

describe('Versão: Simular', () => {
  const FILES_ROUTE = `GET ${BASE}/reference-files`;
  const DEFINITION_ROUTE = `GET ${versionRoute(2, '/definition')}`;
  const SIMULATIONS_ROUTE = `POST ${BASE}/simulations`;
  const NEWER = referenceFile('5e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a01', 'esperado-novembro.csv', '2026-12-10T12:00:00Z');
  const OLDER = referenceFile('5e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a02', 'esperado-outubro.csv', '2026-11-10T12:00:00Z');

  function referenceFile(id: string, name: string, uploadedAt: string) {
    return {
      id,
      workflow_id: WORKFLOW_ID,
      name,
      sha256: 'a'.repeat(64),
      size_bytes: 152,
      records: 3,
      key_columns: ['nota_id'],
      expected_columns: ['pontos'],
      uploaded_by: { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c01', name: 'Carla Dias' },
      uploaded_at: uploadedAt,
      last_comparison: null,
    };
  }

  function setupSimulate(permissions: readonly string[], files = [NEWER, OLDER]) {
    const api = simulateApi(permissions);
    respondVersion(api, V2_IN_REVIEW);
    api.respond(FILES_ROUTE, json({ items: files }));
    api.respond(DEFINITION_ROUTE, json({ draft_revision: 31, definition: { schema_version: 6, kind: 'batch', settings: {}, parameters: [], root: {} } }));
    const onOpenExecution = vi.fn();
    const view = renderScreen(<VersionScreen workflowId={WORKFLOW_ID} number={2} onBack={vi.fn()} onOpenExecution={onOpenExecution} />);
    return { api, onOpenExecution, ...view };
  }

  async function openChoice(user: ReturnType<typeof renderScreen>['user']) {
    await title();
    await user.click(await screen.findByRole('button', { name: 'Simular' }));
    return screen.findAllByRole('menuitem');
  }

  it('o botão Simular nunca fica desabilitado: "Contra o que foi entregue" não depende de arquivo', async () => {
    const { user } = setupSimulate(APPROVER, []);
    await title();

    expect(await screen.findByRole('button', { name: 'Simular' })).not.toHaveAttribute('aria-disabled');
    const items = await openChoice(user);
    expect(items[0]).toHaveTextContent('Contra o que foi entregue');
    expect(items[0]).not.toHaveAttribute('aria-disabled');
  });

  it.each([
    [403, 'no_permission', 'Você não tem permissão para ver os arquivos de referência. Peça acesso a um Admin.'],
    [500, 'internal_error', 'Não foi possível ler os arquivos de referência. Recarregue a tela.'],
  ])('com %i na lista dos arquivos, "Com arquivo de referência" fica desabilitado dizendo o motivo certo', async (status, code, reason) => {
    const { api, user } = setupSimulate([...APPROVER, 'executions.view']);
    api.respond(FILES_ROUTE, problem(status, code));
    await title();
    await vi.waitFor(() => expect(api.callsTo(FILES_ROUTE).length).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    await vi.waitFor(async () => {
      if (!screen.queryByRole('menuitem')) await user.click(screen.getByRole('button', { name: 'Simular' }));
      const item = screen.getByRole('menuitem', { name: 'Com arquivo de referência' });
      expect(item).toHaveAccessibleDescription(reason);
      expect(item).toHaveAttribute('aria-disabled', 'true');
    });
  });

  it('abre a escolha com os arquivos, do mais novo ao mais antigo, e simula a versão com {version: 2}', async () => {
    const { api, user, onOpenExecution } = setupSimulate([...APPROVER, 'executions.view']);
    api.respond(`POST ${BASE}/reference-files/${NEWER.id}/simulations`, json({ id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c99' }, 202));
    await title();
    await vi.waitFor(() => expect(api.callsTo(FILES_ROUTE).length).toBeGreaterThan(0));
    await user.click(screen.getByRole('button', { name: 'Simular' }));
    await vi.waitFor(() => expect(screen.getAllByRole('menuitem')).toHaveLength(3));
    const items = screen.getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Contra o que foi entregue',
      'esperado-novembro.csv',
      'esperado-outubro.csv',
    ]);
    await user.click(items[1]!);
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    expect(dialog).toHaveAccessibleDescription('Simula a versão 2 e compara com o arquivo. Nada é entregue.');
    await vi.waitFor(() => expect(within(dialog).getByRole('button', { name: 'Simular' })).not.toHaveAttribute('aria-disabled'));
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));
    await vi.waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith('6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c99'));
    const [call] = api.callsTo(`POST ${BASE}/reference-files/${NEWER.id}/simulations`);
    expect(await call!.json()).toEqual({ version: 2, parameters: {} });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('"Contra o que foi entregue" abre o diálogo novo, simula com {version: 2, parameters} e abre o painel', async () => {
    const { api, user, onOpenExecution } = setupSimulate([...APPROVER, 'executions.view']);
    api.respond(SIMULATIONS_ROUTE, json({ id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c98' }, 202));
    const items = await openChoice(user);
    await user.click(items[0]!);

    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    expect(dialog).toHaveAccessibleDescription('Nada é entregue e o estado não muda.');
    expect(await within(dialog).findByText('Versão 2')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    await vi.waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith('6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c98'));
    const [call] = api.callsTo(SIMULATIONS_ROUTE);
    expect(await call!.json()).toEqual({ version: 2, parameters: {} });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o 409 version_returned mostra o texto da API no diálogo novo e nada abre', async () => {
    const { api, user, onOpenExecution } = setupSimulate([...APPROVER, 'executions.view']);
    api.respond(SIMULATIONS_ROUTE, problem(409, 'version_returned'));
    const items = await openChoice(user);
    await user.click(items[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    await within(dialog).findByText('Versão 2');
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    expect(await within(dialog).findByText('Texto do servidor para version_returned.')).toBeInTheDocument();
    expect(within(dialog).getByText('A versão foi devolvida')).toBeInTheDocument();
    expect(onOpenExecution).not.toHaveBeenCalled();
  });

  it('pelo teclado: Enter abre a escolha, as setas andam e Enter abre o diálogo novo; Esc devolve o foco ao botão', async () => {
    const { user } = setupSimulate([...APPROVER, 'executions.view']);
    await title();
    const button = await screen.findByRole('button', { name: 'Simular' });
    button.focus();
    await user.keyboard('{Enter}');
    await screen.findAllByRole('menuitem');
    await user.keyboard('{ArrowDown}{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    await within(dialog).findByText('Versão 2');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('só aparece com simulations.run ou workflows.edit: o Publicador e o Auditor não simulam', async () => {
    setupSimulate(PUBLISHER);
    await title();
    expect(screen.queryByRole('button', { name: 'Simular' })).not.toBeInTheDocument();
    cleanup();
    setupSimulate(AUDITOR);
    await title();
    expect(screen.queryByRole('button', { name: 'Simular' })).not.toBeInTheDocument();
    cleanup();
    setupSimulate(CONFIGURATOR);
    expect(await screen.findByRole('button', { name: 'Simular' })).toBeInTheDocument();
  });

  it('sem executions.view, a simulação é criada e a tela avisa, sem abrir o painel', async () => {
    const { api, user, onOpenExecution } = setupSimulate(APPROVER);
    api.respond(`POST ${BASE}/reference-files/${NEWER.id}/simulations`, json({ id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c99' }, 202));
    await title();
    await vi.waitFor(() => expect(api.callsTo(FILES_ROUTE).length).toBeGreaterThan(0));
    await user.click(screen.getByRole('button', { name: 'Simular' }));
    await vi.waitFor(() => expect(screen.getAllByRole('menuitem')).toHaveLength(3));
    await user.click(screen.getAllByRole('menuitem')[1]!);
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    await vi.waitFor(() => expect(within(dialog).getByRole('button', { name: 'Simular' })).not.toHaveAttribute('aria-disabled'));
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));
    expect(await screen.findByText('A simulação da v2 foi criada. Você não tem permissão para acompanhar as execuções.')).toBeInTheDocument();
    expect(onOpenExecution).not.toHaveBeenCalled();
  });
});
