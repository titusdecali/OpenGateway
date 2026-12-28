# Connect an app and check its AI spend

Start with one server-side feature, such as support chat. You’re done when a request **from that feature** appears in **Calls** under the right app and model.

- **No gateway yet?** [Install it](../README.md#set-it-up-for-your-company) or [give the setup prompt to a coding agent](../SETUP_PROMPT.md).
- **Already finished the wizard?** Use the access key it just created. Skip to step 2.
- **Joining a team?** Ask your admin for a key limited to your app, its gateway address and an allowed model choice. Have the key delivered through your team’s secret manager.

## 1. Give the feature its own name and limit

In **Access → Apps → Add app**, enter a name. Check the short name under **For engineers**. This is the name you’ll see in reports. Dots group related features.

| Short name | What it measures |
| --- | --- |
| `support.chat` | Replies to customers |
| `support.summary` | Ticket summaries |
| `billing.invoices` | Reading invoices |

Register the parent `support` too if you want a shared budget. A limit on `support` covers both support features. Separate keys let you revoke one feature without disrupting the other.

**Create app and send a test message** creates a key and sends a potentially billable request. Save the key immediately. You only see it once. For an existing app, use **Access → Access keys → New access key** if you need a replacement. Update the app and revoke the old key.

The wizard offers a $20 monthly limit you can edit or leave blank. Apps added later need their own limit. In **Alerts and limits → New spending limit**, check the selected app, amount and period. A spending limit stops new calls once recorded spending reaches it. An alert only notifies you. Calls in progress can take you over. Limits reset on UTC calendar boundaries. [How limits work](budgets-and-alerts.md)

## 2. Change three settings in your app

Use a server-side client that supports **OpenAI Chat Completions** and a custom base URL. If your app only supports the Responses API or another protocol, use a Chat Completions adapter in the backend. Keep keys out of browsers, mobile builds, source control and chat.

| App setting | What to enter |
| --- | --- |
| Base URL | Copy **Gateway address**, including `/v1` exactly once. Example: `https://gateway.example.com/v1` |
| API key | The app’s **access key** (`gw_…`). Keep the provider key in OpenGateway. |
| Model | Copy **Model**. The wizard tests `cheapest`, which can cost money. For a restricted key, use an allowed choice. |

Save the changes and restart or redeploy the app if it reads settings at startup. A key for one exact app needs no extra headers. For a wildcard or multi-app key, send `X-GW-Namespace` with a registered short name on each request. For example, use `X-GW-Namespace: support.chat`.

**Writing code?** See the [curl, TypeScript and Python examples](../README.md#call-it). The raw endpoint is `POST /v1/chat/completions`. The gateway also has a [native request format](envelope.md).

## 3. Verify a real app request

1. Send one short, non-sensitive message through your app. Note the time. The wizard’s test only confirms the gateway can reach a provider.
2. As an admin or viewer, open **Calls**. Filter by app and open the new row. Check the time, caller, status, actual model, provider, token counts and cost. A model choice such as `cheapest` can resolve to different models over time.
3. Open **Overview → Spend by app and model**. Choose the date range and app. Expand a row to see its cost sources, average per call and cached input. **View these calls** opens that exact app, provider, model and time window. Use **Export CSV** in Calls for reconciliation.
4. Confirm the limit in **Alerts and limits**. If you need email, configure and test the sender in **Settings**.

![Example showing the expanded cost breakdown for eng.code-review](screenshots/spend.jpg)

In this sample, `eng.code-review` sent 226 calls to Claude Sonnet 4.5 through Anthropic. The gateway estimated **$18.65** from usage and prices. Two calls lack complete costs, so the average is hidden. **$0.00 provider reported** means no provider-reported dollars were included in that subtotal. It does not mean the calls were free.

**Reading the amount.** Spend is recorded in USD. Some providers report the charge. Otherwise OpenGateway estimates it from token usage and model prices. Cached tokens are included in input. An incomplete amount can miss charges, including interrupted requests. Check the provider’s invoice for final charges and credit balance. Only traffic routed through this gateway is counted here.

## If the first call fails

| Symptom | First thing to check |
| --- | --- |
| No new row | Verify the app loaded the new settings, can reach the gateway and uses Chat Completions. Check `/healthz` at the gateway root. In a container, `localhost` refers to that container. |
| 401 | Use the app’s active access key. Check whether it expired, was revoked or its owner was disabled. |
| Missing or disallowed app | Check the short name, key permissions and `X-GW-Namespace` for multi-app keys. |
| No model available | Check the provider key and active models under **Models**. Use the choice the wizard tested if the key permits it. |
| Budget exceeded | Read the reset time. Check app, key and shared limits before changing anything. |
| Timeout or provider error | Inspect **Calls** and the provider’s usage before retrying. The first attempt may have been billed. |

Move one feature at a time. Keep a rollback path while verifying each change. After all direct users of a provider key have migrated, rotate that key in the gateway and retire the old one at the provider. [Production checks](first-real-run.md)
