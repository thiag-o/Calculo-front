// The cleanup order of the epic 12 tests (ensaio do épico 12, item 2): a function the test created is deleted after the workflow
// that uses it, and a function still in use by something the test did not delete is accepted, not an error.
import { expect, test } from '@playwright/test';
import { deleteCreatedInOrder, type Removal } from './cleanup';

/** A backend that refuses to delete a function while a workflow uses it, and the list of what the test tracked, in order. */
function backend(users: Record<string, string[]>) {
  const alive = new Set(['batch', 'function', 'other']);
  let tracked: string[] = [];
  const removal: Removal = {
    track: (_page, _origin, id) => {
      tracked = [...tracked, id];
    },
    deleteAll: async () => {
      const failures: string[] = [];
      for (const id of tracked) {
        const usedBy = (users[id] ?? []).filter((user) => alive.has(user));
        if (usedBy.length > 0) failures.push(`${id}: 409 function_in_use`);
        else alive.delete(id);
      }
      tracked = [];
      return failures;
    },
  };
  return { alive, removal };
}

test('apaga a função depois do workflow que a usa, mesmo rastreada antes dele', async ({ page }) => {
  const api = backend({ function: ['batch'] });
  // The function was tracked first: the first pass meets `function_in_use`.
  api.removal.track(page, 'http://api', 'function');
  api.removal.track(page, 'http://api', 'batch');

  const left = await deleteCreatedInOrder(page, 'http://api', api.removal);

  expect(left).toEqual([]);
  expect([...api.alive]).toEqual(['other']);
});

test('uma função em uso por quem o teste não apagou continua e é aceita', async ({ page }) => {
  const api = backend({ function: ['other'] });
  api.removal.track(page, 'http://api', 'function');

  const left = await deleteCreatedInOrder(page, 'http://api', api.removal);

  expect(left).toEqual([]);
  expect(api.alive.has('function')).toBe(true);
});

test('um erro que não é do que o teste pode deixar volta na lista', async ({ page }) => {
  // The first pass fails twice; the second one, over the function tracked again, still finds it in use.
  const passes = [['abc: 500 internal_error', 'def: 409 function_in_use'], ['def: 409 function_in_use']];
  const removal: Removal = { track: () => undefined, deleteAll: async () => passes.shift() ?? [] };

  const left = await deleteCreatedInOrder(page, 'http://api', removal);

  expect(left).toEqual(['abc: 500 internal_error']);
});
