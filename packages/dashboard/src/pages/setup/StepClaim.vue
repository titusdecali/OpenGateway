<script setup lang="ts">
import { t } from '../../i18n'
import { computed, onUnmounted, ref } from 'vue'
import { api, ApiError, type GatewayState } from '../../api'
import GwButton from '../../components/GwButton.vue'
import GwCopy from '../../components/GwCopy.vue'
import GwField from '../../components/GwField.vue'
import { refreshState, session } from '../../session'

// Step 1: the owner makes their account: name, email, and a password the browser can save.
// The password and setup code live in this component only
// and are cleared once they are used.
const emit = defineEmits<{ done: [] }>()

// The gateway's own rule. A longer password is always fine.
const MIN_PASSWORD = 10
// 20 characters from 56 is about 116 bits: far beyond guessing. No look-alikes (0/O, 1/l/I).
const SUGGESTED_LENGTH = 20
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

const needsCode = computed(() => session.state?.setupNeedsCode === true)
const mode = computed(() => session.state?.setupMode)
const initial = session.state?.setupDelivery
const delivery = ref(initial)
const receivedAt = ref(Date.now())
const now = ref(receivedAt.value)
const timer = setInterval(() => { now.value = Date.now() }, 1000)
onUnmounted(() => clearInterval(timer))
const elapsed = computed(() => Math.floor((now.value - receivedAt.value) / 1000))
const wait = computed(() => Math.max(0, (delivery.value?.retrySeconds ?? 0) - elapsed.value))
const sent = computed(() => (delivery.value?.validSeconds ?? 0) > elapsed.value)
const confirmed = ref('')
const sendError = ref<ApiError | null>(null)
function updateDelivery(value: GatewayState['setupDelivery']) {
  delivery.value = value
  now.value = receivedAt.value = Date.now()
}
const code = ref('')
const email = ref('')
const name = ref('')
const password = ref('')
// After a suggestion the password is shown, so the person can read and save it. Show/Hide works either way.
const suggested = ref(false)
const shown = ref(false)
const busy = ref(false)
const error = ref<ApiError | null>(null)
// Empty fields are named when the person presses the button, so the button never sits greyed out.
const missing = ref<Record<'code' | 'name' | 'email' | 'password', string | null>>({ code: null, name: null, email: null, password: null })

function checkFilled(): boolean {
  const pw = password.value
  missing.value = {
    name: name.value.trim() ? null : t('Enter your name.'),
    email: email.value.trim() ? null : t('Enter your email address.'),
    password: pw === '' ? t('Enter a password.') : pw.length < MIN_PASSWORD ? t('Use at least 10 characters.') : null,
    code: needsCode.value && !code.value.trim() ? (mode.value === 'email' && !sent.value ? t('Request your setup code first.') : t('Enter the code.')) : null,
  }
  return Object.values(missing.value).every((m) => m === null)
}

/** A random password from ALPHABET. Bytes above the last full multiple are skipped, so every character is equally likely. */
function makePassword(): string {
  const limit = 256 - (256 % ALPHABET.length)
  let out = ''
  while (out.length < SUGGESTED_LENGTH) {
    for (const b of crypto.getRandomValues(new Uint8Array(SUGGESTED_LENGTH * 2))) {
      if (b < limit && out.length < SUGGESTED_LENGTH) out += ALPHABET[b % ALPHABET.length]
    }
  }
  return out
}

function onSuggest() {
  password.value = makePassword()
  suggested.value = true
  shown.value = true
  missing.value.password = null
}

function onPasswordInput() {
  suggested.value = false
}

function onToggleShown() {
  shown.value = !shown.value
}

async function sendCode() {
  if (busy.value || wait.value) return
  const address = email.value.trim()
  if (!address) {
    missing.value.email = t('Enter your email address.')
    return
  }
  busy.value = true
  error.value = null
  sendError.value = null
  missing.value.email = null
  try {
    const result = await api<GatewayState>('/setup/email', { body: { email: address }, handle401: true })
    confirmed.value = address
    code.value = ''
    missing.value.code = null
    updateDelivery(result.setupDelivery)
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.code === 'rate_limited' || e.code === 'email_failed') {
        const state = await refreshState().catch(() => null)
        if (state) updateDelivery(state.setupDelivery)
        if (e.code === 'rate_limited' && sent.value && wait.value) return
      }
      sendError.value = e
    }
  } finally {
    busy.value = false
  }
}

async function onClaim() {
  if (!checkFilled()) return
  busy.value = true
  error.value = null
  try {
    const body: Record<string, string> = { name: name.value.trim(), email: email.value.trim(), password: password.value }
    if (needsCode.value) body.code = code.value.trim()
    await api('/setup', { body, handle401: true })
    code.value = ''
    password.value = ''
    await refreshState()
    emit('done')
  } catch (e) {
    if (e instanceof ApiError) {
      error.value = e
      if (e.code === 'forbidden') await refreshState()
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div v-if="mode !== 'email' && mode !== 'local'" class="step-form">
    <p class="callout">{{ mode === 'missing_owner' ? t('Set GW_OWNER_EMAIL to the first administrator’s email on your host.') : t('Connect a sender on your host to verify the owner and enable password recovery.') }}</p>
    <p>{{ t('For a new Worker, run pnpm setup:cloudflare. For an existing deployment, follow the email guide, then reload this page.') }}</p>
    <a class="card-link" href="https://github.com/titusdecali/OpenGateway/blob/main/docs/email.md">{{ t('Open email setup guide') }}</a>
  </div>
  <form v-else class="step-form" novalidate @submit.prevent="onClaim">
    <div class="pair">
      <GwField v-slot="{ id, describedBy, invalid }" :label="t('Your name')" :error="missing.name">
        <input :id="id" v-model="name" class="input" type="text" autocomplete="name" required :aria-describedby="describedBy" :aria-invalid="invalid">
      </GwField>
      <GwField v-slot="{ id, describedBy, invalid }" :label="mode === 'email' ? t('First administrator email') : t('Your email')" :error="missing.email">
        <input :id="id" v-model="email" :readonly="busy" class="input" @input="sendError = null" type="email" name="username" autocomplete="username" inputmode="email" required :aria-describedby="describedBy" :aria-invalid="invalid">
      </GwField>
    </div>
    <GwField
      v-slot="{ id, describedBy, invalid }" :label="t('Password')"
      :hint="t('At least 10 characters.')"
      :error="missing.password ?? (error?.code === 'invalid_input' ? error : null)"
    >
      <div class="password-row">
        <input
          :id="id" v-model="password" class="input" :class="{ shown }" :type="shown ? 'text' : 'password'"
          name="new-password" autocomplete="new-password" spellcheck="false" autocapitalize="off" required
          :aria-describedby="describedBy" :aria-invalid="invalid" @input="onPasswordInput"
        >
        <button type="button" class="btn ghost reveal" :aria-pressed="shown" @click="onToggleShown">{{ shown ? t('Hide') : t('Show') }}</button>
      </div>
      <div class="password-tools">
        <GwCopy v-if="suggested" :text="password" :label="t('Copy password')" />
        <button v-else type="button" class="btn outline" @click="onSuggest">{{ t('Suggest a strong password') }}</button>
      </div>
    </GwField>
    <p v-if="suggested" class="callout" role="note">{{ t('Save this password in your password manager.') }}</p>
    <div v-if="mode === 'email'" class="verify">
      <strong>{{ t('Verify your email to become the first administrator') }}</strong>
      <p id="setup-why">{{ t('Only someone with access to {address} can create the first account. This prevents someone else from claiming your installation.', { address: confirmed || delivery?.hint || '' }) }}</p>
      <p v-if="!confirmed" class="muted">{{ t('If an AI agent installed OpenGateway, ask it for the exact email address. Request and enter the code yourself. Never share it in chat.') }}</p>
      <p v-if="sent" role="status">{{ t('Check {address} for “Verify the first administrator”. Enter the newest OpenGateway code below within 10 minutes of the email.', { address: confirmed || delivery?.hint || '' }) }}</p>
      <button class="btn outline" type="button" aria-describedby="setup-why" :disabled="busy || wait > 0" @click="sendCode">
        {{ wait ? t('Request again in {seconds}s', { seconds: wait }) : sent ? t('Send a new code') : t('Send setup code') }}
      </button>
      <p v-if="sendError" class="form-error" role="alert">{{ sendError.message }} {{ sendError.fix }}</p>
    </div>
    <GwField
      v-if="needsCode" v-slot="{ id, describedBy, invalid }" :label="mode === 'local' ? t('Local setup key') : t('Setup code')"
      :hint="mode === 'local' ? 'GW_LOCAL_SETUP_KEY' : undefined"
      :error="missing.code ?? (error?.code === 'forbidden' ? error : null)"
    >
      <input
        :id="id" v-model="code" class="input code" :type="mode === 'local' ? 'password' : 'text'" autocomplete="one-time-code" spellcheck="false" autocapitalize="characters"
        required :aria-describedby="describedBy" :aria-invalid="invalid"
      >
    </GwField>
    <p v-if="error && !(error.code === 'invalid_input') && !(error.code === 'forbidden' && needsCode)" class="form-error" role="alert">
      {{ error.message }} <span>{{ error.fix }}</span>
    </p>
    <div class="actions">
      <GwButton variant="primary" type="submit" :busy="busy">{{ t('Create account') }}</GwButton>
      <span class="muted">{{ t('You become the owner of this gateway.') }}</span>
    </div>
  </form>
</template>

<style scoped>
/* Show/Hide sits inside the field, so the password field is as wide as the email field above it. */
.verify { display: grid; gap: 8px; overflow-wrap: anywhere; }
.verify .btn { justify-self: start; }
.password-row { position: relative; }
.password-row .input { padding-right: 64px; }
.password-row .input.shown { font-family: var(--font-mono); letter-spacing: 0.02em; }
.password-row .reveal { position: absolute; top: 4px; right: 4px; height: calc(var(--field-height) - 8px); padding: 0 10px; }
.password-tools { display: flex; gap: 8px; margin-top: 8px; }
.password-tools .btn { height: var(--control-height); }
@media (max-width: 640px) {
  /* Nearly the full field height, so the button is easy to tap. */
  .password-row .reveal { top: 1px; right: 1px; height: calc(var(--field-height) - 2px); }
}
</style>
