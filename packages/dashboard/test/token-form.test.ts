import { snippets } from '../src/pages/setup/snippets'
import { describe, expect, it } from 'vitest'
import { buildTokenRequest, expiryOptions, parseList, pickExampleNamespace, type TokenContext, type TokenForm } from '../src/token-form'

const form = (over: Partial<TokenForm> = {}): TokenForm => ({
  actorType: 'human', actorId: 'u-ada', ownerId: null, label: 'laptop', namespaces: 'billing.*, support.chat',
  tiers: [], models: '', dailyCap: '', monthlyCap: '', expiry: '24', ...over,
})
const admin: TokenContext = { role: 'admin', userId: 'u-ada', grantTiers: null, grantMaxHours: null }
const engineer: TokenContext = { role: 'engineer', userId: 'u-eli', grantTiers: null, grantMaxHours: 72 }

function ok(r: ReturnType<typeof buildTokenRequest>) {
  if (!r.ok) throw new Error('expected a request, got errors: ' + JSON.stringify(r.errors))
  return r
}

describe('buildTokenRequest', () => {
  it('builds a human token for an admin: actor type, person, and only what was filled in', () => {
    const r = ok(buildTokenRequest(form(), admin))
    expect(r.path).toBe('/tokens')
    expect(r.body).toEqual({ label: 'laptop', actorType: 'human', actorId: 'u-ada', allowedNamespaces: ['billing.*', 'support.chat'], expiresInHours: 24 })
  })

  it('builds an agent token: the agent name is the actor and the owner is a person', () => {
    const r = ok(buildTokenRequest(form({
      actorType: 'agent', actorId: 'invoice-reader', ownerId: 'u-mira', label: 'invoice reader',
      namespaces: 'billing.invoices', tiers: ['cheapest', 'fast-cheap'], models: 'openai/gpt-4.1-mini openai/gpt-4.1',
      dailyCap: '5', monthlyCap: '120.50', expiry: 'never',
    }), admin))
    expect(r.path).toBe('/tokens')
    expect(r.body).toEqual({
      label: 'invoice reader', actorType: 'agent', actorId: 'invoice-reader', ownerId: 'u-mira', allowedNamespaces: ['billing.invoices'],
      allowedTiers: ['cheapest', 'fast-cheap'], allowedModels: ['openai/gpt-4.1-mini', 'openai/gpt-4.1'], dailyCapUsd: 5, monthlyCapUsd: 120.5,
    })
  })

  it("builds an engineer's own token: the own-token route and no actor fields", () => {
    const r = ok(buildTokenRequest(form({ actorType: 'agent', actorId: 'ignored', ownerId: 'ignored', expiry: 'default' }), engineer))
    expect(r.path).toBe('/tokens/mine')
    expect(r.body).toEqual({ label: 'laptop', allowedNamespaces: ['billing.*', 'support.chat'] })
  })

  it('an engineer whose grant limits the tiers must name tiers', () => {
    const limited: TokenContext = { ...engineer, grantTiers: ['cheapest', 'free'] }
    const r = buildTokenRequest(form({ expiry: 'default' }), limited)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.tiers).toMatch(/model choice/)
    const good = ok(buildTokenRequest(form({ expiry: 'default', tiers: ['cheapest'] }), limited))
    expect(good.body.allowedTiers).toEqual(['cheapest'])
  })

  it('an engineer can pick a shorter life, up to the grant', () => {
    expect(ok(buildTokenRequest(form({ expiry: '8' }), engineer)).body.expiresInHours).toBe(8)
  })

  it('reports each missing or wrong field by name, and builds nothing', () => {
    const r = buildTokenRequest(form({ label: '  ', namespaces: ' , ', actorId: '', dailyCap: 'lots', monthlyCap: '-3' }), admin)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['actorId', 'dailyCap', 'label', 'monthlyCap', 'namespaces'])
  })

  it('an agent needs an owner', () => {
    const r = buildTokenRequest(form({ actorType: 'agent', actorId: 'bot', ownerId: null }), admin)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.ownerId).toMatch(/owner/i)
  })

  it('a cap of 0 is a real cap and is sent', () => {
    expect(ok(buildTokenRequest(form({ dailyCap: '0' }), admin)).body.dailyCapUsd).toBe(0)
  })
})

describe('parseList', () => {
  it('splits on commas, spaces and new lines, drops empties and repeats', () => {
    expect(parseList('a, b\nc  a,,')).toEqual(['a', 'b', 'c'])
    expect(parseList('')).toEqual([])
  })
})

describe('expiryOptions', () => {
  it('gives an admin fixed lifetimes and no expiry', () => {
    const values = expiryOptions('admin', null).map((o) => o.value)
    expect(values).toEqual(['1', '8', '24', '168', '720', '2160', 'never'])
  })
  it("limits an engineer to the grant's longest lifetime", () => {
    const o = expiryOptions('engineer', 72)
    expect(o.map((x) => x.value)).toEqual(['default', '1', '8', '24'])
    expect(o[0]!.label).toContain('72')
  })
})

describe('the example call', () => {
  it('picks a registered namespace that the token may use', () => {
    expect(pickExampleNamespace(['billing.*'], ['support.chat', 'billing.invoices', 'billing.refunds'])).toBe('billing.invoices')
    expect(pickExampleNamespace(['*'], ['support.chat'])).toBe('support.chat')
    expect(pickExampleNamespace(['ops.docs'], [])).toBe('ops.docs')
    expect(pickExampleNamespace(['ops.*'], [])).toBe('ops.your-app')
  })

  it('keeps keys out of copied code and identifies the app only when needed', () => {
    const example = { origin: 'https://gw.example.com', namespace: 'billing.invoices', tier: 'smartest', token: 'gw_private' }
    for (const lang of ['openai', 'ts', 'py', 'curl'] as const) {
      expect(snippets(lang, example)).not.toContain('X-GW-Namespace')
      const code = snippets(lang, { ...example, needsNamespace: true })
      expect(code).toContain('GW_TOKEN')
      expect(code).not.toContain(example.token)
      expect(code).toContain(example.tier)
      expect(code).toContain(example.namespace)
      expect(code).toContain(lang === 'curl' ? '"namespace"' : 'X-GW-Namespace')
    }
  })
})
