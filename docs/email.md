# Set up email for OpenGateway

**You can sign in with your password immediately.** Connect one outbound sender for password recovery, invitations and spending alerts. Your admin email is where you receive messages. The sender is the address they come from. You do not need to run a mail server.

## First administrator

- **New Cloudflare Worker** — [Guided installation](hosts/cloudflare.md#guided-install) asks for your email and password, then offers email delivery.
- **Other new installations** — In your own terminal, run `pnpm setup:admin` from the OpenGateway repository with Node 22+. Use an inbox you control and save a unique password. Before starting the server, import both values in `.env.opengateway-admin` into your host's secret settings or private `deploy/.env`. The file holds `GW_OWNER_EMAIL` and a salted password hash in `GW_OWNER_PASSWORD_HASH`. Keep it out of Git, screenshots and chat.
- **Already have an account?** Keep it. These settings only initialize an empty database. Changing them cannot reset your password or transfer an account.

Open `/admin` at your OpenGateway URL and use that email and password. There is no public signup. If you skip email, save your password safely. You will need to configure delivery before you can use email recovery or receive alerts.

## Free sender without a domain

For a small team without an existing sender, use **AgentMail**. Messages come from an assigned address like `opengateway-…@agentmail.to`. You need a working inbox for the owner, no DNS records and no credit card. AgentMail is a separate service. It processes the recipient addresses, sign-in codes and alert content. Treat access to its account, sent mail and API key like access to recovery emails.

1. **New Cloudflare Worker** — Run [the guided install](hosts/cloudflare.md#guided-install) and accept option 1. **Other hosts** — Run `pnpm setup:email` from the repository root in your private terminal.
2. Enter the email address the first administrator has confirmed they can open. Approve [creating the free sender](https://docs.agentmail.to/api-reference/agent/sign-up) and enter the six-digit AgentMail code in the terminal. A mistyped code? Run the same command again with the same address to resume. Keep the private pending file until verification succeeds.
3. The helper saves three settings in the Git-ignored file `.env.agentmail.json`. The guided Worker installer uploads them as secrets on the first deployment. On another host, copy each name and value into its secret settings or `deploy/.env` privately. Keep the same `GW_OWNER_EMAIL` as your first admin and retain `GW_OWNER_PASSWORD_HASH`. Use `NAME=value` lines in Docker. Never paste the JSON into chat. Back up the file securely outside the repository.
4. [Test recovery](#verify-it-works) after signing in. The AgentMail verification code only activates your sender.

If you stopped after creating D1, use `pnpm exec wrangler deploy --config .wrangler/opengateway.json --secrets-file .env.opengateway-worker.json` for the initial deployment. Later updates use `pnpm deploy:cloudflare`.

**Already have AgentMail?** Use the existing inbox address as `EMAIL_FROM`, set `AGENTMAIL_API_KEY` and `GW_OWNER_EMAIL` privately on your host. Skip account creation. Repeating provider signup may rotate your existing key.

**Limits** — [Free accounts](https://docs.agentmail.to/knowledge-base/rate-limits) allow 100 sends a day. [Newly verified accounts](https://docs.agentmail.to/api-reference/agent/verify) initially allow 3 distinct recipients in the first hour, 5 in the first day and 10 in the first week. Include the owner in those counts. Recovery, invitations and alerts share the allowance. For larger teams or stricter data requirements, choose another sender before inviting people. Never depend on the last available send for recovery.

## Change email service in Settings

Start with AgentMail for sign-in codes and the first spending alerts. **Switch before you reach the daily allowance** or invite more people than the new-account limits allow. If the allowance runs out, recovery emails and alerts can both stop until it resets. Keep a working admin password.

![Settings showing the AgentMail starter sender and its limits](screenshots/email-starter.jpg)

1. Sign in as an admin. Open **Settings → Email → Change email service**.
2. Choose **Resend** or **Postmark**. Follow the key link, paste your sending key privately and enter a From address approved by that service. Use a verified domain for Resend team delivery. OpenGateway blocks [Resend’s test sender](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) during the switch because it can only reach the Resend account owner.
3. Select **Send verification code**. OpenGateway sends a code through the proposed sender to **your signed-in admin inbox**. The existing service remains active. If nothing arrives, check spam and the provider’s sender and recipient restrictions. Cancel to correct the settings.
4. Enter the latest code within 10 minutes and select **Switch to Resend** or **Switch to Postmark**. Other running copies can take up to 30 seconds to pick up the change. Keep your admin session open and check sign-in from a private window. Confirm a teammate can receive mail before relying on team alerts.

![Postmark selected, with the key hidden and the verification button visible](screenshots/email-switch.jpg)

This changes delivery for the entire gateway. Passwords, users, app keys, spending history and alert rules stay in place. Keep the original AgentMail settings on the host. To go back, select **Return to AgentMail**, request a code and confirm it. That removes the saved replacement from OpenGateway. Revoke any unused provider key at its source.

**No Change email service button?** Other host-managed senders, including native Cloudflare Email, SMTP and SES, are managed on the host. An existing AgentMail installation may need an [OpenGateway update](operating.md#upgrade-an-existing-installation). You do not need to reinstall or create a new database.

## Other delivery options

| What you already have | What to do |
| --- | --- |
| A domain in your Cloudflare account and a new Worker (option 2) | Use the [guided Cloudflare install](hosts/cloudflare.md#guided-install). It can enable sending on a subdomain and create the binding. No separate email API key. |
| An existing Worker | Keep its database and name. [Add email to that Worker](hosts/cloudflare.md#email). |
| A mailbox with outbound SMTP access and a Node or Docker host | Use the mailbox address as the sender. Set `SMTP_URL` using the provider’s SMTP settings and an app password or SMTP credential. No new domain needed if the mailbox permits sending. |
| An approved Resend, Postmark or Amazon SES sender | Use that provider on any host, including Workers. |
| Only a laptop for evaluation | Use [Docker and Mailpit](hosts/docker.md). All messages stay on the machine. This cannot recover a hosted account. |

## Configure a sender manually

Keep your admin settings. Set `EMAIL_FROM` in your hosting dashboard or private `deploy/.env` to a sender approved by your mail provider. For example, use `EMAIL_FROM=OpenGateway <noreply@notify.example.org>` with your own verified domain.

Add **one** delivery method. Use the provider’s secret input on hosted platforms.

- **Native Cloudflare sending** — Add a Send Email binding named `EMAIL`. [Cloudflare requires a sending domain](https://developers.cloudflare.com/email-service/get-started/send-emails/). On Workers Free, add and verify **each** destination, including teammates, before inviting them. A workers.dev address alone does not provide a sender.
- **SMTP** — Set `SMTP_URL` using the form `smtps://username:password@smtp.example.org:465`. URL-encode special characters in the username and password. Workers do not support this gateway’s SMTP transport.
- **Resend** — [Verify a domain](https://resend.com/domains) and set `RESEND_API_KEY`. The [test sender](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) only delivers to the Resend account owner. Do not rely on it for a team.
- **Postmark** — [Confirm a sender signature](https://postmarkapp.com/support/article/adding-sender-signatures) and set `POSTMARK_SERVER_TOKEN`.
- **Amazon SES** — Use a verified sender and the [SES region and credentials](configuration.md). Check recipient restrictions if your account is sandboxed.

Restart or redeploy. On an existing gateway, preserve the database, encryption key and host configuration. An admin can also configure Resend or Postmark in **Settings → Email** when using the AgentMail starter or when the host does not already supply a sender. Changing `GW_OWNER_EMAIL` does not transfer an existing account.

## Verify it works

1. Sign in at `/admin` using your email and password. Confirm the sender in **Settings → Email**.
2. Keep this session open. In a private window choose **No password yet, or forgot it? Sign in with an email code** and confirm you can sign in. To replace a forgotten password, open **Your account → Password** within 10 minutes of signing in by email.
3. Add people in **Access**. Under **Alerts → New alert** (or **Alerts and limits** with routing enabled), choose a threshold, time period and active members. Sending a test email does not create an alert.

**No message?** Check the recipient address, spam folder, sender configuration, provider activity, daily limits and recipient restrictions. For AgentMail, confirm the sender belongs to your account. Never send a code to your agent. A successful health check alone cannot confirm email delivery.
