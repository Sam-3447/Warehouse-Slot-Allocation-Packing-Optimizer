# OptiVault — CE3 React migration

OptiVault now has a React 19 frontend, React Router navigation, Vite builds, and an Express/MongoDB API. The retired CE2 source archive has been removed; development uses the active Backend and Frontend folders.

The classroom version includes company onboarding and approval, account recovery, company and platform dashboards, warehouse selection, stock receiving/picking/relocation, capacity checks, reports, interactive 3D inspection and optional OptiBot spotlight guidance. Companies manage their own warehouses. Individual staff accounts, warehouse simulation and AI chat remain future enhancements.

## Run the complete local demonstration

Requires Node.js 22.12 or newer.

```powershell
npm ci
npm run demo
```

Open http://127.0.0.1:5011. The terminal prints temporary warehouse passcodes.

| Demo role | Email | Password |
| --- | --- | --- |
| Platform admin | admin@ce3.test | CE3-Demo-Admin-2026! |
| Company admin / supervisor | company@ce3.test | CE3-Demo-Company-2026! |

These accounts exist only in the disposable demonstration database. The demo never connects to the database in your `.env`. Stop it with Ctrl+C; all demo records are temporary. Its first run downloads MongoDB 8.2.1 (approximately 778 MB on Windows) into `.cache`. Normal development/production uses your installed MongoDB or Atlas instead.

## Develop against your database

1. Copy `.env.example` to `.env` in the project root.
2. Supply a MongoDB Atlas URI or a local MongoDB **replica set** URI. Standalone MongoDB does not support the required transactions.
3. Generate a JWT secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
4. Configure a platform-admin email and password (at least 12 characters). No default admin password exists.
5. Run `npm run dev`. React is at http://localhost:5173; the API is at http://localhost:5001. Vite proxies API calls automatically.
6. Register a company, approve it from the platform console, and sign in with the company account. Supervisors enter a warehouse passcode; company admins can read it in their ledger.

`npm run dev:frontend` and `npm run dev:backend` run the services separately. Environment variables are loaded from the project root regardless of the command's working directory.

## Production build

```powershell
npm run build
npm start
```

Express serves **only** `Frontend/dist`. React handles page navigation and deep links. Backend source is not public. Set `FRONTEND_URL` to the exact public origin (or a comma-separated origin list) for CORS. Set `PUBLIC_APP_URL` to the single public application URL used in account emails.

## Deploy the complete project on Vercel

The repository-root `vercel.json` deploys React and Express together under one domain. React assets are served directly by Vercel; `/api` and `/api/...` requests use `api/index.js`, which prepares the existing Express application and its MongoDB connection before serving requests. Connections and required model indexes are reused by warm function instances. Failed initialization can retry on a later request. The database remains in MongoDB Atlas.

Import the GitHub repository with these settings:

| Setting | Value |
| --- | --- |
| Root Directory | Repository root; leave blank, or `.`. Do not select `Frontend` or `Backend`. |
| Framework | Vite |
| Install Command | `npm ci --include=dev` |
| Build Command | `npm run build:vercel` |
| Output Directory | `Frontend/dist` |
| Node.js | A Vercel-supported version satisfying Node.js 22.12 or newer |
| Production branch | `main`, after the combined feature branch has been verified |

The root configuration already supplies the install/build/output settings. `npm run build:vercel` builds the same React application with a same-origin API URL, even if an old Render URL remains in `VITE_API_URL`. Clear that obsolete variable in the full-stack Vercel project's settings. Refreshes of React routes return the app; unknown API paths return JSON 404 responses. API responses are marked private and non-cacheable.

Add server environment variables in **Vercel → Project Settings → Environment Variables**. Keep their values out of GitHub:

| Variables | Configuration |
| --- | --- |
| `MONGODB_URI` | Original Atlas connection string, including the existing database name, for Production. Verify Atlas permits the Vercel backend to connect. Use a separate database for Preview testing. |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | A strong server-side signing secret and the desired expiry, e.g. `7d`. |
| `PUBLIC_APP_URL` | One stable HTTPS website origin for verification and reset links, e.g. `https://YOUR-PROJECT.vercel.app`. No localhost URL or comma-separated list. |
| `FRONTEND_URL` | The exact HTTPS origin allowed to call the API. Use the correct origin for each environment. |
| `PLATFORM_ADMIN_EMAIL`, `PLATFORM_ADMIN_PASSWORD` | Your platform administrator credentials. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Your existing real email settings. Alternatively configure `EMAIL_RELAY_URL` and `EMAIL_RELAY_SECRET`; the relay takes priority. |
| `GOOGLE_CLIENT_ID` | Optional. If using Google sign-in, add the new website origin to the Google OAuth client as well. |

Use Vercel's Production and Preview scopes deliberately: a Preview URL does not isolate the database by itself. Choose the matching preview origin for email links when testing recovery there. Updating environment variables requires a new deployment. Neither a local `.env` file nor a local MongoDB server is uploaded. No seed, reset, demo or test command runs during the deployment build.

Before the final GitHub push, combine all three members' assigned commits into the feature branch so the complete application is present. A single push can contain everyone's authored commits. Partial file groups depend on one another and may not build independently. Verify the preview's login, approval, warehouse unlock, stock actions, reports, 3D and email links before merging into `main`. Configure the Vercel/GitHub integration so the team's commits are eligible to deploy.

The existing `render.yaml` and nested `Frontend/vercel.json` remain available for the previous split-hosting setup. They are not the configuration for this new full-stack deployment. Keep the old hosted site available until the Vercel replacement has been checked. In-process API rate limits apply per function instance; a global distributed limiter would require a shared store for a larger production service.

## React routes

| Route | Screen | Access |
| --- | --- | --- |
| / | Landing and access selector | Public |
| /signin | Role-based email/password or Google sign-in | Public |
| /platform/signin | Separate platform-administrator entry | Public |
| /signup | Company registration | Public |
| /application | Private company application and verification status | Company credentials or restricted status session |
| /forgot-password | Request a company password-reset email | Public; configured email required |
| /reset-password | Set a replacement company password | Valid single-use recovery link |
| /verify-email | Confirm ownership of the registration email | Valid single-use verification link |
| /company | Facility ledger and provisioning requests | Company admin |
| /platform | Company approvals, warehouse requests, all sites | Platform admin |
| /warehouses | Warehouse picker and passcode unlock | Supervisor |
| /warehouses/:id | Floor, stock operations, optimizer and reports | Authorized company / platform roles |
| /warehouses/:id/3d | Interactive warehouse visualization and CSV | Authorized company / platform roles |

Legacy `.html` entry points redirect to their React equivalents. Old floor links return through the authenticated warehouse picker; supervisors must unlock again.

## Source organization

- `Frontend/src/pages`: React screens.
- `Frontend/src/components`: dialogs, forms, shared chrome and interactive 3D view.
- `Frontend/src/lib`: API client, session context, query lifecycle, inventory projections and CSV export.
- `Frontend/public/styles`: existing visual styles reused by the React pages.
- `Backend/services/packing.js`: pure allocation and capacity rules.
- `Backend/services/inventory.js`: transactional mutations, idempotency, queue recovery and movement ledger.
- `Backend/services/provisioning.js`: unique warehouse provisioning and live site summaries.
- `Backend/models`: original records plus WarehouseState, Movement and WarehouseRequest.
- `Backend/tests`: allocation and API integration regression tests.
- `docs/CE3-MIGRATION.md`: completed fixes and remaining work.
- `docs/STAGE3-ACCOUNTS.md`: account journeys, email configuration, verification results, and the deferred individual-account migration.

React owns screen state and rendering. No legacy DOM scripts, iframe wrappers, `innerHTML` rendering or browser-side stock writes are used by the active application.

## Verification

```powershell
npm test
npm run test:ui
npm run build
npm run format:check
```

Backend integration tests start their own disposable MongoDB replica set. They do not use `MONGODB_URI` or production records. Tests assert nonzero failure status. UI tests use deterministic API fixtures; the browser smoke check additionally exercised the built React app against the disposable database.

## API conventions

All business routes require `Authorization: Bearer <account token>`. Admin routes require a platform-admin token. Warehouse routes check company ownership. Supervisors obtain a four-hour warehouse grant from `POST /api/warehouse/unlock` and send it in `X-Warehouse-Access`.

Stock mutations require a unique `Idempotency-Key` header. Retrying the same action with the same key returns the saved result without applying inventory twice. Reusing a key with a different payload returns HTTP 409.

```json
{
  "warehouseId": "WH-UNIQUE-ID",
  "item": {
    "sku": "SKU-001",
    "name": "Carton",
    "l": 60,
    "w": 40,
    "h": 35,
    "weight": 14,
    "qty": 2,
    "velocity": "medium",
    "fragile": false
  }
}
```

- `POST /api/warehouse/allocate`: the inbound body above.
- `POST /api/warehouse/remove`: `{ warehouseId, slotId, sku, quantity }`.
- `POST /api/warehouse/transfer`: `{ warehouseId, fromSlotId, toSlotId, sku, quantity }`.
- `POST /api/warehouse/reset`: `{ warehouseId, confirm: warehouseId }`; clears inventory and waiting stock.
- `GET /api/warehouse/:warehouseId`: confirmed layout, stock, queue and recent audit log; never creates inventory.
- `GET /api/warehouse/allocations/:warehouseId`: CE3 movements plus preserved CE2 allocation history.
- `POST /api/warehouse/rename`: `{ warehouseId, newName, newCity }`; company admin.
- `GET/POST /api/requests`: list or submit durable warehouse requests.
- `POST /api/requests/:id/decide`: `{ decision: "approved" | "rejected" }`; platform admin.
- `GET /api/admin/warehouses`: server-calculated summaries for all approved companies.
- The former whole-state `/api/warehouse/sync` endpoint is removed.

Warehouse addition requests accept exact multiples of eight between 8 and 512 slots. Decommissioning is rejected while inventory or waiting units remain. CE3 movement history is preserved after decommissioning.

## Existing CE2 data

Do not clear or reseed the real database to migrate. Existing company and warehouse records remain readable. New warehouse IDs use UUIDs. Existing duplicate IDs are blocked with HTTP 409 rather than assigned to an arbitrary owner.

Run `npm run db:audit` for a **read-only** report of duplicate owners and orphaned slot collections. Resolve those records and reconcile earlier inventory discrepancies against an authoritative inventory record before deploying against real stock.

Browser-only CE2 requests and waiting queues require explicit export/import from the browsers that still hold them. They cannot be recovered from MongoDB automatically.

## Optional integrations and scope

Google login needs `GOOGLE_CLIENT_ID` and the correct authorized origins in Google Cloud. The frontend fetches that client ID from the backend. Email supports either the existing Apps Script relay (`EMAIL_RELAY_URL` and `EMAIL_RELAY_SECRET`) or explicitly configured SMTP. Approval decisions persist even when delivery fails. See [account setup](docs/STAGE3-ACCOUNTS.md) before enabling recovery and verification emails. Existing company accounts retain their current access; individual employees, invitations and membership migration are deferred outside the active classroom scope.

The algorithm is a volume/weight/fragility allocation heuristic with velocity-aware slot ranking. The 3D page visualizes occupancy; physical dimension-aware 3D packing, carton selection, and external WMS integrations remain future work. Inventory screens refresh on actions, focus, and a 15-second polling interval.

Implementation references: [React migration guidance](https://react.dev/learn/add-react-to-an-existing-project), [Vite guide](https://vite.dev/guide/).
