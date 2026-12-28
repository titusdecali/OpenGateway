import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Apps from '../src/pages/Apps.vue'
import { session } from '../src/session'

const first = { app: 'support', id: 'key-1', created_at: 1000, latest: null, disabled_at: null }
const issued = { ...first, key: 'ogr_' + 'a'.repeat(64) }
const latest = { namespace: 'support.chat', model: 'openai/gpt-4.1', provider: 'zenmux',
  status: 'ok', cost_source: 'computed', cost_usd: 0.0032, time: 2000 }

function view() {
  return mount(Apps, { attachTo: document.body, global: { stubs: {
    GwShell: { template: '<main><slot /></main>' }, RouterLink: { template: '<a><slot /></a>' },
  } } })
}
async function create(w: ReturnType<typeof view>) {
  await w.get('form input').setValue('Support')
  await w.get('form').trigger('submit')
  await flushPromises()
}
async function click(w: ReturnType<typeof view>, label: string) {
  await w.findAll('button').find(b => b.text() === label)!.trigger('click')
  await flushPromises()
}
beforeEach(() => {
  session.state = { signedIn: true, needsSetup: false, setupNeedsCode: false,
    user: { id: 'a', role: 'admin', name: 'Admin', email: 'admin@example.com' },
    signIn: { email: false, emailDelivery: false, password: true, oidc: [] } }
})
afterEach(() => {
  sessionStorage.clear()
  session.state = null
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('retries the same interrupted key after refresh only for the issuing admin and clears it on success', async () => {
  const attempts: string[] = []
  vi.stubGlobal('fetch', async (_: string, opts: RequestInit) => {
    if (opts.method !== 'POST') return Response.json({ items: [] })
    attempts.push(opts.body as string)
    if (attempts.length === 1) throw Error('lost response')
    return Response.json(issued)
  })
  const w = view()
  await create(w)
  expect(w.text()).toContain('Retry request')
  expect(JSON.parse(attempts[0]!)).toMatchObject({ app: first.app, issuance_id: expect.stringMatching(/^[0-9a-f-]{36}$/) })
  expect(sessionStorage.length).toBe(1)
  w.unmount()
  session.state!.user!.id = 'other'
  const other = view()
  await flushPromises()
  expect(other.text()).not.toContain('Retry request')
  other.unmount()
  session.state!.user!.id = 'a'
  const resumed = view()
  await flushPromises()
  await click(resumed, 'Retry request')
  expect(attempts).toEqual([attempts[0], attempts[0]])
  expect(resumed.text()).toContain('I saved the key')
  expect(resumed.html()).not.toContain(issued.key)
  expect(sessionStorage.length).toBe(0)
  resumed.unmount()
})

it.each(['conflict', 'abandon', 'invalid'])('stops replaying a pending request on %s', async mode => {
  let posts = 0
  vi.stubGlobal('fetch', async (_: string, opts: RequestInit) => {
    if (opts.method !== 'POST') return Response.json({ items: [first] })
    if (++posts === 1) throw Error('offline')
    return Response.json({}, { status: mode === 'invalid' ? 400 : 409 })
  })
  const w = view()
  await create(w)
  await click(w, mode === 'abandon' ? 'Stop retrying' : 'Retry request')
  if (mode === 'invalid') expect(w.text()).toContain('request was rejected')
  if (mode === 'conflict') expect(w.text()).toContain('revoke any unused key')
  expect(w.text()).toContain('Create reporting key')
  expect(sessionStorage.length).toBe(0)
  expect(posts).toBe(mode === 'abandon' ? 1 : 2)
  w.unmount()
})

it('offers selectable prompts without secrets after clipboard denial and after saving or revisiting the key', async () => {
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(Error('denied'))
  vi.stubGlobal('fetch', async (_: string, opts: RequestInit) =>
    Response.json(opts.method === 'POST' ? issued : { items: [first, { ...first, id: 'key-2', app: 'editor' }] }))
  const w = view()
  await create(w)
  expect(w.get('.gw-copy.highlight').text()).toBe('Copy setup prompt')
  expect(w.findAll('.gw-copy.highlight')).toHaveLength(1)
  await click(w, 'Copy setup prompt')
  const text = w.get('textarea').element.value
  expect(text).toContain('for support.')
  expect(text).toContain('OPENGATEWAY_REPORT_KEY')
  expect(w.text()).toContain('setting name OPENGATEWAY_REPORT_KEY but omits the secret value')
  expect(text).toContain('setting names only')
  expect(text).toContain('If missing')
  expect(text).toContain('key I just created')
  expect(text).toContain('staging and production separate')
  expect(text).not.toContain(issued.key)
  expect(w.get('textarea').element.readOnly).toBe(true)
  await click(w, 'I saved the key')
  await click(w, 'Setup prompt')
  expect(w.get('.gw-copy.highlight').text()).toBe('Copy setup prompt')
  expect(w.get('textarea').element.value).toBe(text)
  w.unmount()
  const again = view()
  await flushPromises()
  await again.get('button[aria-label="Setup prompt for editor"]').trigger('click')
  expect(again.get('textarea').element.value).toContain('for editor.')
  expect(again.html()).not.toContain(issued.key)
  again.unmount()
})

it('polls for the first report and identifies feature, status, provider, model and cost', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  let n = 0
  vi.stubGlobal('fetch', async () => Response.json({ items: [n++ ? { ...first, latest: n > 2 ? { ...latest, cost_source: null, cost_usd: 0 } : latest } : first] }))
  const w = view()
  await flushPromises()
  expect(w.text()).toContain('Waiting for the first report')
  vi.advanceTimersByTime(10000)
  await flushPromises()
  for (const detail of ['support.chat', 'Success', 'ZenMux', 'openai/gpt-4.1', '$0.0032 (estimated)', 'View calls']) {
    expect(w.text()).toContain(detail)
  }
  expect(w.find('.provider svg').exists()).toBe(true)
  vi.advanceTimersByTime(50000)
  await flushPromises()
  expect(w.text()).toContain('Unknown cost')
  expect(w.text()).not.toContain('$0.00')
  w.unmount()
})
