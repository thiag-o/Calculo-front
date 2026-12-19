// D302: the sentence of the null list ("the items are only kept in the full trace level") lives in `records/MultipleItems.tsx`, is exported
// by the `records` index and is the one the "Depurar" screen shows: two copies would drift apart.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LIST_NOT_KEPT_NOTE } from '../debug/values';
import { ITEMS_ONLY_IN_FULL_NOTE } from '.';

const SENTENCE = 'Os itens só ficam guardados no nível de trace completo.';

describe('A nota da lista nula', () => {
  it('é exportada pelo índice de records e é a mesma que o Depurar mostra', () => {
    expect(ITEMS_ONLY_IN_FULL_NOTE).toBe(SENTENCE);
    expect(LIST_NOT_KEPT_NOTE).toBe(ITEMS_ONLY_IN_FULL_NOTE);
  });

  it('o Depurar não guarda uma cópia do texto: ele vem de records', () => {
    const values = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'debug', 'values.ts'), 'utf8');
    expect(values).not.toContain(SENTENCE);
  });
});
