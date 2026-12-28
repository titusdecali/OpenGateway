# Set up email for a new gateway

OpenGateway uses one outbound sender for owner verification, password recovery, invitations and alerts. There is no inbound mailbox to run. The **owner** is the human who receives the code. The **sender** is an address your provider permits you to use. They can be different.

## Free sender without a domain

For a small team without an existing sender, use **AgentMail**. Messages come from an assigned address like `opengateway-…@agentmail.to`. You need a working inbox for the owner, no DNS records and no credit card. AgentMail is a separate service. It processes the recipient addresses, sign-in codes and alert content. Treat access to its account, sent mail and API key like access to recovery emails.

1. **New Cloudflare Worker** — Run [the guided install](hosts/cloudflare.md#guided-install) and accept option 1. **Other hosts** — Run `pnpm setup:email` from the repository root in your private terminal.
2. Enter the email address the first administrator has confirmed they can open. Approve [creating the free sender](https://docs.agentmail.to/api-reference/agent/sign-up) and enter the six-digit AgentMail code in the terminal. A mistyped code? Run the same command again with the same address to resume. Keep the private pending file until verification succeeds.
3. The helper saves three settings in the Git-ignored file `.env.agentmail.json`. The guided Worker installer uploads them as secrets on the first deployment. On another host, copy each name and value into its secret settings or `deploy/.env` privately. Use `NAME=value` lines in Docker. Never paste the JSON into chat. Back up the file securely outside the repository.
4. [Verify OpenGateway delivery](#verify-it-works). This second code is for your dashboard account.

If you stopped after creating D1, use `pnpm exec wrangler deploy --config .wrangler/opengateway.json --secrets-file .env.opengateway-worker.json` for the initial deployment. Later updates use `pnpm deploy:cloudflare`.

**Already have AgentMail?** Use the existing inbox address as `EMAIL_FROM`, set `AGENTMAIL_API_KEY` and `GW_OWNER_EMAIL` privately on your host. Skip account creation. Repeating provider signup may rotate your existing key.

**Limits** — [Free accounts](https://docs.agentmail.to/knowledge-base/rate-limits) allow 100 sends a day. [Newly verified accounts](https://docs.agentmail.to/api-reference/agent/verify) initially allow 3 distinct recipients in the first hour, 5 in the first day and 10 in the first week. Include the owner in those counts. Recovery, invitations and alerts share the allowance. For larger teams or stricter data requirements, choose another sender before signup. Never depend on the last available send for recovery.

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

## Configure the host before signup

For manual installations, set these in the hosting dashboard or private `deploy/.env`. Replace both example addresses. Keep secrets out of Git, screenshots and chat.

```dotenv
GW_OWNER_EMAIL=admin@example.org
EMAIL_FROM=OpenGateway <noreply@notify.example.org>
```

Add **one** delivery method. Use the provider’s secret input on hosted platforms.

- **Native Cloudflare sending** — Add a Send Email binding named `EMAIL`. [Cloudflare requires a sending domain](https://developers.cloudflare.com/email-service/get-started/send-emails/). On Workers Free, add and verify **each** destination, including teammates, before inviting them. A workers.dev address alone does not provide a sender.
- **SMTP** — Set `SMTP_URL` using the form `smtps://username:password@smtp.example.org:465`. URL-encode special characters in the username and password. Workers do not support this gateway’s SMTP transport.
- **Resend** — [Verify a domain](https://resend.com/domains) and set `RESEND_API_KEY`. The [test sender](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) only delivers to the Resend account owner. Do not rely on it for a team.
- **Postmark** — [Confirm a sender signature](https://postmarkapp.com/support/article/adding-sender-signatures) and set `POSTMARK_SERVER_TOKEN`.
- **Amazon SES** — Use a verified sender and the [SES region and credentials](configuration.md). Check recipient restrictions if your account is sandboxed.

Restart or redeploy. On an existing gateway, preserve the database, encryption key and host configuration. An admin can also configure Resend or Postmark in **Settings → Email** when using the AgentMail starter or when the host does not already supply a sender. Changing `GW_OWNER_EMAIL` does not transfer an existing account.

## Verify it works

1. The installer gives you the OpenGateway URL and the exact first administrator email. At `/admin`, check the masked hint and enter that address, your name and password. Select **Send setup code** once. A code proves that you control the address before OpenGateway grants admin access. Check that address for **[OpenGateway] Verify the first administrator**. Enter the newest code within 10 minutes and choose **Create account**. If the page shows a countdown, check for the existing email before requesting another.
2. Keep this session open. In a private window choose **Sign in with email code** and confirm you can sign in. To replace a forgotten password, open **Your account → Password** within 10 minutes of signing in by email.
3. Add people in **Access → People**. Under **Alerts and limits → New alert**, choose a threshold, time period and active members. Sending a test email does not create an alert.

**An agent set this up and you don’t know the address?** Ask it to confirm only the value of `GW_OWNER_EMAIL` from the installation handoff. Keep passwords, keys and codes private. If you cannot open that email, have the installer correct the address before signup and check delivery. Changing this setting cannot transfer an existing account.

**No message?** Check spam, the configured owner and sender, provider activity, daily limits and recipient restrictions. For AgentMail, confirm the inbox belongs to the configured account. Wait one minute before requesting another setup code. Five requests per hour are allowed. Never send a code to your agent. A successful health check alone cannot confirm email delivery.
