import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkflowList } from '.';
import {
  BONUS,
  CREATED,
  SCORING,
  json,
  page,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from './workflows.test-support';

let api: SimulatedApi;

/** A workflow função in the list. */
const FUNCTION_SUMMARY = { ...BONUS, id: '6d5c4b3a-2f1e-4d0c-9b8a-7f6e5d4c3b2a', name: 'Pontuação por item', kind: 'function' as const };
/** The workflow função the dialog creates (the answer of `POST /v1/workflows`). */
const CREATED_FUNCTION = { ...CREATED, id: FUNCTION_SUMMARY.id, name: FUNCTION_SUMMARY.name, kind: 'function' as const };

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const listQueries = () => api.callsTo('GET /v1/workflows').map((request) => new URL(request.url).searchParams);
const cardOf = (name: string) =>
  within(screen.getByRole('list', { name: 'Workflows' }))
    .getAllByRole('listitem')
    .find((item) => within(item).queryByRole('heading', { name }) !== null)!;

async function openDialog(user: ReturnType<typeof renderScreen>['user']) {
  await user.click((await screen.findAllByRole('button', { name: 'Novo workflow' }))[0]!);
  return screen.findByRole('dialog', { name: 'Novo workflow' });
}

describe('Workflows: tipo no Novo workflow', () => {
  it('nasce em Lote, com o que o tipo significa, e envia kind batch', async () => {
    api.respond('GET /v1/workflows', page([SCORING]));
    api.respond('POST /v1/workflows', json(CREATED, 201));
    const onOpenWorkflow = vi.fn();
    const onOpenEditor = vi.fn();
    const { user } = renderScreen(<WorkflowList onOpenWorkflow={onOpenWorkflow} onOpenEditor={onOpenEditor} />);

    const dialog = await openDialog(user);
    const group = within(dialog).getByRole('radiogroup', { name: 'Tipo' });
    expect(within(group).getByRole('radio', { name: 'Lote' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'Função' })).not.toBeChecked();
    expect(group).toHaveAccessibleDescription('Roda sozinho sobre uma fonte de registros.');

    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Pontuação de exemplo');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onOpenWorkflow).toHaveBeenCalledWith(CREATED.id));
    expect(onOpenEditor).not.toHaveBeenCalled();
    expect(await api.callsTo('POST /v1/workflows')[0]!.json()).toEqual({ name: 'Pontuação de exemplo', objective: null, kind: 'batch' });
  });

  it('escolhendo Função, a explicação muda, o envio leva kind function e abre o editor da função', async () => {
    api.respond('GET /v1/workflows', page([SCORING]));
    api.respond('POST /v1/workflows', json(CREATED_FUNCTION, 201));
    const onOpenWorkflow = vi.fn();
    const onOpenEditor = vi.fn();
    const { user } = renderScreen(<WorkflowList onOpenWorkflow={onOpenWorkflow} onOpenEditor={onOpenEditor} />);

    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: 'Função' }));
    const group = within(dialog).getByRole('radiogroup', { name: 'Tipo' });
    expect(within(group).getByRole('radio', { name: 'Função' })).toBeChecked();
    expect(group).toHaveAccessibleDescription('Recebe entradas e devolve saídas. É usado como componente dentro de outros workflows.');

    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Pontuação por item');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onOpenEditor).toHaveBeenCalledWith(CREATED_FUNCTION.id));
    expect(onOpenWorkflow).not.toHaveBeenCalled();
    expect(await api.callsTo('POST /v1/workflows')[0]!.json()).toEqual({ name: 'Pontuação por item', objective: null, kind: 'function' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o teclado anda pelo controle: setas escolhem e dão a volta, Home e End vão às pontas, e só a opção escolhida entra no Tab', async () => {
    api.respond('GET /v1/workflows', page([SCORING]));
    const { user } = renderScreen(<WorkflowList />);

    const dialog = await openDialog(user);
    const batch = within(dialog).getByRole('radio', { name: 'Lote' });
    const fn = within(dialog).getByRole('radio', { name: 'Função' });
    expect(batch).toHaveAttribute('tabindex', '0');
    expect(fn).toHaveAttribute('tabindex', '-1');

    batch.focus();
    await user.keyboard('{ArrowRight}');
    expect(fn).toBeChecked();
    expect(fn).toHaveFocus();
    expect(fn).toHaveAttribute('tabindex', '0');
    expect(batch).toHaveAttribute('tabindex', '-1');

    await user.keyboard('{ArrowRight}');
    expect(batch).toBeChecked();
    expect(batch).toHaveFocus();

    await user.keyboard('{End}');
    expect(fn).toBeChecked();
    await user.keyboard('{Home}');
    expect(batch).toBeChecked();
    await user.keyboard('{ArrowLeft}');
    expect(fn).toBeChecked();
  });
});

describe('Workflows: tipo na lista', () => {
  it('o card da função leva o badge "Função", neutro; o de lote não leva', async () => {
    api.respond('GET /v1/workflows', page([SCORING, FUNCTION_SUMMARY]));
    renderScreen(<WorkflowList />);

    expect(await screen.findByText('2 workflows')).toBeInTheDocument();
    expect(within(cardOf('Pontuação por item')).getByText('Função')).toHaveClass('fc-badge-gray');
    expect(within(cardOf('Pontuação de exemplo')).queryByText('Função')).not.toBeInTheDocument();
    // The problem badge of the function keeps its own tone beside the type.
    expect(within(cardOf('Pontuação por item')).getByText('2 problemas')).toHaveClass('fc-badge-amber');
  });

  it('o filtro de tipo pede ?kind à API e "Todos" volta a pedir sem ele', async () => {
    api.respond('GET /v1/workflows', (request) => {
      const kind = new URL(request.url).searchParams.get('kind');
      return page(kind === 'function' ? [FUNCTION_SUMMARY] : kind === 'batch' ? [SCORING] : [SCORING, FUNCTION_SUMMARY]);
    });
    const { user } = renderScreen(<WorkflowList />);

    expect(await screen.findByText('2 workflows')).toBeInTheDocument();
    const filter = screen.getByRole('radiogroup', { name: 'Filtrar por tipo' });
    expect(within(filter).getByRole('radio', { name: 'Todos' })).toBeChecked();
    expect(listQueries()[0]!.has('kind')).toBe(false);

    await user.click(within(filter).getByRole('radio', { name: 'Função' }));
    expect(await screen.findByText('1 workflow')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pontuação de exemplo' })).not.toBeInTheDocument();
    expect(listQueries().at(-1)!.get('kind')).toBe('function');

    await user.click(within(filter).getByRole('radio', { name: 'Lote' }));
    expect(await screen.findByRole('heading', { name: 'Pontuação de exemplo' })).toBeInTheDocument();
    expect(listQueries().at(-1)!.get('kind')).toBe('batch');

    await user.click(within(filter).getByRole('radio', { name: 'Todos' }));
    expect(await screen.findByText('2 workflows')).toBeInTheDocument();
    expect(listQueries().at(-1)!.has('kind')).toBe(false);
  });

  it('o filtro de tipo combina com o nome e anda pelo teclado', async () => {
    api.respond('GET /v1/workflows', page([FUNCTION_SUMMARY]));
    const { user } = renderScreen(<WorkflowList />);

    expect(await screen.findByRole('heading', { name: 'Pontuação por item' })).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Filtrar por nome' }), 'item{Enter}');
    screen.getByRole('radio', { name: 'Todos' }).focus();
    await user.keyboard('{ArrowRight}{ArrowRight}');

    expect(screen.getByRole('radio', { name: 'Função' })).toBeChecked();
    await waitFor(() => {
      const last = listQueries().at(-1)!;
      expect(last.get('kind')).toBe('function');
      expect(last.get('name')).toBe('item');
    });
  });

  it('sem workflow do tipo escolhido, diz isso e mantém o filtro para voltar a "Todos"', async () => {
    api.respond('GET /v1/workflows', (request) =>
      new URL(request.url).searchParams.get('kind') === 'function' ? page([]) : page([SCORING]),
    );
    const { user } = renderScreen(<WorkflowList />);

    expect(await screen.findByRole('heading', { name: 'Pontuação de exemplo' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Função' }));

    expect(await screen.findByText('Nenhum workflow de tipo Função.')).toBeInTheDocument();
    expect(screen.queryByText('Nenhum workflow ainda')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Todos' }));
    expect(await screen.findByRole('heading', { name: 'Pontuação de exemplo' })).toBeInTheDocument();
  });
});
