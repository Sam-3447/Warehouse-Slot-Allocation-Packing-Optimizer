# Stage 3A account journeys and setup

Implemented 6 December 2026. This guide documents the account journeys and email setup for the classroom project. It preserves the shared company-account model while adding verification and password recovery. Individual employee accounts and invitations remain future enhancements. See the project README for the current feature summary and startup instructions.

## Working journeys

- Company registration returns a reference and a restricted application-status session. It does not grant warehouse access. The success screen leads to `/application`.
- `/application` shows the company's verification step, pending/approved/rejected review, and rejection note. Returning applicants can authenticate with their company email and password. Refreshing status does not approve an application.
- New registrations require email verification when an account-email transport is configured. Verification and platform approval are separate conditions. Existing accounts keep their original access and are not retroactively blocked by this release.
- When email is not configured, new registrations retain the existing manual approval flow. Recovery and verification controls explain the unavailable service. The application does not create an automatic test mailbox or pretend that mail was sent.
- `/forgot-password` requests a reset link without disclosing whether an eligible account exists. `/reset-password` accepts a valid single-use link and matching replacement passwords. Passwords require at least eight characters and at most 72 UTF-8 bytes.
- `/verify-email` requires an explicit confirmation action. Merely opening a link does not consume it. Resending replaces the previous verification link.
- `/platform/signin` is the separate platform entry. Platform credentials remain deployment environment settings and are excluded from company password recovery.
- A permitted warehouse deep link survives company sign-in and, for supervisors, the warehouse-unlock step. The destination must be local and permitted for the signed-in role.
- Expired sessions lead back to sign-in with a useful notice. A temporary failure to check a session offers retry while preserving the saved token.

The cream, navy and terracotta account layout, show-password controls and responsive forms remain consistent with the existing website. The Stage 1 landing page is unchanged.

## Configure real email

Edit the existing **root `.env`** on your machine. `.env.example` is a reference template; changing the template does not configure the running server. Preserve your existing database, JWT and platform-admin settings.

Choose one transport. When both are present, the Apps Script relay takes priority.

| Transport | Required configuration |
| --- | --- |
| Existing Apps Script relay | `EMAIL_RELAY_URL`, `EMAIL_RELAY_SECRET` |
| SMTP | `SMTP_HOST` (or `SMTP_SERVICE`), `SMTP_USER`, `SMTP_PASS`; set `SMTP_PORT`, `SMTP_SECURE` and optionally `EMAIL_FROM` for the provider |

For SMTP on port 587, use `SMTP_SECURE=false`; the service requires a TLS upgrade. Port 465 uses implicit TLS. Use the credentials issued for SMTP by your email provider. The application does not use a test transport as a fallback.

Set `PUBLIC_APP_URL` to **one** browser-accessible application URL. It is separate from the comma-separated `FRONTEND_URL` CORS setting.

| Run mode | Example `PUBLIC_APP_URL` |
| --- | --- |
| Built frontend served by Express (`npm start`) | `http://localhost:5001` |
| Vite development frontend (`npm run dev`) | `http://localhost:5173` |
| Deployed application | The actual HTTPS frontend URL |

Restart the backend after changing `.env`. Rebuild the frontend only when its source or build-time variables change. To run the built application from the main project:

```powershell
cd "C:\Users\udayv\Desktop\optivaultce3\OptiVault"
npm run build
npm start
```

Open `http://localhost:5001` if your existing `PORT` is 5001. These commands use your configured MongoDB connection. Do not run `npm run demo` when you intend to use the original database.

Configured settings indicate that a transport is available; they do not prove inbox delivery. After SMTP configuration, the user confirmed successful real password-reset email delivery and recovery on 6 December 2026. Registration verification, resend and approval notifications still need separate end-to-end checks. Email failure does not undo a saved registration or platform decision. Recovery responses remain generic, so a missing inbox message may require checking provider settings and server logs.

## Session and link behavior

| Item | Behavior |
| --- | --- |
| Normal account session | 12-hour JWT; stored in browser session storage |
| Remember this device | Stored in local storage; lifetime from `JWT_EXPIRES_IN`, default seven days |
| Application-status session | Two hours, restricted to that company's status/verification actions |
| Password-reset link | 30 minutes; single use; only its SHA-256 hash is stored |
| Verification link | 24 hours; single use; only its SHA-256 hash is stored |
| Per-account resend interval | 60 seconds; separate endpoint request limits also apply |
| Sign out | Clears browser state and requests server-side session revocation |
| Successful company password reset | Invalidates all previous company sessions, application-status tokens and warehouse grants through the account version |

Account mail links carry the token in the URL fragment. The account page removes the token from the address bar and sends it to the API for validation. Do not share recovery links or screenshots containing them.

New sessions have database records in `AuthSession` with expiry cleanup. API checks reject revoked or expired records independently of cleanup timing. Previously issued valid JWTs remain compatible; logout can revoke them by token hash. Existing records receive optional verification fields without a bulk rewrite.

Sign-out revocation is best effort when the network is unavailable; local sign-out still succeeds. Email delivery is also best effort rather than a durable queued job. A failed provider response is handled without returning provider secrets. Durable email jobs and user-visible session administration remain later work.

## Verification evidence

The backend suite passed **36 tests**, and the React suite passed **36 tests**. The production build and formatting check passed. New coverage includes single-use/expired/concurrent recovery, password confirmation, application-session isolation, verification versus approval, revoked sessions, account-version checks and safe warehouse return paths. Mail tests replace the transport and make no live provider requests.

Browser checks used an isolated disposable database. They exercised pending and rejected application status, approved company login/logout, platform login/logout, unavailable recovery email, and the application layout at a mobile viewport. Password-change behavior was verified by API and React tests. The original database was not seeded, reset, or migrated.

## Deferred staff account migration

The current company admin and supervisor still share a company identity. Selecting an existing company role remains a compatibility behavior, not an individual staff permission system.

If pursued in a future version, the former Stage 3B would introduce individual `User` and `Membership` records; migrate an owner for each existing company while preserving identifiers; resolve roles and warehouse assignments on the server; implement expiring invitations, acceptance and revocation; and verify access removal across sessions and warehouse operations. Warehouse passcodes would remain compatible until that migration is rehearsed and accepted. The classroom project continues with its existing company-account and passcode flow.

Any future migration must first run against a copy of the original database with ownership and duplicate-ID checks, a rollback plan and two separate employee identities demonstrating permission boundaries. This release performs none of those real-data migration steps. Privileged-account MFA and its recovery process are also deferred.
