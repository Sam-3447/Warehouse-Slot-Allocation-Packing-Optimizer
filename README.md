# NEXVAULT — Warehouse Management & Slot Allocation System

### Your warehouse. In good order.

**Project Link:** [optivault-warehouse.vercel.app](https://optivault-warehouse.vercel.app)

**NEXVAULT is a B2B warehouse management application built with React, Node.js, Express, and MongoDB.** It connects company onboarding, warehouse access, stock allocation, inventory movement, reporting, and visual inspection in one workspace.

Each client company manages its own warehouses. Company administrators oversee facilities, supervisors handle stock operations, and platform administrators review applications and warehouse requests.

[Live website](https://optivault-warehouse.vercel.app) · [GitHub repository](https://github.com/Sam-3447/Warehouse-Slot-Allocation-Packing-Optimizer) · [Local setup](#local-setup) · [Screenshot walkthrough](#screenshot-walkthrough) · [Handled edge cases](#handled-edge-cases)

![NEXVAULT React landing page with its illustrated warehouse](FE/screenshots/current/01-landing.png)

## Contents

- [Why NEXVAULT](#why-nexvault)
- [Features](#features)
- [Roles and permissions](#roles-and-permissions)
- [Application flow](#application-flow)
- [Screenshot walkthrough](#screenshot-walkthrough)
- [How stock allocation works](#how-stock-allocation-works)
- [Architecture and technology](#architecture-and-technology)
- [Repository structure](#repository-structure)
- [Local setup](#local-setup)
- [API overview](#api-overview)
- [Handled edge cases](#handled-edge-cases)
- [Testing and verification](#testing-and-verification)
- [Vercel deployment](#vercel-deployment)
- [Current scope](#current-scope)
- [Team](#team)

## Why NEXVAULT

Warehouse teams need to know **what is stored, where it is stored, whether more stock can fit, and what changed**. Separate spreadsheets and disconnected screens make those questions harder to answer.

NEXVAULT brings these decisions together:

- Find inventory by warehouse, rack, slot, SKU, or product name.
- Allocate incoming stock using volume, weight, fragility, and picking velocity.
- Keep stock that cannot fit visible in a persistent waiting queue.
- Record picks and relocations without losing the stock's identity or history.
- Compare capacity and review inventory through floor, report, and 3D views.
- Help supervisors learn important operations through the optional NexBot guide.

The project evolved from a vanilla JavaScript application into a React frontend with an MVC backend. This repository retains the earlier evaluation submissions alongside the current application.

## Features

| Area | Implemented functionality | Purpose |
| --- | --- | --- |
| Public website | Warehouse illustration, animation controls, scrolling transitions, responsive navigation, expandable FAQs | Introduces the product and leads visitors into registration or sign-in |
| Company onboarding | Registration, private application status, email verification when configured, approval and rejection notes | Gives new companies a clear route into the platform |
| Account access | Role-based sign-in, remember-device option, logout, password recovery, optional Google sign-in | Controls access and supports account recovery |
| Company workspace | Facility directory, search, filters, sorting, capacity summaries, passcode visibility, facility renaming, warehouse requests | Gives owners an overview of their company's facilities |
| Platform console | Company reviews, warehouse request decisions, review notes, cross-company warehouse directory | Supports platform administration |
| Warehouse access | Company-scoped warehouse list and server-validated supervisor passcodes | Opens the correct operational workspace |
| Floor plan | Rack and slot occupancy, stock search, capacity filters, slot inspector | Connects stock records to storage locations |
| Stock operations | Receive and allocate, pick, relocate, waiting-stock recovery, confirmed operation results | Maintains quantities and locations |
| Optimizer | Rules-based findings for capacity pressure, fragility, pick proximity, and waiting stock | Helps supervisors identify issues to inspect |
| Reports | Inventory, capacity by rack or zone, movement history, filtered CSV export | Supports stock checks and operational review |
| 3D inspection | Schematic racks, slot inspection, search, rack selection, anchored hover information, orbit, zoom, spin, camera presets | Makes warehouse layout and occupancy easier to explore |
| NexBot | Optional floating bot, spotlight walkthroughs, section help, next/back navigation, operational benefits | Explains important actions in context |

## Roles and permissions

| Action | Platform administrator | Company administrator | Supervisor |
| --- | --- | --- | --- |
| Review company applications | Yes | No | No |
| Approve or reject warehouse requests | Yes | No | No |
| View warehouse directory | All approved companies | Own company | Own company |
| Rename facilities and submit warehouse requests | No | Yes | No |
| View supervisor passcodes | Authorized administration views | Own company's facilities | Not included in warehouse list responses |
| Inspect floor plan, 3D view, and reports | Read-only oversight | Read-only oversight | Yes, after warehouse unlock |
| Receive, pick, relocate, or reset inventory | No | No | Yes, after warehouse unlock |
| Use warehouse NexBot guidance | No | No | Yes |

These permissions are checked by the API as well as the interface. Changing a URL does not grant access to another company's warehouse.

**Account model:** the current classroom version uses a company account with Company Admin or Supervisor selected at sign-in. Separate employee accounts, invitations, and per-person role assignment are outside the current implementation. The platform administrator uses separately configured credentials.

## Application flow

```mermaid
flowchart TD
    A[Landing page] --> B[Register company]
    B --> C[Private application status]
    C --> D[Verify email when required]
    D --> E[Platform reviews company application]
    E -->|Approved and verification complete| F[Company workspace]
    E -->|Rejected| G[Read review notes]
    F --> H[Manage facilities and warehouse requests]
    F --> I[Company account signs in as Supervisor]
    I --> J[Choose warehouse and enter passcode]
    J --> K[Warehouse floor]
    K --> L[Receive, pick, or relocate stock]
    K --> M[Optimizer and reports]
    K --> N[3D inspection]
    K --> O[Optional NexBot guidance]
```

1. **Visitor:** explore the landing page, then create a company account.
2. **Applicant:** check application status and verify the registration email if verification is required.
3. **Platform administrator:** review the application and approve or reject it with a review note.
4. **Company administrator:** view facilities, reveal the relevant supervisor passcode, rename facilities, or submit warehouse requests.
5. **Supervisor:** sign in, select a company warehouse, and unlock it with its passcode.
6. **Warehouse operations:** inspect capacity, receive stock, pick or relocate units, review findings, and export reports.

Email verification proves ownership of an address; platform approval authorizes the company. Completing one does not replace the other.

## Screenshot walkthrough

The following screenshots show the **current React application** using disposable sample companies and stock. They do not expose production records, credentials, or real warehouse passcodes. External email and Google providers are disabled in this local screenshot fixture. The landing illustration is an explanatory animation, not live stock data.

### 1. Register a company

From **Create account**, submit company details, a contact person, an email address, matching passwords, and the requested warehouse count.

![Company registration in the current React interface](FE/screenshots/current/02-company-registration.png)

### 2. Follow the application status

The applicant receives a restricted status view. It shows the review state and the next action without granting access to warehouse operations.

![Private company application status while awaiting review](FE/screenshots/current/03-application-status.png)

### 3. Review applications in the platform console

The platform administrator reviews company applications and warehouse requests. Approved companies receive provisioned warehouses; rejected applications can include an explanation.

![Platform administrator company application review queue](FE/screenshots/current/04-platform-console.png)

### 4. Oversee the company's warehouses

The company dashboard combines facility counts, capacity-weighted utilization, empty slots, waiting stock, and warehouse requests. Each facility links to read-only inspection and its management actions.

![Company dashboard with two warehouses and their operational summaries](FE/screenshots/current/05-company-dashboard.png)

### 5. Choose and unlock a warehouse

Supervisors search their company's warehouses, select a facility, and enter its passcode. The server validates the passcode and returns a warehouse-specific grant lasting up to four hours.

![Supervisor warehouse directory with search and capacity filters](FE/screenshots/current/07-warehouse-picker.png)

<details>
<summary>View supervisor sign-in and warehouse unlock</summary>

![Supervisor selected on the company account sign-in page](FE/screenshots/current/06-supervisor-signin.png)

![Warehouse-specific supervisor passcode dialog](FE/screenshots/current/08-warehouse-unlock.png)

</details>

### 6. Inspect the floor and individual slots

Start with utilization, empty locations, stored units, and waiting units. Search for a SKU or slot, filter by rack or capacity, then open a location to inspect its contents and storage limits.

![Warehouse floor showing capacity totals and storage slots](FE/screenshots/current/09-warehouse-floor.png)

<details>
<summary>View the slot inspector</summary>

The inspector groups stock by SKU, shows volume and weight separately, and lets an authorized supervisor pick or relocate stock.

![Slot inspector with stock, capacity, and movement actions](FE/screenshots/current/11-slot-inspector.png)

</details>

### 7. Receive, pick, and relocate stock

**Stock In / Out** records incoming stock and its storage requirements. Receiving places compatible units and keeps the remainder waiting. Picking removes selected units; relocation changes their location within the warehouse.

![Stock receiving and movement workspace](FE/screenshots/current/10-stock-operations.png)

### 8. Review findings and reports

The optimizer explains operational findings and links them to the relevant stock. Reports show inventory, capacity, and recorded movements, with filters and CSV export.

![Warehouse optimizer findings based on current stock and capacity](FE/screenshots/current/12-optimizer.png)

<details>
<summary>View inventory and movement reports</summary>

![Inventory report grouping products by storage location](FE/screenshots/current/13-inventory-report.png)

![Recorded stock movements with history filters](FE/screenshots/current/14-movement-history.png)

</details>

### 9. Explore the warehouse in 3D

Use the schematic 3D map to orient yourself, focus on a rack, search for stock, and inspect a slot. Camera presets, drag controls, zoom, and spinning support visual inspection.

![Interactive 3D warehouse view with racks and camera controls](FE/screenshots/current/15-warehouse-3d.png)

### 10. Ask NexBot for a guided walkthrough

The floating bot highlights one important feature at a time. Each step explains **what the feature does and how it helps the warehouse**. The supervisor can move forward, go back, close the guide, or choose help for a particular section.

![NexBot spotlight walkthrough highlighting warehouse capacity](FE/screenshots/current/16-nexbot-guide.png)

## How stock allocation works

NEXVAULT uses a **rules-based allocation heuristic**. It does not call an AI model to choose storage positions.

1. Validate the SKU, item name, quantity, dimensions, weight, velocity, and fragility flag.
2. Convert dimensions in centimetres into volume in litres:

   ```text
   Volume in litres = length × width × height / 1000
   ```

3. Expand the receipt into individually identified units and process larger units first.
4. Exclude slots that would exceed volume or weight capacity, or violate fragility rules.
5. Rank compatible locations by picking velocity: fast stock prefers the dock, slow stock prefers farther locations, and medium stock prefers the middle of the available dock ranks.
6. Within the velocity ranking, prefer tighter remaining volume fit, then use slot ID for a stable tie-break.
7. Persist placed units and keep units that cannot fit in the waiting queue.
8. After a pick or relocation, retry waiting units against the newly available space.

**Example:** a carton measuring `60 × 40 × 35 cm` occupies `84 L`. Nine such cartons occupy `756 L`; a tenth would exceed an `800 L` slot even if the weight limit still allows it.

Fragile units require dedicated empty slots. Free volume alone is insufficient when the weight or fragility constraints prevent placement. The system checks volume rather than testing every physical orientation of a box.

## Architecture and technology

```mermaid
flowchart LR
    U[Browser] --> R[React pages and components]
    R --> A[API client and session context]
    A --> V[Vercel /api entry]
    V --> E[Express routes and middleware]
    E --> C[MVC controllers]
    C --> S[Account, inventory, packing, and provisioning services]
    S --> M[Mongoose models]
    M --> DB[(MongoDB Atlas)]
    S --> MAIL[SMTP or configured email relay]
```

For local development, Vite proxies `/api` requests to Express. For production, Vercel serves the built React assets and routes API requests to the Express handler. MongoDB remains an external database.

| Layer | Technology and responsibility |
| --- | --- |
| Interface | React 19, reusable components, hooks, controlled forms, conditional rendering |
| Navigation | React Router, protected routes, URL-based filters and return navigation |
| Styling and visuals | CSS, responsive layouts, CSS 3D transforms, SVG warehouse illustration |
| Client data | Fetch API, authentication context, loading/error states, action refresh and polling |
| API | Node.js, Express 5, MVC structure with a service layer |
| Persistence | MongoDB, Mongoose, transactions, indexed records |
| Authentication | JWT, bcrypt password hashing, revocable sessions, warehouse access grants |
| Email | Nodemailer SMTP or the configured relay; Vercel background-task retention for recovery delivery |
| Verification | Node test runner, Supertest, disposable MongoDB replica sets, Vitest, React Testing Library |
| Hosting | Vercel frontend and API; MongoDB Atlas storage |

### Main data records

| Record | Stores |
| --- | --- |
| `Company` | Company profile, approval state, password hash, verification state, embedded facility details |
| `Slot` | Warehouse location, storage limits, stored units, current volume and weight |
| `WarehouseState` | Waiting units, recent activity, and a revision used to serialize stock transactions |
| `Movement` | Operation identity, request hash, actor email, and saved operation result |
| `WarehouseRequest` | Facility addition/removal request, submitted details, status, and review notes |
| `AuthSession` | Session metadata used for expiry and revocation |
| `Allocation` | Preserved earlier allocation history |

## Repository structure

```text
NEXVAULT/
├── CE1/                         # First evaluation: original website and storage API
├── CE2/                         # Second evaluation: MVC backend submission
├── FE/                          # Current React application and supporting API
│   ├── Frontend/
│   │   ├── public/styles/       # Shared styles retained during React migration
│   │   ├── src/
│   │   │   ├── pages/           # Landing, authentication, portals, warehouse screens
│   │   │   ├── components/      # Floor, forms, 3D view, reports, NexBot
│   │   │   ├── lib/             # API, authentication, inventory, CSV, camera helpers
│   │   │   ├── styles/          # Current interface styles
│   │   │   ├── App.jsx          # Routes and access gates
│   │   │   └── main.jsx         # React entry
│   │   └── vite.config.js
│   ├── Backend/
│   │   ├── config/             # Environment and database connection
│   │   ├── controllers/        # HTTP request handling
│   │   ├── middleware/         # Authentication, ownership, roles, errors
│   │   ├── models/             # Mongoose schemas
│   │   ├── routes/             # API endpoints
│   │   ├── services/           # Business rules and transactional operations
│   │   ├── utils/              # Email and HTTP error helpers
│   │   ├── tests/              # Backend regression tests
│   │   └── server.js
│   ├── api/index.js            # Vercel serverless entry
│   ├── screenshots/current/    # Current React walkthrough screenshots
│   ├── scripts/                # Development, build, isolated demonstration
│   ├── .env.example            # Configuration template; contains no live credentials
│   ├── package.json            # Shared workspace commands
│   ├── package-lock.json
│   └── vercel.json
├── .gitignore
└── README.md
```

**Run and deploy the current project from `FE`.** CE1 and CE2 are retained for evaluation history.

Useful starting points: [React routes](FE/Frontend/src/App.jsx), [warehouse screen](FE/Frontend/src/pages/Warehouse.jsx), [Express entry](FE/Backend/server.js), [packing rules](FE/Backend/services/packing.js), [inventory transactions](FE/Backend/services/inventory.js), [authorization middleware](FE/Backend/middleware/authMiddleware.js), and [NexBot lessons](FE/Frontend/src/lib/nexbot.js).

## Local setup

### Requirements

- Node.js **22.12 or newer** and npm; Node.js 24 is used for the deployed project.
- MongoDB Atlas or a local MongoDB **replica set**. Standalone MongoDB cannot run the stock transactions.
- SMTP or an email relay if testing verification and password recovery.

### 1. Install the application

From the repository root:

```powershell
cd FE
npm ci
Copy-Item .env.example .env
```

### 2. Configure `FE/.env`

Fill the values in your private `.env` file. `.env.example` remains the shareable template.

| Variable | What to configure |
| --- | --- |
| `MONGODB_URI` | Atlas connection URI including the intended database name, or a local replica-set URI |
| `PORT` | API port, normally `5001` |
| `JWT_SECRET` | Random signing secret of at least 32 characters |
| `JWT_EXPIRES_IN` | Token expiry setting, such as `7d` |
| `FRONTEND_URL` | Exact allowed frontend origins; local Vite normally uses `http://127.0.0.1:5173` and `http://localhost:5173` |
| `PUBLIC_APP_URL` | One application origin used in emails; use `http://127.0.0.1:5173` while using Vite, or `http://localhost:5001` for the built local server |
| `PLATFORM_ADMIN_EMAIL` | Your chosen platform administrator address |
| `PLATFORM_ADMIN_PASSWORD` | Your chosen platform password, at least 12 characters |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | SMTP server settings; Gmail commonly uses `smtp.gmail.com`, `587`, and `false` |
| `SMTP_USER`, `SMTP_PASS` | Sender address and its provider-approved SMTP credential; Gmail uses an app password |
| `EMAIL_FROM` | Sender identity, for example `"NEXVAULT Platform" <sender@example.com>` |
| `EMAIL_RELAY_URL`, `EMAIL_RELAY_SECRET` | Optional alternative to SMTP; the relay takes priority when configured |
| `GOOGLE_CLIENT_ID` | Optional Google Identity client ID with matching authorized origins |

Generate a signing secret locally:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Never commit `.env`, database passwords, SMTP credentials, JWT signing secrets, or account recovery links. The normal application has no published default administrator password.

### 3. Start development

```powershell
npm run dev
```

- **React:** http://127.0.0.1:5173
- **API health:** http://localhost:5001/api/health

Vite proxies API calls automatically. To run the two processes separately, use `npm run dev:frontend` and `npm run dev:backend` in separate terminals inside `FE`.

### 4. Run the built application

```powershell
npm run build
npm start
```

Open **http://localhost:5001**. Express serves the built React application from `Frontend/dist`.

### Optional isolated demonstration

`npm run demo` uses a disposable database and prints temporary demonstration access details. It does **not** use the original database in `.env`. The first run can download a MongoDB test binary; normal operation against Atlas does not require that download. Use the normal setup above for your original records.

### Useful commands

Run these inside `FE`:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start React and Express for development |
| `npm run build` | Build React for the local production server |
| `npm start` | Start the API and serve the existing built frontend |
| `npm run build:vercel` | Build React with same-origin API requests for Vercel |
| `npm test` | Run backend tests |
| `npm run test:ui` | Run frontend tests |
| `npm run format:check` | Check formatting |
| `npm run db:audit` | Read-only ownership and orphaned-storage audit |

## API overview

The API prefix is `/api`. Most business endpoints require `Authorization: Bearer <account-token>`. A supervisor also sends `X-Warehouse-Access` after unlocking the warehouse. Stock-changing endpoints require a unique `Idempotency-Key`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Actual database connection health |
| GET | `/api/auth/configuration` | Availability of recovery and verification |
| POST | `/api/auth/register` | Register a company |
| POST | `/api/auth/login` | Sign in with credentials and a supported role |
| POST | `/api/auth/google` | Optional Google identity sign-in |
| GET | `/api/auth/me` | Validate the current session |
| POST | `/api/auth/application-access` | Authenticate access to application status |
| GET | `/api/auth/application-status` | Read the applicant's private status |
| POST | `/api/auth/verify-email` | Consume an email verification token |
| POST | `/api/auth/resend-verification` | Request another verification email |
| POST | `/api/auth/forgot-password` | Request account recovery |
| POST | `/api/auth/reset-password` | Consume a reset token and change the password |
| POST | `/api/auth/logout` | Revoke the current session |
| GET | `/api/admin/companies` | Platform company review list |
| POST | `/api/admin/companies/decide` | Approve or reject a company application |
| GET | `/api/admin/warehouses` | Platform-wide warehouse summaries |
| GET | `/api/warehouse/company/:companyName` | Authorized company facility list |
| POST | `/api/warehouse/unlock` | Validate a supervisor's facility passcode |
| GET | `/api/warehouse/:warehouseId` | Layout, inventory, waiting units, recent activity |
| GET | `/api/warehouse/allocations/:warehouseId` | Recent movement records and earlier allocation history |
| POST | `/api/warehouse/allocate` | Receive stock and allocate compatible units |
| POST | `/api/warehouse/remove` | Pick stock from a slot |
| POST | `/api/warehouse/transfer` | Relocate stock between slots |
| POST | `/api/warehouse/rename` | Update a company facility's name and city |
| POST | `/api/warehouse/reset` | Clear inventory with explicit warehouse-ID confirmation |
| GET / POST | `/api/requests` | List or submit facility requests |
| POST | `/api/requests/:id/decide` | Platform decision on a facility request |

Route definitions: [accounts](FE/Backend/routes/authRoutes.js), [warehouse operations](FE/Backend/routes/warehouseRoutes.js), [platform administration](FE/Backend/routes/adminRoutes.js), [warehouse requests](FE/Backend/routes/requestRoutes.js).

## Handled edge cases

The following behavior is implemented in the current code and covered by the relevant backend or frontend regression tests.

### Accounts and authorization

| Edge case | Handling |
| --- | --- |
| Invalid registration data or mismatched passwords | Validation stops the request; duplicate email registration returns a conflict |
| Pending or rejected company tries to enter a warehouse | Access is restricted to the private application journey |
| Email verified but company not approved, or the reverse | Both required conditions are checked independently |
| Unknown email versus incorrect password | Generic sign-in and recovery responses avoid revealing account existence |
| Expired, reused, or wrong-purpose email token | Rejected; verification and recovery tokens are single-use and stored as hashes |
| Incorrect reset confirmation | Existing password remains unchanged |
| Password reset while sessions or warehouse grants exist | Authentication version changes invalidate previous sessions and grants |
| Logout on a shared device | Current session is revoked; stored account data and warehouse grants are cleared |
| Another company's warehouse ID is entered manually | Ownership is checked on the server and access is denied |
| Incorrect passcode or expired warehouse grant | Unlock is checked server-side; a warehouse-specific valid grant is required |
| Google sign-in is absent or invalid | Unconfigured Google sign-in fails closed; provider identity and audience are validated |

### Inventory integrity

| Edge case | Handling |
| --- | --- |
| Negative, zero, fractional, non-finite, or excessive quantities | Rejected before stock changes; receiving accepts 1–100 units per request |
| Invalid dimensions, weight, SKU, or fragility value | Server validation rejects invalid input instead of silently using defaults |
| Volume fits but weight exceeds the limit | Placement is refused; both limits are checked |
| Fragile stock would share a slot | Placement is refused; fragile units require separate empty slots |
| Only part of an incoming batch fits | Compatible units are stored; the remainder persists in the waiting queue |
| Page reload while stock is waiting | Waiting records remain in MongoDB |
| Pick or relocation frees storage | Waiting stock is retried within the same transaction |
| Pick quantity exceeds the available SKU count | Rejected without changing inventory |
| Source and destination are the same, or a transfer cannot fit | Rejected; unsuccessful moves roll back and preserve original units |
| Double-click, retry, or repeated HTTP stock request | Idempotency keys return the original saved result; a reused key with a different payload returns HTTP 409 |
| Two stock operations arrive together | Warehouse revision writes serialize transactions to protect accepted quantities |
| Connection drops before an operation result is confirmed | The client retains the operation and key for a safe retry instead of assuming failure or repeating the mutation with a new key |
| Merely opening a floor plan or unknown warehouse | GET requests do not create stock or provision a layout |
| Accidental inventory reset | Explicit matching warehouse-ID confirmation is required |

### Facilities, reports, and the interface

| Edge case | Handling |
| --- | --- |
| New facility IDs collide with earlier naming patterns | New IDs use UUIDs; legacy IDs with multiple owners are blocked with HTTP 409 |
| Invalid requested warehouse capacity | Only multiples of eight between 8 and 512 slots are accepted |
| Removal requested while stock remains | Decommissioning is rejected while stored or waiting units exist; movement records are retained |
| Two companies have the same display name | Warehouse ownership uses the company record ID rather than relying on the name alone |
| Failed initial load | Retry/error state is shown instead of misleading zero inventory totals |
| Background refresh fails | Existing data can remain visible with a stale-snapshot notice |
| Search or filters produce no matches | A clear empty state and reset/clear-filter action are provided |
| Hostile text in a name, note, or stock description | React renders it as text rather than executing supplied HTML |
| CSV text begins like a spreadsheet formula | Formula-leading text is escaped; quotes are handled in exported fields |
| Waiting stock is included in reports | It is labelled separately and is not counted as occupying a storage slot |
| Long slot details on a small screen | Inspector content can scroll while actions remain accessible |
| Keyboard navigation, motion sensitivity, or closing a guide | Focus handling, labelled controls, Escape behavior, reduced-motion support, and dismissible guidance are implemented and tested |

### Email and deployment

| Edge case | Handling |
| --- | --- |
| SMTP or relay is missing | Recovery/verification availability is reported explicitly; no fake delivery mailbox is substituted |
| Verification resend is clicked repeatedly | Cooldown and API rate limits apply |
| Reset delivery fails | Unusable reset-token state is cleaned up without changing the password |
| Vercel returns a response before email finishes | `waitUntil` retains reset delivery, failure cleanup, and password-change notification tasks |
| An unlisted browser origin calls the API | The response receives no CORS permission for that origin; authorization still applies independently |
| Database unavailable or API initialization fails | Health/startup returns HTTP 503 with a safe message; later initialization can retry |
| Concurrent cold starts or warm function requests | A shared connection attempt and reusable connection pool avoid redundant initialization |
| Standalone MongoDB configured | Startup rejects it because transaction support is required |
| React deep link refreshed | Vercel serves the React entry; unknown API paths return JSON 404 rather than the frontend page |

Implementation references: [account access](FE/Backend/services/accountAccess.js), [stock transactions](FE/Backend/services/inventory.js), [warehouse controller](FE/Backend/controllers/warehouseController.js), [packing rules](FE/Backend/services/packing.js), and [API retry handling](FE/Frontend/src/lib/api.js).

## Testing and verification

Run from `FE`:

```powershell
npm test
npm run test:ui
npm run build:vercel
```

**Verification on 15 December 2026:**

| Check | Result |
| --- | --- |
| Backend regression suite | 52 tests passed |
| Frontend regression suite | 148 tests passed across 13 test files |
| Vercel production build | Passed |

Backend tests use isolated MongoDB replica sets, not the configured production database. Frontend tests use deterministic API fixtures. The screenshots in this README were captured from the built React application connected to a disposable local API/database containing sample companies and inventory.

The tests cover authorization, verification/recovery, transaction rollback, concurrent allocation, duplicate-request protection, waiting-stock recovery, request decisions, reports, navigation, camera interaction, and NexBot guidance.

See [backend tests](FE/Backend/tests), [frontend test examples](FE/Frontend/src/App.test.jsx), and [stock-operation tests](FE/Frontend/src/StockOperations.test.jsx).

## Vercel deployment

The current application supports deploying the frontend and API together under one Vercel project. Render is not required by this setup.

For the repository layout documented above, use:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root Directory | `FE` |
| Framework | Vite |
| Install Command | `npm ci --include=dev` |
| Build Command | `npm run build:vercel` |
| Output Directory | `Frontend/dist` |
| Node.js | 24.x |

`Frontend/dist` is relative to the `FE` root selected in Vercel. The deployment root setting must match the code layout being deployed; moving folders locally alone does not update that setting.

Configure the server environment variables in Vercel, including `NODE_ENV=production`. Set both `PUBLIC_APP_URL` and `FRONTEND_URL` to the actual HTTPS website origin. Keep the intended Atlas database name in `MONGODB_URI` and ensure Atlas permits the deployed backend to connect.

The Vercel build uses same-origin API calls. It does not need the former Render URL or a separate frontend API host. Environment-variable changes require a new deployment. Use a separate database for preview testing if preview writes must be isolated from production.

### Common setup questions

| Symptom | Check |
| --- | --- |
| Password email link works on the computer but not a phone | A localhost link points to the device opening it. Use the deployed HTTPS origin in `PUBLIC_APP_URL` for mobile access |
| Recovery email does not arrive | Check `/api/auth/configuration`, the recipient address and spam folder, SMTP/app-password settings, and deployment logs; redeploy after updating Vercel variables |
| API reports unavailable | Check the database URI, Atlas network access, required server secrets, and replica-set support |
| Local page does not show the latest changes after `npm start` | Run `npm run build` again; `npm start` serves the existing build |
| Supervisor cannot open a warehouse | Confirm company approval, verification when required, warehouse ownership, passcode, and grant expiry |

## Current scope

This is a classroom B2B warehouse management project with working account, facility, inventory, reporting, and visual inspection flows.

- **NexBot is a built-in guided walkthrough**, not an LLM chatbot. It requires no AI API key.
- The **optimizer is rules-based**, and its findings support human decisions rather than automatically rearranging stock.
- The **3D view is a schematic visualization**, not a physical digital twin or a real-time warehouse simulation.
- Allocation checks volume, weight, and fragility. Physical orientation-aware packing and carton selection are not implemented.
- Screens refresh after actions, on focus, and through periodic polling, normally every 15 seconds. They do not use WebSocket streaming.
- The movement endpoint loads the latest 50 current movement records and up to 20 earlier allocation records. History exports reflect the loaded, filtered records rather than a complete historical ledger download.
- In-process rate limits apply per API instance. A shared rate-limit store and individual staff accounts would be follow-up work for broader production use.

## Team

| Contributor | Main contribution area |
| --- | --- |
| [Tarun](https://github.com/Tarun3068) | Backend, deployment configuration, setup, and backend verification |
| [Sanyam](https://github.com/Sam-3447) | Public website, account pages, company/platform portals, and frontend setup |
| [Gaurav](https://github.com/Sakshamv511) | Warehouse operations, reports, 3D inspection, and NexBot |

The repository preserves the team's authored commits and the CE1, CE2, and current React submissions for evaluation.
