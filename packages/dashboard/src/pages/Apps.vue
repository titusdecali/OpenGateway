<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { t } from '../i18n'
import { api } from '../api'
import GwButton from '../components/GwButton.vue'
import GwCopy from '../components/GwCopy.vue'
import GwShell from '../components/GwShell.vue'

interface KeyInfo { id: string; app: string; created_at: number; last_report: number | null; disabled_at: number | null }
const keys = ref<KeyInfo[]>([])
const created = ref<{ id: string; app: string; key: string } | null>(null)
const name = ref('')
const slug = computed(() => name.value.trim().toLowerCase().replace(/\s+/g, '-'))
const busy = ref(false)
const error = ref('')
const reveal = ref(false)
const confirm = ref('')
const origin = location.origin
const repo = 'https://github.com/titusdecali/OpenGateway/blob/main/'
const prompt = computed(() => `Connect this app to my OpenGateway at ${origin} using the reporting skill at ${repo}skills/opengateway-reporting/SKILL.md and the integration guide at ${repo}docs/integrating.md. Use the existing server secrets OPENGATEWAY_URL and OPENGATEWAY_REPORT_KEY for ${created.value?.app}. Never print secrets or ask for them in chat. Preserve direct provider calls and streaming. Use a shared background helper for each provider attempt, with stable feature names, the actual provider and model, usage, USD cost when known, timing and outcome. Exclude prompts, responses and personal data. Retry delivery with the same request ID. Test duplicates, failures and streaming without real charges. Show me how to verify the first report in Calls and keep future AI calls covered.`)
const date = (time: number) => new Date(Number(time)).toLocaleString()
let timer: ReturnType<typeof setInterval> | undefined
let sequence = 0
async function refresh() {
  const current = ++sequence
  try {
    const result = await api<{ items: KeyInfo[] }>('/report-keys')
    if (current === sequence) keys.value = result.items
  } catch {
    if (current === sequence) error.value = 'Could not check reporting keys. Refresh to try again.'
  }
}
async function create() {
  if (busy.value) return
  error.value = ''
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.value) || slug.value === 'gateway') {
    error.value = 'Use letters a–z and numbers, optionally joined by hyphens. The name gateway is reserved.'
    return
  }
  busy.value = true
  try {
    created.value = await api('/report-keys', { method: 'POST', body: { app: slug.value } })
    reveal.value = false
    name.value = ''
    await refresh()
  } catch { error.value = 'Could not create a reporting key. Check your connection and try again.' }
  finally { busy.value = false }
}
async function revoke(id: string) {
  error.value = ''
  busy.value = true
  try {
    await api('/report-keys/' + id, { method: 'DELETE' })
    if (created.value?.id === id) created.value = null
    confirm.value = ''
    await refresh()
  } catch { error.value = 'Could not revoke the key. Refresh and check its status.' }
  finally { busy.value = false }
}
onMounted(() => {
  void refresh()
  timer = setInterval(() => {
    if (!document.hidden && keys.value.some(k => !k.last_report && !k.disabled_at)) void refresh()
  }, 10000)
})
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <GwShell>
    <div class="apps">
      <header>
        <h1 class="page-title">{{ t('Apps') }}</h1>
        <p>{{ t('Your app calls AI providers directly. OpenGateway tracks usage without receiving provider keys, prompts or replies.') }}</p>
      </header>
      <section v-if="!created" class="panel">
        <h2>{{ t('Connect an app') }}</h2>
        <form @submit.prevent="create">
          <label>{{ t('App name') }}
            <input v-model="name" class="input" placeholder="support" maxlength="48" required autocomplete="off" autocapitalize="off" />
          </label>
          <GwButton type="submit" variant="primary" :busy="busy">{{ t('Create reporting key') }}</GwButton>
        </form>
        <p v-if="keys.some(k => k.app === slug)">{{ t('This creates another key for') }} <strong>{{ slug }}</strong>{{ t('. Revoke the previous key after switching over.') }}</p>
        <p v-else>{{ t('One key covers every feature and model.') }} {{ t('A feature called') }} <code>chat.reply</code> {{ t('appears as') }} <code>{{ slug || 'support' }}.chat.reply</code>.</p>
      </section>
      <section v-else class="panel">
        <h2>{{ t('Connect {app}', { app: created.app }) }}</h2>
        <p role="status">{{ t('Save these on your app’s server. The key can only submit usage and is shown once. Keep it out of chat and browser code.') }}</p>
        <div class="secret">
          <div><strong>OPENGATEWAY_URL</strong><code>{{ origin }}</code></div>
          <GwCopy :text="origin" label="Copy URL" />
        </div>
        <div class="secret">
          <div><strong>OPENGATEWAY_REPORT_KEY</strong><code>{{ reveal ? created.key : '••••••••••••••••' }}</code></div>
          <button class="btn ghost" @click="reveal = !reveal">{{ reveal ? t('Hide') : t('Show') }}</button>
          <GwCopy :text="created.key" label="Copy key" />
        </div>
        <p>{{ t('Give this prompt to your coding agent in the app’s project. It contains no key. Then use an AI feature and check Calls.') }}</p>
        <div class="actions">
          <GwCopy :text="prompt" label="Copy setup prompt" />
          <a :href="repo + 'docs/integrating.md'" target="_blank" rel="noreferrer">{{ t('Manual guide') }} ↗</a>
          <GwButton @click="created = null">{{ t('I saved the key') }}</GwButton>
        </div>
      </section>
      <p v-if="error" role="alert">{{ t(error) }}</p>
      <section v-if="keys.length" class="panel">
        <header><h2>{{ t('Reporting keys') }}</h2><button class="btn ghost" @click="error = ''; refresh()">{{ t('Refresh') }}</button></header>
        <article v-for="k in keys" :key="k.id">
          <div>
            <strong>{{ k.app }}</strong> <small>· {{ k.id.slice(0, 8) }} · {{ t('Created {date}', { date: date(k.created_at) }) }}</small>
            <p v-if="k.disabled_at">{{ t('Disabled with its owner’s account') }}</p>
            <p v-else-if="k.last_report">{{ t('Last report {date}', { date: date(k.last_report) }) }}</p>
            <p v-else>{{ t('Waiting for the first report') }}</p>
          </div>
          <template v-if="confirm === k.id">
            <span>{{ t('Stop accepting reports for this key?') }}</span>
            <GwButton @click="confirm = ''">{{ t('Cancel') }}</GwButton>
            <GwButton variant="danger" :busy="busy" @click="revoke(k.id)">{{ t('Confirm revoke') }}</GwButton>
          </template>
          <template v-else>
            <RouterLink v-if="k.last_report" :to="{ path: '/logs', query: { namespace: k.app } }">{{ t('View calls') }}</RouterLink>
            <GwButton variant="ghost" @click="confirm = k.id">{{ t('Revoke') }}</GwButton>
          </template>
        </article>
      </section>
      <p>{{ t('Adding another AI feature? Reuse the app’s key and') }} <a :href="repo + 'skills/opengateway-reporting/SKILL.md'" target="_blank" rel="noreferrer">{{ t('reporting skill') }} ↗</a>. {{ t('New feature names appear automatically.') }}</p>
      <details>
        <summary>{{ t('Optional routing and spending limits') }}</summary>
        <p>{{ t('Reports can trigger alerts after a call. To enforce limits before calls, route those calls through OpenGateway and configure provider keys here. Skip reporting for routed calls to avoid double counting.') }}</p>
        <RouterLink to="/setup">{{ t('Set up routing') }}</RouterLink>
      </details>
    </div>
  </GwShell>
</template>

<style scoped>
.apps { max-width: 840px; display: grid; gap: 22px; margin: 12px 0; overflow-wrap: anywhere; }
p, small { color: var(--muted); line-height: 1.55; }
p { margin-top: 6px; }
code, a, strong { color: var(--text); }
code { font-family: var(--font-mono); }
a { text-decoration: underline; text-underline-offset: 3px; }
summary { cursor: pointer; color: var(--muted); }
form, article, .secret, .actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
form { align-items: flex-end; margin: 18px 0 10px; }
label, .secret > div, article > div { display: grid; gap: 5px; flex: 1 1 245px; min-width: 0; }
article, .secret, details { padding: 14px 0; border-top: 1px solid var(--border); }
article p { margin: 0; }
.secret:first-of-type, .actions { margin-top: 16px; }
.actions > :last-child { margin-left: auto; }
[role=alert] { color: var(--negative); }
@media (max-width: 640px) {
  .actions > :last-child { margin-left: 0; }
  form .btn { width: 100%; }
}
</style>
