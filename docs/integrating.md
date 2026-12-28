# Report AI usage from your app

Keep your app’s existing AI client and provider credentials. Send OpenGateway a small JSON record **after each provider attempt**. No model or feature registration is required. Your app must still work during a reporting outage.

[Install OpenGateway](../README.md#set-it-up-for-your-company) · [Use a coding agent](../SETUP_PROMPT.md#2-connect-my-app) · [Install the developer skill](../README.md#keep-new-ai-calls-covered)

## 1. Create one reporting key per app

Sign in as an admin. In **Apps**, choose a stable app name and select **Create reporting key**. Use up to 48 lowercase letters or digits with single hyphens between words. The name `gateway` is reserved. Consider separate names for production and staging.

Store these settings in the app’s **server** environment. Keep secrets out of browsers, mobile packages, source control, chat and logs.

| Setting | Value |
| --- | --- |
| `OPENGATEWAY_URL` | Your OpenGateway URL, such as `https://ai.example.org`. Leave off `/admin` and `/v1`. |
| `OPENGATEWAY_REPORT_KEY` | The write-only `ogr_…` key shown once. |

Creating a reporting key does not install it on your app server. Save it privately before copying the setup prompt. Use the prompt in your app project to get host-specific instructions. If you already have a saved key, reuse it for the same environment. Set both values on each server that makes AI calls, then restart or redeploy as required. Keep staging and production separate.

A reporting key can submit records for one app. It cannot read data or make model calls. To rotate, create another key for the same app, switch the server secret, confirm a new report and choose **Revoke** on the old key in **Apps**. Disabling the owner also disables their keys.

**If the connection drops while creating a key**, choose **Retry request** in the same tab within 10 minutes, using the same sign-in session. OpenGateway returns the same key. After that window or a new sign-in, check the key list and revoke any unused key before creating another.

**Need the instructions again?** In **Apps**, choose **Setup prompt** beside the app. The prompt contains no key. You can select the text by hand if the browser blocks clipboard access.

## 2. Add a background report

Instrument the shared server-side AI client. Pass the feature name from each caller. Include jobs, streams and fallbacks. Avoid duplicate hooks at both the caller and client level. OpenGateway already counts [requests routed through it](routing.md).

### Choose feature names

For an app called `support`, send `chat.reply` or `ticket.summary`. The key supplies `support.` automatically. Keep the label stable when a model changes. Use a separate name for each operation you want to compare. Avoid customer names, dynamic IDs or private information.

### JavaScript example

Copy [report-usage.mjs](../skills/opengateway-reporting/references/report-usage.mjs) to your server. This example wraps a non-streaming OpenRouter Chat Completions request on a Worker. It assumes one provider attempt per SDK call. The reporting helper requires HTTPS. Keep your existing client and adapt the fields to your provider. Here `client` is already configured for OpenRouter and `ctx` is the Worker execution context.

```js
import { reportUsage } from './report-usage.mjs'

export async function reply(client, options, env, ctx) {
  const request_id = crypto.randomUUID()
  const started = Date.now()
  let result
  let status = 'failed'
  try {
    result = await client.chat.completions.create(options)
    status = 'ok'
    return result
  } catch (error) {
    if (error?.name === 'AbortError') status = 'aborted'
    throw error
  } finally {
    const u = result?.usage
    const event = {
      request_id, feature: 'chat.reply', provider: 'openrouter',
      model: result?.model ?? options.model, status,
      latency_ms: Date.now() - started, time: Date.now(),
      input_tokens: u?.prompt_tokens ?? undefined,
      output_tokens: u?.completion_tokens ?? undefined,
      cached_tokens: u?.prompt_tokens_details?.cached_tokens ?? undefined,
      cost_usd: u?.is_byok ? undefined : u?.cost ?? undefined,
    }
    ctx.waitUntil(reportUsage(env, event).then(outcome => {
      if (outcome !== 'delivered') console.warn('Usage delivery', outcome)
    }))
  }
}
```

For Node, use your app’s background job mechanism with `process.env`. For reliable delivery across restarts, queue the event and monitor failed jobs. The helper retries transient failures twice with a two-second timeout per attempt. It drops additional fields and refuses redirects. It cannot guarantee delivery. Retry **the same event**, never the AI request. Reuse the ID across delivery retries and generate a fresh one for each new provider attempt. A stream produces one event on completion, failure or cancellation. Read final usage once, without delaying or buffering output.

Adapt error handling to your SDK’s cancellation signal. Preserve the original error or cancellation. Send `failed` or `aborted` with known usage and the requested model when a response never arrived. An SDK may hide retries or final stream usage. Record this coverage gap. Skip app-cache hits that make no AI call.

### HTTP contract

Send one object to **POST `/v1/usage`** at your OpenGateway URL. Set `Content-Type: application/json` and `Authorization: Bearer <reporting key>`. Maximum 4 KiB. Use only the fields below. Omit unknown optional values instead of sending nulls or invented zeroes.

| Required field | Value |
| --- | --- |
| `request_id` | Random UUID per attempt. Accepts 8–128 letters, digits or `._:-`. |
| `feature` | Up to four dot-separated parts, 96 characters total. Each part uses lowercase letters or digits with optional single hyphens between words. |
| `provider` | API service your app contacted, e.g. `openrouter`, `zenmux`, `google`. Up to 48 lowercase letters, digits, hyphens or underscores, starting with a letter or digit. |
| `model` | Exact returned model, including any prefix. Up to 200 letters, digits or `._:/@+-`, starting with a letter or digit. |
| `status` | `ok`, `failed` or `aborted`. |
| `latency_ms` | Provider duration in whole milliseconds, 0–86,400,000. |

| Optional field | Value |
| --- | --- |
| `time` | Completion time in Unix milliseconds, within the last 30 days. Defaults to arrival time. |
| `input_tokens`, `output_tokens`, `cached_tokens` | Counts from 0 to 2,147,483,647. Include cached reads in input. Only send cached tokens if input is known. |
| `cost_usd` | Actual USD amount from the provider, 0–1,000,000. For bring-your-own-key pricing, check for separate upstream charges. |
| `estimated_cost_usd` | Estimate in the same USD range from verified pricing, only if the actual cost is unavailable. Never send both cost fields. |

Without a cost field, OpenGateway can estimate from both token counts and matching local provider and model prices. A new reporting-only installation may have no prices. In that case send a reliable app estimate or expect **unknown cost**. [How to read the totals](costs.md)

## 3. Verify a real app request

1. Test with a mock provider first. Deliver the identical report twice and check for HTTP 201 followed by 200 and a single record. Simulate a tracking outage and confirm the AI result is unchanged.
2. With approval for any cost, use one feature in your app. In **Calls**, check the time, full feature name, provider icon and name, model, status, usage and cost.
3. Open **Overview → Spend by feature, provider and model** and select **View these calls**. Compare with provider activity. Repeat for each provider and important feature. Set an alert under **Alerts**. Direct calls cannot be stopped by OpenGateway.

## If the first call fails

| Result | Check |
| --- | --- |
| No row | Verify `/healthz`, server settings, background job completion, date filters and delivery counters. |
| 400 or 413 | Check the schema, timestamp, cached tokens and 4 KiB limit. Never send prompts, answers, credentials or raw errors. |
| 401 | Check the reporting key, active owner and server secret deployment. |
| 409 | This app reused an ID with different fields. Investigate the collision before retrying. |
| Timeout or 5xx | Retry the unchanged event with bounded backoff. Track missed deliveries. |

[Production checklist](first-real-run.md) · [Admin dashboard link](operating.md#link-from-your-admin-dashboard)
