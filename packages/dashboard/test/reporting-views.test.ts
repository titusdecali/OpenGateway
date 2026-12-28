import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import GwProvider from '../src/components/GwProvider.vue'
import GwSelect from '../src/components/GwSelect.vue'
import LogDetail from '../src/pages/logs/LogDetail.vue'
import { callSummary } from '../src/pages/logs/log-text'
import RankList from '../src/pages/overview/RankList.vue'
import SpendBreakdown from '../src/pages/overview/SpendBreakdown.vue'
import { providerIcon } from '../src/provider-icons'

afterEach(() => vi.unstubAllGlobals())

it('keeps the actual service and its icon separate from the model publisher', async () => {
  const row = { namespace: 'studio.chat.reply', model: 'google/gemini', provider: 'zenmux', spend: 0.01, reported: 0.01, estimated: 0, unknown: 0, calls: 1, input: 40, output: 15, cached: 10 }
  vi.stubGlobal('fetch', async () => Response.json({ rows: [row], more: false }))
  const w = mount(SpendBreakdown, { props: { query: {}, total: 0.01 }, global: { stubs: { RouterLink: true } } })
  await flushPromises()
  expect(w.text()).toContain('google/gemini')
  expect(w.get('.provider').text()).toBe('ZenMux')
  expect(w.get('svg').attributes('viewBox')).toBe('0 0 160 160')
  expect(w.get('path').attributes('d')).toBe(providerIcon('zenmux'))
  expect(providerIcon('zenmux')).not.toBe(providerIcon('google'))
  w.unmount()
})

it('uses a local letter for unrecognized provider names, including Object keys', () => {
  const w = mount(GwProvider, { props: { provider: 'constructor' } })
  expect(w.get('.letter').text()).toBe('C')
  expect(w.text()).toContain('constructor')
  expect(w.find('img').exists()).toBe(false)
  w.unmount()
})

it('shows the provider mark for both the active filter and the keyboard choices', async () => {
  const w = mount(GwSelect, { attachTo: document.body, props: { modelValue: 'openrouter', options: [
    { value: 'openrouter', label: 'OpenRouter', provider: 'openrouter' },
    { value: 'zenmux', label: 'ZenMux', provider: 'zenmux' },
  ] } })
  const button = w.get('[role=combobox]')
  expect(button.get('path').attributes('d')).toBe(providerIcon('openrouter'))
  await button.trigger('keydown', { key: 'ArrowDown' })
  expect(w.findAll('[role=option] .provider-icon')).toHaveLength(2)
  await button.trigger('keydown', { key: 'End' })
  await button.trigger('keydown', { key: 'Enter' })
  expect(w.emitted('update:modelValue')).toEqual([['zenmux']])
  w.unmount()
})

it('distinguishes app-reported failures from OpenGateway routing failures', async () => {
  const row = { id: 'report-abc', time: 1, actor_id: 'studio', purpose: 'chat.reply', provider: 'openrouter', model: 'google/gemini', status: 'failed', error_code: null, attempts: [], cost_source: 'computed', cost_usd: 0.01, input_tokens: 12, output_tokens: 3, latency_ms: 10 }
  vi.stubGlobal('fetch', async () => Response.json(row))
  const w = mount(LogDetail, { props: { id: row.id, people: new Map() }, global: { stubs: { RouterLink: true } } })
  await flushPromises()
  expect(w.text()).toContain('The app reported a failed call.')
  expect(w.text()).toContain('OpenRouter')
  expect(w.text()).toContain('google/gemini')
  expect(w.text()).toContain('chat.reply')
  expect(w.text()).toContain('(estimated)')
  expect(w.text()).not.toContain('Provider key')
  expect(w.text()).not.toContain('Metadata')
  expect(callSummary({ ...row, status: 'aborted' })).toContain('cancelled')
  expect(callSummary({ ...row, status: 'ok' })).toContain('successful')
  w.unmount()
})

it('shows unknown and incomplete costs in rankings instead of presenting missing amounts as free usage', () => {
  const w = mount(RankList, { props: { title: 'Providers', by: 'spend', rows: [
    { key: 'openrouter', label: 'OpenRouter', calls: 1, spend: 0, unknown: 1 },
    { key: 'zenmux', label: 'ZenMux', calls: 2, spend: 1, unknown: 1 },
  ] } })
  expect(w.text()).toContain('Unknown')
  expect(w.text()).toContain('(partial)')
  expect(w.text()).not.toContain('$0.00')
  w.unmount()
})
