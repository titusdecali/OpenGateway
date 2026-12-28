# Run the gateway on Cloudflare Workers with D1

The Worker serves the dashboard and API. D1 stores the data. A cron trigger runs background jobs.

Already have a Worker? [Update it in place](../operating.md#cloudflare-workers) or [connect a custom domain](../operating.md#use-your-own-address). Keep the existing D1 binding.

## Guided install

For a **new** Worker, use Node.js 22.23.4, pnpm 11.1.2 and a Cloudflare account. From the repository root run

```sh
pnpm install
pnpm exec wrangler login
pnpm setup:cloudflare
```

Running the command again in a checkout with `.wrangler/opengateway.json` offers a read-only D1 check. It distinguishes a deferred first deployment, an unfinished administrator setup and an existing account. It prints next steps without creating resources or changing settings. If only the initial Worker secrets remain, restore the matching configuration first. In a new checkout restore your existing deployment configuration before running setup. The installer cannot discover installations in other checkouts.

Check the account printed by Wrangler. With multiple accounts, set `CLOUDFLARE_ACCOUNT_ID` to the intended account first. Run the installer yourself in a private terminal. Enter your own admin email and a unique password twice. Password input is hidden. The Worker receives a salted hash. Save your password in a password manager. Then choose how to send email.

1. **AgentMail, no domain required** — Approve creation of a free sender and type the six-digit verification code in your terminal. The helper saves credentials privately in `.env.agentmail.json` and uploads them as Worker secrets when you approve deployment. [Limits, existing accounts and resuming setup](../email.md#free-sender-without-a-domain).
2. **Cloudflare, your domain** — Pick an enabled domain or a subdomain you control. The helper proposes `noreply@` on that domain and asks before adding DNS records or requesting verification. On Workers Free, verify each destination before inviting people. [Cloudflare requirements](https://developers.cloudflare.com/email-service/get-started/send-emails/).
3. **Skip email** — You can still sign in. Password recovery, invitations and email alerts require a sender. Connect one later in **Settings → Email**.

Confirm the database creation and deployment prompts.

Back up `.wrangler/opengateway.json` and keep the private `.env.opengateway-worker.json` in a password manager separate from D1 backups. The installer generates the master key locally and uploads it as a Worker secret. It refuses to start without that key. Once backed up and deployed, remove the local secret files from shared machines. Use `pnpm deploy:cloudflare` for updates. Existing installations must keep their original master key.

**Sign in.** Open the deployed OpenGateway URL with `/admin` at the end. Use the email and password you chose in the installer. The AgentMail code only verifies the sender. [Test recovery and configure alerts](../email.md#verify-it-works) if you enabled email.

If Wrangler cannot manage sending or destinations, use Cloudflare’s dashboard or [another email provider](../email.md). If D1 already exists, keep its ID and finish manually. Never run fresh provisioning to repair an existing Worker.

## What you need

- A Cloudflare account. The free plan is enough to try it. See the limits below before you rely on it.
- Node.js 22.23.4 and pnpm 11.1.2 are a tested combination. Check with `node --version` and `pnpm --version`.
- The repository on your machine, with its packages installed:

  ```
  pnpm install
  ```

- Your admin email address. For recovery and spending alerts, choose [one sender](../email.md).

You do not need to install Wrangler. The commands below run it with `npx`.

## Steps by hand

All commands run from the repository root, where `wrangler.jsonc` is.

1. Build the dashboard once. Run this from the repository root.

   ```
   pnpm --filter @ai-gateway/dashboard build
   ```

   Expected: a folder `packages/dashboard/dist` with `index.html` and an `assets` folder.

2. Sign in to Cloudflare. This opens a browser.

   ```
   npx wrangler@4 login
   ```

3. Make the database.

   ```
   npx wrangler@4 d1 create ai-gateway
   ```

   Expected: the command prints a block that has a `database_id` line. Copy the value, and put it in `wrangler.jsonc` in place of `00000000-0000-0000-0000-000000000000`.

   You do not make tables. The Worker creates them on its first request.

4. For a new manual deployment, make your own master key and store it as a Worker secret. The master key protects the provider keys you add later. Without this step, the gateway makes one on its first start and keeps it in D1, next to the data it protects.

   ```
   openssl rand -base64 32
   npx wrangler@4 secret put GW_MASTER_KEY
   ```

   The first command prints the key. Copy it into a password manager now. Paste it when the second command asks for the value. Without this key, the provider keys you store cannot be read again.

   Instead of a key held in the Worker, you can use a key held by AWS KMS or Google Cloud KMS. Set `GW_MASTER_KEY` to `aws-kms:<key ARN>` or `gcp-kms:<key resource name>`. You then also set the credentials as secrets: `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`, or `GCP_SERVICE_ACCOUNT_JSON`.

5. Optional: set the public address. The gateway saves the address you open it at by itself, and the Settings page can change it, so most people skip this step. This is the address people will type. If you do not know it yet, deploy once with the step 7 command, read the `workers.dev` address it prints, then come back. In `wrangler.jsonc`, remove the `//` in front of `"PUBLIC_URL"` and put your address there. Sign-in links and alert emails use it.

6. Run `pnpm setup:admin` privately and add `GW_OWNER_EMAIL` and `GW_OWNER_PASSWORD_HASH` from `.env.opengateway-admin` to your Worker secrets. Configure [email](#email) for recovery and alerts.

7. Deploy.

   ```
   npx wrangler@4 deploy
   ```

   Expected: the last lines show the address of the Worker, such as `https://ai-gateway.<your-subdomain>.workers.dev`, and a line for the schedule `* * * * *`.

## Email

For [AgentMail](../email.md#free-sender-without-a-domain), set the three secrets on the Worker. No native email binding is needed.

For other senders, set `EMAIL_FROM` in your private Worker configuration. For Cloudflare delivery, enable a sending domain under **Email Service → Email Sending** and add the following top-level binding.

```json
"send_email": [{ "name": "EMAIL" }]
```

On Workers Free, verify each destination address in Cloudflare before sending. For a provider instead, omit the binding and add a [provider secret](../email.md) to the same Worker. SMTP is unavailable on Workers. A provider key takes precedence over the native binding. If you used the deployment button, add these settings to your existing Worker and preserve its D1 binding.

## Where secrets go

Store runtime secrets in Worker secrets. Keep the generated AgentMail file private and outside any files you publish. `wrangler.jsonc` holds settings that are not secret. Do not put a key in it, because you will commit that file.

## How jobs run

The cron trigger in `wrangler.jsonc` calls the Worker every minute. The gateway runs each job (alerts every 5 minutes, catalog sync every 6 hours, clean-up daily) only when it is due. Each job takes a lock in the database, so two runs never do the same job at once.

## Check that it works

Use your deployed Worker address in this check.

```sh
curl https://gateway.example.com/healthz
```

Expect `{"ok":true}`. Then sign in at `/admin` and [test recovery](../email.md#verify-it-works) if you enabled email.

Check the schedule. In the Cloudflare dashboard, open the Worker and look at its Logs. Each minute shows one run of the trigger. A job that fails is logged as `gateway: job <name> failed`.

## Try it on your own machine first

Wrangler can run the Worker and a local copy of D1 with no account:

```
pnpm setup:admin
npx wrangler@4 dev --local --env-file .env.opengateway-admin --var GW_MASTER_KEY:$(openssl rand -base64 32) --var PUBLIC_URL:http://localhost:8787
```

Then use `http://localhost:8787` in place of the Worker address above. To run the jobs once, open `http://localhost:8787/cdn-cgi/local/scheduled`.

## What was tried

Tried on a laptop, with Wrangler 4.160.1 and `wrangler dev --local` (a local copy of D1, no Cloudflare account):

- `GET /healthz` answered `{"ok":true}`, and the first request applied 6 migrations.
- `GET /admin/` returned the dashboard page with the security headers. A missing file under `/admin/assets/` gave 404.
- `GET /v1/models` listed a model. `POST /v1/run` reached OpenRouter and got HTTP 401, because the key was a made-up one. The gateway answered `provider_error` and wrote a log row.
- The scheduled trigger ran, and all four jobs recorded a run.

A later live update of an existing Worker preserved D1 and email bindings. The health endpoint, dashboard sign-in page and rejection of unauthenticated spend requests were verified.

Still unverified in that update:

- The interactive provisioning flow on a new Cloudflare account.
- A real provider key, so no successful AI answer through the Worker.
- Email through Resend, Postmark, or SES.
- A master key from AWS KMS or Google Cloud KMS on Workers. The code is covered by unit tests with a fake `fetch`.
- A long streamed answer, a catalog sync with thousands of models, and load.

The automated tests run the whole gateway test suite once more on a fake D1 (`TEST_D1=1 pnpm --filter @ai-gateway/gateway test`). The fake enforces D1's limit of 100 bound values per statement and refuses `BEGIN`. It cannot copy D1's speed or its per-request query limit.

## Limits

- No SMTP. Use AgentMail, Cloudflare Email, Resend, Postmark or SES.
- D1 binds at most 100 values in one statement. The gateway keeps its inserts and `IN (...)` lists under that.
- D1 has no interactive transactions. The gateway does not need them, except when an admin turns off or demotes a user. That change is one guarded statement, so it stays safe. The clean-up of that user's sessions runs after it.
- Rotating the master key (`rotate-master-key`) runs from Node against `DATABASE_URL`, and it cannot reach D1. To change the master key on Workers today, you would need to export the data. This is not supported yet.
- Cloudflare limits how many queries and how much CPU time one Worker request may use, and how large a D1 database may be. The limits depend on your plan. See https://developers.cloudflare.com/workers/platform/limits/ and https://developers.cloudflare.com/d1/platform/limits/. The catalog sync groups its score updates, but it still makes one update for each model whose price changed. A very large catalog on the free plan may not finish in one run.
- Scheduled runs are checked each minute. A run can start up to a minute late.
- The Worker keeps the migration check and the master key in memory for as long as Cloudflare keeps that copy of the Worker running. A deploy starts new copies.

## Notes

- Do not set `DATABASE_URL`. The Worker uses the `DB` binding.
- To reach the gateway at your own domain, add a route or custom domain to the Worker in the Cloudflare dashboard, then change `PUBLIC_URL`.
- `run_worker_first` in `wrangler.jsonc` makes every request go through the gateway. The dashboard files are served by the gateway, with its security headers, under `/admin`.
