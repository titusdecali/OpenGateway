# Can I route my existing app through OpenGateway?

For [usage reporting](integrating.md), keep your existing SDK and API endpoint. Send usage after each provider attempt from your server. The compatibility restrictions below apply only to [optional routing](routing.md).

Start with a server-side feature that sends text through Chat Completions. Keep its current route available while you test. A successful response alone cannot tell you whether provider routing stayed the same.

| What the app needs | What to check before switching |
| --- | --- |
| Chat Completions | Set the base URL to `https://gateway.example.com/v1` once. The client must let you change the URL and API key. |
| A specific model | Use its exact ID from `GET /v1/models`. Remove `X-GW-Tier` and check key restrictions. A key restricted to one tier can override the model field. An exact model pin has no gateway fallback. |
| A specific upstream vendor | Pinning a model does not pin the company serving it behind a router. OpenRouter’s `provider` object is **not forwarded**. Keep the existing route if this matters. |
| Tools, structured output or reasoning | Compare outgoing requests and responses for the actual adapter and model. The gateway accepts `reasoning_effort` but drops the separate `reasoning` object. |
| Streaming and retries | Test cancellation and late errors. A gateway tier can fall back before the first byte. Keep one retry policy and inspect a timeout before resending a potentially paid request. |
| Responses API, embeddings, image generation, speech or realtime audio | The gateway has no direct equivalents for those endpoints. Keep those calls on their existing paths and report their usage separately. |
| Browser, mobile or extension code | Route through your own authenticated backend. Never ship an app key in client code. |

## What gets forwarded

The [Chat Completions parser](../packages/gateway/src/envelope.ts) handles messages, model selection, temperature, streaming and output limits. Each message needs a role and a content field. Other accepted top-level options are listed below. Individual [provider adapters](../packages/gateway/src/providers/) may translate or omit them.

```text
top_p, tools, tool_choice, parallel_tool_calls, response_format,
stop, seed, presence_penalty, frequency_penalty, logit_bias,
logprobs, top_logprobs, user, reasoning_effort
```

Other top-level options can be silently ignored. Compare the fields your application depends on using fake credentials and synthetic inputs. Avoid logging real prompts, headers or responses.

## Switch one feature at a time

1. Record the existing model, required options, latency, cache behavior and who owns retries. Use the same test inputs before and after.
2. Route one feature behind a switch. Test success, failure, cache hits, timeouts and fallback locally. Confirm that one attempt does not become two paid calls.
3. With approval, [verify one app request](routing.md#3-verify-a-real-app-request). Compare the model and cost with provider activity. Keep a list of tested features and uncovered routes.
4. If behavior differs, restore the previous route for **future** requests. Never replay a timed-out call just to see whether it worked.

The [local coding tool importer](local-usage.md) is separate from gateway traffic. For direct provider calls, [send usage reports](integrating.md) to include them in dashboard totals. Caps apply only to routed calls.
