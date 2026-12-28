<script setup lang="ts">
import { t } from '../i18n'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../api'
import GwShell from '../components/GwShell.vue'
import { session } from '../session'
import { accessTabsFor, pickTab } from '../tabs'
import NamespacesTab from './access/NamespacesTab.vue'
import PeopleTab from './access/PeopleTab.vue'
import TokensTab from './access/TokensTab.vue'
import './models-access.css'

// Access. The screen's question: "Who and what can use this gateway?"
// Access keys are what callers hold. Apps and people say who may use what. Provider keys, what the
// gateway itself holds, live on the Models page. An admin sees three tabs. An engineer sees Access
// keys only, and makes keys inside their own grant. The tab is kept in the URL.
//
// Layout at 1440: the canvas is 1120px wide (1440 - 256 sidebar - 2 x 32). Every block spans it.
const route = useRoute()
const router = useRouter()
const role = computed(() => session.state?.user?.role ?? 'viewer')
const userId = computed(() => session.state?.user?.id ?? '')
const tabs = computed(() => accessTabsFor(role.value).filter((tb) => tb.id !== 'keys' && (session.state?.routingEnabled !== false || role.value !== 'admin' || tb.id === 'people')))
const tab = computed(() => pickTab(tabs.value, route.query.tab))

// A role with no tab here (a viewer) gets told who can help, the way Alerts.vue already names admins.
const admins = ref<{ name: string; email: string }[]>([])
onMounted(async () => {
  if (tabs.value.length > 0) return
  try { admins.value = (await api<{ admins?: { name: string; email: string }[] }>('/me')).admins ?? [] } catch { /* the sentence then names no one */ }
})
const adminsText = computed(() => admins.value.map((a) => (a.name ? `${a.name} (${a.email})` : a.email)).join(', '))

// Provider keys moved to the Models page. An old link or bookmark still lands on them.
watch(() => route.query.tab, (asked) => {
  if (asked === 'keys') void router.replace({ path: '/models', query: { tab: 'keys' } })
}, { immediate: true })

function onTab(id: string) {
  void router.replace({ query: id === tabs.value[0]?.id ? {} : { tab: id } })
}
</script>

<template>
  <GwShell>
    <div class="ma">
      <header class="title-row">
        <div>
          <div class="kicker">OpenGateway · {{ t('Set up') }}</div>
          <h1 class="page-title">{{ t('Access') }}</h1>
          <p class="sub">{{ t('Manage access to OpenGateway.') }}</p>
        </div>
      </header>

      <p v-if="tabs.length === 0" class="notice" role="status">
        {{ adminsText ? t('Your role cannot open this page. Ask an admin for the engineer role. Admins: {names}.', { names: adminsText }) : t('Your role cannot open this page. Ask an admin for the engineer role.') }}
      </p>
      <template v-else>
        <div v-if="tabs.length > 1" class="tabs" role="tablist" :aria-label="t('Access')">
          <button
            v-for="tb in tabs" :key="tb.id" :id="`tab-${tb.id}`" type="button" role="tab" :aria-selected="tab === tb.id"
            :aria-controls="`panel-${tb.id}`" @click="onTab(tb.id)"
          >{{ t(tb.label) }}</button>
        </div>
        <div :id="`panel-${tab}`" role="tabpanel" :aria-labelledby="`tab-${tab}`">
          <TokensTab v-if="tab === 'tokens'" :role="role" :user-id="userId" />
          <NamespacesTab v-else-if="tab === 'namespaces'" />
          <PeopleTab v-else-if="tab === 'people'" :user-id="userId" />
        </div>
      </template>
    </div>
  </GwShell>
</template>
