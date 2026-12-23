import { act, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { exampleDraft, renderPanel } from '../properties/properties.test-support';
import { analysisResponse } from './analysis.test-support';
import { SAVE_DELAY_MS } from './DraftEditor';

// D343: the editor writes the version 8. Opening an older draft is not a change: nothing is saved until the first edit.

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
});

const CAMPAIGN = { alias: 'campanha', workflow_id: '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', version: 1, parameters: [] };

/** Answers the analysis and the save, and keeps the bodies of the saves. */
function stubApi() {
  const saves: { definition: Schemas['WorkflowDefinition'] }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      const body = request.method === 'GET' ? undefined : JSON.parse(await request.clone().text());
      const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (url.pathname.endsWith('/draft/analysis')) return json(analysisResponse());
      if (request.method === 'PUT') {
        saves.push(body);
        return json({ ...exampleDraft(), revision: 4, definition: body.definition });
      }
      return new Response('rota não simulada', { status: 599 });
    }),
  );
  return saves;
}

function version7Draft(): Schemas['Draft'] {
  const draft = exampleDraft();
  draft.definition = { ...draft.definition, schema_version: 7 };
  delete draft.definition.dependencies;
  return draft;
}

async function wait() {
  await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS * 3));
}

describe('o editor grava a versão 8', () => {
  it('um rascunho da versão 7 aberto e não mexido não pede gravação, nem ao fechar', async () => {
    const saves = stubApi();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const { unmount, editor } = renderPanel({ draft: version7Draft() });

    expect(editor().definition.schema_version).toBe(7);
    expect(editor().definition.dependencies).toEqual([]);
    await wait();
    unmount();
    await act(() => Promise.resolve());

    expect(saves).toEqual([]);
  });

  it('a primeira edição grava a versão 8, com dependencies vazio e o resto igual', async () => {
    const saves = stubApi();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const draft = version7Draft();
    const { editor } = renderPanel({ draft });

    act(() => editor().change((current) => ({ ...current, settings: { ...current.settings, error_policy: 'null_with_warning' } })));
    await wait();

    const opened = draft.definition;
    expect(saves).toHaveLength(1);
    expect(saves[0]!.definition).toEqual({ ...opened, schema_version: 8, dependencies: [], settings: { ...opened.settings, error_policy: 'null_with_warning' } });
  });

  it('um rascunho da versão 8 com uma dependência, lido e editado em outro ponto, grava a dependência igual', async () => {
    const saves = stubApi();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const draft = exampleDraft();
    draft.definition = { ...draft.definition, schema_version: 8, dependencies: [CAMPAIGN] };
    const { editor } = renderPanel({ draft });

    expect(editor().definition.dependencies).toBe(draft.definition.dependencies);
    act(() => editor().change((current) => ({ ...current, settings: { ...current.settings, error_policy: 'null_with_warning' } })));
    await wait();

    expect(saves[0]!.definition.schema_version).toBe(8);
    expect(saves[0]!.definition.dependencies).toEqual([CAMPAIGN]);
  });

  it('uma função nova, ou vinda do Componentizar, sem parameters nem dependencies, sai na versão 8 na primeira edição', async () => {
    const saves = stubApi();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const draft: Schemas['Draft'] = {
      ...exampleDraft(),
      definition: {
        schema_version: 7,
        kind: 'function',
        settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' } },
        root: { inputs: [], nodes: [], output: { fields: [] } },
      },
    };
    const { editor } = renderPanel({ draft });

    act(() => editor().change((current) => ({ ...current, settings: { ...current.settings, error_policy: 'null_with_warning' } })));
    await wait();

    expect(saves[0]!.definition).toMatchObject({ schema_version: 8, kind: 'function', parameters: [], dependencies: [], root: { batch_source: null } });
  });
});
