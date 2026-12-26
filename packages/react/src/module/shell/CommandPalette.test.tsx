import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FluxoModule } from '../FluxoCalculo';
import { API, json, pendingResponse, problem, sessionWith, simulateApi, simulateWidth } from '../module.test-support';
import type { ScreenDefinition } from '../screens';

// The first render of the module pays for the root, the router and Radix: a longer wait on the first sight (F43, D12).
const SLOW = { timeout: 4000 };
const TEST_TIMEOUT = 30_000;

beforeEach(() => simulateWidth(1440));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Where({ title }: { title: string }) {
  const { pathname } = useLocation();
  return (
    <>
      <h1>{title}</h1>
      <p data-testid="address">{pathname}</p>
    </>
  );
}

const screensUnderTest: readonly ScreenDefinition[] = [
  { id: 'home', label: 'Início', path: 'home', icon: null, content: <Where title="Tela Início" /> },
  { id: 'workflows', label: 'Workflows', path: 'workflows', icon: null, nested: true, content: <Where title="Tela Workflows" /> },
  { id: 'states', label: 'Estados', path: 'states', icon: null, nested: true, content: <Where title="Tela Estados" /> },
];

const named = (...names: string[]) => names.map((name) => ({ id: `id-${name}`, name }));
const numbered = (from: number, count: number) => named(...Array.from({ length: count }, (_, index) => `Item ${from + index}.`));

type Answer = Response | Promise<Response>;
type ListRoute = Answer | ((request: Request) => Answer);

/** A list by cursor: the page `n` (0 is the one without `cursor`) is what `pages(n)` answers. */
function paged(pages: (index: number) => Answer) {
  return (request: Request) => pages(Number(new URL(request.url).searchParams.get('cursor') ?? 0));
}

const page = (items: unknown[], next: number | null = null) => json({ items, next_cursor: next === null ? null : String(next) });
const twoPages = (first: unknown[], second: unknown[]) => paged((index) => (index === 0 ? page(first, 1) : page(second)));

async function openSearch(routes: { workflows?: ListRoute; states?: ListRoute } = {}) {
  const api = simulateApi({
    'GET /v1/session': json(sessionWith(['workflows.view', 'states.view'])),
    'GET /v1/workflows': routes.workflows ?? page([]),
    'GET /v1/states': routes.states ?? page([]),
  });
  const user = userEvent.setup({ delay: null });
  render(<FluxoModule apiUrl={API} navigation="memory" screens={screensUnderTest} />);
  await screen.findByRole('heading', { name: 'Tela Início' }, SLOW);
  await user.keyboard('{Control>}k{/Control}');
  const dialog = await screen.findByRole('dialog', { name: 'Buscar' });
  const field = within(dialog).getByRole('combobox');
  const reads = (path: string) =>
    api.simulatedFetch.mock.calls.map(([request]) => request).filter((request) => new URL(request.url).pathname === path);
  /** Writes the whole text at once: one change, as a paste. */
  const write = async (text: string) => {
    await user.click(field);
    await user.paste(text);
  };
  return { user, dialog, field, reads, write };
}

const option = (dialog: HTMLElement, name: string) => within(dialog).findByRole('option', { name }, SLOW);
const marked = (dialog: HTMLElement) => within(dialog).getByRole('option', { selected: true }).textContent;

describe('busca além da primeira página (D334)', () => {
  it('acha um workflow e um Estado da segunda página, sem diferenciar acentos', async () => {
    const { dialog, user, field, write } = await openSearch({
      workflows: twoPages(named('Comissão'), named('Pontuação antiga')),
      states: twoPages(named('Saldo'), named('Orçamento pontuação')),
    });

    await write('pontuacao');

    expect(await option(dialog, 'Pontuação antiga')).toBeInTheDocument();
    expect(await option(dialog, 'Orçamento pontuação')).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, 'ORCAMENTO{Enter}');
    expect(screen.getByTestId('address')).toHaveTextContent('/states/id-Or%C3%A7amento%20pontua%C3%A7%C3%A3o');
  });

  it('abrir sem digitar lê só a primeira página', async () => {
    const { dialog, reads } = await openSearch({ workflows: twoPages(named('Comissão'), named('Outro')) });

    await option(dialog, 'Comissão');

    expect(reads('/v1/workflows')).toHaveLength(1);
    expect(within(dialog).queryByText('Carregando as listas…')).not.toBeInTheDocument();
  });

  it('não diz que não achou antes da última página', async () => {
    const second = pendingResponse();
    const { dialog, write, reads } = await openSearch({
      workflows: paged((index) => (index === 0 ? page(named('Comissão'), 1) : second.promise)),
    });
    await option(dialog, 'Comissão');

    await write('xyz');

    await waitFor(() => expect(reads('/v1/workflows')).toHaveLength(2));
    expect(within(dialog).getByRole('status')).toHaveTextContent('Carregando as listas…');
    expect(within(dialog).queryByText(/Nada encontrado/)).not.toBeInTheDocument();

    second.deliver(page(named('Outro')));
    expect(await within(dialog).findByText('Nada encontrado para "xyz".')).toBeInTheDocument();
    expect(within(dialog).queryByText('Carregando as listas…')).not.toBeInTheDocument();
  });

  it('a opção marcada não muda quando chega outra página, mesmo acima dela', async () => {
    const second = pendingResponse();
    const { dialog, user, write } = await openSearch({
      workflows: paged((index) => (index === 0 ? page(named('Meta A'), 1) : second.promise)),
      states: page(named('Meta saldo', 'Meta teto')),
    });
    await option(dialog, 'Meta teto');
    await write('meta');
    await user.keyboard('{ArrowDown}');
    expect(marked(dialog)).toBe('Meta saldo');

    second.deliver(page(named('Meta B')));
    await option(dialog, 'Meta B');

    expect(marked(dialog)).toBe('Meta saldo');
    await user.keyboard('{ArrowUp}');
    expect(marked(dialog)).toBe('Meta B');
  });

  it('a primeira opção, marcada sem a pessoa mexer, também fica', async () => {
    const second = pendingResponse();
    const { dialog, write } = await openSearch({
      workflows: paged((index) => (index === 0 ? page(named('Outro'), 1) : second.promise)),
      states: page(named('Meta saldo')),
    });
    await option(dialog, 'Meta saldo');
    await write('meta');

    second.deliver(page(named('Meta B')));
    await option(dialog, 'Meta B');

    expect(marked(dialog)).toBe('Meta saldo');
  });

  it('fechar a busca cancela as leituras', async () => {
    const workflows = pendingResponse();
    const states = pendingResponse();
    const { dialog, user, write, reads } = await openSearch({
      workflows: paged((index) => (index === 0 ? page(named('Comissão'), 1) : workflows.promise)),
      states: paged((index) => (index === 0 ? page(named('Saldo'), 1) : states.promise)),
    });
    await option(dialog, 'Saldo');
    await write('o');
    await waitFor(() => expect([reads('/v1/workflows').length, reads('/v1/states').length]).toEqual([2, 2]));

    await user.keyboard('{Escape}');

    await waitFor(() => expect(reads('/v1/workflows')[1]?.signal.aborted).toBe(true));
    expect(reads('/v1/states')[1]?.signal.aborted).toBe(true);
    workflows.deliver(page(named('Outro'), 2));
    states.deliver(page(named('Teto'), 2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reads('/v1/workflows')).toHaveLength(2);
    expect(reads('/v1/states')).toHaveLength(2);
  });

  it.each([
    ['workflows', 'lista de workflows', '/workflows'],
    ['states', 'lista de Estados', '/states'],
  ] as const)('para em 1.000 itens de %s e o grupo termina com o aviso que leva à lista', async (list, name, path) => {
    const many = paged((index) => page(numbered(index * 50 + 1, 50), index + 1));
    const { dialog, field, user, write, reads } = await openSearch({ [list]: many });
    await option(dialog, 'Item 50.');

    await write('Item 1000.');

    expect(await option(dialog, 'Item 1000.')).toBeInTheDocument();
    await option(dialog, `Há mais itens. Procure na ${name}.`);
    expect(reads(`/v1/${list}`)).toHaveLength(20);
    await user.clear(field);
    await write('Item 1001.');
    expect(within(dialog).getByRole('status')).toHaveTextContent('Nada encontrado para "Item 1001.".');
    await user.click(within(dialog).getByRole('option', { name: `Há mais itens. Procure na ${name}.` }));
    expect(screen.getByTestId('address')).toHaveTextContent(path);
  }, 30_000);

  it('Enter abre o Estado achado, e não a linha do limite de um grupo sem resultado acima dele', async () => {
    // The wait is for the last page the search reads to be answered, however long the 20 pages take, not for a fixed time.
    let lastPageAnswered = () => {};
    const lastPage = new Promise<void>((resolve) => {
      lastPageAnswered = resolve;
    });
    const { dialog, field, user, write } = await openSearch({
      workflows: paged((index) => {
        if (index === 19) lastPageAnswered();
        return page(numbered(index * 50 + 1, 50), index + 1);
      }),
      states: page(named('Meta saldo')),
    });
    // No deadline of their own: each one waits for what it names, bounded only by the time of the test.
    const arrives = (name: string) => within(dialog).findByRole('option', { name }, { timeout: TEST_TIMEOUT });
    await arrives('Item 50.');
    await write('Item');
    await lastPage;
    await arrives('Há mais itens. Procure na lista de workflows.');

    await user.clear(field);
    await write('meta');
    expect(marked(dialog)).toBe('Meta saldo');
    await user.keyboard('{Enter}');

    expect(screen.getByTestId('address')).toHaveTextContent('/states/id-Meta%20saldo');
  }, TEST_TIMEOUT);

  it('pelas setas, chega à linha do limite, e Enter abre a lista de workflows', async () => {
    const { dialog, user, write } = await openSearch({
      workflows: paged((index) => page(numbered(index * 50 + 1, 50), index + 1)),
    });
    await option(dialog, 'Item 50.');
    await write('Item 1000.');
    await option(dialog, 'Há mais itens. Procure na lista de workflows.');
    expect(marked(dialog)).toBe('Item 1000.');

    await user.keyboard('{ArrowDown}');
    expect(marked(dialog)).toBe('Há mais itens. Procure na lista de workflows.');
    await user.keyboard('{Enter}');

    expect(screen.getByTestId('address')).toHaveTextContent('/workflows');
  }, 30_000);

  it('as setas rolam a lista até a opção marcada, sem passar do necessário', async () => {
    const scroll = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, options) {
      scroll(this.textContent, options);
    };
    try {
      const { dialog, user, write } = await openSearch({ workflows: page(named('Meta A', 'Meta B', 'Meta C')) });
      await option(dialog, 'Meta C');
      await write('meta');

      await user.keyboard('{ArrowDown}');
      expect(scroll).toHaveBeenLastCalledWith('Meta B', { block: 'nearest' });
      await user.keyboard('{ArrowUp}{ArrowUp}');
      expect(scroll).toHaveBeenLastCalledWith('Meta C', { block: 'nearest' });
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('com exatamente 1.000 itens, não avisa', async () => {
    const { dialog, write, reads } = await openSearch({
      workflows: paged((index) => page(numbered(index * 50 + 1, 50), index === 19 ? null : index + 1)),
    });
    await option(dialog, 'Item 50.');

    await write('Item 1000.');

    expect(await option(dialog, 'Item 1000.')).toBeInTheDocument();
    expect(within(dialog).queryByText(/Há mais itens/)).not.toBeInTheDocument();
    expect(reads('/v1/workflows')).toHaveLength(20);
  }, 30_000);

  it('a falha da segunda página avisa o grupo e mantém o que já foi achado', async () => {
    const { dialog, write, reads } = await openSearch({
      workflows: paged((index) => (index === 0 ? page(named('Comissão'), 1) : problem(403, 'no_permission'))),
    });
    await option(dialog, 'Comissão');

    await write('com');

    expect(
      await within(dialog).findByText('Não foi possível carregar workflows. A busca mostra só o resto.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: 'Comissão' })).toBeInTheDocument();
    expect(within(dialog).queryByText('Carregando as listas…')).not.toBeInTheDocument();
    expect(reads('/v1/workflows')).toHaveLength(2);
  });
});
