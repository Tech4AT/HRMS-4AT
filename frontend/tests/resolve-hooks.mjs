/**
 * Node module-resolution hooks for the test suite.
 *
 * The app is built by Next.js, which understands the `@/*` path alias from
 * `tsconfig.json` and the `next/server` subpath export. Plain Node does not,
 * so this hook teaches it both, and records every specifier it resolves so a
 * test can assert which modules were loaded (e.g. that the mock modules are
 * never loaded in production).
 *
 * Loaded via `--import ./tests/resolve-hooks.mjs`.
 */
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SRC = path.join(ROOT, 'src');
const NEXT_SERVER = path.join(ROOT, 'node_modules', 'next', 'server.js');

/** Every module specifier Node resolved in this process, with its final URL. */
globalThis.__resolvedModules = globalThis.__resolvedModules || [];

const CANDIDATE_SUFFIXES = [
  '',
  '.ts',
  '.tsx',
  '.mts',
  '.js',
  '.mjs',
  '/index.ts',
  '/index.tsx',
  '/index.js',
];

function resolveFile(base) {
  for (const suffix of CANDIDATE_SUFFIXES) {
    const candidate = base + suffix;
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const record = (url) => {
      globalThis.__resolvedModules.push({ specifier, url });
      return { url, shortCircuit: true };
    };

    if (specifier.startsWith('@/')) {
      const target = resolveFile(path.join(SRC, specifier.slice(2)));
      if (target) {
        return record(pathToFileURL(target).href);
      }
    }

    // `next` ships no "exports" map, so Node cannot resolve the `next/server`
    // subpath on its own - the package root file works.
    if (specifier === 'next/server' && existsSync(NEXT_SERVER)) {
      return record(pathToFileURL(NEXT_SERVER).href);
    }

    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL &&
      context.parentURL.startsWith('file:')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const target = resolveFile(path.resolve(parentDir, specifier));
      if (target) {
        return record(pathToFileURL(target).href);
      }
    }

    const resolved = nextResolve(specifier, context);
    globalThis.__resolvedModules.push({ specifier, url: resolved.url });
    return resolved;
  },
});
