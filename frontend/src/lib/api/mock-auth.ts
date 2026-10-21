/**
 * Temporary auth bypass for local frontend work while the Django backend
 * (see docs/TASKS.md Phase 1) doesn't exist yet. Enabled via `MOCK_AUTH=true`
 * in `.env.local`. Every route handler under `app/api/auth/*` and
 * `app/api/users/me` checks this flag first and, when on, short-circuits
 * before ever calling `BACKEND_API_URL` - the real login screen, AuthProvider,
 * and cookie-based session flow all run unmodified against these fake values.
 *
 * DEVELOPMENT ONLY. The enable flag lives in `auth-guard.ts`, which refuses
 * the bypass outright when `NODE_ENV=production`. This module must therefore
 * only ever be reached through a dynamic `import()` on the guarded mock
 * branch - never a static import - so the mock user and the static mock
 * tokens stay out of the production module graph.
 *
 * Remove all `MOCK_AUTH_ENABLED` branches (and this file) once the real
 * backend's `/auth/*` and `/users/me` endpoints are live.
 */
export const MOCK_ACCESS_TOKEN = 'mock-access-token';
export const MOCK_REFRESH_TOKEN = 'mock-refresh-token';

export const MOCK_USER = {
  id: 'mock-user-1',
  email: 'demo@elevate-hr.local',
  firstName: 'Demo',
  lastName: 'User',
  roles: [{ name: 'HR Admin', archetype: 'superadmin' }],
  permissions: [
    'employee.read',
    'employee.write',
    'attendance.read.self',
    'attendance.read.team',
    'attendance.approve',
    'leave.approve',
    'expense.approve',
    'calendar.manage',
    'attendance.settings.manage',
    'scope.all',
    'help.read',
    'help.write',
    'help.manage',
  ],
  scope: { kind: 'org' as const },
};
