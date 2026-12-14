# First real run checklist

For the owner of the installation, before relying on the gateway in production. Everything else in this release was tested with fake providers and recorded answer shapes; these checks need a real key or account, so track them here as done or not done.

Use a test namespace (for example `dev.test`) with a low `dailyCapUsd`. Type keys into the dashboard or your host's secret store yourself, never into a chat, a shared file, or a command that lands in shell history. Keep a short record of the date and result for each row. A fix you make to pass a check (such as a field name) is a code change: branch, test, rebuild.

## Checks

| Check | Status | Pass looks like, or what to watch for |
|---|---|---|
| One call and one streamed call per provider (OpenRouter, OpenAI, Anthropic, Google, ZenMux) | **OpenRouter done** (2026-12-11, free models only, via `OPENROUTER_API_KEY=... node scripts/real-run.mjs`). Others not run. | Pin the provider's model (see the example in [envelope.md](envelope.md)). `usage.input_tokens`, `usage.output_tokens`, and `usage.cost_usd` are above 0, and the Calls page shows the right provider, model, and cost. A `provider_error` hides the provider's own text; read it from the log row's attempts (viewer role and up). |
| OpenRouter bring-your-own-key cost (adds OpenRouter's fee and the upstream provider's own charge) | Not run | `usage.cost_usd` should equal OpenRouter's Activity page plus the provider's own usage page, added together. If the gateway shows only OpenRouter's fee, fix the field name in `openRouterCost` (`packages/gateway/src/cost.ts`). |
| Google's output-limit field (the adapter sends `max_tokens`, not documented by Google) | Not run | A small `max_output_tokens` should give `finish_reason: "length"`. A 400 naming the field, or a long answer, means it is wrong: change `maxTokensField` for `google` in `packages/gateway/src/providers/index.ts`. |
| Anthropic's header and version (`x-api-key`, `anthropic-version`, never `temperature`) | Not run | A plain and a streamed call both succeed, and the streamed one ends `ok`, not `failed`. 401 means the header; see the comment in `packages/gateway/src/providers/anthropic.ts`. A model needs a price set by hand if OpenRouter's list has no match. |
| Each judge adapter (`chat`, `jev`) | Not run | `POST /admin/api/rules/test` with a judged rule returns a hit with the expected `p_yes`; cost shows under the namespace `gateway.rules`. See [rules.md](rules.md). |
| `ccusage` on a real machine (`gw usage import`) | Not run | `gw usage import --dry-run` finds real rows; importing twice replaces, not duplicates. See [local-usage.md](local-usage.md) and [cli.md](cli.md). |
| Single sign-on (Google, Microsoft, Okta) | Not run | Clicking the provider's button lands you on the dashboard, signed in with your role. See [sign-in.md](sign-in.md). |
| A real email sender (Resend, Postmark, SMTP, SES) | Not run | A sign-in code and an alert breach both arrive by email, and the server log prints no code once a sender works. |
| Master key from AWS KMS or Google Cloud KMS | Not run | A call works, still works after a restart, and `rotate-master-key` prints "Done". See [configuration.md](configuration.md). |

## Each host

| Host | Status |
|---|---|
| Docker Compose | Run, on a build machine with the fake provider. |
| Cloudflare Workers + D1 | Run locally with `wrangler dev --local` (healthz, setup, a provider key, `/v1/models`, the scheduled jobs). The Deploy to Cloudflare button's own GitHub step failed on Cloudflare's side, so the button itself is not proven end to end. A real provider key and real email were not tried. |
| Vercel | The build and the built function were run locally against a local Postgres (`/healthz`, `/admin`, `/internal/jobs`). Not deployed to Vercel itself. |
| Railway, AWS, Google Cloud, Azure, Fly.io, a plain VM | Not run. Follow the page in [hosts/](hosts/); every command on it should run as written. |

For any host: `curl .../healthz` is `{"ok":true}`; stopping the database turns that into `{"ok":false}` (503); the setup code appears in the host's log; and a streaming call finishes before a deploy that replaces the old instance cuts it off (within 25 seconds).

## Smaller checks

- A real streamed answer from each provider passes through unchanged: watch for non-`data:` lines or non-JSON `data:` lines, and decide whether to drop any.
- A wrong provider key gives a clear `provider_error`, not a hang.
- Caps with real spend: compare the gateway's recorded spend against the provider's invoice. They can differ for streams that failed or were left open; see [budgets-and-alerts.md](budgets-and-alerts.md).
