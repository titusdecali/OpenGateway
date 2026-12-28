# Set up OpenGateway with AI

| Where are you starting? | Copy this prompt | Where to paste it |
| --- | --- | --- |
| I need a gateway | [1 · Install OpenGateway](#1-install-opengateway) | Your coding agent in the OpenGateway repository |
| I have a gateway URL | [2 · Connect my app](#2-connect-my-app) | Your coding agent in your app’s repository |

**Doing both?** Run 1 first. Once the dashboard works, switch to your app project and run 2. Reuse the app key created in setup.

Use the copy button on **one code block**. Enter keys, passwords and codes privately. Your agent can help without seeing them.

## 1. Install OpenGateway

Have access to your host and owner inbox. Keep credentials private. A provider key is needed for the AI test, which may cost money.

```text
Install OpenGateway and help me verify it. Work in the OpenGateway
repository. Read README.md, docs/configuration.md and the relevant
guide in docs/hosts/. Do the work you can. Walk me through private
steps one at a time.

Check for an existing installation first. If found, preserve its
database, keys and configuration. Verify the URL and skip first setup.
For a new installation, help me choose local Docker or a host, check
prerequisites and set up persistent storage, backups and scheduled jobs.
Use HTTPS for remote access. Ask before spending money, exposing a
service publicly, changing DNS or replacing existing resources.

Keep credentials, setup codes and private files out of chat and Git.
I handle sign-in, secret entry and inbox verification privately.
Help me back up the master key. On Cloudflare explain that the guided
install stores it in D1 and offer the separate secret option first.

Read docs/email.md. Prefer a free @agentmail.to address for a new
small installation without a sender. No custom domain is required.
Explain that AgentMail processes recovery codes and alert content,
the daily quota and initial recipient limits. Ask before creating
an account or sending verification mail. Use pnpm setup:cloudflare
option 1 for a new Worker, pnpm setup:email elsewhere. I enter the
six-digit provider code privately. Protect .env.agentmail.json.
For existing AgentMail accounts, use the current credentials, never
repeat signup. On other hosts guide me through setting the three
private host settings. If I already have a sender, reuse it. Use
Cloudflare native email only if I choose my own sending domain.
Keep all provisioning files private. Use Mailpit only for local trials.

Verify GET /healthz returns 200 and {"ok":true}. Guide me to /admin
and Send setup code. I enter the emailed code and password privately.
If a fresh install shows Sign in, stop and verify ownership. Keep my
session open while I verify email sign-in in a private window. Explain
how to change a forgotten password and set an alert for active members.
If using AgentMail, show me Settings → Email → Change email service.
Explain when to switch to Resend or Postmark, how to verify the new
sender before switching and how to return to AgentMail. Keep my starter
credentials on the host. Do not switch services as part of this tour.
Flag any unverified delivery before shared use.

Help me add a provider, choose a priced model and name one feature.
Review the monthly USD limit with me ($20 default, blank for no app
limit). Get approval before sending the potentially paid wizard test.
Confirm its result and the saved limit. Remind me to save the one-time
app key, gateway address and model choice privately.

Ask what thresholds and recipients I want in Alerts and limits.
Test delivery does not create alert rules.
Finish with the dashboard URL, verified results, outstanding checks,
backup and update steps, and what I need for the app prompt.
Do not change my app or route live traffic in this step.
```

**Ready for prompt 2?** You can open the dashboard, the wizard test succeeded and you saved the key. If an admin already provided those settings, you can start directly below.

## 2. Connect my app

Open the project that **makes the AI requests**. Give the agent your gateway URL and access to the [integration guide](docs/integrating.md). If the agent cannot browse, provide a local checkout of OpenGateway. Set the app key privately in your server’s secret store.

```text
Connect my app to OpenGateway so I can see AI spending by feature,
provider and actual model. Work in this app's repository. Ask for
the gateway URL if missing. Read docs/integrating.md and
docs/compatibility.md in https://github.com/titusdecali/OpenGateway
or its local checkout. Do not install a second gateway.

Find AI calls in the app, workers, jobs and scripts, including retries,
fallbacks and caches. Map each distinct operation to a clear, stable
name such as support.chat or support.summary. Separate environments.
Keep customer data, prompts, model names and secrets out of labels.
Show which calls can be tracked and which must stay on existing routes.

Implement one low-risk feature first behind a reversible switch.
Preserve exact models, provider preferences, response formats,
streaming, timeouts, caching and retry behavior. Check the actual
outgoing request. OpenRouter provider and reasoning objects are not
forwarded. Leave incompatible routes unchanged and explain the gap.
Do not add retries, duplicate paid calls or change customer pricing.

Reuse the wizard's scoped app key if appropriate. I enter secrets
privately. Never read or print secret values, commit them or expose
them to clients. Use the server-side base URL ending in /v1 once.
Shared keys need X-GW-Namespace with the registered feature name.
Use an allowed exact model when routing must stay fixed.

Test locally with simulated responses, including failures, missing
usage, cache hits and rollback. Compare behavior and latency. Ask
before spending money, switching production traffic or setting caps.
With approval, send one harmless request from the actual app. Verify
Calls and Overview → Spend by app and model for the same time window.
Compare provider activity when available. Distinguish reported,
estimated, incomplete and unknown costs. Flag unmeasured attempts.

Extend verified changes to other compatible features in scope.
If there is an internal admin area, offer a configurable admin-only
link to /admin without credentials. Document the feature names,
tested coverage, untracked routes, remaining checks and rollback.
Distinguish simulated tests, wizard tests and verified app traffic.
```

**Done when** a request from the app appears under the intended feature and actual model. A successful wizard test alone only verifies the gateway’s connection to the provider.

[Missing a call?](docs/integrating.md#if-the-first-call-fails) · [Read the cost breakdown](docs/costs.md) · [Production checks](docs/first-real-run.md)
