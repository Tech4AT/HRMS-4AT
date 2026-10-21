import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_API_URL } from '@/lib/api/backend';
import { setAuthCookies, clearAuthCookies } from '@/lib/api/proxy';
import {
  MOCK_AUTH_ENABLED,
  assertMockAuthAllowed,
  isMockAuthConfigurationError,
  mockAuthConfigurationErrorBody,
} from '@/lib/api/mock-guard';

/**
 * Exchange the refresh cookie for a fresh token pair and re-set both cookies.
 * The route handlers refresh transparently on 401, so a client rarely needs to
 * call this directly — it's here for an explicit "keep me signed in" nudge.
 */
export async function POST(req: NextRequest) {
  try {
    assertMockAuthAllowed();
  } catch (err) {
    if (isMockAuthConfigurationError(err)) {
      console.error('[api/auth/refresh]', err.message);
      return NextResponse.json(mockAuthConfigurationErrorBody(err.message), {
        status: 500,
      });
    }
    throw err;
  }

  const refreshToken = req.cookies.get('refreshToken')?.value;

  if (MOCK_AUTH_ENABLED) {
    // Dynamic import: the mock fixtures never enter the production module
    // graph, and mock-guard.ts has already refused the bypass in production.
    const { MOCK_ACCESS_TOKEN, MOCK_REFRESH_TOKEN } = await import(
      '@/lib/api/mock-auth'
    );
    if (refreshToken !== MOCK_REFRESH_TOKEN) {
      const resp = NextResponse.json(
        { success: false, error: { message: 'No session' } },
        { status: 401 }
      );
      clearAuthCookies(resp);
      return resp;
    }
    const resp = NextResponse.json({ success: true });
    setAuthCookies(resp, MOCK_ACCESS_TOKEN, MOCK_REFRESH_TOKEN);
    return resp;
  }

  if (!refreshToken) {
    const resp = NextResponse.json(
      { success: false, error: { message: 'No session' } },
      { status: 401 }
    );
    clearAuthCookies(resp);
    return resp;
  }

  try {
    const r = await fetch(`${BACKEND_API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!r.ok) {
      const resp = NextResponse.json(
        { success: false, error: { message: 'Session expired' } },
        { status: 401 }
      );
      clearAuthCookies(resp);
      return resp;
    }

    const data = await r.json();
    const resp = NextResponse.json({ success: true });
    setAuthCookies(resp, data.data.accessToken, data.data.refreshToken);
    return resp;
  } catch {
    return NextResponse.json(
      { success: false, error: { message: 'Refresh failed' } },
      { status: 500 }
    );
  }
}
