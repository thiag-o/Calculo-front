import { focusManager, type QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VIEWER_PERMISSIONS,
  WORKFLOW_ID,
  execution,
  json,
  parameter,
  problem,
  publishedWorkflow,
  renderScreen,
  savedDraft,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { clearSessionData, currentSession } from '../../session';
import { publishedVersionKey } from './queries';
import { TriggerExecution } from '.';
import type { OverlappingExecution } from './messages';

const DEFINITION = `GET /v1/workflows/${WORKFLOW_ID}/versions/1/definition`;
const WORKFLOW = `GET /v1/workflows/${WORKFLOW_ID}`;
const TRIGGER = `POST /v1/workflows/${WORKFLOW_ID}/executions`;

const PERIOD = parameter('periodo', 'period', { required: true, default: { kind: 'relative', value: 'previous_month' } });
const GOAL = parameter('meta_minima', 'decimal', { scale: 2 });

/** The frozen definition of the published version (v1), with the declared parameters (contract `WorkflowVersionDefinition`). */
function versionDefinition(parameters: Parameters<typeof savedDraft>[1] = []) {
  return json({ draft_revision: 5, definition: savedDraft(5, parameters).definition });
}

/** The number of the published version the shared workflow query holds now (the live one, not the one the dialog pinned). */
function publishedNumberInCache(queryClient: QueryClient): number | undefined {
  return queryClient.getQueryData<{ published_version: { number: number } | null }>(publishedVersionKey(WORKFLOW_ID))?.published_version
    ?.number;
}

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
  api.respond(WORKFLOW, json(publishedWorkflow()));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function bodyOf(request: Request): Promise<unknown> {
  return JSON.parse(await request.clone().text());
}

/** An execution of the same scope (a `scope_already_delivered` row), by the day it was created. */
function overlapping(day: number): OverlappingExecution {
  return {
    id: `6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c0${day}`,
    status: 'completed',
    created_at: `2026-11-0${day}T05:00:00Z`,
    finished_at: `2026-11-0${day}T05:09:30Z`,
    triggered_by: { id: 'b1b2c3d4-0000-4000-8000-000000000002', name: 'Maria Souza' },
    schedule: null,
  };
}

function renderTrigger(props: { onTriggered?: () => void; onOpenExecution?: (id: string) => void } = {}) {
  const onTriggered = props.onTriggered ?? vi.fn();
  const screenResult = renderScreen(
    <TriggerExecution
      workflowId={WORKFLOW_ID}
      onTriggered={onTriggered}
      onOpenExecution={props.onOpenExecution}
    />,
  );
  return { ...screenResult, onTriggered };
}

async function openDialog(user: ReturnType<typeof renderScreen>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Executar lote' }));
  return screen.findByRole('dialog', { name: 'Executar lote' });
}

const confirmButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Executar lote' });

describe('Executar lote: botão', () => {
  it('sem executions.trigger, o botão não aparece', async () => {
    api = simulateApi(VIEWER_PERMISSIONS);
    const { queryClient } = renderTrigger();

    // The session arrived (with its permissions) and the button still is not there.
    await waitFor(() => expect(currentSession(queryClient)).toBeDefined());
    expect(screen.queryByRole('button', { name: 'Executar lote' })).not.toBeInTheDocument();
  });

  it('sem workflows.view, o botão não aparece e o workflow não é lido', async () => {
    api = simulateApi(['executions.view', 'executions.trigger']);
    const { queryClient } = renderTrigger();

    await waitFor(() => expect(currentSession(queryClient)).toBeDefined());
    expect(screen.queryByRole('button', { name: 'Executar lote' })).not.toBeInTheDocument();
    expect(api.callsTo(WORKFLOW)).toHaveLength(0);
  });

  it('sem versão publicada, o botão fica desabilitado com "Publique uma versão para executar o lote." e não abre o diálogo', async () => {
    api.respond(WORKFLOW, json({ ...publishedWorkflow(), published_version: null }));
    const { user } = renderTrigger();

    // The button is drawn again once it has the reason: it is looked up again.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Executar lote' })).toHaveAttribute('aria-disabled', 'true'));
    const button = screen.getByRole('button', { name: 'Executar lote' });
    expect(button).toHaveAccessibleDescription('Publique uma versão para executar o lote.');
    await user.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.callsTo(TRIGGER)).toHaveLength(0);
  });

  it('com versão publicada, o botão está habilitado', async () => {
    renderTrigger();

    const button = await screen.findByRole('button', { name: 'Executar lote' });
    await waitFor(() => expect(api.callsTo(WORKFLOW)).toHaveLength(1));
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it('Cancelar fecha sem disparar e devolve o foco ao botão', async () => {
    api.respond(DEFINITION, versionDefinition());
    const { user, onTriggered } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Executar lote' })).toHaveFocus();
    expect(api.callsTo(TRIGGER)).toHaveLength(0);
    expect(onTriggered).not.toHaveBeenCalled();
  });
});

describe('Executar lote: diálogo', () => {
  it('mostra "Versão 1" e os parâmetros dela com os padrões, envia e abre o painel da execução nova', async () => {
    const created = execution({ id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c06' });
    api.respond(DEFINITION, versionDefinition([PERIOD, GOAL]));
    api.respond(TRIGGER, json(created, 202));
    const { user, onTriggered } = renderTrigger();
    const dialog = await openDialog(user);

    expect(await within(dialog).findByText('Versão 1')).toBeInTheDocument();
    expect(within(dialog).getByText('Primeira versão')).toBeInTheDocument();
    expect(
      within(dialog).getByText('Executa a versão publicada. Mudanças feitas no rascunho depois não entram nesta execução.'),
    ).toBeInTheDocument();
    // The relative default by its label (E6-19); the back resolves it.
    expect(within(within(dialog).getByRole('group', { name: 'periodo' })).getByText('Mês anterior')).toBeInTheDocument();
    await user.click(within(dialog).getByLabelText('meta_minima'));
    await user.paste('1.500,5');

    await user.click(confirmButton(dialog));

    await waitFor(() => expect(onTriggered).toHaveBeenCalledWith(created));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await bodyOf(api.callsTo(TRIGGER)[0]!)).toEqual({ version: 1, parameters: { meta_minima: '1500.5' }, confirm_overlap: false });
  });

  it('envia a versão publicada (version 1) e nunca a revisão do rascunho', async () => {
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, json(execution(), 202));
    const { user, onTriggered } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    await user.click(confirmButton(dialog));

    await waitFor(() => expect(onTriggered).toHaveBeenCalledTimes(1));
    const body = await bodyOf(api.callsTo(TRIGGER)[0]!);
    expect(body).toHaveProperty('version', 1);
    expect(body).not.toHaveProperty('revision');
  });

  it('lê os parâmetros da definição congelada da versão, nunca do rascunho', async () => {
    api.respond(DEFINITION, versionDefinition([GOAL]));
    const { user } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    expect(within(dialog).getByLabelText('meta_minima')).toBeInTheDocument();
    expect(api.callsTo(`GET /v1/workflows/${WORKFLOW_ID}/draft`)).toHaveLength(0);
  });

  it('com a versão 2 publicada, diz "Versão 2", lê a definição dela e envia { version: 2, … }', async () => {
    const person = { id: 'b1b2c3d4-0000-4000-8000-000000000002', name: 'Maria Souza' };
    api.respond(
      WORKFLOW,
      json({
        ...publishedWorkflow(),
        published_version: { number: 2, message: 'Ajusta multiplicador de PE para 1,25', published_at: '2026-11-20T15:00:00Z', published_by: person },
      }),
    );
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`, versionDefinition([GOAL]));
    api.respond(TRIGGER, json(execution(), 202));
    const { user, onTriggered } = renderTrigger();
    const dialog = await openDialog(user);

    expect(await within(dialog).findByText('Versão 2')).toBeInTheDocument();
    expect(within(dialog).getByText('Ajusta multiplicador de PE para 1,25')).toBeInTheDocument();
    await user.click(confirmButton(dialog));

    await waitFor(() => expect(onTriggered).toHaveBeenCalledTimes(1));
    expect(await bodyOf(api.callsTo(TRIGGER)[0]!)).toEqual({ version: 2, parameters: {}, confirm_overlap: false });
  });

  it('enquanto lê a versão publicada, o botão fica desabilitado com o motivo', async () => {
    let release: (response: Response) => void = () => {};
    api.respond(DEFINITION, new Promise<Response>((resolve) => (release = resolve)));
    const { user } = renderTrigger();
    const dialog = await openDialog(user);

    expect(within(dialog).getByText('Carregando a versão publicada')).toBeInTheDocument();
    expect(confirmButton(dialog)).toHaveAttribute('aria-disabled', 'true');
    expect(confirmButton(dialog)).toHaveAccessibleDescription('Aguarde a leitura da versão publicada');

    release(versionDefinition());
    await within(dialog).findByText('Versão 1');
    expect(confirmButton(dialog)).not.toHaveAttribute('aria-disabled');
  });

  it('não lendo a versão publicada, explica e "Tentar de novo" lê outra vez', async () => {
    api.respond(DEFINITION, problem(404, 'not_found'), versionDefinition());
    const { user } = renderTrigger();
    const dialog = await openDialog(user);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Este workflow não existe mais');
    expect(confirmButton(dialog)).toHaveAccessibleDescription('Não foi possível ler a versão publicada');

    await user.click(within(dialog).getByRole('button', { name: 'Tentar de novo' }));
    expect(await within(dialog).findByText('Versão 1')).toBeInTheDocument();
  });

  it('o rascunho com problemas não impede o lote: a versão publicada nunca tem problemas', async () => {
    api.respond(WORKFLOW, json({ ...publishedWorkflow(), draft: { ...publishedWorkflow().draft, problem_count: 3 } }));
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, json(execution(), 202));
    const { user, onTriggered } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    expect(within(dialog).queryByText(/problema/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Ver problemas' })).not.toBeInTheDocument();
    await user.click(confirmButton(dialog));
    await waitFor(() => expect(onTriggered).toHaveBeenCalledTimes(1));
  });

  it('o workflow perde a versão publicada: o diálogo só sabe pelo 409 do envio, e então o botão fica desabilitado com o motivo', async () => {
    api.respond(WORKFLOW, json(publishedWorkflow()), json(publishedWorkflow()), json({ ...publishedWorkflow(), published_version: null }));
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, problem(409, 'no_published_version'));
    const { user } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    await user.click(confirmButton(dialog));

    await waitFor(() => expect(confirmButton(dialog)).toHaveAccessibleDescription('Publique uma versão para executar o lote.'));
    expect(within(dialog).getByText('Este workflow não tem versão publicada')).toBeInTheDocument();
    await user.click(confirmButton(dialog));
    expect(api.callsTo(TRIGGER)).toHaveLength(1);
  });
});

describe('Executar lote: durante o envio', () => {
  /** Opens the dialog and sends, with the trigger answer held until `release`. */
  async function sendHeld() {
    let release: (response: Response) => void = () => {};
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, new Promise<Response>((resolve) => (release = resolve)));
    const rendered = renderTrigger();
    const dialog = await openDialog(rendered.user);
    await within(dialog).findByText('Versão 1');
    await rendered.user.click(confirmButton(dialog));
    await waitFor(() => expect(confirmButton(dialog)).toHaveAttribute('aria-busy', 'true'));
    return { ...rendered, dialog, release: (response: Response) => release(response) };
  }

  it('Cancelar fica desabilitado com o motivo e não fecha; ao responder, abre o painel', async () => {
    const created = execution();
    const { user, dialog, release, onTriggered } = await sendHeld();
    const cancel = within(dialog).getByRole('button', { name: 'Cancelar' });
    expect(cancel).toHaveAttribute('aria-disabled', 'true');
    expect(cancel).toHaveAccessibleDescription('Aguarde o envio do lote');

    await user.click(cancel);
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }));

    expect(screen.getByRole('dialog', { name: 'Executar lote' })).toBeInTheDocument();
    release(json(created, 202));
    await waitFor(() => expect(onTriggered).toHaveBeenCalledWith(created));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.callsTo(TRIGGER)).toHaveLength(1);
  });

  it('Esc não fecha; um segundo envio não sai', async () => {
    const created = execution();
    const { user, dialog, release, onTriggered } = await sendHeld();

    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Executar lote' })).toBeInTheDocument();
    await user.click(confirmButton(dialog));
    expect(api.callsTo(TRIGGER)).toHaveLength(1);

    release(json(created, 202));
    await waitFor(() => expect(onTriggered).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a resposta que chega depois de a sessão acabar não abre o painel', async () => {
    const { queryClient, release, onTriggered } = await sendHeld();

    act(() => clearSessionData(queryClient));
    release(json(execution(), 202));

    await waitFor(() => expect(confirmButton(screen.getByRole('dialog'))).not.toHaveAttribute('aria-busy'));
    expect(onTriggered).not.toHaveBeenCalled();
  });
});

describe('Executar lote: a versão publicada com o diálogo aberto', () => {
  it('uma leitura ao voltar o foco da janela devolve a v3, mas a versão e o que foi digitado continuam', async () => {
    const person = { id: 'b1b2c3d4-0000-4000-8000-000000000002', name: 'Maria Souza' };
    const v3 = { number: 3, message: 'Corrige a meta mínima', published_at: '2026-11-21T15:00:00Z', published_by: person };
    api.respond(WORKFLOW, json(publishedWorkflow()), json(publishedWorkflow()), json({ ...publishedWorkflow(), published_version: v3 }));
    api.respond(DEFINITION, versionDefinition([GOAL]));
    const { user, queryClient } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');
    await user.type(within(dialog).getByLabelText('meta_minima'), '12');

    try {
      await act(async () => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      // The v3 is in the cache (the live query has it), and the dialog still shows what it opened with.
      await waitFor(() => expect(publishedNumberInCache(queryClient)).toBe(3));
    } finally {
      focusManager.setFocused(undefined);
    }

    expect(within(dialog).getByText('Versão 1')).toBeInTheDocument();
    expect(within(dialog).queryByText('Versão 3')).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('meta_minima')).toHaveValue('12');
  });
});

describe('Executar lote: a versão que o diálogo fixa', () => {
  it('abre com a v1 em cache, mas fixa a v2 lida ao abrir: nunca mostra "Versão 1"', async () => {
    const person = { id: 'b1b2c3d4-0000-4000-8000-000000000002', name: 'Maria Souza' };
    const v2 = { number: 2, message: 'Segunda versão', published_at: '2026-11-21T15:00:00Z', published_by: person };
    // The button read the v1; the version published meanwhile comes with the read of the opening.
    api.respond(WORKFLOW, json(publishedWorkflow()), json({ ...publishedWorkflow(), published_version: v2 }));
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/1/definition`, versionDefinition());
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`, versionDefinition([GOAL]));
    const { user } = renderTrigger();
    const dialog = await openDialog(user);

    expect(await within(dialog).findByText('Versão 2')).toBeInTheDocument();
    expect(within(dialog).queryByText('Versão 1')).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('meta_minima')).toBeInTheDocument();
    expect(api.callsTo(`GET /v1/workflows/${WORKFLOW_ID}/versions/1/definition`)).toHaveLength(0);
  });

  it('o erro da definição é o que aparece, não o da leitura de fundo do workflow', async () => {
    api.respond(WORKFLOW, json(publishedWorkflow()), json(publishedWorkflow()), problem(500, 'internal_error', { detail: 'Falha do workflow' }));
    api.respond(DEFINITION, problem(404, 'not_found'));
    const { user } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByRole('alert');
    const readsBefore = api.callsTo(WORKFLOW).length;

    try {
      await act(async () => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      await waitFor(() => expect(api.callsTo(WORKFLOW).length).toBeGreaterThan(readsBefore));
    } finally {
      focusManager.setFocused(undefined);
    }

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Este workflow não existe mais. Ele pode ter sido removido por outra pessoa.');
    expect(alert).not.toHaveTextContent('Falha do workflow');
  });
});

describe('Executar lote: erros do disparo', () => {
  it('published_version_changed: diz a versão nova, recarrega o diálogo e o próximo envio usa a versão nova', async () => {
    const created = execution();
    const person = { id: 'b1b2c3d4-0000-4000-8000-000000000002', name: 'Maria Souza' };
    const v3 = { number: 3, message: 'Corrige a meta mínima', published_at: '2026-11-21T15:00:00Z', published_by: person };
    // The button reads the workflow, the dialog reads it again when it opens, and the 409 reads it a third time.
    api.respond(WORKFLOW, json(publishedWorkflow()), json(publishedWorkflow()), json({ ...publishedWorkflow(), published_version: v3 }));
    api.respond(DEFINITION, versionDefinition());
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/3/definition`, versionDefinition([GOAL]));
    api.respond(TRIGGER, problem(409, 'published_version_changed', { current_version: 3 }), json(created, 202));
    const { user, onTriggered } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    await user.click(confirmButton(dialog));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('A versão publicada mudou para a v3. Confira e execute de novo.');
    expect(await within(dialog).findByText('Versão 3')).toBeInTheDocument();
    expect(within(dialog).getByText('Corrige a meta mínima')).toBeInTheDocument();
    // The form now has the parameters of the new version.
    expect(within(dialog).getByLabelText('meta_minima')).toBeInTheDocument();
    expect(onTriggered).not.toHaveBeenCalled();

    await user.click(confirmButton(dialog));
    await waitFor(() => expect(onTriggered).toHaveBeenCalledWith(created));
    expect(await bodyOf(api.callsTo(TRIGGER)[1]!)).toEqual({ version: 3, parameters: {}, confirm_overlap: false });
  });

  it('no_published_version: diz que falta a versão publicada e desabilita o botão com o motivo', async () => {
    api.respond(WORKFLOW, json(publishedWorkflow()), json(publishedWorkflow()), json({ ...publishedWorkflow(), published_version: null }));
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, problem(409, 'no_published_version'));
    const { user, onTriggered } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    await user.click(confirmButton(dialog));

    await waitFor(() => expect(confirmButton(dialog)).toHaveAccessibleDescription('Publique uma versão para executar o lote.'));
    expect(onTriggered).not.toHaveBeenCalled();
  });

  it('no_batch_source: explica que falta a fonte do lote e o que fazer', async () => {
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, problem(409, 'no_batch_source'));
    const { user, onTriggered } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    await user.click(confirmButton(dialog));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Este workflow não tem fonte do lote');
    expect(alert).toHaveTextContent('Escolha a fonte do lote no painel do workflow, salve e execute de novo.');
    expect(onTriggered).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(api.callsTo(DEFINITION)).toHaveLength(1);
  });

  it('missing_parameter: o erro cai no campo do parâmetro, sem nota', async () => {
    api.respond(DEFINITION, versionDefinition([GOAL]));
    api.respond(TRIGGER, problem(422, 'missing_parameter', { fields: { meta_minima: 'Informe um valor; o parâmetro é obrigatório e não tem padrão.' } }));
    const { user } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    await user.click(confirmButton(dialog));

    await waitFor(() =>
      expect(within(dialog).getByLabelText('meta_minima')).toHaveAccessibleDescription(
        expect.stringContaining('Informe um valor; o parâmetro é obrigatório e não tem padrão.'),
      ),
    );
    expect(within(dialog).queryByRole('alert', { name: /Não foi possível executar/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByText('Não foi possível executar o lote')).not.toBeInTheDocument();
  });

  it('scope_already_delivered não sai como erro: vira a nota do escopo, sem fechar o diálogo', async () => {
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, problem(409, 'scope_already_delivered', { overlapping: [overlapping(1)] }));
    const { user, onTriggered } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    await user.click(confirmButton(dialog));

    expect(await within(dialog).findByText('Este escopo já foi entregue')).toBeInTheDocument();
    expect(within(dialog).getByText(/Executar de novo entrega tudo outra vez, com uma revisão nova/)).toBeInTheDocument();
    expect(within(dialog).queryByText('Não foi possível executar o lote')).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
    expect(within(dialog).getByText('Entregue')).toBeInTheDocument();
    expect(within(dialog).getByText('por Maria Souza')).toBeInTheDocument();
    expect(onTriggered).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Executar lote' })).toBeInTheDocument();
  });

  it('scope_already_delivered com cinco execuções: lista as cinco e "Agendada" quando ninguém disparou', async () => {
    const five = [1, 2, 3, 4].map((day) => overlapping(day));
    five.push({ ...overlapping(5), triggered_by: null, schedule: { id: 'a1b2c3d4-0000-4000-8000-000000000001', name: 'Fechamento mensal' } });
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, problem(409, 'scope_already_delivered', { overlapping: five }));
    const { user } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    await user.click(confirmButton(dialog));

    expect(await within(dialog).findAllByRole('listitem')).toHaveLength(5);
    expect(within(dialog).getByText('Agendada (Fechamento mensal)')).toBeInTheDocument();
    expect(within(dialog).getAllByText('por Maria Souza')).toHaveLength(4);
  });

  it('Executar lote de novo envia confirm_overlap: true e abre o painel da execução nova', async () => {
    const created = execution({ id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c07' });
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, problem(409, 'scope_already_delivered', { overlapping: [overlapping(1)] }), json(created, 202));
    const { user, onTriggered } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');
    await user.click(confirmButton(dialog));
    await within(dialog).findByText('Este escopo já foi entregue');

    await user.click(confirmButton(dialog));

    await waitFor(() => expect(onTriggered).toHaveBeenCalledWith(created));
    expect(await bodyOf(api.callsTo(TRIGGER)[0]!)).toEqual({ version: 1, parameters: {}, confirm_overlap: false });
    expect(await bodyOf(api.callsTo(TRIGGER)[1]!)).toEqual({ version: 1, parameters: {}, confirm_overlap: true });
  });

  it('mudar um parâmetro tira a nota e o próximo envio pergunta de novo (confirm_overlap: false)', async () => {
    api.respond(DEFINITION, versionDefinition([GOAL]));
    api.respond(TRIGGER, problem(409, 'scope_already_delivered', { overlapping: [overlapping(1)] }), json(execution(), 202));
    const { user } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');
    await user.click(confirmButton(dialog));
    await within(dialog).findByText('Este escopo já foi entregue');

    await user.click(within(dialog).getByLabelText('meta_minima'));
    await user.paste('200');

    expect(within(dialog).queryByText('Este escopo já foi entregue')).not.toBeInTheDocument();
    await user.click(confirmButton(dialog));
    await waitFor(() => expect(api.callsTo(TRIGGER)).toHaveLength(2));
    expect(await bodyOf(api.callsTo(TRIGGER)[1]!)).toEqual({ version: 1, parameters: { meta_minima: '200' }, confirm_overlap: false });
  });

  it('o link da execução fecha o diálogo e abre o painel dela', async () => {
    const onOpenExecution = vi.fn();
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, problem(409, 'scope_already_delivered', { overlapping: [overlapping(1), overlapping(2)] }));
    const { user, onTriggered } = renderTrigger({ onOpenExecution });
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');
    await user.click(confirmButton(dialog));

    const links = await within(dialog).findAllByRole('button', { name: /Abrir a execução de/ });
    expect(links).toHaveLength(2);
    await user.click(links[1]!);

    expect(onOpenExecution).toHaveBeenCalledWith(overlapping(2).id);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onTriggered).not.toHaveBeenCalled();
  });

  it('a data de cada execução da nota é "dd/mm às hh:mm", sem ano nem segundos (estilos §10)', async () => {
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, problem(409, 'scope_already_delivered', { overlapping: [overlapping(1)] }));
    const { user } = renderTrigger({ onOpenExecution: vi.fn() });
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');
    await user.click(confirmButton(dialog));

    const link = await within(dialog).findByRole('button', { name: /Abrir a execução de/ });
    expect(link.getAttribute('aria-label')).toMatch(/^Abrir a execução de \d{2}\/\d{2} às \d{2}:\d{2}$/);
    expect(within(dialog).getByText(/^\d{2}\/\d{2} às \d{2}:\d{2}$/)).toBeInTheDocument();
  });

  it('sem onOpenExecution, as execuções aparecem sem link', async () => {
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, problem(409, 'scope_already_delivered', { overlapping: [overlapping(1)] }));
    const { user } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');
    await user.click(confirmButton(dialog));

    expect(await within(dialog).findAllByRole('listitem')).toHaveLength(1);
    expect(within(dialog).queryByRole('button', { name: /Abrir a execução de/ })).not.toBeInTheDocument();
  });

  it('sem permissão no disparo: diz o que fazer', async () => {
    api.respond(DEFINITION, versionDefinition());
    api.respond(TRIGGER, problem(403, 'no_permission'));
    const { user } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');

    await user.click(confirmButton(dialog));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Você não tem permissão para executar este workflow');
    // Only the 409 about the version read the workflow again.
    expect(api.callsTo(DEFINITION)).toHaveLength(1);
  });
});

describe('Executar lote: a nota de sobreposição e o sinal do formulário', () => {
  it('passar pelo campo sem mudar o valor não tira a nota (só uma mudança de parâmetro tira)', async () => {
    api.respond(DEFINITION, versionDefinition([GOAL]));
    api.respond(TRIGGER, problem(409, 'scope_already_delivered', { overlapping: [overlapping(1)] }));
    const { user } = renderTrigger();
    const dialog = await openDialog(user);
    await within(dialog).findByText('Versão 1');
    await user.click(confirmButton(dialog));
    await within(dialog).findByText('Este escopo já foi entregue');

    await user.click(within(dialog).getByLabelText('meta_minima'));
    await user.tab();

    expect(within(dialog).getByText('Este escopo já foi entregue')).toBeInTheDocument();
  });
});
