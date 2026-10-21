import { assertMockAuthAllowed } from '@/lib/api/auth-guard';

/**
 * Runs once when the Next.js server instance starts, before it is ready to
 * handle requests.
 *
 * The mock auth bypass (`MOCK_AUTH=true`) is a development-only escape hatch
 * that accepts any email/password and authenticates every proxied request
 * with a static token. It must never be reachable in production, so a
 * misconfigured production box (`MOCK_AUTH=true` with `NODE_ENV=production`)
 * fails here - loudly, at startup - instead of serving an open door.
 *
 * The same check also runs on every request that can reach the mock branch
 * (see `src/lib/api/auth-guard.ts` and the route handlers under
 * `src/app/api/**`), so the server cannot be left running in that state even
 * if this hook is bypassed.
 */
export function register() {
  try {
    assertMockAuthAllowed();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[instrumentation] ${message}`);
    if (process.env.NEXT_RUNTIME === 'nodejs') {
      // Fail fast and loud: a server that cannot honour its configuration
      // must not stay up looking healthy.
      process.exit(1);
      return;
    }
    // The edge runtime has no process to exit - let the error bubble so the
    // server reports it as an instrumentation failure.
    throw err;
  }
}
