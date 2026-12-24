# Folio privacy

Folio is independent software, not affiliated with Atlassian, Microsoft or GitHub.
This document describes the application. The operator of a public instance must
publish their identity, contact details, hosting region and retention policy.

## Where information goes

Accounts, password hashes, encrypted connection tokens, Jira snapshots and audit
records stay on the server running Folio. Browsers receive work items needed to
render the workspace, never the saved connection tokens. Jira personal work is
cached in server memory for one minute per account and connection fingerprint;
ADO personal work is cached for two minutes per account and org. Temporary
provider failures may return the last successful view for up to 15 minutes,
clearly labeled with its original time and the read error. Authentication or
permission failures discard that cached view. Replacing or disconnecting a
token, or deleting the account, clears its corresponding cache.
The server connects to `dev.azure.com`, `app.vssps.visualstudio.com`, and the
Jira site supplied by the user. It does not follow third-party certificate
issuer download links. Normal browser navigation to provider help or work-item
pages is an explicit user action. No analytics or advertising service is added.
Docker disables Next.js telemetry; other deployments can set
`NEXT_TELEMETRY_DISABLED=1`.

## Credentials and permissions

Connection tokens are encrypted with AES-256-GCM and bound to the account.
The key is read from `FOLIO_SECRET_KEY`, or `FOLIO_KEY_FILE` (default:
`~/.folio/secret.key`). Docker reads `/run/secrets/folio_key`, mounted read-only.
Keep the key outside the data volume and back it up separately. Passwords use
salted scrypt hashes; only hashes of bearer session IDs are stored. Session cookies are
httpOnly, SameSite=Lax and Secure in production. The separate `folio_source`
cookie is readable by the interface and remembers only the selected provider
for one year; it contains no credentials or work items. HTTPS is required in production.

Jira, Azure DevOps and GitHub Enterprise Cloud access is read-only. Folio cannot create issues, add
comments, assign work, change statuses, or modify provider data. The server
rejects provider write operations, including requests to the retired Jira
action endpoint. Azure DevOps POST requests only execute WIQL read queries and
batch retrievals. Use read-only token permissions. Full destination links let
you open the original ticket or resource in its provider application.
GitHub tokens are encrypted in the same account credential store and sent only
to api.github.com. Each GitHub organization can use its own encrypted token. GitHub uses fixed GET
reads and two fixed GraphQL queries; no
mutations are permitted. Its caches follow the same account isolation, temporary
fallback and permission-denial rules and clear when a connection is removed.
GitHub logos are bundled locally; descriptions are displayed without executing
upstream HTML. See [GitHub data coverage](docs/github-enterprise.md).

Folio never asks for your Microsoft, Jira or GitHub password. Revoke connection tokens
at the provider whenever you wish; disconnect removes the encrypted token.

## Stored records and deletion

`folio.json` contains accounts, encrypted credentials and sessions.
`sync.sqlite` contains synced Jira content, historical snapshots, jobs and any
historical Jira action receipts from older versions. `security.sqlite` contains rate-limit counters keyed by hashes
and connection audit events with a hashed account ID, provider, time and event.
Audit events contain no tokens, request bodies, emails or authorization headers;
they expire after 90 days, cleaned up on the next event. Expired rate-limit
counters are removed on the next limited request.

Connections → Delete account requires the current password. It removes account
credentials, sessions, preferences, cached personal work and owned synced
Jira data. An active sync lease must finish first. It never deletes work at the
provider. Your operator's backups and any manually exported audit reports have
their own retention policy; account deletion does not rewrite backups. SQLite
may retain deleted pages until maintenance; restrict and encrypt the host disk
and backups. Browser-saved issue keys, queries, ADO selections and appearance
choices (color collection, texture and chart style) can be cleared in browser
site data. Appearance controls only change the local display; they do not send
data to Jira, Azure DevOps or another service. Disconnecting a source does not erase
previously synced Jira snapshots; deleting the account removes owned snapshots.

## Operator responsibilities

Use TLS, protect the data directory and key, restrict outbound access, and never
log request bodies or authorization headers at the reverse proxy. Make backups
private. This repository does not provide managed hosting, email verification,
password recovery, or an independent compliance certification. Optional Microsoft and Atlassian OAuth sign-in is available when the operator configures the corresponding application credentials. PAT/API-token connections are also supported.

## Personal-first reads and local notifications

The default dashboard reads open work assigned to, reported by or watched by
the signed-in provider user. Organization-wide libraries and completed history
are requested explicitly. Visible dashboards check personal work about every
two minutes; hidden or offline pages do not poll. Provider write guards remain
in force.

In-app notification history is stored in this browser's local storage, scoped
to the account and Jira site. It contains up to 40 grouped notices with small
ticket references and source links, plus bounded seen-item IDs for deduplication.
It contains no provider tokens or full descriptions. Mark read, clear history
and mute popups are available in the notification center. No operating-system
notification permission or third-party push service is used.
