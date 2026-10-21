/**
 * A production build must never honour the mock auth bypass. With
 * MOCK_AUTH=true and NODE_ENV=production every entry point that can reach the
 * mock path fails loudly, and the mock modules are never loaded at all.
 */
const env = process.env as Record<string, string | undefined>;
env.NODE_ENV = 'production';
env.MOCK_AUTH = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';

const { NextRequest } = await import('next/server');
const { POST: login } = await import('../src/app/api/auth/login/route');
const { GET: me } = await import('../src/app/api/auth/me/route');
const { POST: refresh } = await import('../src/app/api/auth/refresh/route');
const { POST: logout } = await import('../src/app/api/auth/logout/route');
const { PATCH: patchMe } = await import('../src/app/api/users/me/route');
const { proxyToBackend } = await import('../src/lib/api/proxy');

function assertRefused(res: Response) {
  assert.equal(res.status, 500);
  return res.json().then((body: any) => {
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'MOCK_AUTH_DISABLED');
    assert.match(body.error.message, /MOCK_AUTH/);
    assert.match(body.error.message, /production/);
  });
}

test('the mock login refuses to sign anyone in', async () => {
  const req = new NextRequest('http://localhost/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'attacker@example.com', password: 'whatever' }),
  });

  const res = await login(req);
  await assertRefused(res);
  assert.equal((res.headers.get('set-cookie') ?? '').includes('mock-access-token'), false);
});

test('the mock session is refused', async () => {
  const req = new NextRequest('http://localhost/api/auth/me', {
    headers: { cookie: 'refreshToken=mock-refresh-token' },
  });

  const res = await me(req);
  await assertRefused(res);
});

test('the mock refresh is refused', async () => {
  const req = new NextRequest('http://localhost/api/auth/refresh', {
    method: 'POST',
    headers: { cookie: 'refreshToken=mock-refresh-token' },
  });

  const res = await refresh(req);
  await assertRefused(res);
});

test('the mock logout is refused', async () => {
  const req = new NextRequest('http://localhost/api/auth/logout', {
    method: 'POST',
    headers: { cookie: 'refreshToken=mock-refresh-token' },
  });

  const res = await logout(req);
  await assertRefused(res);
});

test('the mock profile update is refused', async () => {
  const req = new NextRequest('http://localhost/api/users/me', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ firstName: 'New' }),
  });

  const res = await patchMe(req);
  await assertRefused(res);
});

test('the proxy refuses to serve mock data', async () => {
  const req = new NextRequest('http://localhost/api/employees', {
    headers: { cookie: 'refreshToken=mock-refresh-token' },
  });

  await assert.rejects(
    () => proxyToBackend(req, '/employees'),
    (err: Error) => {
      assert.match(err.message, /MOCK_AUTH/);
      assert.match(err.message, /production/);
      return true;
    },
  );
});

test('the mock modules are never loaded in production', () => {
  const loaded = (globalThis as unknown as { __resolvedModules: { url: string }[] })
    .__resolvedModules;
  const mockModules = loaded.filter((entry) => /mock-(auth|data)\.ts$/.test(entry.url));
  assert.deepEqual(mockModules, []);
});
