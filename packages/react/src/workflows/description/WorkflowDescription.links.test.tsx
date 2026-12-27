import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { Workflows } from '../Workflows';
import { WorkflowDescription } from './WorkflowDescription';
import { WorkflowDiff } from './WorkflowDiff';
import { DESCRIPTION_V2, DIFF_V2, WORKFLOW_ID, json, renderScreen, respondPublished, simulateApi } from './description.test-support';

const ORIGIN_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31';
const ORIGIN_NAME = 'Campanha de referência — origem';
const SLOW = { timeout: 4000 };

function segment(kind: Schemas['DescriptionSegment']['kind'], text: string): Schemas['DescriptionSegment'] {
  return { kind, text, workflow_id: null, version: null };
}

const LINK: Schemas['DescriptionSegment'] = { kind: 'link', text: ORIGIN_NAME, workflow_id: ORIGIN_ID, version: 1 };

function descriptionLinking(link: Schemas['DescriptionSegment']): Schemas['Description'] {
  return {
    ...DESCRIPTION_V2,
    sections: [
      {
        key: 'sources',
        title: 'Dados que complementam',
        items: [{ node_id: 'itens', title: 'Itens da nota', lines: [[segment('text', 'Usa o resultado de '), link, segment('text', '.')]], children: [] }],
      },
    ],
  };
}

const DESCRIPTION = descriptionLinking(LINK);

/** Contract example `DescriptionDiffDependencyVersion`. */
const DIFF_DEPENDENCY: Schemas['DescriptionDiff'] = {
  ...DIFF_V2,
  changes: [
    {
      section: 'sources',
      node_id: 'itens',
      kind: 'changed',
      segments: [LINK, segment('text', ': a dependência passou da '), segment('value', 'v1'), segment('text', ' para a '), segment('value', 'v2'), segment('text', '.')],
    },
  ],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function describeScreen(onOpenWorkflow?: (id: string, version: number | null) => void, description = DESCRIPTION) {
  const api = simulateApi();
  respondPublished(api);
  api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/description`, json(description));
  return renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} onOpenWorkflow={onOpenWorkflow} />);
}

describe('Link para outro workflow na descrição e no diff', () => {
  it('abre a Visão geral por clique', async () => {
    const onOpenWorkflow = vi.fn();
    const { user } = describeScreen(onOpenWorkflow);

    await user.click(await screen.findByRole('button', { name: ORIGIN_NAME }, SLOW));
    expect(onOpenWorkflow).toHaveBeenCalledWith(ORIGIN_ID, 1);
  });

  it('abre a Visão geral pelo teclado', async () => {
    const onOpenWorkflow = vi.fn();
    const { user } = describeScreen(onOpenWorkflow);

    const link = await screen.findByRole('button', { name: ORIGIN_NAME }, SLOW);
    link.focus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onOpenWorkflow).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['uma versão substituída (superseded): a tela dessa versão', 1, { view: 'version', id: ORIGIN_ID, number: 1 }],
    ['nenhuma versão: a Visão geral', null, { view: 'overview', id: ORIGIN_ID }],
  ] as const)('pelo <Workflows>, o trecho com %s', async (_case, version, location) => {
    const api = simulateApi();
    respondPublished(api);
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/description`, json(descriptionLinking({ ...LINK, version })));
    const onLocationChange = vi.fn();
    const { user } = renderScreen(
      <Workflows location={{ view: 'description', id: WORKFLOW_ID }} onLocationChange={onLocationChange} renderEditor={() => null} />,
    );

    await user.click(await screen.findByRole('button', { name: ORIGIN_NAME }, SLOW));
    expect(onLocationChange).toHaveBeenCalledWith(location);
  });

  // The published version of the origin is another one (v3): the link keeps the version the sentence points to.
  it.each([
    ['uma versão substituída (superseded)', 1],
    ['nenhuma versão', null],
  ])('passa junto com o workflow a versão do trecho: %s', async (_case, version) => {
    const onOpenWorkflow = vi.fn();
    const { user } = describeScreen(onOpenWorkflow, descriptionLinking({ ...LINK, version }));

    await user.click(await screen.findByRole('button', { name: ORIGIN_NAME }, SLOW));
    expect(onOpenWorkflow).toHaveBeenCalledWith(ORIGIN_ID, version);
  });

  it('sem a navegação, o nome é só texto', async () => {
    describeScreen();

    expect(await screen.findByText(ORIGIN_NAME, undefined, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ORIGIN_NAME })).not.toBeInTheDocument();
  });

  it('no diff da dependência, o nome também é o link', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/diff`, json(DIFF_DEPENDENCY));
    const onOpenWorkflow = vi.fn();
    const { user } = renderScreen(
      <WorkflowDiff workflowId={WORKFLOW_ID} target={{ kind: 'version', number: 2 }} onOpenWorkflow={onOpenWorkflow} />,
    );

    const section = await screen.findByRole('region', { name: 'Dados que complementam' }, SLOW);
    expect(section).toHaveTextContent(`${ORIGIN_NAME}: a dependência passou da v1 para a v2.`);
    await user.click(within(section).getByRole('button', { name: ORIGIN_NAME }));
    expect(onOpenWorkflow).toHaveBeenCalledWith(ORIGIN_ID, 1);
  });
});
