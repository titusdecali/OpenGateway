# Configuration

For whoever installs the gateway: every environment variable, and how first-time setup, provider keys, namespaces, users, and tokens work. The gateway has two kinds of settings. Environment variables are read when the process starts. They hold secrets and things that differ between machines. Everything else is set in the dashboard at `/admin` (or the admin API) and kept in the database.

Change an environment variable, then restart the gateway. The gateway checks all of them before it opens the database. A wrong value stops the start with one message that names the variable. The message never prints the value.

## Environment variables

Node deployments need `DATABASE_URL` and `GW_MASTER_KEY`. For a new installation, set the administrator email and password hash in your host’s secrets. Email delivery is optional for password sign-in.

| Variable | Needed | What it is |
|---|---|---|
| `DATABASE_URL` | yes | `postgres://user:pass@host:5432/db` for production, or `sqlite:./gateway.db` for a trial. If the database sits behind a transaction-mode pooler (PgBouncer, Supabase's pooled port), add `?pgbouncer=true`. The gateway then turns off prepared statements and removes that value from the URL. A password with special characters must be URL-encoded. |
| `GW_MASTER_KEY` | yes | Encrypts the provider keys you store. Make one with `openssl rand -base64 32`. It is 32 random bytes in base64. A key service can hold it instead: `aws-kms:<key ARN>` or `gcp-kms:<key resource name>`. See below. |
| `PORT` | no | The port to listen on. Default `8787`. |
| `GW_OWNER_EMAIL` | first setup | The email the first admin chose in the private installer. Use an inbox that person controls. |
| `GW_OWNER_PASSWORD_HASH` | first setup | The installer’s salted password hash. Treat it as a secret. Existing accounts keep their current passwords. |
| `GW_LOCAL_SETUP_KEY` | private development only | Node with a loopback `PUBLIC_URL` and no owner variable. Generate a random key with `openssl rand -hex 32` and enter it privately at signup. Never use on a shared host. |
| `PUBLIC_URL` | for links, SSO and CLI | Canonical HTTPS OpenGateway URL, without a path. |
| `EMAIL_FROM` | for email | The From address of sign-in and alert emails: `alerts@example.com` or `Name <alerts@example.com>`. |
| `AGENTMAIL_API_KEY` | one email sender | [Free assigned sender](email.md#free-sender-without-a-domain) with `EMAIL_FROM` set to the AgentMail inbox. |
| `RESEND_API_KEY` | one email sender | Send email through Resend. |
| `POSTMARK_SERVER_TOKEN` | one email sender | Send email through Postmark. |
| `SMTP_URL` | one email sender | `smtp://user:pass@host:587`, or `smtps://` for TLS. Not available on Cloudflare Workers. |
| `SES_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` | one email sender | Send email through Amazon SES. `SES_REGION` turns it on. The other two are then required. The session token is optional. |
| `OIDC_GOOGLE_CLIENT_ID`, `OIDC_GOOGLE_CLIENT_SECRET` | optional | Sign in with Google. See [sign-in.md](sign-in.md). |
| `OIDC_MICROSOFT_TENANT`, `OIDC_MICROSOFT_CLIENT_ID`, `OIDC_MICROSOFT_CLIENT_SECRET` | optional | Sign in with Microsoft. The tenant must be one tenant ID or domain. `common`, `organizations`, and `consumers` are refused. |
| `OIDC_OKTA_DOMAIN`, `OIDC_OKTA_CLIENT_ID`, `OIDC_OKTA_CLIENT_SECRET` | optional | Sign in with Okta. The domain has no `https://`. |
| `CRON_SECRET` | optional | At least 32 characters. Turns on `POST /internal/jobs` for a scheduler outside the process. See the host pages in [hosts/](hosts/). |
| `GW_CLIENT_IP_HEADER` | optional, Node only | The header name a proxy in front sets with the visitor's real address, for example `x-forwarded-for`. Set this only when such a proxy is actually there. With none set, the gateway uses the socket address; behind a proxy that sends no such header, every caller then shares one address and one sign-in rate limit. Cloudflare Workers and Vercel detect the address another way and ignore this variable. |
| `GCP_SERVICE_ACCOUNT_JSON` | with `gcp-kms:` | The text of a service account key file. |
| `GW_OLD_MASTER_KEY` | only when rotating | The old master key value, used only by the rotate command. Remove it afterwards. |
| `GW_DEV_FAKE_PROVIDER` | never in production | `1` adds a fake provider for local trials. The server prints a warning. |

Configure [one sender](email.md) for recovery, invitations and spending alerts. Host variables take precedence over Settings except for a [verified replacement for the AgentMail starter](email.md#change-email-service-in-settings). Saved dashboard secrets are encrypted with the master key.

Email sender order, when more than one is set: AgentMail, Resend, Postmark, SMTP, SES. Only the first one found is used. If a sender is set but `EMAIL_FROM` is not, the server prints a warning and alerts are recorded without email.

Each variable group is all or nothing. For example, setting `OIDC_GOOGLE_CLIENT_ID` without the secret stops the start and names the missing variable. Setting any sign-in provider without `PUBLIC_URL` also stops the start.

Hosts that cannot hold a `.env` file keep the same variables in their own secret store. See [hosts/](hosts/).

### Master key from AWS KMS or Google Cloud KMS

With `GW_MASTER_KEY=aws-kms:<key ARN>`, the gateway asks KMS to wrap and unwrap the key that protects each stored secret. Set `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` (and `AWS_SESSION_TOKEN` if you use temporary credentials). With `GW_MASTER_KEY=gcp-kms:<key resource name>`, set `GCP_SERVICE_ACCOUNT_JSON`. The service account needs to encrypt and decrypt with that key.

### Change the master key

Stop the gateway, or accept that calls during the run use the old key. Then run:

```
GW_OLD_MASTER_KEY=<old value> GW_MASTER_KEY=<new value> DATABASE_URL=<same url> \
  pnpm --filter @ai-gateway/gateway rotate-master-key
```

Both values take the same forms as `GW_MASTER_KEY`. The command re-wraps every stored provider key. It prints "Done" at the end. Then start the gateway with the new `GW_MASTER_KEY` and remove `GW_OLD_MASTER_KEY`. If it stops half way, run it again. Rows already moved are skipped.

If you lose the master key, stored provider keys cannot be read. Add them again in the dashboard.

## First-time setup

1. In your own terminal, use the [guided Cloudflare installer](hosts/cloudflare.md#guided-install) or run `pnpm setup:admin` for a new installation on another host. For the latter, import the two settings from `.env.opengateway-admin` as host secrets before first start. Keep this file private. No account setup code is needed.
2. Open your OpenGateway URL followed by `/admin`. Sign in with the administrator email and password. [Verify email recovery](sign-in.md#confirm-recovery-before-inviting-anyone).
3. In **Apps**, create a reporting key and [connect the app’s server](integrating.md). The app keeps its existing provider keys. No routing configuration is needed.

## Optional routing setup

For [routed requests](routing.md), open **Apps → Optional routing and spending limits → Set up routing** after signing in.

1. Decide which providers and models may be used.
2. Add the provider key. It is stored encrypted and never shown again. Only its last 4 characters show.
3. Choose the models: allow all of them, or choose one by one. The gateway gets each provider's model list and prices first. See [tiers-and-catalog.md](tiers-and-catalog.md).
4. Connect the first app. This makes a namespace and a gateway token for it, and sends one test call. See [envelope.md](envelope.md).

The same steps through the admin API, signed in with a session from [cli.md](cli.md) or a browser cookie:

```
curl -X POST https://gateway.example.com/admin/api/keys \
  -H "Authorization: Bearer gws_..." -H "Content-Type: application/json" \
  -d '{"provider":"openrouter","label":"main","secret":"sk-..."}'
```

Expected, status 201: the key's `id`, `provider`, `label`, `last4`, and `status: "active"`. The secret is not in the answer.

```
curl -X POST https://gateway.example.com/admin/api/sync -H "Authorization: Bearer gws_..." -H "Content-Type: application/json" -d '{}'
curl -X POST https://gateway.example.com/admin/api/namespaces -H "Authorization: Bearer gws_..." -H "Content-Type: application/json" -d '{"name":"billing.invoice-summary"}'
```

The sync answer lists each provider with `ok`, `added`, `updated`, and `retired` counts. If a provider shows `ok: false`, its `error` says why (usually a wrong key or no network).

## Provider keys

- Providers: `openrouter`, `openai`, `zenmux`, `google`, `anthropic`. `GET /admin/api/providers` lists them.
- You can add more than one key per provider. When one key is active, calls use it.
- To change a key without a gap, add the new key, then set the old one to **draining** with a number of hours. Routing uses the new key. After the drain time passes, the daily job retires the old key. **Retire** stops a key at once. **Delete** removes the row.
- A key that cannot be decrypted (wrong master key) is skipped. The call moves to the next model, and the log shows the failed attempt.

## Namespaces

A namespace names a feature or project. Calls, spend, caps, alerts, and rules are tracked per namespace. A dot makes a child: `billing.invoice-summary` is inside `billing`. A rule or cap on `billing` covers both. Names that start with `gateway` are reserved. The gateway uses `gateway.rules` for the cost of rule checks and `gateway.insights` for the cost of written reports.

Each namespace has a `log_text` flag and a `text_retention_days` value. They are stored, but the gateway does not record prompts or answers yet. See [security.md](security.md).

## Users and roles

| Role | May do |
|---|---|
| `viewer` | Read logs, the overview, and reports. |
| `engineer` | Everything a viewer can, make tokens for themselves within their grant, send local usage, and revoke their own tokens. |
| `admin` | Everything, including keys, namespaces, users, rules, caps, and settings. |

Add users on **Access > People**, or `POST /admin/api/users` with `{ "email", "name", "role" }` (`note` is optional, added to the invite). A user can sign in only after an admin adds them. A person who has not signed in yet shows "Never signed in" in the list. Turning a user off, or changing their role, ends their sessions at once.

Adding, turning off or on, or changing the role or grant of a person tells them: with an email sender set up, an email; without one, a message the admin can copy and send. An admin never gets told about a change to their own account, and a turned-off person is told only that they were turned off. See [sign-in.md](sign-in.md).

A **grant** limits what an engineer can put in a token they make for themselves: namespaces, tiers, and the longest lifetime in hours. An admin sets it with `PUT /admin/api/users/<id>/grant`:

```
curl -X PUT https://gateway.example.com/admin/api/users/<id>/grant \
  -H "Authorization: Bearer gws_..." -H "Content-Type: application/json" \
  -d '{"allowedNamespaces":["billing.*"],"allowedTiers":null,"maxTtlHours":12}'
```

`allowedTiers: null` means every tier.

## Gateway tokens

A token is what callers send in `Authorization: Bearer gw_...`. Only its hash is stored. The value is shown once, in the answer that creates it. An admin makes any token:

```
curl -X POST https://gateway.example.com/admin/api/tokens \
  -H "Authorization: Bearer gws_..." -H "Content-Type: application/json" \
  -d '{
    "label": "billing bot", "actorType": "agent", "actorId": "billing-bot", "ownerId": "<user id>",
    "allowedNamespaces": ["billing.*"], "allowedTiers": ["cheapest","fast-cheap"],
    "dailyCapUsd": 5, "monthlyCapUsd": 100, "expiresInHours": 720
  }'
```

- `actorType` is `human` or `agent`. For a human token, `actorId` is a user id (from `GET /admin/api/users`). An agent should have an `ownerId`, the user who answers for it. Spend rolls up to the owner.
- `allowedNamespaces` takes `*`, a name such as `billing` (that name only), or `billing.*` (that name and all below it).
- `allowedTiers` and `allowedModels` limit what the token may ask for. `null` means no limit. A token limited to tiers cannot pin a model.
- `dailyCapUsd` and `monthlyCapUsd` stop the token's calls when its recorded spend reaches the cap. See [budgets-and-alerts.md](budgets-and-alerts.md).
- `expiresInHours` is at most 87,600. Leave it out for no expiry.

Revoke with `POST /admin/api/tokens/<id>/revoke`. An engineer makes their own token with `POST /admin/api/tokens/mine` (the same fields without `actorType`, `actorId`, and `ownerId`). The token takes the engineer's identity, and the grant limits it.

## Settings in the dashboard

| Setting | Default | Where | Meaning |
|---|---|---|---|
| Tier thresholds | speed 70 (fast-cheap), speed 60 and quality 75 (fast-smart) | Models > Model choice | See [tiers-and-catalog.md](tiers-and-catalog.md). |
| Auto-approve new models | off for every provider | Models > Model list | Whether a model a sync finds becomes active without an admin. |
| Score feed | `off` | Models > Model list | `openrouter-benchmarks` gives quality scores from a public feed. |
| Unusual-usage alerts | on, 3 times the usual, floor $5 | Alerts | See [budgets-and-alerts.md](budgets-and-alerts.md). |
| Log retention | 400 days, never below 32 | Settings | The daily job deletes older call logs. |
| Rule block | off | Rules | See [rules.md](rules.md). |
| Judge | no model | Rules | See [rules.md](rules.md). |
| Reports | off, no model picked | Settings | Written reports on the Overview page. They cost money and send numbers and names to a provider. See [dashboard.md](dashboard.md). |

## Background jobs

The server checks its jobs once a minute and runs each one when it is due: alert checks (every 5 minutes), catalog sync (every 6 hours), and daily cleanup (old logs, expired sessions and codes, retired keys). Each job takes a lock in the database, so several gateway processes do not run one job twice. Hosts that stop the process between calls need an outside scheduler. See [hosts/](hosts/).
