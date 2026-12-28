# Choose an OpenGateway prompt

**Copy one block** into your coding agent. Your app can already use AI before you install OpenGateway. The question is whether you can open **your own OpenGateway dashboard**.

| I want to… | Copy this prompt | Open this project |
| --- | --- | --- |
| Start from scratch and see my app’s spend | [Install and connect](#install-opengateway-and-connect-my-app) | Your app |
| Deploy a dashboard for my team | [1. Install only](#1-install-opengateway) | OpenGateway |
| Track an app in an existing dashboard | [2. Connect an app](#2-connect-my-app) | Your app |
| Upgrade an existing installation | [3. Update](#3-update-opengateway) | Your OpenGateway deployment |
| Track a new feature in a connected app | [4. Add a new AI call](#4-add-a-new-ai-call) | Your app |

Keep passwords, reporting keys, verification codes and provider credentials out of chat. Your **OpenGateway URL** is the origin, for example `https://ai.example.org`. The dashboard is at `/admin`. Your app continues using its original AI provider URL.

## Install OpenGateway and connect my app

**First installation and first app.** Use this in the app that makes AI requests.

```text
Set up self-hosted OpenGateway reporting for this app. Read README.md, docs/integrating.md and skills/opengateway-reporting/SKILL.md at https://github.com/titusdecali/OpenGateway. Use the same reviewed commit throughout.

Check for an existing installation first. Reuse it if present and preserve its database, settings and keys. For a new installation, use a separate checkout and default to the guided Cloudflare setup. Explain resources, costs and email options. Ask before provisioning, changing DNS, sending email, deploying or making paid requests.

Prepare the environment and give me the exact directory and command to run privately (pnpm setup:cloudflare on Cloudflare). I choose the admin email and password. Explain the free AgentMail option without a custom domain. I handle sender verification privately. Never inspect my inbox or secret files, or ask me to paste credentials or codes into chat.

Check /healthz and give me the exact /admin link. Guide me through signing in, checking email recovery and setting up alerts. Tell me what remains disabled. In Apps, reuse the app’s existing reporting setup or guide me through creating a reporting key. I store OPENGATEWAY_URL (HTTPS origin only) and OPENGATEWAY_REPORT_KEY on the app server without showing you the key.

Install the OpenGateway reporting skill in this project and add a reminder to its agent instructions. Inventory server-side AI calls, including background jobs, streams, retries and fallbacks. Keep provider URLs, keys, models and behavior unchanged. Use one shared background reporter. Start with one feature, then cover the remaining paths.

Choose stable, descriptive feature names for each operation. Show me the mapping from code paths to dashboard names. Report the actual provider, returned model, usage, latency, status and reliable USD cost when available. Keep estimates distinct and missing costs unknown. Exclude prompts, responses, personal data and secrets.

Send one report per observable provider attempt. Reuse the same request_id when retrying delivery. Never add a report for a call already routed through OpenGateway. Reporting failures must not interrupt AI calls.

Test with mocks, including streaming, failed delivery and duplicate retries. With my approval, verify one real call in Calls and Overview. Summarize coverage, missing usage, pricing gaps, tests and rollback. Give me the dashboard link and restrict any in-app link to authorized staff.
```

## 1. Install OpenGateway

**Dashboard only.** Use this in an OpenGateway checkout. Send each developer [prompt 2](#2-connect-my-app) after deployment.

```text
Prepare a new self-hosted OpenGateway dashboard. Follow this version's
README.md, docs/hosts guide and docs/email.md. If an installation already
exists, stop and identify the existing OpenGateway URL. Preserve its data.

Recommend a host, defaulting to Cloudflare. Explain costs and sender
choices including free AgentMail without a domain. Ask before creating
resources, changing DNS, sending email or deploying. Give me the exact
private terminal command and working directory for pnpm setup:cloudflare
or pnpm setup:admin on other hosts. I choose my admin email, password
and sender, complete any email provider verification and keep backups.
Never read or request secrets, passwords, email codes or inbox access.

Verify /healthz and scheduled jobs. Give me the OpenGateway URL and
/admin link. I sign in with my password. Help me verify email recovery
and explain how to set alert recipients, create app reporting keys,
store backups and install updates. Highlight missing checks. Do not
configure model routing, request AI keys or make AI calls.
```

## 2. Connect my app

**Dashboard already running.** In **Apps → Create reporting key**, create a key for this app unless one is already configured. Save it directly to your app’s server secrets.

```text
Connect this app to my existing OpenGateway dashboard using reporting.
Read docs/integrating.md and skills/opengateway-reporting/SKILL.md from
the matching version of https://github.com/titusdecali/OpenGateway.
Install that skill for this project and add a reminder to the existing
agent instructions. Do not deploy another dashboard or change AI routing.

Check OPENGATEWAY_URL and OPENGATEWAY_REPORT_KEY are configured on the
server without reading or printing their values. Guide me to set missing
values privately. Inventory server calls, scheduled jobs, retries,
fallbacks and streams. Reuse a shared asynchronous helper, starting with
one feature. Cover each visible provider attempt once, excluding requests
already routed through OpenGateway. Use short, stable feature names.
Report the contacted provider ID (openrouter, zenmux, etc.) separately
from the returned model. Include usage, status, duration and accurate
USD charge or a clearly identified estimate. Omit unknown values.
Never send user content, raw errors, credentials or identifying labels.

Preserve provider calls and response timing. Bound delivery time, retry
the same report with the same ID, and count dropped reports safely.
Test with mocks including streaming, retries and tracking outages. Ask
before deployment or paid tests. Verify an approved event in Calls and
Overview for the correct app, feature, provider, model, tokens and spend.
List remaining gaps and show me how to disable reporting independently.
```

[Manual integration](docs/integrating.md) · [Missing calls](docs/integrating.md#if-the-first-call-fails) · [Read costs](docs/costs.md)

## 3. Update OpenGateway

**New software version only.** Keep the existing dashboard, apps and history.

```text
Update my existing OpenGateway installation in place. Read the upgrade
section of docs/operating.md and CHANGELOG.md in
https://github.com/titusdecali/OpenGateway. Identify my version, host,
database, custom configuration and deployment triggers. Compare against
the latest stable release or reviewed upstream commit. Stop if current.

Keep my OpenGateway URL, database, master key, secrets, users, reporting
keys, routed apps, spend history, limits, email and scheduled jobs.
Never run a new installer. Keep credentials out of chat and Git. Confirm
a backup and rollback plan. Review migrations and test in isolation.
Ask before deployment or paid calls. Verify /healthz, sign-in, history,
scheduled jobs and existing integrations after the update. If first-time
setup appears, stop and check the database binding. Report versions,
checks, gaps and rollback steps.
```

[Manual update and rollback](docs/operating.md#upgrade-an-existing-installation)

## 4. Add a new AI call

**Already reporting from this app.** [Install the skill](README.md#keep-new-ai-calls-covered) once. Include this instruction with your feature request.

```text
Use $opengateway-reporting for the new AI calls. Reuse our app's
reporting helper and key. Give each operation a stable feature name.
Verify one event per provider attempt, including fallback and streaming
paths. Show the expected feature, provider, model and cost source.
Keep AI behavior unchanged during a reporting outage.
```
