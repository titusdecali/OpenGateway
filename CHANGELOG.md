# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Reporting reliability

- Recover an interrupted reporting key request in the same session within ten minutes. Reloading and retrying no longer creates an extra key.
- Reopen app prompts and copy them manually if clipboard access fails. Review the latest report directly in Apps.
- Check how many calls have prices, distinguish unpriced usage from free calls, and open app and provider rankings to inspect matching calls.

### Security and onboarding

- New guided Cloudflare installations keep the master key in a Worker secret. Existing installations must preserve their original master key.
- New call logs use controlled provider error summaries. Authenticated API fetches refuse redirects and API responses disable caching. Configure the final HTTPS URL directly.
- The trusted installer creates the first administrator with an email and password. Existing accounts keep their passwords. Unfinished installations need the host settings from `pnpm setup:admin`.
- Apps can now report usage in the background with a write-only key. OpenGateway shows the app, feature, provider, model, token counts and actual or estimated charges. Direct reports count toward alerts and are excluded from routing limits.
- Added a reusable reporting skill and a server-side delivery helper for new AI calls.
- Separate prompts cover first-time setup, installation only, connecting an app and updating OpenGateway.

Tested with a local fake provider. No real model has written a report yet.

### Added

- Admins using the AgentMail starter can verify and switch to Resend or Postmark from Settings and return to AgentMail without redeploying.

- Guided setup offers a free AgentMail sender without DNS or native Cloudflare sending on an owned domain.
- First owners can configure and test recovery email during onboarding. The setup guide now has separate installation and app integration prompts.

- **Spend by app and model.** Expand each app, provider and model combination to see token counts and reported or estimated USD. Open the matching calls for the same time range.

- **Overview: vs previous.** Totals show the change against the range just before. Highlight cards name the largest changes.
- **Overview: charts.** A usage line that reads new numbers every 15 seconds, with the previous range as a dashed line. Spend per namespace as lines or as bars, with one colour per namespace, "N more namespaces", and "No namespace".
- **Written reports.** A report on the Overview numbers and questions about them, written by a model the gateway calls. Off by default. Logged under `gateway.insights`. Limit of 30 answers an hour per person.
- **Korean.** The dashboard shows English or Korean. It follows the browser's language on the first visit.
- **Provider logos** on the Overview page.
- **Docs.** `docs/integrating.md` and `docs/dashboard.md`.

### Changed

- If a configured email service rejects a sign-in message, the gateway invalidates the code without logging it. Fix the sender and request a new code. Installations without an email service still print codes in private logs.

- **First installation.** Hosted signup requires a verified owner inbox. Existing installations without a sender must restore delivery for email recovery. Alert recipients must be active members.
- **Cost reporting.** Clients of `/v1/run` should accept null cost fields for unknown charges and `partial` for incomplete estimates. Unknown costs export as blank CSV cells. Existing records are unchanged.
- **Integration.** Examples use the server's `GW_TOKEN` and identify the app for shared keys. The TypeScript SDK ships compiled JavaScript. Automatic client retries are disabled by default.

- **Dashboard look.** Dark by default, with a light theme. Theme and language buttons at the top right of every screen. New logo.
- **Overview report API.** `GET /admin/api/overview` also returns `previous` (totals and series for the range before). Calls with no namespace use the series key `""`.
- **Demo data** covers 60 days.

## 0.1.0

First release. Everything here was tested with fake providers and local stand-ins. The checks that need a real key or account are in [docs/first-real-run.md](docs/first-real-run.md).

### Added

- **Gateway.** One HTTP service for AI calls. Native endpoint `POST /v1/run` and OpenAI-format endpoint `POST /v1/chat/completions`, both with streaming. `GET /v1/models` and `GET /v1/tiers`. Stable JSON errors with a `fix` hint. `GET /healthz` checks the database.
- **Router and catalog.** Providers: OpenRouter, OpenAI, Anthropic (text only), Google, ZenMux. A catalog sync every 6 hours, five tiers (`free`, `cheapest`, `fast-cheap`, `fast-smart`, `smartest`), up to two fallbacks, pinned models and per-namespace tier settings, price and score sources shown with each number.
- **Vault.** Provider keys encrypted per key, bound to their row and provider. Master key from `GW_MASTER_KEY`, AWS KMS, or Google Cloud KMS. Master key rotation command. Gateway tokens stored as hashes, with namespace, tier, and model scopes, expiry, and daily and monthly caps.
- **Monitoring.** One log row per call, cost from the provider or computed from catalog prices, an attempt trail, CSV export, retention (400 days default, 32 days least).
- **Budgets and alerts.** Cap and alert rules by business, namespace, actor, owner, provider, or model. Unusual-usage alerts. Email through Resend, Postmark, SMTP, or Amazon SES.
- **Rule block.** Model allow and deny lists, input and output limits, deny patterns, card and API key detectors, a purpose requirement, and judged rules with a chat or Jev judge. Off until an admin turns it on.
- **Sign-in and admin API.** Setup code for the first admin, email codes, and Google, Microsoft, and Okta sign-in. Viewer, engineer, and admin roles. Per-user grants for engineers' own tokens.
- **Dashboard.** Setup wizard, overview, logs with an attempt trail, models and tiers, alerts, rules, keys, namespaces, users, tokens, and settings.
- **CLI and helpers.** The `gw` command (`login`, `token`, `models`, `tiers`, `usage import`). A TypeScript helper and a Python helper. Local agent usage import, kept apart from spend.
- **Deploy.** A Docker image and Compose file (gateway, Postgres 16, optional Mailpit). Files for Railway, Vercel, and Cloudflare Workers with D1. Guides for Docker, a plain VM, Railway, Vercel, Cloudflare, AWS, Google Cloud, Azure, and Fly. A jobs route for outside schedulers. Clean shutdown that waits up to 25 seconds.
- **Docs.** A README, user docs in `docs/`, `DECISIONS.md`, `SETUP_PROMPT.md`, `CONTRIBUTING.md`, and `SECURITY.md`.

### Known limits

- Prompt and answer text is not recorded. The per-namespace setting exists and has no effect yet.
- Caps count recorded spend only.
- No real provider, single sign-on provider, email sender, key service, or host has been run. See [docs/first-real-run.md](docs/first-real-run.md).
- See "Known gaps" in [DECISIONS.md](DECISIONS.md).
