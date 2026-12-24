# Contributing to Folio

Thank you for helping make daily work easier to review. Useful contributions include clear bug reports, documentation, accessibility checks, translations, synthetic test cases and focused code improvements.

Folio uses the restricted [Folio Community Use License](LICENSE). Contributions are offered under that same license. Please read it before submitting. This file does not assign anyone's copyright.

## Before starting

Check existing issues and discuss a large change before writing it. Explain the problem, expected behavior and intended scope. Provider integrations must remain read-only and account data must remain isolated.

Use fictional data. Do not post work credentials, access tokens, account databases, customer code, real tickets, corporate screenshots or internal hostnames. Report security concerns privately to support@fullecloud.com.

## Make a focused change

1. Fork the repository and create a branch.
2. Install with `npm ci` on a supported Node version.
3. Make the smallest complete change that addresses the agreed problem.
4. Run checks appropriate to it: `npm run lint`, `npm test`, `npx tsc --noEmit` and `npm run build` where relevant.
5. In the pull request, explain the resulting behavior, how it was verified and any remaining limitation. Use synthetic examples.

Keep source selection stable, prefer personal open work by default, show read coverage honestly, and preserve keyboard access and readable layouts. See [the design notes](docs/design-reference.md).

## Rights and credit

Contributions are offered under the project license. You must have the right to submit them. Do not submit material owned by an employer or client without the required permission.

You retain copyright in your contribution. The maintainer controls whether to merge and release it. Contribution does not confer equity or administrator access, and it does not automatically give the maintainer ownership of your copyright or permission to relicense your work under unrelated commercial terms.

Contributors are credited through commit history and release notes. Use a GitHub-provided no-reply commit email if you prefer not to expose a personal address. No copyright assignment or separate contributor license agreement is imposed by this initial policy.
