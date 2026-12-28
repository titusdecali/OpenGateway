<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { t } from '../i18n'
import { api, ApiError } from '../api'
import { callMoney } from '../format'
import { session } from '../session'
import { onShow } from '../use-load'
import GwProvider from '../components/GwProvider.vue'
import GwButton from '../components/GwButton.vue'
import GwCopy from '../components/GwCopy.vue'
import GwShell from '../components/GwShell.vue'

interface Latest {
  namespace: string; provider: string; model: string; time: number
  status: 'ok' | 'failed' | 'aborted'; cost_usd: number; cost_source: 'provider_reported' | 'computed' | null
}
interface KeyInfo { id: string; app: string; created_at: number; latest: Latest | null; disabled_at: number | null }
interface Issuance { app: string; issuance_id: string }
const user = session.state?.user?.id
const storageKey = user ? 'og:pending-report-key:' + user : null
const pending = ref<Issuance | null>(null)
const openPrompt = ref('')
const listError = ref(false)
let active = true

function validApp(app: string) {
  return app.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(app) && app !== 'gateway'
}

// Keep only an interrupted operation's ID and app in this tab. No key is persisted.
function savePending(value: Issuance | null) {
  pending.value = value
  if (!storageKey) return
  try {
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value))
    else sessionStorage.removeItem(storageKey)
  } catch { /* Storage blocked. Retry in memory while this page stays open. */ }
}

function restorePending() {
  if (!storageKey) return
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) || 'null')
    if (typeof value?.app === 'string' && validApp(value.app) &&
        typeof value.issuance_id === 'string' && /^[0-9a-f-]{36}$/.test(value.issuance_id)) {
      pending.value = { app: value.app, issuance_id: value.issuance_id }
    }
  } catch { /* A malformed or inaccessible entry is never replayed. */ }
}

function abandon() {
  savePending(null)
  error.value = ''
  void refresh()
}

async function showPrompt(id: string) {
  openPrompt.value = id
  await nextTick()
  const field = document.getElementById('prompt-' + id) as HTMLTextAreaElement | null
  field?.focus()
  field?.select()
}

function amount(row: Latest) {
  if (!row.cost_source) return t('Unknown cost')
  return t(row.cost_source === 'computed' ? '{cost} (estimated)' : '{cost} (reported by app)', { cost: callMoney(row.cost_usd) })
}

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
const promptFor = (app: string) => `Connect this app to my OpenGateway at ${origin} using the reporting skill at ${repo}skills/opengateway-reporting/SKILL.md and the integration guide at ${repo}docs/integrating.md. Install the skill in this project and add a reminder to the project agent instructions. Check whether OPENGATEWAY_URL and OPENGATEWAY_REPORT_KEY are configured on the intended app servers for ${app}. Reuse them when present. If missing, give me exact private setup steps for my host using the key I just created. This prompt contains setting names only. The server reads the secret value at runtime and the key identifies the app in OpenGateway. Keep staging and production separate. Never print secrets or ask for them in chat. Preserve direct provider calls and streaming. Use a shared background helper for each provider attempt, with stable feature names, the actual provider and model, usage, USD cost when known, timing and outcome. Exclude prompts, responses and personal data. Do not report calls already routed through OpenGateway. Keep delivery failures out of the AI response path. Retry transient delivery failures with the same request ID and body. Test duplicates, failures and streaming without real charges. Ask before deploying or making paid calls. Show me how to verify the first report in Calls and Overview and keep future AI calls covered.`
const date = (time: number) => new Date(Number(time)).toLocaleString()
let timer: ReturnType<typeof setInterval> | undefined
let sequence = 0
let lastCheck = 0
async function refresh() {
  lastCheck = Date.now()
  const current = ++sequence
  try {
    const result = await api<{ items: KeyInfo[] }>('/report-keys')
    if (current === sequence) {
      keys.value = result.items
      listError.value = false
    }
  } catch {
    if (current === sequence) listError.value = true
  }
}
async function create() {
  if (busy.value) return
  error.value = ''
  if (!pending.value && !validApp(slug.value)) {
    error.value = 'Use letters a–z and numbers, optionally joined by hyphens. The name gateway is reserved.'
    return
  }
  busy.value = true
  try {
    if (!pending.value) savePending({ app: slug.value, issuance_id: crypto.randomUUID() })
    const issued = await api<{ id: string; app: string; key: string }>('/report-keys', { method: 'POST', body: pending.value })
    if (!active) return
    created.value = issued
    savePending(null)
    reveal.value = false
    openPrompt.value = ''
    name.value = ''
    await refresh()
  } catch (e) {
    if (!active) return
    if (e instanceof ApiError && e.status === 400) {
      name.value = pending.value?.app ?? name.value
      savePending(null)
      error.value = 'The request was rejected. Check the app name and try again.'
    } else if (e instanceof ApiError && e.status === 409) {
      savePending(null)
      error.value = 'This key can no longer be recovered. Check the list and revoke any unused key before creating a replacement.'
      await refresh()
    } else if (!pending.value) {
      error.value = 'Open the dashboard over HTTPS to create a reporting key.'
    }
  }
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
onShow(refresh)
onMounted(() => {
  restorePending()
  timer = setInterval(() => {
    if (!document.hidden && Date.now() - lastCheck > 1000 && keys.value.some(k => !k.latest && !k.disabled_at)) void refresh()
  }, 10000)
})
onUnmounted(() => { active = false; clearInterval(timer) })
</script>

<template>
  <GwShell>
    <div class="apps">
      <header>
        <h1 class="page-title">{{ t('Apps') }}</h1>
        <p>{{ t('Your app calls AI providers directly. OpenGateway tracks usage without receiving provider keys, prompts or replies.') }}</p>
      </header>
      <section v-if="pending" class="panel" role="status">
        <h2>{{ t('Reporting key for {app}', { app: pending.app }) }}</h2>
        <p v-if="busy">{{ t('Requesting the key…') }}</p>
        <template v-else>
          <p>{{ t('The request was interrupted. Retry within 10 minutes in this sign-in session to recover the same key. If you stop, check the list and revoke any unused key.') }}</p>
          <div class="actions">
            <GwButton variant="primary" @click="create">{{ t('Retry request') }}</GwButton>
            <GwButton variant="ghost" @click="abandon">{{ t('Stop retrying') }}</GwButton>
          </div>
        </template>
      </section>
      <section v-else-if="!created" class="panel">
        <h2>{{ t('Connect an app') }}</h2>
        <form @submit.prevent="create">
          <label>{{ t('App name') }}
            <input v-model="name" class="input" placeholder="myAppName" maxlength="48" required autocomplete="off" autocapitalize="off" />
          </label>
          <GwButton type="submit" variant="primary" :busy="busy">{{ t('Create reporting key') }}</GwButton>
        </form>
        <p v-if="keys.some(k => k.app === slug)">{{ t('This creates another key for') }} <strong>{{ slug }}</strong>{{ t('. Revoke the previous key after switching over.') }}</p>
        <p v-else>{{ t('One key covers every feature and model.') }} {{ t('A feature called') }} <code>chat.reply</code> {{ t('appears as') }} <code>{{ slug || 'myAppName' }}.chat.reply</code>.</p>
      </section>
      <section v-else class="panel">
        <h2>{{ t('Connect {app}', { app: created.app }) }}</h2>
        <p role="status">{{ t('1. Click Copy key and save the secret value in your password manager. You’ll only see it here once. Keep it out of chat and screenshots.') }}</p>
        <div class="secret">
          <div><strong>OPENGATEWAY_URL</strong><code>{{ origin }}</code></div>
          <GwCopy :text="origin" label="Copy URL" />
        </div>
        <div class="secret">
          <div><strong>OPENGATEWAY_REPORT_KEY</strong><code>{{ reveal ? created.key : '••••••••••••••••' }}</code></div>
          <button class="btn ghost" @click="reveal = !reveal">{{ reveal ? t('Hide') : t('Show') }}</button>
          <GwCopy :text="created.key" label="Copy key" />
        </div>
        <p>{{ t('2. Give your coding agent the setup prompt. It includes the setting name OPENGATEWAY_REPORT_KEY but omits the secret value. Follow the instructions to save the URL and key privately on your app server.') }}</p>
        <div class="actions">
          <GwCopy :text="promptFor(created.app)" label="Copy setup prompt" highlight @failed="showPrompt(created.id)" />
          <button class="btn ghost" :aria-expanded="openPrompt === created.id" @click="openPrompt === created.id ? openPrompt = '' : showPrompt(created.id)">{{ t('View prompt') }}</button>
          <a :href="repo + 'docs/integrating.md'" target="_blank" rel="noreferrer">{{ t('Manual guide') }} ↗</a>
          <GwButton @click="created = null; openPrompt = ''">{{ t('I saved the key') }}</GwButton>
        </div>
        <textarea v-if="openPrompt === created.id" :id="'prompt-' + created.id" class="input" readonly :aria-label="t('Setup prompt for {app}', { app: created.app })" :value="promptFor(created.app)" />
      </section>
      <p v-if="listError" role="alert">{{ t('Could not check reporting keys. Refresh to try again.') }} <button class="btn ghost" @click="refresh()">{{ t('Refresh') }}</button></p>
      <p v-if="error" role="alert">{{ t(error) }}</p>
      <section v-if="keys.length" class="panel">
        <header><h2>{{ t('Reporting keys') }}</h2><button v-if="!listError" class="btn ghost" @click="refresh()">{{ t('Refresh') }}</button></header>
        <article v-for="k in keys" :key="k.id">
          <div>
            <strong>{{ k.app }}</strong> <small>· {{ k.id.slice(0, 8) }} · {{ t('Created {date}', { date: date(k.created_at) }) }}</small>
            <p v-if="k.disabled_at">{{ t('Disabled with its owner’s account') }}</p>
            <div v-else role="status">
              <template v-if="k.latest">
                <p>{{ t('Last report {date}', { date: date(k.latest.time) }) }} · {{ t(k.latest.status === 'ok' ? 'Success' : k.latest.status === 'failed' ? 'Failed' : 'Cancelled') }}</p>
                <p><code>{{ k.latest.namespace }}</code> · <GwProvider :provider="k.latest.provider" /> · {{ k.latest.model }} · {{ amount(k.latest) }}</p>
              </template>
              <p v-else>{{ t('Waiting for the first report. Check both server settings, restart or redeploy, then use an AI feature.') }}</p>
            </div>
          </div>
          <template v-if="confirm === k.id">
            <span>{{ t('Stop accepting reports for this key?') }}</span>
            <GwButton @click="confirm = ''">{{ t('Cancel') }}</GwButton>
            <GwButton variant="danger" :busy="busy" @click="revoke(k.id)">{{ t('Confirm revoke') }}</GwButton>
          </template>
          <template v-else>
            <RouterLink v-if="k.latest" :to="{ path: '/logs', query: { reporting_app: k.app } }">{{ t('View calls') }}</RouterLink>
            <button v-if="!k.disabled_at && !created" class="btn outline" :aria-expanded="openPrompt === k.id" :aria-label="t('Setup prompt for {app}', { app: k.app })" @click="openPrompt === k.id ? openPrompt = '' : showPrompt(k.id)">{{ t('Setup prompt') }}</button>
            <GwButton variant="ghost" :disabled="busy" @click="confirm = k.id">{{ t('Revoke') }}</GwButton>
          </template>
          <div v-if="!k.disabled_at && !created && openPrompt === k.id" class="manual">
            <p>{{ t('The prompt includes the setting name OPENGATEWAY_REPORT_KEY but omits the secret value. Your app reads the value you saved on its server.') }}</p>
            <textarea :id="'prompt-' + k.id" class="input" readonly :aria-label="t('Setup prompt for {app}', { app: k.app })" :value="promptFor(k.app)" />
            <GwCopy :text="promptFor(k.app)" label="Copy setup prompt" highlight @failed="showPrompt(k.id)" />
          </div>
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
article .manual { flex-basis: 100%; }
.manual .btn { justify-self: start; }
textarea.input { display: block; width: 100%; min-height: 11em; resize: vertical; line-height: 1.5; margin: 10px 0; padding: 12px; }
.secret:first-of-type, .actions { margin-top: 16px; }
.actions > :last-child { margin-left: auto; }
[role=alert] { color: var(--negative); }
@media (max-width: 640px) {
  .actions > :last-child { margin-left: 0; }
  form .btn { width: 100%; }
}
</style>
