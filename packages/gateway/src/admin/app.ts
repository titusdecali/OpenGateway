import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { AdminInputError } from '../catalog/admin'
import { describeError, errorBody, fail, GatewayError } from '../errors'
import type { Deps } from '../pipeline'
import { hashToken } from '../tokens'
import { clientAddress, csrfGuard, endSession, headerSession, isSecure, normalizeEmail, publicUser, readBody, requireRole, SESSION_COOKIE, sessionUser, startSession, type AdminEnv } from './session'
import { rememberAddress } from '../site'
import { hashPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, verifyPassword } from './password'
import {
  countWrongTries, createOidcState, enabledUserIdByEmail, needsSetup, noteWrongTry, passwordChangedEmail, sendSigninCode, triesKey,
  useOidcState, usePassword, requestOwnerCode, setupDelivery, useSetupCode, useSigninCode, MAX_WRONG_TRIES,
} from './signin'

// Admin request bodies are small forms. 1 MB is far more than any of them needs.
const MAX_ADMIN_BODY_BYTES = 1024 * 1024

const noControlChars = /^[^\x00-\x1f\x7f]*$/
// No control characters: an address is written to the server log, and an escape sequence there would reach whoever reads it.
const email = z.string().min(3).max(200).regex(/^[^@\s,;<>"()]+@[^@\s,;<>"()]+\.[^@\s,;<>"()]+$/, 'not an email address').regex(noControlChars, 'must not hold control characters')
const personName = z.string().min(1).max(100).regex(noControlChars, 'must not hold control characters')
const newPassword = z.string().min(MIN_PASSWORD_LENGTH, `must be at least ${MIN_PASSWORD_LENGTH} characters`).max(MAX_PASSWORD_LENGTH)

// Ties a single sign-on to the browser that started it.
const OIDC_COOKIE = 'gw_oidc'

// An email code proves the inbox, so a session that just started that way may set a new password with
// no current one (the "forgot my password" path). Past this age the person must prove the old password instead.
const CODE_SKIP_PASSWORD_WINDOW_MS = 10 * 60 * 1000

const countUsers = async (deps: Pick<Deps, 'db'>) => Number((await deps.db.selectFrom('users').select((eb) => eb.fn.countAll().as('n')).executeTakeFirst())?.n ?? 0)

/** Emails "Your password was changed", in the background: the change already happened either way, so a slow or failed send never undoes it. */
async function notifyPasswordChanged(deps: Pick<Deps, 'email' | 'emailFrom' | 'publicUrl'>, to: string, whenMs: number): Promise<void> {
  const sender = deps.email
  if (!sender || !deps.emailFrom) return
  try {
    await sender.send({ from: deps.emailFrom, to: [to], ...passwordChangedEmail(whenMs, to, deps.publicUrl ? new URL(deps.publicUrl).host : null) })
  } catch (e) {
    console.error(`OpenGateway password-changed email to ${to} was not emailed: ${e instanceof Error ? e.message : 'unknown error'}`)
  }
}

/** Other route files register through this, so each one gets the guards above them. */
export type AdminApp = Hono<AdminEnv>

/**
 * The admin API, mounted at /admin/api. Every route checks the session and the role itself.
 * No route returns a secret.
 */
export function createAdminApp(deps: Deps, extend: ((app: AdminApp) => void)[] = []): AdminApp {
  const app: AdminApp = new Hono<AdminEnv>()

  app.onError((err, c) => {
    if (err instanceof GatewayError) return c.json(errorBody(err), err.status as 400)
    if (err instanceof AdminInputError) return c.json(errorBody(fail('invalid_input', err.message, 'Change the value and try again.')), 400)
    console.error(`gateway: unhandled error in the admin API. ${describeError(err)}`)
    return c.json(errorBody(fail('internal_error', 'The gateway hit an internal error.', 'Try again. If it keeps failing, look at the server log.')), 500)
  })

  app.use('*', bodyLimit({
    maxSize: MAX_ADMIN_BODY_BYTES,
    onError: (c) => c.json(errorBody(fail('invalid_input', 'The request body is too large.', 'Send a smaller request.')), 413),
  }))
  app.use('*', csrfGuard(deps))

  // What the dashboard needs before anyone is signed in.
  app.get('/state', async (c) => {
    const user = await sessionUser(deps.db, c, deps.now())
    const setup = await needsSetup(deps.db)
    const setupMode = deps.localSetupKey ? 'local' : !email.safeParse(deps.ownerEmail?.trim()).success ? 'missing_owner'
      : !deps.email || !deps.emailFrom ? 'missing_sender' : 'email'
    return c.json({
      needsSetup: setup,
      setupNeedsCode: setup,
      ...(setup ? { setupMode } : {}),
      ...(setup && setupMode === 'email' ? { setupDelivery: await setupDelivery(deps) } : {}),
      signedIn: user !== null,
      ...(user ? { user: publicUser(user) } : {}),
      signIn: { email: Boolean(deps.localSetupKey || (deps.email && deps.emailFrom)), password: true, emailDelivery: deps.email !== null && deps.emailFrom !== null, oidc: deps.oidc ? Object.keys(deps.oidc) : [] },
    })
  })

  app.post('/setup/email', async (c) => {
    if (!(await needsSetup(deps.db))) throw fail('setup_done', 'Setup is already done.', 'Sign in at /admin.')
    if (!email.safeParse(deps.ownerEmail?.trim()).success) throw fail('invalid_input', 'Missing or invalid owner address.', 'Set GW_OWNER_EMAIL to one email address on the host.')
    const body = await readBody(c, z.strictObject({ email }))
    await requestOwnerCode(deps, body.email, clientAddress(c, deps.clientIp))
    return c.json({ ok: true, setupDelivery: await setupDelivery(deps) })
  })
  app.post('/setup', async (c) => {
    const body = await readBody(c, z.strictObject({ code: z.string().max(128).optional(), email, name: personName, password: newPassword }))
    if (!(await needsSetup(deps.db))) throw fail('setup_done', 'Setup is already done.', 'Sign in at /admin.')
    const code = body.code?.trim() ?? ''
    if (!code || !(await useSetupCode(deps, body.email, code))) {
      throw fail('forbidden', 'Invalid owner email or setup code.', deps.localSetupKey
        ? 'Enter the local setup key from your private environment file.'
        : 'Use the first administrator email confirmed by your installer and the newest OpenGateway code. After five wrong tries, wait ten minutes and request a new code.')
    }
    const id = crypto.randomUUID()
    const created = await deps.db.insertInto('users')
      .values({ id, email: normalizeEmail(body.email), name: body.name, role: 'admin', created_at: deps.now(), disabled_at: null, password_hash: await hashPassword(body.password) })
      // Two people claiming in the same moment: only the first insert makes a user while the table is empty.
      .onConflict((oc) => oc.column('email').doNothing()).executeTakeFirst()
    if (Number(created.numInsertedOrUpdatedRows ?? 0) === 0 || (await countUsers(deps)) > 1) {
      await deps.db.deleteFrom('users').where('id', '=', id).execute()
      if (await needsSetup(deps.db)) throw fail('conflict', 'Someone else tried to set up this gateway at the same moment.', 'Try again.')
      throw fail('setup_done', 'Setup is already done.', 'Sign in at /admin.')
    }
    await startSession(deps, c, id, 'setup')
    await rememberAddress(deps, c.req.header('origin'))
    return c.json({ ok: true, user: { id, email: normalizeEmail(body.email), name: body.name, role: 'admin' } })
  })

  app.post('/signin/password', async (c) => {
    const body = await readBody(c, z.strictObject({ email, password: z.string().min(1).max(MAX_PASSWORD_LENGTH) }))
    const userId = await usePassword(deps, body.email, body.password, clientAddress(c, deps.clientIp))
    if (!userId) throw fail('forbidden', 'The email or password is not right.', 'Try again. After 5 wrong tries, wait 10 minutes.')
    await startSession(deps, c, userId, 'password')
    await rememberAddress(deps, c.req.header('origin'))
    return c.json({ ok: true })
  })

  app.post('/signin/email', async (c) => {
    const body = await readBody(c, z.strictObject({ email }))
    await sendSigninCode(deps, body.email)
    // The same answer for a known and an unknown email.
    return c.json({ ok: true })
  })

  app.post('/signin/code', async (c) => {
    const body = await readBody(c, z.strictObject({ email, code: z.string().min(1).max(40) }))
    const userId = await useSigninCode(deps, body.email, body.code, clientAddress(c, deps.clientIp))
    if (!userId) throw fail('forbidden', 'The code is not right, or it has expired.', 'Ask for a new code and try again. After 5 wrong tries, wait 10 minutes.')
    await startSession(deps, c, userId, 'code')
    await rememberAddress(deps, c.req.header('origin'))
    return c.json({ ok: true })
  })

  // The provider for this path, or a 404. Own properties only, so "constructor" is not a provider.
  const oidcFor = (name: string) => {
    if (!deps.oidc || !Object.hasOwn(deps.oidc, name)) throw fail('not_found', 'This sign-in provider is not set up.', 'Use another way to sign in, or ask an admin to set the provider up.')
    return deps.oidc[name]!
  }
  // A fixed code only. Nothing from the provider goes into the redirect.
  const oidcFailed = (c: Context, code: 'not_invited' | 'email_not_verified' | 'state_invalid' | 'provider_error' | 'busy') => c.redirect(`/admin?signin_error=${code}`, 302)

  app.get('/signin/oidc/:provider', async (c) => {
    const provider = oidcFor(c.req.param('provider'))
    const made = await createOidcState(deps, c.req.param('provider'), clientAddress(c, deps.clientIp))
    if (!made) return oidcFailed(c, 'busy')
    setCookie(c, OIDC_COOKIE, made.browser, {
      httpOnly: true, sameSite: 'Lax', secure: isSecure(deps, c), path: '/admin/api/signin/oidc', maxAge: 600,
    })
    return c.redirect(provider.authUrl(made.state, made.codeVerifier, made.nonce).toString(), 302)
  })

  app.get('/signin/oidc/:provider/callback', async (c) => {
    const name = c.req.param('provider')
    const provider = oidcFor(name)
    const state = c.req.query('state')
    const code = c.req.query('code')
    if (!state) return oidcFailed(c, 'state_invalid')
    // The state is spent first, so a failed attempt cannot be retried with the same state.
    const browser = getCookie(c, OIDC_COOKIE)
    deleteCookie(c, OIDC_COOKIE, { path: '/admin/api/signin/oidc' })
    const stored = await useOidcState(deps, name, state, browser)
    if (!stored) return oidcFailed(c, 'state_invalid')
    if (!code || c.req.query('error')) return oidcFailed(c, 'provider_error')
    let claims
    try {
      claims = await provider.exchange(code, stored.codeVerifier, stored.nonce)
    } catch {
      // Not logged: the message can hold provider text.
      return oidcFailed(c, 'provider_error')
    }
    if (!claims.emailVerified || !claims.email) return oidcFailed(c, 'email_not_verified')
    const userId = await enabledUserIdByEmail(deps.db, claims.email)
    if (!userId) return oidcFailed(c, 'not_invited')
    await startSession(deps, c, userId, 'sso')
    return c.redirect('/admin', 302)
  })

  app.post('/signout', async (c) => {
    await endSession(deps, c)
    return c.json({ ok: true })
  })

  /** True once a session that just started by email code may set a new password with no current one (see CODE_SKIP_PASSWORD_WINDOW_MS). */
  const canSkipCurrentPassword = (c: Context<AdminEnv>) => {
    const session = c.get('session')
    return session.method === 'code' && deps.now() - session.createdAt < CODE_SKIP_PASSWORD_WINDOW_MS
  }

  app.get('/me', requireRole(deps, 'viewer'), async (c) => {
    const user = c.get('user')
    const pw = await deps.db.selectFrom('users').select('password_hash').where('id', '=', user.id).executeTakeFirst()
    const grant = await deps.db.selectFrom('user_grants').selectAll().where('user_id', '=', user.id).executeTakeFirst()
    const admins = await deps.db.selectFrom('users').select(['name', 'email']).where('role', '=', 'admin').where('disabled_at', 'is', null).orderBy('name').execute()
    return c.json({
      user: publicUser(user),
      hasPassword: pw?.password_hash != null,
      canSkipCurrent: canSkipCurrentPassword(c),
      grant: grant ? {
        allowedNamespaces: safeList(grant.allowed_namespaces), allowedTiers: grant.allowed_tiers === null ? null : safeList(grant.allowed_tiers), maxTtlHours: grant.max_ttl_hours,
      } : null,
      admins: admins.map(({ name, email }) => ({ name, email })),
    })
  })

  app.put('/me/password', requireRole(deps, 'viewer'), async (c) => {
    const body = await readBody(c, z.strictObject({ current: z.string().min(1).max(MAX_PASSWORD_LENGTH).optional(), password: newPassword }))
    const user = c.get('user')
    const row = await deps.db.selectFrom('users').select('password_hash').where('id', '=', user.id).executeTakeFirstOrThrow()
    // A person with no password has nothing to prove, so no current password is asked for. Otherwise the current
    // password must verify, unless this session itself proves the inbox too recently to need it (the "forgot it" path).
    if (row.password_hash !== null && !canSkipCurrentPassword(c)) {
      if (body.current === undefined) throw fail('invalid_input', 'Your current password is required to change it.', 'Send it as "current".')
      const key = triesKey('pw', user.email, clientAddress(c, deps.clientIp))
      if (await countWrongTries(deps, key) >= MAX_WRONG_TRIES) throw fail('rate_limited', 'Too many wrong tries at the current password.', 'Wait 10 minutes, then try again.')
      if (!(await verifyPassword(body.current, row.password_hash))) {
        await noteWrongTry(deps, key)
        throw fail('forbidden', 'The current password is not right.', 'Try again. After 5 wrong tries, wait 10 minutes.')
      }
    }
    const now = deps.now()
    await deps.db.updateTable('users').set({ password_hash: await hashPassword(body.password) }).where('id', '=', user.id).execute()
    // Every other session of this user ends; the one making this change stays, so it is not signed out by its own request.
    const mine = headerSession(c) ?? getCookie(c, SESSION_COOKIE)
    const others = mine
      ? await deps.db.deleteFrom('sessions').where('user_id', '=', user.id).where('id_hash', '!=', await hashToken(mine)).executeTakeFirst()
      : { numDeletedRows: 0n }
    deps.defer(notifyPasswordChanged(deps, user.email, now))
    return c.json({ ok: true, signedOutOthers: Number(others.numDeletedRows) })
  })

  for (const add of extend) add(app)

  app.notFound((c) => c.json(errorBody(fail('not_found', 'No such admin endpoint.', 'Check the path.')), 404))
  return app
}

/** A stored JSON list of strings. A value that cannot be read is an empty list. */
export function safeList(text: string): string[] {
  try {
    const v: unknown = JSON.parse(text)
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch { return [] }
}
