/**
 * The normal JWT login path is unchanged: with the bypass off the app calls
 * the backend, stores the tokens it gets back, and proxies the session with a
 * bearer token - no mock values anywhere.
 */
const env = process.env as Record<string, string | undefined>;
env.NODE_ENV = 'production';
delete env.MOCK_AUTH;

import test from 'node:test';
import assert from 'node:assert/strict';

const { NextRequest } = await import('next/server');
const { POST: login } = await import('../src/app/api/auth/login/route');
const { proxyToBackend } = await import('../src/lib/api/proxy');

type Call = { url: string; init: any };
const calls: Call[] = [];

const originalFetch = globalThis.fetch;
globalThis.fetch = (async (input: unknown, init: any) => {
  calls.push({ url: String(input), init });
  return new Response(
    JSON.stringify({
      success: true,
      data: {
        accessToken: 'real-access-token',
        refreshToken: 'real-refresh-token',
        user: {
          id: 'user-1',
          email: 'hr@example.com',
          firstName: 'Real',
          lastName: 'User',
        },
      },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}) as typeof fetch;

test.after(() => {
  globalThis.fetch = originalFetch;
});

function cookieHeader(res: Response): string {
  const headers = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === 'function') {
    return headers.getSetCookie().join('; ');
  }
  return res.headers.get('set-cookie') ?? '';
}

test('login posts the credentials to the backend', async () => {
  calls.length = 0;
  const req = new NextRequest('http://localhost/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'hr@example.com', password: 'correct horse' }),
  });

  const res = await login(req);
  assert.equal(res.status, 200);

  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.data.user.email, 'hr@example.com');
  assert.equal(body.data.user.id, 'user-1');

  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/auth\/login$/);
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    email: 'hr@example.com',
    password: 'correct horse',
  });
});

test('login stores the tokens the backend returned', async () => {
  calls.length = 0;
  const req = new NextRequest('http://localhost/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'hr@example.com', password: 'correct horse' }),
  });

  const res = await login(req);
  const cookies = cookieHeader(res);
  assert.match(cookies, /accessToken=real-access-token/);
  assert.match(cookies, /refreshToken=real-refresh-token/);
  assert.equal(/mock-access-token/.test(cookies), false);
  assert.equal(/mock-refresh-token/.test(cookies), false);
});

test('the proxy forwards the access token to the backend', async () => {
  calls.length = 0;
  const req = new NextRequest('http://localhost/api/users/me', {
    headers: { cookie: 'accessToken=real-access-token' },
  });

  const result = await proxyToBackend(req, '/users/me');
  assert.equal(result.status, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/users\/me$/);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer real-access-token');
});

test('the mock modules are never loaded when the bypass is off', () => {
  const loaded = (globalThis as unknown as { __resolvedModules: { url: string }[] })
    .__resolvedModules;
  const mockModules = loaded.filter((entry) => /mock-(auth|data)\.ts$/.test(entry.url));
  assert.deepEqual(mockModules, []);
});
