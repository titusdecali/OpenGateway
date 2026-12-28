import type { Context } from 'hono'
import { z } from 'zod'
import { costOf } from './cost'
import type { Deps } from './pipeline'
import { findApiKey } from './rules/detect'
import { hashToken } from './tokens'
import type { AdminApp } from './admin/app'
import { readBody, requireRole } from './admin/session'

const appName = z.string().max(48).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).refine(name => name !== 'gateway' && !findApiKey(name))
const tokens = z.number().int().min(0).max(2_147_483_647)
const dollars = z.number().finite().min(0).max(1_000_000).optional()
const report = z.strictObject({
  request_id: z.string().min(8).max(128).regex(/^[a-zA-Z0-9._:-]+$/),
  feature: z.string().max(96).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*){0,3}$/),
  provider: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,47}$/),
  model: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/@+-]{0,199}$/),
  status: z.enum(['ok', 'failed', 'aborted']),
  latency_ms: z.number().int().min(0).max(86_400_000),
  input_tokens: tokens.optional(), output_tokens: tokens.optional(), cached_tokens: tokens.optional(),
  cost_usd: dollars, estimated_cost_usd: dollars,
  time: z.number().int().optional(),
}).refine(r => (r.cached_tokens ?? 0) <= (r.input_tokens ?? 0) &&
  (r.cost_usd === undefined || r.estimated_cost_usd === undefined))

export function usageRoutes(deps: Deps) {
  return (app: AdminApp) => {
    const admin = requireRole(deps, 'admin')
    const { db } = deps
    app.post('/report-keys', admin, async c => {
      const { app } = await readBody(c, z.strictObject({ app: appName }))
      const key = 'ogr_' + crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '')
      const id = crypto.randomUUID()
      await db.insertInto('report_keys').values({
        id, app, digest: await hashToken(key), owner: c.get('user').id, created_at: deps.now(),
      }).execute()
      return c.json({ id, app, key }, 201)
    })
    app.get('/report-keys', admin, async c => {
      const items = await db.selectFrom('report_keys as k').innerJoin('users as u', 'u.id', 'k.owner')
        .select(['k.id', 'k.app', 'k.created_at', 'u.disabled_at'])
        .select(eb => eb.selectFrom('call_logs').select(eb => eb.fn.max('time').as('last'))
          .whereRef('token_id', '=', 'k.id').as('last_report'))
        .orderBy('k.created_at', 'desc').execute()
      return c.json({ items })
    })
    app.delete('/report-keys/:id', admin, async c => {
      await db.deleteFrom('report_keys').where('id', '=', c.req.param('id')).execute()
      return c.json({ ok: true })
    })
  }
}

async function price({ db }: Deps, r: z.infer<typeof report>) {
  if (r.cost_usd !== undefined) return { costUsd: r.cost_usd, costSource: 'provider_reported' as const }
  if (r.estimated_cost_usd !== undefined) return { costUsd: r.estimated_cost_usd, costSource: 'computed' as const }
  if (r.input_tokens !== undefined && r.output_tokens !== undefined) {
    const model = await db.selectFrom('catalog_models').selectAll()
      .where('id', '=', r.provider + '/' + r.model).where('provider', '=', r.provider)
      .where('provider_model_id', '=', r.model).executeTakeFirst()
    if (model && model.price_source !== 'none' && (model.is_free || model.input_price || model.output_price)) {
      return costOf({ inputTokens: r.input_tokens, outputTokens: r.output_tokens,
        cachedTokens: r.cached_tokens ?? 0, reportedCostUsd: null }, model)
    }
  }
  return { costUsd: 0, costSource: null }
}

// Reporting keys have their own table and prefix. They never authorize a provider request.
export async function recordUsage(deps: Deps, c: Context) {
  const { db } = deps
  const key = /^Bearer (ogr_[a-f0-9]{64})$/i.exec(c.req.header('authorization') ?? '')?.[1]
  const auth = key && await db.selectFrom('report_keys as k').innerJoin('users as u', 'u.id', 'k.owner')
    .select(['k.id', 'k.app']).where('k.digest', '=', await hashToken(key))
    .where('u.disabled_at', 'is', null).executeTakeFirst()
  if (!auth) return c.json({ error: 'Use an active reporting key.' }, 401)
  const body = report.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'Invalid usage report.', fields: body.error.issues.map(i => i.path[0] ?? 'body') }, 400)
  const r = body.data
  if ([r.request_id, r.feature, r.provider, r.model].some(findApiKey)) {
    return c.json({ error: 'Use non-sensitive identifiers.' }, 400)
  }
  const now = deps.now()
  const time = r.time ?? now
  if (time < now - 30 * 86400000 || time > now + 60000) return c.json({ error: 'Check the event time in Unix milliseconds.' }, 400)
  // Scope retries to the app, even across key rotation. Hash the validated fields in schema order.
  const id = 'report-' + await hashToken(auth.app + ':' + r.request_id)
  const report_hash = await hashToken(JSON.stringify(r))
  const { costUsd, costSource } = await price(deps, r)
  const result = await db.insertInto('call_logs').values({
    token_missing: (r.input_tokens === undefined ? 1 : 0) | (r.output_tokens === undefined ? 2 : 0) | (r.cached_tokens === undefined ? 4 : 0),
    id, report_hash, time: Math.min(now, time), latency_ms: r.latency_ms, status: r.status,
    request_id: r.request_id, namespace: auth.app + '.' + r.feature, tier: null, purpose: r.feature,
    actor_type: 'agent', actor_id: auth.app, owner_id: null, token_id: auth.id,
    provider: r.provider, provider_key_label: null, model: r.model, attempts: '[]', attempt_count: 1,
    rule_id: null, rule_hits: null, input_tokens: r.input_tokens ?? 0, output_tokens: r.output_tokens ?? 0,
    cached_tokens: r.cached_tokens ?? 0, cost_usd: costUsd, cost_source: costSource, error_code: null, metadata: null,
  }).onConflict(oc => oc.column('id').doNothing()).executeTakeFirst()
  if (Number(result.numInsertedOrUpdatedRows) === 1) return c.json({ recorded: true }, 201)
  const prior = await db.selectFrom('call_logs').select('report_hash').where('id', '=', id).executeTakeFirst()
  if (prior?.report_hash !== report_hash) return c.json({ error: 'Request ID already used for a different report.' }, 409)
  return c.json({ recorded: false, duplicate: true })
}
