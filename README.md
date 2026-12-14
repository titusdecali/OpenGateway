# OpenGateway - Open Source AI Gateway to monitor AI usage across apps and app features

OpenGateway sits between your apps and your AI providers, such as OpenRouter, OpenAI and Anthropic. Your apps call the gateway instead of the provider. The gateway picks a model, keeps your provider keys locked away, counts what every call costs, and emails you when spending passes a limit you set.

You install it once, in your own Cloudflare account or on any server. It takes about five minutes, and you do not need to write code.

![The Overview page: spend over time, by app and by model](docs/screenshots/page-overview.jpg)

## Who it is for

- **The owner or consultant** who sets it up for a business, and sets spending limits and alerts.
- **Developers, apps and features** that call it. Each one gets its own access key and never sees the provider key.
- **Finance or managers** who read the dashboard and get the alert emails.

## Set it up for your company

Plan about a day for the steps below, then one app at a time after that. This covers Cloudflare, the fastest path. For Docker, a plain VM, Railway, Vercel, AWS, Google Cloud, Azure or Fly.io, see [docs/hosts/](docs/hosts/) and come back here after step 1.

### 1. Deploy

Click this button, then click **Deploy** on Cloudflare's page. Nothing needs to be typed there.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/titusdecali/OpenGateway)

The button copies the repository into your own GitHub account, builds the dashboard, creates the database the gateway uses, and deploys it as a Cloudflare Worker. It asks for no secrets: with none set, the gateway makes its own encryption key on first start and keeps it in that database. It does not set up email, a custom domain, or single sign-on; those are steps 6 and 7 below.

This exact button has not yet been proven to work end to end (see "What has been tested for real" below). If it fails partway, [docs/hosts/cloudflare.md](docs/hosts/cloudflare.md) has the same steps by hand with `wrangler`.

Prefer Docker or your own server?

```
cd deploy
cp .env.example .env
openssl rand -base64 32   # paste into GW_MASTER_KEY in deploy/.env, and keep a copy somewhere safe
openssl rand -hex 24      # paste into POSTGRES_PASSWORD in deploy/.env
docker compose up -d --build
```

Then open http://localhost:8787 and follow the same steps below. Full guide: [docs/hosts/docker.md](docs/hosts/docker.md).

### 2. Claim the first account

When Cloudflare says your Worker is live, click **Visit**. Do this within an hour of deploying: for that hour, the first person who opens the page becomes the owner, no code needed. After that hour it asks for a one-time code instead, printed to the Worker's log ([docs/hosts/cloudflare.md](docs/hosts/cloudflare.md) says where to read it).

Type your name and email. Press **Suggest a strong password** and let your browser save it, then press **Create account**.

![Step 1: create your account](docs/screenshots/setup-1-claim.jpg)

### 3. Add your AI provider key

Pick a provider, open its **Get a key** link, create a key there, and paste it in. The gateway stores it encrypted and never shows it again. If you have no provider yet, [OpenRouter](https://openrouter.ai/settings/keys) gives one key that reaches most AI models.

![Step 2: add your AI provider key](docs/screenshots/setup-2-key-filled.jpg)

### 4. Choose the models your team can use

**Allow all models** is the simple choice. **Choose models** lets you turn them on one by one.

![Step 3: choose the models](docs/screenshots/setup-3-models.jpg)

### 5. Connect your first app

Give it a name, such as "Website chat", and press **Create app and send a test message**.

![Step 4: connect your first app](docs/screenshots/setup-4-app.jpg)

You get an access key and the gateway's address. Paste both into any app that asks for an OpenAI key and address, or give them to whoever builds the app. The app gets a $20 monthly spending limit, which you can change.

<img src="docs/screenshots/setup-5-done-phone.jpg" alt="Setup on a phone" width="260">

### 6. Set up email

Without an email sender, sign-in codes and alerts print to the server log instead of reaching anyone's inbox, which does not scale past you. Pick one path:

| Path | What it takes | Where |
|---|---|---|
| Resend or Postmark | A key and a From address. No redeploy. | Dashboard, **Settings** > Email: pick one, paste the key and From address, press **Save and send a test email**. If it fails, the dashboard names the real reason (a wrong key, or a From address not verified at that service) and the fix. |
| Cloudflare's own email | No key, but a From domain onboarded for sending, and a redeploy. On the free Workers plan it can only email addresses verified in your Cloudflare account; any address needs Workers Paid. | Cloudflare dashboard, Email Service > Email Sending, then uncomment `send_email` in `wrangler.jsonc` and redeploy. |
| Amazon SES, or SMTP on a non-Workers host | Environment variables or Worker secrets, no dashboard UI. | [docs/configuration.md](docs/configuration.md). |

Resend or Postmark is the easiest path on Cloudflare: it needs no edit to `wrangler.jsonc` and no redeploy. See [docs/hosts/cloudflare.md](docs/hosts/cloudflare.md) for the exact Cloudflare email steps.

### 7. Add your team

Add each person on **Access > People**, with one of three roles: `viewer` (finance and managers, reads the dashboard), `engineer` (calls the gateway, makes their own short-lived tokens), or `admin` (manages keys, caps, rules, and users). With email set up, adding someone sends an invite; without it, the dashboard shows you the invite to send yourself.

![The invite email a new person gets, with a button to open OpenGateway](docs/screenshots/email-invite.jpg)
![The People tab: who can sign in, their role, and whether they have signed in yet](docs/screenshots/page-access-people.jpg)

People sign in with an email code, a password, or single sign-on. Everyone has a **Your account** panel under their name in the sidebar to set or change a password; right after an email-code sign-in, you can set one there with no old password needed, for 10 minutes. For Google, Microsoft, or Okta, press **Set up** next to the provider on the Settings page. See [docs/sign-in.md](docs/sign-in.md).

![The Your account panel: name, email, role, and the password form](docs/screenshots/account-panel.jpg)

### 8. Set spending caps and alerts for the whole business

The $20 limit from step 5 covers only that one app. On **Alerts and limits**, add a cap or an alert for the whole business, for a namespace, or for a person, and say who gets the email. Also set a spending limit in each provider's own account; [the honest limit](#the-honest-limit) below says why. See [docs/budgets-and-alerts.md](docs/budgets-and-alerts.md).

### Checklist

- [ ] The Worker, or your container, is live and reachable over HTTPS.
- [ ] You are signed in as the first admin.
- [ ] At least one provider key is active.
- [ ] Email sends, or you have accepted that sign-in codes print to the log for now.
- [ ] Your team is added, each with a role.
- [ ] A spending cap exists for the whole business, not just the first app.
- [ ] The first app's test call shows up on **Calls**.

Read [the honest limit](#the-honest-limit) below before you hand out access keys.

## Use it in your app

In the API, an app is a namespace, an access key is a gateway token, and a model choice is a tier.

Say one product calls AI from three parts: a support chat widget, a script that reads invoices, and a nightly report. Give each its own namespace, its own access key, and its own spending limit, so one runaway part cannot spend another part's budget, and the dashboard can tell them apart.

On **Access > Apps**, add `support.chat`, `invoices.reader`, and `reports.nightly`. On **Access > Access keys**, make one key per app: `support.chat` allowed `fast-cheap` and `fast-smart`; `invoices.reader` allowed only `smartest`, since it runs rarely; `reports.nightly` pinned to one exact model. Each key is shown once; store it where that part already keeps its other secrets. Each key's form links to **Alerts and limits**, where you give it a spending limit: $5 a day and $100 a month for `support.chat`, $2 a month for `invoices.reader`, $20 a month for `reports.nightly`.

### Call it

Any OpenAI-compatible client works: point its base URL at the gateway's address, use the access key as the API key, and pass a model choice instead of a model name. A key that allows only one app, like the three above, needs no other header.

curl:

```
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer gw_..." -H "Content-Type: application/json" \
  -d '{"model":"fast-cheap","messages":[{"role":"user","content":"Say hi in five words."}]}'
```

TypeScript:

```ts
import OpenAI from 'openai'

const gateway = new OpenAI({
  apiKey: process.env.GW_TOKEN,
  baseURL: 'https://gateway.example.com/v1',
})

const answer = await gateway.chat.completions.create({
  model: 'fast-cheap',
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
    base_url="https://gateway.example.com/v1",
)
answer = gateway.chat.completions.create(
    model="fast-cheap",
    messages=[{"role": "user", "content": "Say hi in five words."}],
)
print(answer.choices[0].message.content)
```

A key that allows more than one app also needs the header `X-GW-Namespace`. [docs/envelope.md](docs/envelope.md) has the gateway's own request format, the full header list, and both endpoints.

### Model choice or exact model

A tier such as `fast-cheap` lets the gateway pick the best model that fits and fall back to another if the first one fails. Pin an exact model, from `GET /v1/models`, only when the app needs that one model by name; a pinned model has no fallback. The example above shows both: `support.chat` picks by tier, `reports.nightly` is pinned.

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

**Overview**, shown at the top of this page, answers "what did we spend, and where did it go": totals, the change against the period before, and spend by app, by caller, and by model.

**Calls** lists every call: which app, which model answered, how much it cost, and every model it tried first.

![The Calls page](docs/screenshots/page-logs.jpg)
![The Calls page with one call opened](docs/screenshots/page-logs-detail.jpg)

**Access > Access keys** shows every key with how much of its limit it has used.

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
| The Docker setup, step by step | The earlier five-step setup was run on a real `docker compose` project in November. The new four-step setup was run on a local server and on Cloudflare, not yet in Docker. |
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

[docs/first-real-run.md](docs/first-real-run.md) is the owner's checklist for the rows marked not run. Do these checks with real keys before you rely on the gateway in production.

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
