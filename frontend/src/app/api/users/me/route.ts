import { NextRequest, NextResponse } from 'next/server';
import { proxyToBackend, setAuthCookies, clearAuthCookies } from '@/lib/api/proxy';
import {
  MOCK_AUTH_ENABLED,
  assertMockAuthAllowed,
  isMockAuthConfigurationError,
  mockAuthConfigurationErrorBody,
} from '@/lib/api/auth-guard';

export async function PATCH(req: NextRequest) {
  try {
    assertMockAuthAllowed();
    const payload = await req.json();

    if (MOCK_AUTH_ENABLED) {
      // Dynamic import: the mock fixtures never enter the production module
      // graph, and auth-guard.ts has already refused the bypass in production.
      const { MOCK_USER } = await import('@/lib/api/mock-auth');
      return NextResponse.json({
        success: true,
        data: {
          id: MOCK_USER.id,
          email: MOCK_USER.email,
          firstName: payload.firstName ?? MOCK_USER.firstName,
          lastName: payload.lastName ?? MOCK_USER.lastName,
        },
      });
    }

    const { status, body, rotated, sessionExpired } = await proxyToBackend(
      req,
      '/users/me',
      { method: 'PATCH', body: JSON.stringify(payload) }
    );

    if (sessionExpired || status === 401) {
      const resp = NextResponse.json(
        { success: false, error: { message: 'Unauthorized' } },
        { status: 401 }
      );
      clearAuthCookies(resp);
      return resp;
    }

    if (status < 200 || status >= 300 || !body?.data) {
      return NextResponse.json(
        body ?? { success: false, error: { message: 'Failed to update profile' } },
        { status: status || 502 }
      );
    }

    const resp = NextResponse.json({
      success: true,
      data: {
        id: body.data.id,
        email: body.data.email,
        firstName: body.data.firstName,
        lastName: body.data.lastName,
      },
    });

    if (rotated) {
      setAuthCookies(resp, rotated.accessToken, rotated.refreshToken);
    }

    return resp;
  } catch (err) {
    if (isMockAuthConfigurationError(err)) {
      console.error('[api/users/me]', err.message);
      return NextResponse.json(mockAuthConfigurationErrorBody(err.message), {
        status: 500,
      });
    }
    return NextResponse.json(
      { success: false, error: { message: 'Failed to update profile' } },
      { status: 500 }
    );
  }
}
