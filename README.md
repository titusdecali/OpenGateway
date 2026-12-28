# OpenGateway

See which apps and features use which AI models, how many tokens they consume and what they cost in USD. OpenGateway is an open-source gateway you host between your apps and AI providers. It keeps provider keys on the server and lets you set spending limits and alerts.

**Only requests sent through the gateway appear in these totals.** Costs can be reported by the provider, estimated from prices or incomplete. Check your provider for your remaining credit balance and final charges.

[Set up a gateway](#set-it-up-for-your-company) · [Connect an app](docs/integrating.md) · [Copy the AI setup prompt](SETUP_PROMPT.md)

[![Sample dashboard showing 30 days of spend and usage by app and model](docs/screenshots/overview.jpg)](docs/screenshots/page-overview.jpg)

## Set it up for your company

Choose a host. The walkthrough below covers Cloudflare and local Docker. For a VM, Railway, Vercel, AWS, Google Cloud, Azure or Fly.io, follow the [host guide](docs/hosts/) and return at step 2. If you already have a gateway, [connect your first app](docs/integrating.md).

### 1. Deploy

**Local trial with Docker Compose**

For a new installation, open a private terminal in the repository. Keep any existing secrets and database intact. Skip key generation if you already have a configured `deploy/.env`.

```sh
cd deploy
test -e .env || cp .env.example .env
openssl rand -base64 32   # GW_MASTER_KEY
openssl rand -hex 24      # POSTGRES_PASSWORD
```

Paste each generated value into its matching field in `deploy/.env`. Back up the master key privately. Then start the gateway and check its health.

```sh
docker compose up -d --build
curl http://localhost:8787/healthz
```

Once you see `{"ok":true}`, open [local setup](http://localhost:8787/admin). [Docker guide and port settings](docs/hosts/docker.md)

**Hosted on Cloudflare**

Read the [Cloudflare guide](docs/hosts/cloudflare.md) first. The default setup stores the generated encryption key in D1 alongside the encrypted data. You can configure a separate Worker secret instead. Open private logs before visiting the site so you can retrieve the setup code.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/titusdecali/OpenGateway)

The button creates a repository and starts deployment. Its GitHub step remains unverified. The guide includes manual deployment instructions.

### 2. Claim the first account

Open the gateway’s **/admin** page. Find the latest **Setup code** in the private server log. It works once and expires after 24 hours.

- **Cloudflare** — Open your Worker’s **Logs** and search for `Setup code`. [Where to look](docs/hosts/cloudflare.md#check-that-it-works)
- **Docker** — From `deploy/`, run `docker compose logs gateway | grep "Setup code" | tail -1` in your own terminal.

Enter the code, your name, email and a password of at least 10 characters. Save the password and select **Create account**. Keep the code and logs out of chat.

![Step 1: create your account](docs/screenshots/setup-1-claim.jpg)

### 3. Add your AI provider key

Pick a provider, open its **Get a key** link, create a key there, and paste it in. The gateway stores it encrypted and never shows it again. If you have no provider yet, [OpenRouter](https://openrouter.ai/settings/keys) gives one key that reaches most AI models.

![Step 2: add your AI provider key](docs/screenshots/setup-2-key-filled.jpg)

### 4. Choose the models your team can use

**Allow all models** is the simple choice. **Choose models** lets you turn them on one by one.

![Step 3: choose the models](docs/screenshots/setup-3-models.jpg)

### 5. Connect your first app

Name one app or feature, such as “Website chat”. Review its monthly limit (default $20), then select **Create app and send a test message**. This sends a real request and may cost money.

![Step 4: connect your first app](docs/screenshots/setup-4-app.jpg)

Save the **access key** immediately. It appears once. Copy the **gateway address** and **model** into your app’s server settings. Confirm the test succeeded and the limit was saved. [Verify the connection from your app](docs/integrating.md).

<img src="docs/screenshots/setup-5-done-phone.jpg" alt="Setup on a phone" width="260">

**For a local trial**, [send a request from your app](docs/integrating.md#3-verify-a-real-app-request) and check the result in **Calls**. The remaining setup steps cover shared use.

### 6. Set up email

Without a sender, sign-in codes can appear in server logs. Keep logs private. Before inviting others, configure and test delivery.

- **Resend or Postmark** — Open **Settings → Email**, enter the API key and verified sender address, then select **Save and send test email**. Confirm it arrives.
- **Cloudflare email** — Follow the [Cloudflare email steps](docs/hosts/cloudflare.md). This requires a configured sender domain and redeployment.
- **Amazon SES or SMTP** — Follow the [email configuration guide](docs/configuration.md).

### 7. Add your team

Add each person on **Access > People**, with one of three roles: `viewer` (finance and managers, reads the dashboard), `engineer` (calls the gateway, makes their own short-lived tokens), or `admin` (manages keys, caps, rules, and users). With email set up, adding someone sends an invite; without it, the dashboard shows you the invite to send yourself.

![The invite email a new person gets, with a button to open OpenGateway](docs/screenshots/email-invite.jpg)
![The People tab: who can sign in, their role, and whether they have signed in yet](docs/screenshots/page-access-people.jpg)

People sign in with an email code, a password, or single sign-on. Everyone has a **Your account** panel under their name in the sidebar to set or change a password; right after an email-code sign-in, you can set one there with no old password needed, for 10 minutes. For Google, Microsoft, or Okta, press **Set up** next to the provider on the Settings page. See [docs/sign-in.md](docs/sign-in.md).

![The Your account panel: name, email, role, and the password form](docs/screenshots/account-panel.jpg)

### 8. Set spending caps and alerts for the whole business

The optional monthly limit from step 5 applies to that app and its children. On **Alerts and limits**, add a cap or an alert for the whole business, for a namespace, or for a person, and say who gets the email. Also set a spending limit in each provider's own account; [the honest limit](#the-honest-limit) below says why. See [docs/budgets-and-alerts.md](docs/budgets-and-alerts.md).

### Before sharing access

- [ ] The gateway is reachable over HTTPS. Private logs and backups are restricted.
- [ ] Each person can sign in with the intended role. Test emails arrive.
- [ ] A request from the actual app appears in **Calls** under the expected app, provider and model.
- [ ] You compared recorded usage with the provider and reviewed incomplete costs.
- [ ] You checked limits for the app, the whole gateway and the provider account.

Review [the limitations](#the-honest-limit) and [production checks](docs/first-real-run.md) before moving live traffic.

## Use it in your app

In the API, an app is a namespace, an access key is a gateway token, and a model choice is a tier.

Say one product calls AI from three parts: a support chat widget, a script that reads invoices, and a nightly report. Give each its own namespace, its own access key, and its own spending limit, so one runaway part cannot spend another part's budget, and the dashboard can tell them apart.

On **Access > Apps**, select **Add app** for each feature. This creates its access key and sends a test message. Save the key and set limits in **Alerts and limits**. Use **Access > Access keys** for additional keys or narrower permissions. [See the integration checklist](docs/integrating.md).

### Call it

Use a client that supports **Chat Completions** and a custom base URL. The examples use the setup wizard’s single-app key. For TypeScript or Python, install the `openai` package in the app using its package manager. Set `GW_TOKEN` in your server’s secret store and replace the example address. A request can incur a charge.

curl (run in a private terminal with `GW_TOKEN` already set)

```sh
printf 'Authorization: Bearer %s\n' "$GW_TOKEN" | curl -sS https://gateway.example.com/v1/chat/completions \
  -H @- -H "Content-Type: application/json" \
  -d '{"model":"cheapest","messages":[{"role":"user","content":"Say hello in five words."}]}'
```

TypeScript:

```ts
import OpenAI from 'openai'

const gateway = new OpenAI({
  apiKey: process.env.GW_TOKEN,
  maxRetries: 0,
  baseURL: 'https://gateway.example.com/v1',
})

const answer = await gateway.chat.completions.create({
  model: 'cheapest',
  messages: [{ role: 'user', content: 'Say hi in five words.' }],
})
console.log(answer.choices[0].message.content)
```

Python:

```python
import os
from openai import OpenAI

gateway = OpenAI(
    api_key=os.environ["GW_TOKEN"],
    max_retries=0,
    base_url="https://gateway.example.com/v1",
)
answer = gateway.chat.completions.create(
    model="cheapest",
    messages=[{"role": "user", "content": "Say hi in five words."}],
)
print(answer.choices[0].message.content)
```

A key that allows multiple apps or a wildcard also needs the header `X-GW-Namespace`. [docs/envelope.md](docs/envelope.md) has the gateway's own request format, the full header list, and both endpoints.

### Model choice or exact model

A tier such as `fast-cheap` lets the gateway pick the best model that fits and fall back to another if the first one fails. Pin an exact model, from `GET /v1/models`, only when the app needs that one model by name; a pinned model has no fallback. The examples above use `cheapest`, the same choice the wizard tests. It can be a paid model.

### Streaming

Set `"stream": true` in the request body, or use the SDK's own streaming call, to get the answer as it is written. Fallback to another model happens only before the first byte arrives; a provider failure after that ends the stream, and the caller sends a new request to try again. See [docs/envelope.md](docs/envelope.md#streaming).

### When it says no

Every error comes back with a `code`, a `message`, and a `fix`. The ones an app is most likely to hit:

| What happens | Code | What to do |
|---|---|---|
| `invoices.reader` passes its $2 monthly limit | `budget_exceeded` | Wait for the reset the message names, or ask an admin to raise the cap. |
| `reports.nightly`'s pinned model is retired or not on that key | `model_not_allowed` | Ask an admin to update the pin, or switch it to a tier. |
| A content rule stops the call | `rule_blocked` | Change the request, or ask an admin about the rule. |

The full list, with every other code, is in [docs/envelope.md](docs/envelope.md#errors).

### See all AI usage

**Overview → Spend by app and model** shows where the money went. Expand a row to see provider-reported and estimated USD, cached tokens and average cost. Select **View these calls** to inspect that app, model, provider and time range.

![Expanded sample showing $18.65 estimated for eng.code-review and two incomplete calls](docs/screenshots/spend.jpg)

**Calls** lists every call: which app, which model answered, how much it cost, and every model it tried first.

![The Calls page](docs/screenshots/page-logs.jpg)
![The Calls page with one call opened](docs/screenshots/page-logs-detail.jpg)

**Access > Access keys** lists keys and applicable spending limits.

![Access keys and their spending limits](docs/screenshots/page-access-tokens.jpg)

**Models > Model choice** shows which model each tier picks right now, and its fallbacks.

![Model choices](docs/screenshots/page-models-tiers.jpg)

**Alerts and limits** is where the business-wide caps and alerts from above live, with their history.

![Alerts and spending limits](docs/screenshots/page-alerts.jpg)

**Ask** (press it, or `/`, on any page) answers a question such as "what did we spend this week, by app?", with a chart when that helps. It costs a small AI call of its own, logged under `gateway.insights`, and an admin turns it on in Settings. See [docs/dashboard.md](docs/dashboard.md).

![Ask: a question answered with a chart](docs/screenshots/page-ask.jpg)

The dashboard works on phones, and in Korean and English.

## The gw command line

`gw` is a terminal tool for engineers: sign in, get a short-lived gateway token, look up models and tiers, and report local Claude Code / Codex usage. It needs Node 22 or newer.

| Command | What it does |
|---|---|
| `gw login --url <url>` | Sign in with a code you approve in the browser. |
| `gw token --namespace <ns> --tier <tier>` | Print a gateway token for use in `Authorization: Bearer`. |
| `gw models`, `gw tiers` | List what your grant can use now. |
| `gw usage import` | Send local coding-agent usage to the gateway. |

See [docs/cli.md](docs/cli.md) for install steps, every command, and what each error means.

## How it fits together

```mermaid
flowchart LR
  subgraph Callers
    A[Apps and agents]
    E[Engineers with the gw CLI]
  end
  A -->|gateway token| G
  E -->|short-lived token| G
  subgraph G[Gateway]
    R[Router and tiers<br/>catalog, fallback]
    RB[Rule block<br/>caps and content rules]
    V[(Vault<br/>encrypted provider keys)]
    L[(Call log<br/>one row per call)]
    AL[Alerts and caps<br/>email]
    D[Dashboard and admin API]
  end
  R --> RB
  RB --> V
  V -->|real provider key| P[Providers<br/>OpenRouter, OpenAI, Anthropic, Google, ZenMux]
  R --> L
  L --> AL
  AL -->|email| M[Finance and owners]
  L --> D
```

A call comes in with a token, a namespace, and a tier. The gateway checks the token, the caps, and the rules, picks a model, takes the provider key from the vault, calls the provider (and falls back to the next model if it fails), writes one log row, and returns the answer. Alerts and caps read the log.

## The honest limit

Read this before you hand out access keys.

- **An access key can spend money.** Whoever holds one can spend through the gateway, up to the apps, model choices and spending limits on that key. They cannot read or leak the provider key. Because the key can spend, **spending limits and alerts are the real guard.** Set a daily and a monthly limit on every key that can reach a paid model, add limits for the whole business, and set a limit at each provider too. Limits count recorded spend only, so they can undercount. See [docs/budgets-and-alerts.md](docs/budgets-and-alerts.md).
- **A tool that cannot use a custom base URL cannot use the gateway.** The gateway only works where the caller can point at its address and send an access key. Do not solve this by handing out the raw provider key. That removes the vault, the log, and the caps. Use a tool that accepts a base URL, or put a small proxy in front of that tool.
- **The gateway does not read prompts or answers into its log.** It also cannot see what a caller does with an answer. Rules check the request only, and they have gaps. See [docs/rules.md](docs/rules.md) and [docs/security.md](docs/security.md).

## What has been tested for real

| Part | Status |
|---|---|
| The gateway test suite (SQLite and Postgres 16), and the dashboard, CLI, TypeScript helper, and Python helper unit tests | Run, passing |
| Every dashboard screen, desktop and phone, through the whole setup | Run in a browser with `scripts/screens.mjs` and reviewed screen by screen |
| `docker compose up` (gateway, Postgres, Mailpit) | Run on a build machine, with a local test provider |
| The Docker setup, step by step | Four-step setup passed on a clean local Docker installation with Postgres and simulated responses. Verified limit retry, six calls, incomplete costs and restart persistence. |
| An alert email through SMTP to Mailpit | Run |
| The Vercel bundle under Node against a local Postgres | Run. The Vercel build, rewrite rule, and cron call were not tried on Vercel. |
| Cloudflare Workers with D1 | A real deploy with no secret set, the setup in the browser, the database setup, and the scheduled jobs: run. The Deploy to Cloudflare button's own GitHub step failed with an error on Cloudflare's side, so the button is not proven end to end yet. |
| OpenRouter | Run on free models: the model list, a plain and a streamed call, token counts and the log rows (`scripts/real-run.mjs`). A paid model's cost is not checked yet. |
| OpenAI, Anthropic, Google, ZenMux | **Not run.** Adapters were built from the providers' documentation and recorded answer shapes. |
| Sign-in with Google, Microsoft, or Okta | **Not run** |
| Email through Resend, Postmark, or Amazon SES | **Not run** |
| AWS KMS and Google Cloud KMS master keys | **Not run** |
| A deploy to Vercel, Railway, AWS, Google Cloud, Azure, or Fly | **Not run** |
| `ccusage` on a real machine (`gw usage import`) | **Not run.** The importer accepts the three JSON shapes in ccusage's docs. |
| An AI check model call (chat or Jev adapter) | **Not run** |

[docs/first-real-run.md](docs/first-real-run.md) is the owner's checklist for the rows marked not run. Verify the host, providers and features you plan to use before relying on them in production.

## Documentation

**Set up**

- [docs/configuration.md](docs/configuration.md): environment variables, first-time setup, keys, namespaces, users, tokens.
- [docs/sign-in.md](docs/sign-in.md): the setup code, email codes, single sign-on, and notices when access changes.
- [docs/integrating.md](docs/integrating.md): planning advice for a company with more than one app: naming namespaces, owning tokens, and removing old provider keys once everyone has moved over.
- Hosts (one page each): [Docker](docs/hosts/docker.md), [a plain VM](docs/hosts/vm.md), [Railway](docs/hosts/railway.md), [Vercel](docs/hosts/vercel.md), [Cloudflare](docs/hosts/cloudflare.md), [AWS](docs/hosts/aws.md), [Google Cloud](docs/hosts/gcp.md), [Azure](docs/hosts/azure.md), [Fly.io](docs/hosts/fly.md).

**Use**

- [docs/envelope.md](docs/envelope.md): the request format, streaming, the OpenAI-format endpoint, error codes, examples in curl, TypeScript, and Python.
- [docs/cli.md](docs/cli.md): the `gw` command line tool, from install to every command.
- [docs/local-usage.md](docs/local-usage.md): reporting local coding agent usage.

**Operate**

- [docs/dashboard.md](docs/dashboard.md): the Overview page, Ask and written reports, Korean and English, and the theme.
- [docs/tiers-and-catalog.md](docs/tiers-and-catalog.md): the model catalog, the five tiers, and fallback.
- [docs/budgets-and-alerts.md](docs/budgets-and-alerts.md): caps, alerts, and what the numbers cannot do.
- [docs/rules.md](docs/rules.md): content rules and the judge.
- [docs/security.md](docs/security.md): what is stored, what is logged, and what to watch.

**Reference**

- [docs/adding-a-provider.md](docs/adding-a-provider.md): add a provider adapter and a catalog source.
- [docs/first-real-run.md](docs/first-real-run.md): checks that need a real key or account, as a checklist.
- [DECISIONS.md](DECISIONS.md): choices made where the spec was open, and what was cut.
- [SETUP_PROMPT.md](SETUP_PROMPT.md): a prompt for a coding agent that sets the gateway up.
- [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [CHANGELOG.md](CHANGELOG.md), and the [LICENSE](LICENSE).

## Packages

| Folder | What it is |
|---|---|
| `packages/gateway` | The gateway: HTTP service, database, jobs. |
| `packages/dashboard` | The web dashboard at `/admin`. |
| `packages/cli` | The `gw` command. |
| `packages/sdk-ts` | A small TypeScript helper. |
| `packages/sdk-py` | A small Python helper. |
| `deploy` | Dockerfile, compose file, and host files. |
