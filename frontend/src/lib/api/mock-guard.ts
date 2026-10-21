/**
 * Guard around the local-only mock auth bypass (`MOCK_AUTH=true`).
 *
 * The bypass used to be a bare `process.env.MOCK_AUTH === 'true'` check, and
 * `.env.example` shipped `MOCK_AUTH=true`. A box that copied that file ended
 * up accepting any email/password and authenticating every proxied request
 * with a static token, with a mock user that holds `scope.all` and the
 * superadmin archetype. This module is the single place that decides whether
 * the bypass may run:
 *
 *  - `MOCK_AUTH` must be exactly `"true"`, AND
 *  - `NODE_ENV` must not be `"production"`.
 *
 * When both hold, {@link assertMockAuthAllowed} throws a
 * {@link MockAuthConfigurationError} so the misconfiguration is loud - the
 * server refuses to start and every request fails with a clear message -
 * instead of silently degrading into an open door.
 *
 * This module deliberately imports nothing. It is the only mock-related module
 * the production route handlers may import statically: the mock fixtures
 * (`mock-auth.ts`) and the mock backend (`mock-data.ts`) are loaded with a
 * dynamic `import()` on the mock branch only, so they never enter the
 * production module graph.
 */

/** The subset of the environment the guard reads. */
export type MockAuthEnv = {
  MOCK_AUTH?: string | undefined;
  NODE_ENV?: string | undefined;
};

/** Message used for every mock-auth misconfiguration. */
export const MOCK_AUTH_PRODUCTION_ERROR =
  'MOCK_AUTH=true is a development-only auth bypass and cannot be enabled when ' +
  'NODE_ENV=production. Remove MOCK_AUTH from the production environment (or ' +
  'set MOCK_AUTH=false) and restart the server.';

/**
 * Thrown when the mock auth bypass is requested in a production build.
 * Route handlers catch it to return an explicit 500 instead of a generic
 * "something went wrong" body.
 */
export class MockAuthConfigurationError extends Error {
  constructor(message: string = MOCK_AUTH_PRODUCTION_ERROR) {
    super(message);
    this.name = 'MockAuthConfigurationError';
  }
}

/** True when the process runs as a production build. */
export function isProduction(env: MockAuthEnv = process.env): boolean {
  return env.NODE_ENV === 'production';
}

/** True when the environment asks for the mock auth bypass. */
export function isMockAuthRequested(env: MockAuthEnv = process.env): boolean {
  return env.MOCK_AUTH === 'true';
}

/**
 * True only when the bypass is both requested *and* allowed to run - always
 * false in production.
 */
export function isMockAuthEnabled(env: MockAuthEnv = process.env): boolean {
  return isMockAuthRequested(env) && !isProduction(env);
}

/**
 * Throws {@link MockAuthConfigurationError} when the bypass is requested in
 * production. Call this at the top of every entry point that can reach the
 * mock path (route handlers, the proxy, server startup).
 */
export function assertMockAuthAllowed(env: MockAuthEnv = process.env): void {
  if (isProduction(env) && isMockAuthRequested(env)) {
    throw new MockAuthConfigurationError();
  }
}

/** Type guard for {@link MockAuthConfigurationError}. */
export function isMockAuthConfigurationError(
  err: unknown,
): err is MockAuthConfigurationError {
  return err instanceof MockAuthConfigurationError;
}

/** Error body returned to clients when the bypass is misconfigured. */
export function mockAuthConfigurationErrorBody(
  message: string = MOCK_AUTH_PRODUCTION_ERROR,
): { success: false; error: { code: string; message: string } } {
  return {
    success: false,
    error: { code: 'MOCK_AUTH_DISABLED', message },
  };
}

/**
 * The flag the route handlers branch on. Always false in production, even
 * when `MOCK_AUTH=true` is set - the guard turns that misconfiguration into
 * a loud failure rather than an open door.
 */
export const MOCK_AUTH_ENABLED = isMockAuthEnabled(process.env);
