/**
 * The mock auth bypass still works in development - it is a dev-only tool, it
 * just must never be reachable in production (see mock-auth-prod.test.ts).
 */
const env = process.env as Record<string, string | undefined>;
env.NODE_ENV = 'development';
env.MOCK_AUTH = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';

const { NextRequest } = await import('next/server');
const { POST: login } = await import('../src/app/api/auth/login/route');
const { GET: me } = await import('../src/app/api/auth/me/route');
const { PATCH: patchMe } = await import('../src/app/api/users/me/route');
const { proxyToBackend } = await import('../src/lib/api/proxy');

function cookieHeader(res: Response): string {
  const headers = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === 'function') {
    return headers.getSetCookie().join('; ');
  }
  return res.headers.get('set-cookie') ?? '';
}

test('the mock login accepts any credentials and sets the mock cookies', async () => {
  const req = new NextRequest('http://localhost/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'anyone@example.com', password: 'whatever' }),
  });

  const res = await login(req);
  assert.equal(res.status, 200);

  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.data.user.email, 'anyone@example.com');

  const cookies = cookieHeader(res);
  assert.match(cookies, /accessToken=mock-access-token/);
  assert.match(cookies, /refreshToken=mock-refresh-token/);
});

test('the mock session answers /api/auth/me from the mock user', async () => {
  const req = new NextRequest('http://localhost/api/auth/me', {
    headers: { cookie: 'refreshToken=mock-refresh-token' },
  });

  const res = await me(req);
  assert.equal(res.status, 200);

  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.data.email, 'demo@elevate-hr.local');
  assert.equal(body.data.role, 'superadmin');
  assert.ok(body.data.permissions.includes('scope.all'));
});

test('the mock session rejects a request without the mock cookie', async () => {
  const req = new NextRequest('http://localhost/api/auth/me');
  const res = await me(req);
  assert.equal(res.status, 401);
});

test('the mock profile update answers without a backend', async () => {
  const req = new NextRequest('http://localhost/api/users/me', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ firstName: 'New', lastName: 'Name' }),
  });

  const res = await patchMe(req);
  assert.equal(res.status, 200);

  const body = await res.json();
  assert.equal(body.data.firstName, 'New');
  assert.equal(body.data.email, 'demo@elevate-hr.local');
});

test('the proxy serves mock data and never calls the backend', async () => {
  const calls: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => {
    calls.push(String(input));
    throw new Error('the backend must not be called while the mock bypass is on');
  }) as typeof fetch;

  try {
    const req = new NextRequest('http://localhost/api/employees', {
      headers: { cookie: 'refreshToken=mock-refresh-token' },
    });
    const result = await proxyToBackend(req, '/employees');
    assert.equal(result.status, 200);
    assert.equal(result.body.success, true);
    assert.deepEqual(calls, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('the proxy rejects a request without the mock cookie', async () => {
  const req = new NextRequest('http://localhost/api/employees');
  const result = await proxyToBackend(req, '/employees');
  assert.equal(result.status, 401);
  assert.equal(result.sessionExpired, true);
});
