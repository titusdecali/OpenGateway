import { expect, test } from 'vitest'
import { hashPassword } from '../src/admin/password'
import { createSession } from '../src/admin/session'
import { MAX_WRONG_TRIES } from '../src/admin/signin'
import { addUser, client, mailbox, signedIn } from './admin-helpers'
import { makeDeps, seed } from './helpers'

// PUT /admin/api/me/password: everyone's own "Your account" password section.

const PW = 'correct horse battery'
const NEW_PW = 'new correct horse battery staple'

const setup = async () => {
  const ctx = await makeDeps()
  await seed(ctx.deps)
  const mail = { sent: mailbox(ctx.deps) }
  return { ...ctx, mail }
}

const withPassword = async (deps: Awaited<ReturnType<typeof setup>>['deps'], email = 'ada@example.com') =>
  deps.db.updateTable('users').set({ password_hash: await hashPassword(PW) }).where('email', '=', email).execute()

async function signInWithPassword(deps: Awaited<ReturnType<typeof setup>>['deps'], password = PW, email = 'ada@example.com') {
  const c = client(deps)
  const res = await c.post('/signin/password', { email, password })
  if (res.status !== 200) throw new Error(`sign-in failed: ${res.status}`)
  return c
}

test('a person with no password sets one with no current password, and can then sign in with it', async () => {
  const { deps } = await setup()
  const c = await signedIn(deps)
  const res = await c.put('/me/password', { password: NEW_PW })
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ ok: true, signedOutOthers: 0 })
  expect((await client(deps).post('/signin/password', { email: 'ada@example.com', password: NEW_PW })).status).toBe(200)
})

test('changing an existing password needs the current one; with none, or a wrong one, it is refused and counted', async () => {
  const { deps } = await setup()
  await withPassword(deps)
  const c = await signInWithPassword(deps)
  const noCurrent = await c.put('/me/password', { password: NEW_PW })
  expect(noCurrent.status).toBe(400)
  const wrongCurrent = await c.put('/me/password', { current: 'nope nope nope', password: NEW_PW })
  expect(wrongCurrent.status).toBe(403)
  expect(await deps.db.selectFrom('login_codes').selectAll().where('purpose', '=', 'wrong_try').execute()).toHaveLength(1)
  const ok = await c.put('/me/password', { current: PW, password: NEW_PW })
  expect(ok.status).toBe(200)
  expect((await client(deps).post('/signin/password', { email: 'ada@example.com', password: NEW_PW })).status).toBe(200)
})

test('wrong current passwords count against the same limit as /signin/password, and past it the answer is rate_limited', async () => {
  const { deps } = await setup()
  await withPassword(deps)
  for (let i = 0; i < 3; i++) await client(deps).post('/signin/password', { email: 'ada@example.com', password: 'nope nope nope' })
  const c = await signInWithPassword(deps)
  for (let i = 0; i < MAX_WRONG_TRIES - 3; i++) {
    expect((await c.put('/me/password', { current: 'nope nope nope', password: NEW_PW })).status).toBe(403)
  }
  const limited = await c.put('/me/password', { current: PW, password: NEW_PW })
  expect(limited.status).toBe(429)
  expect((await limited.json() as any).error.code).toBe('rate_limited')
})

test('a code session under 10 minutes old may skip the current password', async () => {
  const { deps } = await setup()
  await withPassword(deps)
  const c = await signedIn(deps)
  expect((await c.put('/me/password', { password: NEW_PW })).status).toBe(200)
  expect((await client(deps).post('/signin/password', { email: 'ada@example.com', password: NEW_PW })).status).toBe(200)
})

test('a code session 10 minutes or older may not skip the current password', async () => {
  const { deps, advance } = await setup()
  await withPassword(deps)
  const c = await signedIn(deps)
  advance(10 * 60 * 1000 + 1)
  expect((await c.put('/me/password', { password: NEW_PW })).status).toBe(400)
  expect((await c.put('/me/password', { current: PW, password: NEW_PW })).status).toBe(200)
})

test('a password sign-in session may not skip the current password, even right after signing in', async () => {
  const { deps } = await setup()
  await withPassword(deps)
  const c = await signInWithPassword(deps)
  expect((await c.put('/me/password', { password: NEW_PW })).status).toBe(400)
})

test('an SSO sign-in session may not skip the current password', async () => {
  const { deps } = await setup()
  await withPassword(deps)
  const { value } = await createSession(deps, 'u1', 'sso')
  const c = client(deps)
  c.setCookie(`gw_session=${value}`)
  expect((await c.put('/me/password', { password: NEW_PW })).status).toBe(400)
})

test('a successful change ends every other session of this user, but keeps the one making the change', async () => {
  const { deps } = await setup()
  await withPassword(deps)
  const a = await signInWithPassword(deps)
  const b = await signInWithPassword(deps)
  const res = await a.put('/me/password', { current: PW, password: NEW_PW })
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ ok: true, signedOutOthers: 1 })
  expect((await a.get('/me')).status).toBe(200)
  expect((await b.get('/me')).status).toBe(401)
})

test('a successful change emails a notice once, with a text twin', async () => {
  const { deps, mail } = await setup()
  const c = await signedIn(deps)
  const before = mail.sent.length
  expect((await c.put('/me/password', { password: NEW_PW })).status).toBe(200)
  expect(mail.sent).toHaveLength(before + 1)
  const sent = mail.sent[mail.sent.length - 1]!
  expect(sent.to).toEqual(['ada@example.com'])
  expect(sent.subject).toContain('password was changed')
  expect(sent.text).toContain('password was changed')
  expect(sent.html).toContain('password was changed')
})

test('a viewer, not just an admin, can set their own password', async () => {
  const { deps } = await setup()
  await addUser(deps, 'vic', 'viewer')
  const c = await signedIn(deps, 'vic@example.com')
  expect((await c.put('/me/password', { password: NEW_PW })).status).toBe(200)
})

test('a signed-out request is refused', async () => {
  const { deps } = await setup()
  const res = await client(deps).put('/me/password', { password: NEW_PW })
  expect(res.status).toBe(401)
  expect((await res.json() as any).error.code).toBe('not_signed_in')
})

test('/me reports hasPassword and canSkipCurrent', async () => {
  const { deps, advance } = await setup()
  const fresh = await signedIn(deps)
  expect(await (await fresh.get('/me')).json()).toMatchObject({ hasPassword: false, canSkipCurrent: true })
  await withPassword(deps)
  expect(await (await fresh.get('/me')).json()).toMatchObject({ hasPassword: true, canSkipCurrent: true })
  advance(10 * 60 * 1000 + 1)
  expect(await (await fresh.get('/me')).json()).toMatchObject({ hasPassword: true, canSkipCurrent: false })
})
