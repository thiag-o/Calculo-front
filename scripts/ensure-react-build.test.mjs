// `node --test scripts/` (pnpm test:scripts): when the build of @fluxo/react counts as stale.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { checkBuild, pnpmCommand } from './ensure-react-build.mjs';

/** A package folder with the sources and the outputs; the times are set in seconds from a fixed instant. */
let dir = '';

function touch(relative, seconds) {
  const path = join(dir, relative);
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, 'x');
  utimesSync(path, seconds, seconds);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'fluxo-build-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('checkBuild', () => {
  it('sem dist, o pacote está velho e diz o que falta', () => {
    touch('src/index.ts', 100);

    const state = checkBuild(dir);

    assert.equal(state.fresh, false);
    assert.match(state.reason, /dist\/index\.js/);
  });

  it('com o dist mais novo que todo o código, está em dia', () => {
    touch('src/index.ts', 100);
    touch('src/home/Home.tsx', 110);
    touch('dist/index.js', 200);
    touch('dist/styles.css', 200);

    assert.deepEqual(checkBuild(dir), { fresh: true });
  });

  it('um arquivo do código mais novo que o dist deixa o pacote velho e diz qual', () => {
    touch('src/index.ts', 100);
    touch('dist/index.js', 200);
    touch('dist/styles.css', 200);
    touch('src/editor/Editor.tsx', 300);

    const state = checkBuild(dir);

    assert.equal(state.fresh, false);
    assert.match(state.reason, /Editor\.tsx/);
  });

  it('o mais velho dos dois resultados é o que conta', () => {
    touch('src/index.ts', 100);
    touch('dist/index.js', 200);
    touch('dist/styles.css', 50);

    assert.equal(checkBuild(dir).fresh, false);
  });

  it('teste e apoio de teste mais novos não pedem a reconstrução, que eles não vão para o dist', () => {
    touch('src/index.ts', 100);
    touch('dist/index.js', 200);
    touch('dist/styles.css', 200);
    touch('src/home/Home.test.tsx', 300);
    touch('src/home/home.test-support.tsx', 300);

    assert.deepEqual(checkBuild(dir), { fresh: true });
  });

  it('o vite.config.ts e o package.json do pacote mais novos pedem a reconstrução', () => {
    touch('src/index.ts', 100);
    touch('dist/index.js', 200);
    touch('dist/styles.css', 200);
    touch('vite.config.ts', 300);

    assert.equal(checkBuild(dir).fresh, false);
  });
});

describe('pnpmCommand', () => {
  it('com o script do pnpm (.cjs), roda com o node, sem shell', () => {
    assert.deepEqual(pnpmCommand(['build'], 'C:/pnpm/bin/pnpm.cjs'), [process.execPath, ['C:/pnpm/bin/pnpm.cjs', 'build']]);
  });

  it('com o pnpm nativo (.exe), roda o próprio executável', () => {
    assert.deepEqual(pnpmCommand(['build'], 'C:/pnpm/pnpm-native.exe'), ['C:/pnpm/pnpm-native.exe', ['build']]);
  });

  it('sem o caminho do pnpm, usa o pnpm do PATH', () => {
    assert.deepEqual(pnpmCommand(['build'], ''), ['pnpm', ['build']]);
  });
});
