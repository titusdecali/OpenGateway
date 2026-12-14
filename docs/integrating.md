# Bringing the gateway into a company

This page is for the person who installs the gateway for a business. It lists the steps in order, from an empty server to every app and engineer calling through it. Each step links to the page with the details.

## What changes for the company

| Before | After |
|---|---|
| Each app and engineer holds a provider key. | Provider keys are stored only in the gateway, encrypted. Apps and engineers hold gateway tokens. |
| Spend shows up on the provider's invoice, as one number. | Every call is one log row with a feature name, a caller, a model, and a cost. |
| Nobody hears about a runaway job until the invoice. | Caps stop calls at a limit. Alerts send an email when spend passes a limit. |
| Changing a model means changing code in each app. | Apps ask for a tier such as `fast-cheap`. An admin changes which model a tier means. |
| A person who leaves still knows the key. | An admin turns the person off or revokes one token. The provider key does not change. |

Read [the honest limit](../README.md#the-honest-limit) first. A gateway token can spend money, so caps and alerts are the real guard.

## How a call works after the change

```mermaid
sequenceDiagram
  participant App as App or agent
  participant GW as Gateway
  participant Vault as Vault (in the gateway)
  participant P as AI provider
  participant Log as Call log
  participant Owner as Finance and owners

  App->>GW: Call with gateway token, namespace, tier
  GW->>GW: Check the token, the caps, and the rules
  alt Token, cap, or rule says no
    GW->>Log: Write one row, status rejected
    GW-->>App: Error with a fix hint
  else Allowed
    GW->>GW: Pick a model for the tier
    GW->>Vault: Get the provider key
    Vault-->>GW: Provider key
    GW->>P: Call the model with the provider key
    opt The model fails
      GW->>P: Call the next model (up to two fallbacks)
    end
    P-->>GW: Answer, token counts, cost
    GW->>Log: Write one row: namespace, caller, model, cost
    GW-->>App: Answer, model, cost
  end
  Log-->>GW: Alert job reads spend every 5 minutes
  GW->>Owner: Email when spend passes a limit
```

The app never holds the provider key. It sends a gateway token, and the gateway adds the provider key for the call to the provider. Every call writes one log row, also a rejected one. The dashboard, the caps, and the alerts all read that log.

## The steps

The full walkthrough, with screenshots, now lives in the README: [Set it up for your company](../README.md#set-it-up-for-your-company) goes from an empty host to the team signed in and caps set, and [Use it in your app](../README.md#use-it-in-your-app) covers calling it from code, with a worked example. This page adds what that walkthrough leaves out: planning advice for a company with more than one app.

- **Name the features before you touch any app.** A namespace names one feature or project, for example `billing.invoice-summary` or `support.reply-draft`. Spend, caps, alerts, and rules are tracked per namespace. A dot makes a child, so a cap on `billing` covers everything under it. Write the list of namespaces first: one per feature gives a useful dashboard, one for the whole company gives one number.
- **One token per app or agent, stored like any other secret.** Limit it to its own namespaces and tiers, set a daily and a monthly cap, and name an owner, the person who answers for it. Store it where that app's other secrets are stored. Engineers sign in with `gw login` and get their own short-lived tokens with `gw token` instead; see [cli.md](cli.md).
- **Move one app at a time.** Run it, then open **Calls** and check that the row shows the right namespace, caller, model, and cost, before moving the next one.
- **Remove the old provider keys once every app has moved.** Make a new key at each provider, put it in the gateway, and delete the old key at the provider. From then on, a key that was copied in the past does not work.

## Before you rely on it

This release was tested with a local stand-in for the AI providers. [first-real-run.md](first-real-run.md) lists the checks to run with your own keys and accounts before production: one real call per provider, sign-in, the email sender, and the host.
