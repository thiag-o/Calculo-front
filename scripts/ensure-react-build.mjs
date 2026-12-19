// Runs before `pnpm e2e`, `pnpm e2e:real` and `pnpm e2e:visual`. The shell the Playwright servers build reads `@fluxo/react` from
// `packages/react/dist`, so a `dist` older than the code under test runs the old screens and fails tests that have nothing wrong
// (F201: 13 false failures). This script compares the newest source file with the oldest build output and, when the build is
// missing or stale, rebuilds it with `pnpm --filter @fluxo/react build` (about a minute). With a fresh build it only reads the file
// times: no wait at all. It stops with the build's own output when the build fails.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_NAME = '@fluxo/react';
/** The outputs that must be newer than the code: the library and its styles. */
const BUILD_OUTPUTS = ['dist/index.js', 'dist/styles.css'];
/** Files of the package outside `src/` that change what the build produces. */
const BUILD_INPUTS = ['package.json', 'vite.config.ts', 'tsconfig.json'];
/** Tests and their support never reach `dist`, so changing them must not rebuild it. */
const NOT_SHIPPED = /\.(?:test|spec)\.[cm]?[jt]sx?$|\.test-support\.[cm]?[jt]sx?$/;

/**
 * The most recent change among the files that make the build (ms since the epoch), and which file it is.
 * @param {string} packageDir the folder of `@fluxo/react`
 * @returns {{ time: number; file: string }}
 */
export function newestSource(packageDir) {
  let newest = { time: 0, file: '' };
  /** @param {string} path */
  function consider(path) {
    const time = statSync(path).mtimeMs;
    if (time > newest.time) newest = { time, file: path };
  }
  /** @param {string} dir */
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (!NOT_SHIPPED.test(entry.name)) consider(path);
    }
  }
  walk(join(packageDir, 'src'));
  for (const input of BUILD_INPUTS) {
    const path = join(packageDir, input);
    if (existsSync(path)) consider(path);
  }
  return newest;
}

/**
 * Whether the build is usable: every output exists and none is older than the newest source.
 * @param {string} packageDir the folder of `@fluxo/react`
 * @returns {{ fresh: true } | { fresh: false; reason: string }}
 */
export function checkBuild(packageDir) {
  const missing = BUILD_OUTPUTS.filter((output) => !existsSync(join(packageDir, output)));
  if (missing.length > 0) return { fresh: false, reason: `falta ${missing.join(' e ')}` };
  const oldestOutput = Math.min(...BUILD_OUTPUTS.map((output) => statSync(join(packageDir, output)).mtimeMs));
  const source = newestSource(packageDir);
  if (source.time > oldestOutput) return { fresh: false, reason: `${relative(packageDir, source.file)} é mais novo que o dist` };
  return { fresh: true };
}

/**
 * How to start pnpm. Run by pnpm, `npm_execpath` is pnpm's own entry: a script (run with node) or, in the native builds, an
 * executable (run as it is). Without it (the script run by hand), the `pnpm` of the PATH, which on Windows is a `.cmd`.
 * @param {string[]} args
 * @returns {[string, string[]]}
 */
export function pnpmCommand(args, execpath = process.env.npm_execpath) {
  if (!execpath) return ['pnpm', args];
  return /\.[cm]?js$/i.test(execpath) ? [process.execPath, [execpath, ...args]] : [execpath, args];
}

/** Only the `pnpm` found on the PATH (or a `.cmd`) needs a shell to start on Windows. */
function needsShell(execpath = process.env.npm_execpath) {
  return !execpath || /\.(?:cmd|bat)$/i.test(execpath);
}

/** Runs the build of the package; `true` when it succeeded. Quiet, except for the output of a failure. */
function rebuild(rootDir) {
  const args = ['--filter', PACKAGE_NAME, 'build'];
  const result = spawnSync(...pnpmCommand(args), { cwd: rootDir, encoding: 'utf8', shell: needsShell() });
  if (result.status === 0) return true;
  process.stderr.write(`${result.stdout ?? ''}${result.stderr ?? ''}`);
  return false;
}

function main() {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const packageDir = join(rootDir, 'packages', 'react');
  const state = checkBuild(packageDir);
  if (state.fresh) return 0;
  const started = Date.now();
  console.log(`O pacote ${PACKAGE_NAME} está velho (${state.reason}); reconstruindo antes dos testes ponta a ponta…`);
  if (!rebuild(rootDir)) {
    console.error(`Não foi possível reconstruir o ${PACKAGE_NAME}. Corrija o erro acima (rode "pnpm build") e tente de novo.`);
    return 1;
  }
  console.log(`${PACKAGE_NAME} reconstruído em ${Math.round((Date.now() - started) / 1000)} s.`);
  return 0;
}

// Only when run as the command, not when the tests import it.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main();
