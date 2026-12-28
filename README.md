# OpenGateway

**See what each AI feature costs.** OpenGateway is an open-source gateway you host between your apps and AI providers. See which models answered, how many tokens they used and what each request cost. Keep provider keys on the server and set spending limits or alerts.

## 100% PRIVATE FROM THE OPENGATEWAY TEAM

**You host OpenGateway. We don’t receive, store or track your AI requests, API keys or usage data.** OpenGateway has no built-in telemetry reporting your activity to us.

Your database stores usage records such as feature names, models, token counts and costs. The call log excludes prompt and response bodies. Keep sensitive text out of labels and metadata. Older deployments may have retained fragments in provider errors.

**Your app → your OpenGateway installation → your AI provider.** OpenGateway forwards each connected request and measures usage. Direct calls that bypass it do not appear in app spend. Your email service handles recovery codes and alerts. [See what stays in your deployment and what each service receives](docs/security.md#where-your-data-goes).

## Start here

### First time using OpenGateway? Install it and connect your app

**Even if your app already makes AI calls, start here if your team hasn’t installed OpenGateway.** Installing OpenGateway gives you a dashboard. Connecting your app makes its AI requests and costs appear there.

**[Copy the all-in-one prompt](SETUP_PROMPT.md#install-opengateway-and-connect-my-app)** and paste it into your coding agent in **your app’s project**.

Doing it yourself? [Install OpenGateway](#set-it-up-for-your-company), then [connect your app](docs/integrating.md).

### Already have OpenGateway running?

- **[Connect an app](SETUP_PROMPT.md#2-connect-my-app)** if you or your team already installed OpenGateway and want to track another app or feature. Use your existing OpenGateway URL and an app access key. [Manual integration guide](docs/integrating.md)
- **[Update OpenGateway](SETUP_PROMPT.md#3-update-opengateway)** if you want a newer version of the software you already run. Keep the same installation, data and settings. [Manual update guide](docs/operating.md#upgrade-an-existing-installation)

### Only setting up the dashboard?

[Copy the installation-only prompt](SETUP_PROMPT.md#1-install-opengateway) if you’re deploying OpenGateway for your team and someone else will connect the apps. [Manual installation guide](#set-it-up-for-your-company)

[How to read spending](docs/costs.md) · [Sign in or recover a password](docs/sign-in.md#sign-in-help)

## Where did the money go?

In this sample, **$58.35** was recorded over 30 days. Open **Overview** to see how spend changed, then expand a row under **Spend by app and model** to investigate.

[![Sample dashboard with 30 days of AI spend, a daily chart and feature totals](docs/screenshots/overview.jpg)](docs/screenshots/page-overview.jpg)

Only requests sent through the gateway appear in these totals. Costs can be provider-reported, estimated or incomplete. Check your provider for remaining credits and final charges.

## Name features before connecting them

Give each operation you want to compare a short, stable name. For example, a translation app might use these names.

| Feature | App name in OpenGateway |
| --- | --- |
| Translate a website | `myapp.translation.page` |
| Review a translation | `myapp.translation.review` |
| Translate a chat message | `myapp.livechat.message` |

Register the names you use. A limit on `myapp.translation` can cover both page translation and review. Keeping the model out of the name lets you compare the same feature across model changes. [Naming guide](docs/integrating.md#choose-feature-names)

## Set it up for your company

Choose a host. The walkthrough below covers Cloudflare and local Docker. For a VM, Railway, Vercel, AWS, Google Cloud, Azure or Fly.io, follow the [host guide](docs/hosts/) and return at step 2. If you already have a gateway, [connect your first app](docs/integrating.md).

**Before you start**, choose an email address you can open and [email delivery method](docs/email.md). Have a provider key ready for the wizard test, which can cost money. Already invited? [Sign in instead](docs/sign-in.md#sign-in-help).

### 1. Deploy

**Local trial with Docker Compose**

Install Docker with Compose. If you don't have this repository yet, open a private terminal and run:

```sh
git clone https://github.com/titusdecali/OpenGateway.git
cd OpenGateway
```

For a new installation, open a private terminal in the repository. Keep any existing secrets and database intact. Skip key generation if you already have a configured `deploy/.env`.

```sh
cd deploy
test -e .env || cp .env.example .env
openssl rand -base64 32   # GW_MASTER_KEY
openssl rand -hex 24      # POSTGRES_PASSWORD
```

Paste each generated value into its matching field in `deploy/.env`. Back up the master key privately. For this local trial only, add these lines to `deploy/.env`. The local Mailpit inbox catches all messages, so no real email leaves the machine. On a server, use [real email](docs/email.md) instead.

```dotenv
GW_OWNER_EMAIL=owner@example.org
EMAIL_FROM=gateway@example.org
SMTP_URL=smtp://mailpit:1025
```

Start the gateway and check its health.

```sh
docker compose --profile dev up -d --build
curl http://localhost:8787/healthz
```

Once you see `{"ok":true}`, open [local setup](http://localhost:8787/admin). [Docker guide and port settings](docs/hosts/docker.md)

**Hosted on Cloudflare**

**No domain required.** The installer can set up a free `@agentmail.to` sender for sign-in codes and spend alerts. Have access to your email and Cloudflare account, Node 22+ and pnpm ready. Run from the repository root.

```sh
pnpm install
pnpm exec wrangler login
pnpm setup:cloudflare
```

Select **1 · AgentMail**. Approve account creation and enter the emailed verification code in your private terminal. The installer uploads sender settings as Worker secrets. The [free plan and new-account limits](docs/email.md#free-sender-without-a-domain) suit small teams. To send from your own domain instead, select **2 · Cloudflare**.

The [guided install](docs/hosts/cloudflare.md#guided-install) keeps the master key in a Worker secret, separate from D1. Back up `.env.opengateway-worker.json` privately, away from database backups. [Updating an existing installation?](docs/operating.md#upgrade-an-existing-installation) Keep its original key.

### 2. Claim the first account

**If an AI agent installed OpenGateway, it should give you the OpenGateway URL and the exact first administrator email, then stop.** If you don’t recognize the masked address on screen, ask the installer which address it configured before requesting anything.

1. Open `/admin` yourself. Enter your name, that email address and a unique password. Save it privately.
2. Select **Send setup code** once. If a code was already requested, check that email first. For the Docker trial, open [Mailpit](http://localhost:8025).
3. Find **[OpenGateway] Verify the first administrator**. Enter the latest code within 10 minutes and select **Create account**. This proves you control the email address and prevents someone else from claiming the first account. The earlier six-digit AgentMail code only sets up email delivery. Never share either code in chat.

![Step 1: create your account](docs/screenshots/setup-1-claim.jpg)

#### Set up recovery before you sign out

The setup code confirms you can receive email at that address. Keep your first session open. In a private window, choose **Sign in with email code** and confirm you can sign in. To replace a forgotten password, go to **Your account → Password** within 10 minutes of code sign-in.

![Test delivery to the administrator from the completed account step](docs/screenshots/setup-email.jpg)

[Sign-in help](docs/sign-in.md#sign-in-help) · [Email options and troubleshooting](docs/email.md)

### 3. Add your AI provider key

Pick a provider, open its **Get a key** link, create a key there, and paste it in. The gateway stores it encrypted and never shows it again. If you have no provider yet, [OpenRouter](https://openrouter.ai/settings/keys) gives one key that reaches most AI models.

![Step 2: add your AI provider key](docs/screenshots/setup-2-key-filled.jpg)

### 4. Choose the models your team can use

Use **Choose models** to start with just the models your app needs. **Allow all models** also enables newly discovered models.

![Step 3: choose the models](docs/screenshots/setup-3-models.jpg)

### 5. Connect your first app

Name one app or feature, such as “Website chat”. Review its monthly limit (default $20), then select **Create app and send a test message**. This sends a real request and may cost money.

![Step 4: connect your first app](docs/screenshots/setup-4-app.jpg)

Save the **access key** immediately. It appears once. Keep the **OpenGateway API URL** and **model** with your configuration. Confirm the test succeeded and the selected limit was saved.

**Next, connect the actual app.** [Copy the app integration prompt](SETUP_PROMPT.md#2-connect-my-app) into your app project or [follow the manual steps](docs/integrating.md). The wizard test only verifies the provider connection.

<img src="docs/screenshots/setup-5-done-phone.jpg" alt="Setup on a phone" width="260">

**For a local trial**, [send a request from your app](docs/integrating.md#3-verify-a-real-app-request) and check the result in **Calls**. The remaining setup steps cover shared use.

### 6. Set up email

**Starting with AgentMail?** The same sender handles invitations, recovery codes and spending alerts. To reset a forgotten password, sign in with an email code and open **Your account → Password** within 10 minutes.

Before reaching the free limit, an admin can [switch to Resend or Postmark](docs/email.md#change-email-service-in-settings) under **Settings → Email → Change email service**. The current sender stays active until the admin receives and confirms a code through the new service. No redeploy is needed.

Before inviting anyone, verify that your sender allows delivery to teammates. With native Cloudflare sending on Workers Free, verify each recipient in Cloudflare first. [Check provider requirements](docs/email.md).

Use **Alerts and limits → New alert** to choose a threshold, period and active members. A test email does not create a rule.

### 7. Add your team

Add each person on **Access > People**, with one of three roles: `viewer` (finance and managers, reads the dashboard), `engineer` (calls the gateway, makes their own short-lived tokens), or `admin` (manages keys, caps, rules, and users). With email set up, adding someone sends an invite; without it, the dashboard shows you the invite to send yourself.

![The invite email a new person gets, with a button to open OpenGateway](docs/screenshots/email-invite.jpg)
![The People tab: who can sign in, their role, and whether they have signed in yet](docs/screenshots/page-access-people.jpg)

People sign in with an email code, a password, or single sign-on. Everyone has a **Your account** panel under their name in the sidebar to set or change a password; right after an email-code sign-in, you can set one there with no old password needed, for 10 minutes. For Google, Microsoft, or Okta, press **Set up** next to the provider on the Settings page. See [docs/sign-in.md](docs/sign-in.md).

![The Your account panel: name, email, role, and the password form](docs/screenshots/account-panel.jpg)

### 8. Set spending caps and alerts for the whole business

The optional monthly limit from step 5 applies to that app and its children. On **Alerts and limits**, add a cap or an alert for the whole business, for a namespace, or for a person, and say who gets the email. Also set a spending limit in each provider's own account; [the limitations](#what-the-gateway-can-measure) below says why. See [docs/budgets-and-alerts.md](docs/budgets-and-alerts.md).

### Before sharing access

- [ ] The gateway is reachable over HTTPS. Private logs and backups are restricted.
- [ ] Each person can sign in with the intended role. Test emails arrive.
- [ ] A request from the actual app appears in **Calls** under the expected app, provider and model.
- [ ] You compared recorded usage with the provider and reviewed incomplete costs.
- [ ] You checked limits for the app, the whole gateway and the provider account.

Review [the limitations](#what-the-gateway-can-measure) and [production checks](docs/first-real-run.md) before moving live traffic.

## Use it in your app

**Existing app?** [Check compatibility](docs/compatibility.md) before changing its URL. A tier such as `cheapest` can change the model. OpenRouter’s `provider` and `reasoning` objects are not forwarded. Keep the existing route if you rely on unsupported behavior.

In the API, an app is a namespace, its access key is a gateway token and a model choice is a tier. [Connect one feature](docs/integrating.md) before switching more traffic.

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

<a id="see-all-ai-usage"></a>

### Explore recorded AI usage

**Which feature spent the most?** In this sample, `eng.code-review` recorded $18.65 across 226 calls. Two costs are incomplete. [Read the breakdown](docs/costs.md).

![Expanded app row showing provider, model, cached tokens and estimated spend](docs/screenshots/spend.jpg)

**What did one request cost?** Select **View these calls** and open a row. This example shows a $0.09 estimate based on the model’s prices.

![Code review call showing its model, token counts, cost and response time](docs/screenshots/call-detail.jpg)

<details>
<summary>Which models will my app use?</summary>

**Models → Model choice** shows the current model and fallbacks for each tier. [How model selection works](docs/tiers-and-catalog.md)

![Model choices and fallback models](docs/screenshots/page-models-tiers.jpg)

</details>

<details>
<summary>How do I catch unexpected spending?</summary>

**Alerts and limits** shows active rules. An alert notifies you. A spending limit can block new calls. [How spending limits work](docs/budgets-and-alerts.md)

![Alert rules and progress toward a monthly limit](docs/screenshots/page-alerts.jpg)

</details>

[Inspect access keys](docs/screenshots/page-access-tokens.jpg) · [Explore reports and Ask](docs/dashboard.md) · [See a sample answer](docs/screenshots/page-ask.jpg)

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

<a id="the-honest-limit"></a>

## What the gateway can measure

- **Coverage.** The gateway measures requests routed through it. It cannot see direct provider calls. [Check your app’s API](docs/compatibility.md).
- **Costs.** Anyone holding an active app key can spend within its permissions. Caps use recorded spend, so missing charges or in-flight calls can put you over a limit. [Understand costs](docs/costs.md) and [set alerts](docs/budgets-and-alerts.md).
- **Privacy.** The gateway does not store prompt and response bodies in the call log. Older deployments may have retained fragments in provider errors. Keep private information out of labels and metadata, and restrict access to logs. [Security guide](docs/security.md).

## What has been tested for real

| Part | Status |
|---|---|
| The gateway test suite (SQLite and Postgres 16), and the dashboard, CLI, TypeScript helper, and Python helper unit tests | Run, passing |
| Every dashboard screen, desktop and phone, through the whole setup | Run in a browser with `scripts/screens.mjs` and reviewed screen by screen |
| `docker compose up` (gateway, Postgres, Mailpit) | Run on a build machine, with a local test provider |
| The Docker setup, step by step | Four-step setup passed on a clean local Docker installation with Postgres and simulated responses. Verified limit retry, six calls, incomplete costs and restart persistence. |
| An alert email through SMTP to Mailpit | Run |
| The Vercel bundle under Node against a local Postgres | Run. The Vercel build, rewrite rule, and cron call were not tried on Vercel. |
| Cloudflare Workers with D1 | Earlier deploy with no secret set, the setup in the browser, the database setup, and the scheduled jobs: run. The Deploy to Cloudflare button's own GitHub step failed with an error on Cloudflare's side, so the button is not proven end to end yet. |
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

- [Choose a setup prompt](SETUP_PROMPT.md) to install, connect an app or update OpenGateway.
- [Check API compatibility](docs/compatibility.md) before changing live traffic.
- [Read costs and investigate missing charges](docs/costs.md).
- [Configure a custom domain, add an admin link or upgrade](docs/operating.md).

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
