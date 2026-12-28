# Signing in to the dashboard and the admin API

## Sign-in help

Open your OpenGateway URL followed by `/admin`. A dashboard password is separate from the app’s reporting key, routing access key and provider key.

| Situation | What to do |
| --- | --- |
| **First administrator** | Sign in with the email and password you chose in the private installer. There is no setup code. |
| **Invited teammate** | Use the email address your admin added. Choose **No password yet, or forgot it? Sign in with an email code** or your configured single sign-on provider. Set a password under **Your account → Password** if needed. |
| **Change a known password** | Open your name in the sidebar → **Your account → Password**. Enter your current password and a new unique password of 10–200 characters. |
| **Forgot your password** | Select **Sign in with an email code**. Enter the newest code within 10 minutes. Once signed in, open **Your account → Password** within 10 minutes of that sign-in to replace the password without the old one. |
| **Helping someone as an admin** | Check their account is enabled, the email address is correct and email delivery works. Admins can resend an invitation, but cannot view or directly reset another person’s password. The user completes recovery. |

**Using AgentMail?** Recovery codes, invites and alerts share a daily limit. If you still have a password or active admin session, you can [verify and switch senders](email.md#change-email-service-in-settings) even if the starter cannot deliver mail.

**No email arrived?** Check spam and ask the operator to [verify delivery](email.md). If sending fails, fix the sender and request a new code. Never share a code.

A password change ends other dashboard sessions. It does not rotate reporting or routing keys. If you suspect an app key leaked, revoke it separately.

A sign-in gives a session that lasts 12 hours. The session is not extended. A browser holds it in the cookie `gw_session` (HttpOnly, SameSite Lax, and Secure when `PUBLIC_URL` starts with `https://`). The gateway stores only a hash of the session value. Turning a user off, or changing their role, ends their sessions at once.

## The first admin

Choose your own administrator email and password privately in `pnpm setup:cloudflare` or `pnpm setup:admin`. The installation creates the first account on an empty database. Your agent needs no password or inbox access. A verification code requested by AgentMail is for its sender account. Enter it only in the sender setup flow.

If the dashboard says installation is incomplete, check the [private host settings](configuration.md#first-time-setup). On an existing installation, check the database connection before changing anything. Replacing installer settings cannot reset a password.

## Confirm recovery before inviting anyone

Keep your original session open. [Connect and test your sender](../README.md#set-up-recovery-before-you-sign-out), then verify code sign-in from a private browser window. A successful API submission alone cannot confirm that the message reached your inbox. Set up the recipients and thresholds for spending warnings separately in **Alerts**.

## Add people

Admins add users on **Access > People**, or with the admin API. See "Users and roles" in [configuration.md](configuration.md). Each user has an email address, a name, a role (`viewer`, `engineer`, or `admin`), and an optional note shown in their invite. Email addresses are not case-sensitive. Someone who has not signed in yet shows "Never signed in" in the People list.

With an email sender set up, adding a person emails them an invite: who added them, your note (if any), the dashboard address, and how to sign in. The answer to `POST /admin/api/users` holds `invite`: `sent`, `failed` (the reason is in the server log), or `off` (no sender). When it did not go out, the dashboard shows a message to copy and send yourself. To send it again, open the person and choose **Email the invite again** (`POST /admin/api/users/<id>/invite`), at most once a minute.

## Notices when access changes

Turning a person's sign-in off or on, changing their role, or changing their grant (what their own access keys may use) tells that person: an email when a sender is set up, or a copy-and-send message when it is not. The one exception is a person's own account: an admin changing their own role or grant is not emailed. A person who is now turned off hears only that; no other change reaches them until they are turned back on. Making or revoking an agent token also emails its owner. Every email the gateway sends shares the dashboard's own look and renders in any mail app.

## Email code

1. The person opens `/admin` and types their email address.
2. The gateway emails a code like `ABCD-EFGH`. It works once and for 10 minutes.
3. The person types the code.

The answer to "send me a code" is the same for a known and an unknown email address, and for a user who is turned off. Nothing tells a stranger which addresses are users.

Limits: at most 5 codes per address per hour. After 5 wrong codes for an address, every code for it stops working until the wrong tries are 10 minutes old.

### With no email sender set up

Password sign-in works without a sender. Email recovery, invitations by email and spending emails require a working sender. If locked out, the operator must restore delivery on the host. Only private Node development with `GW_LOCAL_SETUP_KEY` supports server-log sign-in codes.

## Single sign-on

The simplest way: on the Settings page, press "Set up" next to Google, Microsoft, or Okta and follow the steps there. The page shows the return address to paste into the provider and links to the right console. The variables below do the same from the server, and win over the page.

Set the variables for one or more providers, restart, and a sign-in button appears for each on the sign-in page. All variables of a provider are needed, and so is `PUBLIC_URL`.

| Provider | Variables |
|---|---|
| Google | `OIDC_GOOGLE_CLIENT_ID`, `OIDC_GOOGLE_CLIENT_SECRET` |
| Microsoft | `OIDC_MICROSOFT_TENANT`, `OIDC_MICROSOFT_CLIENT_ID`, `OIDC_MICROSOFT_CLIENT_SECRET` |
| Okta | `OIDC_OKTA_DOMAIN`, `OIDC_OKTA_CLIENT_ID`, `OIDC_OKTA_CLIENT_SECRET` |

In the provider's console, make an OAuth (OpenID Connect) web application. Set its redirect address to:

```
<PUBLIC_URL>/admin/api/signin/oidc/<google|microsoft|okta>/callback
```

For example `https://gateway.example.com/admin/api/signin/oidc/google/callback`. The scopes used are `openid`, `email`, and `profile`.

How it behaves:

- The person must already be a user, matched by email address. A person who signs in with the provider but is not a user lands on `/admin?signin_error=not_invited`.
- The provider must say the email address is verified. Otherwise: `signin_error=email_not_verified`.
- Microsoft needs one named tenant. `common`, `organizations`, and `consumers` are refused, because they accept accounts from any organization.
- Each attempt works in the browser that started it, once, within 10 minutes. Otherwise: `signin_error=state_invalid`.
- Any failure at the provider shows `signin_error=provider_error`. The page shows a fixed message. The gateway does not print provider text, because it can hold secrets.

Check it: open `/admin`, click the provider's button, sign in there, and you land on the dashboard. If you land back on the sign-in page with `signin_error=...`, the code names the cause.

## Set or change your password

[Follow the dashboard steps](#sign-in-help). A user who has no password can set one after signing in. Changing an existing password requires the current password unless the session began with an email code less than 10 minutes ago. A recent password or single sign-on session cannot bypass this check. Five wrong current passwords trigger the same 10-minute limit as password sign-in.

For scripts, `GET /admin/api/me` returns `hasPassword` and `canSkipCurrent`. Use `PUT /admin/api/me/password` with `{ current?, password }` for your own account. A successful change ends other sessions and sends a notice when email is configured.

## Use the admin API from a script

Browsers use the cookie. A script or the `gw` command line tool uses a session in the `Authorization` header that starts with `gws_`. See [cli.md](cli.md) for `gw login`. The `gw` tool signs in with a code you type into the dashboard page `/admin/cli`. The link the tool prints has no code in it, so a link sent to you by someone else cannot approve their sign-in for you. The page shows how long ago the request was made. A person may look up 10 wrong codes per 10 minutes. See [cli.md](cli.md). A header session works like a cookie session, with the same role and the same 12 hours. A `gws_` value is a session, not a gateway token (`gw_`). It cannot call `/v1/run`.

A request with a cookie session that changes something must also send the header `x-gw-csrf: 1`, and, if it sends an `Origin` header, the Origin must match `PUBLIC_URL`. A request with a header session needs neither, because a browser cannot add an `Authorization` header to a request from another site.

To sign in by hand with curl, using an email code:

```
curl -X POST https://gateway.example.com/admin/api/signin/email \
  -H "Content-Type: application/json" -H "x-gw-csrf: 1" -d '{"email":"you@example.com"}'
curl -c cookies.txt -X POST https://gateway.example.com/admin/api/signin/code \
  -H "Content-Type: application/json" -H "x-gw-csrf: 1" -d '{"email":"you@example.com","code":"ABCD-EFGH"}'
curl -b cookies.txt https://gateway.example.com/admin/api/me
```

Expected from the last call: `{"user":{"id":"...","email":"you@example.com","name":"...","role":"admin"},"grant":null}`. Sign out with `POST /admin/api/signout`, which deletes the session.

## When it does not work

| What you see | Cause and fix |
|---|---|
| `401 not_signed_in` | No session, or it ran out after 12 hours. Sign in again. |
| `403 forbidden` | Your role is too low for this page. Ask an admin. |
| `403 csrf` | A cookie-session write without `x-gw-csrf: 1`, or from another origin. |
| The code "is not right, or has expired" | A typo, a code already used, 10 minutes passed, or 5 wrong tries on that address. Ask for a new code. |
| No email arrives | Check the account, spam folder and sender configuration. [Sign-in help](#sign-in-help) |
| `signin_error=busy` | Too many single sign-on starts from one address in the last minute. Wait a minute and try again. |
| `signin_error=not_invited` | The person is not a user yet. Add them first. |
