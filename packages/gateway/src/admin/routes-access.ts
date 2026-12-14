import type { Context } from 'hono'
import { z } from 'zod'
import { TIERS } from '../catalog/tiers'
import { renderEmail } from '../email/layout'
import { fail } from '../errors'
import type { Deps } from '../pipeline'
import { hashToken } from '../tokens'
import {
  createAdminToken, createKey, createNamespace, createOwnToken, createUser, deleteKey, deleteNamespace, drainKey, getGrant, listKeys, listNamespaces,
  listTokens, listUsers, MAX_TOKEN_HOURS, readNamespacesFrom, readPage, retireKey, revokeToken, setGrant, updateNamespace, updateUser, userImpact,
} from './access'
import type { AdminApp } from './app'
import { normalizeEmail, readBody, requireRole, type AdminEnv } from './session'

const noControlChars = /^[^\x00-\x1f\x7f]*$/
const text = (max: number) => z.string().trim().min(1).max(max).regex(noControlChars, 'must not hold control characters')
const email = z.string().trim().min(3).max(200).regex(/^[^@\s,;<>"()]+@[^@\s,;<>"()]+\.[^@\s,;<>"()]+$/, 'not an email address').transform(normalizeEmail)
const role = z.enum(['admin', 'engineer', 'viewer'])
const patterns = z.array(z.string().max(200)).max(100)
const tiers = z.array(z.enum(TIERS)).max(TIERS.length)
const cap = z.number().nonnegative().finite().nullable().optional()
const hours = z.number().positive().max(MAX_TOKEN_HOURS).optional()

const tokenFields = {
  label: z.string().max(200),
  allowedNamespaces: patterns,
  allowedTiers: tiers.nullable().optional(),
  allowedModels: z.array(z.string().max(300)).max(200).nullable().optional(),
  dailyCapUsd: cap,
  monthlyCapUsd: cap,
  expiresInHours: hours,
}
const adminTokenBody = z.strictObject({
  ...tokenFields,
  actorType: z.enum(['human', 'agent']),
  actorId: z.string().max(200),
  ownerId: z.string().max(200).nullable().optional(),
})
const ownTokenBody = z.strictObject(tokenFields)

const ROLE_TEXT = { admin: 'an admin', engineer: 'an engineer', viewer: 'a viewer' } as const

/** Where the invite's button lands, once signed in: an engineer's own access keys, everyone else's overview. */
const START_PATH: Record<keyof typeof ROLE_TEXT, string> = { admin: '/overview', engineer: '/access', viewer: '/overview' }
const START_SENTENCE: Record<keyof typeof ROLE_TEXT, string> = {
  admin: 'Once signed in, Overview shows what this gateway has spent.',
  engineer: 'Once signed in, open Access to make your first access key.',
  viewer: 'Once signed in, Overview shows what this gateway has spent.',
}
const HOW_TO_SIGN_IN = 'Choose "Sign in with an email code" and a one-time code arrives by email. If your team uses single sign-on, you can use that instead.'

/**
 * The email a new person gets: who added them, where to go, and how to get in without a password.
 * The button carries `?next=` through the sign-in screen's own redirect, so it lands the person on
 * the page they need (Access > Access keys for an engineer) instead of the bare dashboard address.
 */
export function inviteEmail(inviter: string, role: keyof typeof ROLE_TEXT, to: string, address: string, note?: string | null) {
  return {
    subject: `[OpenGateway] ${inviter} added you`,
    ...renderEmail({
      kicker: 'INVITE', title: `${inviter} added you`,
      blocks: [
        { kind: 'paragraph', text: `You're added as ${ROLE_TEXT[role]} on your team's OpenGateway.` },
        ...(note ? [{ kind: 'note' as const, text: `Note from ${inviter}: ${note}` }] : []),
        { kind: 'button', label: 'Open OpenGateway', href: `${address}${START_PATH[role]}` },
        { kind: 'note', text: START_SENTENCE[role] },
        { kind: 'note', text: HOW_TO_SIGN_IN },
      ],
      footer: { host: new URL(address).host, recipient: to, reason: 'You are receiving this because an admin added you to this OpenGateway.' },
    }),
  }
}

/**
 * The same facts as inviteEmail (role, note, role-aware destination, how to sign in), as one message
 * to copy and send yourself: with no email service set up, or when the send fails, this is the only
 * copy of those facts the person ever gets, so it must never fall behind the email.
 */
export function inviteFallbackMessage(role: keyof typeof ROLE_TEXT, inviter: string, address: string, note?: string | null): string {
  return [
    `You're added as ${ROLE_TEXT[role]} on your team's OpenGateway.`,
    ...(note ? [`Note from ${inviter}: ${note}`] : []),
    `Sign in at ${address}${START_PATH[role]}. ${START_SENTENCE[role]}`,
    HOW_TO_SIGN_IN,
  ].join(' ')
}

/** The plain fact sentence for the owner-of-a-new-key email, reused as the admin's own "Emailed X" / copy-box message. */
function tokenOwnerMessage(maker: string, label: string, namespaces: string[]): string {
  const apps = namespaces.length === 1 && namespaces[0] === '*' ? 'every app' : namespaces.join(', ')
  return `${maker} made the access key "${label}" and set you as its owner, so you answer for it. Apps: ${apps}.`
}
/** The email an agent key's owner gets when someone else makes a key and sets them as the owner. */
export function tokenOwnerEmail(maker: string, label: string, namespaces: string[], to: string, address: string) {
  const apps = namespaces.length === 1 && namespaces[0] === '*' ? 'every app' : namespaces.join(', ')
  return {
    subject: `[OpenGateway] ${maker} made an access key you own`,
    ...renderEmail({
      kicker: 'ACCESS KEY', title: `${maker} made an access key`,
      blocks: [
        { kind: 'paragraph', text: `${maker} made the access key "${label}" and set you as its owner, so you answer for it.` },
        { kind: 'facts', rows: [{ label: 'Apps', value: apps }] },
        { kind: 'button', label: 'Open Access keys', href: `${address}/access?tab=tokens` },
      ],
      footer: { host: new URL(address).host, recipient: to, reason: 'You are receiving this because you were set as the owner of a new access key.' },
    }),
  }
}

/** The plain fact sentence for the key-revoked email, reused as the admin's own "Emailed X" / copy-box message. */
function tokenRevokedMessage(revoker: string, label: string): string {
  return `${revoker} revoked the access key "${label}". Calls that use it fail from now on. Make a new one if you still need it.`
}
/** The email a key's holder (a person's own key) or owner (an agent key) gets when someone else revokes it. */
export function tokenRevokedEmail(revoker: string, label: string, to: string, address: string) {
  return {
    subject: `[OpenGateway] ${revoker} revoked an access key`,
    ...renderEmail({
      kicker: 'ACCESS KEY', title: `${revoker} revoked an access key`,
      blocks: [
        { kind: 'warning', text: `${revoker} revoked the access key "${label}". Calls that use it fail from now on.` },
        { kind: 'note', text: 'Make a new one if you still need it.' },
        { kind: 'button', label: 'Open Access keys', href: `${address}/access?tab=tokens` },
      ],
      footer: { host: new URL(address).host, recipient: to, reason: 'You are receiving this because you held or owned this access key.' },
    }),
  }
}

/** The plain fact sentence for the grant-changed email, reused as the admin's own "Emailed X" / copy-box message. */
function grantChangedMessage(by: string, g: { allowedNamespaces: string[]; allowedTiers: string[] | null; maxTtlHours: number }): string {
  const apps = g.allowedNamespaces.length === 1 && g.allowedNamespaces[0] === '*' ? 'every app' : g.allowedNamespaces.join(', ')
  const tiers = g.allowedTiers ? g.allowedTiers.join(', ') : 'every model choice'
  return `${by} set what your own access keys may use: apps ${apps}; model choices ${tiers}; access keys last up to ${g.maxTtlHours} hours.`
}
/** The email an engineer gets when an admin sets or changes what their own access keys may use. */
export function grantChangedEmail(by: string, g: { allowedNamespaces: string[]; allowedTiers: string[] | null; maxTtlHours: number }, to: string, address: string) {
  const apps = g.allowedNamespaces.length === 1 && g.allowedNamespaces[0] === '*' ? 'every app' : g.allowedNamespaces.join(', ')
  const tiers = g.allowedTiers ? g.allowedTiers.join(', ') : 'every model choice'
  return {
    subject: `[OpenGateway] ${by} changed what your access keys may use`,
    ...renderEmail({
      kicker: 'ACCESS CHANGED', title: 'What your access keys may use changed',
      blocks: [
        { kind: 'paragraph', text: `${by} set what your own access keys may use. You can now make one at Access > Access keys.` },
        { kind: 'facts', rows: [{ label: 'Apps', value: apps }, { label: 'Model choices', value: tiers }, { label: 'Longest life', value: `${g.maxTtlHours} hours` }] },
        { kind: 'button', label: 'Open Access keys', href: `${address}/access?tab=tokens` },
      ],
      footer: { host: new URL(address).host, recipient: to, reason: 'You are receiving this because an admin changed what your access keys may use.' },
    }),
  }
}

/** The email, or the message-to-copy text, a person gets when an admin turns their sign-in off or on, or changes their role. */
export function personChangedEmail(by: string, changeText: string, to: string, address: string, includeButton: boolean) {
  return {
    subject: `[OpenGateway] ${by} changed your access`,
    ...renderEmail({
      kicker: 'ACCESS CHANGED', title: `${by} changed your access`,
      blocks: [
        { kind: 'paragraph', text: changeText },
        ...(includeButton ? [{ kind: 'button' as const, label: 'Open OpenGateway', href: address }] : []),
      ],
      footer: { host: new URL(address).host, recipient: to, reason: `You are receiving this because ${by} changed your access to OpenGateway.` },
    }),
  }
}

/** Provider keys, namespaces, users, grants, and tokens. */
export const accessRoutes = (deps: Deps) => (app: AdminApp): void => {
  const admin = requireRole(deps, 'admin')
  const engineer = requireRole(deps, 'engineer')
  const page = (c: Context) => readPage(c.req.query('limit'), c.req.query('cursor'))

  // ---- provider keys. The secret is read once, encrypted, and never returned.
  // The provider names a key can be added for. The dashboard's provider picker reads this.
  app.get('/providers', admin, (c) => c.json({ providers: Object.keys(deps.providers) }))
  app.get('/keys', admin, async (c) => c.json(await listKeys(deps.db, page(c))))
  app.post('/keys', admin, async (c) => {
    const body = await readBody(c, z.strictObject({
      provider: z.string().min(1).max(50), label: text(100),
      secret: z.string().trim().min(1, 'is empty').max(2000).regex(noControlChars, 'must not hold control characters'),
    }))
    return c.json(await createKey(deps, body), 201)
  })
  app.post('/keys/:id/drain', admin, async (c) => {
    const body = await readBody(c, z.strictObject({ hours: z.number().int().min(1).max(720) }))
    return c.json(await drainKey(deps.db, c.req.param('id'), body.hours, deps.now()))
  })
  app.post('/keys/:id/retire', admin, async (c) => c.json(await retireKey(deps.db, c.req.param('id'), deps.masterKey)))
  app.delete('/keys/:id', admin, async (c) => {
    await deleteKey(deps.db, c.req.param('id'), deps.masterKey)
    return c.json({ ok: true })
  })

  // ---- namespaces
  app.get('/namespaces', admin, async (c) => {
    const now = deps.now()
    return c.json(await listNamespaces(deps.db, now, { ...page(c), from: readNamespacesFrom(c.req.query('from'), now) }))
  })
  app.post('/namespaces', admin, async (c) => {
    const body = await readBody(c, z.strictObject({ name: z.string().max(200) }))
    return c.json(await createNamespace(deps.db, body.name, deps.now()), 201)
  })
  app.patch('/namespaces/:name', admin, async (c) => {
    const body = await readBody(c, z.strictObject({ log_text: z.boolean().optional(), text_retention_days: z.number().int().min(1).max(3650).nullable().optional() }))
    return c.json(await updateNamespace(deps.db, c.req.param('name'), body))
  })
  app.delete('/namespaces/:name', admin, async (c) => {
    await deleteNamespace(deps.db, c.req.param('name'), deps.now())
    return c.json({ ok: true })
  })

  // ---- users and grants
  app.get('/users', admin, async (c) => c.json(await listUsers(deps.db, page(c))))

  /** The dashboard address this gateway answers at, for a button or link in an email. */
  const dashboardAddress = (c: Context) => `${(deps.publicUrl ?? new URL(c.req.url).origin).replace(/\/+$/, '')}/admin`

  type Notice = { notice: 'sent' | 'failed' | 'off'; message: string }
  /**
   * Sends one person one of these "people tell people" emails and reports what happened, for the
   * admin's own "Emailed X" line or, when email is off or the send fails, the "copy and send
   * yourself" box — every one of these actions shows that, the same way turning someone off already
   * does. Never reaches a turned-off person: the "you were turned off" notice is the one exception,
   * and it is built by its own caller, not this helper.
   */
  async function sendNotice(to: { email: string; disabled_at: number | null } | undefined, message: string, build: () => { subject: string; html: string; text: string }): Promise<Notice | null> {
    if (!to || to.disabled_at !== null) return null
    const sender = deps.email
    if (!sender || !deps.emailFrom) return { notice: 'off', message }
    try {
      await sender.send({ from: deps.emailFrom, to: [to.email], ...build() })
      return { notice: 'sent', message }
    } catch (e) {
      console.error(`OpenGateway email to ${to.email} was not emailed: ${e instanceof Error ? e.message : 'unknown error'}`)
      return { notice: 'failed', message }
    }
  }

  /** Emails a person the invite. The person stays added either way; the answer says whether the email went out, and the fallback message to send yourself either way (used when it is off or fails). */
  async function sendInvite(c: Context<AdminEnv>, to: { email: string; role: keyof typeof ROLE_TEXT }, note?: string): Promise<{ invite: 'sent' | 'failed' | 'off'; message: string }> {
    const inviter = c.get('user').name
    const address = dashboardAddress(c)
    const message = inviteFallbackMessage(to.role, inviter, address, note)
    // Read once: on Node the shared deps can change (an admin removes the email service) while the send runs.
    const sender = deps.email
    if (!sender || !deps.emailFrom) return { invite: 'off', message }
    try {
      await sender.send({ from: deps.emailFrom, to: [to.email], ...inviteEmail(inviter, to.role, to.email, address, note) })
      return { invite: 'sent', message }
    } catch (e) {
      console.error(`OpenGateway invite to ${to.email} was not emailed: ${e instanceof Error ? e.message : 'unknown error'}`)
      return { invite: 'failed', message }
    }
  }
  app.post('/users', admin, async (c) => {
    const body = await readBody(c, z.strictObject({ email, name: text(100), role, note: z.string().trim().max(1000).regex(noControlChars, 'must not hold control characters').optional() }))
    const user = await createUser(deps.db, body, deps.now())
    return c.json({ ...user, ...(await sendInvite(c, user, body.note || undefined)) }, 201)
  })

  // One resend a minute per person: an admin who bulk-clicks it cannot flood someone's inbox.
  const RESEND_COOLDOWN_MS = 60_000
  async function checkResendLimit(userId: string): Promise<void> {
    const now = deps.now()
    const key = `invite-resend:${userId}`
    const recent = await deps.db.selectFrom('login_codes').select('created_at')
      .where('email', '=', key).where('purpose', '=', 'invite_resend').where('created_at', '>', now - RESEND_COOLDOWN_MS).executeTakeFirst()
    if (recent) throw fail('rate_limited', 'The invite was already emailed to this person in the last minute.', 'Wait a minute, then try again.')
    await deps.db.insertInto('login_codes').values({
      code_hash: await hashToken(`invite-resend:${crypto.randomUUID()}`), email: key, purpose: 'invite_resend', data: null,
      created_at: now, expires_at: now + RESEND_COOLDOWN_MS, used_at: null,
    }).execute()
  }
  // "Email the invite again", for a person who lost the first one or never got it.
  app.post('/users/:id/invite', admin, async (c) => {
    const id = c.req.param('id')
    const user = await deps.db.selectFrom('users').select(['email', 'role', 'disabled_at']).where('id', '=', id).executeTakeFirst()
    if (!user) throw fail('not_found', 'No such user.', 'List the users and use one of the ids.')
    if (user.disabled_at !== null) throw fail('invalid_input', 'This person is turned off.', 'Turn them on first.')
    await checkResendLimit(id)
    return c.json(await sendInvite(c, user))
  })

  const ROLE_LABEL: Record<string, string> = { admin: 'admin', engineer: 'engineer', viewer: 'viewer' }
  /**
   * Tells the person their sign-in was turned off or on, or their role changed: who did it, and what
   * changed. Mirrors sendInvite: the change already happened either way, this only reports it. With no
   * email service, the plain message comes back instead, for the "copy and send yourself" box.
   * This is the one place allowed to email someone who is now turned off: it is the turn-off notice
   * itself. A role-only change reaching someone who was already turned off (and stays that way) is not.
   */
  async function notifyPersonChanged(
    c: Context<AdminEnv>, before: { email: string; role: string; disabled_at: number | null }, after: { id: string; role: string; disabled: boolean },
  ): Promise<Notice | null> {
    if (after.id === c.get('user').id) return null // changing your own account needs no email to yourself
    const turnedOff = before.disabled_at === null && after.disabled === true
    const turnedOn = before.disabled_at !== null && after.disabled === false
    const roleChanged = before.role !== after.role
    if (!turnedOff && !turnedOn && !roleChanged) return null
    if (after.disabled && !turnedOff) return null // never email a turned-off person except the turn-off notice itself
    const by = c.get('user').name
    const lines: string[] = []
    if (turnedOff) lines.push(`${by} turned off your sign-in. You are signed out and cannot sign in.`)
    if (turnedOn) lines.push(`${by} turned your sign-in back on. You can sign in again.`)
    if (roleChanged) lines.push(`${by} changed your role to ${ROLE_LABEL[after.role] ?? after.role}.`)
    const message = lines.join(' ')
    const sender = deps.email
    if (!sender || !deps.emailFrom) return { notice: 'off', message }
    try {
      await sender.send({ from: deps.emailFrom, to: [before.email], ...personChangedEmail(by, message, before.email, dashboardAddress(c), !turnedOff) })
      return { notice: 'sent', message }
    } catch (e) {
      console.error(`OpenGateway access-change email to ${before.email} was not emailed: ${e instanceof Error ? e.message : 'unknown error'}`)
      return { notice: 'failed', message }
    }
  }
  app.patch('/users/:id', admin, async (c) => {
    const id = c.req.param('id')
    const body = await readBody(c, z.strictObject({ name: text(100).optional(), role: role.optional(), disabled: z.boolean().optional() }))
    // `before` is updateUser's own read, from the same call that wrote it, not a second, separately-timed read.
    const { before, ...updated } = await updateUser(deps.db, id, body, deps.now())
    const notice = await notifyPersonChanged(c, before, updated)
    return c.json({ ...updated, ...(notice ?? {}) })
  })
  // What turning this person off would also break, read by the confirm step before the admin commits to it.
  app.get('/users/:id/impact', admin, async (c) => c.json(await userImpact(deps.db, c.req.param('id'))))
  app.get('/users/:id/grant', admin, async (c) => c.json(await getGrant(deps.db, c.req.param('id'))))

  /** Same grant, any order of apps or tiers: Save on an unchanged form must not email a fresh "this changed". */
  function grantEqual(a: { allowedNamespaces: string[]; allowedTiers: string[] | null; maxTtlHours: number } | null, b: typeof a): boolean {
    if (!a || !b) return a === b
    const norm = (g: NonNullable<typeof a>) => JSON.stringify({ ns: [...g.allowedNamespaces].sort(), ti: g.allowedTiers ? [...g.allowedTiers].sort() : null, h: g.maxTtlHours })
    return norm(a) === norm(b)
  }
  app.put('/users/:id/grant', admin, async (c) => {
    const id = c.req.param('id')
    const body = await readBody(c, z.strictObject({ allowedNamespaces: patterns, allowedTiers: tiers.nullable(), maxTtlHours: z.number().int().min(1).max(MAX_TOKEN_HOURS) }))
    const before = (await getGrant(deps.db, id)).grant
    const result = await setGrant(deps.db, id, body, deps.now())
    let notice: Notice | null = null
    // ?silent=1: the default grant a new engineer gets at invite time. The invite email already covers it.
    if (c.req.query('silent') !== '1' && id !== c.get('user').id && !grantEqual(before, result)) {
      const user = await deps.db.selectFrom('users').select(['email', 'disabled_at']).where('id', '=', id).executeTakeFirst()
      notice = await sendNotice(user, grantChangedMessage(c.get('user').name, result), () => grantChangedEmail(c.get('user').name, result, user!.email, dashboardAddress(c)))
    }
    return c.json({ ...result, ...(notice ?? {}) })
  })

  // ---- gateway tokens. Only the creating response holds the token value.
  app.get('/tokens', engineer, async (c) => c.json(await listTokens(deps.db, c.get('user'), page(c))))
  app.post('/tokens', admin, async (c) => {
    const body = await readBody(c, adminTokenBody)
    const made = await createAdminToken(deps, body)
    let notice: Notice | null = null
    // The owner, unless they made the key themselves, learns they now answer for it.
    if (body.actorType === 'agent' && body.ownerId && body.ownerId !== c.get('user').id) {
      const owner = await deps.db.selectFrom('users').select(['email', 'disabled_at']).where('id', '=', body.ownerId).executeTakeFirst()
      notice = await sendNotice(owner, tokenOwnerMessage(c.get('user').name, made.label, made.allowed_namespaces), () => tokenOwnerEmail(c.get('user').name, made.label, made.allowed_namespaces, owner!.email, dashboardAddress(c)))
    }
    return c.json({ ...made, ...(notice ?? {}) }, 201)
  })
  app.post('/tokens/mine', engineer, async (c) => c.json(await createOwnToken(deps, c.get('user'), await readBody(c, ownTokenBody)), 201))
  app.post('/tokens/:id/revoke', engineer, async (c) => {
    const id = c.req.param('id')
    const revoker = c.get('user')
    const { justRevoked, ...revoked } = await revokeToken(deps.db, revoker, id, deps.now())
    let notice: Notice | null = null
    // Only the call whose own write revoked it is news. A duplicate request (a double-click, a retry)
    // that lands on an already-revoked row tells nobody again.
    if (justRevoked) {
      const recipientId = revoked.actor_type === 'human' ? revoked.actor_id : revoked.owner_id
      if (recipientId && recipientId !== revoker.id) {
        const holder = await deps.db.selectFrom('users').select(['email', 'disabled_at']).where('id', '=', recipientId).executeTakeFirst()
        notice = await sendNotice(holder, tokenRevokedMessage(revoker.name, revoked.label), () => tokenRevokedEmail(revoker.name, revoked.label, holder!.email, dashboardAddress(c)))
      }
    }
    return c.json({ ...revoked, ...(notice ?? {}) })
  })
}
