# Bringing the gateway into a company

For the person who installs the gateway for a business with more than one app. The README covers the setup steps; this page covers what changes, and how to plan namespaces and tokens across several apps.

## What changes for the company

| Before | After |
|---|---|
| Each app and engineer holds a provider key. | Provider keys are stored only in the gateway, encrypted. Apps and engineers hold gateway tokens. |
| Spend shows up on the provider's invoice, as one number. | Every call is one log row with a feature name, a caller, a model, and a cost. |
| Nobody hears about a runaway job until the invoice. | Caps stop calls at a limit. Alerts send an email when spend passes a limit. |
| Changing a model means changing code in each app. | Apps ask for a tier such as `fast-cheap`. An admin changes which model a tier means. |
| A person who leaves still knows the key. | An admin turns the person off or revokes one token. The provider key does not change. |

Read [the honest limit](../README.md#the-honest-limit) first. A gateway token can spend money, so caps and alerts are the real guard.

## Plan before you touch any app

For the setup steps themselves, with screenshots, see the README: [Set it up for your company](../README.md#set-it-up-for-your-company) goes from an empty host to the team signed in and caps set, and [Use it in your app](../README.md#use-it-in-your-app) covers calling it from code. This is the planning advice that walkthrough leaves out, for a company with more than one app.

- **Name the features before you touch any app.** A namespace names one feature or project, for example `billing.invoice-summary` or `support.reply-draft`. Spend, caps, alerts, and rules are tracked per namespace. A dot makes a child, so a cap on `billing` covers everything under it. Write the list of namespaces first: one per feature gives a useful dashboard, one for the whole company gives one number.
- **One token per app or agent, stored like any other secret.** Limit it to its own namespaces and tiers, set a daily and a monthly cap, and name an owner, the person who answers for it. Store it where that app's other secrets are stored. Engineers sign in with `gw login` and get their own short-lived tokens with `gw token` instead; see [cli.md](cli.md).
- **Move one app at a time.** Run it, then open **Calls** and check that the row shows the right namespace, caller, model, and cost, before moving the next one.
- **Remove the old provider keys once every app has moved.** Make a new key at each provider, put it in the gateway, and delete the old key at the provider. From then on, a key that was copied in the past does not work.

## Before you rely on it

This release was tested with a local stand-in for the AI providers. [first-real-run.md](first-real-run.md) lists the checks to run with your own keys and accounts before production: one real call per provider, sign-in, the email sender, and the host.
