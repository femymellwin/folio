<div align="center">

# Folio

### Your work, clearly.

One workspace for Jira, Azure DevOps and GitHub work.<br>
Find your priorities, run a clearer daily scrum, and see the tickets behind the numbers.

[Try the fictional demo](https://femymellwin.github.io/folio/) · [View source](https://github.com/femymellwin/folio) · [Report a problem](https://github.com/femymellwin/folio/issues) · [Contribute](CONTRIBUTING.md) · [Contact](mailto:support@fullecloud.com)

</div>

> **Source available, free for personal and internal organizational use.** Folio uses the [Folio Community Use License](LICENSE). It is not an MIT or OSI open-source release. See the license for permitted uses, restrictions and commercial permissions.

Folio brings work from the tools you already use into a shared view. Use Jira only, Azure DevOps only, GitHub only, or a combination. Start with your own open work, then choose a team context to review ownership, blockers, delivery and follow-up.

Folio is a self-hosted application: the connected workspace runs on your Node.js host with persistent storage. The public GitHub Pages site is a separate demonstration with fictional data.

## Contents

- [What Folio does](#what-folio-does)
- [Screenshots with fictional data](#screenshots-with-fictional-data)
- [Choose how to explore](#choose-how-to-explore)
- [Quick start](#quick-start)
- [Your first connected workspace](#your-first-connected-workspace)
- [Supported sources and coverage](#supported-sources-and-coverage)
- [Daily workflows](#daily-workflows)
- [Appearance and color](#appearance-and-color)
- [Live reads, sync and history](#live-reads-sync-and-history)
- [Configuration](#configuration)
- [Production hosting](#production-hosting)
- [Storage, credentials and backups](#storage-credentials-and-backups)
- [Troubleshooting](#troubleshooting)
- [Development and validation](#development-and-validation)
- [Repository map](#repository-map)
- [Documentation and support](#documentation-and-support)
- [Ownership and license](#ownership-and-license)

## What Folio does

| Area | What you can do |
| --- | --- |
| Personal focus | Review open work, priorities, deadlines and attention signals from enabled sources. |
| Daily scrum | Review people, open-ticket counts, discussion lenses, ticket context and local review progress. |
| Boards and sprints | Inspect work states, ownership, sprint progress and available capacity information. |
| Backlog hierarchy | Explore epics, features, stories and tasks where the provider exposes those relationships. |
| Ticket register | Search and filter loaded work, follow the records behind charts, and inspect descriptions and available comments. |
| Role views | Choose Contributor, Scrum Master, Product Owner or Engineering Manager perspectives. |
| Notifications | See local in-app notices when newly discovered work needs attention. |
| Reporting | Explore synced Jira data and observed snapshots, or deliberately request live reads. |
| Source selection | Keep a source choice across navigation; configure only the tools you use. |
| Appearance | Choose color collections, gradient accents, textures and overview distribution styles. |

**Provider integrations are read-only.** Folio does not create, assign, edit, comment on or transition source tickets. Open the original provider to make changes. Connection settings, saved views, review marks and synced copies are Folio's own data.

Counts describe the loaded scope. A role choice changes the workspace perspective; it does not grant provider permissions. Missing capacity, unavailable fields, restricted records and incomplete history remain visible as limitations rather than invented values.

## Screenshots with fictional data

These screenshots show Folio UI components rendered with the committed fictional demo fixtures and the current color refresh. Every person, organization, ticket and count is illustrative. No connected account, provider cache or private work data was used.

### Personal overview

Review open work, attention signals, deadlines and the tickets behind each chart.

![Folio overview with fictional open-work totals, status distribution and attention charts](docs/screenshots/overview.png)

### Daily scrum

Review people and their open tickets, focus the discussion, and track the current review session.

![Folio daily scrum with fictional Team Horizon people, discussion lenses and open tickets](docs/screenshots/daily-scrum.png)

### Work board

Explore the same fictional sprint work by workflow state, with visible ownership and blockers.

![Folio work board populated with fictional tasks and workflow states](docs/screenshots/work-board.png)

### Ticket details

Read a ticket beside its workspace without losing the surrounding context.

![Folio ticket reader showing fictional ORBIT-101 and its description, priority and ownership](docs/screenshots/ticket-details.png)

These are static product scenes, not evidence of a live provider connection. See [screenshot provenance and regeneration](docs/screenshots/README.md).

## Choose how to explore

| Option | Account or token needed? | Runtime | Best for |
| --- | --- | --- | --- |
| [Public fictional demo](https://femymellwin.github.io/folio/) | No | Browser | Exploring roles, sources, people filters and daily scrum. |
| Local fictional site | No | Any local static HTTP server | Reviewing the public experience without connecting work accounts. |
| Local connected application | Folio account; provider connection for real work | Node.js, npm and writable storage | Your own work and development. |
| Self-hosted connected application | Folio accounts and authorized provider connections | Persistent Node host or Docker, plus HTTPS for public access | Internal organizational use. |

The public demo uses fictional people, organizations, tickets, comments and counts. It makes no provider requests and does not provision a connected account.

To serve the same static site locally:

```bash
python3 -m http.server 3418 --bind 127.0.0.1 --directory folio-launch/01-public-site
```

Open `http://127.0.0.1:3418`. Use an HTTP server: opening `demo.html` through a `file://` URL can prevent browser modules from loading.

The separate [product demonstration](folio-launch/02-product-demo/) contains HTML feature scenes and a 60-second HTML walkthrough. These are presentation assets with fictional data, separate from the connected application.

## Quick start

### Requirements

- **Node.js 22.13 or newer** and npm. Node 22 is the version configured in CI and the Docker image.
- A writable local filesystem for Folio's account and sync stores.
- Network access to install dependencies and, when connected, to the chosen providers.
- Python 3 only if you want the optional static-server command above.

Persistent sync uses Node's built-in SQLite support, which is experimental in Node 22. Docker is optional for development.

### Install and start

```bash
git clone https://github.com/femymellwin/folio.git
cd folio
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open **http://127.0.0.1:3000**. The hostname argument keeps this development server on your own computer.

The launcher starts both Next.js and the background sync worker. Keep that process running while using the connected application. Stop it with `Ctrl+C` in its terminal.

To use another port:

```bash
npm run dev -- --hostname 127.0.0.1 --port 3001
```

Open `http://127.0.0.1:3001`. If you configure an explicit origin or OAuth callback, use that same address and port consistently.

## Your first connected workspace

1. Open the application. Use the sample option to explore, or create a Folio account.
2. Open **Settings → Connections** and connect a provider you are authorized to read.
3. Select which sources are enabled for the workspace. You can enable one provider without configuring the others.
4. Choose your role and available personal or team context.
5. Start with Overview or My work. Narrow by source, person or the available filters before requesting a broader read.
6. Open a ticket to inspect its loaded details. Follow its source link when you need to change it.
7. For persistent Jira reporting, review **Sync & history** and explicitly start a sync.

Your Folio sign-in and provider connections are separate. A Folio account does not confer access to a Jira project, Azure DevOps organization or GitHub organization.

Enter provider tokens only inside your own deployment. Never include tokens, account-store files, private ticket exports or work credentials in issues, pull requests, screenshots or support emails.

## Supported sources and coverage

| Source | Supported connection and work | Boundaries |
| --- | --- | --- |
| Jira | Cloud and Data Center; API token/PAT setup, with optional configured Atlassian OAuth for Cloud. Personal work, projects, boards, sprint and backlog exploration, and persistent sync/reporting. | Returned records depend on the connected user's permissions. Live page reads and a completed sync are different scopes. Data Center and Cloud can expose different detail coverage. |
| Azure DevOps | Organizations, projects, work items, teams, iterations, backlog relationships and available sprint capacity. PAT setup or optional configured Microsoft sign-in. | Capacity and hierarchy depend on what the selected organization, project and team expose. Missing capacity is not fabricated. |
| GitHub | GitHub.com organizations, issues, pull requests and Projects, including Enterprise Cloud organizations. Multiple organization connections are supported. | Custom GitHub Enterprise Server hosts and Projects classic are not supported. Some project metadata can be restricted or unavailable. |

Provider SSO policies, organization approvals and the connected user's permissions still apply. Use the minimum permissions required for your chosen reads. See [GitHub coverage and token setup](docs/github-enterprise.md) and [Jira/ADO setup details](docs/self-hosting.md).

### GitHub reads are deliberately bounded

Organization issues initially request open work and stop after 100 items per selected organization. Project inspection initially stops after 50 items, with completed and archived rows hidden. Use the available next-page and load-all actions to request more.

Selecting Closed or All explicitly requests that state. Project APIs may return completed items in a requested batch, but the interface keeps them hidden unless Include completed is selected. Restricted items, unavailable metadata and interrupted reads are disclosed. A partial or failed read is not presented as complete coverage.

### Optional work-account sign-in

Microsoft and Atlassian sign-in buttons appear only when the operator configures the corresponding OAuth application. Redirect URLs, permissions and organization consent must match that deployment. Jira Data Center continues to use PAT authentication.

See the [operator guide](docs/self-hosting.md) for the current callback routes and setup steps. Do not put OAuth client secrets in browser code or commit filled configuration files.

## Daily workflows

### Personal focus

Start with your own open work and use the available lenses to identify attention items, deadlines, active work and blockers. Inspect the contributing tickets before treating a total as an action list. Enabled sources and the selected context determine the scope.

### Team scrum

Choose the team context and review people alongside their loaded work. Use discussion lenses to focus the conversation, open the ticket reader for descriptions and available comments, and keep local review marks as the discussion progresses. Source-ticket updates still happen in the original provider.

### Delivery and backlog review

Use the provider's board, sprint and hierarchy views to understand ownership and structure. Review capacity only when the source supplies it. Broader reads and completed history are deliberate actions; an initial view is not a claim to contain every accessible record.

### Reporting

Choose synced Jira data when you need aggregation over a completed collection, or live query mode for scoped exploration. Charts and filters should be interpreted against the displayed scope and coverage. Observed snapshots begin when Folio collects them; they do not reconstruct earlier backlog totals.

## Appearance and color

Open **Style** in the workspace header to choose a color collection, gradient accent, surface texture and overview distribution style. Appearance is stored in the current browser. If browser storage is unavailable, it applies for that session.

Navigation, page headings, summary cards, contextual panels and selected controls use coordinated colors. Decorative surfaces follow the selected collection. Work-summary and status colors retain their roles so a style change does not turn a blocker into a successful state.

The color refresh adds a lightly tinted sidebar, a clearer selected navigation item, colored summary-card borders and values, soft page-heading bands, and distinct panel headers. Layouts retain the existing responsive behavior. Color supplements labels and counts rather than replacing them.

## Live reads, sync and history

The persistent background collector documented here is Jira's sync workflow. Other providers' loaded-page behavior should not be assumed to have the same collection or retention model.

In **Sync & history**, choose **Sync all issues** to begin. Once enabled, completed Jira collections are followed by background sweeps every 15 minutes. Pause/resume preserves checkpoints.

- The launcher starts a worker separately from the web server. Closing a browser does not cancel a running sync.
- Stopping the launcher also stops its worker. Durable work resumes after restart when the outstanding lease expires, up to three minutes later.
- Web hot reload does not restart worker source; restart the launcher after editing worker code.
- Collection follows issue pagination and attempts available history, worklog and comment pages.
- A new generation publishes only after issue pagination and detail attempts finish. The previous published dataset stays available during collection.
- Unsupported or inaccessible detail endpoints retain incomplete-coverage information rather than reporting a false zero.
- A sweep takes time and is not a provider point-in-time transaction. Work can change while it is being read.
- Cache and history scopes include account and connection identity. Changed credentials do not silently reuse another permission scope.

For collection behavior, rate-limit handling, history calculations and audit tooling, see [self-hosting and sync details](docs/self-hosting.md).

## Configuration

Start by reading [`.env.example`](.env.example). Configure shared variables through your shell, service manager or container environment so **both the web server and worker receive them**. Next.js loading a web-only environment file is not sufficient to configure the separate worker.

| Variable | Purpose | Default or usage |
| --- | --- | --- |
| `FOLIO_DATA_DIR` | Persistent accounts, sync and security data directory. | `data/` in the working directory. |
| `FOLIO_KEY_FILE` | File containing the persistent credential-encryption key. | `~/.folio/secret.key`; keep outside the data directory. |
| `FOLIO_SECRET_KEY` | Inject the encryption key directly instead of using a file. | Optional; 32 bytes encoded as base64 or 64 hexadecimal characters. Takes precedence over the key file. |
| `FOLIO_ORIGIN` | Exact trusted public origin used to validate application mutations. | Set explicitly for public hosting, including scheme and any non-default port. |
| `FOLIO_TRUST_PROXY` | Trust the reverse proxy's client-address header. | Set to `1` only behind a proxy that overwrites `X-Forwarded-For`. |
| `FOLIO_PUBLIC_URL` | Base URL for OAuth callbacks. | Optional; set to the externally visible URL when required behind a proxy. |
| `FOLIO_MS_CLIENT_ID` / `FOLIO_MS_CLIENT_SECRET` | Optional Microsoft OAuth application credentials. | Operator configuration; store secrets privately. |
| `FOLIO_MS_TENANT` | Microsoft tenant selection. | Defaults to `organizations`; can be set to the intended tenant. |
| `FOLIO_ATLASSIAN_CLIENT_ID` / `FOLIO_ATLASSIAN_CLIENT_SECRET` | Optional Atlassian OAuth application credentials. | Operator configuration; store secrets privately. |
| `FOLIO_DIST_DIR` | Alternative Next.js build output directory. | Defaults to `.next`; useful for a build check while development is running. |
| `NEXT_TELEMETRY_DISABLED` | Next.js telemetry preference. | Set to `1` in the example configuration and container setup. |

For example, to choose explicit local storage locations for both child processes:

```bash
export FOLIO_DATA_DIR="$PWD/data"
export FOLIO_KEY_FILE="$PWD/secrets/folio.key"
npm run dev -- --hostname 127.0.0.1
```

Folio creates a key file when needed if a key is not injected. Keep that key stable across restarts and upgrades. `data/`, `secrets/` and filled environment files are excluded from Git.

## Production hosting

### Node host

```bash
npm ci
npm run build
npm start -- --hostname 127.0.0.1
```

Put a configured HTTPS reverse proxy in front of the application for public access. Set the exact `FOLIO_ORIGIN`, provide persistent writable storage, and supervise the launcher so both the web process and sync worker restart together.

If you supervise the processes separately, keep `npm run sync-worker` running with the same storage and encryption-key configuration as the web process.

This application needs a persistent Node host and filesystem. GitHub Pages cannot run the connected workspace, credential store or sync worker. A request-only serverless deployment does not provide the long-running worker documented here.

### Docker Compose

The repository includes a multi-stage [Dockerfile](Dockerfile) and [Compose configuration](docker-compose.yml). The image runs as the non-root `node` user, stores application data in a named volume, and mounts a separate encryption-key secret.

Create the host key once; this example refuses to overwrite an existing key:

```bash
mkdir -p secrets
node -e "require('fs').writeFileSync('secrets/folio.key',require('crypto').randomBytes(32).toString('base64'),{mode:0o600,flag:'wx'})"
```

Ensure the container's UID 1000 can read the secret while keeping access private. Then set your real public origin when starting the service:

```bash
FOLIO_ORIGIN=https://folio.example.com docker compose up --build -d
docker compose ps
```

Compose binds the application to `127.0.0.1:3000`. Configure an HTTPS reverse proxy on that host before using it publicly. Compose sets `FOLIO_TRUST_PROXY=1`, so that proxy must overwrite `X-Forwarded-For` and the application port must remain private.

The default `https://folio.example.com` value is a placeholder, not a configured service. Full operator guidance is in [self-hosting](docs/self-hosting.md#docker-and-public-hosting).

### Health and deployment scope

`GET /api/health` returns minimal process liveness:

```json
{"status":"ok","service":"folio"}
```

A successful response does not verify provider connectivity, current sync coverage or worker health. Check those separately in the application and process logs.

## Storage, credentials and backups

| Location | Contents |
| --- | --- |
| `data/folio.json` | Folio accounts and encrypted provider credentials. |
| `data/sync.sqlite` | Persistent Jira sync data, checkpoints, snapshots and local receipts. SQLite may also have WAL sidecar files while running. |
| `data/security.sqlite` | Persistent rate-limit and security-event storage. |
| `~/.folio/secret.key`, configured key file, or injected secret | Credential-encryption key. Required to read stored provider tokens. |
| Browser storage | Appearance and selected browser-level preferences. |

`FOLIO_DATA_DIR` relocates the application data directory. The default encryption-key file is deliberately outside it.

Back up the data directory and encryption key as separate protected artifacts. For a straightforward consistent filesystem copy, stop both web and worker first, copy the complete data directory, and preserve the matching key through your secret-management process. Restart afterward and rehearse restoration in a separate environment.

Losing the key requires users to reconnect their provider credentials. Do not replace it as a routine upgrade step. Do not share a SQLite file across hosts on a network filesystem; the JSON account store is also not designed for horizontally scaled writers.

Stored provider credentials use authenticated encryption and are not returned to the browser. Session identifiers are stored as hashes. These implementation measures do not amount to an independent security certification. Read [privacy](PRIVACY.md), [security reporting](SECURITY.md) and the hosting guide before connecting confidential work.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| SQLite import fails or the app exits immediately | Run `node --version`; use Node 22.13 or newer. Reinstall with `npm ci` after selecting the intended Node version. |
| Port 3000 is already occupied | Stop the process you own or choose another port using the launcher argument above. |
| Sync does not progress after the browser is closed | Confirm the launcher and its worker are still running. Browser closure alone does not cancel sync. Check whether the job is paused and whether a previous lease needs to expire. |
| An OAuth button is missing | Verify the corresponding client ID and secret are configured for the server, then restart it. |
| OAuth redirects to the wrong address | Check registered callbacks, the public address and `FOLIO_PUBLIC_URL`; use one consistent scheme, hostname and port. |
| A write to Folio settings is rejected behind a proxy | Check `FOLIO_ORIGIN` against the browser's exact origin and review the proxy configuration. |
| A chart count is smaller than expected | Check selected source/context, loaded scope, filters, completed/archived visibility and whether more pages must be requested. |
| GitHub projects or fields are unavailable | Check token permissions, organization/SSO approval, restricted metadata and the supported-host boundary. See the GitHub guide. |
| Provider reads fail on a managed network | Check trusted enterprise CA configuration and network access. The launcher enables macOS system-CA support when available; keep TLS verification enabled. |
| Style changes disappear in another browser | Appearance is stored in the current browser, not as a shared organization setting. |
| Saved connections fail after a restore | Check that web and worker use the original matching encryption key and the intended data directory. |

When reporting a problem, include the relevant page, provider type, expected versus actual behavior and a redacted error message. Use fictional examples where possible. Never attach your account store, encryption key or provider token.

## Development and validation

### Application checks

```bash
npm run lint
npm test
npx tsc --noEmit
npm run build
```

Tests use synthetic fixtures, mocked provider responses and local test stores. The normal test suite is separate from a real-provider coverage audit. `npm run audit:jira` intentionally reads a connected Jira account and writes a local completed collection and audit evidence; review the [audit documentation](docs/self-hosting.md#live-coverage-audit) before running it.

To build without replacing the running development output:

```bash
FOLIO_DIST_DIR=.next-build-check npm run build
```

### Fictional site and presentation assets

```bash
npm run build:launch
```

This rebuilds the standalone fictional site from its committed fixtures and local style assets. The connected application's appearance and the exported static site are separate outputs; changing an application stylesheet does not automatically regenerate presentation scenes.

To refresh the feature scenes and their styles before rebuilding the site:

```bash
FOLIO_DIST_DIR=.next-build-check npm run build
node scripts/create-promo-pack.cjs
node scripts/create-promo-player.cjs
npm run build:launch
```

See [demo publishing](docs/demo-publishing.md) for origin/base-path configuration and the GitHub Pages workflow. The Pages workflow publishes only `folio-launch/01-public-site/`; it does not publish the connected application's data directory or worker.

### Contribution process

Read [CONTRIBUTING.md](CONTRIBUTING.md), [the roadmap](ROADMAP.md) and [the code of conduct](CODE_OF_CONDUCT.md). Bug reports, documentation improvements, accessibility reviews, translations and focused synthetic tests are welcome. Discuss large changes before implementing them.

Keep source examples fictional. Preserve license and attribution notices. Never commit provider responses containing private work data, runtime stores, tokens or generated secrets.

## Repository map

```text
src/app/                 Next.js routes, API handlers and application styles
src/components/          Workspace, source, ticket-reader and settings components
src/lib/                 Provider clients, storage, sync, security and test code
src/types/               Additional TypeScript declarations
public/                  Assets served by the connected application
scripts/                 Server launcher, sync worker, audits and static-site builders
docs/                    Self-hosting, provider coverage and publishing guides
launch/                  Fictional fixture and site-generation configuration
folio-launch/
  01-public-site/        Standalone fictional website and interactive demo
  02-product-demo/       HTML feature scenes and walkthrough
.github/                 CI, GitHub Pages and contribution templates
Dockerfile               Production application image
docker-compose.yml       Local-bound service, persistent volume and key secret
.env.example             Configuration names without real credentials
```

`data/`, `secrets/`, `node_modules/`, `.next*`, private launch working folders and local artifacts are excluded from source control. The local development directory may still be named `jira-dash`; the repository and application are Folio.

## Documentation and support

| Document | Use it for |
| --- | --- |
| [Self-hosting](docs/self-hosting.md) | Provider setup, OAuth, persistent sync, reporting, Docker and operator details. |
| [GitHub coverage](docs/github-enterprise.md) | Supported hosts, organizations, token permissions, project/issue loading and read limits. |
| [Demo publishing](docs/demo-publishing.md) | Rebuilding and publishing the fictional static site. |
| [Roadmap](ROADMAP.md) | Planned work and project direction. |
| [Privacy](PRIVACY.md) | Data handled by the application and deployment responsibilities. |
| [Security](SECURITY.md) | Private vulnerability reporting. |
| [Governance](GOVERNANCE.md) | Ownership, maintainership and contribution decisions. |
| [Acknowledgements](ACKNOWLEDGEMENTS.md) | Third-party packages, fonts and provider marks. |

For reproducible bugs and feature requests, use [GitHub Issues](https://github.com/femymellwin/folio/issues). For private security reports, follow [SECURITY.md](SECURITY.md). General contact: **support@fullecloud.com**.

## Ownership and license

Created and maintained by [femymellwin](https://github.com/femymellwin).

Folio is **free for personal and internal organizational use** under the [Folio Community Use License](LICENSE). Resale, charging for the software and public hosted derivatives require separate written permission. Source forks and shared changes must preserve the license and notices. No OSI open-source license is implied.

Copyright in original work stays with its rights holder. Contributors keep copyright in their contributions unless a separate assignment is explicitly agreed. Repository ownership and merge control are separate from owning every contributed line. See [governance](GOVERNANCE.md).

Folio is independent software, not affiliated with or endorsed by Atlassian, Microsoft or GitHub. Vendor names and marks identify their tools. Third-party licenses and attribution remain in force; see [acknowledgements](ACKNOWLEDGEMENTS.md).
