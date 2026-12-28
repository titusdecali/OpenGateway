# Security

With reporting, your app keeps provider credentials and sends only usage fields to OpenGateway. Optional routing introduces separate risks because OpenGateway receives the AI request and uses your provider credentials.

## Where your data goes

OpenGateway runs on infrastructure you control. It does not send analytics or a copy of your data to the OpenGateway team. Access to your hosting account, backups, database and dashboard is under your control.

| Destination | What it processes |
| --- | --- |
| Your deployment | Accounts, settings, hashed reporting keys, any optional encrypted provider keys and [call records](#what-is-logged). Cloud hosting means your host operates the infrastructure. |
| AI providers | Direct requests from your app or requests you route through OpenGateway, plus provider credentials for authentication. Model catalog updates also contact provider APIs. |
| Email provider | Recipient addresses, sign-in codes, invitations and alert details. This includes AgentMail if you choose it. |
| Optional features | A [judge model](rules.md) can receive prompt content. AI reports can send usage figures and names to the report model. Single sign-on and external key services contact their configured providers. |

Review the privacy and retention policies of the services you choose. Limit who can read logs, backups and email delivery history.

## What is stored, and how

| Secret | How it is stored | Notes |
|---|---|---|
| Provider keys (`sk-...`) | Encrypted with AES-256-GCM. Each key has its own random data key. The master key wraps the data key. The row's id and provider name are bound into the encryption, so a stolen row cannot be moved to another row or provider. | The admin API never returns a key. Only the last 4 characters are kept for display, and only when the key is 12 characters or longer. |
| Reporting keys (`ogr_...`) | Only a SHA-256 hash. | Allows writing usage for one app. Revoke in **Apps**. |
| Gateway tokens (`gw_...`) | Only a SHA-256 hash. | The token is shown once, in the answer that makes it. A lost token cannot be shown again. Make a new one. |
| Sessions (cookie and `gws_...`) | Only a hash. | A session lasts 12 hours and is not extended. |
| Sign-in codes and single sign-on state | Only a hash. | A code works once. |
| Master key | The guided Cloudflare install sets `GW_MASTER_KEY` as a Worker secret. Older or manual Workers without that setting can store the generated key in D1. | Protect the original key and database backups separately. Never replace a live master key without migrating the encrypted data. |

Whoever holds both the database and the master key can read every provider key. Keep them in different places. Back up the master key apart from the database. If you lose it, the stored provider keys are lost, and you add them again.

With a key store (AWS KMS or Google Cloud KMS), the gateway keeps each unwrapped data key in memory for 5 minutes (at most 500 keys) so a call needs no key-store request. A retired or deleted key row is dropped from that cache at once. Every key-store request has a 5 second time limit.

The dashboard only returns a provider key hint. Copy new OpenGateway app keys when issued. API responses use `Cache-Control: no-store`. Set clients to the final HTTPS OpenGateway URL because built-in clients refuse redirects on authenticated API requests.

## Reporting keys

During issuance, the dashboard stores a random request ID and app name in the tab’s session storage for recovery. The authenticated issuing session can retry the same request for ten minutes. The database stores hashes of the request identifier and key. Revocation immediately prevents recovery. After saving the key, the setup prompt remains available without revealing the key.

Treat a reporting key like a server secret. It cannot spend provider credits or read the dashboard. Anyone who obtains it can submit false usage for that app, affect alerts and consume storage. Revoke it in **Apps** if exposed. Use host rate controls on `POST /v1/usage` if needed. Scope them for peak traffic from your servers.

OpenGateway accepts only the [report fields](integrating.md) and checks for common credential patterns. These checks cannot tell whether an identifier contains private information. Generate random request IDs and keep app, provider, model and feature labels free of user content.

## What is logged

Reporting stores [the submitted usage fields](integrating.md#http-contract), app name, key ID, a digest to recognize duplicates and any calculated cost. Use a random request ID. Keep private data out of feature names, provider and model fields. The server rejects extra fields. A report is an assertion by your app. Anyone holding its key could distort spend, trigger alerts or fill storage. Keep it server-side and revoke it in **Apps** if exposed.

Routed calls also write a row, including rejected calls. A routed row can include the following fields.

- time, how long it took, and the status (`ok`, `rejected`, `failed`, `aborted`)
- the request id, namespace, tier, and `purpose`
- who called: the actor, the owner, and the token id (not the token)
- the provider, the label of the key used, the model, and every attempt with its status
- the input, output, and cached token counts, the cost, and where the cost came from
- the error code, your `metadata`, and the rule that blocked it or flagged it (the rule id, kind, action, and the judge's number)

A row **does not** hold the prompt, the answer, a provider key, or the text a rule matched.

**The gateway does not record prompts or answers in this release.** A namespace has a `log_text` flag and a `text_retention_days` value, and they are saved, but nothing reads them yet. Setting `log_text` does not turn recording on.

Keep private information out of user-supplied fields.

- `purpose` and `metadata` are stored as sent. Put ids in them, not names, not secrets, not prompt text. `metadata` is limited to 2 KB and `purpose` to 500 characters.
- New provider failures record a status and controlled summary. Older logs and backups may include provider error text. Restrict access and review their retention before sharing.

**Written reports send log numbers to a provider.** They are off by default. When an admin turns them on, a report or a question on the Overview page sends that page's numbers and names (namespaces, people, agents, models, spend, counts) to the provider of the report model. No prompt or answer text is sent. See [dashboard.md](dashboard.md).

Logs are deleted after 400 days by default. The shortest setting is 32 days. See [configuration.md](configuration.md).

Hosted gateways do not print sign-in codes. See the local development exception below.

## The `gw` tool

The session lives only in `session.json` (mode 0600). The tool refuses an `http://` OpenGateway URL unless the host is `localhost`, `127.0.0.1`, or `[::1]` (or you pass `--insecure-http`). It opens the browser without a shell and only for an address on the gateway's own host. The Python helper refuses redirects, so the token never goes to another address. The TypeScript helper turns off automatic OpenAI retries and preserves an explicit per-call request ID.

## Who can do what

- Viewers read logs, the overview, and reports. Logs show who called what, and the purpose and metadata, so give the viewer role to people who may see that.
- Engineers can make tokens for themselves within a grant, and send local usage.
- Only admins add reporting keys, provider keys, namespaces, users, rules, and caps.
- Turning a user off, or changing their role, ends their sessions at once. A token made by or for a user who is turned off stops working.

## Protect the first administrator email

The first administrator privately chooses their own email and password. The installer supplies a salted password hash to the host. No public signup or email proof is needed for this account, so check the email carefully and verify recovery before inviting others. Protect host settings and the email account. Changing the installer settings cannot reset or transfer an existing account.

A legacy private Node trial can use `GW_LOCAL_SETUP_KEY` with a loopback public URL. Without a sender, this mode prints sign-in codes to the console. Anyone with those logs could impersonate a member. Never expose this mode to other users.

## A gateway token can spend money

A token is a spending power. Whoever holds it can make calls that your provider accounts pay for, within the token's namespaces, tiers, and caps. Treat it like a provider key.

- Give each caller its own token. Revoke a token when a person leaves or a secret leaks.
- Keep lifetimes short for people (`gw token --ttl 8h`). Use `expiresInHours` for agents.
- Set `dailyCapUsd` and `monthlyCapUsd` on every token that can reach a paid model. Add cap rules for the namespace and for the whole business. See [budgets-and-alerts.md](budgets-and-alerts.md).
- Caps and alerts are real guards, but they count recorded spend only. Streams that failed or were left, and failed attempts that were billed before a fallback, are not counted. Calls still running are not counted. Also set a spending limit at each provider.
- The gateway has no limit on calls per second. Caps are measured in money, or in calls per hour, day, or month.

## What rules and the judge cannot guarantee

The rule block catches mistakes and obvious leaks. It does not stop a determined person. It reads message text only, checks the request and not the answer, and has the gaps listed in [rules.md](rules.md). A judge model can be wrong, and text in a prompt can try to steer it.

## Other protections

- A person who signs in for a terminal types the code into the page. The approve link carries no code, and lookups of a code are limited to 10 wrong tries per user per 10 minutes.
- The admin API refuses a request that changes something unless it carries the header `x-gw-csrf: 1`, and its `Origin`, if any, matches `PUBLIC_URL`. A `gws_` header session is exempt, because a browser cannot add that header to a request from another site.
- The dashboard is sent with `Content-Security-Policy`, `X-Content-Type-Options`, and `Referrer-Policy` headers, and cannot be put in a frame.
- Request bodies are limited to 4 KiB for `/v1/usage`, 10 MB for routing and 1 MB on the admin API.
- A model name or provider routing field sent by a caller cannot choose another model. On the OpenAI endpoint, only a list of known fields reaches the provider.
- A single sign-on attempt is tied to the browser that started it, works once, and ends after 10 minutes. A sign-in link opened in another browser is refused.
- A provider that sends an error or a half answer cannot make the gateway repeat its text to the caller. The caller gets a fixed message.
- Email sender errors are stored as an HTTP status or an error name. The provider's answer body is never stored, because it can repeat a credential.
- Package versions younger than 7 days are refused by the workspace's install settings. This lowers the chance of installing a freshly published malicious release.

## Known limits

- Sign-in limits count wrong tries per email and per caller address. On Node, set `GW_CLIENT_IP_HEADER` only when a proxy in front sets that header; with no proxy the socket address is used, and without a real address in front (such as behind a shared proxy that sends no header) all callers share one count.
- Prompts and answers are sent to the provider you choose. They leave your network. Check each provider's data terms.
- A provider with a short or odd key (under 12 characters) shows no last 4 characters.
- The `free` tier can pick a model that is free because it has price 0 and 0. An admin can set that price by hand. Check it.
- No judge model has been called in a real run, and the Anthropic header and Google's output limit field are taken from documentation. See `docs/first-real-run.md`.
- Local agent usage is reported by each machine and can be wrong. It is never counted in spend or caps.

## Report a problem

Do not open a public issue for a security problem. Open a private security advisory on the project's GitHub repository: go to the repository, choose **Security**, then **Report a vulnerability**. Say what you found, how to reproduce it, and which version. Do not put a real key or real customer data in the report.
