# Orchestration — Task Inventory and Parallelization

Source backlog: `hrms-review/AUDIT.md` (standards audit, 2026-10-15) and
`hrms-review/CORE-PRIMITIVES-GAP.md` (2026-10-21), both against `main` @ `a827f49`.
Integration branch: `integration` (cut from `a827f49`). Nothing merges into `main`.

| ID | Summary | Label | Priority | Eligibility | Prereqs | Wave |
|---|---|---|---|---|---|---|
| T01 | Remove ad-hoc root scripts with literal passwords / PII prints | security | High | Standard (rotation + history purge are Human-only) | — | 1 |
| T02 | `MOCK_AUTH` safe default, production guard, mocks out of prod path | security | High | Standard | — | 1 |
| T03 | Security headers in `next.config.ts` | security | High | Standard | — | 1 |
| T04 | One backend port (8000) everywhere; env base URLs fail fast in prod | config | High | Standard | T02 (`frontend/.env.example`) | 2 |
| T05 | Throttle every unauthenticated endpoint | security | High | Standard | — | 2 |
| T06 | E-sign webhook replay protection (timestamp + idempotency) | security | Medium | Standard | — | 2 |
| T07 | CI quality gates + secret scan + `pg_dump` before migrate (Jenkinsfile) | ci | High | Standard (real deploy run is Human-gated) | T01 | 3 |
| T08 | `Employee.status` gates: block clock-in when exited; asset recovery on exit | primitives | High | Standard | — | 2 |
| T09 | Approvals payload validated per `request_type` | primitives | Medium | Standard | — | 3 |
| T10 | Approval decisions send transactional e-mail | primitives | Medium | Standard | T09 (`approvals/`) | 4 |
| T11 | One frontend API client; remove direct `fetch` from pages | data | Medium | Standard | T02 | 3 |
| T12 | Merge duplicated bank account / DOB stores | data | High | Human-gated (data migration on prod data) | — | — |
| T13 | Single-role vs multi-role: update spec or code | decision | Low | Decision (human) | — | — |
| T14 | Field-level encryption for PAN / bank / ID numbers | pii | Medium | Human-gated (key management) | — | — |
| T15 | Rotate leaked passwords, purge git history | security | Critical | Human-only | T01 | — |

Footprints (wave 1, disjoint): T01 `backend/*.py` root files only · T02 `frontend/.env.example`,
`frontend/src/lib/api/mock-*.ts`, `proxy.ts`, login route · T03 `frontend/next.config.ts`.
Concurrency: max 3 worker+tester pairs at once.
