# GitHub Enterprise Cloud

Folio reads organization projects on **github.com**, including organizations
within GitHub Enterprise Cloud. In **Connections → GitHub Enterprise**, enter a
personal access token and choose **Discover organizations**. Review the discovered
organizations before saving. You can also enter comma-separated organization
names or project links, such as `https://github.com/orgs/example-org/projects/4`.
Some fine-grained tokens return no organization memberships, so discovery also
checks repository owners and supports explicit names.

**Add connection** accepts another token without replacing other organizations.
**Discover more** reuses a saved organization's token on the server. Each
organization has its own Update token and Disconnect controls. Tokens are never
returned to the browser. GitHub can be the first or only connected source.

For a fine-grained token, choose the organization as resource owner and grant
**Projects: read** at organization level and **Issues: read** / **Pull requests:
read** for the repositories you need. Organization approval or SSO authorization
may be required. Folio verifies the signed-in user and organization project access
before saving credentials in the encrypted account store.

## Personal and organization work

Overview is personal and open-only, including GitHub assignments, reported work
and subscriptions. No organization issue feed is started from Overview or My
work. The Completed collection fetches recent closed assignments only when
selected. Zero personal assignments does not mean an organization has no issues.
**Organization issues** collects all readable issues and pull requests across
organizations and pages, with state, repository, type and text filters. REST issue
state is shown as Open or Closed; Folio does not invent project workflow status.

**Projects & boards** lists open and closed projects with item counts where GitHub
provides them. The most populated open project is selected initially; a manual
selection is remembered in this browser. Project identifiers include the
organization to distinguish identically numbered projects. Issues and project
items load one requested batch at a time. Organization issues default to open
state and stop after 100 items per selected organization; project inspection
stops after 50 items, with completed and archived rows hidden. Load next and
load-all controls make broader reads explicit. Selecting Closed or All states
requests that state from GitHub. Project item APIs can include completed content
in a requested batch; it remains hidden unless Include completed is selected.
Loaded rows are usable during explicitly requested larger reads and feed
workspace search. Missing GraphQL
metadata is recovered through REST where possible; unavailable counts and
metadata are disclosed. Project and issue reads isolate organization failures.

Each board can progressively read all requested item pages, including issues, pull requests and drafts,
with real Status, Priority, type, date, estimate, iteration and sub-issue summary
values. Archived items are optional. Restricted items are counted separately.
The details show full loaded descriptions and project fields. All work has a
safe source link; drafts link to their project. The global source stays selected
through navigation and reload until the dropdown is explicitly changed.

## Read boundaries

Only fixed GET endpoints and two exact GraphQL read queries are permitted.
Provider writes are rejected. Pagination accepts GitHub's numeric organization
issue URL, refuses loops and foreign destinations, and checks project totals.
Page-limit and inconsistent-count failures never become successful partial reads.
Read coverage, restricted metadata and field limits are shown in the interface.

Temporary connection resets, broken pipes, DNS lookup delays and timeouts get
one automatic retry using a fresh verified HTTPS connection. Interrupted response
bodies are retried as complete reads. Authentication, permissions, rate limits
and certificate failures are reported immediately. Network messages include a
safe error code instead of raw request details. In Discover more, leave the new
token field blank to reuse the selected organization's saved token.

Caches are isolated by account, organization and credential, with a bounded
15-minute temporary-error fallback. Authentication and permission denials clear
the fallback. Updating or disconnecting a connection clears its caches.

Custom GitHub Enterprise Server hosts and Projects (classic) are not supported.
Validation includes synthetic pagination, credential isolation and discovery
tests, using synthetic provider responses; no real saved connection is included in this repository.
No GitHub projects or issues are created or modified.

API references: [Projects](https://docs.github.com/en/rest/projects/projects),
[project fields](https://docs.github.com/en/graphql/reference/projects),
[organization issues](https://docs.github.com/en/rest/issues/issues#list-organization-issues),
[organization discovery](https://docs.github.com/en/rest/orgs/orgs#list-organizations-for-the-authenticated-user),
and [token permissions](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens).
