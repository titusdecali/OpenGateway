# Route AI calls through OpenGateway (optional)

Use this only for centralized provider credentials, routing rules or limits on routed requests. To track spending while keeping your existing provider connections, [use reporting](integrating.md). **Never send a separate usage report for a routed call.** OpenGateway already records it.

Sign in as an admin and open **Apps → Set up routing** at `/admin/setup`. For this mode the server receives the full request and provider key. Give your app a separate routing access key. A reporting key cannot make model requests.

## Before switching an existing app

**Measure the real request path.** OpenGateway adds network and database work before contacting the model. Compare direct and routed requests from your app’s backend using the same model and input. Check time to first token, total response time and error rate. Test with approved costs and keep the previous route available for rollback.

Workers normally run [near the incoming request](https://developers.cloudflare.com/workers/configuration/placement/). Opening the dashboard does not establish where a backend request runs. Check provider availability from the deployed app. For example, [Google lists supported Gemini API regions](https://ai.google.dev/gemini-api/docs/available-regions).

Check the [compatibility table](compatibility.md) first. Identify the exact model, routing options, retries and streaming behavior you need to keep. The wizard’s `cheapest` choice is for a first test. It can change an existing app’s model. Keep incompatible routes unchanged and [report their usage separately](integrating.md).

## 1. Give the feature its own name and limit

### Choose feature names

List the operations you want to compare, including background jobs. Use one stable name per operation. Each name can have up to five dot-separated parts using lowercase letters, digits and hyphens. Reserve the `gateway` root for OpenGateway.

- Compare a single product’s features with `support.chat` and `support.summary`.
- For several products or environments, add a consistent prefix such as `myapp.prod.support.chat` or `myapp.test.support.chat`.
- Keep model names, customer names, IDs and request text out of labels. A model change should leave the feature’s history together.
- If one call serves several purposes, assign it to one feature. Separate calls for drafting and reviewing can have separate names.

### Register the feature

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

Use a server-side client that supports **OpenAI Chat Completions** and a custom base URL. If your app requires a different endpoint, keep its existing route until you have tested an adapter. Keep keys out of browsers, mobile builds, source control and chat.

| App setting | What to enter |
| --- | --- |
| Base URL | Copy **OpenGateway API URL**, including `/v1` exactly once. Example: `https://gateway.example.com/v1` |
| API key | The app’s **access key** (`gw_…`). Keep the provider key in OpenGateway. |
| Model | For a new test, copy **Model**. For an existing app, preserve its exact model and [check key restrictions](compatibility.md). |

Save the changes and restart or redeploy the app if it reads settings at startup. A key for one exact app needs no extra headers. For a wildcard or multi-app key, send `X-GW-Namespace` with a registered short name on each request. For example, use `X-GW-Namespace: support.chat`.

**Writing code?** See the [curl, TypeScript and Python examples](#call-it). The raw endpoint is `POST /v1/chat/completions`. The gateway also has a [native request format](envelope.md).

## 3. Verify a real app request

1. Send one short, non-sensitive message through your app. Note the time. The wizard’s test only confirms the gateway can reach a provider.
2. As an admin or viewer, open **Calls**. Filter by app and open the new row. Check the time, caller, status, actual model, provider, token counts and cost. A model choice such as `cheapest` can resolve to different models over time.
3. Open **Overview → Spend by feature, provider and model**. Choose the date range and app. Expand a row to see its cost sources, average per call and cached input. **View these calls** opens that exact app, provider, model and time window. Use **Export CSV** in Calls for reconciliation.
4. Confirm the limit in **Alerts and limits**. If you need email, configure and test the sender in **Settings**.

[Read the cost breakdown](costs.md) · [Add a link in your admin dashboard](operating.md#link-from-your-admin-dashboard)

**Reading the amount.** Spend is recorded in USD. Some providers report the charge. Otherwise OpenGateway estimates it from token usage and model prices. Cached tokens are included in input. An incomplete amount can miss charges, including interrupted requests. Check the provider’s invoice for final charges and credit balance. The same dashboard also includes direct calls your apps report.

## If the first call fails

| Symptom | First thing to check |
| --- | --- |
| No new row | Verify the app loaded the new settings, can reach the gateway and uses Chat Completions. Check `/healthz` at the gateway root. In a container, `localhost` refers to that container. |
| 401 | Use the app’s active access key. Check whether it expired, was revoked or its owner was disabled. |
| Missing or disallowed app | Check the short name, key permissions and `X-GW-Namespace` for multi-app keys. |
| No model available | Check the provider key and active models under **Models**. Use the choice the wizard tested if the key permits it. |
| Budget exceeded | Read the reset time. Check app, key and shared limits before changing anything. |
| Timeout or provider error | Inspect **Calls** and the provider’s usage before retrying. The first attempt may have been billed. |

Move one feature at a time. Keep a rollback path. Retire old credentials only after verifying that no direct route or background job still needs them. [Production checks](first-real-run.md)

### Call it

Use a client that supports **Chat Completions** and a custom base URL. The examples use the setup wizard’s single-app key. For TypeScript or Python, install the `openai` package in the app using its package manager. Set `GW_TOKEN` in your server’s secret store and replace the example address. A request can incur a charge.

curl (run in a private terminal with `GW_TOKEN` already set)

```sh
printf 'Authorization: Bearer %s\n' "$GW_TOKEN" | curl -sS https://gateway.example.com/v1/chat/completions \
  -H @- -H "Content-Type: application/json" \
  -d '{"model":"cheapest","messages":[{"role":"user","content":"Say hello in five words."}]}'
```

TypeScript:

```ts
import OpenAI from 'openai'

const gateway = new OpenAI({
  apiKey: process.env.GW_TOKEN,
  maxRetries: 0,
  baseURL: 'https://gateway.example.com/v1',
})

const answer = await gateway.chat.completions.create({
  model: 'cheapest',
  messages: [{ role: 'user', content: 'Say hi in five words.' }],
})
console.log(answer.choices[0].message.content)
```

Python:

```python
import os
from openai import OpenAI

gateway = OpenAI(
    api_key=os.environ["GW_TOKEN"],
    max_retries=0,
    base_url="https://gateway.example.com/v1",
)
answer = gateway.chat.completions.create(
    model="cheapest",
    messages=[{"role": "user", "content": "Say hi in five words."}],
)
print(answer.choices[0].message.content)
```

A key that allows multiple apps or a wildcard also needs the header `X-GW-Namespace`. [docs/envelope.md](envelope.md) has the gateway's own request format, the full header list, and both endpoints.

### Model choice or exact model

A tier such as `fast-cheap` lets the gateway pick the best model that fits and fall back to another if the first one fails. Pin an exact model, from `GET /v1/models`, only when the app needs that one model by name; a pinned model has no fallback. The examples above use `cheapest`, the same choice the wizard tests. It can be a paid model.

### Streaming

Set `"stream": true` in the request body, or use the SDK's own streaming call, to get the answer as it is written. Fallback to another model happens only before the first byte arrives; a provider failure after that ends the stream, and the caller sends a new request to try again. See [docs/envelope.md](envelope.md#streaming).

### When it says no

Every error comes back with a `code`, a `message`, and a `fix`. The ones an app is most likely to hit:

| What happens | Code | What to do |
|---|---|---|
| `invoices.reader` passes its $2 monthly limit | `budget_exceeded` | Wait for the reset the message names, or ask an admin to raise the cap. |
| `reports.nightly`'s pinned model is retired or not on that key | `model_not_allowed` | Ask an admin to update the pin, or switch it to a tier. |
| A content rule stops the call | `rule_blocked` | Change the request, or ask an admin about the rule. |

The full list, with every other code, is in [docs/envelope.md](envelope.md#errors).
