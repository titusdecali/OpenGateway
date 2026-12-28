# Choose an OpenGateway prompt

Copy **one** code block. Enter passwords, verification codes and keys privately.

| What do you want to do? | Which project to open in your coding agent |
| --- | --- |
| [First time · Install OpenGateway and connect my app](#install-opengateway-and-connect-my-app) | Your app’s project |
| [Install OpenGateway only](#1-install-opengateway) | A new OpenGateway checkout |
| [Connect an app to an existing OpenGateway installation](#2-connect-my-app) | The app that makes the AI calls |
| [Update OpenGateway to a newer version](#3-update-opengateway) | Your existing OpenGateway deployment project |

## Install OpenGateway and connect my app

**Use this if your app makes AI calls and your team hasn’t installed OpenGateway yet.** This single prompt covers both tasks. Paste it into your app’s project.

```text
Set up OpenGateway and connect this app so I can see AI costs by
feature, provider and actual model. Work from this app’s repository.

Read README.md and SETUP_PROMPT.md from
https://github.com/titusdecali/OpenGateway. Follow the installation
and app integration prompts in that file in order. Skip the update
prompt. Check for an existing OpenGateway deployment first. If one
exists, reuse it and go straight to connecting this app.

For a new installation, use a separate OpenGateway checkout. Help me
choose a host and verify owner sign-in and password recovery. Keep
secrets and codes out of chat and Git. Ask before creating accounts,
spending money, changing DNS, deploying publicly or routing live traffic.

Ask which email address I can open for my first administrator account.
Wait for my answer. Do not infer it from Git, Cloudflare or the sender.
After deployment, tell me the OpenGateway URL and the exact email I
confirmed. Hand control to me and STOP until I confirm I am signed in.
Do not request, read, enter or resend a setup code, inspect my inbox,
fill my password, or call setup endpoints. If a code was requested
already, tell me to check that address first. I complete signup myself.

Once setup works, return to this app. Reuse the scoped app key if
suitable. Map AI requests to meaningful feature names. Connect one
compatible feature first and preserve its model and behavior. Test
with simulated responses, then verify an approved request from the
actual app in Calls and the spend breakdown. Report the OpenGateway
URL, what was verified, any untracked costs and how to roll back.
```

---

## 1. Install OpenGateway

**Use this if you only want to deploy OpenGateway.** It creates the dashboard and first admin account. Your app’s code stays unchanged.

Choose an email you can open and have access to your host. Keep credentials private. A provider key is needed for the AI test, which may cost money.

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
For guided Workers setup help me back up .env.opengateway-worker.json
in a password manager separately from D1. Never display the contents.

Ask which email address I can open for my first administrator account.
Wait for my answer. Do not infer it from Git, Cloudflare or the sender.
After deployment, tell me the OpenGateway URL and the exact email I
confirmed. Hand control to me and STOP until I confirm I am signed in.
Do not request, read, enter or resend a setup code, inspect my inbox,
fill my password, or call setup endpoints. If a code was requested
already, tell me to check that address first. I complete signup myself.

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

Verify GET /healthz returns 200 and {"ok":true}. At the handoff,
explain that I use Send setup code myself at /admin. The OpenGateway
code proves I control my email. It differs from the AgentMail code.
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
app key, OpenGateway URL and model choice privately.

Ask what thresholds and recipients I want in Alerts and limits.
Test delivery does not create alert rules.
Finish with the dashboard URL, verified results, outstanding checks,
backup and update steps, and what I need for the app prompt.
Do not change my app or route live traffic in this step.
```

---

## 2. Connect my app

**Use this when OpenGateway is already running and you want to track this app’s AI calls.** If your team hasn’t installed OpenGateway, use the [all-in-one prompt](#install-opengateway-and-connect-my-app) instead.

Open the project that makes the AI requests. Ask your admin for the **OpenGateway URL** and a scoped app key, or reuse the one you saved during setup. Store the key in your server’s secret manager.

| Which URL? | Example |
| --- | --- |
| OpenGateway URL | `https://ai.example.com` |
| Dashboard for signing in | `https://ai.example.com/admin` |
| API base URL for your app | `https://ai.example.com/v1` |

```text
Connect my app to OpenGateway so I can see AI spending by feature,
provider and actual model. Work in this app's repository. Ask for
the OpenGateway URL if missing. Read docs/integrating.md and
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

Before rollout compare the direct route and OpenGateway from the
actual app backend, using the same model and request. Check regional
availability, time to first token, total latency and errors. Keep
the current route if the provider refuses the new request path.

Extend verified changes to other compatible features in scope.
If there is an internal admin area, offer a configurable admin-only
link to /admin without credentials. Document the feature names,
tested coverage, untracked routes, remaining checks and rollback.
Distinguish simulated tests, wizard tests and verified app traffic.
```

**Done when** a request from the app appears under the intended feature and actual model. A successful wizard test alone only verifies the gateway’s connection to the provider.

[Missing a call?](docs/integrating.md#if-the-first-call-fails) · [Read the cost breakdown](docs/costs.md) · [Production checks](docs/first-real-run.md)

---

## 3. Update OpenGateway

**Use this when you already run OpenGateway and want a newer version.** Open the project that deploys OpenGateway. You don’t need to reconnect your apps.

```text
Update my existing OpenGateway installation in place. Read the
upgrade section of docs/operating.md and CHANGELOG.md in
https://github.com/titusdecali/OpenGateway.

Identify my current deployment, version, host, database, custom
configuration and automatic deployment triggers. Compare the running
version with the latest stable release or reviewed upstream commit.
If already current, report that and stop. Never run first-time setup,
create another database or claim another owner account.

Preserve the OpenGateway URL, database, master key, secrets, users,
app keys, spend history, limits, email configuration and scheduled
jobs. Keep credentials out of chat and Git. Confirm a recoverable
backup and rollback plan. Review migrations and test the new version
in isolation. Ask before deploying publicly or making paid calls.

Update the same service. Verify /healthz, dashboard sign-in, existing
apps and history, scheduled jobs and an approved app request. If the
dashboard asks for a first owner, stop and check the database binding.
Report the old and new versions, checks, any gaps and rollback steps.
```

[Manual update and rollback instructions](docs/operating.md#upgrade-an-existing-installation)
