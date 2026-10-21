import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

/** Files that can reach the mock branch and therefore need the guard. */
const MOCK_REACHABLE_FILES = [
  'src/app/api/auth/login/route.ts',
  'src/app/api/auth/logout/route.ts',
  'src/app/api/auth/me/route.ts',
  'src/app/api/auth/refresh/route.ts',
  'src/app/api/users/me/route.ts',
  'src/lib/api/proxy.ts',
];

function read(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), 'utf8');
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full, out);
    } else if (/\.tsx?$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

function sourceFiles(): string[] {
  return walk(SRC).map((p) => path.relative(ROOT, p).split(path.sep).join('/'));
}

/** Removes comments so scans look at code, not prose. */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** Removes dynamic `import()` calls so only static imports remain. */
function stripDynamicImports(source: string): string {
  return source.replace(/\bimport\s*\(\s*['"][^'"]+['"]\s*\)/g, 'DYNAMIC_IMPORT');
}

/** The mock modules a file pulls in with a *static* import. */
function staticMockImports(source: string): string[] {
  const withoutDynamic = stripDynamicImports(stripComments(source));
  const hits: string[] = [];
  for (const match of withoutDynamic.matchAll(/from\s*['"]([^'"]+)['"]/g)) {
    if (/mock-(auth|data)/.test(match[1])) hits.push(match[1]);
  }
  for (const match of withoutDynamic.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)) {
    if (/mock-(auth|data)/.test(match[1])) hits.push(match[1]);
  }
  return hits;
}

/** The mock modules a file pulls in with a *dynamic* import. */
function dynamicMockImports(source: string): string[] {
  const hits: string[] = [];
  for (const match of source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    if (/mock-(auth|data)/.test(match[1])) hits.push(match[1]);
  }
  return hits;
}

test('.env.example ships MOCK_AUTH=false', () => {
  const env = read('.env.example');
  const settings = env
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  const mockAuth = settings.filter((line) => line.startsWith('MOCK_AUTH='));
  assert.deepEqual(mockAuth, ['MOCK_AUTH=false']);
  assert.equal(/MOCK_AUTH\s*=\s*true/.test(env), false);
});

test('no source file statically imports the mock modules', () => {
  const offenders: string[] = [];
  for (const file of sourceFiles()) {
    const hits = staticMockImports(read(file));
    if (hits.length) offenders.push(`${file} -> ${hits.join(', ')}`);
  }
  assert.deepEqual(offenders, []);
});

test('DATA-08: no production path statically imports a mock module', () => {
  // The standards' check for DATA-08 is
  //   git grep -lE "from ['\"].*mock" -- frontend/src/app
  // which must come back empty.
  const offenders = sourceFiles().filter((file) =>
    /from\s+['"][^'"]*mock/i.test(stripComments(read(file))),
  );
  assert.deepEqual(offenders, []);
});

test('the bypass flag is read in exactly one place', () => {
  const readers = sourceFiles().filter((file) =>
    /\bMOCK_AUTH\b/.test(stripComments(read(file))),
  );
  assert.deepEqual(readers, ['src/lib/api/auth-guard.ts']);
});

test('every mock-reachable entry point calls the guard', () => {
  for (const file of MOCK_REACHABLE_FILES) {
    const source = read(file);
    assert.match(
      source,
      /assertMockAuthAllowed\s*\(/,
      `${file} must call assertMockAuthAllowed()`,
    );
  }
});

test('the mock fixtures are only reachable through a dynamic import', () => {
  const needsMockAuth = [
    'src/app/api/auth/login/route.ts',
    'src/app/api/auth/me/route.ts',
    'src/app/api/auth/refresh/route.ts',
    'src/app/api/users/me/route.ts',
    'src/lib/api/proxy.ts',
  ];
  for (const file of needsMockAuth) {
    const dynamic = dynamicMockImports(read(file));
    assert.ok(
      dynamic.some((spec) => spec.includes('mock-auth')),
      `${file} must load mock-auth with a dynamic import`,
    );
  }
});

test('the proxy loads the mock backend with a dynamic import', () => {
  const dynamic = dynamicMockImports(read('src/lib/api/proxy.ts'));
  assert.ok(dynamic.some((spec) => spec.includes('mock-data')));
  assert.ok(dynamic.some((spec) => spec.includes('mock-auth')));
});

test('the enable flag lives in the guard, not in the mock fixtures', () => {
  const guard = read('src/lib/api/auth-guard.ts');
  assert.match(guard, /export const MOCK_AUTH_ENABLED/);
  assert.equal(/export const MOCK_AUTH_ENABLED/.test(read('src/lib/api/mock-auth.ts')), false);
  assert.equal(/MOCK_AUTH_ENABLED/.test(read('src/lib/api/mock-data.ts')), false);
});

test('the server refuses to start with the bypass enabled in production', () => {
  const instrumentation = read('src/instrumentation.ts');
  assert.match(instrumentation, /export function register\s*\(/);
  assert.match(instrumentation, /assertMockAuthAllowed\s*\(/);
});
