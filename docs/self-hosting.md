# Folio

A free, self-hosted Jira and Azure DevOps workspace with a merged personal desk,
sprint health, backlog hierarchy, persistent Jira sync and direct source links.
Jira and Azure DevOps access is read-only.

## Run

Requires Node.js 22.13 or newer (tested on 22.23). Persistent storage uses the
built-in `node:sqlite` module, which is experimental in Node 22.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Create an account and connect your Jira site.
Use a Jira Data Center personal access token or an Atlassian Cloud API token.

`npm run dev` starts Next.js and a separate sync worker. For production:

```bash
npm run build
npm start
```

`npm start` starts the production server and worker. If you manage Next.js
separately, run `npm run sync-worker` as a supervised process. The worker must
remain running for syncs to proceed when the browser is closed. A closed or
restarted browser does not cancel a sync. Stopping the server stops its worker;
durable checkpoints resume on restart after any outstanding lease expires
(up to three minutes). Next.js hot reload does not restart the worker; restart
the launcher after changing worker source.

Accounts and credentials are stored in `data/folio.json`. Sync data, job
checkpoints, snapshots, and action receipts are in `data/sync.sqlite` (SQLite
WAL). Set `FOLIO_DATA_DIR` to use a persistent directory elsewhere. Keep these
files private and back them up together. This setup requires a persistent Node
host and filesystem; a serverless request process alone cannot run the worker.
SQLite coordinates multiple local workers; do not share this file across hosts
using a network filesystem.

## Full sync and reports

Open **Sync & history** and choose **Sync all issues**. After completion,
background sweeps repeat every 15 minutes. Pause/resume controls preserve
checkpoints. Reports defaults to **All synced data**; the **Live JQL** option
retains the original page-scoped exploration.

- Full issue collection follows every Cloud token or Data Center offset page;
  it has no fixed issue cap. Its JQL is `ORDER BY key ASC`, across all issues
  returned for the connected account.
- Every issue is processed for every available history, worklog, and comment
  page. The UI exposes these under **Deep synced details** in the issue reader.
- A generation publishes only after issue pagination and all detail attempts
  finish. Old published data stays visible during a sweep. Publishing replaces
  the accessible set and removes issues no longer returned.
- Inaccessible or unsupported detail resources record incomplete coverage
  rather than a false zero. Data Center's expanded changelog may be truncated;
  completeness is claimed only when the returned total can be satisfied.
- Cloud pages must explicitly confirm completion. Repeated cursors and
  inconsistent issue totals stop a sweep before publication.
- Rate limits and transient failures use exponential backoff and respect
  Jira's Retry-After header. After five failed attempts, or an authentication
  or issue-search permission error, a job pauses for user intervention.
- Completed datasets are aggregated across all synced issues and projects.
  Project filters affect report totals and issue browsing. Page controls in the
  synced issue library only paginate the display, not the reports.
- Cycle time uses all resolved issues with complete collected histories and a
  recorded transition into a status currently categorized as in progress. It
  measures the first such transition through resolution, including reopenings.
  Coverage is shown; missing or ambiguous data is not invented.
- Logged/estimated/remaining totals use issue fields. Individually visible
  worklogs can be restricted independently.
- Each completed sweep stores an observed snapshot with global and project
  issue/open/overdue/completed totals. Historical dashboards start at the first
  snapshot; they do not invent earlier backlog counts.
- A sweep spans time rather than a Jira point-in-time transaction. Jira can
  change while collection runs; snapshots show collection start and completion.
- Data is scoped by Folio account, site, Jira email, and credential fingerprint.
  Changing credentials starts a separate cache/history scope so old permission
  sets are not silently reused.

## Connections and token security

Each person signs in to Folio, then connects Jira, Azure DevOps, or both from **Settings → Connections**. Folio never asks for a Jira or Microsoft password.

- Tokens are encrypted with AES-256-GCM before they are written to `data/folio.json`, bound to the owning account, and never sent back to the browser.
- The encryption key comes from `FOLIO_SECRET_KEY` (32 bytes, base64 or hex). If it is unset, Folio creates `~/.folio/secret.key` (mode 0600), outside the data folder. Override the path with `FOLIO_KEY_FILE`. **Back the key up**: without it, everyone has to re-enter their tokens.
- Session ids are stored only as SHA-256 hashes.
- Tokens saved by older versions in plain text are encrypted automatically on first use.

### Azure DevOps

Create a personal access token at dev.azure.com → avatar → Personal access tokens:

- Organization: **All accessible organizations** (one token covers every org you belong to).
- Scopes: **Work Items: Read**, **Project and Team: Read**, **User Profile: Read**.
- Expiration: as short as practical.

Folio finds your organizations automatically, or you can list them yourself (for example `Example-Team, Example-Group`). The Azure DevOps pages give you:

- **Sprint & board**: pick an org, project, team and sprint to see a sprint health verdict, time elapsed versus work done, each person's load versus capacity, sprint signals (added mid-sprint, carried over, blocked, unassigned, unestimated, stuck, not started) and the board columns.
- **Backlog tree**: the real Epic → Feature → Story → Task hierarchy with roll-ups and problem flags.
- Assigned ADO work also appears in Overview and My work.

## Sign in with Microsoft / Atlassian (no tokens to paste)

People can connect with their normal work login instead of a token. Folio then reads with exactly the permissions that person already has, read-only. Access tokens and refresh tokens are encrypted like PATs and renewed automatically. Folio never sees a password. The buttons appear only when the server is configured.

### Microsoft (Azure DevOps): one-time admin setup
1. Go to Microsoft Entra admin center → **App registrations** → **New registration**.
   - Name: `Folio`.
   - Supported accounts: **Accounts in any organizational directory (multitenant)**. Pick single tenant to restrict it to your company.
   - Redirect URI: **Web**, `https://<your-folio-host>/api/oauth/microsoft/callback` (for local use, `http://localhost:3000/api/oauth/microsoft/callback`).
2. **API permissions** → Add → **Azure DevOps** → Delegated → `user_impersonation`. Grant admin consent if your tenant requires it.
3. **Certificates & secrets** → New client secret.
4. Set these on the Folio server:
   ```
   FOLIO_MS_CLIENT_ID=<Application (client) ID>
   FOLIO_MS_CLIENT_SECRET=<secret value>
   FOLIO_MS_TENANT=organizations        # optional: your tenant id to lock it down
   FOLIO_PUBLIC_URL=https://<your-folio-host>   # optional behind proxies
   ```
Each Azure DevOps organization must allow Microsoft Entra sign-in (Organization settings → Policies; Conditional Access still applies). Orgs that block global PATs usually still accept this sign-in.

### Atlassian (Jira Cloud): one-time setup
1. Go to developer.atlassian.com → **Console** → **Create** → **OAuth 2.0 integration**.
2. **Permissions** → Jira API → add `read:jira-work` and `read:jira-user`.
3. **Authorization** → callback URL `https://<your-folio-host>/api/oauth/atlassian/callback`.
4. **Settings**: copy the Client ID and Secret, then set:
   ```
   FOLIO_ATLASSIAN_CLIENT_ID=...
   FOLIO_ATLASSIAN_CLIENT_SECRET=...
   ```
Jira Server / Data Center keeps using personal access tokens.

## Live Jira exploration

Projects and releases, configured board columns, backlogs, sprint goals/dates,
epic hierarchy, issue activity, worklogs, and JQL search remain available as
live views. Cloud uses enhanced Software issue endpoints. Data Center uses
Agile endpoints. Story-point and legacy epic field IDs are discovered per site.
Live views are explicitly page-scoped; use full sync for aggregate reports.

## Read-only workspace and source links

Folio cannot create issues, add comments, assign work, change statuses, or modify
provider data. Make changes in Jira or Azure DevOps using **Open in Jira** or
**Open in Azure DevOps**. Live ticket details and explorer pages show the full
destination URL and a **Copy link** control. Ticket keys, project and board
directories, sprint rows, releases and hierarchy rows also offer direct links.
Sample Jira records do not link to fictional tickets.

Read-only access is enforced on the server: the retired `/api/actions` endpoint
returns `403 READ_ONLY`, and the Jira transport rejects non-GET requests. Azure
DevOps permits GET requests and the POST endpoints required for WIQL read
queries and batch retrievals; other mutation requests are rejected before any
network call. Use tokens with read-only permissions.

Connection management, local bookmarks, search filters, and background sync
continue to work. They only change Folio's own settings and stored copies.
Historical action receipts from older versions remain local records; they
cannot be replayed through the retired endpoint.

## Verification

```bash
npm run lint
npx tsc --noEmit
npm test
npm run build
```

Tests use local SQLite stores and mocked Jira responses; they do not change a
live Jira site. They cover full pagination, deep detail collection, restarts,
leases, publication, snapshots, scope isolation, permission checks, read-only
transport guards, retired action endpoints, and safe source URL construction.

## Live coverage audit

Run `npm run audit:jira` to collect a baseline and audit it against Jira. The
command requires exactly one connected account. It uses GET requests only,
with up to six concurrent detail readers. It publishes a completed local sync
and preserves the previous automatic-sync setting.

The audit independently enumerates issue keys before and after collection,
checks the stored issue-page cursor chain, compares every issue's history,
comment, and worklog counts against page receipts and Jira's reported totals,
and reconciles visible worklog durations against issue-level logged time.
It inventories uncollected fields and probes selected resource endpoints. The
field-value presence probe is explicitly limited to one representative issue;
the field-definition comparison covers the instance's advertised catalog.

Reports are saved privately in `data/audits/latest.md` and `latest.json`, with
an additional timestamped JSON record. Per-page evidence is retained alongside
the published generation in SQLite. A later completed sync replaces that raw
generation; timestamped audit summaries remain. If counts or keys change while
the audit runs, the report identifies the differences rather than asserting a
point-in-time snapshot. Hidden issues and restricted records cannot be audited
beyond what Jira exposes to the connected account.

## Expanded issue and configuration data

Full sync requests `fields=*all` on every issue page. All returned field values
are preserved in `issue-fields` records, including null values and the original
Jira wiki text or ADF description document. The normalized description has no
character cap. Fields Jira omits are distinguished from returned empty fields;
advertised field definitions alone do not establish value availability.

Open **Full synced fields & attachments** inside an issue to browse named
custom fields, search values, include empty fields, export the original field
data, read the full description, and download attachments. Live issue readers
also show complete descriptions and download links for all returned attachments.

Attachment metadata includes IDs, filenames, size, MIME type, creation date,
and author. Files are streamed from Jira on demand rather than copied into the
database. Each download checks live issue access and attachment membership;
cached links do not grant access. Downloads use attachment disposition and
octet-stream content, support one byte range, preserve binary bytes, and do not
forward credentials across origins. Jira deployments that require a download
redirect to another origin will report an unsupported location. Large files
are streamed, not buffered in application memory.

After issue detail collection, background sync records:
- Project details, descriptions, leads, categories, issue types, components.
- Complete available release/version metadata, including dates and states.
- Board details, configured columns, estimation, ranking, quick filters,
  sprint metadata, and the underlying saved filter where accessible.

Configuration collections are paginated. Denied or unsupported resources are
recorded with their HTTP status. Open **Project, release & board configuration**
in Sync & history or the project/board explorer to inspect them. Raw values
remain available, including configuration properties without a specialized
display. These additions appear after a new completed full sync; existing
generations are not relabeled as expanded.

## Jira + Azure DevOps release features

Folio is a free-to-run, self-hosted dashboard for Jira and Azure DevOps, with no
provider affiliation. Connect either source or both; the merged Overview and My
work include source badges and All / Jira / Azure DevOps filters. Overview's
source strip reports loaded personal item counts and the last successful read,
not tenant-wide issue totals. Jira personal reads are cached for one minute,
scoped by account and connection fingerprint. ADO personal reads are cached per
hashed account ID and org for two minutes; organization discovery and desk reads
use four concurrent org calls. Both sources load concurrently. Manual refresh
bypasses the freshness window; concurrent requests share a single read.
Temporary failures may return a labeled last-success view for up to 15 minutes,
with its original timestamp and the actual error. Authentication/permission
failures discard the cached view. Replacing/disconnecting tokens or deleting
the account invalidates the corresponding cache. Foreground pages retry
temporary failures after 30 seconds, backing off to two minutes, without
clearing the current page or asking for a token again.
Connections → Re-scan organizations uses the stored token entirely server-side.
Only orgs with at least one readable project enter the workspace; empty orgs and
denied/unavailable orgs remain visible as individual status chips.

Sprint & board includes weather, workload versus capacity, a heatmap, an on-demand
remaining-hours chart from task revisions and velocity for up to five completed
sprints. The daily-hours chart follows **current sprint task members**, excludes
tasks moved out, leaves unobserved/future days blank, and identifies partial
history. Velocity queries items ASOF each sprint's end; inaccessible snapshots
show unavailable. Done-yesterday stand-up groups use UTC resolution dates.
Stand-up opens a full viewport dialog: arrows move between people, Home/End jump,
Escape exits. Backlog search keeps matching items' ancestors open. The command
palette includes connected ADO pages and loaded ADO items. The interface uses white pages and a white sidebar, with filled primary actions,
soft source/status badges, and subtle neutral surfaces for table headers and
secondary controls. Earlier appearance preferences remain stored but are not
applied by the light interface. Jira and Azure DevOps logos are served locally;
see [icon attribution](public/brands/README.md).

Folio also supports [GitHub Enterprise Cloud projects](docs/github-enterprise.md)
as a third read-only source. Enter a token in Connections to discover organizations,
or add organization names and project links manually. Add more connections without
replacing the others. GitHub appears in the global source dropdown, Projects & boards
and Organization issues navigation.

The workspace combines console-style hierarchy and readable typography, quiet
navigation and spacing, and familiar work-management lists and status badges.
A compact utility header, collapsible provider navigation and a focus workbench
replace the decorative page heroes. Overview places the work queue beside
real deadlines and source status; workload breakdown is available on expansion.
One consistent surface and control system applies to boards, reports, settings
and detail drawers. Locally bundled Roboto keeps text independent of external
font services. One header dropdown selects Jira,
Azure DevOps, GitHub or all connected sources across pages and loaded-issue
search. Selection stays pinned until explicitly changed in the dropdown; the URL
and a one-year preference cookie preserve it on reload and bare visits. Provider
navigation and search pages stay within the selected source. Connection details and retry live in the adjacent
status popover. The sidebar has its own scroll area and no moving hover effect.
Overview starts with your personal open work and an attention queue: blocked,
due, high-priority and active items. Assigned, reported and watched work is
combined across the selected sources; unrelated team libraries and completed
history are not fetched by default. Team issue/project pages load one small
batch, with explicit load-more or load-all controls. Completed personal work is
loaded only from its My work collection.

A local notification center groups newly pulled work, new attention signals and
requested discoveries, with readable in-app popups, mark-read and mute controls.
Personal work checks every two minutes while the page is visible. Notification
history is account-scoped on this browser; it stores small references, not full
descriptions or tokens. Console-style typography keeps headings, labels and
table text readable. **Style** in the
header offers sixteen color collections (including the ten vibrant uploaded
palettes), twelve gradient accents, adjustable pattern intensity, twelve textures plus solid fills, and
three issue-distribution views: Silk mosaic, Crystal treemap and Prism ribbon.
Choices apply immediately and persist on this browser, with no provider calls.
Status colors and chart counts stay consistent. `src/app/reference-theme.css`
is the foundation; `src/app/signature.css` adds the signature treatments and
appearance controls. The earlier vivid navy stylesheet is no longer imported.
Fonts and logos are served locally. See the
[reference mapping and data rules](docs/design-reference.md) and
[font license](src/app/fonts/README.md).

The English dictionary is `src/lib/i18n/en.ts`; it centralizes rendered
strings across the existing pages as well as the new landing, source, theme and
stand-up copy. Conditional messages and provider-supplied content remain English;
finish parameterizing those messages before adding a second locale. No language
selector is advertised.

## Docker and public hosting

The multi-stage image uses Node 22 Alpine and runs Next.js plus its existing
sync worker as the non-root `node` user. Configuration uses `next.config.mjs` so
production startup does not require a TypeScript compiler. Docker is not
required for local development.

Create a dedicated secret on your host (do not commit it):

```sh
mkdir -p secrets
node -e "require('fs').writeFileSync('secrets/folio.key',require('crypto').randomBytes(32).toString('base64'),{mode:0o600})"
# The container's node user must be able to read the mounted secret.
# Set ownership/ACLs for UID 1000, keeping it private to the operator/container.
FOLIO_ORIGIN=https://folio.your-domain.example docker compose up --build -d
```

Compose binds port 3000 to loopback; put an HTTPS reverse proxy on that host in
front of it. Set `FOLIO_ORIGIN` to the exact public origin. The proxy must
**overwrite** `X-Forwarded-For` with the client address; Compose sets
`FOLIO_TRUST_PROXY=1`. Do not expose the application port directly with that flag.
Without a trusted proxy, omit the flag: the per-email limit still applies and
the IP limit becomes one conservative shared bucket. Rate limits are persisted
in SQLite: 12 attempts per normalized email and 40 per client IP per operation
in a 15-minute window. This small-instance setup runs one web process; the
JSON account store is not intended for horizontally scaled writers.

The data volume is `/data`. The key is mounted read-only from a Docker secret
at `/run/secrets/folio_key`; `FOLIO_SECRET_KEY` may instead be injected by the
host's secret manager (32 bytes, base64 or 64 hex characters). Never bake a key
into the image. **Back up the data volume and encryption key separately** and
test restoring them together. Losing the key requires reconnecting all tokens.
On macOS, Jira JSON reads and attachment downloads use a verified HTTPS agent
that combines Node's default roots (including extra configured CAs) with the
system trust store, on Node versions exposing that API. This also works when
Next.js or the worker is launched directly. `npm run dev` and `npm start`
additionally enable Node's system CA flag for both child processes when supported.
Certificate and hostname verification remain enabled; only roots already
trusted by the operator are used. Other deployments keep Node's normal trust settings.
If Jira uses an internal CA or an incomplete server chain, fix the chain or
mount a trusted PEM bundle and set `NODE_EXTRA_CA_CERTS` in both web and worker
processes. Automatic certificate issuer downloads have been removed to keep
outbound requests restricted to the connected services.

`GET /api/health` returns minimal process liveness without credentials or paths.
Folio's account, connection and local-sync mutation endpoints require same-origin
requests and `X-Folio-Action: 1`. Provider ticket modifications are disabled.
The response policy uses fresh CSP script nonces, no-referrer, nosniff, frame
protection, and production HSTS; dynamic chart style attributes are explicitly
allowed. Secure cookies require HTTPS. Do not log connect bodies, tokens or
Authorization headers in application, reverse-proxy or observability tooling.
See [PRIVACY.md](PRIVACY.md) for storage, audit retention and account deletion.

OAuth is optional and is **not implemented or enabled**. No Microsoft or
Atlassian OAuth app registration is needed for the supported PAT flow.

## Verification of the release changes

Run `npx tsc --noEmit -p .`, `npx eslint src`, `npm test`, and `npm run build`.
Library tests use fake transports and temporary stores: discovery states,
continuation pages, cache expiry/isolation, concurrency, source filtering,
remaining-hours revisions, ASOF velocity, stand-up grouping, CSRF, persistent
rate limiting, account deletion and existing encryption behavior. They do not
constitute a WCAG audit. Verify keyboard flows, 375px layouts,
real-provider permissions and your Docker/reverse-proxy setup before opening a
public instance.

The earlier release work passed TypeScript, ESLint, production build
and isolated production HTTP checks (CSP nonces, mutation guards, secure cookies,
login throttling, theme persistence and account deletion). The Docker image was
built and smoke-tested as UID 1000 with ephemeral data and a read-only secret;
its web health check and sync worker heartbeat passed. No real Jira/ADO writes
were submitted during verification. Real-provider behavior, visual interaction
and a formal WCAG audit remain unverified in this environment.

The read-only update passed 96 tests, TypeScript, ESLint and the production
build. Local HTTP checks confirmed all five retired action methods return
`403 READ_ONLY` and both provider icons load. Server-rendered component checks
covered ticket drawers, mixed-source tables, boards, project directories and
full destination URLs. The 11 core text/action/status/source color pairs exceed
4.5:1 contrast; this is not a complete accessibility or browser visual audit.

The Overview reliability update adds tests for cache isolation, concurrent
reads, bounded stale fallback, denial handling, TLS verification and source
health. A live read reproduced the default-launch certificate failure, then
verified both connected providers after the transport fix. No provider writes
were made. Use `FOLIO_DIST_DIR=.next-build-check npm run build` to verify a
production build without replacing the running development server's output.


## Reading the data views

Overview shows loaded personal assignments. Select Open, In progress, Overdue,
Blocked, or a work-list filter to inspect the underlying issues. Search filters
loaded work by issue key, title, project or owner. The header's Connection status
popover shows successful read times and exact failures. Unavailable source counts
show a dash, not a misleading zero. Deadline
buckets use UTC dates and do not overlap; risk counts can overlap. Current open
work is kept separate from known resolutions in the snapshot day plus the prior
13 UTC calendar days. Missing resolution dates are disclosed instead of counted
as recent completions. Source filters include all connected sources;
project rows show personal assignments, not project-wide completion percentages.
Per-source read timestamps, loaded counts and errors remain in Scope and data
quality. No small chart is presented as a historical KPI trend without history.

My work supports grouping by project, assignee, or source/organization. Tables
show attention reasons, project context, owner, priority, due-date age and last
update. Reports separate open-count comparisons from completed totals and dated
activity. Created minus resolved is not labeled backlog growth: reopens,
deletions and scope changes are not represented by that subtraction.
