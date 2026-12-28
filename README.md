# OpenGateway

**See what each AI feature costs.** Your app calls AI providers directly and reports usage in the background. OpenGateway shows which app and feature made each reported call, the provider and model used, and token counts and USD costs when available.

## 100% DATA PRIVACY

**You choose where to host OpenGateway and store your usage records.** OpenGateway has no built-in telemetry to the OpenGateway team. We don’t receive, store or track your reports.

**Reporting requires no AI provider API keys in OpenGateway.** Your app keeps its existing credentials. The reporting helper sends usage metadata to your installation with a write-only reporting key. It leaves out prompts, replies and provider keys.

Your host processes the data you store there. Email services receive the messages you enable. [Optional routing](#optional-routing) also sends request content through your installation. [See where your data goes](docs/security.md#where-your-data-goes).

[![Overview showing spend by feature, provider and model for two apps](docs/screenshots/overview.jpg)](docs/screenshots/overview.jpg)

*All three screenshots show the same 150 simulated calls over 30 days. The $3.72 total includes $3.00 reported by the apps and $0.72 estimated. These are sample amounts, not provider rates or actual charges.*

## Start here

### First time using OpenGateway?

**[Copy the install and connect prompt](SETUP_PROMPT.md#install-opengateway-and-connect-my-app)** into your coding agent in **your app’s project**. Use this even if your app already makes AI calls. The agent helps you install the dashboard, connect your app and verify one feature. You enter passwords and keys privately.

Prefer to set it up yourself? [Install the dashboard](#set-it-up-for-your-company) and [connect your app](docs/integrating.md).

### Already have an OpenGateway dashboard?

- **[Connect an app](SETUP_PROMPT.md#2-connect-my-app)** in that app’s project. Use your existing OpenGateway URL and a reporting key for this app.
- **[Keep new AI calls covered](#keep-new-ai-calls-covered)** if that app already reports usage. Reuse its reporting key and shared helper.
- **[Update OpenGateway](SETUP_PROMPT.md#3-update-opengateway)** in the project that deploys the dashboard. This updates the software in place. [Manual update and rollback](docs/operating.md#upgrade-an-existing-installation)

### Deploying just the dashboard for a team?

[Copy the installation-only prompt](SETUP_PROMPT.md#1-install-opengateway). Share the OpenGateway URL with your developers and deliver each app’s reporting key through your secret manager.

## Connect an app

1. Sign in as an administrator at **your OpenGateway URL + `/admin`**. Open **Apps**, enter a short app name like `support` and choose **Create reporting key**.
2. Save `OPENGATEWAY_URL` (the HTTPS origin, such as `https://ai.example.org`, without `/admin` or `/v1`) and `OPENGATEWAY_REPORT_KEY` on your app’s server. The key can submit usage for this app. It cannot call models or read the dashboard.
3. For a coding agent, select **Copy setup prompt**. Keep the key out of chat. Choose **I saved the key** once you’ve stored it securely. For manual setup, [add the background report](docs/integrating.md) where your server calls AI.
4. Keep your provider URL, credentials and model unchanged. Report each observable provider attempt once, including retries and fallbacks. For streams, capture final usage when available. Reuse the same `request_id` when retrying delivery of a report.

[![Apps page for creating and managing reporting keys](docs/screenshots/apps.jpg)](docs/screenshots/apps.jpg)

**Apps** shows each key’s latest report, including the feature, provider, model and cost when available. Choose **Setup prompt** beside the app to reopen instructions without creating a new key.

**No need to register each feature or model.** The reporting key supplies the app name. Give each operation a stable name and report the provider your app actually contacted, separately from the model it returned.

| Feature sent by the app | Appears in OpenGateway as | Provider | Model |
| --- | --- | --- | --- |
| `chat.reply` | `support.chat.reply` | OpenRouter | `anthropic/claude-sonnet-4.5` |
| `ticket.summary` | `support.ticket.summary` | ZenMux | `openai/gpt-4.1` |

These are examples. In **Calls**, check the provider name and icon next to the model. A model name starting with `anthropic/` can still be an OpenRouter request. Use the actual service ID, such as `openrouter` or `zenmux`. Unrecognized providers get an initial.

[![Calls showing provider, model and usage for individual requests](docs/screenshots/calls.jpg)](docs/screenshots/calls.jpg)

## Keep new AI calls covered

Install the **[OpenGateway reporting skill](skills/opengateway-reporting/SKILL.md)** in your app’s project so your coding agent knows how to instrument new AI features. For Codex, run this once from the **app repository root**. Replace the source path with your OpenGateway checkout.

```sh
mkdir -p .agents/skills
cp -R /path/to/OpenGateway/skills/opengateway-reporting .agents/skills/
```

Commit the skill to share it with your team. For personal use across projects, copy the folder to `~/.agents/skills/` instead. For another agent, use its supported skills folder or link the instructions in your project guidance.

Add this line to your app’s `AGENTS.md` or equivalent project instructions.

> When adding or changing an AI call, use the OpenGateway reporting skill. Reuse our server-side reporter, give the feature a stable name and test that each provider attempt appears exactly once.

[Copy a prompt for a new feature](SETUP_PROMPT.md#4-add-a-new-ai-call). A skill guides your agent. Only instrumented calls produce reports.

## Where did the money go?

In **Overview**, check how many calls have prices before relying on the total. Select an app or provider in the rankings to see its calls. Under **Spend by feature, provider and model**, expand a feature, compare providers and models, then select **View these calls**. [Understand costs and missing usage](docs/costs.md).

- **Spend** combines reported and estimated costs. Send the actual USD charge when available. Estimates can come from your app or matching prices in OpenGateway. Unpriced calls have unknown cost. Check your provider for final charges and remaining credits.
- **Alerts** can warn you after usage arrives. Reporting cannot block the next call. Use your provider’s spending controls for direct requests.
- **Coverage** depends on delivery. If OpenGateway is unavailable, AI requests should still succeed. Retry the same report in the background and monitor missed deliveries. [Production checklist](docs/first-real-run.md)

## Set it up for your company

### Install on Cloudflare

For a **new** installation, use a private terminal with Git and a Cloudflare account. The tested versions are Node.js 22.23.4 and pnpm 11.1.2. You can use a Workers address without buying a domain.

```sh
git clone https://github.com/titusdecali/OpenGateway.git
cd OpenGateway
pnpm install
pnpm exec wrangler login
pnpm setup:cloudflare
```

Enter your administrator email and choose a password privately. **There’s no OpenGateway setup code.** Choose a sender for recovery and alerts.

- **1 · AgentMail** provides a [free starter sender](https://www.agentmail.to/pricing) without your own domain. Enter [AgentMail’s six-digit verification code](https://docs.agentmail.to/api-reference/agent/sign-up) privately in the terminal. [Limits and alternatives](docs/email.md#free-sender-without-a-domain)
- **2 · Cloudflare** uses a [sending domain you control](https://developers.cloudflare.com/email-service/get-started/send-emails/).
- **3 · Skip email** lets you sign in with a password. Recovery emails, invitations by email and email alerts require a sender.

Approve the resources and deployment. Save the printed OpenGateway URL. Back up `.wrangler/opengateway.json` and `.env.opengateway-worker.json` (plus `.env.agentmail.json` if you chose AgentMail) privately, separate from your database backup. Open `/admin` and sign in with the email and password you chose. [Cloudflare guide](docs/hosts/cloudflare.md#guided-install) · [Connect an app](#connect-an-app)

### Other hosts

Start with [Docker](docs/hosts/docker.md), [VM](docs/hosts/vm.md), [Railway](docs/hosts/railway.md), [Vercel](docs/hosts/vercel.md), [AWS](docs/hosts/aws.md), [Google Cloud](docs/hosts/gcp.md), [Azure](docs/hosts/azure.md) or [Fly.io](docs/hosts/fly.md). For a new installation, run `pnpm setup:admin` privately and supply the generated settings through your host’s secrets. [Environment variables](docs/configuration.md)

### Set up recovery before you sign out

With a sender configured, go to **Settings → Email → Send a test email** and check your inbox. Keep the dashboard open and try signing in with an email code in a private window. To reset a forgotten password, sign in with an email code, select your name and change your password under **Your account → Password** within 10 minutes of signing in. [Sign-in help and team access](docs/sign-in.md)

Configure spending warnings and recipients separately in **Alerts → New alert**. With routing enabled, the page is called **Alerts and limits**. [Change email providers](docs/email.md#change-email-service-in-settings) as your team grows.

## Optional routing

For centralized provider keys, model selection or limits on routed calls, [set up routing](docs/routing.md). Routing sends requests through OpenGateway, which processes the request content and contacts the provider. Existing routed integrations can continue to use it. **Never send an extra report for a routed request.** [Compatibility](docs/compatibility.md) · [Routing API](docs/envelope.md) · [Models](docs/tiers-and-catalog.md) · [Rules](docs/rules.md)

## More help

- [Dashboard](docs/dashboard.md) · [Alerts and limits](docs/budgets-and-alerts.md) · [Add a dashboard link to your admin area](docs/operating.md#link-from-your-admin-dashboard)
- [CLI](docs/cli.md) · [Local coding tool usage](docs/local-usage.md) · [Add a routing provider](docs/adding-a-provider.md)
- [Security](docs/security.md) · [Report a vulnerability](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Decisions](DECISIONS.md) · [Changelog](CHANGELOG.md) · [License](LICENSE)
