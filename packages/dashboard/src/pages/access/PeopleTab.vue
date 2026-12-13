<script setup lang="ts">
import { t } from '../../i18n'
import { computed, ref, watch } from 'vue'
import { api, ApiError, TIERS, type Page, type Role, type User } from '../../api'
import GwButton from '../../components/GwButton.vue'
import GwField from '../../components/GwField.vue'
import GwPanel from '../../components/GwPanel.vue'
import GwSelect, { type GwOption } from '../../components/GwSelect.vue'
import GwTable, { type GwColumn } from '../../components/GwTable.vue'
import { plural, shortTime } from '../../format'
import GwCopy from '../../components/GwCopy.vue'
import { buildGrantRequest, DEFAULT_GRANT, nameFromEmail, personTint } from '../../grant-form'
import { session } from '../../session'
import { tierName } from '../../models-logic'
import { namespaceListText } from '../../token-form'
import { useLoad } from '../../use-load'

// People: who signs in to this dashboard, and the grant that sets what each engineer's own tokens may
// use. Admin only. The role says what a person may change. The grant says what their tokens may reach.
const props = defineProps<{ userId: string }>()

type Person = User & { created_at: number; disabled: boolean; lastSignInAt: number | null }
const list = useLoad(() => api<Page<Person>>('/users', { query: { limit: 200 } }))
const rows = computed(() => list.data.value?.items ?? [])
const activeCount = computed(() => rows.value.filter((p) => !p.disabled).length)
const ROLE_RANK: Record<Role, number> = { viewer: 1, engineer: 2, admin: 3 }
/** Access keys this person holds or owns, pre-filtered, for the links near the turn-off impact, grant, and role notes. */
function tokensLinkFor(id: string) { return { path: '/access', query: { tab: 'tokens', person: id } } }

const ROLE_OPTIONS = computed<GwOption[]>(() => [
  { value: 'admin', label: t('Admin'), hint: t('Changes everything') },
  { value: 'engineer', label: t('Engineer'), hint: t('Makes their own access keys') },
  { value: 'viewer', label: t('Viewer'), hint: t('Reads the dashboard') },
])
const ROLE_LABEL: Record<string, string> = { admin: 'Admin', engineer: 'Engineer', viewer: 'Viewer' }
/** The role's name in the current language. A role the page does not know shows as it is. */
function roleText(role: string): string { return ROLE_LABEL[role] ? t(ROLE_LABEL[role]) : role }

const columns = computed<GwColumn<Person>[]>(() => [
  { key: 'name', label: t('Person'), phone: 'main', width: '30%' },
  { key: 'email', label: t('Email') },
  { key: 'role', label: t('Role'), phone: 'main', format: (p) => roleText(p.role) },
  { key: 'disabled', label: t('State'), format: (p) => (p.disabled ? t('Signed out for good') : p.lastSignInAt === null ? t('Never signed in') : t('Active')) },
])
/** The phone's second line: the email, and the state only when it is not the normal one. */
function phoneSub(p: Person): string[] {
  if (p.disabled) return [p.email, t('turned off')]
  if (p.lastSignInAt === null) return [p.email, t('never signed in')]
  return [p.email]
}

// ---- invite. Only the email is typed: the name is made from it (and can be changed), and an engineer
// gets a default grant at once, so they can make an access key without a second visit here.
const inviting = ref(false)
const invite = ref<{ email: string; name: string; role: Role; note: string }>({ email: '', name: '', role: 'engineer', note: '' })
// The name follows the email until the admin types a name of their own.
const nameTouched = ref(false)
const inviteErrors = ref<Partial<Record<'email' | 'name', string>>>({})
const inviteError = ref<ApiError | null>(null)
const inviteBusy = ref(false)
// After adding: who was added, and the grant result for an engineer. The panel then shows the sign-in message.
// `invite` is what the gateway did with the invite email: sent, failed, or off (no email service set up).
type InviteResult = 'sent' | 'failed' | 'off'
// `message` comes from the gateway, built from the exact same facts (role, note, role-aware
// destination) as the real invite email, so the copy-paste fallback never falls behind it.
const added = ref<{ name: string; email: string; invite: InviteResult; message: string; grantError: ApiError | null } | null>(null)
const emailDelivery = computed(() => session.state?.signIn.emailDelivery ?? false)

function onInvite() {
  invite.value = { email: '', name: '', role: 'engineer', note: '' }
  nameTouched.value = false
  inviteErrors.value = {}
  inviteError.value = null
  added.value = null
  inviting.value = true
}
function onInviteClose() { inviting.value = false }
function onInviteRole(v: string) { invite.value.role = v as Role }
function onInviteEmail(e: Event) {
  invite.value.email = (e.target as HTMLInputElement).value
  if (!nameTouched.value) invite.value.name = nameFromEmail(invite.value.email)
}
function onInviteName(e: Event) {
  nameTouched.value = true
  invite.value.name = (e.target as HTMLInputElement).value
}
function onInviteNote(e: Event) { invite.value.note = (e.target as HTMLTextAreaElement).value }
async function onInviteSubmit() {
  const email = invite.value.email.trim()
  const name = invite.value.name.trim() || nameFromEmail(email)
  const note = invite.value.note.trim()
  inviteErrors.value = {
    email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? undefined : t('Type the email address the person signs in with.'),
    name: name ? undefined : t('Type the name to show in the dashboard.'),
  }
  if (inviteErrors.value.email || inviteErrors.value.name) return
  inviteBusy.value = true
  inviteError.value = null
  try {
    const person = await api<Person & { invite?: InviteResult; message?: string }>('/users', { body: { email, name, role: invite.value.role, ...(note ? { note } : {}) } })
    let grantError: ApiError | null = null
    if (invite.value.role === 'engineer') {
      try {
        // Silent: the invite email already says what the engineer's starting grant lets them do.
        await api(`/users/${encodeURIComponent(person.id)}/grant`, { method: 'PUT', body: DEFAULT_GRANT, query: { silent: '1' } })
      } catch (e) {
        if (e instanceof ApiError) grantError = e
        else throw e
      }
    }
    added.value = { name, email, invite: person.invite ?? 'off', message: person.message ?? '', grantError }
    await list.reload()
  } catch (e) {
    if (e instanceof ApiError) inviteError.value = e
    else throw e
  } finally {
    inviteBusy.value = false
  }
}

// ---- one person
// "Email the invite again": its own result and error, next to its own button, never the Role form's.
const resendBusy = ref(false)
const resendMsg = ref('')
const resendError = ref<ApiError | null>(null)
async function onResend() {
  if (!open.value) return
  resendBusy.value = true
  resendMsg.value = ''
  resendError.value = null
  try {
    const r = await api<{ invite: InviteResult }>(`/users/${encodeURIComponent(open.value.id)}/invite`, { body: {} })
    resendMsg.value = r.invite === 'sent'
      ? t('Sent to {email}.', { email: open.value.email })
      : r.invite === 'failed' ? t('The email did not go out. The server log says why.') : t('Email is not set up. Set it up in Settings.')
  } catch (e) {
    if (e instanceof ApiError) resendError.value = e
    else throw e
  } finally {
    resendBusy.value = false
  }
}
const open = ref<Person | null>(null)
const role = ref<Role>('viewer')
const roleBusy = ref(false)
const roleMsg = ref('')
const stateBusy = ref(false)
const personError = ref<ApiError | null>(null)
// What an email about a turn-off, turn-on, or role change did: emailed, or the message to copy and send yourself.
const changeNotice = ref<{ status: 'sent' | 'failed' | 'off'; message: string } | null>(null)
// Turning a person off asks once more and lists what else that breaks, the same way other destructive
// actions on this page already ask (KeyPanel's "Stop now", "Delete"). Turning back on needs no such step.
const confirmingOff = ref(false)
const offImpact = ref<{ ownedKeys: { id: string; label: string }[]; heldKeys: { id: string; label: string }[]; alertRules: { id: string; name: string }[] } | null>(null)
const offImpactLoading = ref(false)
const offImpactError = ref<ApiError | null>(null)
const grant = ref({ namespaces: '', tiers: [] as string[], maxHours: '24' })
const hasGrant = ref(false)
const grantLoading = ref(false)
const grantBusy = ref(false)
const grantErrors = ref<Partial<Record<'namespaces' | 'maxHours', string>>>({})
const grantError = ref<ApiError | null>(null)
const grantMsg = ref('')
// What emailing the person about this grant did: emailed, or the message to copy and send yourself.
// Null after a silent/unchanged save (the gateway sends neither field then).
const grantNotice = ref<{ status: 'sent' | 'failed' | 'off'; message: string } | null>(null)

// Keyed on the id: a save replaces the object, and that must not reset the form or its result lines.
watch(() => open.value?.id, async () => {
  const p = open.value
  if (!p) return
  role.value = p.role
  roleMsg.value = ''
  resendMsg.value = ''
  resendError.value = null
  personError.value = null
  changeNotice.value = null
  confirmingOff.value = false
  offImpact.value = null
  offImpactError.value = null
  grantErrors.value = {}
  grantError.value = null
  grantMsg.value = ''
  grantNotice.value = null
  grant.value = { namespaces: '', tiers: [], maxHours: '24' }
  hasGrant.value = false
  grantLoading.value = true
  try {
    const r = await api<{ grant: { allowedNamespaces: string[]; allowedTiers: string[] | null; maxTtlHours: number } | null }>(`/users/${encodeURIComponent(p.id)}/grant`)
    if (r.grant) {
      hasGrant.value = true
      grant.value = { namespaces: r.grant.allowedNamespaces.join(', '), tiers: r.grant.allowedTiers ?? [], maxHours: String(r.grant.maxTtlHours) }
    }
  } catch (e) {
    if (e instanceof ApiError) grantError.value = e
    else throw e
  } finally {
    grantLoading.value = false
  }
})

function onSelect(p: Person) { open.value = p }
function onPanelClose() { open.value = null }
function onRole(v: string) { role.value = v as Role }

async function patch(body: { role?: Role; disabled?: boolean }): Promise<boolean> {
  if (!open.value) return false
  personError.value = null
  changeNotice.value = null
  try {
    const updated = await api<Person & { notice?: 'sent' | 'failed' | 'off'; message?: string }>(`/users/${encodeURIComponent(open.value.id)}`, { method: 'PATCH', body })
    if (updated.notice) changeNotice.value = { status: updated.notice, message: updated.message ?? '' }
    open.value = { ...open.value, ...updated }
    await list.reload()
    return true
  } catch (e) {
    if (e instanceof ApiError) personError.value = e
    else throw e
    return false
  }
}

async function onSaveRole() {
  roleBusy.value = true
  roleMsg.value = ''
  if (await patch({ role: role.value })) roleMsg.value = t('Saved. {name} is {role} now. Their open sessions ended, so they sign in again.', { name: open.value?.name ?? '', role: t(role.value) })
  roleBusy.value = false
}
/** Lists what else turning this person off breaks (apps they own, keys they hold, alert rules that still email them), before the admin commits to it. */
async function onAskOff() {
  if (!open.value) return
  confirmingOff.value = true
  offImpact.value = null
  offImpactError.value = null
  offImpactLoading.value = true
  try {
    offImpact.value = await api(`/users/${encodeURIComponent(open.value.id)}/impact`)
  } catch (e) {
    if (e instanceof ApiError) offImpactError.value = e
    else throw e
  } finally {
    offImpactLoading.value = false
  }
}
function onCancelOff() { confirmingOff.value = false }
async function onConfirmOff() {
  stateBusy.value = true
  if (await patch({ disabled: true })) { roleMsg.value = t('Turned off. They are signed out and cannot sign in.'); confirmingOff.value = false }
  stateBusy.value = false
}
async function onTurnOn() {
  stateBusy.value = true
  if (await patch({ disabled: false })) roleMsg.value = t('Turned on. They can sign in again.')
  stateBusy.value = false
}

function onTier(tier: string, e: Event) {
  const on = (e.target as HTMLInputElement).checked
  grant.value.tiers = on ? [...grant.value.tiers, tier] : grant.value.tiers.filter((t) => t !== tier)
}
async function onSaveGrant() {
  if (!open.value) return
  const r = buildGrantRequest({ namespaces: grant.value.namespaces, tiers: grant.value.tiers, maxHours: grant.value.maxHours })
  if (!r.ok) { grantErrors.value = r.errors; return }
  grantErrors.value = {}
  grantBusy.value = true
  grantError.value = null
  grantMsg.value = ''
  grantNotice.value = null
  try {
    const res = await api<{ notice?: 'sent' | 'failed' | 'off'; message?: string }>(`/users/${encodeURIComponent(open.value.id)}/grant`, { method: 'PUT', body: r.body })
    hasGrant.value = true
    grantMsg.value = t('Saved. {name}\'s own access keys may use {namespaces}, {tiers}, for up to {hours} hours.', { name: open.value.name, namespaces: namespaceListText(r.body.allowedNamespaces), tiers: r.body.allowedTiers ? r.body.allowedTiers.map(tierName).join(', ') : t('every model choice'), hours: r.body.maxTtlHours })
    if (res.notice) grantNotice.value = { status: res.notice, message: res.message ?? '' }
  } catch (e) {
    if (e instanceof ApiError) grantError.value = e
    else throw e
  } finally {
    grantBusy.value = false
  }
}
function onRetry() { void list.reload() }
const isSelf = computed(() => open.value?.id === props.userId)
const initial = (p: Person) => (p.name.trim()[0] ?? '?').toUpperCase()
</script>

<template>
  <section :aria-label="t('People')">
    <div class="count-row">
      <p class="muted" role="status" aria-live="polite">
        <template v-if="list.loading.value && !list.data.value">{{ t('Loading the people.') }}</template>
        <template v-else>{{ t('{people} can sign in.', { people: plural(activeCount, 'person', 'people') }) }}</template>
      </p>
      <GwButton variant="primary" @click="onInvite">{{ t('Add a person') }}</GwButton>
    </div>

    <div class="with-aside">
    <GwTable
      :columns="columns" :rows="rows" :loading="list.loading.value && !list.data.value" :error="list.error.value" :caption="t('People who can sign in')" selectable
      :empty-text="t('No one yet. People listed here sign in to this dashboard.')" :loading-rows="4" :phone-sub="phoneSub" @select="onSelect" @retry="onRetry"
    >
      <template #cell-name="{ row }">
        <span class="person"><span class="avatar" :style="{ background: personTint(row.name) }" aria-hidden="true">{{ initial(row) }}</span><span>{{ row.name }}<span v-if="row.id === userId" class="muted you">{{ t('(you)') }}</span></span></span>
      </template>
      <template #cell-disabled="{ row }">
        <span v-if="row.disabled" class="pill neg">{{ t('Turned off') }}</span>
        <span v-else-if="row.lastSignInAt === null" class="pill warn">{{ t('Never signed in') }}</span>
        <span v-else class="muted">{{ t('Active') }}</span>
      </template>
    </GwTable>
    <aside class="panel aside">
      <h2 class="block-title">{{ t('What each role can do') }}</h2>
      <dl class="roles">
        <dt>{{ t('Admin') }}</dt><dd>{{ t('Changes everything: keys, models, people, rules.') }}</dd>
        <dt>{{ t('Engineer') }}</dt><dd>{{ t('Makes their own access keys, only for the apps you allow. Reads the Models and Alerts pages.') }}</dd>
        <dt>{{ t('Viewer') }}</dt><dd>{{ t('Reads the Overview, Calls and Alerts. Changes nothing.') }}</dd>
      </dl>
    </aside>
    </div>

    <GwPanel :open="inviting" :title="added ? t('Added {name}', { name: added.name }) : t('Add a person')" :description="added ? '' : emailDelivery ? t('We email them an invite. They sign in with a code sent to this email, or with single sign-on if it is set up.') : t('They sign in with a code sent to this email, or with single sign-on if it is set up.')" @close="onInviteClose">
      <div v-if="added" class="panel-form">
        <p v-if="added.invite === 'sent'" class="invite-sent" role="status">{{ t('Invite emailed to {email}. It tells them where to sign in.', { email: added.email }) }}</p>
        <p v-else-if="added.invite === 'failed'" class="form-error" role="alert">{{ t('The invite email did not go out. Send them this message yourself. The server log says why.') }}</p>
        <p v-else>{{ t('Email is not set up, so send them this message yourself.') }}</p>
        <template v-if="added.invite !== 'sent'">
          <p class="message-box">{{ added.message }}</p>
          <div class="form-actions"><GwCopy :text="added.message" :label="t('Copy message')" /></div>
        </template>
        <p v-if="added.invite === 'off'" class="muted">{{ t('Email is not set up, so their sign-in code is printed in the server log. On Cloudflare: Workers & Pages, then your Worker, then Logs. On Docker: docker compose logs gateway.') }}</p>
        <p v-if="added.grantError" class="form-error" role="alert">{{ t('Their access key limits were not saved. Open them in the list to set them.') }} {{ added.grantError.message }}</p>
        <div class="form-actions"><GwButton variant="primary" @click="onInviteClose">{{ t('Done') }}</GwButton></div>
      </div>
      <form v-else class="panel-form" novalidate @submit.prevent="onInviteSubmit">
        <GwField v-slot="{ id, describedBy }" :label="t('Email')" :error="inviteErrors.email">
          <input :id="id" :value="invite.email" class="input" type="email" autocomplete="off" :aria-describedby="describedBy" @input="onInviteEmail">
        </GwField>
        <GwField v-slot="{ id, describedBy }" :label="t('Name')" :hint="t('Made from the email. Change it if it is wrong.')" :error="inviteErrors.name">
          <input :id="id" :value="invite.name" class="input" autocomplete="off" maxlength="100" :aria-describedby="describedBy" @input="onInviteName">
        </GwField>
        <GwField v-slot="{ id }" :label="t('Role')" :hint="invite.role === 'engineer' ? t('An engineer can make access keys for every app at once. You can narrow that after.') : ''">
          <GwSelect :id="id" :model-value="invite.role" :options="ROLE_OPTIONS" @update:model-value="onInviteRole" />
        </GwField>
        <GwField v-slot="{ id, describedBy }" :label="t('Note to them (optional)')" :hint="t('Added to the invite email, such as what to check or why they were added.')">
          <textarea :id="id" :value="invite.note" class="input" rows="2" maxlength="1000" :aria-describedby="describedBy" @input="onInviteNote" />
        </GwField>
        <p v-if="inviteError" class="form-error" role="alert">{{ inviteError.message }} <span class="fix">{{ inviteError.fix }}</span></p>
        <div class="form-actions"><GwButton variant="primary" type="submit" :busy="inviteBusy">{{ emailDelivery ? t('Add and email invite') : t('Add person') }}</GwButton></div>
      </form>
    </GwPanel>

    <GwPanel :open="open !== null" :title="open?.name ?? ''" :description="open ? t('{email}. Added {when}.', { email: open.email, when: shortTime(open.created_at) }) : ''" @close="onPanelClose">
      <template v-if="open">
        <section class="block" aria-labelledby="p-role">
          <h3 id="p-role">{{ t('Role') }}</h3>
          <form class="panel-form" novalidate @submit.prevent="onSaveRole">
            <GwField v-slot="{ id }" :label="t('Role')" :hint="t('Admins change everything. Engineers make their own access keys. Viewers read.')">
              <GwSelect :id="id" :model-value="role" :options="ROLE_OPTIONS" @update:model-value="onRole" />
            </GwField>
            <p v-if="role !== open.role && ROLE_RANK[role] < ROLE_RANK[open.role]" class="muted hint-line">
              {{ t('Access keys they already made keep what they had. Revoke them if they should stop.') }}
              <RouterLink class="card-link" :to="tokensLinkFor(open.id)">{{ t('Open their access keys') }}</RouterLink>
            </p>
            <div class="form-actions">
              <GwButton variant="outline" type="submit" :busy="roleBusy" :disabled="role === open.role">{{ t('Save role') }}</GwButton>
              <GwButton v-if="open.disabled" variant="outline" :busy="stateBusy" @click="onTurnOn">{{ t('Turn on') }}</GwButton>
              <GwButton v-else-if="!confirmingOff" variant="danger" :disabled="isSelf" @click="onAskOff">{{ t('Turn off sign-in') }}</GwButton>
            </div>
            <p v-if="isSelf" class="muted">{{ t('This is you. You cannot turn off your own sign-in.') }}</p>
            <p v-if="personError" class="form-error" role="alert">{{ personError.message }} <span class="fix">{{ personError.fix }}</span></p>
            <p class="saved" role="status" aria-live="polite">{{ roleMsg }}</p>
          </form>

          <div v-if="confirmingOff" class="confirm-off">
            <p v-if="offImpactLoading" class="muted" role="status">{{ t('Checking what this affects.') }}</p>
            <template v-else-if="offImpact">
              <p v-if="offImpact.ownedKeys.length" class="callout">
                {{ t('Owns {count}: {labels}. Their calls will start failing too.', { count: plural(offImpact.ownedKeys.length, 'access key'), labels: offImpact.ownedKeys.map((k) => k.label).join(', ') }) }}
                <RouterLink class="card-link" :to="tokensLinkFor(open.id)">{{ t('Open Access keys') }}</RouterLink>
              </p>
              <p v-if="offImpact.heldKeys.length" class="callout">
                {{ t('Holds {count} of their own. Those stop working too.', { count: plural(offImpact.heldKeys.length, 'access key') }) }}
                <RouterLink class="card-link" :to="tokensLinkFor(open.id)">{{ t('Open Access keys') }}</RouterLink>
              </p>
              <p v-if="offImpact.alertRules.length" class="callout">
                {{ t('Also listed as a recipient on {count}: {names}.', { count: plural(offImpact.alertRules.length, 'alert rule'), names: offImpact.alertRules.map((r) => r.name).join(', ') }) }}
                <RouterLink class="card-link" to="/alerts">{{ t('Open Alerts') }}</RouterLink>
              </p>
              <p v-if="!offImpact.ownedKeys.length && !offImpact.heldKeys.length && !offImpact.alertRules.length" class="muted">{{ t('Nothing else depends on this person.') }}</p>
            </template>
            <p v-else-if="offImpactError" class="form-error" role="alert">{{ offImpactError.message }}</p>
            <div class="form-actions">
              <GwButton variant="danger" :busy="stateBusy" @click="onConfirmOff">{{ t('Yes, turn off "{name}"', { name: open.name }) }}</GwButton>
              <GwButton variant="ghost" :disabled="stateBusy" @click="onCancelOff">{{ t('Keep it') }}</GwButton>
            </div>
          </div>

          <div v-if="changeNotice" class="change-notice">
            <p v-if="changeNotice.status === 'sent'" class="saved" role="status">{{ t('Emailed {name} what changed.', { name: open.name }) }}</p>
            <template v-else>
              <p v-if="changeNotice.status === 'failed'" class="form-error" role="alert">{{ t('The email did not go out. Send them this message yourself. The server log says why.') }}</p>
              <p v-else>{{ t('Email is not set up, so send them this message yourself.') }}</p>
              <p class="message-box">{{ changeNotice.message }}</p>
              <div class="form-actions"><GwCopy :text="changeNotice.message" :label="t('Copy message')" /></div>
            </template>
          </div>

          <div v-if="!isSelf && !open.disabled && emailDelivery" class="form-actions resend">
            <GwButton variant="outline" :busy="resendBusy" @click="onResend">{{ t('Email the invite again') }}</GwButton>
            <p v-if="resendError" class="form-error" role="alert">{{ resendError.message }} <span class="fix">{{ resendError.fix }}</span></p>
            <p v-else class="saved" role="status" aria-live="polite">{{ resendMsg }}</p>
          </div>
        </section>

        <section class="block" aria-labelledby="p-grant">
          <h3 id="p-grant">{{ t('What their access keys may use') }}</h3>
          <p class="muted">{{ t('What this person\'s own access keys may reach. Without this set, an engineer cannot make an access key. Saving replaces what was set before.') }}</p>
          <form class="panel-form" novalidate @submit.prevent="onSaveGrant">
            <p v-if="grantLoading" class="muted" role="status">{{ t('Loading.') }}</p>
            <p v-else-if="!hasGrant" class="callout" role="status">{{ t('Not set yet. Set it so this person can make access keys.') }}</p>
            <GwField v-slot="{ id, describedBy }" :label="t('Apps')" :hint="t('Separate with commas. * allows every app.')" :error="grantErrors.namespaces">
              <input :id="id" v-model="grant.namespaces" class="input" autocomplete="off" spellcheck="false" :aria-describedby="describedBy" placeholder="billing.*, support.chat">
            </GwField>
            <fieldset class="fieldset">
              <legend>{{ t('Model choices') }}</legend>
              <div class="check-grid">
                <label v-for="tier in TIERS" :key="tier"><input type="checkbox" :checked="grant.tiers.includes(tier)" @change="onTier(tier, $event)">{{ tierName(tier) }}</label>
              </div>
              <p class="muted hint-line">{{ t('None chosen means every model choice.') }}</p>
            </fieldset>
            <GwField v-slot="{ id, describedBy }" :label="t('Longest access key life, in hours')" :hint="t('168 is 7 days.')" :error="grantErrors.maxHours">
              <input :id="id" v-model="grant.maxHours" class="input num-input" inputmode="numeric" autocomplete="off" :aria-describedby="describedBy">
            </GwField>
            <p v-if="grantError" class="form-error" role="alert">{{ grantError.message }} <span class="fix">{{ grantError.fix }}</span></p>
            <p class="saved" role="status" aria-live="polite">{{ grantMsg }}</p>
            <div v-if="grantNotice" class="grant-notice">
              <p v-if="grantNotice.status === 'sent'" class="saved" role="status">{{ t('Emailed {name} what changed.', { name: open.name }) }}</p>
              <template v-else>
                <p v-if="grantNotice.status === 'failed'" class="form-error" role="alert">{{ t('The email did not go out. Send them this message yourself. The server log says why.') }}</p>
                <p v-else>{{ t('Email is not set up, so send them this message yourself.') }}</p>
                <p class="message-box">{{ grantNotice.message }}</p>
                <div class="form-actions"><GwCopy :text="grantNotice.message" :label="t('Copy message')" /></div>
              </template>
            </div>
            <p class="muted hint-line">
              {{ t('Access keys they already made keep what they had. Revoke them if they should stop.') }}
              <RouterLink class="card-link" :to="tokensLinkFor(open.id)">{{ t('Open their access keys') }}</RouterLink>
            </p>
            <div class="form-actions"><GwButton variant="outline" type="submit" :busy="grantBusy">{{ t('Save') }}</GwButton></div>
          </form>
        </section>
      </template>
    </GwPanel>
  </section>
</template>

<style scoped>
/* a leading space in the template is trimmed by the compiler, so the gap is a margin */
.you { margin-left: 4px; }
.invite-sent { margin: 0; }
.resend { margin-top: 12px; align-items: center; }
.resend .saved { margin: 0; }
.message-box { margin: 0; padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--radius-control); background: var(--surface); user-select: all; overflow-wrap: anywhere; }
.confirm-off, .change-notice, .grant-notice { display: grid; gap: 8px; margin-top: 12px; }
</style>
