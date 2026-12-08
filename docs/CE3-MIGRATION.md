# CE3 migration and remaining work

## Delivered

All eight CE2 screens are now React routes: landing, sign-in, registration, company ledger, platform console, warehouse picker, operational floor and standalone 3D view. Components use React state, context, controlled interactions and API results. The original CSS and landing illustration were reused. The retired CE2 source archive has been removed from the project.

The original CE2 interface has also been restored within those React routes: enterprise ledger navigation and KPI cards, facility cards and request forms, account selection, sign-in role controls, warehouse picker, floor indicators, slot inspector, and the fullscreen 3D studio. The five original page stylesheets are unchanged; the original fullscreen 3D styles and landing-page Bootstrap CSS are included locally. Generic overrides were replaced with scoped React layout and accessibility adjustments. Backend and shared API/auth/inventory logic remain unchanged by this UI restoration. The 13 React tests, production build, formatting check, and browser checks passed using an isolated temporary database.

## Status against the six stages

| Stage | Completed during the migration | Remaining |
| --- | --- | --- |
| 1. Secure access | JWT protection; server-side roles; company ownership; server-side passcode unlock; blocked inactive accounts; frontend token headers; no fallback credentials or signing secret; rate limits; exact CORS origins; backend-source exposure removed; React escaping; safe CSV export; logout clears sessions and grants | Individual supervisor accounts and assignments, password recovery, MFA, refresh/revocation strategy, and hashed/rotatable warehouse passcodes. The CE2 shared company-account model remains. |
| 2. Warehouse identity | UUID-based new IDs; no deletion/replacement of another warehouse during approval; legacy duplicate-owner IDs fail closed; read-only ownership audit | Audit and migrate existing conflicting IDs/orphaned data with the owners' input. No real database migration was run. |
| 3. Inventory reliability | One server-side mutation per action; transactional allocation/removal/transfer/reset; serialized concurrent writes; idempotency keys; finite positive/integer validation; server-only truth; opening a page never writes stock | Reconcile stock already corrupted under CE2. No code change can establish the correct historical counts without an authoritative record. Geometry-aware packing is a separate feature. |
| 4. Durable workflows | MongoDB requests, approval decisions, waiting stock, automatic reallocation, operation audit records, all-company site summaries and capacity-safe decommissioning | Export/import browser-only CE2 requests and queues if those records are still needed. Updates currently poll every 15 seconds; push updates can be added later. |
| 5. Setup and UI | Root npm workspaces, React/Vite scripts, Node requirements, build/static serving, deployment configuration, remembered-device behavior, session cleanup, accessible dialogs, form labels, errors, safe CSV formatting, truthful health status and rewritten setup/API docs | Configure and verify actual Google OAuth, email relay and production origins. Password recovery is not implemented; the old nonfunctional link was removed. |
| 6. Verification and release | Assertion-based tests against a disposable replica set, React workflow tests, production build and local browser smoke checks | Deployment to the real hosting accounts, production backup/recovery rehearsal, external integration checks, and final acceptance using the professor's CE3 rubric. No deployment was performed. |

## Regression evidence

- Backend: 20 tests passing. Includes anonymous denial, ownership checks, server-side unlock, unique provisioning, exact-once stock intake, concurrent writes, invalid removals, persistent waiting stock, automatic reallocation, transactional transfer rollback, central requests, safe decommissioning and unavailable health status.
- React: 13 tests passing. Includes routing, role selection, registration validation, login persistence, server unlock, no stock writes on page load, a single inbound request, safe text rendering, read-only company access, 3D inspector, logout, CSV escaping and persistent retry keys.
- Local browser: real supervisor login and unlock, confirmed two-unit allocation, 3D view, company ledger, submission of a 24-slot facility request, platform login and approval (site count 2 to 3; total capacity 56 to 80).
- The production bundle builds successfully. The active app does not load the archived CE2 scripts.

The database and credentials used for verification are temporary fixtures. Existing Desktop source and live Atlas data were not used as the test database.

## Before using existing warehouse data

1. Back up the existing database and export any browser-only request/queue data.
2. Run the read-only ownership audit against a staging copy.
3. Resolve conflicting warehouse owners and orphaned slot records explicitly.
4. Reconcile inventory quantities that may have been affected by earlier duplicate writes.
5. Configure the environment, Google authorized origins and email relay.
6. Run the tests and the full role/warehouse workflow in staging before switching the real frontend and API together.

## Compatibility changes

- Anonymous demo access to operational pages is removed. A separate disposable local demo is available with `npm run demo`.
- Supervisors unlock warehouses through the server; client storage is not an authorization boundary.
- Stock requests require an idempotency key. The React client supplies it and preserves uncertain retries through the current browser session.
- Whole-state browser uploads and GET-triggered slot seeding are removed.
- A MongoDB replica set / Atlas is required for transactions.
- Invalid or excessive removal quantities are rejected; the server does not silently clamp them.
- Old warehouse IDs are preserved unless ambiguous; new warehouse IDs use UUIDs.
- CE2 allocation records remain in the database; new movements use the CE3 Movement ledger.
