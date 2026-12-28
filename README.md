# OpenGateway

**See what each AI feature costs.** OpenGateway is a self-hosted dashboard for AI usage. See which app made a call, which feature triggered it, which provider and model handled it, how many tokens it used and what it cost in USD.

## 100% DATA PRIVACY

**Deploy OpenGateway on servers you choose and control.** Your usage records stay on your infrastructure. OpenGateway has no built-in telemetry. We don’t receive, store or track your data.

**No AI provider API keys are required to set up OpenGateway reporting.** Your app keeps calling its AI providers directly. It uses a write-only reporting key from your installation to send usage and cost data in the background. Provider keys, prompts and responses stay out of OpenGateway.

Your host and any optional services you enable, such as email alerts, process the data you share with them. [See where your data goes](docs/security.md#where-your-data-goes).

[![OpenGateway Overview showing recorded spend and the apps and models behind it](docs/screenshots/overview.jpg)](docs/screenshots/overview.jpg)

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

1. Sign in at **your OpenGateway URL + `/admin`**. Open **Apps**, enter a short name like `support` and choose **Create reporting key**.
2. Set `OPENGATEWAY_URL` (for example, `https://ai.example.org`) and `OPENGATEWAY_REPORT_KEY` on the app’s server. Keep the key private. It can submit usage for that app, but cannot call models or read the dashboard.
3. Use **Copy setup prompt** in **Apps** for an agent handoff without secrets, or [add a background report](docs/integrating.md) where your server already calls AI. Keep the existing provider, keys, model and base URL. Report one event per provider attempt, including retries, streams and fallbacks.

[![Apps page for creating and managing reporting keys](docs/screenshots/apps.jpg)](docs/screenshots/apps.jpg)

After the first report, **Apps** shows the feature, provider, model and cost. Use **Setup prompt** beside the app to reopen the instructions without creating a new key.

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

- **Reported spend** depends on the usage your app sends. Supply actual USD charges when available. Estimates can use app pricing or matching prices in your installation. Missing prices can leave costs unknown. Check your provider for remaining credits and final charges.
- **Alerts** can warn you after usage arrives. Reporting cannot block the next call. Use your provider’s spending controls for direct requests.
- **Coverage** depends on delivery. If OpenGateway is unavailable, AI requests should still succeed. Retry the same report in the background and monitor missed deliveries. [Production checklist](docs/first-real-run.md)

## Set it up for your company

### Install on Cloudflare

For a **new** installation, use a private terminal with Node.js 22+, pnpm and your Cloudflare account. You can use a Workers address without buying a domain.

```sh
git clone https://github.com/titusdecali/OpenGateway.git
cd OpenGateway
pnpm install
pnpm exec wrangler login
pnpm setup:cloudflare
```

Enter your administrator email and choose a password privately. **There’s no OpenGateway setup code.** Choose a sender for recovery and alerts.

- **1 · AgentMail** provides a free starter address without your own domain. AgentMail verifies your email during provisioning. Enter its code privately in the terminal. [Limits and alternatives](docs/email.md#free-sender-without-a-domain)
- **2 · Cloudflare** uses a sending domain you control.
- **3 · Skip email** lets you sign in with a password. Recovery emails, invitations by email and email alerts require a sender.

Approve the resources and deployment. Save the printed OpenGateway URL. Back up `.wrangler/opengateway.json` and `.env.opengateway-worker.json` privately, separate from your database backup. Open `/admin` and sign in with the email and password you chose. [Cloudflare guide](docs/hosts/cloudflare.md#guided-install) · [Connect an app](#connect-an-app)

### Other hosts

Start with [Docker](docs/hosts/docker.md), [VM](docs/hosts/vm.md), [Railway](docs/hosts/railway.md), [Vercel](docs/hosts/vercel.md), [AWS](docs/hosts/aws.md), [Google Cloud](docs/hosts/gcp.md), [Azure](docs/hosts/azure.md) or [Fly.io](docs/hosts/fly.md). For a new installation, run `pnpm setup:admin` privately and supply the generated settings through your host’s secrets. [Environment variables](docs/configuration.md)

### Set up recovery before you sign out

Verify delivery from **Settings → Email**. Test sign-in with an email code in a private browser window while your main session stays open. If you forget your password, sign in with an email code and open **Your account → Password** within 10 minutes. [Sign-in help and team access](docs/sign-in.md)

Configure spending warnings and recipients separately in **Alerts → New alert**. With routing enabled, the page is called **Alerts and limits**. [Change email providers](docs/email.md#change-email-service-in-settings) as your team grows.

## Optional routing

For centralized provider keys, model selection or limits on routed calls, [set up routing](docs/routing.md). Routing sends requests through OpenGateway, which processes the request content and contacts the provider. Existing routed integrations can continue to use it. **Never send an extra report for a routed request.** [Compatibility](docs/compatibility.md) · [Routing API](docs/envelope.md) · [Models](docs/tiers-and-catalog.md) · [Rules](docs/rules.md)

## More help

- [Dashboard](docs/dashboard.md) · [Alerts and limits](docs/budgets-and-alerts.md) · [Add a dashboard link to your admin area](docs/operating.md#link-from-your-admin-dashboard)
- [CLI](docs/cli.md) · [Local coding tool usage](docs/local-usage.md) · [Add a routing provider](docs/adding-a-provider.md)
- [Security](docs/security.md) · [Report a vulnerability](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Decisions](DECISIONS.md) · [Changelog](CHANGELOG.md) · [License](LICENSE)
