/**
 * The server refuses to start when the mock auth bypass is requested in a
 * production build.
 */
const env = process.env as Record<string, string | undefined>;
env.NODE_ENV = 'production';
env.MOCK_AUTH = 'true';
env.NEXT_RUNTIME = 'nodejs';

import test from 'node:test';
import assert from 'node:assert/strict';

const { register } = await import('../src/instrumentation');

function captureExitAndError(fn: () => void) {
  const originalExit = process.exit;
  const originalError = console.error;
  const exits: (number | undefined)[] = [];
  const logs: string[] = [];
  process.exit = ((code?: number) => {
    exits.push(code);
  }) as typeof process.exit;
  console.error = (...args: unknown[]) => {
    logs.push(args.map(String).join(' '));
  };
  try {
    fn();
  } finally {
    process.exit = originalExit;
    console.error = originalError;
  }
  return { exits, logs };
}

test('the server exits with code 1 when the bypass is enabled in production', () => {
  const { exits, logs } = captureExitAndError(() => register());
  assert.deepEqual(exits, [1]);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /MOCK_AUTH/);
  assert.match(logs[0], /production/);
});

test('the edge runtime reports the misconfiguration as a thrown error', () => {
  const previous = env.NEXT_RUNTIME;
  env.NEXT_RUNTIME = 'edge';
  try {
    const { exits } = captureExitAndError(() => {
      assert.throws(() => register(), /MOCK_AUTH/);
    });
    assert.deepEqual(exits, []);
  } finally {
    env.NEXT_RUNTIME = previous;
  }
});

test('a clean production environment starts normally', () => {
  const previousMock = env.MOCK_AUTH;
  delete env.MOCK_AUTH;
  try {
    const { exits, logs } = captureExitAndError(() => register());
    assert.deepEqual(exits, []);
    assert.deepEqual(logs, []);
  } finally {
    env.MOCK_AUTH = previousMock;
  }
});

test('a development server with the bypass on starts normally', () => {
  const previousNodeEnv = env.NODE_ENV;
  env.NODE_ENV = 'development';
  try {
    const { exits, logs } = captureExitAndError(() => register());
    assert.deepEqual(exits, []);
    assert.deepEqual(logs, []);
  } finally {
    env.NODE_ENV = previousNodeEnv;
  }
});
