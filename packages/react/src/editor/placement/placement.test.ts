import { describe, expect, it } from 'vitest';
import { addBlock, newBlock, newSourceBlock, placeBlock } from '../canvas/blocks';
import { exampleDefinition } from '../canvas/canvas.test-support';
import type { WorkflowDefinition } from '../draft';
import { barPositions, freePosition, nodeSize, rememberSize } from './placement';

const DATASET_ORIGIN = { dataset_id: null, dependency: 'campanha' } as const;

function withNodes(nodes: WorkflowDefinition['root']['nodes']): WorkflowDefinition {
  return { ...exampleDefinition(), root: { batch_source: null, inputs: [], nodes, output: { fields: [] } } };
}

function originSource() {
  return newSourceBlock(exampleDefinition(), DATASET_ORIGIN, [{ id: 'a', name: 'chave' }], { x: 0, y: 0 })!;
}

/** Whether a 200×80 block at `position` covers the rectangle. */
function covers(position: { x: number; y: number }, rect: { x: number; y: number; width: number; height: number }) {
  return position.x < rect.x + rect.width && rect.x < position.x + 200 && position.y < rect.y + rect.height && rect.y < position.y + 80;
}

describe('freePosition', () => {
  it('centra o bloco no ponto, na grade de 16px', () => {
    expect(freePosition(withNodes([]), { x: 503, y: 301 })).toEqual({ x: 400, y: 256 });
  });

  it('desce e vai para a direita enquanto cobriria outro bloco', () => {
    // "Elegibilidade" is at (0, 0), "Pontos" at (240, 0) and "Total" at (240, 160), 200×80 each: it goes down until it clears all.
    expect(freePosition(exampleDefinition(), { x: 100, y: 40 })).toEqual({ x: 240, y: 240 });
  });

  it('não cobre a Fonte com origem, 18px mais alta que os outros blocos', () => {
    // 80px under it is free for a common block, not for one with the origin line (98px).
    expect(freePosition(withNodes([originSource()]), { x: 100, y: 136 })).toEqual({ x: 24, y: 120 });
  });

  it('a Fonte com origem nova não cobre o bloco de baixo', () => {
    const alone = withNodes([newBlock(exampleDefinition(), 'calculation', { x: 0, y: 96 })]);

    expect(placeBlock(alone, originSource(), { x: 100, y: 40 }).position).not.toEqual({ x: 0, y: 0 });
    expect(freePosition(alone, { x: 100, y: 40 })).toEqual({ x: 0, y: 0 });
  });

  it('usa o tamanho medido pelo canvas', () => {
    const definition = exampleDefinition();
    for (const node of definition.root.nodes) rememberSize(definition, node, { width: 200, height: 200 });

    expect(freePosition(definition, { x: 100, y: 40 }).y).toBeGreaterThanOrEqual(200);
  });

  it('num canvas cheio, não para sobre as barras Entradas e Saída e não cobre nenhum bloco', () => {
    let definition = exampleDefinition();
    for (let index = 0; index < 12; index += 1) {
      definition = addBlock(definition, placeBlock(definition, newBlock(definition, 'calculation', { x: 0, y: 0 }), { x: 340, y: 40 }));
    }
    const { nodes } = definition.root;
    const bars = barPositions(nodes, (node) => nodeSize(node).width);
    rememberSize(definition, 'inputs', { width: 200, height: 400 });
    rememberSize(definition, 'output', { width: 200, height: 400 });

    // Asked over each bar.
    for (const bar of [bars.inputsPosition, bars.outputPosition]) {
      const position = freePosition(definition, { x: bar.x + 100, y: bar.y + 40 });
      for (const rect of [{ ...bars.inputsPosition, width: 200, height: 400 }, { ...bars.outputPosition, width: 200, height: 400 }]) {
        expect(covers(position, rect)).toBe(false);
      }
      for (const node of nodes) expect(covers(position, { ...node.position, ...nodeSize(node) })).toBe(false);
    }
  });
});
