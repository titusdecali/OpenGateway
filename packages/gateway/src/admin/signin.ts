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
// The installer may read the log some time after the first start.
export const SETUP_CODE_TTL_MS = 24 * 60 * 60 * 1000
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
// A burnt setup code is renewed at most this often, so a stranger's wrong tries cannot make the log churn codes.
const SETUP_RENEW_MS = HOUR_MS
// The unknown-account log line is written once per address in this time. A flood of requests then writes one line.
const UNKNOWN_LOG_MS = HOUR_MS
// Most addresses the unknown-account log remembers. The oldest is dropped first, so memory stays small.
export const MAX_UNKNOWN_LOGGED = 1000
// The setup code makes the first admin, so guessing must be hopeless. Ten tries is plenty for typing mistakes.
export const MAX_WRONG_SETUP_TRIES = 10
/** Wrong setup tries are stored under this value in the email column. No real address looks like it. */
const SETUP_TRIES_KEY = 'setup'

type CodeDeps = Pick<Deps, 'db' | 'now'>

const signinHash = (email: string, code: string) => hashToken(`signin:${email}:${code}`)
const setupHash = (code: string) => hashToken(`setup:${code}`)

/** True while no user exists. The gateway then offers the setup flow and nothing else. */
export async function needsSetup(db: Db): Promise<boolean> {
  const row = await db.selectFrom('users').select((eb) => eb.fn.countAll().as('n')).executeTakeFirst()
  return Number(row?.n ?? 0) === 0
}

/**
 * Makes a fresh setup code while no user exists, and returns it so the server can print it once.
 * Older setup codes stop working. Returns null when setup is already done.
 */
export async function ensureSetupCode(deps: CodeDeps): Promise<string | null> {
  if (!(await needsSetup(deps.db))) return null
  const code = randomCode()
  const now = deps.now()
  await deps.db.deleteFrom('login_codes').where('purpose', '=', 'setup').execute()
  await deps.db.deleteFrom('login_codes').where('purpose', '=', 'wrong_try').where('email', '=', SETUP_TRIES_KEY).execute()
  await deps.db.insertInto('login_codes').values({ code_hash: await setupHash(code), email: '', purpose: 'setup', data: null, created_at: now, expires_at: now + SETUP_CODE_TTL_MS, used_at: null }).execute()
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

/**
 * Like ensureSetupCode, but leaves a live code alone and returns null. For entries that start often
 * (Vercel, Workers): a new start must not replace the code the owner just read from the log.
 */
export async function ensureSetupCodeIfNoneLive(deps: CodeDeps): Promise<string | null> {
  const live = await deps.db.selectFrom('login_codes').select('code_hash').where('purpose', '=', 'setup').where('used_at', 'is', null).where('expires_at', '>', deps.now()).executeTakeFirst()
  if (live !== undefined) return null
  return ensureSetupCode(deps)
}

/**
 * For hosts that cannot be restarted. When the live setup code has used up its wrong tries, makes a new one and
 * returns it to print, at most once an hour. Returns null when nothing needs doing.
 */
export async function renewBurntSetupCode(deps: CodeDeps): Promise<string | null> {
  const now = deps.now()
  const live = await deps.db.selectFrom('login_codes').select('created_at').where('purpose', '=', 'setup').where('used_at', 'is', null).where('expires_at', '>', now).orderBy('created_at', 'desc').executeTakeFirst()
  // No live code: the start-up path makes one. A young code: wait, so strangers cannot churn codes.
  if (!live || live.created_at > now - SETUP_RENEW_MS) return null
  if (!(await setupTriesUsedUp(deps))) return null
  return ensureSetupCode(deps)
}

async function setupTriesUsedUp(deps: CodeDeps): Promise<boolean> {
  const wrong = await deps.db.selectFrom('login_codes').select((eb) => eb.fn.countAll().as('n'))
    .where('email', '=', SETUP_TRIES_KEY).where('purpose', '=', 'wrong_try').executeTakeFirst()
  return Number(wrong?.n ?? 0) >= MAX_WRONG_SETUP_TRIES
}

/** True when the code is the live setup code. It is marked used, so it works once. */
export async function useSetupCode(deps: CodeDeps, typed: string): Promise<boolean> {
  const now = deps.now()
  // After too many wrong tries the code is dead. A restart of the server makes a new one, and Workers and Vercel renew it within the hour.
  if (await setupTriesUsedUp(deps)) return false
  const r = await deps.db.updateTable('login_codes').set({ used_at: now })
    .where('code_hash', '=', await setupHash(normalizeCode(typed))).where('purpose', '=', 'setup')
    .where('used_at', 'is', null).where('expires_at', '>', now).executeTakeFirst()
  if (Number(r.numUpdatedRows) > 0) return true
  await deps.db.insertInto('login_codes').values({ code_hash: await hashToken(`wrong:${crypto.randomUUID()}`), email: SETUP_TRIES_KEY, purpose: 'wrong_try', data: null, created_at: now, expires_at: now + SETUP_CODE_TTL_MS, used_at: null }).execute()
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
 * known. With no email sender set up, the code is printed to the server log, so the first admin
 * can still get in.
 */
export async function sendSigninCode(deps: Pick<Deps, 'db' | 'now' | 'email' | 'emailFrom' | 'defer' | 'publicUrl'>, typedEmail: string): Promise<void> {
  const email = normalizeEmail(typedEmail)
  // All of it runs in the background, so a known and an unknown email answer in the same time: no database work comes first.
  deps.defer(issueSigninCode(deps, email))
}

async function issueSigninCode(deps: Pick<Deps, 'db' | 'now' | 'email' | 'emailFrom' | 'defer' | 'publicUrl'>, email: string): Promise<void> {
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
  } catch (e) {
    // The caller got its answer already. The code goes to the log, as when email is not set up, so the operator
    // can pass it on: a person with no password has no other way in. An EmailError message is a status or an error code.
    console.error(`OpenGateway sign-in code for ${email}: ${shown} (the email failed: ${e instanceof Error ? e.message : 'unknown error'})`)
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
