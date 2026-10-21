# Orchestration — Test Targets

## [T01] Remove ad-hoc root scripts with literal passwords / PII prints

**Goal:** no tracked script in `backend/` root holds a password, prints personal data, or creates a superuser.

**Manual checks (for the human):**
1. `git ls-files 'backend/*.py'` lists only `manage.py` and `conftest.py`.
2. Any script that was genuinely useful exists as a Django management command that reads credentials from env, not literals.
3. Rotate every account whose password was in those scripts (human action, outside this task).

**Automated checks:**
- `git grep -nE "(password|secret|token)['\"]?\s*[:=]\s*['\"][^'\"]{6,}" -- backend ':!*/tests/*' ':!*.example'` — expect no hits.
- `cd backend && pytest` — expect 0 failures.

**Status:** ☐ not started · ☑ in worker · ☐ in test · ☐ failed · ☐ merged
**Notes:**

## [T02] MOCK_AUTH safe default and production guard

**Goal:** the mock sign-in can never be on in production.

**Manual checks (for the human):**
1. `frontend/.env.example` shows `MOCK_AUTH=false`.
2. Start the frontend with `NODE_ENV=production MOCK_AUTH=true` — it refuses to start (or login rejects) with a clear error.
3. With `MOCK_AUTH=false`, logging in with a wrong password fails.

**Automated checks:**
- Worker-built test that fails if mock auth is enabled under production.
- `cd frontend && npx tsc --noEmit` — exit 0.

**Status:** ☐ not started · ☐ in worker · ☐ in test · ☐ failed · ☑ merged
**Notes:** Tester#1 PASS on b67f09d; retest PASS on final b79810b (40/40 tests, tsc 0, build 0, prod start with MOCK_AUTH=true exits 1). Open: Jenkins check for box .env moved to T07.

## [T03] Security headers

**Goal:** every page and API response carries the standard security headers.

**Manual checks (for the human):**
1. `curl -sI http://localhost:3001/` shows `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`.
2. App still loads and logs in with no CSP errors in the browser console.

**Automated checks:**
- Worker-built check that requests `/` and an `/api/...` route and asserts each header.
- `cd frontend && npm run build` — exit 0.

**Status:** ☐ not started · ☐ in worker · ☐ in test · ☐ failed · ☑ merged
**Notes:** Tester PASS (22/22 header checks, tsc 0, build 0). Manual step 2 (log in, no CSP console errors) not exercised by tester; human to check.

## [T05] Throttle every unauthenticated endpoint

**Goal:** no public endpoint can be hammered without limit.

**Manual checks (for the human):**
1. Call the password-setup check endpoint repeatedly with a bad token; after the configured rate it returns HTTP 429.
2. Normal login, token refresh and logout still work for a real user.

**Automated checks:**
- Worker-built pytest that drives each public endpoint to 429.
- Guard test fails if a new `AllowAny` view has no throttle scope.
- `cd backend && pytest` — 0 failures; `ruff check` and `black --check` clean on touched files.

**Status:** ☐ not started · ☑ in worker · ☐ in test · ☐ failed · ☐ merged
**Notes:**

## [T04] One backend port (8000) everywhere; base URLs fail fast in production

**Goal:** the backend listens on 8000 in every environment, and a missing URL setting stops production instead of silently pointing at localhost.

**Manual checks (for the human):**
1. Dockerfile, both entrypoints, Jenkinsfile, `.env.example` files and docs all say 8000 for the backend and 3001 for the frontend.
2. Start the frontend in production without `BACKEND_API_URL`; it refuses with a clear error.
3. Start Django with prod settings without `FRONTEND_ORIGIN`; it refuses with a clear error.
4. `frontend/.env.example` documents `TLS_ENABLED=false`.

**Automated checks:**
- `git grep -nE "localhost:3000|:3000/" -- backend frontend/src frontend/.env.example` — expect no hits.
- Worker-built tests for both fail-fast checks.
- `cd backend && pytest`, `cd frontend && npm test && npx tsc --noEmit` — all pass.

**Status:** ☐ not started · ☑ in worker · ☐ in test · ☐ failed · ☐ merged
**Notes:**
