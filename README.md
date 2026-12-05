# Runway · Try the Look

The React and TypeScript frontend runs on Vite at port 5173. The SAP CAP Node.js backend runs at port 4004 and provides the API index and OData V4 endpoints.

Frontend source files are in `app/web-ui/src`. UI components use `.tsx` files in `components`, application pages are in `pages`, styling bag hooks are in `hooks`, and OData clients are in `api`. The `app/web-ui/index.html` entry point mounts React into `#root`. The carousel animation controller is in `lib/runway.ts`.

## Local development

Use Node.js 22.16 or later and npm. For the initial setup, run:

Before starting the backend, configure account hashes in the ignored `.env` file or the `RUNWAY_AUTH_USERS` environment variable as described below. No accounts or passwords are supplied by application code.

```sh
npm install
npm ci --prefix app/web-ui
npm run db:init
npm run dev
```

The root `npm run dev` command starts only the CAP backend. In a second terminal, start the frontend independently:

```sh
cd app/web-ui
npm run dev
```

Open [Runway](http://localhost:5173/) or the [inventory dashboard](http://localhost:5173/admin/). Vite provides hot updates when TypeScript files change. The frontend calls CAP using the API origin configured in `app/web-ui/src/api/config.ts`.

The UI has its own `package.json`, lockfile, dependencies, and Vite configuration. The [API index](http://localhost:4004/) lists exposed services and entities, including metadata links. From the project root, `npm run dev:frontend` starts only the UI, `npm run dev:backend` starts only CAP, and `npm run dev:all` starts both.

The `db:init` command creates the SQLite database and reloads the seed data. Use it to initialize or reset the local database.

## Authentication and authorization

The home page at `/` is public: guests can browse looks and inspect products without signing in. Selecting an add-to-bag action opens a sign-in dialog. After a successful sign-in, the selected action continues without leaving the current look. Closing the dialog cancels the action and keeps browsing available. The header also provides a Sign in button, and `/login` remains available as a standalone sign-in page. Accounts must be explicitly configured in every environment, including local development. `User` accounts can use the shop and wallet; `Admin` accounts also have access to inventory and payment management.

Catalog reads are public, including the product and variant data needed to display looks. Exact stock quantities remain private to Inventory. All Inventory endpoints require `Admin`, including metadata and batch requests. The backend enforces access with `@requires`, following [SAP CAP authorization](https://cap.cloud.sap/docs/guides/security/authorization). Opening `/admin/` directly requires sign-in; authenticated users without the Admin role see an access-denied page. Protected APIs return 401 when unauthenticated and 403 when permissions are insufficient.

Sign-in uses an HttpOnly cookie with SameSite=Lax. Production also sets Secure and requires a `__Host-` cookie name. Signing out revokes the server session and returns to the public home page. Passwords are verified using scrypt; passwords and authorization roles are not stored in localStorage. Styling bags are stored separately for each account, and guests do not create a saved bag. Add-to-bag actions revalidate the session, so an expired session prompts for sign-in again. A successful sign-in resets the failed-attempt counter.

Authentication settings are defined in `.cdsrc.json` under `runway.auth`. Defaults preserve the eight-hour session lifetime, 10 failed attempts per IP in 15 minutes, one-minute cleanup interval and 4 KB JSON body limit. Environment overrides are optional:

| Environment variable | Purpose |
| --- | --- |
| `RUNWAY_AUTH_SESSION_TTL_SECONDS` | Session lifetime in seconds |
| `RUNWAY_AUTH_LOGIN_WINDOW_SECONDS` | Failed-login counting window in seconds |
| `RUNWAY_AUTH_MAX_LOGIN_ATTEMPTS` | Failed attempts allowed per IP during that window |
| `RUNWAY_AUTH_CLEANUP_INTERVAL_SECONDS` | Expired-session and attempt cleanup interval |
| `RUNWAY_AUTH_BODY_LIMIT_BYTES` | Maximum authentication JSON body size |
| `RUNWAY_AUTH_COOKIE_NAME` | Session cookie name; production requires `__Host-` |

Numeric overrides must be positive safe integers. Missing accounts, malformed account JSON and invalid settings fail at startup. Cookie security flags and password/token algorithms remain fixed protocol requirements, not environment switches.

Sessions are stored in the memory of one backend process. Restarting the backend requires users to sign in again. This setup supports local development or a single instance; multiple instances require a shared session store.

Before starting in development or production, configure `RUNWAY_AUTH_USERS` as a JSON array containing `id`, `name`, `role` (`User` or `Admin`), and `passwordHash`. Hashes use the format `scrypt:<32-character hex salt>:<128-character hex hash>`. Generate a hash with `npm run auth:hash`, supplying the password through stdin. Store the resulting account JSON in a local `.env` file or deployment environment; never put plaintext passwords in source code. Example configuration structure:

```json
[{"id":"your-admin","name":"Administrator","role":"Admin","passwordHash":"scrypt:<salt>:<hash>"}]
```

Set `RUNWAY_FRONTEND_ORIGINS` to a comma-separated list of allowed origins. The development profile in `.cdsrc.json` allows `http://localhost:5173` and `http://127.0.0.1:5173` in addition to those environment values. The production profile has no default cross-origin sites. In production, use HTTPS and keep the frontend and API on the same site, directly or through a reverse proxy, so SameSite cookies work. Keep real account configuration out of source control.

Run `npm run test:auth` to check sign-in, role permissions, forged sessions and roles, sign-out, session expiry, CORS/CSRF protections, and sign-in rate limiting.

## Data and APIs

All domain entities and shared types live in `db/schema.cds` under the `cmna.ruway` namespace. Domain validation and unique-constraint annotations live in `db/annotations.cds`; reporting views live in `db/views.cds`. `db/index.cds` imports all three files, and each service imports `../db` so annotations also load when compiling a service on its own. Enums used by only one field or action parameter are declared inline; `PaymentPlan` stays a shared type because the entity and checkout action both use it.

Every domain entity uses CAP `managed` for `createdAt`, `createdBy`, `modifiedAt` and `modifiedBy`. `Purchases` and `WalletEntries` also use `cuid`; their internal UUIDs and audit fields are filled by CAP. Catalog codes, the wallet owner key and composition keys retain their existing business identities.

Services use PascalCase names and matching kebab-case CDS/JS files:

| Service | Definition and implementation | API |
| --- | --- | --- |
| CatalogService | `srv/catalog-service.cds`, `srv/catalog-service.js` | `/odata/v4/catalog` |
| InventoryService | `srv/inventory-service.cds`, `srv/inventory-service.js` | `/odata/v4/inventory` |
| ShopService | `srv/shop-service.cds`, `srv/shop-service.js` | `/odata/v4/shop` |

`annotate` blocks declare service paths, authorization, read-only projections, required inputs, enum/range validation and unique constraints. CAP validates action parameters before the business handlers. Handlers retain transactional checks for stock, balances, ownership, price changes and valid payment transitions. `srv/lib/service-errors.js` normalizes database constraint errors into stable 400/409 responses. Audit metadata is excluded from public catalog projections and request fingerprints are excluded from shop activity responses.

Each service keeps its annotations in a matching file under `srv/annotations/`. The service definition imports that file with `using from`, and the annotation file references its service through a named `using` import. CAP compiles the paired CDS sources together, so paths, authorization and validation remain active even when loading a single service definition directly.

The service implementation is organized by responsibility:

```text
srv/
  catalog-service.cds / catalog-service.js
  inventory-service.cds / inventory-service.js
  shop-service.cds / shop-service.js
  auth.js
  annotations/
    catalog-service.cds
    inventory-service.cds
    shop-service.cds
  constants/
    shop.js
  handlers/
    cart.js
    order.js
    payment/
      wallet.js
      request-payment.js
      request-refund.js
      process-activity.js
  domain/
    pricing.js
    inventory.js
    order.js
    wallet.js
    payment.js
  utils/
    validation.js
    idempotency.js
    processing-stamp.js
  lib/
    service-errors.js
```

`shop-service.js` constructs the required dependencies and registers named handlers. Handlers coordinate individual actions; domain modules own pricing, stock movements, order transitions, wallet movements and request processing. Catalog and inventory remain read-only CAP projections, so they use generic CAP handlers rather than custom forwarding modules. There is no withdrawal workflow in the current application.

Each module declares its entity and domain dependencies explicitly. No module retains a request, user or transaction between calls. Native CQL queries run in the active CAP request transaction; there are no nested transactions or independent commits. Checkout replay checks remain before repricing, bundle discounts retain catalog order, stock movements retain variant lock order, and payment processing locks the parent order before its request. Conditional updates, wallet debits, ledger writes and stock changes retain their original order and rollback together. `srv/auth.js` contains both the authentication routes and CAP session middleware. Its default CommonJS export is the middleware configured in `cds.requires.auth.impl`; `mountAuth` and `getAccount` remain available as named properties for the server and existing consumers.

Catalog projections use `@cds.redirection.target: true` and explicit `redirected to` declarations for associations. Reporting views and Inventory projections use `@cds.redirection.target: false` so they are not selected as automatic redirection targets. See [SAP CAP association redirection](https://cap.cloud.sap/docs/cds/cdl#using-cds-redirection-target-annotations) for syntax details.

CSV filenames in `db/data` use the `cmna.ruway-` prefix. For a local database using the previous `runway` namespace, stop the backend and run `npm run db:migrate:namespace`, then `node scripts/docker-init.cjs` before restarting it. The namespace command backs up SQLite to the temporary `ecommer-migrations` directory, renames tables, recreates views in one transaction, and verifies data before and after migration. The startup migration adds the current commerce and managed fields. Running these commands again does not duplicate data. Initialize a new database with `npm run db:init`.

| Entity | Data |
| --- | --- |
| Looks | Name, display order, model images, and discount percentage |
| LookItems | Products in a look, display order, and pin coordinates |
| Products | Name, USD price, image, category, and store link |
| Variants | Variant ID, size, and stock quantity |

Catalog is publicly available at `/odata/v4/catalog`. Inventory is available to Admin accounts at `/odata/v4/inventory` and exposes Summary, ProductStock, and VariantStock. Both services are read-only. Seed data includes 6 looks, 9 products, and 45 variants. Stock quantities are illustrative. Styling bags are stored in the browser for each signed-in account.

## Orders and wallet

The **Cart** button opens a dedicated checkout popup. **Wallet** opens `/wallet`; administrators review money requests at `/admin/payments` and stock at `/admin/inventory`.

1. Request a wallet top-up in USD. An administrator approves it after receiving the funds; the wallet starts at zero.
2. Place an order with a **50% deposit** or **full payment** plan. The server calculates prices and bundle discounts, snapshots the price and reserves stock by size. An initial payment request is created without charging the wallet.
3. An administrator approves the payment request to charge the wallet. A deposit changes the order to **Deposit paid**. The customer can then request payment of the remaining balance; a second approval changes the order to **Paid**. Insufficient balance leaves the request pending and changes neither money nor the order.
4. Customers can cancel an unpaid order to release its stock. Rejecting a payment only rejects that payment request, allowing the customer to retry; rejecting an unpaid order closes the order and releases stock.
5. For a partly or fully paid order, the customer provides a refund reason. An administrator approves or rejects the request. Approval returns **only the amount actually paid** to the wallet, closes the entire order and restores its stock. This supports refunding a deposit or a fully paid order; item-level returns and discretionary partial refunds are not implemented. A pending payment or refund must be resolved before another request is accepted.

The user wallet separates orders, top-ups and wallet transactions. Admin views separate pending requests, orders and request history. Every approved top-up, payment and refund creates an immutable wallet entry. Payment requests are checked for ownership and replayed request IDs must have identical details. Approval, balances, order state and inventory changes commit together; repeated approvals cannot charge, refund or restock twice.

The shop API is `/odata/v4/shop`. `checkoutQuote` supplies the total and 50% deposit in integer USD cents. `checkout` accepts `paymentPlan: 'deposit' | 'full'` (omitting it retains full payment compatibility); `requestPayment` accepts `mode: 'deposit' | 'full' | 'balance'`; `requestRefund` accepts an order ID and reason. `cancelOrder` closes unpaid orders. Only administrators can call `processActivity`. `Activity`, `Items` and `Ledger` are read-only and customers can read only their own records. Money movement is internal to the wallet; external bank/card transfers are reconciled manually by administrators.

For an existing local SQLite database, run `node scripts/docker-init.cjs` before restarting the backend. Docker runs this step at startup. It adds the commerce columns, ledger and managed audit fields, backfills existing paid/refunded orders and pending payments, and preserves balances, catalog, keys and stock. Original timestamps remain intact; missing historical audit values use known order actors where available and otherwise the explicit `migration` actor. Before altering an existing schema it saves a SQLite backup, including committed WAL data, in `.commerce-backups` beside the database file. The migration runs in one transaction and can be repeated without duplicating records. Existing wallet balances are represented by an opening ledger entry; historical wallet movements are not reconstructed.

## Docker deployment with SQLite

The Docker image serves the built frontend and CAP from one process on port `4004`.
The production frontend calls the API on the same origin by default, so port `5173` does not need to be exposed.
SQLite is stored at `/app/data/db.sqlite` in the `runway-data` named volume.
The first startup creates the schema and loads the CSV seed data. Later startups preserve the existing database and do not reset its data.

### Configure accounts and the domain

Build the image from the project root:

```sh
docker build -t runway-catalog:latest .
```

Generate a password hash with `npm run auth:hash`, or use the image if Node.js is not installed on the server:

```sh
docker run --rm -i --entrypoint node runway-catalog:latest scripts/hash-password.cjs
```

Enter the password through stdin, then end the input with Ctrl+D on Linux/macOS, or Ctrl+Z followed by Enter on Windows. Copy `.env.docker.example` to `.env`:

```sh
cp .env.docker.example .env
```

In PowerShell, use `Copy-Item .env.docker.example .env`. Edit `.env` with the actual HTTPS domain and the generated hash. Example configuration structure:

```dotenv
RUNWAY_FRONTEND_ORIGINS=https://runway.example.com
RUNWAY_AUTH_USERS='[{"id":"admin","name":"Administrator","role":"Admin","passwordHash":"scrypt:<salt>:<hash>"}]'
RUNWAY_BIND_ADDRESS=127.0.0.1
RUNWAY_PORT=4004
```

Replace the entire `scrypt:<salt>:<hash>` placeholder with the generated value. Additional `User` accounts can be included in the same JSON array. The `.env` file is excluded from source control and the Docker image.

### Start and update the application

```sh
docker compose up -d --build
docker compose ps
docker compose logs -f runway
```

Configure the server's reverse proxy to forward the HTTPS domain to `http://127.0.0.1:4004`. The origin must match `RUNWAY_FRONTEND_ORIGINS` because production authentication uses Secure cookies. If the reverse proxy runs in another container, connect both services to the same Docker network and use `http://runway:4004` as the upstream.

The healthcheck uses `/health`. The image runs as the `node` user, includes only production dependencies at runtime, and excludes the local database and development accounts. To update the application manually, run `docker compose up -d --build` again; the named volume preserves the data. The `docker compose down` command preserves the volume, while `docker compose down -v` deletes the database as well. Startup initializes new databases and applies the additive commerce migration described above. Other CDS schema changes still require a separate migration and backup plan.

The existing local database is not automatically copied into the volume. A new volume is seeded from CSV files in `db/data`. Users must sign in again after a container restart because sessions are stored in memory. This configuration runs one application instance.

## Server CI/CD with GitHub Actions

The workflow is defined in `.github/workflows/ci-cd.yml`:

- Pull requests targeting `main` install dependencies, prepare the CI database, run tests, and build the frontend and Docker image. They do not connect to the server over SSH.
- Pushes to `main`, or **Actions > CI/CD > Run workflow** on `main`, transfer the image over SSH and update the `runway` service after all checks pass.
- Each image is tagged with its commit SHA. The server does not need to build the application or sign in to a registry. The workflow uses a Linux x64 runner, and the server must support the corresponding Linux x64 Docker images.

### Prepare the server once

The server needs Bash, SSH, Docker, and Docker Compose with support for `up --wait --wait-timeout`. The SSH account must be able to run `docker ps` without an interactive sudo password and write to `/opt/myapp/ecommer/ecommer`. An existing Compose-managed `runway` container, `compose.yaml`, `.env`, and an initialized SQLite volume are required.

If account JSON was repaired using `.env.auth`, keep that file on the server. The script automatically reads `.env.auth` when present. Set `RUNWAY_FRONTEND_ORIGINS=https://fptu.tech` in `.env`. An existing Caddy proxy forwarding to port `4004` continues to serve the updated container.

Create a dedicated SSH key for the pipeline on a trusted administrator machine:

```sh
ssh-keygen -t ed25519 -f ~/.ssh/runway-actions -C github-actions-ecommer
```

Leave the passphrase empty for this key. Add the contents of `runway-actions.pub` to `/home/deploy/.ssh/authorized_keys` on the server. The `runway-actions` file contains the private key used for the GitHub Secret; keep it out of the repository.

### Configure GitHub

Open the repository's **Settings > Secrets and variables > Actions > Secrets** and add:

| Secret | Value |
| --- | --- |
| `DEPLOY_HOST` | The server's actual public IP, for example `163.223.9.251` |
| `DEPLOY_USER` | `deploy` |
| `DEPLOY_SSH_KEY` | The complete private key, including the BEGIN and END lines |
| `DEPLOY_KNOWN_HOSTS` | The server's verified SSH host key entry |

Retrieve the host key directly on the server through an existing trusted administrative SSH session. If the server has an Ed25519 host key at the default path, the following commands produce a known_hosts entry for SSH port `22` and the example IP:

```sh
printf '163.223.9.251 '
cat /etc/ssh/ssh_host_ed25519_key.pub
```

Copy the entire output line into `DEPLOY_KNOWN_HOSTS`. If this file does not exist, retrieve one of the host keys actually used by the server instead. For a port other than `22`, the first field must be `[IP]:PORT`, for example `[163.223.9.251]:2222`. The pipeline verifies the host key and does not automatically trust keys received over the network during deployment.

Optional settings in the **Variables** tab:

| Variable | Default |
| --- | --- |
| `DEPLOY_PORT` | `22` |
| `DEPLOY_PATH` | `/opt/myapp/ecommer/ecommer` |

After configuration, commit and push the pipeline files to `main`. Follow the workflow in the **Actions** tab. Application secrets, sign-in accounts, and the database remain on the server.

### Updates and rollback

The `scripts/deploy.sh` script reads the actual project and volume names from the existing container, attaches that volume to the new image, validates accounts before replacing the container, and waits up to 120 seconds for the healthcheck. If the new container does not become healthy, it restores the previous image and still marks the workflow as failed so the issue can be investigated.

The deploy step reports four stages: SSH preflight, image export and compression, upload, and server deployment. Their respective timeouts are 60 seconds, 3 minutes, 25 minutes, and 6 minutes. Failures identify the stage and exit code; exit code `124` indicates a timeout. The private key is validated before connecting. Asterisks (`***`) in logs are GitHub's secret masking, not changes to filenames.

During upload, the log reports elapsed time every 10 seconds. This indicates that the transfer process is still running; it does not confirm that the file is continuing to grow. The overall job timeout is 40 minutes to allow uploads over slower connections.

Replacing a single application container can cause a brief interruption and invalidate sessions stored in memory. Rollback restores only the image. CDS schema changes require a separate database migration and rollback plan.

Releases are stored in `.deploy/releases/<commit-sha>`, and previous images are retained for rollback. The uploaded image archive is deleted after a successful deployment to save disk space. Once CI/CD is in use, avoid running `docker compose up --build` with the old configuration because it can switch the container back to the `latest` image. For manual operations on the current release, use the complete configuration below, assuming `.env.auth` exists:

```sh
docker compose --env-file .env --env-file .env.auth --env-file .deploy/current.env \
  -f compose.yaml -f .deploy/compose.deploy.yaml ps
```

Replace `ps` with `restart runway` or `logs -f runway` as needed. Omit `--env-file .env.auth` if that file is not present on the server.

References: [Node.js on GitHub Actions](https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs), [Docker Compose up and healthchecks](https://docs.docker.com/reference/cli/docker/compose/up/).

## Build and SAP BTP

```sh
npm run build
```

The build checks TypeScript and writes the frontend to `app/web-ui/dist`. To build only the UI, run `npm run build` inside `app/web-ui` or `npm run build:web` from the project root. CAP is compiled into `gen/srv`, and HANA HDI artifacts are written to `gen/db`. The generated CAP deployment provides the API index and OData endpoints. The SAP BTP setup requires separate frontend hosting with a proxy to the backend for `/odata` and `/auth` requests.

The `mta.yaml` file defines CAP, an HDI deployer, and an HDI container. With Cloud MTA Build Tool, GNU Make, CF CLI, MultiApps, and a Cloud Foundry space with HANA Cloud and the hana/hdi-shared entitlement, run:

```sh
mbt build
cf deploy mta_archives/runway-catalog_1.0.0.mtar
```

CSV files in `db/data` are packaged for HDI to initialize the demo catalog.

In development, the API origin defaults to port 4004 on the frontend's hostname. Production defaults to the frontend's own origin. Set `VITE_API_BASE_URL` in `app/web-ui/.env.local` to override this behavior before building the frontend. If the API uses a different origin, the frontend origin must also be allowed in `RUNWAY_FRONTEND_ORIGINS`.
