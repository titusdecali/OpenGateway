<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api } from '../../api'
import { t } from '../../i18n'
import { refreshState } from '../../session'
import EmailPanel from '../settings/EmailPanel.vue'
import type { EmailInfo, SettingsAnswer } from '../settings/types'
import '../config-pages.css'

const email = ref<EmailInfo | null>(null)
const failed = ref(false)

async function load() {
  failed.value = false
  try {
    email.value = (await api<SettingsAnswer>('/settings')).email
  } catch {
    failed.value = true
  }
}

async function changed() {
  await Promise.allSettled([load(), refreshState()])
}
onMounted(load)
</script>

<template>
  <div class="recovery">
    <p v-if="failed" role="alert">{{ t('Could not check email settings.') }}
      <button type="button" class="card-link" @click="load">{{ t('Retry') }}</button>
    </p>
    <details v-else-if="email">
      <summary>{{ email.works ? t('Test recovery email and alerts') : t('Set up email for recovery and alerts') }}</summary>
      <div class="cfg">
        <p>{{ t('Check that the test reaches your inbox before signing out. Set alert thresholds and recipients separately in Alerts and limits.') }}</p>
        <EmailPanel :email="email" @changed="changed" />
      </div>
    </details>
    <p v-if="email && !email.works && !failed" class="muted">{{ t('Test delivery before relying on recovery codes or alerts.') }}</p>
  </div>
</template>

<style scoped>
.recovery { margin-top: 12px; display: grid; gap: 6px; }
summary { cursor: pointer; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
.cfg { margin: 12px 0; display: grid; gap: 16px; min-width: 0; }
</style>
