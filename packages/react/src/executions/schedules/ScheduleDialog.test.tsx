import { focusManager, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CREATE,
  DEFINITION,
  LIST,
  SCHEDULER_PERMISSIONS,
  WORKFLOW,
  WORKFLOW_ID,
  bodyOf,
  json,
  parameter,
  problem,
  renderScreen,
  schedule,
  schedulePage,
  simulateApi,
  update,
  versionDefinition,
  workflowPublishedAt,
  workflowWithoutPublished,
} from './schedules.test-support';
import { publishedVersionKey } from '../trigger/queries';
import { ScheduleDialog, ScheduleList } from '.';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PARAMETERS = [parameter('periodo', 'period'), parameter('regiao', 'text')];

/** The Operator who schedules, on a workflow with the version 1 published and the given declared parameters. */
function prepare(parameters = PARAMETERS) {
  const api = simulateApi(SCHEDULER_PERMISSIONS);
  api.respond(WORKFLOW, workflowPublishedAt(1));
  api.respond(DEFINITION, versionDefinition(parameters));
  return api;
}

function renderNew(onSaved = vi.fn()) {
  const screenParts = renderScreen(<ScheduleDialog workflowId={WORKFLOW_ID} timeZone="America/Sao_Paulo" onClose={vi.fn()} onSaved={onSaved} />);
  return { ...screenParts, onSaved };
}

/** The number of the published version the shared workflow query holds now (the live one, not the one the dialog pinned). */
function publishedNumberInCache(queryClient: QueryClient): number | undefined {
  return queryClient.getQueryData<{ published_version: { number: number } | null }>(publishedVersionKey(WORKFLOW_ID))?.published_version
    ?.number;
}

const dialog = () => screen.getByRole('dialog');
const save = () => within(dialog()).getByRole('button', { name: 'Salvar' });

async function typeInto(user: UserEvent, label: string, text: string) {
  const field = within(dialog()).getByLabelText(label);
  await user.clear(field);
  await user.click(field);
  await user.paste(text);
}

async function chooseRelative(user: UserEvent, name: string, label: string) {
  await user.click(within(screen.getByRole('radiogroup', { name: `Valor de ${name}` })).getByRole('radio', { name: 'Relativo' }));
  await user.click(screen.getByRole('combobox', { name }));
  await user.click(await screen.findByRole('option', { name: label }));
}

describe('Agendamentos: Novo agendamento', () => {
  it('pela lista do workflow: abre o diálogo com "Roda a versão publicada (hoje v1)" e o fuso como texto; Salvar cria e fecha', async () => {
    const api = prepare();
    const created = schedule({ name: 'Diário' });
    api.respond(LIST, schedulePage([schedule()]), schedulePage([schedule(), created]));
    api.respond(CREATE, json(created, 201));
    const { user } = renderScreen(<ScheduleList workflowId={WORKFLOW_ID} />);

    await user.click(await screen.findByRole('button', { name: 'Novo agendamento' }));
    expect(await within(dialog()).findByText('Roda a versão publicada (hoje v1)')).toBeInTheDocument();
    expect(within(dialog()).getByText('Horário de America/Sao_Paulo')).toBeInTheDocument();
    expect(within(dialog()).getByRole('switch', { name: 'Ativo' })).toBeChecked();

    await typeInto(user, 'Nome', 'Diário');
    await typeInto(user, 'Horário', '6:30');
    await chooseRelative(user, 'periodo', 'Mês anterior');
    await typeInto(user, 'regiao', 'Sul');
    await user.click(save());

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await bodyOf(api.callsTo(CREATE)[0]!)).toEqual({
      name: 'Diário',
      enabled: true,
      recurrence: { kind: 'daily', time: '06:30' },
      parameters: { periodo: { kind: 'relative', value: 'previous_month' }, regiao: { kind: 'fixed', value: 'Sul' } },
    });
    expect(await screen.findByText('Diário')).toBeInTheDocument();
  });

  it('semanal, com o período fixo e desativado', async () => {
    const api = prepare();
    api.respond(CREATE, json(schedule(), 201));
    const { user, onSaved } = renderNew();

    await within(await screen.findByRole('dialog')).findByText('Roda a versão publicada (hoje v1)');
    await typeInto(user, 'Nome', 'Conferência');
    await user.click(within(dialog()).getByRole('radio', { name: 'Semanal' }));
    // Monday is already chosen; Thursday joins it.
    expect(within(dialog()).getByRole('checkbox', { name: 'Segunda' })).toBeChecked();
    await user.click(within(dialog()).getByRole('checkbox', { name: 'Quinta' }));
    await typeInto(user, 'Horário', '08:00');
    fireEvent.change(within(dialog()).getByLabelText('Início'), { target: { value: '2026-02-01' } });
    fireEvent.change(within(dialog()).getByLabelText('Fim'), { target: { value: '2026-02-28' } });
    await user.click(within(dialog()).getByRole('switch', { name: 'Ativo' }));
    await user.click(save());

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(await bodyOf(api.callsTo(CREATE)[0]!)).toEqual({
      name: 'Conferência',
      enabled: false,
      recurrence: { kind: 'weekly', time: '08:00', weekdays: [1, 4] },
      parameters: { periodo: { kind: 'fixed', value: { start: '2026-02-01', end: '2026-02-28' } } },
    });
  });

  it('mensal no último dia, com o período relativo e o texto fixo', async () => {
    const api = prepare();
    api.respond(CREATE, json(schedule(), 201));
    const { user, onSaved } = renderNew();

    await within(await screen.findByRole('dialog')).findByText('Roda a versão publicada (hoje v1)');
    await typeInto(user, 'Nome', 'Fim do mês');
    await user.click(within(dialog()).getByRole('radio', { name: 'Mensal' }));
    await user.click(within(dialog()).getByRole('combobox', { name: 'Dia do mês' }));
    await user.click(await screen.findByRole('option', { name: 'Último dia' }));
    await typeInto(user, 'Horário', '23:00');
    await chooseRelative(user, 'periodo', 'Mês atual');
    await typeInto(user, 'regiao', 'Norte');
    await user.click(save());

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(await bodyOf(api.callsTo(CREATE)[0]!)).toEqual({
      name: 'Fim do mês',
      enabled: true,
      recurrence: { kind: 'monthly', time: '23:00', day: 'last' },
      parameters: { periodo: { kind: 'relative', value: 'current_month' }, regiao: { kind: 'fixed', value: 'Norte' } },
    });
  });

  it('mensal num dia numerado', async () => {
    const api = prepare();
    api.respond(CREATE, json(schedule(), 201));
    const { user, onSaved } = renderNew();

    await within(await screen.findByRole('dialog')).findByText('Roda a versão publicada (hoje v1)');
    await typeInto(user, 'Nome', 'Fechamento mensal');
    await user.click(within(dialog()).getByRole('radio', { name: 'Mensal' }));
    await user.click(within(dialog()).getByRole('combobox', { name: 'Dia do mês' }));
    await user.click(await screen.findByRole('option', { name: '5' }));
    await typeInto(user, 'Horário', '02:00');
    await chooseRelative(user, 'periodo', 'Mês anterior');
    await user.click(save());

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(await bodyOf(api.callsTo(CREATE)[0]!)).toMatchObject({ recurrence: { kind: 'monthly', time: '02:00', day: 5 } });
  });

  it('confere os campos antes de enviar: nome, horário e dias da semana', async () => {
    const api = prepare();
    const { user } = renderNew();

    await within(await screen.findByRole('dialog')).findByText('Roda a versão publicada (hoje v1)');
    await user.click(within(dialog()).getByRole('radio', { name: 'Semanal' }));
    await user.click(within(dialog()).getByRole('checkbox', { name: 'Segunda' }));
    await typeInto(user, 'Horário', '25:00');
    await user.click(save());

    expect(within(dialog()).getByLabelText('Nome')).toHaveAccessibleDescription('Dê um nome ao agendamento.');
    expect(within(dialog()).getByLabelText('Horário')).toHaveAccessibleDescription(
      'Use o formato HH:MM, de 00:00 a 23:59. Horário de America/Sao_Paulo',
    );
    expect(within(dialog()).getByText('Escolha pelo menos um dia da semana.')).toBeInTheDocument();
    expect(api.callsTo(CREATE)).toHaveLength(0);
  });

  it('sem fuso conhecido (nenhum agendamento ainda): diz que é o fuso do sistema', async () => {
    prepare();
    renderScreen(<ScheduleDialog workflowId={WORKFLOW_ID} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(await screen.findByText('Horário do fuso configurado no sistema')).toBeInTheDocument();
  });

  it('o formulário lê os parâmetros da definição da versão publicada, e o rascunho nem é lido', async () => {
    const api = prepare([parameter('periodo', 'period')]);
    renderNew();

    await within(await screen.findByRole('dialog')).findByText('Roda a versão publicada (hoje v1)');
    expect(within(dialog()).getByRole('radiogroup', { name: 'Valor de periodo' })).toBeInTheDocument();
    expect(within(dialog()).queryByLabelText('regiao')).not.toBeInTheDocument();
    expect(api.callsTo(`GET /v1/workflows/${WORKFLOW_ID}/draft`)).toHaveLength(0);
  });

  it('mostra a versão publicada de hoje: com a v2 publicada, "hoje v2" e a definição da v2', async () => {
    const api = prepare();
    api.respond(WORKFLOW, workflowPublishedAt(2));
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`, versionDefinition(PARAMETERS));
    renderNew();

    expect(await within(await screen.findByRole('dialog')).findByText('Roda a versão publicada (hoje v2)')).toBeInTheDocument();
  });

  it('sem versão publicada: Salvar desabilitado com "Publique uma versão para executar o lote." e nada é enviado', async () => {
    const api = prepare();
    api.respond(WORKFLOW, workflowWithoutPublished());
    const { user } = renderNew();

    expect(await within(await screen.findByRole('dialog')).findByText('Este workflow não tem versão publicada')).toBeInTheDocument();
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog()).getByText('Publique uma versão para executar o lote.')).toBeInTheDocument();
    await user.click(save());
    expect(api.callsTo(CREATE)).toHaveLength(0);
  });

  it('erro ao ler a versão publicada: nota com Tentar de novo', async () => {
    const api = simulateApi(SCHEDULER_PERMISSIONS);
    api.respond(WORKFLOW, workflowPublishedAt(1));
    api.respond(DEFINITION, problem(500, 'internal_error'), versionDefinition(PARAMETERS));
    const { user } = renderNew();
    expect(await within(await screen.findByRole('alert')).findByText('Não foi possível ler a versão publicada')).toBeInTheDocument();
    await user.click(within(dialog()).getByRole('button', { name: 'Tentar de novo' }));
    expect(await within(dialog()).findByText('Roda a versão publicada (hoje v1)')).toBeInTheDocument();
  });
});

describe('Agendamentos: erros no lugar certo', () => {
  async function fillAndSave(user: UserEvent) {
    await within(await screen.findByRole('dialog')).findByText(/Roda a versão publicada/);
    await typeInto(user, 'Nome', 'Fechamento mensal');
    await typeInto(user, 'Horário', '02:00');
    await typeInto(user, 'regiao', 'Sul');
    await user.click(save());
  }

  it('schedule_name_taken: no campo Nome, e some ao mudar o nome', async () => {
    const api = prepare();
    api.respond(CREATE, problem(409, 'schedule_name_taken'));
    const { user } = renderNew();
    await fillAndSave(user);

    await waitFor(() =>
      expect(within(dialog()).getByLabelText('Nome')).toHaveAccessibleDescription(
        'Já existe um agendamento com esse nome neste workflow. Escolha outro nome.',
      ),
    );
    expect(within(dialog()).queryByText('Não foi possível salvar o agendamento')).not.toBeInTheDocument();
    await user.type(within(dialog()).getByLabelText('Nome'), ' 2');
    expect(within(dialog()).getByLabelText('Nome')).not.toHaveAccessibleDescription(/Já existe/);
  });

  it('too_many_schedules: nota no diálogo', async () => {
    const api = prepare();
    api.respond(CREATE, problem(409, 'too_many_schedules'));
    const { user } = renderNew();
    await fillAndSave(user);
    expect(await within(dialog()).findByText('Este workflow já tem 20 agendamentos')).toBeInTheDocument();
    expect(within(dialog()).getByText('Remova um agendamento que não serve mais para criar outro.')).toBeInTheDocument();
  });

  it('no_published_version: nota, lê o workflow de novo e Salvar fica desabilitado com o motivo', async () => {
    const api = prepare();
    api.respond(WORKFLOW, workflowPublishedAt(1), workflowWithoutPublished());
    api.respond(CREATE, problem(409, 'no_published_version'));
    const { user } = renderNew();
    await fillAndSave(user);

    await waitFor(() => expect(save()).toHaveAttribute('aria-disabled', 'true'));
    expect(save()).toHaveAccessibleDescription('Publique uma versão para executar o lote.');
  });

  it.each([
    ['missing_parameter', 'regiao', 'é obrigatório e não tem valor'],
    ['invalid_parameter', 'regiao', 'não é um texto válido'],
  ])('%s: no campo do parâmetro', async (code, name, message) => {
    const api = prepare();
    api.respond(CREATE, problem(422, code, { fields: { [name]: message } }));
    const { user } = renderNew();
    await fillAndSave(user);

    await waitFor(() => expect(within(dialog()).getByLabelText(name)).toHaveAccessibleDescription(expect.stringContaining(message)));
    expect(within(dialog()).queryByText('Não foi possível salvar o agendamento')).not.toBeInTheDocument();
  });

  it('invalid_data do horário: no campo Horário', async () => {
    const api = prepare();
    api.respond(CREATE, problem(422, 'invalid_data', { fields: { 'recurrence.time': 'Horário fora da forma HH:MM.' } }));
    const { user } = renderNew();
    await fillAndSave(user);
    await waitFor(() =>
      expect(within(dialog()).getByLabelText('Horário')).toHaveAccessibleDescription(expect.stringContaining('Horário fora da forma HH:MM.')),
    );
  });

  it('o diálogo fica travado durante o envio', async () => {
    const api = prepare();
    let release: (response: Response) => void = () => {};
    api.respond(CREATE, new Promise<Response>((resolve) => (release = resolve)));
    const onClose = vi.fn();
    const { user } = renderScreen(<ScheduleDialog workflowId={WORKFLOW_ID} onClose={onClose} onSaved={vi.fn()} />);
    await fillAndSave(user);

    await waitFor(() => expect(save()).toHaveAttribute('aria-busy', 'true'));
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(within(dialog()).getByRole('button', { name: 'Cancelar' })).toHaveAttribute('aria-disabled', 'true');
    release(json(schedule(), 201));
  });
});

describe('Agendamentos: editar', () => {
  const PERIOD_ONLY = [parameter('periodo', 'period')];

  async function openEdit(user: UserEvent) {
    await user.click(await screen.findByRole('button', { name: 'Mais ações para Fechamento mensal' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Editar agendamento' }));
    return screen.findByRole('dialog', { name: 'Editar agendamento' });
  }

  it('abre com o que está salvo, diz a versão publicada de hoje e envia o corpo sem revision', async () => {
    const api = prepare(PERIOD_ONLY);
    const item = schedule();
    api.respond(LIST, schedulePage([item]));
    api.respond(update(item.id), json({ ...item, name: 'Fechamento' }));
    const { user } = renderScreen(<ScheduleList workflowId={WORKFLOW_ID} />);

    const opened = await openEdit(user);
    expect(await within(opened).findByText('Roda a versão publicada (hoje v1)')).toBeInTheDocument();
    expect(within(opened).queryByRole('button', { name: 'Usar a revisão atual' })).not.toBeInTheDocument();
    expect(within(opened).getByLabelText('Nome')).toHaveValue('Fechamento mensal');
    expect(within(opened).getByLabelText('Horário')).toHaveValue('02:00');
    expect(within(opened).getByRole('radio', { name: 'Mensal' })).toBeChecked();
    expect(within(opened).getByRole('combobox', { name: 'Dia do mês' })).toHaveTextContent('1');
    expect(within(opened).getByRole('combobox', { name: 'periodo' })).toHaveTextContent('Mês anterior');

    await typeInto(user, 'Nome', 'Fechamento');
    await user.click(save());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const body = await bodyOf(api.callsTo(update(item.id))[0]!);
    expect(body).toEqual({
      name: 'Fechamento',
      enabled: true,
      recurrence: { kind: 'monthly', time: '02:00', day: 1 },
      parameters: { periodo: { kind: 'relative', value: 'previous_month' } },
    });
    expect(body).not.toHaveProperty('revision');
  });

  it('o rascunho andou depois do agendamento: nada muda, o agendamento roda a versão publicada', async () => {
    const api = prepare(PERIOD_ONLY);
    const item = schedule({ draft_revision: 42, current_draft_revision: 57 });
    api.respond(LIST, schedulePage([item]));
    const { user } = renderScreen(<ScheduleList workflowId={WORKFLOW_ID} />);

    const opened = await openEdit(user);
    expect(await within(opened).findByText('Roda a versão publicada (hoje v1)')).toBeInTheDocument();
    expect(within(opened).queryByText(/revisão/i)).not.toBeInTheDocument();
    expect(save()).not.toHaveAttribute('aria-disabled');
    expect(api.callsTo(`GET /v1/workflows/${WORKFLOW_ID}/draft`)).toHaveLength(0);
  });

  it('sem versão publicada, Salvar fica desabilitado com o motivo (alterar exige a publicada)', async () => {
    const api = prepare(PERIOD_ONLY);
    api.respond(WORKFLOW, workflowWithoutPublished());
    const item = schedule();
    api.respond(LIST, schedulePage([item]));
    const { user } = renderScreen(<ScheduleList workflowId={WORKFLOW_ID} />);

    const opened = await openEdit(user);
    expect(await within(opened).findByText('Este workflow não tem versão publicada')).toBeInTheDocument();
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(within(opened).getByText('Publique uma versão para executar o lote.')).toBeInTheDocument();
    expect(api.callsTo(update(item.id))).toHaveLength(0);
  });

  it('agendamento removido por outra pessoa: nota no diálogo', async () => {
    const api = prepare(PERIOD_ONLY);
    const item = schedule();
    api.respond(LIST, schedulePage([item]));
    api.respond(update(item.id), problem(404, 'not_found'));
    const { user } = renderScreen(<ScheduleList workflowId={WORKFLOW_ID} />);

    const opened = await openEdit(user);
    await within(opened).findByText('Roda a versão publicada (hoje v1)');
    await user.click(save());
    expect(
      await within(opened).findByText('Este agendamento não existe mais. Ele pode ter sido removido por outra pessoa.'),
    ).toBeInTheDocument();
  });
});

describe('Agendamentos: a versão publicada com o diálogo aberto', () => {
  it('uma leitura ao voltar o foco da janela devolve a v3, mas o formulário e o que foi digitado continuam', async () => {
    const api = simulateApi(SCHEDULER_PERMISSIONS);
    api.respond(WORKFLOW, workflowPublishedAt(1), workflowPublishedAt(3));
    api.respond(DEFINITION, versionDefinition(PARAMETERS));
    const { user, queryClient } = renderNew();
    await within(dialog()).findByText('Roda a versão publicada (hoje v1)');
    await typeInto(user, 'Nome', 'Diário');
    await typeInto(user, 'regiao', 'Sul');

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

    expect(within(dialog()).getByText('Roda a versão publicada (hoje v1)')).toBeInTheDocument();
    expect(within(dialog()).getByLabelText('Nome')).toHaveValue('Diário');
    expect(within(dialog()).getByLabelText('regiao')).toHaveValue('Sul');
    expect(save()).toBeEnabled();
  });
});
