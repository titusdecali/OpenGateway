// Server only. Pass normalized fields from your provider adapter, never the raw response.
// Register this promise with waitUntil, or run it in a background worker.
export async function reportUsage(env, event) {
  try {
    const url = new URL(env.OPENGATEWAY_URL)
    const key = env.OPENGATEWAY_REPORT_KEY
    if (url.protocol !== 'https:' || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash || !/^ogr_[0-9a-f]{64}$/.test(key)) return 'configuration'
    const { request_id, feature, provider, model, status, latency_ms,
      input_tokens, output_tokens, cached_tokens, cost_usd, estimated_cost_usd, time } = event
    const fields = { request_id, feature, provider, model, status, latency_ms,
      input_tokens, output_tokens, cached_tokens, cost_usd, estimated_cost_usd, time }
    if (Object.values(fields).some(v => v !== undefined &&
        typeof v !== 'string' && !Number.isFinite(v))) return 'invalid'
    const body = JSON.stringify(fields)
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise(resolve => setTimeout(resolve, i * 500 + Math.random() * 200))
      let response
      try {
        response = await fetch(new URL('/v1/usage', url), {
          method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(2000),
          headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
          body,
        })
      } catch { continue }
      await response.body?.cancel()
      if (response.status === 201 || response.status === 200) return 'delivered'
      if (response.status === 429) return 'rate-limited'
      if (response.status < 500 && response.status !== 408) return 'rejected-' + response.status
    }
    return 'unavailable'
  } catch { return 'configuration' }
}
