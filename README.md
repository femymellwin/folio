<div align="center">

# Folio

### Your work, clearly.

One workspace for Jira, Azure DevOps and GitHub work.<br>
Review personal priorities, run a clearer daily scrum, and see the tickets behind the numbers.

[Try the fictional demo](https://femymellwin.github.io/folio/) · [Explore the project](https://github.com/femymellwin/folio) · [Report a problem](https://github.com/femymellwin/folio/issues) · [Contribute](CONTRIBUTING.md) · [Contact](mailto:support@fullecloud.com)

</div>

> **Source available, free for personal and internal organizational use.** See the [Folio Community Use License](LICENSE) for the permitted uses and restrictions. This is not an MIT or OSI open-source release.

Folio brings work from your chosen tools into one place. Start with personal open work, or select a team context to review ownership, blockers and delivery. Use Jira only, Azure DevOps only, GitHub only, or a combination; the navigation and source controls adjust.

## What you can do

| Workflow | What Folio brings together |
| --- | --- |
| Personal focus | Open work, priorities, deadlines and attention signals across enabled sources |
| Daily scrum | People with open-ticket counts, discussion lenses, ticket context and review progress |
| Boards and sprints | Work states, ownership, sprint progress and available capacity information |
| Backlog hierarchy | Epics, stories and tasks, with roll-ups and structural checks where supported |
| Ticket review | Searchable register, matching charts/filters, descriptions and available comments beside the workspace |
| Role views | Contributor, Scrum Master, Product Owner and Engineering Manager perspectives |
| Notifications | Local in-app notices when newly discovered work needs your attention |
| Source control | A source choice that stays selected through navigation; enable just the tools you need |

The current provider integrations are **read-only**. Folio settings, saved views and review marks belong to Folio. Make changes to source tickets in the original provider.

Counts describe the loaded scope. Broader reads and completed history are deliberate actions, and unavailable fields or partial coverage remain visible. The dashboard does not invent missing capacity or historical data.

## Try it with fictional data

The standalone demo is in [`folio-launch/01-public-site/`](folio-launch/01-public-site/). It requires no account, work password or provider token. You can choose roles and sources, filter people, open tickets and explore daily scrum.

Serve that folder with a static web server. For example, if Python 3 is installed:

```bash
python3 -m http.server 3418 --bind 127.0.0.1 --directory folio-launch/01-public-site
```

Open `http://localhost:3418`. Opening `demo.html` directly as a `file://` URL may prevent browser modules from loading.

The HTML feature scenes and 60-second walkthrough are in [`folio-launch/02-product-demo/`](folio-launch/02-product-demo/). All people, organizations, comments, tickets and counts in these examples are fictional. No corporate screenshots are included.

## Run the application locally

You need Node.js **22.13 or newer** and npm. The persistent application uses Node's SQLite support and a background worker; it needs a writable local data directory.

```bash
git clone https://github.com/femymellwin/folio.git
cd folio
npm ci
npm run dev
```

Open `http://localhost:3000`. Use the sample option to explore, or create a Folio account and connect only the tools you are authorized to read. Enter tokens inside your own Folio deployment; never place them in a GitHub issue, pull request or support email.

For a production Node deployment:

```bash
npm run build
npm start
```

The launcher starts the server and sync worker. Use persistent storage and HTTPS for a live deployment. This repository is an early self-hosted release, not a managed service or an independent security certification. Review [self-hosting](docs/self-hosting.md), [privacy](PRIVACY.md) and [security reporting](SECURITY.md) before connecting confidential work data.

**GitHub Pages serves only the fictional static demo.** The connected Next.js application, credential store and background worker run on your own Node host; they cannot run on GitHub Pages.

## Connections

- **Jira:** Jira Cloud and Jira Data Center workflows, subject to the connected user's access. PAT/API-token setup is available; optional Atlassian sign-in requires operator configuration.
- **Azure DevOps:** organizations, projects, work items, iterations and available team capacity. Optional Microsoft sign-in requires operator configuration.
- **GitHub:** GitHub.com organization projects, issues and pull requests, including Enterprise Cloud organizations. Multiple organization connections are supported. Custom GitHub Enterprise Server hosts and Projects classic are not supported. See [GitHub coverage](docs/github-enterprise.md).

Use the minimum required read permissions. Provider access, SSO and organization approvals still apply. Selecting a role in Folio does not grant extra access at a provider.

## Develop and contribute

```bash
npm run lint
npm test
npx tsc --noEmit
npm run build
```

To rebuild the interactive static site from the committed fictional fixtures and local styles:

```bash
npm run build:launch
```

To regenerate the HTML scenes and their styles first, build with `FOLIO_DIST_DIR=.next-build-check`, then run the scene exporters documented in [demo publishing](docs/demo-publishing.md).

Bug reports, documentation, accessibility reviews, translations, synthetic tests and focused fixes are welcome under the [contribution policy](CONTRIBUTING.md). Start with [CONTRIBUTING.md](CONTRIBUTING.md) and [the roadmap](ROADMAP.md). Please discuss large changes before implementing them.

## Ownership and license

Created and maintained by [femymellwin](https://github.com/femymellwin).

Folio is **free for personal and internal organizational use** under the [Folio Community Use License](LICENSE). Resale, charging for the software and public hosted derivatives require separate written permission. Source forks and shared changes must preserve the license and notices. No OSI open-source license is implied.

Copyright in original work stays with its rights holder. Contributors keep copyright in their contributions unless a separate assignment is explicitly agreed. Repository ownership and merge control are separate from owning every contributed line. See [governance](GOVERNANCE.md).

Folio is independent software, not affiliated with or endorsed by Atlassian, Microsoft or GitHub. Vendor names and marks identify their tools. Third-party licenses and attribution remain in force; see [acknowledgements](ACKNOWLEDGEMENTS.md).

Questions or private security reports: **support@fullecloud.com**.
