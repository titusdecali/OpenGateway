import { fail } from '../errors'
import { utc } from '../alerts/message'
import type { Db } from '../db/types'
import { renderEmail } from '../email/layout'
import type { Deps } from '../pipeline'
import { hashToken } from '../tokens'
import { verifyPassword } from './password'
import { normalizeCode, normalizeEmail, randomCode, randomValue } from './session'

// One-time codes: the setup code for the first admin, and sign-in codes sent by email.
// Every code is stored as a hash. Limits are counted from rows, so they hold with more than one server.

/**
 * The sign-in code email's facts, links, and subject line, pulled out so a preview script can render
 * it without a database. The code stays in the subject on purpose (a product decision, 2026-12-13): most people
 * read it off a phone notification before opening the email. Inside the body it shows once, in the
 * big box; the sentence that restates it is a small caption under the box, not a second full-size
 * line above it, so the code still reads as one thing, not two.
 */
export function signinCodeEmail(code: string, minutes: number, email: string, host: string | null) {
  return {
    subject: `[OpenGateway] Your sign-in code: ${code}`,
    ...renderEmail({
      kicker: 'SIGN-IN CODE', title: 'Your sign-in code',
      blocks: [
        { kind: 'code', value: code },
        // The sentence, not just the big box, carries the code: test helpers across the suite pull
        // the code out of the plain-text body with a "code is ..." match.
        { kind: 'note', text: `Your sign-in code is ${code}. It works once and for ${minutes} minutes.` },
        { kind: 'note', text: 'If you did not ask for it, ignore this email.' },
      ],
      footer: { host, recipient: email, reason: 'You are receiving this because someone asked to sign in to OpenGateway with this email address.' },
    }),
  }
}

/**
 * Sent after PUT /me/password succeeds, so a password change made with a stolen session or code is
 * never silent. The send itself never blocks or fails the change: the caller runs it through `deps.defer`.
 */
export function passwordChangedEmail(whenMs: number, to: string, host: string | null) {
  return {
    subject: '[OpenGateway] Your password was changed',
    ...renderEmail({
      kicker: 'PASSWORD CHANGED', title: 'Your password was changed',
      blocks: [
        { kind: 'facts', rows: [{ label: 'When', value: utc(whenMs) }] },
        { kind: 'note', text: 'If this was not you, sign in with an email code and change it, or ask an admin to turn your sign-in off.' },
      ],
      footer: { host, recipient: to, reason: 'You are receiving this because your OpenGateway password was changed.' },
    }),
  }
}

// Long enough to find the email and type the code. Short enough that an old email is useless.
export const SIGNIN_CODE_TTL_MS = 10 * 60 * 1000
// More than a person needs. Stops one address from being flooded with code emails.
export const MAX_CODES_PER_HOUR = 5
// 8 characters from 31 gives about 8.5e11 codes. Five tries make a guess hopeless.
export const MAX_WRONG_TRIES = 5
const HOUR_MS = 60 * 60 * 1000
// Far more sign-in starts than one person needs in a minute. Counted per client address, so one caller cannot block the rest.
export const MAX_OIDC_STARTS_PER_CLIENT_PER_MINUTE = 20
// Only keeps the table small when many addresses start at once. Far above what one client can reach (25 clients at their limit), so it never blocks real use.
export const MAX_OIDC_STARTS_PER_MINUTE = 500
// Worst case, every minute of a day at the ceiling: 500 rows x 1440 minutes = 720,000 short rows a day, about 70 MB. The daily retention
// job deletes expired rows, and the index on (email, purpose, created_at) keeps the counts fast. It takes a flood from
// many addresses to get there, and a database holds that much for a day, so the ceiling stays.
// The unknown-account log line is written once per address in this time. A flood of requests then writes one line.
const UNKNOWN_LOG_MS = HOUR_MS
// Most addresses the unknown-account log remembers. The oldest is dropped first, so memory stays small.
export const MAX_UNKNOWN_LOGGED = 1000
type CodeDeps = Pick<Deps, 'db' | 'now'>

const signinHash = (email: string, code: string) => hashToken(`signin:${email}:${code}`)
const setupHash = (email: string, code: string) => hashToken(`owner:${email}:${code}`)

/** True while no user exists. The gateway then offers the setup flow and nothing else. */
export async function needsSetup(db: Db): Promise<boolean> {
  const row = await db.selectFrom('users').select((eb) => eb.fn.countAll().as('n')).executeTakeFirst()
  return Number(row?.n ?? 0) === 0
}

type OwnerDeps = Pick<Deps, 'db' | 'now' | 'email' | 'emailFrom' | 'ownerEmail' | 'localSetupKey'>

// Share timing and a masked reminder across tabs. Never publish the full recipient or the code.
export async function setupDelivery(deps: OwnerDeps) {
  const email = normalizeEmail(deps.ownerEmail ?? '')
  const [local, domain] = email.split('@')
  const hint = local?.slice(0, 1) + '•••@' + domain?.slice(0, 1) + '•••' + (domain?.slice(domain.lastIndexOf('.')) ?? '')
  const now = deps.now()
  const recent = await deps.db.selectFrom('login_codes').select(['created_at', 'expires_at', 'used_at'])
    .where('purpose', '=', 'setup').where('email', '=', email)
    .where('created_at', '>', now - HOUR_MS).orderBy('created_at', 'desc').execute()
  const active = recent.find(row => row.used_at === null && row.expires_at > now)
  const minute = recent[0] ? recent[0].created_at + 60_000 - now : 0
  const limit = recent[MAX_CODES_PER_HOUR - 1]
  const hour = limit ? limit.created_at + HOUR_MS - now : 0
  return { hint, retrySeconds: Math.ceil(Math.max(0, minute, hour) / 1000),
    validSeconds: active ? Math.ceil((active.expires_at - now) / 1000) : 0 }
}

/** The visitor must supply the address the installer already selected. */
export async function requestOwnerCode(deps: OwnerDeps, typed: string, client: string): Promise<void> {
  const email = normalizeEmail(deps.ownerEmail ?? '')
  const sender = deps.email
  if (!email || !sender || !deps.emailFrom || deps.localSetupKey) {
    throw fail('invalid_input', 'Administrator email delivery is not configured.', 'Set GW_OWNER_EMAIL and a working email sender on the host.')
  }
  const key = 'setup-address:' + client
  if (await countWrongTries(deps, key) >= MAX_WRONG_TRIES) {
    throw fail('rate_limited', 'Too many incorrect addresses.', 'Wait ten minutes and check the address with your installer.')
  }
  if (normalizeEmail(typed) !== email) {
    await noteWrongTry(deps, key)
    throw fail('invalid_input', 'This email does not match the first administrator address.', 'Ask the person or AI agent that installed OpenGateway which address they configured.')
  }
  const now = deps.now()
  const delivery = await setupDelivery(deps)
  if (delivery.retrySeconds > 0) {
    throw fail('rate_limited', 'Please wait before requesting another setup code.', 'Use the latest code if one arrived.')
  }
  const code = randomCode()
  const shown = `${code.slice(0, 4)}-${code.slice(4)}`
  const hash = await setupHash(email, code)
  // Reserve the send slot before calling the provider. A failed send still counts.
  await deps.db.insertInto('login_codes').values({ code_hash: hash, email, purpose: 'setup', data: null,
    created_at: now, expires_at: now + SIGNIN_CODE_TTL_MS, used_at: now }).execute()
  try {
    await sender.send({ from: deps.emailFrom, to: [email], subject: '[OpenGateway] Verify the first administrator',
      ...renderEmail({
        kicker: 'FIRST ADMINISTRATOR', title: 'Verify your owner email',
        blocks: [{ kind: 'code', value: shown },
          { kind: 'note', text: `Your setup code is ${shown}. It expires in 10 minutes. Enter it only on the gateway you deployed. Never share it.` }],
        footer: { host: null, recipient: email, reason: 'Ignore this email if you did not request it.' },
      }) })
  } catch {
    throw fail('email_failed', 'The setup email could not be sent.', 'Check your sender and verified recipients on the host. Retry in one minute.')
  }
  await deps.db.updateTable('login_codes').set({ used_at: now }).where('purpose', '=', 'setup').where('used_at', 'is', null).execute()
  await deps.db.updateTable('login_codes').set({ used_at: null }).where('code_hash', '=', hash).execute()
}

export async function useSetupCode(deps: OwnerDeps, address: string, typed: string): Promise<boolean> {
  if (deps.localSetupKey) {
    const expected = await hashToken(deps.localSetupKey)
    const actual = await hashToken(typed)
    let diff = 0
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ actual.charCodeAt(i)
    return diff === 0
  }
  const email = normalizeEmail(address)
  if (!deps.email || !deps.emailFrom || email !== normalizeEmail(deps.ownerEmail ?? '')) return false
  if (await countWrongTries(deps, 'owner') >= MAX_WRONG_TRIES) return false
  const r = await deps.db.updateTable('login_codes').set({ used_at: deps.now() })
    .where('purpose', '=', 'setup').where('email', '=', email)
    .where('code_hash', '=', await setupHash(email, normalizeCode(typed)))
    .where('used_at', 'is', null).where('expires_at', '>', deps.now()).executeTakeFirst()
  if (Number(r.numUpdatedRows) > 0) return true
  await noteWrongTry(deps, 'owner')
  return false
}

// Wrong password tries and wrong code tries are counted apart, each per email AND client address. A stranger's
// wrong tries then lock only that stranger out, and a correct emailed code works whatever the password count is.
// Control characters cannot be in an email (the input check refuses them), so a line break splits the parts safely.
// Exported so PUT /me/password can count a wrong "current password" the same way as a wrong /signin/password try.
export const triesKey = (kind: 'pw' | 'code', email: string, client: string) => `${kind}\n${email}\n${client}`
/** Used when a caller passes no client address (tests, scripts). All such callers share one count. */
const NO_CLIENT = 'unknown'

export async function countWrongTries(deps: CodeDeps, key: string): Promise<number> {
  const wrong = await deps.db.selectFrom('login_codes').select((eb) => eb.fn.countAll().as('n'))
    .where('email', '=', key).where('purpose', '=', 'wrong_try').where('created_at', '>', deps.now() - SIGNIN_CODE_TTL_MS).executeTakeFirst()
  return Number(wrong?.n ?? 0)
}

export async function noteWrongTry(deps: CodeDeps, key: string): Promise<void> {
  const now = deps.now()
  await deps.db.insertInto('login_codes').values({ code_hash: await hashToken(`wrong:${crypto.randomUUID()}`), email: key, purpose: 'wrong_try', data: null, created_at: now, expires_at: now + SIGNIN_CODE_TTL_MS, used_at: null }).execute()
}

// Addresses already logged as unknown, with the time. Per copy of the server, which is enough to damp a flood.
// A Map keeps the order of insertion, so the first key is the oldest.
const unknownLogged = new Map<string, number>()

/** Forgets which unknown addresses were logged. For tests. */
export const forgetUnknownEmails = () => unknownLogged.clear()

/** Exported for the test of the cap; the sign-in path is the only real caller. */
export function logUnknownOnce(email: string, now: number): void {
  const last = unknownLogged.get(email)
  if (last !== undefined && now - last < UNKNOWN_LOG_MS) return
  unknownLogged.delete(email)
  unknownLogged.set(email, now)
  if (unknownLogged.size > MAX_UNKNOWN_LOGGED) unknownLogged.delete(unknownLogged.keys().next().value!)
  console.log(`OpenGateway sign-in code: none for ${email}, because no active account has that email.`)
}

/**
 * Sends a sign-in code to a known, enabled user. It never tells the caller whether the email is
 * known. Only private local development may print a code.
 */
export async function sendSigninCode(deps: Pick<Deps, 'db' | 'now' | 'email' | 'emailFrom' | 'defer' | 'publicUrl' | 'localSetupKey'>, typedEmail: string): Promise<void> {
  const email = normalizeEmail(typedEmail)
  // All of it runs in the background, so a known and an unknown email answer in the same time: no database work comes first.
  if ((!deps.email || !deps.emailFrom) && !deps.localSetupKey) return
  deps.defer(issueSigninCode(deps, email))
}

async function issueSigninCode(deps: Pick<Deps, 'db' | 'now' | 'email' | 'emailFrom' | 'defer' | 'publicUrl' | 'localSetupKey'>, email: string): Promise<void> {
  const now = deps.now()
  // Only the server log says why no code came. The caller gets the same answer either way.
  const user = await deps.db.selectFrom('users').select(['id', 'email', 'disabled_at']).where('email', '=', email).executeTakeFirst()
  if (!user || user.disabled_at !== null) {
    logUnknownOnce(email, now)
    return
  }
  const recent = await deps.db.selectFrom('login_codes').select((eb) => eb.fn.countAll().as('n'))
    .where('email', '=', email).where('purpose', '=', 'signin').where('created_at', '>', now - HOUR_MS).executeTakeFirst()
  if (Number(recent?.n ?? 0) >= MAX_CODES_PER_HOUR) {
    console.log(`OpenGateway sign-in code: none for ${email}, because ${MAX_CODES_PER_HOUR} codes were already sent in the last hour.`)
    return
  }

  const code = randomCode()
  await deps.db.insertInto('login_codes').values({ code_hash: await signinHash(email, code), email, purpose: 'signin', data: null, created_at: now, expires_at: now + SIGNIN_CODE_TTL_MS, used_at: null }).execute()
  const shown = `${code.slice(0, 4)}-${code.slice(4)}`
  // Read once: on Node the shared deps can change (an admin removes the email service) while the send runs.
  const sender = deps.email
  if (!sender || !deps.emailFrom) {
    console.log(`OpenGateway sign-in code for ${email}: ${shown} (email is not set up, so the code is printed here)`)
    return
  }
  const minutes = SIGNIN_CODE_TTL_MS / 60_000
  try {
    await sender.send({ from: deps.emailFrom, to: [email], ...signinCodeEmail(shown, minutes, email, deps.publicUrl ? new URL(deps.publicUrl).host : null) })
    console.log(`OpenGateway sign-in code: emailed to ${email} through ${sender.name}.`)
  } catch {
    // A sender error can echo the message. Never log it or the live code.
    console.error(`OpenGateway sign-in email failed through ${sender.name}. Check the sender in Settings.`)
    await deps.db.updateTable('login_codes').set({ used_at: deps.now() })
      .where('purpose', '=', 'signin').where('code_hash', '=', await signinHash(email, code)).execute()
  }
}

/**
 * Checks a sign-in code. Returns the user id, or null. A code works once. After too many wrong
 * tries for one email from one client, every code from that client stops working until the tries are 10 minutes old.
 */
export async function useSigninCode(deps: CodeDeps, typedEmail: string, typedCode: string, client: string = NO_CLIENT): Promise<string | null> {
  const email = normalizeEmail(typedEmail)
  const now = deps.now()
  const key = triesKey('code', email, client)
  if (await countWrongTries(deps, key) >= MAX_WRONG_TRIES) return null

  const r = await deps.db.updateTable('login_codes').set({ used_at: now })
    .where('code_hash', '=', await signinHash(email, normalizeCode(typedCode))).where('purpose', '=', 'signin')
    .where('used_at', 'is', null).where('expires_at', '>', now).executeTakeFirst()
  if (Number(r.numUpdatedRows) === 0) {
    // Tries are stored for real users only, so guesses at made-up addresses cannot fill the table.
    const known = await deps.db.selectFrom('users').select('id').where('email', '=', email).executeTakeFirst()
    if (known) await noteWrongTry(deps, key)
    return null
  }
  const user = await deps.db.selectFrom('users').select(['id', 'disabled_at']).where('email', '=', email).executeTakeFirst()
  return user && user.disabled_at === null ? user.id : null
}

/**
 * Checks an email and password. Returns the user id, or null. Wrong passwords are counted per email and client,
 * apart from wrong codes, so a stranger's tries cannot lock the owner out and a correct code still signs in.
 * An unknown email takes as long as a wrong password.
 */
export async function usePassword(deps: CodeDeps, typedEmail: string, password: string, client: string = NO_CLIENT): Promise<string | null> {
  const email = normalizeEmail(typedEmail)
  const key = triesKey('pw', email, client)
  if (await countWrongTries(deps, key) >= MAX_WRONG_TRIES) return null
  const user = await deps.db.selectFrom('users').select(['id', 'disabled_at', 'password_hash']).where('email', '=', email).executeTakeFirst()
  if (!(await verifyPassword(password, user?.password_hash ?? null))) {
    // An account with no password has nothing to guess, so it records no try.
    if (user?.password_hash) await noteWrongTry(deps, key)
    return null
  }
  return user && user.disabled_at === null ? user.id : null
}

// OIDC sign-in. The state is stored as a hash, with the PKCE verifier and nonce, and works once.
// Same length as a sign-in code: long enough to finish signing in at the provider.
export const OIDC_STATE_TTL_MS = 10 * 60 * 1000

const oidcStateHash = (provider: string, state: string) => hashToken(`oidc:${provider}:${state}`)

/** Stores a new state and returns what the provider URL needs. */
export async function createOidcState(deps: CodeDeps, provider: string, client: string = NO_CLIENT): Promise<{ state: string; codeVerifier: string; nonce: string; browser: string } | null> {
  const now = deps.now()
  // Each start stores a row, and anyone can start one. The limits keep the table small: one per client, so a caller
  // cannot block the others, and a high one for all clients together.
  const starts = (only: string | null) => {
    let q = deps.db.selectFrom('login_codes').select((eb) => eb.fn.countAll().as('n')).where('purpose', '=', 'oidc_state').where('created_at', '>', now - 60_000)
    if (only !== null) q = q.where('email', '=', only)
    return q.executeTakeFirst()
  }
  if (Number((await starts(client))?.n ?? 0) >= MAX_OIDC_STARTS_PER_CLIENT_PER_MINUTE) return null
  if (Number((await starts(null))?.n ?? 0) >= MAX_OIDC_STARTS_PER_MINUTE) return null
  // `browser` goes into a cookie. Its hash is stored, so only the browser that started can finish.
  const made = { state: randomValue(), codeVerifier: randomValue(), nonce: randomValue(), browser: randomValue() }
  await deps.db.insertInto('login_codes').values({
    code_hash: await oidcStateHash(provider, made.state), email: client, purpose: 'oidc_state',
    data: JSON.stringify({ provider, codeVerifier: made.codeVerifier, nonce: made.nonce, browserHash: await hashToken(`oidc-browser:${made.browser}`) }),
    created_at: now, expires_at: now + OIDC_STATE_TTL_MS, used_at: null,
  }).execute()
  return made
}

/** Marks the state used and returns its stored values. Null when it is unknown, expired, or already used. */
export async function useOidcState(deps: CodeDeps, provider: string, state: string, browser: string | undefined): Promise<{ codeVerifier: string; nonce: string } | null> {
  const now = deps.now()
  const hash = await oidcStateHash(provider, state)
  const r = await deps.db.updateTable('login_codes').set({ used_at: now })
    .where('code_hash', '=', hash).where('purpose', '=', 'oidc_state')
    .where('used_at', 'is', null).where('expires_at', '>', now).executeTakeFirst()
  if (Number(r.numUpdatedRows) === 0) return null
  const row = await deps.db.selectFrom('login_codes').select('data').where('code_hash', '=', hash).executeTakeFirst()
  try {
    const d = JSON.parse(row?.data ?? '') as { codeVerifier?: unknown; nonce?: unknown; browserHash?: unknown }
    // A callback opened in another browser has no cookie, or another one. That browser is refused.
    if (!browser || d.browserHash !== await hashToken(`oidc-browser:${browser}`)) return null
    return typeof d.codeVerifier === 'string' && typeof d.nonce === 'string' ? { codeVerifier: d.codeVerifier, nonce: d.nonce } : null
  } catch { return null }
}

/** The id of the enabled user with this email (any case), or null. */
export async function enabledUserIdByEmail(db: Db, typedEmail: string): Promise<string | null> {
  const user = await db.selectFrom('users').select(['id', 'disabled_at']).where('email', '=', normalizeEmail(typedEmail)).executeTakeFirst()
  return user && user.disabled_at === null ? user.id : null
}
