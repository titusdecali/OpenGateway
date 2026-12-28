# Set up OpenGateway with a coding agent

Open this repository in your coding agent. If you want to connect an app, also give the agent access to its project. Copy the entire block below.

**Enter secrets yourself in the dashboard or secret manager. Keep keys, passwords, setup codes and private logs out of chat.**

```text
Help me set up OpenGateway and verify what one app or feature spends on AI.
Read README.md and docs/integrating.md. Inspect the projects without opening
secret files. Ask only for missing decisions. Do the work you can and guide
me through private steps one at a time.

1. Establish scope. Am I installing a gateway, connecting to an existing
   one, or both? Confirm the host, first feature and USD budget as needed.
   Skip completed steps. Preserve data, secrets and unrelated changes.
   Ask before spending money, exposing a service publicly, changing live
   traffic, rotating keys or deleting anything. Explain the impact first.
   Never put secrets in chat, code, command arguments, history or screenshots.
   I handle logins, private logs and secret entry. Flag leaks without quoting them.

2. For a new install, follow docs/configuration.md and the matching guide
   in docs/hosts/. Check prerequisites, persistent storage, public URL,
   HTTPS for remote access and scheduled jobs. Help me generate and back up
   secrets privately. Never overwrite a master key. On Cloudflare, explain
   storing it in D1 versus a separate Worker secret before deployment.
   Show me where to find private logs before the first request. Check that
   GET /healthz returns HTTP 200 and {"ok":true}.

3. For first setup, guide me to /admin. I enter the latest one-time Setup
   code from startup logs (valid 24 hours), name, email and password of
   at least 10 characters. If sign-in appears unexpectedly, verify ownership
   before continuing. I add a provider key, allow a priced model, name the
   app and review the monthly limit ($20 default, blank for no app limit).
   The test can cost money. Confirm the result and saved limit. Remind me
   to save the one-time app key, gateway address and tested model choice.
   If I only want installation, explain how to connect an app later and stop.

4. For an app, reuse its single-app key or help me obtain one. Check that
   the client supports Chat Completions and a custom base URL. Explain any
   adapter needed. Configure the server with the URL ending in /v1 once,
   the app key in secure storage and an allowed model choice (cheapest can
   still cost money). Shared keys need X-GW-Namespace with the registered
   app name. Avoid duplicate retries. Test locally and keep a rollback path.

5. With approval, send one harmless message from the actual app. Find it
   in Calls by time and verify app, caller, provider, actual model, tokens
   and cost. Show me Overview → Spend by app and model → View these calls and
   Export CSV. Explain reported, estimated and incomplete USD amounts.
   Check Alerts and limits. Explain UTC resets, in-flight spending and the
   difference between an alert and a limit. Review docs/first-real-run.md
   before production. Summarize changes, URL, secret locations without
   values, rollback and remaining checks. Distinguish simulated results,
   wizard tests and verified app traffic.
```
