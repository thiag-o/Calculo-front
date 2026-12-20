// **Ignorar com justificativa** in the panel (E11-21): the action on an error group (the body `{error_group, justification}`),
// the choice of records (the body `{result_keys}` with only the records with error), the short justification, the `409
// record_not_failed`, the badge in the list and in the drawer, the totals, the section **Ignorados**, the permission and
// the keyboard.
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import {
  OPERATOR_PERMISSIONS,
  completed,
  json,
  problem,
  renderScreen,
  session,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { executionKey } from '../api';
import { dateTime } from '../list/format';
import { ExecutionPanel } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c21';
const GET = `GET /v1/executions/${ID}`;
const RECORDS = `GET /v1/executions/${ID}/records`;
const RECORD = `GET /v1/executions/${ID}/records/rk_dismissed`;
const DISMISSALS = `GET /v1/executions/${ID}/dismissals`;
const DISMISS = `POST /v1/executions/${ID}/dismissals`;

const IGNORER_PERMISSIONS = [...OPERATOR_PERMISSIONS, 'errors.ignore', 'traces.view'];
const JUSTIFICATION = 'Item de teste, sem pontuação nesta campanha.';
const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };

type Execution = Schemas['Execution'];
type RecordSummary = Schemas['ExecutionRecordSummary'];

let api: SimulatedApi;

function start(permissions: readonly string[] = IGNORER_PERMISSIONS) {
  api = simulateApi(permissions);
  api.respond(RECORDS, json({ items: [], next_cursor: null }));
  api.respond(DISMISSALS, json({ items: [], next_cursor: null }));
}

beforeEach(() => start());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const TOTALS = { read: 600, ok: 580, ok_with_warnings: 10, error: 9, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 };
const GROUP = { node_id: 'fator', node_name: 'Fator da categoria', code: 'multiple_rows' as const, count: 9, paths: [] };
const OTHER_GROUP = { node_id: null, node_name: null, code: 'empty_row' as const, count: 2, paths: [] };

/** A batch finished with errors: 9 records in the group of the block `fator`. */
function withErrors(partial: Partial<Execution> = {}): Execution {
  return completed({
    id: ID,
    status: 'completed_with_errors',
    workflow_version: 1,
    totals: TOTALS,
    error_groups: [GROUP],
    ...partial,
  });
}

/** The same execution after one record was ignored. */
function afterDismissal(): Execution {
  return withErrors({ totals: { ...TOTALS, error: 8, dismissed: 1 }, error_groups: [{ ...GROUP, count: 8, paths: [] }] });
}

function record(index: number, partial: Partial<RecordSummary> = {}): RecordSummary {
  return {
    blocked_by: null,
    result_key: `rk_${index}`,
    record_key: { nf_id: String(index), item_seq: '1' },
    status: 'ok',
    error_node_id: null,
    error_code: null,
    error_path: null,
    ...partial,
  };
}

const failed = (index: number) => record(index, { status: 'error', error_node_id: 'fator', error_code: 'multiple_rows' });

function renderPanel(props: Partial<Parameters<typeof ExecutionPanel>[0]> = {}) {
  return renderScreen(<ExecutionPanel executionId={ID} {...props} />);
}

async function bodyOf(request: Request): Promise<unknown> {
  return JSON.parse(await request.clone().text());
}

async function write(user: ReturnType<typeof renderScreen>['user'], text: string) {
  await user.click(screen.getByRole('textbox', { name: 'Justificativa' }));
  await user.paste(text);
}

describe('Ignorar o grupo de erro', () => {
  it('abre o modal do grupo e envia {error_group, justification}; os totais, o grupo e a seção Ignorados se atualizam', async () => {
    api.respond(GET, json(withErrors()), json(afterDismissal()));
    api.respond(DISMISS, json({ dismissed: 1, totals: afterDismissal().totals }));
    api.respond(
      DISMISSALS,
      json({
        items: [
          {
            result_key: 'a'.repeat(64),
            record_key: { nota_id: '27', item_seq: '1' },
            justification: JUSTIFICATION,
            dismissed_by: ANA,
            dismissed_at: '2026-12-10T10:30:00Z',
          },
        ],
        next_cursor: null,
      }),
    );
    const { user } = renderPanel();

    // Before: no dismissed total and no section.
    const groups = await screen.findByRole('region', { name: 'Erros agrupados' });
    expect(screen.queryByText('Ignorados com justificativa')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Ignorados' })).not.toBeInTheDocument();

    await user.click(within(groups).getByRole('button', { name: /^Ignorar com justificativa os 9 registros de Fator da categoria/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 9 registros com erro?' });
    expect(dialog).toHaveAccessibleDescription('Não dá para desfazer. Fica registrado quem, quando e por quê.');
    expect(within(dialog).getByText('Os 9 registros do grupo Fator da categoria · multiple_rows.')).toBeInTheDocument();
    await write(user, JUSTIFICATION);
    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await bodyOf(api.callsTo(DISMISS)[0]!)).toEqual({
      error_group: { node_id: 'fator', code: 'multiple_rows' },
      justification: JUSTIFICATION,
    });

    // After: the totals say "1", the group counts 8 and the section lists who, when and why.
    const totals = await screen.findByRole('region', { name: 'Totais' });
    const total = await within(totals).findByText('Ignorados com justificativa');
    expect(total.parentElement).toHaveTextContent('1');
    expect(await screen.findByRole('button', { name: /Fator da categoria, multiple_rows: 8 registros/ })).toBeInTheDocument();
    const section = await screen.findByRole('region', { name: 'Ignorados' });
    expect(within(section).getByText('1 registro ignorado com justificativa')).toBeInTheDocument();
    expect(await within(section).findByText(JUSTIFICATION)).toBeInTheDocument();
    expect(within(section).getByText('nota_id 27 · item_seq 1')).toBeInTheDocument();
    expect(within(section).getByText('Ana Souza')).toBeInTheDocument();
    expect(within(section).getByText(dateTime('2026-12-10T10:30:00Z'))).toBeInTheDocument();
  });

  it('o título do modal do grupo acompanha a contagem atual, não a do momento em que abriu', async () => {
    api.respond(GET, json(withErrors()));
    const { user, queryClient } = renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Ignorar com justificativa os 9 registros/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 9 registros com erro?' });

    // Someone else dismissed one record of the group: the execution read again counts 8.
    act(() => queryClient.setQueryData(executionKey(ID), afterDismissal()));

    expect(await screen.findByRole('dialog', { name: 'Ignorar 8 registros com erro?' })).toBe(dialog);
    expect(within(dialog).getByText('Os 8 registros do grupo Fator da categoria · multiple_rows.')).toBeInTheDocument();
  });

  it('se a permissão de ignorar some com o modal aberto, ele fecha e o foco volta ao título do painel', async () => {
    api.respond(GET, json(withErrors()));
    const { user, queryClient } = renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Ignorar com justificativa os 9 registros/ }));
    await screen.findByRole('dialog', { name: 'Ignorar 9 registros com erro?' });

    act(() => queryClient.setQueryData(['session'], session([...OPERATOR_PERMISSIONS, 'traces.view'])));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // The button that opened the modal went with the permission: the focus goes to the title of the panel.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveFocus());
    // And it does not come back with the permission: the modal was closed, not hidden.
    act(() => queryClient.setQueryData(['session'], session(IGNORER_PERMISSIONS)));
    await screen.findByRole('button', { name: /^Ignorar com justificativa os 9 registros/ });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o grupo sem nó (fonte do lote) vai com node_id null', async () => {
    api.respond(GET, json(withErrors({ error_groups: [OTHER_GROUP] })));
    api.respond(DISMISS, json({ dismissed: 2, totals: { ...TOTALS, error: 7, dismissed: 2 } }));
    const { user } = renderPanel();

    await user.click(await screen.findByRole('button', { name: /^Ignorar com justificativa os 2 registros de Fonte do lote, empty_row/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 2 registros com erro?' });
    await write(user, JUSTIFICATION);
    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    await waitFor(() => expect(api.callsTo(DISMISS)).toHaveLength(1));
    expect(await bodyOf(api.callsTo(DISMISS)[0]!)).toEqual({ error_group: { node_id: null, code: 'empty_row' }, justification: JUSTIFICATION });
  });

  it('com a justificativa curta ou em branco, o botão fica desabilitado com o motivo e o contador conta os caracteres', async () => {
    api.respond(GET, json(withErrors()));
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Ignorar com justificativa os 9 registros/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 9 registros com erro?' });
    const confirmButton = () => within(dialog).getByRole('button', { name: 'Ignorar com justificativa' });
    const confirm = confirmButton();
    const reason = 'Escreva ao menos 10 caracteres na justificativa.';

    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    expect(confirm).toHaveAccessibleDescription(reason);
    expect(within(dialog).getByText(reason)).toBeVisible();
    expect(within(dialog).getByText('0/500 caracteres')).toBeInTheDocument();

    await write(user, 'curta');
    expect(within(dialog).getByText('5/500 caracteres')).toBeInTheDocument();
    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    await user.click(confirmButton());
    expect(api.callsTo(DISMISS)).toHaveLength(0);

    // Blank text does not count: 12 spaces plus "abc".
    await user.clear(screen.getByRole('textbox', { name: 'Justificativa' }));
    await user.paste('            abc');
    expect(confirmButton()).toHaveAttribute('aria-disabled', 'true');

    await user.clear(screen.getByRole('textbox', { name: 'Justificativa' }));
    await user.paste('Dez letras');
    expect(confirmButton()).not.toHaveAttribute('aria-disabled');
    // The limit is counted in code points of the trimmed text, not by a `maxlength` on the raw text.
    expect(screen.getByRole('textbox', { name: 'Justificativa' })).not.toHaveAttribute('maxlength');
  });

  it('o 409 record_not_failed mostra o texto da API, mantém o modal e lê a execução de novo', async () => {
    api.respond(GET, json(withErrors()));
    api.respond(
      DISMISS,
      problem(409, 'record_not_failed', {
        detail: 'Só registros com erro podem ser ignorados. Nada foi gravado.',
        result_keys: ['a'.repeat(64)],
      }),
    );
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Ignorar com justificativa os 9 registros/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 9 registros com erro?' });
    await write(user, JUSTIFICATION);
    const reads = api.callsTo(GET).length;

    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Alguns registros não estão com erro');
    expect(alert).toHaveTextContent('Só registros com erro podem ser ignorados. Nada foi gravado.');
    expect(alert).toHaveTextContent('1 registro foi recusado.');
    await waitFor(() => expect(api.callsTo(GET).length).toBeGreaterThan(reads));
    // The text stays, so the person can try again after reading.
    expect(within(dialog).getByRole('textbox', { name: 'Justificativa' })).toHaveValue(JUSTIFICATION);
  });

  it('o 422 invalid_data com fields.justification aparece no campo', async () => {
    api.respond(GET, json(withErrors()));
    api.respond(
      DISMISS,
      problem(422, 'invalid_data', { detail: 'Os dados enviados são inválidos.', fields: { justification: 'A justificativa não pode ficar em branco.' } }),
    );
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Ignorar com justificativa os 9 registros/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 9 registros com erro?' });
    await write(user, JUSTIFICATION);
    const reads = api.callsTo(GET).length;

    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    const field = within(dialog).getByRole('textbox', { name: 'Justificativa' });
    expect(await within(dialog).findByText('A justificativa não pode ficar em branco.')).toBeInTheDocument();
    // Only a `409` says the records changed: a `422` of the field leaves the execution alone.
    expect(api.callsTo(GET)).toHaveLength(reads);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/A justificativa não pode ficar em branco\./);
  });

  it('pelo teclado: Enter abre o modal, o foco fica nele, Esc fecha sem enviar e o foco volta ao botão do grupo', async () => {
    api.respond(GET, json(withErrors()));
    const { user } = renderPanel();
    const button = await screen.findByRole('button', { name: /^Ignorar com justificativa os 9 registros/ });
    button.focus();

    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 9 registros com erro?' });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    // Tab walks through the modal and never leaves it.
    await user.tab();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.tab({ shift: true });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^Ignorar com justificativa os 9 registros/ })).toHaveFocus();
    expect(api.callsTo(DISMISS)).toHaveLength(0);
  });
});

describe('Sem a permissão ou fora do estado certo', () => {
  it('sem errors.ignore, nenhuma ação de ignorar aparece', async () => {
    start([...OPERATOR_PERMISSIONS, 'traces.view', 'executions.reprocess']);
    api.respond(GET, json(withErrors()));
    api.respond(RECORDS, json({ items: [failed(1)], next_cursor: null }));
    const { user } = renderPanel();

    await screen.findByRole('region', { name: 'Erros agrupados' });
    await screen.findByRole('button', { name: /Abrir o trace de/ });
    expect(screen.queryByRole('button', { name: /Ignorar com justificativa/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Selecionar registros' }));
    expect(screen.queryByRole('button', { name: /Ignorar com justificativa/ })).not.toBeInTheDocument();
  });

  it('não aparece numa simulação nem numa execução em andamento', async () => {
    api.respond(GET, json(withErrors({ mode: 'simulation' })));
    const first = renderPanel();
    await screen.findByRole('region', { name: 'Erros agrupados' });
    expect(screen.queryByRole('button', { name: /Ignorar com justificativa/ })).not.toBeInTheDocument();
    first.queryClient.clear();

    start();
    api.respond(GET, json(withErrors({ status: 'calculating' })));
    renderPanel();
    await screen.findAllByRole('region', { name: 'Erros agrupados' });
    expect(screen.queryByRole('button', { name: /Ignorar com justificativa/ })).not.toBeInTheDocument();
  });
});

describe('Ignorar os registros escolhidos', () => {
  it('só os escolhidos com erro vão como {result_keys}; os ignorados saem da escolha', async () => {
    api.respond(GET, json(withErrors()));
    api.respond(RECORDS, json({ items: [record(1), failed(2), failed(3), failed(4)], next_cursor: null }));
    api.respond(DISMISS, json({ dismissed: 2, totals: { ...TOTALS, error: 7, dismissed: 2 } }));
    const { user } = renderPanel();
    await screen.findAllByRole('button', { name: /Abrir o trace de/ });
    await user.click(screen.getByRole('button', { name: 'Selecionar registros' }));
    const bar = screen.getByRole('group', { name: 'Seleção de registros' });
    const dismissButton = () => within(bar).getByRole('button', { name: 'Ignorar com justificativa' });
    expect(dismissButton()).toHaveAccessibleDescription('Selecione ao menos um registro com erro para ignorar.');

    // One that is ok and two with error: only the two are dismissed.
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar nf_id 1 · item_seq 1' }));
    expect(dismissButton()).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar nf_id 2 · item_seq 1' }));
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar nf_id 3 · item_seq 1' }));
    expect(within(bar).getByText('3 selecionados')).toBeInTheDocument();
    expect(dismissButton()).not.toHaveAttribute('aria-disabled');
    await user.click(dismissButton());

    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 2 registros com erro?' });
    expect(within(dialog).getByText('Os 2 registros com erro selecionados.')).toBeInTheDocument();
    await write(user, JUSTIFICATION);
    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await bodyOf(api.callsTo(DISMISS)[0]!)).toEqual({ result_keys: ['rk_2', 'rk_3'], justification: JUSTIFICATION });
    // The two left the choice; the one that is ok stays.
    expect(within(screen.getByRole('group', { name: 'Seleção de registros' })).getByText('1 selecionado')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Selecionar nf_id 2 · item_seq 1' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Selecionar nf_id 1 · item_seq 1' })).toBeChecked();
  });

  it('a escolha lembra quem tinha erro mesmo quando o filtro muda a lista', async () => {
    api.respond(GET, json(withErrors()));
    api.respond(RECORDS, (request) => {
      const status = new URL(request.url).searchParams.getAll('status');
      return json({ items: status.includes('ok') ? [record(1)] : [failed(2)], next_cursor: null });
    });
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Selecionar registros' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Selecionar nf_id 2 · item_seq 1' }));

    await user.click(screen.getByRole('combobox', { name: 'Status' }));
    await user.click(await screen.findByRole('option', { name: 'ok' }));
    await screen.findByRole('checkbox', { name: 'Selecionar nf_id 1 · item_seq 1' });

    // The record with error is not on screen any more, but it is still the one that gets dismissed.
    const bar = screen.getByRole('group', { name: 'Seleção de registros' });
    expect(within(bar).getByText('1 selecionado')).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: 'Ignorar com justificativa' })).not.toHaveAttribute('aria-disabled');
  });

  it('o 409 record_not_failed da escolha tira as chaves recusadas da escolha e do modal, e o reenvio passa', async () => {
    api.respond(GET, json(withErrors()));
    api.respond(RECORDS, json({ items: [failed(2), failed(3)], next_cursor: null }));
    api.respond(
      DISMISS,
      problem(409, 'record_not_failed', { detail: 'Só registros com erro podem ser ignorados. Nada foi gravado.', result_keys: ['rk_2'] }),
      json({ dismissed: 1, totals: afterDismissal().totals }),
    );
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Selecionar registros' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Selecionar nf_id 2 · item_seq 1' }));
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar nf_id 3 · item_seq 1' }));
    const bar = screen.getByRole('group', { name: 'Seleção de registros' });
    expect(within(bar).getByText('2 com erro')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Ignorar com justificativa' }));
    let dialog = await screen.findByRole('dialog', { name: 'Ignorar 2 registros com erro?' });
    await write(user, JUSTIFICATION);

    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Só registros com erro podem ser ignorados. Nada foi gravado.');
    expect(alert).toHaveTextContent('1 registro foi recusado e saiu da seleção.');
    // The refused one left the modal and the choice.
    dialog = await screen.findByRole('dialog', { name: 'Ignorar 1 registro com erro?' });
    expect(screen.getByRole('checkbox', { name: 'Selecionar nf_id 2 · item_seq 1', hidden: true })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Selecionar nf_id 3 · item_seq 1', hidden: true })).toBeChecked();

    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(DISMISS)).toHaveLength(2);
    expect(await bodyOf(api.callsTo(DISMISS)[0]!)).toEqual({ result_keys: ['rk_2', 'rk_3'], justification: JUSTIFICATION });
    expect(await bodyOf(api.callsTo(DISMISS)[1]!)).toEqual({ result_keys: ['rk_3'], justification: JUSTIFICATION });
    expect(within(screen.getByRole('group', { name: 'Seleção de registros' })).getByText('Nenhum selecionado')).toBeInTheDocument();
  });

  it('o contador da justificativa conta o texto sem as pontas em branco', async () => {
    api.respond(GET, json(withErrors()));
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Ignorar com justificativa os 9 registros/ }));
    await screen.findByRole('dialog');

    await write(user, '   Dez letras   ');

    expect(screen.getByText('10/500 caracteres')).toBeInTheDocument();
  });
});

describe('O status ignorado com justificativa', () => {
  it('a lista mostra o badge e o filtro de status oferece "ignorado com justificativa"', async () => {
    api.respond(GET, json(withErrors({ totals: { ...TOTALS, error: 8, dismissed: 1 } })));
    api.respond(RECORDS, (request) => {
      const status = new URL(request.url).searchParams.getAll('status');
      const dismissed = record(5, { result_key: 'rk_dismissed', status: 'dismissed', error_node_id: 'fator', error_code: 'multiple_rows' });
      return json({ items: status.includes('dismissed') ? [dismissed] : [failed(2), dismissed], next_cursor: null });
    });
    const { user } = renderPanel();

    const table = await screen.findByRole('table', { name: 'Registros da execução' });
    const dismissedRow = (await within(table).findByRole('button', { name: 'Abrir o trace de nf_id 5 · item_seq 1' })).closest('tr')!;
    expect(within(dismissedRow).getByText('ignorado com justificativa')).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: 'Status' }));
    await user.click(await screen.findByRole('option', { name: 'ignorado com justificativa' }));

    await waitFor(() => expect(new URL(api.callsTo(RECORDS).at(-1)!.url).searchParams.getAll('status')).toEqual(['dismissed']));
  });

  it('a gaveta do trace mostra o mesmo badge', async () => {
    api.respond(GET, json(withErrors({ totals: { ...TOTALS, error: 8, dismissed: 1 } })));
    api.respond(RECORDS, json({ items: [record(5, { result_key: 'rk_dismissed', status: 'dismissed', error_node_id: 'fator', error_code: 'multiple_rows' })], next_cursor: null }));
    api.respond(RECORD, json({ result_key: 'rk_dismissed', record_key: { nf_id: '5', item_seq: '1' }, status: 'dismissed', trace_level: 'minimal', trace: null, outputs: null, input_hash: 'a', output_hash: null, error: null }));
    const { user } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nf_id 5 · item_seq 1' }));

    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    expect(await within(drawer).findByText('ignorado com justificativa')).toBeInTheDocument();
  });
});

describe('A seção Ignorados', () => {
  const dismissal = (index: number): Schemas['Dismissal'] => ({
    result_key: String(index).repeat(64).slice(0, 64),
    record_key: { nota_id: String(index), item_seq: '1' },
    justification: `Justificativa número ${index} do item.`,
    dismissed_by: ANA,
    dismissed_at: '2026-12-10T10:30:00Z',
  });

  it('lista as dispensas, carrega mais pelo cursor e mostra os totais', async () => {
    api.respond(GET, json(withErrors({ totals: { ...TOTALS, error: 7, dismissed: 3 } })));
    api.respond(DISMISSALS, json({ items: [dismissal(1), dismissal(2)], next_cursor: 'c2' }), json({ items: [dismissal(3)], next_cursor: null }));
    const { user } = renderPanel();

    const section = await screen.findByRole('region', { name: 'Ignorados' });
    expect(within(section).getByText('3 registros ignorados com justificativa')).toBeInTheDocument();
    expect(await within(section).findByText('Justificativa número 1 do item.')).toBeInTheDocument();
    expect(within(section).getByText('Justificativa número 2 do item.')).toBeInTheDocument();
    const totals = screen.getByRole('region', { name: 'Totais' });
    expect(within(totals).getByText('Ignorados com justificativa').parentElement).toHaveTextContent('3');

    await user.click(within(section).getByRole('button', { name: 'Carregar mais' }));

    expect(await within(section).findByText('Justificativa número 3 do item.')).toBeInTheDocument();
    expect(new URL(api.callsTo(DISMISSALS)[1]!.url).searchParams.get('cursor')).toBe('c2');
    expect(within(section).queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('mostra o erro de leitura com Tentar de novo', async () => {
    api.respond(GET, json(withErrors({ totals: { ...TOTALS, error: 8, dismissed: 1 } })));
    api.respond(DISMISSALS, problem(500, 'internal_error', { detail: 'Falha ao ler as dispensas.' }), json({ items: [dismissal(1)], next_cursor: null }));
    const { user } = renderPanel();

    const section = await screen.findByRole('region', { name: 'Ignorados' });
    expect(await within(section).findByRole('alert')).toHaveTextContent('Falha ao ler as dispensas.');
    await user.click(within(section).getByRole('button', { name: 'Tentar de novo' }));

    expect(await within(section).findByText('Justificativa número 1 do item.')).toBeInTheDocument();
  });

  it('sem nenhum ignorado, a seção e a linha dos totais não aparecem e a lista não é pedida', async () => {
    api.respond(GET, json(withErrors()));
    renderPanel();

    await screen.findByRole('region', { name: 'Totais' });
    expect(screen.queryByRole('region', { name: 'Ignorados' })).not.toBeInTheDocument();
    expect(screen.queryByText('Ignorados com justificativa')).not.toBeInTheDocument();
    expect(api.callsTo(DISMISSALS)).toHaveLength(0);
  });
});
