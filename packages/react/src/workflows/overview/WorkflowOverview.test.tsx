import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkflowOverview } from '.';
import { workflowDraftKey, workflowKey } from '../queries';
import {
  BONUS,
  SCORING,
  VIEWER_PERMISSIONS,
  json,
  pendingResponse,
  problem,
  renderScreen,
  simulateApi,
  testQueryClient,
  type SimulatedApi,
} from './overview.test-support';

let api: SimulatedApi;

const DETAIL = `GET /v1/workflows/${SCORING.id}`;
/** The frozen definition of the published version 1 the "Executar lote" dialog reads (no parameters). */
const DEFINITION = `GET /v1/workflows/${SCORING.id}/versions/1/definition`;
function versionDefinitionOf() {
  return {
    draft_revision: 3,
    definition: {
      schema_version: 3,
      kind: 'batch',
      settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
      parameters: [],
      root: { batch_source: null, inputs: [], nodes: [], output: { fields: [] } },
    },
  };
}

const BRUNO = SCORING.updated_by;
/** The workflow with the version 2 published, 2 h before "now" (local time: the same day in any time zone). */
const PUBLISHED_V2 = {
  ...SCORING,
  published_version: {
    number: 2,
    message: 'Ajusta multiplicador de PE para 1,25',
    published_at: new Date(2026, 10, 18, 12, 0).toISOString(),
    published_by: BRUNO,
  },
};
const WITHOUT_PUBLISHED = { ...SCORING, published_version: null };

const SCHEDULES = 'GET /v1/schedules';
/** A schedule of the workflow, monthly at 02:00 (contract example `Schedule`, in short). */
function scheduleOf(name: string, nextRunAt: string) {
  return {
    id: `7b8c9d0e-1f2a-4b3c-8d4e-${name.length.toString().padStart(12, '0')}`,
    workflow_id: SCORING.id,
    workflow_name: SCORING.name,
    name,
    enabled: true,
    recurrence: { kind: 'monthly', time: '02:00', day: 1 },
    timezone: 'America/Sao_Paulo',
    parameters: {},
    draft_revision: 3,
    current_draft_revision: 3,
    workflow_version: 1,
    next_run_at: nextRunAt,
    last_run: null,
    created_by: SCORING.created_by,
    created_at: '2026-10-20T13:00:00Z',
    updated_at: '2026-10-20T13:00:00Z',
  };
}

const UPDATE = `PUT /v1/workflows/${SCORING.id}`;
const REMOVE = `DELETE /v1/workflows/${SCORING.id}`;

beforeEach(() => {
  // Only the clock is fake: "now" is 30 min after the last change of the draft, in any time zone.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(Date.parse(SCORING.draft.updated_at) + 30 * 60_000));
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderOverview(props: Partial<Parameters<typeof WorkflowOverview>[0]> = {}) {
  const handlers = { onOpenEditor: vi.fn(), onBack: vi.fn(), onDeleted: vi.fn() };
  const rendered = renderScreen(<WorkflowOverview workflowId={SCORING.id} {...handlers} {...props} />);
  return { ...rendered, ...handlers };
}

const section = (name: string) => screen.getByRole('region', { name });
const moreActions = (name = SCORING.name) => screen.findByRole('button', { name: `Mais ações para ${name}` });

describe('Visão geral do workflow: partes', () => {
  it('mostra o esqueleto enquanto carrega e anuncia o carregamento', async () => {
    const pending = pendingResponse(() => json(SCORING));
    api.respond(DETAIL, pending.promise);
    renderOverview();

    expect(screen.getByRole('status')).toHaveTextContent('Carregando o workflow');
    expect(screen.queryByRole('button', { name: 'Abrir editor' })).not.toBeInTheDocument();

    pending.release();
    expect(await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('mostra o título, o objetivo e Abrir editor como ação principal', async () => {
    api.respond(DETAIL, json(SCORING));
    const { user, onOpenEditor } = renderOverview();

    expect(await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' })).toBeInTheDocument();
    expect(screen.getByText('Calcula os pontos de cada item da nota na campanha.')).toBeInTheDocument();
    const open = screen.getByRole('button', { name: 'Abrir editor' });
    expect(open).toHaveClass('fc-button-primary');

    await user.click(open);
    expect(onOpenEditor).toHaveBeenCalledWith(SCORING.id);
  });

  it('sem objetivo, não mostra a linha do objetivo', async () => {
    api.respond(`GET /v1/workflows/${BONUS.id}`, json(BONUS));
    renderOverview({ workflowId: BONUS.id });

    const title = await screen.findByRole('heading', { level: 1, name: 'Bônus de metas' });
    expect(title.parentElement?.querySelector('p')).toBeNull();
  });

  it('sem versão publicada, a Versão em produção mostra o vazio com Abrir editor, e Execuções também', async () => {
    api.respond(DETAIL, json(WITHOUT_PUBLISHED));
    const { user, onOpenEditor } = renderOverview();
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    const production = section('Versão em produção');
    expect(within(production).getByText('Nenhuma versão publicada')).toBeInTheDocument();
    expect(within(production).getByText('Envie o rascunho para revisão e publique.')).toBeInTheDocument();
    await user.click(within(production).getByRole('button', { name: 'Abrir editor' }));
    expect(onOpenEditor).toHaveBeenCalledWith(SCORING.id);
    const executions = section('Execuções');
    expect(within(executions).getByText('Nenhuma execução ainda')).toBeInTheDocument();
    expect(within(executions).getByText('Publique uma versão e execute o primeiro lote.')).toBeInTheDocument();
    expect(within(executions).queryByRole('button')).not.toBeInTheDocument();
  });

  it('com a v2 publicada, a Versão em produção mostra "v2 · publicada por Bruno há 2 h", a mensagem e os testes', async () => {
    vi.setSystemTime(new Date(2026, 10, 18, 14, 0));
    api.respond(DETAIL, json({ ...PUBLISHED_V2, test_case_count: 5 }));
    renderOverview();
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    const production = section('Versão em produção');
    expect(within(production).getByText('v2')).toHaveClass('fc-mono-13');
    expect(production).toHaveTextContent('v2 · publicada por Bruno Lima há 2 h');
    expect(within(production).getByText('Ajusta multiplicador de PE para 1,25')).toBeInTheDocument();
    expect(within(production).getByText('5 testes')).toBeInTheDocument();
    expect(within(production).queryByText('Nenhuma versão publicada')).not.toBeInTheDocument();
  });

  it('sem testes, a Versão em produção diz "Nenhum teste"', async () => {
    api.respond(DETAIL, json(PUBLISHED_V2));
    renderOverview();
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    expect(within(section('Versão em produção')).getByText('Nenhum teste')).toBeInTheDocument();
  });

  it('mostra o rascunho em uma linha: revisão, blocos, quem editou e quando, sem selo quando não há problema', async () => {
    api.respond(DETAIL, json(SCORING));
    renderOverview();
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    const draft = section('Rascunho');
    expect(within(draft).getByText('revisão 3')).toBeInTheDocument();
    expect(within(draft).getByText('3 blocos')).toBeInTheDocument();
    expect(within(draft).getByText('editado por Bruno Lima há 30 min')).toBeInTheDocument();
    expect(within(draft).queryByText(/problema/)).not.toBeInTheDocument();
  });

  it('mostra o selo vermelho com a contagem de problemas do rascunho', async () => {
    api.respond(`GET /v1/workflows/${BONUS.id}`, json(BONUS));
    renderOverview({ workflowId: BONUS.id });
    await screen.findByRole('heading', { level: 1, name: 'Bônus de metas' });

    const draft = section('Rascunho');
    expect(within(draft).getByText('revisão 1')).toBeInTheDocument();
    expect(within(draft).getByText('1 bloco')).toBeInTheDocument();
    expect(within(draft).getByText('editado por Ana Souza há 30 min')).toBeInTheDocument();
    expect(within(draft).getByText('2 problemas')).toHaveClass('fc-badge-red');
  });

  it('Voltar para workflows chama onBack', async () => {
    api.respond(DETAIL, json(SCORING));
    const { user, onBack } = renderOverview();

    await user.click(await screen.findByRole('button', { name: 'Voltar para workflows' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('sem onBack, não mostra o caminho de volta', async () => {
    api.respond(DETAIL, json(SCORING));
    renderOverview({ onBack: undefined });

    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });
    expect(screen.queryByRole('button', { name: 'Voltar para workflows' })).not.toBeInTheDocument();
  });

  it('sem workflows.edit, não tem o menu "…" e o botão continua Abrir editor', async () => {
    api = simulateApi(VIEWER_PERMISSIONS);
    api.respond(DETAIL, json(SCORING));
    const { user, onOpenEditor } = renderOverview();

    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });
    // The session loads apart from the workflow: wait until it is there before asserting the menu is absent.
    await waitFor(() => expect(api.callsTo('GET /v1/session')).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Abrir editor' }));
    expect(onOpenEditor).toHaveBeenCalledWith(SCORING.id);
    expect(screen.queryByRole('button', { name: /Mais ações/ })).not.toBeInTheDocument();
  });

  it('com workflows.edit, o menu "…" tem Renomear e Remover workflow', async () => {
    api.respond(DETAIL, json(SCORING));
    const { user } = renderOverview();

    await user.click(await moreActions());
    expect(await screen.findByRole('menuitem', { name: 'Renomear' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Remover workflow' })).toBeInTheDocument();
  });
});

describe('Visão geral do workflow: renomear', () => {
  async function openRename() {
    const rendered = renderOverview();
    await rendered.user.click(await moreActions());
    await rendered.user.click(await screen.findByRole('menuitem', { name: 'Renomear' }));
    const dialog = await screen.findByRole('dialog', { name: 'Renomear workflow' });
    return { ...rendered, dialog };
  }

  it('salva o nome e o objetivo, fecha o diálogo e mostra o nome novo', async () => {
    api.respond(DETAIL, json(SCORING));
    const renamed = { ...SCORING, name: 'Pontuação por item de NF', objective: null };
    api.respond(UPDATE, json(renamed));
    const { user, dialog } = await openRename();

    const name = within(dialog).getByRole('textbox', { name: 'Nome' });
    const objective = within(dialog).getByRole('textbox', { name: /Objetivo/ });
    expect(name).toHaveValue('Pontuação de exemplo');
    expect(objective).toHaveValue('Calcula os pontos de cada item da nota na campanha.');

    await user.clear(name);
    await user.click(name);
    await user.paste('Pontuação por item de NF');
    await user.clear(objective);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Pontuação por item de NF' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await api.callsTo(UPDATE)[0]!.json()).toEqual({ name: 'Pontuação por item de NF', objective: null });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mais ações para Pontuação por item de NF' })).toHaveFocus());
  });

  it('workflow_exists aparece no campo do nome e some ao mudar o nome', async () => {
    api.respond(DETAIL, json(SCORING));
    api.respond(UPDATE, problem(409, 'workflow_exists'));
    const { user, dialog } = await openRename();

    const name = within(dialog).getByRole('textbox', { name: 'Nome' });
    await user.clear(name);
    await user.click(name);
    await user.paste('Bônus de metas');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    expect(name).toHaveAccessibleDescription('Já existe um workflow com esse nome neste tenant. Escolha outro nome.');
    expect(screen.getByRole('dialog', { name: 'Renomear workflow' })).toBeInTheDocument();
    // The modal hides the page from the accessibility tree; the title is still the old one.
    expect(screen.getByRole('heading', { level: 1, name: 'Pontuação de exemplo', hidden: true })).toBeInTheDocument();

    await user.type(name, ' 2');
    expect(name).not.toHaveAttribute('aria-invalid');
  });

  it('não envia sem nome e diz o que falta', async () => {
    api.respond(DETAIL, json(SCORING));
    const { user, dialog } = await openRename();

    const name = within(dialog).getByRole('textbox', { name: 'Nome' });
    await user.clear(name);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(name).toHaveAccessibleDescription('Informe o nome do workflow'));
    expect(api.callsTo(UPDATE)).toHaveLength(0);
  });

  it('not_found diz que o workflow não existe mais e desabilita Salvar com o motivo', async () => {
    api.respond(DETAIL, json(SCORING));
    api.respond(UPDATE, problem(404, 'not_found'));
    const { user, dialog } = await openRename();

    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    expect(await within(dialog).findByText('Este workflow não existe mais. Volte para a lista de workflows.')).toBeInTheDocument();
    const save = within(dialog).getByRole('button', { name: 'Salvar' });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).toHaveAccessibleDescription('O workflow não existe mais');
  });

  it('no_permission mostra o que fazer, numa nota', async () => {
    api.respond(DETAIL, json(SCORING));
    api.respond(UPDATE, problem(403, 'no_permission'));
    const { user, dialog } = await openRename();

    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(
      await within(dialog).findByText('Você não tem permissão para editar workflows neste tenant. Peça acesso a um Admin.'),
    ).toBeInTheDocument();
  });

  it('workflow_busy mostra a mensagem da API numa nota, sem quebrar a tela, e deixa tentar de novo', async () => {
    api.respond(DETAIL, json(SCORING));
    api.respond(UPDATE, problem(409, 'workflow_busy'), json(SCORING));
    const { user, dialog } = await openRename();

    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    expect(await within(dialog).findByText('Texto do servidor para workflow_busy.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Salvar' })).not.toHaveAttribute('aria-disabled');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Cancelar fecha sem enviar', async () => {
    api.respond(DETAIL, json(SCORING));
    const { user, dialog } = await openRename();

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(UPDATE)).toHaveLength(0);
  });
});

describe('Visão geral do workflow: remover', () => {
  async function openRemove(props: Partial<Parameters<typeof WorkflowOverview>[0]> = {}) {
    const rendered = renderOverview(props);
    await rendered.user.click(await moreActions());
    await rendered.user.click(await screen.findByRole('menuitem', { name: 'Remover workflow' }));
    const dialog = await screen.findByRole('dialog', { name: 'Remover workflow' });
    return { ...rendered, dialog };
  }

  it('confirma com o nome, remove, tira o detalhe do cache e volta para a lista', async () => {
    api.respond(DETAIL, json(SCORING));
    api.respond(REMOVE, new Response(null, { status: 204 }));
    const { user, dialog, queryClient, onDeleted } = await openRemove();
    queryClient.setQueryData(workflowDraftKey(SCORING.id), { revision: 3 });

    expect(dialog).toHaveAccessibleDescription(
      'O workflow Pontuação de exemplo e o rascunho dele deixam de existir neste tenant. Não dá para desfazer.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Remover workflow' }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(api.callsTo(REMOVE)).toHaveLength(1);
    expect(queryClient.getQueryData(workflowKey(SCORING.id))).toBeUndefined();
    expect(queryClient.getQueryData(workflowDraftKey(SCORING.id))).toBeUndefined();
    // The removed workflow is not fetched again.
    expect(api.callsTo(DETAIL)).toHaveLength(1);
  });

  it('sem onDeleted, diz que o workflow foi removido', async () => {
    api.respond(DETAIL, json(SCORING));
    api.respond(REMOVE, new Response(null, { status: 204 }));
    const { user, dialog } = await openRemove({ onDeleted: undefined });

    await user.click(within(dialog).getByRole('button', { name: 'Remover workflow' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Workflow removido' })).toBeInTheDocument();
    expect(screen.getByText('O workflow e o rascunho dele foram removidos.')).toBeInTheDocument();
    expect(api.callsTo(DETAIL)).toHaveLength(1);
  });

  it('not_found diz que o workflow não existe mais e desabilita a remoção com o motivo', async () => {
    api.respond(DETAIL, json(SCORING));
    api.respond(REMOVE, problem(404, 'not_found'));
    const { user, dialog, onDeleted } = await openRemove();

    await user.click(within(dialog).getByRole('button', { name: 'Remover workflow' }));

    expect(await within(dialog).findByText('Este workflow não existe mais. Volte para a lista de workflows.')).toBeInTheDocument();
    const remove = within(dialog).getByRole('button', { name: 'Remover workflow' });
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    expect(remove).toHaveAccessibleDescription('O workflow não existe mais');
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('outro erro fica no diálogo e deixa tentar de novo', async () => {
    api.respond(DETAIL, json(SCORING));
    api.respond(REMOVE, problem(403, 'no_permission'), new Response(null, { status: 204 }));
    const { user, dialog, onDeleted } = await openRemove();

    await user.click(within(dialog).getByRole('button', { name: 'Remover workflow' }));
    expect(
      await within(dialog).findByText('Você não tem permissão para editar workflows neste tenant. Peça acesso a um Admin.'),
    ).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Remover workflow' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
  });

  it('workflow_has_executions mostra a mensagem da API no diálogo, sem desabilitar nem chamar onDeleted', async () => {
    api.respond(DETAIL, json(SCORING));
    api.respond(REMOVE, problem(409, 'workflow_has_executions'));
    const { user, dialog, onDeleted } = await openRemove();

    await user.click(within(dialog).getByRole('button', { name: 'Remover workflow' }));

    expect(await within(dialog).findByText('Texto do servidor para workflow_has_executions.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Remover workflow' })).not.toHaveAttribute('aria-disabled');
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('workflow_used_as_dependency mostra o texto da API no diálogo, como o function_in_use', async () => {
    const detail = 'Outros workflows usam o resultado deste workflow. Tire as dependências antes de apagá-lo.';
    api.respond(DETAIL, json(SCORING));
    api.respond(
      REMOVE,
      json({ type: 'about:blank', title: 'Conflito', status: 409, code: 'workflow_used_as_dependency', detail }, 409),
    );
    const { user, dialog, onDeleted } = await openRemove();

    await user.click(within(dialog).getByRole('button', { name: 'Remover workflow' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(detail);
    expect(within(dialog).getByRole('button', { name: 'Remover workflow' })).not.toHaveAttribute('aria-disabled');
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('workflow_busy mostra a mensagem da API e deixa tentar de novo', async () => {
    api.respond(DETAIL, json(SCORING));
    api.respond(REMOVE, problem(409, 'workflow_busy'), new Response(null, { status: 204 }));
    const { user, dialog, onDeleted } = await openRemove();

    await user.click(within(dialog).getByRole('button', { name: 'Remover workflow' }));
    expect(await within(dialog).findByText('Texto do servidor para workflow_busy.')).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Remover workflow' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
  });

  it('Cancelar fecha sem remover e devolve o foco ao "…"', async () => {
    api.respond(DETAIL, json(SCORING));
    const { user, dialog } = await openRemove();

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(REMOVE)).toHaveLength(0);
    await waitFor(() => expect(screen.getByRole('button', { name: `Mais ações para ${SCORING.name}` })).toHaveFocus());
  });
});

describe('Visão geral do workflow: erros', () => {
  it('not_found mostra "não encontrado" com o caminho de volta, sem Tentar de novo', async () => {
    api.respond(DETAIL, problem(404, 'not_found'));
    const { user, onBack } = renderOverview();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Workflow não encontrado');
    expect(alert).toHaveTextContent('Este workflow não existe neste tenant ou foi removido. Volte para a lista de workflows.');
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir editor' })).not.toBeInTheDocument();

    const backButtons = screen.getAllByRole('button', { name: 'Voltar para workflows' });
    expect(backButtons).toHaveLength(2);
    await user.click(backButtons[1]!);
    expect(onBack).toHaveBeenCalled();
  });

  it('id mal formado (422 invalid_data) também mostra "não encontrado"', async () => {
    api.respond('GET /v1/workflows/nao-e-um-id', problem(422, 'invalid_data', { fields: { id: 'Id inválido' } }));
    renderOverview({ workflowId: 'nao-e-um-id' });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Workflow não encontrado');
    expect(alert).toHaveTextContent('Este workflow não existe neste tenant ou foi removido.');
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('no_permission diz o que fazer, sem Tentar de novo', async () => {
    api.respond(DETAIL, problem(403, 'no_permission'));
    renderOverview();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível abrir o workflow');
    expect(alert).toHaveTextContent('Você não tem permissão para ver os workflows deste tenant. Peça acesso a um Admin.');
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('outro erro mostra a nota com Tentar de novo, que busca de novo', async () => {
    api.respond(DETAIL, new Response('falhou', { status: 500 }), json(SCORING));
    const { user } = renderOverview();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível abrir o workflow');
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' })).toBeInTheDocument();
    expect(api.callsTo(DETAIL)).toHaveLength(2);
  });
});

describe('Visão geral do workflow: execuções', () => {
  const OPERATOR = ['workflows.view', 'executions.view', 'executions.trigger'];

  it('com o caminho para as execuções e executions.trigger, mostra Executar lote ao lado de Abrir editor', async () => {
    api = simulateApi(OPERATOR);
    api.respond(DETAIL, json(SCORING));
    renderOverview({ onOpenExecution: vi.fn(), onOpenExecutions: vi.fn() });

    expect(await screen.findByRole('button', { name: 'Executar lote' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir editor' })).toHaveClass('fc-button-primary');
  });

  it('sem executions.trigger (o Aprovador e o Auditor), não mostra Executar lote, mas a seção leva à lista', async () => {
    api = simulateApi(['workflows.view', 'executions.view']);
    api.respond(DETAIL, json(SCORING));
    const onOpenExecutions = vi.fn();
    const { user } = renderOverview({ onOpenExecution: vi.fn(), onOpenExecutions });
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    expect(screen.queryByRole('button', { name: 'Executar lote' })).not.toBeInTheDocument();
    await user.click(within(section('Execuções')).getByRole('button', { name: 'Ver execuções' }));
    expect(onOpenExecutions).toHaveBeenCalledTimes(1);
  });

  it('sem executions.view, a seção não leva à lista', async () => {
    api = simulateApi(['workflows.view']);
    api.respond(DETAIL, json(SCORING));
    renderOverview({ onOpenExecution: vi.fn(), onOpenExecutions: vi.fn() });
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    expect(within(section('Execuções')).queryByRole('button', { name: 'Ver execuções' })).not.toBeInTheDocument();
  });

  it('mostra a próxima execução agendada na Versão em produção', async () => {
    api = simulateApi(['workflows.view', 'executions.view']);
    api.respond(DETAIL, json(SCORING));
    api.respond(SCHEDULES, json({ items: [scheduleOf('Fechamento mensal', '2026-12-01T05:00:00Z'), scheduleOf('Conferência', '2026-12-08T11:00:00Z')], next_cursor: null }));
    renderOverview({ onOpenExecution: vi.fn(), onOpenExecutions: vi.fn() });
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    expect(await within(section('Versão em produção')).findByText('Próxima execução: 01/12 às 02:00 · Fechamento mensal')).toBeInTheDocument();
  });

  it('sem agendamento ativo, diz que nenhuma execução está agendada', async () => {
    api = simulateApi(['workflows.view', 'executions.view']);
    api.respond(DETAIL, json(SCORING));
    api.respond(SCHEDULES, json({ items: [{ ...scheduleOf('Fechamento mensal', '2026-12-01T05:00:00Z'), enabled: false }], next_cursor: null }));
    renderOverview({ onOpenExecution: vi.fn(), onOpenExecutions: vi.fn() });
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    expect(await within(section('Versão em produção')).findByText('Nenhuma execução agendada')).toBeInTheDocument();
  });

  it('sem executions.view, não mostra nem pede a próxima execução', async () => {
    api = simulateApi(['workflows.view']);
    api.respond(DETAIL, json(SCORING));
    renderOverview({ onOpenExecution: vi.fn(), onOpenExecutions: vi.fn() });
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    expect(screen.queryByText(/Próxima execução|Nenhuma execução agendada/)).not.toBeInTheDocument();
    expect(api.callsTo(SCHEDULES)).toHaveLength(0);
  });

  it('workflow_busy ao executar o lote mostra a mensagem da API no diálogo, sem fechá-lo', async () => {
    api = simulateApi(OPERATOR);
    api.respond(DETAIL, json(SCORING));
    api.respond(DEFINITION, json(versionDefinitionOf()));
    api.respond(`POST /v1/workflows/${SCORING.id}/executions`, problem(409, 'workflow_busy'));
    const { user } = renderOverview({ onOpenExecution: vi.fn(), onOpenExecutions: vi.fn() });

    await user.click(await screen.findByRole('button', { name: 'Executar lote' }));
    const dialog = await screen.findByRole('dialog', { name: 'Executar lote' });
    await within(dialog).findByText('Versão 1');
    await user.click(within(dialog).getByRole('button', { name: 'Executar lote' }));

    expect(await within(dialog).findByText('Texto do servidor para workflow_busy.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Executar lote' })).toBeInTheDocument();
  });

  it('sem o caminho para as execuções (a tela avulsa), não há Executar lote nem Ver execuções', async () => {
    api = simulateApi(OPERATOR);
    api.respond(DETAIL, json(SCORING));
    renderOverview();
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    expect(screen.queryByRole('button', { name: 'Executar lote' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver execuções' })).not.toBeInTheDocument();
  });
});

describe('Visão geral do workflow: nota de sobreposição', () => {
  const OVERLAP = {
    id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c01',
    status: 'completed',
    created_at: '2026-11-01T05:00:00Z',
    finished_at: '2026-11-01T05:09:30Z',
    triggered_by: { id: 'b1b2c3d4-0000-4000-8000-000000000002', name: 'Maria Souza' },
    schedule: null,
  };

  it('a execução da nota de "este escopo já foi entregue" abre o painel dela, com executions.view', async () => {
    api = simulateApi(['workflows.view', 'executions.view', 'executions.trigger']);
    api.respond(DETAIL, json(SCORING));
    api.respond(DEFINITION, json(versionDefinitionOf()));
    api.respond(`POST /v1/workflows/${SCORING.id}/executions`, problem(409, 'scope_already_delivered', { overlapping: [OVERLAP] }));
    const onOpenExecution = vi.fn();
    const { user } = renderOverview({ onOpenExecution, onOpenExecutions: vi.fn() });

    await user.click(await screen.findByRole('button', { name: 'Executar lote' }));
    const dialog = await screen.findByRole('dialog', { name: 'Executar lote' });
    await within(dialog).findByText('Versão 1');
    await user.click(within(dialog).getByRole('button', { name: 'Executar lote' }));
    await user.click(await within(dialog).findByRole('button', { name: /Abrir a execução de/ }));

    expect(onOpenExecution).toHaveBeenCalledWith(OVERLAP.id);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('sem executions.view, a nota lista as execuções sem link (o painel não abriria)', async () => {
    api = simulateApi(['workflows.view', 'executions.trigger']);
    api.respond(DETAIL, json(SCORING));
    api.respond(DEFINITION, json(versionDefinitionOf()));
    api.respond(`POST /v1/workflows/${SCORING.id}/executions`, problem(409, 'scope_already_delivered', { overlapping: [OVERLAP] }));
    const { user } = renderOverview({ onOpenExecution: vi.fn(), onOpenExecutions: vi.fn() });

    await user.click(await screen.findByRole('button', { name: 'Executar lote' }));
    const dialog = await screen.findByRole('dialog', { name: 'Executar lote' });
    await within(dialog).findByText('Versão 1');
    await user.click(within(dialog).getByRole('button', { name: 'Executar lote' }));

    expect(await within(dialog).findByText('Este escopo já foi entregue')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Abrir a execução de/ })).not.toBeInTheDocument();
  });
});

describe('Visão geral do workflow: o rascunho e a versão aberta', () => {
  const SUBMITTER = ['workflows.view', 'workflows.edit', 'versions.submit'];
  /** The draft at revision 3 with one problem. */
  const WITH_PROBLEM = { ...SCORING, draft: { ...SCORING.draft, problem_count: 1 } };

  /** The run of the tests of the draft (revision 3) the editor left in the cache, with the given counts. */
  function runOf(failed: number, invalid = 0) {
    return {
      target: { kind: 'draft', revision: 3, version: null },
      ran_at: SCORING.draft.updated_at,
      summary: { total: 5, passed: 5 - failed - invalid, failed, invalid },
      results: [],
    };
  }

  function cachedRun(failed: number) {
    const queryClient = testQueryClient();
    queryClient.setQueryData(['test-cases', SCORING.id, 'run', 3], runOf(failed));
    return queryClient;
  }

  it('com 1 problema e 1 teste falhando (a rodada do editor), mostra os dois e o motivo do bloqueio do envio', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(DETAIL, json(WITH_PROBLEM));
    renderScreen(<WorkflowOverview workflowId={SCORING.id} onOpenEditor={vi.fn()} />, cachedRun(1));
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    const draft = section('Rascunho');
    expect(within(draft).getByText('1 problema · 1 teste falhando')).toHaveClass('fc-badge-red');
    expect(within(draft).getByText('Resolva 1 problema e 1 teste para enviar')).toBeInTheDocument();
  });

  it('só testes falhando: "2 testes falhando" e "Resolva 2 testes para enviar"', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(DETAIL, json(SCORING));
    const queryClient = testQueryClient();
    queryClient.setQueryData(['test-cases', SCORING.id, 'run', 3], runOf(2));
    renderScreen(<WorkflowOverview workflowId={SCORING.id} onOpenEditor={vi.fn()} />, queryClient);
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    const draft = section('Rascunho');
    expect(within(draft).getByText('2 testes falhando')).toHaveClass('fc-badge-red');
    expect(within(draft).getByText('Resolva 2 testes para enviar')).toBeInTheDocument();
  });

  it('sem a rodada do editor, só os problemas aparecem: nenhuma rodada é pedida à API', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(DETAIL, json(WITH_PROBLEM));
    renderOverview();
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    const draft = section('Rascunho');
    expect(within(draft).getByText('1 problema')).toBeInTheDocument();
    expect(within(draft).getByText('Resolva 1 problema para enviar')).toBeInTheDocument();
    expect(api.callsTo(`POST /v1/workflows/${SCORING.id}/draft/test-runs`)).toHaveLength(0);
  });

  it('sem versions.submit, o motivo do bloqueio não aparece, mas o selo continua', async () => {
    api.respond(DETAIL, json(WITH_PROBLEM));
    renderOverview();
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    const draft = section('Rascunho');
    expect(within(draft).getByText('1 problema')).toBeInTheDocument();
    expect(within(draft).queryByText(/para enviar/)).not.toBeInTheDocument();
  });

  it('com a v3 em revisão, mostra "v3 em revisão" como link e o motivo "A versão 3 ainda está em revisão."', async () => {
    api = simulateApi(SUBMITTER);
    api.respond(DETAIL, json({ ...SCORING, open_version: { number: 3, status: 'in_review' } }));
    const onOpenVersion = vi.fn();
    const { user } = renderOverview({ onOpenVersion });
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    const draft = section('Rascunho');
    expect(within(draft).getByText('A versão 3 ainda está em revisão.')).toBeInTheDocument();
    await user.click(within(draft).getByRole('button', { name: 'v3 em revisão' }));
    expect(onOpenVersion).toHaveBeenCalledWith(3);
  });

  it('com a v3 aprovada, diz "v3 aprovada"; sem onOpenVersion, é texto', async () => {
    api.respond(DETAIL, json({ ...SCORING, open_version: { number: 3, status: 'approved' } }));
    renderOverview();
    await screen.findByRole('heading', { level: 1, name: 'Pontuação de exemplo' });

    const draft = section('Rascunho');
    expect(within(draft).getByText('v3 aprovada')).toBeInTheDocument();
    expect(within(draft).queryByRole('button', { name: /v3/ })).not.toBeInTheDocument();
  });
});

describe('Visão geral do workflow: Executar lote na versão publicada', () => {
  const OPERATOR = ['workflows.view', 'executions.view', 'executions.trigger'];
  const TRIGGER = `POST /v1/workflows/${SCORING.id}/executions`;

  it('sem versão publicada, o Executar lote fica desabilitado com "Publique uma versão para executar o lote."', async () => {
    api = simulateApi(OPERATOR);
    api.respond(DETAIL, json(WITHOUT_PUBLISHED));
    const { user } = renderOverview({ onOpenExecution: vi.fn(), onOpenExecutions: vi.fn() });

    await waitFor(() => expect(screen.getByRole('button', { name: 'Executar lote' })).toHaveAttribute('aria-disabled', 'true'));
    const button = screen.getByRole('button', { name: 'Executar lote' });
    expect(button).toHaveAccessibleDescription('Publique uma versão para executar o lote.');
    await user.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('com a v2 publicada, o diálogo diz "Versão 2" e o envio leva { version: 2, … }', async () => {
    api = simulateApi(OPERATOR);
    api.respond(DETAIL, json(PUBLISHED_V2));
    api.respond(`GET /v1/workflows/${SCORING.id}/versions/2/definition`, json(versionDefinitionOf()));
    api.respond(TRIGGER, json({ id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c06' }, 202));
    const onOpenExecution = vi.fn();
    const { user } = renderOverview({ onOpenExecution, onOpenExecutions: vi.fn() });

    await user.click(await screen.findByRole('button', { name: 'Executar lote' }));
    const dialog = await screen.findByRole('dialog', { name: 'Executar lote' });
    expect(await within(dialog).findByText('Versão 2')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Executar lote' }));

    await waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith('6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c06'));
    expect(JSON.parse(await api.callsTo(TRIGGER)[0]!.clone().text())).toEqual({ version: 2, parameters: {}, confirm_overlap: false });
  });

  it('published_version_changed: "A versão publicada mudou para a v3. Confira e execute de novo." e o diálogo recarrega na v3', async () => {
    api = simulateApi(OPERATOR);
    const v3 = { ...PUBLISHED_V2, published_version: { ...PUBLISHED_V2.published_version, number: 3, message: 'Corrige a meta' } };
    // The Overview (which hands the version to the button) and the dialog read the workflow; the third read, after the 409, brings the v3.
    api.respond(DETAIL, json(PUBLISHED_V2), json(PUBLISHED_V2), json(v3));
    api.respond(`GET /v1/workflows/${SCORING.id}/versions/2/definition`, json(versionDefinitionOf()));
    api.respond(`GET /v1/workflows/${SCORING.id}/versions/3/definition`, json(versionDefinitionOf()));
    api.respond(TRIGGER, problem(409, 'published_version_changed', { current_version: 3 }));
    const { user } = renderOverview({ onOpenExecution: vi.fn(), onOpenExecutions: vi.fn() });

    await user.click(await screen.findByRole('button', { name: 'Executar lote' }));
    const dialog = await screen.findByRole('dialog', { name: 'Executar lote' });
    await within(dialog).findByText('Versão 2');
    expect(api.callsTo(DETAIL)).toHaveLength(2);
    await user.click(within(dialog).getByRole('button', { name: 'Executar lote' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('A versão publicada mudou para a v3. Confira e execute de novo.');
    expect(await within(dialog).findByText('Versão 3')).toBeInTheDocument();
  });
});
