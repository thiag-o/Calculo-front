// The **Reprocessar falhas** dialog on its own (E11-20): the files read with the cut hash, the empty send, the send with a
// corrected file (the multipart with the field of the dataset), the file that is not `.xlsx` refused on screen, the errors
// of the API (`no_failed_records` and the others), the lock while it sends and the keyboard.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OPERATOR_PERMISSIONS,
  completed,
  execution,
  json,
  problem,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { FailureRetryDialog, type FailureRetryDialogProps } from '.';

const ORIGIN_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c41';
const RETRY = `POST /v1/executions/${ORIGIN_ID}/failure-retries`;
const SALES_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c01';
const TARGETS_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c02';
const HASH = '3f2a1c9d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39281706f5e4d3c2b1a0f9e8d7';

const FILES = [
  { dataset_id: SALES_ID, dataset_name: 'Vendas', excel_file_id: 'f1', file_name: 'vendas-out.xlsx', sha256: HASH, corrected: false, initial_value_only: false },
  { dataset_id: TARGETS_ID, dataset_name: 'Metas', excel_file_id: 'f2', file_name: 'metas.xlsx', sha256: 'ab'.repeat(32), corrected: false, initial_value_only: false },
];

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi([...OPERATOR_PERMISSIONS, 'executions.reprocess']);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function origin(partial = {}) {
  return completed({
    id: ORIGIN_ID,
    status: 'completed_with_errors',
    workflow_version: 1,
    totals: { read: 100, ok: 88, ok_with_warnings: 0, error: 12, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
    files_read: FILES,
    ...partial,
  });
}

function renderDialog(props: Partial<FailureRetryDialogProps> = {}) {
  const onClose = vi.fn();
  const onRetried = vi.fn();
  const result = renderScreen(<FailureRetryDialog execution={origin()} onClose={onClose} onRetried={onRetried} {...props} />);
  return { ...result, onClose, onRetried };
}

function xlsx(name = 'vendas-corrigido.xlsx') {
  return new File(['corrigido'], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** A response held until the test releases it. */
function held() {
  let release: (response: Response) => void = () => undefined;
  const route = () =>
    new Promise<Response>((resolve) => {
      release = resolve;
    });
  return { route, release: (response: Response) => release(response) };
}

describe('Reprocessar falhas: o diálogo', () => {
  it('diz quantos registros com erro relê e lista os arquivos lidos com o SHA-256 cortado e o inteiro no title', async () => {
    renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    expect(dialog).toHaveAccessibleDescription('Relê só os 12 registros com erro, na mesma versão e no mesmo período.');
    const files = within(dialog).getByRole('region', { name: 'Arquivos lidos' });
    expect(within(files).getAllByRole('listitem')).toHaveLength(2);
    expect(within(files).getByText('Vendas')).toBeInTheDocument();
    expect(within(files).getByText('vendas-out.xlsx')).toBeInTheDocument();
    expect(within(files).getByTitle(HASH)).toHaveTextContent('3f2a1c9d8e7b…');
    expect(within(files).getByRole('button', { name: 'Enviar arquivo corrigido de Vendas' })).toBeInTheDocument();
    expect(within(files).getByRole('button', { name: 'Enviar arquivo corrigido de Metas' })).toBeInTheDocument();
  });

  it('o arquivo que só dá o valor inicial de um Estado diz para quem vale; os outros não mudam (D326)', async () => {
    renderDialog({ execution: origin({ files_read: [FILES[0]!, { ...FILES[1]!, initial_value_only: true }] }) });
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    const help = 'Vale só para as chaves que ainda não têm valor no Estado.';
    const [sales, targets] = within(dialog).getAllByRole('listitem');
    expect(within(sales!).queryByText(help)).not.toBeInTheDocument();
    expect(within(targets!).getByText(help)).toBeInTheDocument();
    expect(within(targets!).getByRole('button', { name: 'Enviar arquivo corrigido de Metas' })).toHaveAccessibleDescription(help);
  });

  it('sem arquivo corrigido, envia o corpo vazio {} e entrega a execução nova', async () => {
    const created = execution({ mode: 'failure_retry' });
    api.respond(RETRY, json(created, 202));
    const { user, onRetried } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    await waitFor(() => expect(onRetried).toHaveBeenCalledWith(created));
    const request = api.callsTo(RETRY)[0]!;
    expect(request.headers.get('content-type')).toContain('application/json');
    expect(JSON.parse(await request.text())).toEqual({});
  });

  it('com um arquivo corrigido, envia o multipart com o campo files[<dataset_id>] do dataset certo', async () => {
    const created = execution({ mode: 'failure_retry' });
    api.respond(RETRY, json(created, 202));
    const { user, onRetried } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    await user.upload(within(dialog).getByLabelText('Arquivo corrigido de Vendas (.xlsx)'), xlsx());
    expect(within(dialog).getByText(/vendas-corrigido\.xlsx · /)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Remover o arquivo corrigido de Vendas' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    await waitFor(() => expect(onRetried).toHaveBeenCalledWith(created));
    const request = api.callsTo(RETRY)[0]!;
    expect(request.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/);
    // The jsdom File does not survive the trip into the Request of the test runtime (name and bytes), so the check is on the
    // fields of the form: one part, named by the dataset that was chosen, and none for the other.
    const raw = await request.text();
    expect(raw.match(/; name="[^"]*"/g)).toEqual([`; name="files[${SALES_ID}]"`]);
    expect(raw).not.toContain(TARGETS_ID);
  });

  it('Remover tira o arquivo escolhido, devolve o foco ao botão de enviar e o envio volta a ser vazio', async () => {
    api.respond(RETRY, json(execution({ mode: 'failure_retry' }), 202));
    const { user, onRetried } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    await user.upload(within(dialog).getByLabelText('Arquivo corrigido de Vendas (.xlsx)'), xlsx());
    await user.click(within(dialog).getByRole('button', { name: 'Remover o arquivo corrigido de Vendas' }));

    const send = within(dialog).getByRole('button', { name: 'Enviar arquivo corrigido de Vendas' });
    await waitFor(() => expect(send).toHaveFocus());
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));
    await waitFor(() => expect(onRetried).toHaveBeenCalled());
    expect(JSON.parse(await api.callsTo(RETRY)[0]!.text())).toEqual({});
  });

  it('recusa na tela o arquivo que não é .xlsx, com o motivo, e não o envia', async () => {
    api.respond(RETRY, json(execution({ mode: 'failure_retry' }), 202));
    const { user, onRetried } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    // The input offers only .xlsx; this one reaches it as when the browser filter is ignored.
    fireEvent.change(within(dialog).getByLabelText('Arquivo corrigido de Vendas (.xlsx)'), {
      target: { files: [new File(['a,b'], 'vendas.csv', { type: 'text/csv' })] },
    });

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Só dá para enviar planilhas .xlsx. Abra o arquivo no Excel, salve como .xlsx e envie de novo.',
    );
    expect(within(dialog).queryByText('vendas.csv')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));
    await waitFor(() => expect(onRetried).toHaveBeenCalled());
    expect(JSON.parse(await api.callsTo(RETRY)[0]!.text())).toEqual({});
  });

  it('recusa na tela o arquivo de 0 byte, com o motivo, e não o envia', async () => {
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    await user.upload(within(dialog).getByLabelText('Arquivo corrigido de Vendas (.xlsx)'), new File([], 'vazio.xlsx'));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('O arquivo está vazio (0 B). Escolha a planilha .xlsx corrigida e envie de novo.');
    expect(within(dialog).queryByText(/vazio\.xlsx · /)).not.toBeInTheDocument();
  });

  it('ao escolher o arquivo, o foco vai para o Remover do mesmo dataset e o arquivo escolhido é anunciado', async () => {
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    within(dialog).getByRole('button', { name: 'Enviar arquivo corrigido de Metas' }).focus();

    await user.upload(within(dialog).getByLabelText('Arquivo corrigido de Metas (.xlsx)'), xlsx('metas-corrigido.xlsx'));

    const remove = within(dialog).getByRole('button', { name: 'Remover o arquivo corrigido de Metas' });
    await waitFor(() => expect(remove).toHaveFocus());
    expect(within(dialog).getByRole('status')).toHaveTextContent(/^Arquivo corrigido de Metas escolhido: metas-corrigido\.xlsx, /);
  });

  it('escolher ou remover um arquivo limpa o erro da API e remover limpa também o problema do arquivo', async () => {
    api.respond(RETRY, problem(409, 'no_failed_records', { detail: 'Não há registros com erro para reler.' }));
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    const failure = () => within(dialog).queryByText('Não há registros com erro para reler.');

    // The error of the API goes away when a file is chosen: it was the answer to what was sent before.
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));
    expect(await within(dialog).findByText('Não há registros com erro para reler.')).toBeInTheDocument();
    await user.upload(within(dialog).getByLabelText('Arquivo corrigido de Vendas (.xlsx)'), xlsx());
    expect(failure()).not.toBeInTheDocument();

    // A refused file beside the chosen one shows its reason; Remover takes it away with the file.
    fireEvent.change(within(dialog).getByLabelText('Arquivo corrigido de Vendas (.xlsx)'), {
      target: { files: [new File(['a,b'], 'vendas.csv', { type: 'text/csv' })] },
    });
    const refusal = await within(dialog).findByRole('alert');
    expect(within(dialog).getByRole('button', { name: 'Remover o arquivo corrigido de Vendas' })).toHaveAccessibleDescription(
      refusal.textContent ?? '',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));
    expect(await within(dialog).findByText('Não há registros com erro para reler.')).toBeInTheDocument();
    // The button is read again: it is rebuilt while the retry is sent (the disabled one has its reason).
    await user.click(within(dialog).getByRole('button', { name: 'Remover o arquivo corrigido de Vendas' }));
    expect(failure()).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Só dá para enviar planilhas/)).not.toBeInTheDocument();
  });

  it('recusa na tela o arquivo acima de 20 MB, com o limite no motivo', async () => {
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    const big = xlsx('grande.xlsx');
    Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 });

    await user.upload(within(dialog).getByLabelText('Arquivo corrigido de Metas (.xlsx)'), big);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('O arquivo tem 21 MB e o limite é de 20 MB.');
  });

  it('o 409 no_failed_records mostra o texto da API e o diálogo continua aberto', async () => {
    api.respond(RETRY, problem(409, 'no_failed_records', { detail: 'Não há registros com erro para reler.' }));
    const { user, onRetried, onClose } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não há falhas para reprocessar');
    expect(alert).toHaveTextContent('Não há registros com erro para reler.');
    expect(onRetried).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('o 409 previous_values_unavailable mostra o texto da API, diferente do do Reprocessar, e o diálogo continua aberto', async () => {
    const detail = 'Os registros com erro desta execução não estão mais disponíveis. Reprocesse o período inteiro.';
    api.respond(RETRY, problem(409, 'previous_values_unavailable', { detail }));
    const { user, onClose } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(detail);
    expect(alert).not.toHaveTextContent('Os valores anteriores dos outros registros');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('o 409 reprocessing_pending mostra o texto da API e Abrir execução abre a pendente depois de fechar o diálogo', async () => {
    const detail = 'As falhas deste período já estão sendo reprocessadas. Espere terminar.';
    const pendingId = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c47';
    api.respond(RETRY, problem(409, 'reprocessing_pending', { detail, pending_execution: { id: pendingId, created_at: '2026-12-10T11:00:00Z' } }));
    const onOpenExecution = vi.fn();
    const { user, onClose } = renderDialog({ onOpenExecution });
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(detail);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir execução' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenExecution).toHaveBeenCalledWith(pendingId);
  });

  it('o reprocessing_pending sem onOpenExecution mostra só o texto, sem o botão', async () => {
    api.respond(RETRY, problem(409, 'reprocessing_pending', { detail: 'Espere terminar.', pending_execution: { id: ORIGIN_ID, created_at: '2026-12-10T11:00:00Z' } }));
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Espere terminar.');
    expect(within(dialog).queryByRole('button', { name: 'Abrir execução' })).not.toBeInTheDocument();
  });

  it('o 422 do limite de 20 arquivos mostra o texto do campo files e os arquivos escolhidos continuam lá', async () => {
    api.respond(
      RETRY,
      problem(422, 'invalid_data', { detail: 'Alguns dados enviados estão inválidos.', fields: { files: 'Envie até 20 arquivos.' } }),
    );
    const { user, onClose } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    await user.upload(within(dialog).getByLabelText('Arquivo corrigido de Vendas (.xlsx)'), xlsx());

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Arquivos demais');
    expect(alert).toHaveTextContent('Envie até 20 arquivos.');
    expect(alert).not.toHaveTextContent('Alguns dados enviados estão inválidos.');
    expect(within(dialog).getByText(/vendas-corrigido\.xlsx · /)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Remover o arquivo corrigido de Vendas' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('o 422 de files que não é a quantidade mostra o texto do campo sem o título "Arquivos demais"', async () => {
    api.respond(
      RETRY,
      problem(422, 'invalid_data', { detail: 'Alguns dados enviados estão inválidos.', fields: { files: 'Não foi possível ler o formulário enviado.' } }),
    );
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    await user.upload(within(dialog).getByLabelText('Arquivo corrigido de Vendas (.xlsx)'), xlsx());

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível ler o formulário enviado.');
    expect(alert).toHaveTextContent('Não foi possível reprocessar as falhas');
    expect(alert).not.toHaveTextContent('Arquivos demais');
  });

  it.each([
    ['excel_file_unreadable', 'Não foi possível ler o arquivo corrigido', 'O arquivo não é uma planilha legível.'],
    ['dataset_not_excel', 'Este dataset não é de Excel', 'O dataset Vendas não é de Excel.'],
    ['file_too_large', 'Arquivo grande demais', 'O arquivo passa de 20 MB.'],
    ['workflow_busy', 'Não foi possível reprocessar as falhas', 'O workflow está ocupado. Tente de novo em instantes.'],
  ])('o erro %s mostra o título e o texto da API', async (code, title, detail) => {
    api.respond(RETRY, problem(code === 'file_too_large' ? 413 : code === 'workflow_busy' ? 409 : 422, code, { detail }));
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(title);
    expect(alert).toHaveTextContent(detail);
  });

  it('enquanto envia, Cancelar e Esc não fecham; a resposta chama onRetried', async () => {
    const answer = held();
    api.respond(RETRY, answer.route);
    const { user, onClose, onRetried } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));
    await waitFor(() => expect(api.callsTo(RETRY)).toHaveLength(1));
    const cancel = within(dialog).getByRole('button', { name: 'Cancelar' });
    expect(cancel).toHaveAccessibleDescription('Aguarde o envio do reprocessamento das falhas');
    await user.click(cancel);
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();

    const created = execution({ mode: 'failure_retry' });
    answer.release(json(created, 202));
    await waitFor(() => expect(onRetried).toHaveBeenCalledWith(created));
  });

  it('sem arquivos Excel lidos, avisa e ainda envia o corpo vazio', async () => {
    api.respond(RETRY, json(execution({ mode: 'failure_retry' }), 202));
    const { user, onRetried } = renderDialog({ execution: origin({ files_read: [] }) });
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    expect(within(dialog).getByText('Esta execução não leu arquivos Excel: a leitura é refeita nas mesmas fontes.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('region', { name: 'Arquivos lidos' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));
    await waitFor(() => expect(onRetried).toHaveBeenCalled());
  });

  it('pelo teclado: Tab chega aos botões de cada arquivo, Enter envia e Esc fecha', async () => {
    api.respond(RETRY, json(execution({ mode: 'failure_retry' }), 202));
    const { user, onClose, onRetried } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });

    // The dialog opens with the focus on its first button; Tab walks the rest in reading order.
    expect(within(dialog).getByRole('button', { name: 'Enviar arquivo corrigido de Vendas' })).toHaveFocus();
    const order = ['Enviar arquivo corrigido de Metas', 'Cancelar', 'Reprocessar falhas'];
    for (const name of order) {
      await user.tab();
      expect(within(dialog).getByRole('button', { name })).toHaveFocus();
    }
    await user.keyboard('{Enter}');
    await waitFor(() => expect(onRetried).toHaveBeenCalled());

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});
