import { evaluateRules } from '../src/alerts/evaluate'
import { createAlertRule } from '../src/alerts/rules'
import { expect, test } from 'vitest'
import { createApp } from '../src/app'
import { measure } from '../src/spend'
import { addUser, signedIn, client } from './admin-helpers'
import { makeDeps, seed } from './helpers'

const event = {
  request_id: 'request-001', feature: 'chat.reply', provider: 'zenmux', model: 'google/gemini',
  input_tokens: 80, output_tokens: 120, cached_tokens: 20, cost_usd: 0.015, status: 'ok', latency_ms: 720,
}

async function setup() {
  const { deps, advance } = await makeDeps()
  const { token } = await seed(deps)
  const admin = await signedIn(deps)
  const issue = async (app = 'support') => (await admin.post('/report-keys', { app })).json() as Promise<{ key: string; id: string }>
  const { key, id } = await issue()
  const app = createApp(deps)
  const send = (body: unknown, credential = key, url = '/v1/usage') => app.request(url, {
    method: 'POST', headers: { authorization: 'Bearer ' + credential, 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  return { deps, advance, admin, key, id, issue, token, send }
}

test('reports are scoped by app, deduped across rotation, visible to alerts and excluded from caps', async () => {
  const { deps, send, admin, issue, id, key } = await setup()
  expect((await send(event)).status).toBe(201)
  const newKey = (await issue()).key
  expect((await send(event, newKey)).status).toBe(200)
  expect((await send({ ...event, cost_usd: 5 })).status).toBe(409)
  const listing = await (await admin.get('/report-keys')).text()
  expect(listing).not.toContain(key)
  expect(JSON.parse(listing).items.find((k: { id: string }) => k.id === id).last_report).toEqual(deps.now())
  const row = await deps.db.selectFrom('call_logs').selectAll().executeTakeFirstOrThrow()
  expect(row).toMatchObject({ namespace: 'support.chat.reply', provider: 'zenmux', model: 'google/gemini', cost_usd: 0.015 })
  const scope = { type: 'namespace' as const, value: 'support' }
  expect(await measure(deps.db, scope, 'spend', 0, deps.now()+1)).toBe(0.015)
  expect(await measure(deps.db, scope, 'calls', 0, deps.now()+1, true)).toBe(0)
  expect((await send(event, (await issue('other')).key)).status).toBe(201)
  expect((await admin.del('/report-keys/' + id)).status).toBe(200)
  expect((await send(event)).status).toBe(401)
})

test('reports reject wrong credentials, user content, invalid counts and disabled owners', async () => {
  const { deps, admin, key, send, token } = await setup()
  await addUser(deps, 'reader', 'viewer')
  expect((await (await signedIn(deps, 'reader@example.com')).post('/report-keys', { app: 'foo' })).status).toBe(403)
  expect((await client(deps).get('/report-keys')).status).toBe(401)
  expect((await admin.post('/report-keys', { app: 'foo.bar' })).ok).toBe(false)
  expect((await send(event, token)).status).toBe(401)
  expect((await send({ namespace: 'support', messages: [{role:'user', content:'hello'}], tier:'fast' }, key, '/v1/run')).ok).toBe(false)
  for (const bad of [{ prompt: 'secret' }, { namespace: 'other' }, { provider: '' }, { feature: 'email@example.org' }, { input_tokens: -1 }, { cached_tokens: 81 }, { cost_usd: -1 }, { estimated_cost_usd: 1 }, { time: 1 }]) {
    expect((await send({ ...event, ...bad })).status).toBe(400)
  }
  expect((await send({ prompt: 'x'.repeat(5000) })).status).toBe(413)
  await deps.db.updateTable('users').set({ disabled_at: deps.now() }).execute()
  expect((await send(event)).status).toBe(401)
})

test('missing price is unknown unless an estimate or matching catalog entry exists', async () => {
  const { deps, send } = await setup()
  const r = { ...event, cost_usd: undefined, model: 'anthropic/claude-opus-5.5' }
  await send(r)
  await send({ ...r, request_id: 'request-002', provider: 'openrouter' })
  await send({ ...r, request_id: 'request-003', estimated_cost_usd: 0.03 })
  expect(await deps.db.selectFrom('call_logs').select(['cost_usd', 'cost_source']).orderBy('request_id').execute()).toMatchObject([
    { cost_source: null }, { cost_source: 'computed', cost_usd: expect.any(Number) }, { cost_source: 'computed', cost_usd: 0.03 },
  ])
})

test('reports trigger one alert for an app and never breach its routing cap', async () => {
  const { deps, send, admin, key } = await setup()
  for (const kind of ['alert', 'cap'] as const) {
    await createAlertRule(deps.db, { name: kind, kind, scopeType: 'namespace', scopeValue: 'support',
      metric: 'spend', window: 'day', threshold: 0.01, recipients: ['ada@example.com'], notifyOwner: false }, deps.now())
  }
  expect((await send({ ...event, request_id: key })).status).toBe(400)
  const results = await Promise.all([send(event), send(event)])
  expect(results.map(r => r.status).sort()).toEqual([200, 201])
  expect(await evaluateRules(deps, 'test@example.com')).toMatchObject({ breaches: 1, emails: 1 })
  const res = await admin.get('/logs?source=routed')
  expect(await res.json()).toMatchObject({ rows: [] })
})

test('absent usage stays distinct from a measured zero in logs and CSV', async () => {
  const { admin, send } = await setup()
  const partial = { ...event, status: 'aborted', cost_usd: undefined, cached_tokens: undefined, output_tokens: undefined, input_tokens: 0 }
  expect((await send(partial)).status).toBe(201)
  const { rows } = await (await admin.get('/logs')).json() as { rows: { id: string }[] }
  expect(rows[0]).toMatchObject({ token_missing: 6, input_tokens: 0, cost_source: null })
  expect(await (await admin.get('/logs/' + rows[0]!.id)).json()).not.toHaveProperty('report_hash')
  expect(await (await admin.get('/logs.csv')).text()).toContain(',0,,,,')
})

test('concurrent issuance and a lost response can be retried without creating a second key', async () => {
  const { admin, send, deps } = await setup()
  const request = { app: 'studio', issuance_id: crypto.randomUUID() }
  const create = () => admin.post('/report-keys', request)
  const responses = await Promise.all([create(), create()])
  expect(responses.map(r => r.status).sort()).toEqual([200, 201])
  const result = await responses[0]!.json() as {key:string;id:string}
  expect(await responses[1]!.json()).toEqual(result)
  expect((await admin.post('/report-keys', { ...request, app: 'elsewhere' })).status).toBe(409)
  const anotherSession = await signedIn(deps)
  expect((await anotherSession.post('/report-keys', request)).status).toBe(409)
  expect((await send(event, result.key)).status).toBe(201)
  const listing = await (await admin.get('/report-keys')).text()
  expect(listing).not.toContain(result.key)
  expect(listing).not.toContain(request.issuance_id)
  expect(JSON.parse(listing).items.filter((item:{app:string}) => item.app==='studio')).toMatchObject([
    { latest: { provider: 'zenmux', model: event.model, namespace: 'studio.chat.reply', cost_usd: 0.015 } },
  ])
  await admin.del('/report-keys/' + result.id)
  expect((await create()).status).toBe(409)
  expect((await send(event, result.key)).status).toBe(401)
  expect(await (await admin.get('/report-keys')).text()).not.toContain('studio')
})

test('access to an interrupted issuance expires without invalidating the issued reporting key', async () => {
  const { admin, send, advance } = await setup()
  const body = { app: 'editor', issuance_id: crypto.randomUUID() }
  const { key } = await (await admin.post('/report-keys', body)).json() as { key: string }
  advance(600_000)
  expect((await admin.post('/report-keys', body)).status).toBe(409)
  expect((await send(event, key)).status).toBe(201)
})
