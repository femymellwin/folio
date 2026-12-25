# Folio README screenshots

The four PNG files are browser captures of the committed HTML product scenes in
`folio-launch/02-product-demo/screens/`, rendered at 1440 × 1000 with the current
`src/app/color-lift.css` layered over the exported UI styles.

All names, organizations, tickets, comments, dates and counts come from the
fictional fixtures used by `scripts/create-promo-pack.cjs`. No connected Folio
account, runtime store, credential, private ticket response or personal browser
profile is used. These illustrate the product; they do not demonstrate live
provider connectivity or replace browser acceptance tests of the connected app.

| Image | Scene |
| --- | --- |
| `overview.png` | `01-overview.html` |
| `daily-scrum.png` | `02-daily-scrum.html` |
| `work-board.png` | `03-work-board.html` |
| `ticket-details.png` | `06-issue-detail.html` |

## Regenerate

```bash
npm ci
npx playwright install chromium
npm run screenshots:readme
```

Alternatively, use an installed Google Chrome rather than downloading Chromium:

```bash
PLAYWRIGHT_CHANNEL=chrome npm run screenshots:readme
```

The capture script serves only the fictional scene directory over a temporary
loopback HTTP server, creates a fresh browser context, blocks external requests,
waits for fonts and the scene-ready marker, and closes the browser/server after
capture. It never visits the connected application or loads its cookies.

The screenshots retain the repository's applicable font/provider-mark notices
and are distributed under the project's existing license and attribution terms.
The source scenes are static exports: regenerate them separately if their fixture
or component content changes. See `docs/demo-publishing.md` for that workflow.
