# Before you rely on OpenGateway in production

Use this checklist for the host, providers and features you actually enable. The results below describe earlier project checks. Record your own date, model, result and any discrepancy. Keep credentials and raw logs private.

## Verify one feature first

1. Use an isolated reporting app such as `support-test`. Check provider-side limits and request permission before any paid test. OpenGateway can alert on direct reports but cannot block direct calls.
2. Verify duplicate delivery, conflicting IDs, key revocation and a tracking outage using mock events. Ensure reporting problems do not alter app results or cause additional provider calls.
3. [Connect the app](integrating.md). Send one harmless request from that app. Test streaming too if you use it. Save the time and request ID. Check **Calls** for the right app, feature, provider, actual model and token counts.
4. Compare **Overview → Spend by feature, provider and model** with provider activity for the same requests. A free model can legitimately report zero. To verify paid accounting, use an approved paid request and compare the recorded amount, price and any cache discounts. Investigate incomplete costs before relying on alerts.
5. Check private access to logs, sign-in, backups and recovery. Verify that a restart preserves settings and history. Test failure scenarios in an isolated environment. Keep a rollback path before moving live traffic.

## Earlier provider and feature checks

Adapter checks apply to optional routing. These checks predate app reporting.

| Check | Status | Pass looks like, or what to watch for |
|---|---|---|
| Each enabled provider | OpenRouter free models only (2026-12-11). Paid pricing and other providers unverified. | Repeat the checks above per provider. [Native request examples](envelope.md) show how to pin a model. |
| OpenRouter bring-your-own-key cost (adds OpenRouter's fee and the upstream provider's own charge) | Not run | `usage.cost_usd` should equal OpenRouter's Activity page plus the provider's own usage page, added together. If the gateway shows only OpenRouter's fee, fix the field name in `openRouterCost` (`packages/gateway/src/cost.ts`). |
| Google's output-limit field (the adapter sends `max_tokens`, not documented by Google) | Not run | A small `max_output_tokens` should give `finish_reason: "length"`. A 400 naming the field, or a long answer, means it is wrong: change `maxTokensField` for `google` in `packages/gateway/src/providers/index.ts`. |
| Anthropic's header and version (`x-api-key`, `anthropic-version`, never `temperature`) | Not run | A plain and a streamed call both succeed, and the streamed one ends `ok`, not `failed`. 401 means the header; see the comment in `packages/gateway/src/providers/anthropic.ts`. A model needs a price set by hand if OpenRouter's list has no match. |
| Each judge adapter (`chat`, `jev`) | Not run | `POST /admin/api/rules/test` with a judged rule returns a hit with the expected `p_yes`; cost shows under the namespace `gateway.rules`. See [rules.md](rules.md). |
| `ccusage` on a real machine (`gw usage import`) | Not run | `gw usage import --dry-run` finds real rows; importing twice replaces, not duplicates. See [local-usage.md](local-usage.md) and [cli.md](cli.md). |
| Single sign-on (Google, Microsoft, Okta) | Not run | Clicking the provider's button lands you on the dashboard, signed in with your role. See [sign-in.md](sign-in.md). |
| A live email sender (AgentMail, Cloudflare, Resend, Postmark, SMTP, SES) | Not run | A sign-in code and an alert breach both arrive by email, and the server log prints no code once a sender works. |
| Master key from AWS KMS or Google Cloud KMS | Not run | A call works, still works after a restart, and `rotate-master-key` prints "Done". See [configuration.md](configuration.md). |

## Each host

| Host | Status |
|---|---|
| Docker Compose | Clean installation with Postgres 16 and simulated responses passed setup, limit retry, attribution and restart checks. No paid usage verified. |
| Cloudflare Workers + D1 | Earlier manual deployment and local checks recorded. The deployment button failed at the GitHub step. Verify your own setup, scheduled jobs, provider and email. |
| Vercel | The build and the built function were run locally against a local Postgres (`/healthz`, `/admin`, `/internal/jobs`). Not deployed to Vercel itself. |
| Railway, AWS, Google Cloud, Azure, Fly.io, a plain VM | Not run. Follow the page in [hosts/](hosts/); every command on it should run as written. |

Check `/healthz` for HTTP 200 and `{"ok":true}`. In staging, verify that database loss returns 503 and that a rolling restart lets active streams finish within the shutdown window. Test an invalid provider credential in isolation and check for a clear error. See [how limits count missing charges](budgets-and-alerts.md).
