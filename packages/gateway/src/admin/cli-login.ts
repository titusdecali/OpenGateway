import type { UserRow } from '../db/types'
import { fail } from '../errors'
import type { Deps } from '../pipeline'
import { hashToken } from '../tokens'
import { createSession, HEADER_SESSION_PREFIX, normalizeCode, randomCode, randomValue } from './session'

// Command-line sign-in. The CLI starts a request and holds a long device code. The person compares a
// short user code in the browser and approves. The CLI then polls once and gets its own session.
// Every code is stored as a hash or looked up from rows, so the limits hold with more than one server.

// Long enough to open the browser, sign in, and compare the code.
export const CLI_LOGIN_TTL_MS = 10 * 60 * 1000
// Far more starts than one person needs in a minute. Counted per client address, so one caller cannot block the rest.
export const MAX_CLI_LOGINS_PER_CLIENT_PER_MINUTE = 20
// Only keeps the table small when many addresses start at once. Far above what one client can reach (25 clients at their limit), so it never blocks real use.
export const MAX_CLI_LOGINS_PER_MINUTE = 500
// Worst case, every minute of a day at the ceiling: 500 rows x 1440 minutes = 720,000 short rows a day (twice that here: a start row and a count row), about 70 MB. The daily retention
// job deletes expired rows, and the index on (email, purpose, created_at) keeps the counts fast. It takes a flood from
// many addresses to get there, and a database holds that much for a day, so the ceiling stays.
// Slow enough to be cheap for the gateway, fast enough that the person sees the result at once.
export const CLI_POLL_INTERVAL_SECONDS = 3

// 31^8 codes make a guess hopeless, but the page is open to every signed-in user. Ten wrong tries is plenty for typing mistakes.
export const MAX_WRONG_USER_CODES = 10
const WRONG_CODE_WINDOW_MS = 10 * 60 * 1000
const wrongKey = (userId: string) => `cli:${userId}`

/** Throws rate_limited when this user has typed too many wrong user codes lately. */
async function checkLookupLimit(deps: LoginDeps, userId: string): Promise<void> {
  const wrong = await deps.db.selectFrom('login_codes').select((eb) => eb.fn.countAll().as('n'))
    .where('email', '=', wrongKey(userId)).where('purpose', '=', 'wrong_try').where('created_at', '>', deps.now() - WRONG_CODE_WINDOW_MS).executeTakeFirst()
  if (Number(wrong?.n ?? 0) >= MAX_WRONG_USER_CODES) throw fail('rate_limited', 'Too many wrong sign-in codes were typed.', 'Wait 10 minutes, then type the code shown in your terminal.')
}

async function noteWrongCode(deps: LoginDeps, userId: string): Promise<void> {
  const now = deps.now()
  await deps.db.insertInto('login_codes').values({ code_hash: await hashToken(`wrong:${crypto.randomUUID()}`), email: wrongKey(userId), purpose: 'wrong_try', data: null, created_at: now, expires_at: now + WRONG_CODE_WINDOW_MS, used_at: null }).execute()
}

type LoginDeps = Pick<Deps, 'db' | 'now'>

const deviceHash = (deviceCode: string) => hashToken(`cli:${deviceCode}`)

/** A new request. Null when this client, or all clients together, started too many in the last minute. */
export async function startCliLogin(deps: LoginDeps, client: string = 'unknown'): Promise<{ deviceCode: string; userCode: string } | null> {
  const now = deps.now()
  const mine = await deps.db.selectFrom('login_codes').select((eb) => eb.fn.countAll().as('n'))
    .where('purpose', '=', 'cli_start').where('email', '=', client).where('created_at', '>', now - 60_000).executeTakeFirst()
  if (Number(mine?.n ?? 0) >= MAX_CLI_LOGINS_PER_CLIENT_PER_MINUTE) return null
  const recent = await deps.db.selectFrom('cli_logins').select((eb) => eb.fn.countAll().as('n')).where('created_at', '>', now - 60_000).executeTakeFirst()
  if (Number(recent?.n ?? 0) >= MAX_CLI_LOGINS_PER_MINUTE) return null
  // One short-lived row per start counts this client. The table has no column for the address, and the retention job clears expired rows.
  await deps.db.insertInto('login_codes').values({ code_hash: await hashToken(`cli-start:${crypto.randomUUID()}`), email: client, purpose: 'cli_start', data: null, created_at: now, expires_at: now + 60_000, used_at: null }).execute()
  const deviceCode = randomValue()
  const userCode = randomCode()
  await deps.db.insertInto('cli_logins').values({
    code_hash: await deviceHash(deviceCode), user_code: userCode, user_id: null, session_hash: null,
    created_at: now, expires_at: now + CLI_LOGIN_TTL_MS, approved_at: null, claimed_at: null,
  }).execute()
  return { deviceCode, userCode }
}

export type CliLoginState = 'pending' | 'approved'

/** The live request with this user code, or null. A claimed or expired request is not live. */
export async function findCliLogin(deps: LoginDeps, typedUserCode: string, userId: string): Promise<{ userCode: string; createdAt: number; ageSeconds: number; state: CliLoginState } | null> {
  const now = deps.now()
  await checkLookupLimit(deps, userId)
  const userCode = normalizeCode(typedUserCode)
  const r = await deps.db.selectFrom('cli_logins').select(['created_at', 'approved_at'])
    .where('user_code', '=', userCode).where('expires_at', '>', now).where('claimed_at', 'is', null)
    .orderBy('created_at', 'desc').executeTakeFirst()
  if (!r) { await noteWrongCode(deps, userId); return null }
  return { userCode, createdAt: r.created_at, ageSeconds: Math.max(0, Math.floor((now - r.created_at) / 1000)), state: r.approved_at === null ? 'pending' : 'approved' }
}

/** Binds a pending request to the user. One conditional write, so two approvals cannot both win. */
export async function approveCliLogin(deps: LoginDeps, typedUserCode: string, userId: string): Promise<boolean> {
  const now = deps.now()
  await checkLookupLimit(deps, userId)
  const r = await deps.db.updateTable('cli_logins').set({ user_id: userId, approved_at: now })
    .where('user_code', '=', normalizeCode(typedUserCode)).where('expires_at', '>', now)
    .where('approved_at', 'is', null).where('claimed_at', 'is', null).executeTakeFirst()
  if (Number(r.numUpdatedRows) > 0) return true
  await noteWrongCode(deps, userId)
  return false
}

export type CliPoll =
  | { state: 'pending' | 'expired' }
  | { state: 'ok'; session: string; expiresAt: number; user: UserRow }

/**
 * What the CLI gets for its device code. The session is given out once: the claim is one
 * conditional write. An unknown, expired, or already claimed code all read as 'expired'.
 */
export async function pollCliLogin(deps: LoginDeps, deviceCode: string): Promise<CliPoll> {
  const now = deps.now()
  const hash = await deviceHash(deviceCode)
  const row = await deps.db.selectFrom('cli_logins').select(['approved_at', 'claimed_at', 'expires_at']).where('code_hash', '=', hash).executeTakeFirst()
  if (!row || row.claimed_at !== null || row.expires_at <= now) return { state: 'expired' }
  if (row.approved_at === null) return { state: 'pending' }
  const claim = await deps.db.updateTable('cli_logins').set({ claimed_at: now })
    .where('code_hash', '=', hash).where('claimed_at', 'is', null).where('approved_at', 'is not', null).where('expires_at', '>', now).executeTakeFirst()
  if (Number(claim.numUpdatedRows) === 0) return { state: 'expired' }
  const bound = await deps.db.selectFrom('cli_logins').select('user_id').where('code_hash', '=', hash).executeTakeFirst()
  const user = bound?.user_id ? await deps.db.selectFrom('users').selectAll().where('id', '=', bound.user_id).executeTakeFirst() : undefined
  // A user who was turned off after approving gets nothing. The request stays claimed.
  if (!user || user.disabled_at !== null) return { state: 'expired' }
  const session = await createSession(deps, user.id, 'cli', HEADER_SESSION_PREFIX)
  await deps.db.updateTable('cli_logins').set({ session_hash: session.hash }).where('code_hash', '=', hash).execute()
  // This is a real sign-in, the same as startSession's (which this does not go through: the CLI's
  // session is bound to a device code, not a browser cookie).
  await deps.db.updateTable('users').set({ last_signin_at: deps.now() }).where('id', '=', user.id).execute()
  return { state: 'ok', session: session.value, expiresAt: session.expiresAt, user }
}
