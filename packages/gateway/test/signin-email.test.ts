import { afterEach, expect, test, vi } from 'vitest'
import { sendSigninCode, useSigninCode } from '../src/admin/signin'
import { EmailError } from '../src/email/index'
import { addUser, codeIn } from './admin-helpers'
import { makeDeps, seed } from './helpers'

afterEach(() => { vi.restoreAllMocks() })

const captureLogs = () => {
  const lines: string[] = []
  for (const m of ['log', 'error'] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')) })
  return lines
}

test('a rejected sign-in email never logs a code or leaves it usable', async () => {
  const { deps, settle } = await makeDeps()
  await seed(deps)
  await addUser(deps, 'bea', 'engineer')
  deps.emailFrom = 'gateway@example.com'
  let code = ''
  deps.email = { name: 'cloudflare', send: async ({ text }) => {
    code = codeIn(text)
    throw new EmailError('provider echoed ' + code)
  } }
  const lines = captureLogs()
  await sendSigninCode(deps, 'bea@example.com')
  await settle()
  expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/)
  expect(lines.join(' ')).not.toContain(code)
  expect(lines.join(' ')).toContain('sign-in email failed')
  expect(await useSigninCode(deps, 'bea@example.com', code)).toBeNull()
})

test('the sender is read once, so removing the email service mid-send still logs the send', async () => {
  const { deps, settle } = await makeDeps()
  await seed(deps)
  await addUser(deps, 'bea', 'engineer')
  deps.emailFrom = 'gateway@example.com'
  let finish!: () => void
  deps.email = { name: 'resend', send: () => new Promise<void>((ok) => { finish = ok }) }
  const lines = captureLogs()
  await sendSigninCode(deps, 'bea@example.com')
  // The whole sign-in runs in the background now, so wait until the send has started.
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  deps.email = null
  finish()
  await settle()
  expect(lines.at(-1)).toBe('OpenGateway sign-in code: emailed to bea@example.com through resend.')
})

test.each(['HTTP 403', 'network error'])('reports safe recovery delivery diagnostics for %s', async reason => {
  const { deps, settle } = await makeDeps()
  await seed(deps)
  await addUser(deps, 'bea', 'engineer')
  deps.emailFrom = 'gateway@example.com'
  deps.email = { name: 'agentmail', send: async () => { throw new EmailError(reason) } }
  const lines = captureLogs()
  await sendSigninCode(deps, 'bea@example.com')
  await settle()
  expect(lines.join(' ')).toContain(`agentmail (${reason})`)
  expect(lines.join(' ')).not.toContain('bea@example.com')
})
