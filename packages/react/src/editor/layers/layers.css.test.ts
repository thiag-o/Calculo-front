import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// jsdom does not lay out: the widths were measured in Chromium (F268), this keeps the rule that gives them.
const CSS = readFileSync(resolve(process.cwd(), 'src/editor/layers/layers.css'), 'utf8').replace(/\r\n/g, '\n');

describe('estilo das Camadas', () => {
  it('o nome do bloco tem prioridade sobre a origem: não encolhe enquanto a origem passa do mínimo', () => {
    expect(CSS).toContain(`.fc-layers-title > .fc-layers-label {
  flex: 0 0 auto;
  max-width: calc(100% - 9ch - var(--fc-space-6));
}`);
  });
});
