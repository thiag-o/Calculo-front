// Support for the tests of the origin and of the newer version on the canvas and in Camadas (not a test and not shipped in
// the package): the canvas example with one Fonte over the result of "campanha" and one over a dataset.
import type { Schemas } from '../../../api';
import { exampleDraft, pointsHistory } from '../../canvas/canvas.test-support';
import { CAMPAIGN_ID, declared, usage } from '../dependencies.test-support';

export function originDraft({ version = 1, latest = 1 }: { version?: number | null; latest?: number } = {}): Schemas['Draft'] {
  const base = exampleDraft();
  const overResult = { ...pointsHistory(), id: 'do_resultado', name: 'Do resultado', dataset_id: null, dependency: 'campanha' };
  const overDataset = { ...pointsHistory(), id: 'do_dataset', name: 'Do dataset', list_name: 'historico', position: { x: 240, y: 320 }, outputs: [] };
  return {
    ...base,
    definition: {
      ...base.definition,
      schema_version: 8,
      dependencies: [declared('campanha', { workflow_id: CAMPAIGN_ID, version })],
      root: { ...base.definition.root, nodes: [...base.definition.root.nodes, overResult, overDataset] },
    },
    workflow_dependencies: [usage('campanha', { version, latest_version: latest, newer_available: version !== null && latest > version })],
  };
}
