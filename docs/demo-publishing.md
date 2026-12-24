# Fictional demo and GitHub Pages

The intended Pages source is `folio-launch/01-public-site/`. It contains plain HTML, CSS, browser JavaScript, local fonts and fictional fixtures compiled into the demo. It makes no provider requests and does not provision a live account.

The connected application requires Node.js, persistent storage and a background worker. GitHub Pages cannot run it.

## Rebuild the static site

```bash
npm ci
npm run build:launch
```

The generator reads the committed fictional fixture and exported styles. To refresh the feature-scene styles from a production application build first:

```bash
FOLIO_DIST_DIR=.next-build-check npm run build
node scripts/create-promo-pack.cjs
node scripts/create-promo-player.cjs
npm run build:launch
```

The build configuration in `launch/site-config.json` specifies the intended public origin and `/folio/` project path. Canonical URLs, sitemap paths and the 404 page must use that project path. Other deployments can override the origin and base path with the documented build flags.

## Publish the fictional demo

The `pages.yml` workflow uploads only `folio-launch/01-public-site/` to GitHub Pages. It does not upload local account data, source files, owner review records or outreach drafts. In repository Settings → Pages, use GitHub Actions as the publishing source. The repository owner/admin manages this setting; the initial release terms have been approved.

The site address is `https://femymellwin.github.io/folio/`. Verify a successful Pages deployment and an HTTP response after each publication.

GitHub Pages does not apply a Cloudflare/Netlify-style `_headers` file. The demo also includes a Content Security Policy in HTML; other response headers require a hosting platform that supports configuring them. There are no third-party analytics scripts in this demo.

All demo names, tickets, organizations and comments are fictional. The feature presentation remains HTML only; no screenshots, voice, music or video file are included.

See [GitHub's site-creation guide](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) and [Pages usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).
