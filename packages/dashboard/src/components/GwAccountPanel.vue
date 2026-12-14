<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { api, ApiError, type Role } from '../api'
import { plural } from '../format'
import { t } from '../i18n'
import GwButton from './GwButton.vue'
import GwField from './GwField.vue'
import GwPanel from './GwPanel.vue'

// "Your account": opened from the signed-in person's name at the foot of the sidebar (GwShell.vue).
// Name, email, and role are read-only here (changing them is an admin's job, on the People page).
// The password section is the one thing every signed-in person, any role, can change about themselves.
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

// The gateway's own rule (MIN_PASSWORD_LENGTH in admin/password.ts). A longer password is always fine.
const MIN_PASSWORD = 10

interface Me { user: { id: string; email: string; name: string; role: Role }; hasPassword: boolean; canSkipCurrent: boolean }

const me = ref<Me | null>(null)
const loading = ref(false)
const loadError = ref<ApiError | null>(null)

const current = ref('')
const password = ref('')
const shown = ref(false)
const busy = ref(false)
const error = ref<ApiError | null>(null)
const saved = ref('')
const missing = ref<{ current: string | null; password: string | null }>({ current: null, password: null })

// The current password is asked for only when one is set and this session cannot skip it (see the
// server's own rule: a session from an email code, less than 10 minutes old, proves the inbox instead).
const showCurrent = computed(() => me.value !== null && me.value.hasPassword && !me.value.canSkipCurrent)

async function load() {
  loading.value = true
  loadError.value = null
  try {
    me.value = await api<Me>('/me')
  } catch (e) {
    if (e instanceof ApiError) loadError.value = e
    else throw e
  } finally {
    loading.value = false
  }
}

watch(() => props.open, (isOpen) => {
  if (!isOpen) return
  current.value = ''
  password.value = ''
  shown.value = false
  error.value = null
  saved.value = ''
  missing.value = { current: null, password: null }
  void load()
})

function onToggleShown() {
  shown.value = !shown.value
}

function checkFilled(): boolean {
  missing.value = {
    current: showCurrent.value && !current.value ? t('Enter your current password.') : null,
    password: password.value === '' ? t('Enter a new password.') : password.value.length < MIN_PASSWORD ? t('Use at least 10 characters.') : null,
  }
  return Object.values(missing.value).every((m) => m === null)
}

async function onSubmit() {
  if (!checkFilled()) return
  busy.value = true
  error.value = null
  saved.value = ''
  try {
    const body: { current?: string; password: string } = { password: password.value }
    if (showCurrent.value) body.current = current.value
    const r = await api<{ ok: true; signedOutOthers: number }>('/me/password', { method: 'PUT', body })
    current.value = ''
    password.value = ''
    saved.value = r.signedOutOthers > 0
      ? `${t('Saved. You can now sign in with your email and this password.')} ${plural(r.signedOutOthers, 'other open session was signed out.', 'other open sessions were signed out.')}`
      : t('Saved. You can now sign in with your email and this password.')
    await load()
  } catch (e) {
    if (e instanceof ApiError) error.value = e
    else throw e
  } finally {
    busy.value = false
  }
}

function onClose() {
  emit('close')
}
</script>

<template>
  <GwPanel :open="open" :title="t('Your account')" @close="onClose">
    <section class="block" aria-labelledby="acct-info">
      <h3 id="acct-info">{{ t('Account') }}</h3>
      <p v-if="loading && !me" class="muted">{{ t('Loading.') }}</p>
      <dl v-else-if="me" class="facts">
        <div><dt>{{ t('Name') }}</dt><dd>{{ me.user.name }}</dd></div>
        <div><dt>{{ t('Email') }}</dt><dd>{{ me.user.email }}</dd></div>
        <div><dt>{{ t('Role') }}</dt><dd>{{ t(me.user.role) }}</dd></div>
      </dl>
      <p v-else-if="loadError" class="form-error" role="alert">{{ loadError.message }} <span class="fix">{{ loadError.fix }}</span></p>
    </section>

    <section v-if="me" class="block" aria-labelledby="acct-password">
      <h3 id="acct-password">{{ t('Password') }}</h3>
      <p class="muted">{{ me.hasPassword ? t('You have a password.') : t('You sign in with an email code.') }}</p>
      <p v-if="me.hasPassword && me.canSkipCurrent" class="muted">{{ t('You signed in with an email code just now, so you can set a new password without the old one.') }}</p>
      <form class="panel-form" novalidate @submit.prevent="onSubmit">
        <GwField v-if="showCurrent" v-slot="{ id, describedBy, invalid }" :label="t('Current password')" :error="missing.current">
          <input :id="id" v-model="current" class="input" type="password" name="current-password" autocomplete="current-password" required :aria-describedby="describedBy" :aria-invalid="invalid">
        </GwField>
        <GwField v-slot="{ id, describedBy, invalid }" :label="t('New password')" :hint="t('At least 10 characters.')" :error="missing.password">
          <div class="password-row">
            <input
              :id="id" v-model="password" class="input" :class="{ shown }" :type="shown ? 'text' : 'password'"
              name="new-password" autocomplete="new-password" spellcheck="false" autocapitalize="off" required
              :aria-describedby="describedBy" :aria-invalid="invalid"
            >
            <button type="button" class="btn ghost reveal" :aria-pressed="shown" @click="onToggleShown">{{ shown ? t('Hide') : t('Show') }}</button>
          </div>
        </GwField>
        <p v-if="error" class="form-error" role="alert">{{ error.message }} <span class="fix">{{ error.fix }}</span></p>
        <div class="form-actions">
          <GwButton variant="primary" type="submit" :busy="busy">{{ me.hasPassword ? t('Change password') : t('Set password') }}</GwButton>
        </div>
        <p class="saved" role="status" aria-live="polite">{{ saved }}</p>
      </form>
    </section>
  </GwPanel>
</template>

<style scoped>
.block { display: grid; gap: 10px; padding: 20px 0; }
.block + .block { border-top: 1px solid var(--border); }
.block:first-of-type { padding-top: 0; }
.block h3 { font-size: var(--fs-section); font-weight: 600; margin: 0; }
.facts { display: grid; gap: 4px; margin: 0; }
.facts > div { display: flex; justify-content: space-between; gap: 16px; min-height: 28px; align-items: center; }
.facts dt { color: var(--muted); }
.facts dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
.panel-form { display: grid; gap: 16px; }
.form-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.form-error { margin: 0; color: var(--negative); font-size: var(--fs-small); line-height: 18px; }
.form-error .fix { color: var(--text); }
.saved { min-height: 20px; margin: 0; color: var(--positive); }
.saved:empty { display: none; }
/* Show/Hide sits inside the field, like StepClaim.vue's own password field. */
.password-row { position: relative; }
.password-row .input { padding-right: 64px; }
.password-row .input.shown { font-family: var(--font-mono); letter-spacing: 0.02em; }
.password-row .reveal { position: absolute; top: 4px; right: 4px; height: calc(var(--field-height) - 8px); padding: 0 10px; }
@media (max-width: 640px) {
  .password-row .reveal { top: 1px; right: 1px; height: calc(var(--field-height) - 2px); }
}
</style>
