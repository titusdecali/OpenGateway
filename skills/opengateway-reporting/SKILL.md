---
name: opengateway-reporting
description: Add or audit OpenGateway usage reporting when creating or changing server-side AI model calls, streams, jobs, retries, provider integrations or fallbacks in an app that uses or requests OpenGateway. Skip unrelated apps and calls already routed through OpenGateway.
---

# Track each billable attempt once

Find the app’s existing provider adapter, reporting helper and feature naming convention. Instrument the shared server-side boundary closest to the provider attempt. Pass feature names from the caller. Check background jobs, retries hidden by SDKs, fallbacks and streams. Avoid duplicating an existing hook. Preserve the provider, endpoint, authentication, model, timing, streaming, retry policy and user-visible errors. A response served entirely from the app cache makes no provider call.

Use the existing server secrets `OPENGATEWAY_URL` (trusted HTTPS origin) and `OPENGATEWAY_REPORT_KEY` (write-only, scoped to this app). Check setting names only. If missing, first ask the operator to use their saved key privately. Give exact host-specific steps for the intended environment, including any restart or deployment. Create a key in **Apps** only when needed. Do not mix staging and production. Never request, print or commit secret values. Never embed a key in a browser or mobile bundle. Keep provider keys in the app’s existing server environment.

## Reporting contract

POST JSON to `/v1/usage` with `Authorization: Bearer <reporting key>`. For a new JavaScript adapter, [review the server helper](references/report-usage.mjs). Build an explicit allowlist. Send no prompts, answers, URLs, user identifiers, headers, raw errors, tool arguments or arbitrary metadata.

- `request_id` is a random UUID created once per provider attempt, independent of the user. Reuse the identical event for delivery retries. Give each new provider attempt a new ID.
- `feature` is the stable operation, e.g. `translation.review`. Use one to four lowercase dot-separated segments with digits or hyphens, up to 96 characters. The key supplies the app prefix. Avoid dynamic identifiers, provider names and models in labels.
- `provider` is the API service the app actually called, e.g. `openrouter` or `zenmux`, even for `anthropic/...` models. `model` is the exact model returned. For a failed attempt without a result use the requested model if known. Never guess which model served an alias.
- `status` is `ok`, `failed` or `aborted`. Use integer `latency_ms` for the provider attempt and `time` in Unix milliseconds at completion. Finalize once, including errors and cancellations. For streams consume final usage without buffering or delaying output. Avoid counting cumulative chunks twice.
- Copy known integer `input_tokens`, `output_tokens` and `cached_tokens` (cached reads included in input). Preserve explicit zero. Omit unknown fields. Use `cost_usd` only for the provider’s actual USD charge. Otherwise send `estimated_cost_usd` only with reliable pricing for this exact model, service and usage. Never send both. With neither, OpenGateway can estimate from matching local prices. Flag missing coverage or pricing.
- Schedule delivery independently using the host’s background lifecycle or a queue. Apply a timeout and bounded retries with backoff for transient errors. Never retry the model call to repair delivery. HTTP 201 and 200 mean success. Investigate 409 as a conflicting reused ID. Record only safe failure counters. Preserve the AI result if reporting fails.

## Verify

Use mock providers and a local test receiver. Check each changed path sends one event per visible provider attempt, a repeated delivery keeps the ID, a fallback names the correct service and model, and a tracking outage leaves the user response intact. Check payloads and logs for sensitive fields. Verify price units and missing usage. If SDK retries or interrupted streams hide charges, report that gap. With permission for a real request, compare **Calls** and **Overview** with provider activity. Tell the developer which features were covered and which remain unverified.
