<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { api } from '../../api'
import GwProvider from '../../components/GwProvider.vue'
import { spendMissing } from '../../compare'
import { callMoney, count, money } from '../../format'
import { t } from '../../i18n'
import { appLabel, RULES_NAMESPACE } from '../../reports'

interface Line {
  namespace: string | null
  model: string | null
  provider: string | null
  spend: number
  reported: number
  estimated: number
  reportedCalls: number
  estimatedCalls: number
  unknown: number
  calls: number
  input: number
  output: number
  cached: number
  missingInput: number
  missingOutput: number
  missingCached: number
}
const props = defineProps<{ query: Record<string, string>; total: number; incomplete?: boolean }>()
const rows = ref<Line[]>([])
const incompleteTokens = computed(() => rows.value.some(r => r.missingInput || r.missingOutput || r.missingCached))
function tokenTotal(n: number, missing: number, calls: number) {
  if (!missing) return count(n)
  return missing >= calls ? '—' : `≥${count(n)}`
}
const more = ref(false)
const busy = ref(false)
const failed = ref(false)
const offset = ref(0)
const expanded = ref('')
let generation = 0
const key = (r: Line) => JSON.stringify([r.namespace, r.provider, r.model])
const period = computed(() => JSON.stringify(props.query))
async function load(start: number) {
  const id = ++generation
  busy.value = true
  failed.value = false
  try {
    const page = await api<{ rows: Line[]; more: boolean }>('/spend', { query: { ...props.query, offset: start } })
    if (id !== generation) return
    if (start && !page.rows.length) return void load(0)
    rows.value = page.rows
    more.value = page.more
    offset.value = start
  } catch {
    if (id === generation) failed.value = true
  } finally {
    if (id === generation) busy.value = false
  }
}
watch(period, () => { void load(offset.value) }, { immediate: true })
function link(r: Line) {
  return { path: '/logs', query: { ...props.query, namespace: undefined, namespace_exact: r.namespace, model: r.model, provider: r.provider } }
}
</script>

<template>
  <section class="card breakdown" :aria-label="t('Spend by feature, provider and model')" :aria-busy="busy">
    <header class="card-head">
      <h2 class="card-title">{{ t('Spend by feature, provider and model') }}</h2>
      <span class="muted">{{ t('USD · Highest spend first') }}</span>
    </header>
    <p v-if="failed" role="alert">{{ t('Could not load spending details.') }} <button class="card-link" @click="load(offset)">{{ t('Retry') }}</button></p>
    <p v-else-if="!rows.length" class="muted">{{ busy ? t('Loading…') : t('No usage recorded for these filters.') }}</p>
    <template v-else>
      <div class="line labels kicker" aria-hidden="true">
        <span>{{ t('App / feature') }}</span><span>{{ t('Model / provider') }}</span><span>{{ t('Calls') }}</span>
        <span>{{ t('Input tokens') }}</span><span>{{ t('Output tokens') }}</span><span>{{ t('Spend') }}</span><span />
      </div>
      <div v-for="r in rows" :key="key(r)" class="entry">
        <button type="button" class="line" :aria-expanded="expanded === key(r)" @click="expanded = expanded === key(r) ? '' : key(r)">
          <span class="app">{{ r.namespace === RULES_NAMESPACE ? t('Rule checks') : r.namespace ? appLabel(r.namespace) : t('No app') }}</span>
          <span class="model">{{ r.model || t('No model recorded') }}<small v-if="r.provider"><GwProvider :provider="r.provider" /></small></span>
          <span class="num metric"><small>{{ t('Calls') }}</small>{{ count(r.calls) }}</span>
          <span class="num metric"><small>{{ t('Input tokens') }}</small>{{ tokenTotal(r.input, r.missingInput, r.calls) }}</span>
          <span class="num metric"><small>{{ t('Output tokens') }}</small>{{ tokenTotal(r.output, r.missingOutput, r.calls) }}</span>
          <span class="num amount">{{ spendMissing(r) ? '—' : money(r.spend) }}<small v-if="r.unknown">{{ t('Incomplete') }}</small>
            <small v-else-if="!incomplete && total > 0">{{ (100 * r.spend / total).toFixed(1) }}%</small></span>
          <span class="toggle" aria-hidden="true">{{ expanded === key(r) ? '−' : '+' }}</span>
        </button>
        <div v-if="expanded === key(r)" class="detail">
          <dl>
            <div><dt>{{ t('Recorded spend') }}</dt><dd>{{ spendMissing(r) ? '—' : callMoney(r.spend) }}</dd></div>
            <div><dt>{{ t('Reported cost') }}</dt><dd>{{ r.reportedCalls ? callMoney(r.reported) : '—' }}</dd></div>
            <div><dt>{{ t('Estimated cost') }}</dt><dd>{{ r.estimatedCalls || r.estimated ? callMoney(r.estimated) : '—' }}</dd></div>
            <div><dt>{{ t('Average per call') }}</dt><dd>{{ r.unknown || !r.calls ? '—' : callMoney(r.spend / r.calls) }}</dd></div>
            <div><dt>{{ t('Cached input tokens') }}</dt><dd>{{ tokenTotal(r.cached, r.missingCached, r.calls) }}</dd></div>
          </dl>
          <p v-if="r.unknown">{{ t('Calls with prices: {priced} of {calls}', { priced: count(r.calls - r.unknown), calls: count(r.calls) }) }}</p>
          <RouterLink v-if="r.namespace && r.model && r.provider" class="card-link" :to="link(r)">{{ t('View these calls') }}</RouterLink>
        </div>
      </div>
      <p v-if="incompleteTokens" class="muted">{{ t('For token counts, — means unavailable and ≥ means some calls omitted this count.') }}</p>
      <footer>
        <span class="muted">{{ t('Expand a row for cost sources and individual calls.') }}</span>
        <div v-if="offset || more" class="pager">
          <button class="card-link" :disabled="busy || !offset" @click="load(Math.max(0, offset - 6))">{{ t('Previous') }}</button>
          <span aria-live="polite">{{ offset + 1 }}–{{ offset + rows.length }}</span>
          <button class="card-link" :disabled="busy || !more" @click="load(offset + rows.length)">{{ t('Next') }}</button>
        </div>
      </footer>
    </template>
  </section>
</template>

<style scoped>
.breakdown { margin-top: 16px; }
header, footer, .pager { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px; }
header { margin-bottom: 14px; }
footer { margin-top: 12px; }
.muted, small, dt { font-size: var(--fs-small); color: var(--muted); }
.line { width: 100%; display: grid; grid-template-columns: 1.2fr 1.7fr .6fr 1fr 1fr .9fr 18px; gap: 12px; align-items: center; padding: 10px 0; text-align: right; }
.line > span { min-width: 0; overflow-wrap: anywhere; }
.line > :nth-child(-n+2) { text-align: left; }
small { display: block; }
.entry { border-top: 1px solid var(--rule); }
button.line { background: transparent; color: inherit; border: 0; font: inherit; cursor: pointer; }
button.line:hover, button.line[aria-expanded=true] { background: var(--raised); }
.amount { font-weight: 600; }
.toggle { font-size: 18px; }
.detail { padding: 12px; background: var(--raised); display: grid; gap: 12px; justify-items: start; }
dl { margin: 0; display: flex; flex-wrap: wrap; gap: 12px 32px; }
dd { margin: 4px 0 0; font-family: var(--font-mono); }
.pager button { min-height: 36px; }
.pager button:disabled { opacity: .45; cursor: default; }
@media (min-width: 861px) { .metric small { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; } }
@media (max-width: 860px) {
  .labels { display: none; }
  .line { grid-template-columns: repeat(3,minmax(0,1fr)) 14px; gap: 6px; text-align: left; }
  .app { grid-area: 1/1/2/3; font-weight: 600; }
  .model { grid-area: 2/1/3/5; color: var(--muted); }
  .model small { display: inline; margin-left: 6px; }
  .amount { grid-area: 1/3; text-align: right; }
  .toggle { grid-area: 1/4; }
  .metric { align-self: end; }
  .metric small { font-family: var(--font-sans, sans-serif); }
}
</style>
