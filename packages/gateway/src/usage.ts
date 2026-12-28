import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { z } from 'zod'
import { costOf } from './cost'
import type { Deps } from './pipeline'
import { findApiKey } from './rules/detect'
import { hashToken } from './tokens'
import type { AdminApp } from './admin/app'
import { headerSession, SESSION_COOKIE, readBody, requireRole } from './admin/session'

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

// Only the issuing session can reproduce an interrupted response. The database
// retains neither the cookie nor the raw issuance nonce or reporting key.
async function issuanceKey(c: Context, owner: string, app: string, nonce: string) {
  const session = headerSession(c) ?? getCookie(c, SESSION_COOKIE)
  if (!session) throw new Error('Missing authenticated session')
  const text = new TextEncoder()
  const secret = await crypto.subtle.importKey('raw', text.encode(session), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const message = text.encode(JSON.stringify(['opengateway/report-key/v1', owner, app, nonce]))
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', secret, message))
  return 'ogr_' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

export function usageRoutes(deps: Deps) {
  return (app: AdminApp) => {
    const admin = requireRole(deps, 'admin')
    const { db } = deps
    app.post('/report-keys', admin, async c => {
      const { app, issuance_id } = await readBody(c, z.strictObject({ app: appName, issuance_id: z.uuid().optional() }))
      const owner = c.get('user').id
      const nonce = issuance_id ?? crypto.randomUUID()
      const issuance_hash = await hashToken(JSON.stringify([owner, nonce]))
      const key = await issuanceKey(c, owner, app, nonce)
      const digest = await hashToken(key)
      const id = crypto.randomUUID()
      const result = await db.insertInto('report_keys').values({
        id, app, digest, owner, created_at: deps.now(), issuance_hash, revoked_at: null,
      }).onConflict(oc => oc.column('issuance_hash').doNothing()).executeTakeFirst()
      if (Number(result.numInsertedOrUpdatedRows) === 1) return c.json({ id, app, key }, 201)
      const prior = await db.selectFrom('report_keys').select('id')
        .where('issuance_hash', '=', issuance_hash).where('digest', '=', digest)
        .where('revoked_at', 'is', null).where('created_at', '>', deps.now() - 600_000).executeTakeFirst()
      if (!prior) return c.json({ error: { code: 'issuance_conflict', message: 'This key cannot be recovered.', fix: 'Check for an unused key before creating another.' } }, 409)
      return c.json({ id: prior.id, app, key })
    })
    app.get('/report-keys', admin, async c => {
      const rows = await db.selectFrom('report_keys as k').innerJoin('users as u', 'u.id', 'k.owner')
        .leftJoin('call_logs as l', join => join.on(eb => eb('l.id', '=', eb.selectFrom('call_logs as history')
          .select('history.id').whereRef('history.token_id', '=', 'k.id')
          .orderBy('history.time', 'desc').orderBy('history.id', 'desc').limit(1))))
        .select(['k.id', 'k.app', 'k.created_at', 'u.disabled_at', 'l.time', 'l.provider', 'l.model',
          'l.namespace', 'l.cost_usd', 'l.cost_source', 'l.status'])
        .where('k.revoked_at', 'is', null).orderBy('k.created_at', 'desc').execute()
      const items = rows.map(({ id, app, created_at, disabled_at, ...latest }) => ({
        id, app, created_at, disabled_at, last_report: latest.time, latest: latest.time === null ? null : latest,
      }))
      return c.json({ items })
    })
    app.delete('/report-keys/:id', admin, async c => {
      // Keep the unique issuance hash so a delayed retry cannot reactivate a revoked key.
      await db.updateTable('report_keys').set({ revoked_at: deps.now() })
        .where('id', '=', c.req.param('id')).where('revoked_at', 'is', null).execute()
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
    .where('k.revoked_at', 'is', null).where('u.disabled_at', 'is', null).executeTakeFirst()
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
