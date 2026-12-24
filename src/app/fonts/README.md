# Local UI fonts

Folio uses **Roboto**, a fallback in the AWS Cloudscape One Theme font stack,
for the readable console typography requested in the AWS screenshot. The stack
prefers Ember Modern Text UI / Amazon Ember when already installed. Proprietary
Amazon fonts are not distributed with Folio. The unmodified variable Latin font
is bundled locally, so loading Folio does not send a font request to Google.

- [Roboto source](https://github.com/google/fonts/tree/main/ofl/roboto)
- [Roboto SIL Open Font License 1.1](./OFL-Roboto.txt)
- [Cloudscape typography](https://cloudscape.design/foundation/visual-foundation/typography/)

Open Sans from the earlier Jira design lab is retained as a reference asset:

- [Google Fonts source](https://github.com/google/fonts/tree/main/ofl/opensans)
- [SIL Open Font License 1.1](./OFL.txt)

Fonts downloaded from the Google Fonts CSS API on 2026-12-22. The UI font is loaded
through `next/font/local`, with preload, a metrics-adjusted Arial fallback and
`display: optional` to avoid a late font swap shifting the page.
