import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, saveWorkerSecrets } from './setup-cloudflare.mjs'

function simulate(answers, enabled = true) {
  const calls = []
  let verified = enabled
  let saved
  const ask = async (_, secret) => secret ? 'test admin password' : answers.shift() ?? ''
  function run(...args) {
    const command = args.join(' ')
    calls.push(command)
    if (command === 'email sending list') return enabled ? '│ example.org │ notify.example.org │ yes │ ok │' : ''
    if (command === 'email routing addresses list') return verified ? '│ id │ admin@example.org │ 2026-10-10 │ time │' : ''
    if (command.startsWith('email routing addresses create')) verified = true
    if (command.startsWith('d1 create')) return 'database_id = "12345678-1234-1234-1234-123456789012"'
    return ''
  }
  return setup(ask, run, c => { saved = c }).then(() => ({ calls, saved }))
}
test('reuse enabled domain and verified destination without DNS changes or automatic deploy', async () => {
  const { calls, saved } = await simulate(['admin@example.org', '2', '', 'y', 'n'])
  assert.equal(calls.length, 3)
  assert.equal(saved.vars.EMAIL_FROM, 'OpenGateway <noreply@notify.example.org>')
  assert.equal(saved.vars.GW_OWNER_EMAIL, 'admin@example.org')
  assert.equal(saved.d1_databases[0].database_id, '12345678-1234-1234-1234-123456789012')
  assert.deepEqual(saved.send_email, [{ name: 'EMAIL' }])
})
test('new domain and destination require confirmation before provisioning', async () => {
  const { calls, saved } = await simulate(['admin@example.org', '2', 'notify.example.org', '', 'y'], false)
  assert.deepEqual(calls, ['email sending list'])
  assert.equal(saved, undefined)
  const approved = await simulate(['admin@example.org', '2', 'notify.example.org', 'y', 'y', '', 'y', 'y'], false)
  assert.equal(approved.calls[1], 'email sending enable notify.example.org')
  assert.equal(approved.calls[3], 'email routing addresses create admin@example.org')
  assert.equal(approved.calls.at(-1), 'deploy --config .wrangler/opengateway.json --secrets-file .env.opengateway-worker.json')
})
test('reject invalid addresses and option-like inputs', async () => {
  await assert.rejects(simulate(['a@b.com,c@d.com']))
  await assert.rejects(simulate(['admin@example.org', '2', '--help']))
})

import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { provision } from './setup-email.mjs'

test('default sender works without zone permissions and never stores the key in Wrangler config', async () => {
  const answers = ['admin@example.org', '', 'y', 'y']
  const commands = []
  await setup(async (_, secret) => secret ? 'test admin password' : answers.shift(), (...args) => {
    commands.push(args)
    return 'database_id = "12345678-1234-1234-1234-123456789012"'
  }, config => {
    assert.deepEqual(config.vars, { GW_REQUIRE_MASTER_KEY: '1' })
    assert.equal(config.send_email, undefined)
  }, async owner => { assert.equal(owner, 'admin@example.org'); return 'example@agentmail.to' })
  assert.deepEqual(commands.map(args => args[0]), ['d1', 'deploy'])
  assert.deepEqual(commands[1].slice(-2), ['--secrets-file', '.env.opengateway-worker.json'])
})

test('signup requires consent and resumes failed verification without rotating the API key', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'og-test-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const file = join(dir, 'mail.json')
  const owner = 'admin@example.org'
  const requests = []
  const send = async (url, init) => {
    requests.push(url)
    const body = JSON.parse(init.body)
    if (url.endsWith('/sign-up')) {
      assert.equal(body.human_email, owner)
      return Response.json({ inbox_id: 'example@agentmail.to', api_key: 'private-key' })
    }
    assert.equal(init.headers.authorization, 'Bearer private-key')
    return body.otp_code === '123456' ? Response.json({ verified: true }) : new Response('private-key', { status: 400 })
  }
  await provision(owner, async () => '', send, file)
  assert.equal(requests.length, 0)
  const bad = async (_, hidden) => hidden ? '111111' : 'y'
  await assert.rejects(provision(owner, bad, send, file), e => !e.message.includes('private-key') && e.message.includes('400'))
  const ask = async (_, hidden) => { assert.ok(hidden); return '123456' }
  await provision(owner, ask, send, file)
  assert.equal(await provision(owner, ask, send, file), 'example@agentmail.to')
  assert.equal(requests.length, 3)
  assert.equal(statSync(file).mode & 0o077, 0)
  assert.equal(readFileSync(file, 'utf8').includes('123456'), false)
  const target = join(dir, 'worker.json')
  saveWorkerSecrets(file, 'test-hash', target)
  const secrets = JSON.parse(readFileSync(target, 'utf8'))
  assert.equal(secrets.GW_OWNER_PASSWORD_HASH, 'test-hash')
  assert.equal(secrets.AGENTMAIL_API_KEY, 'private-key')
  assert.equal(Buffer.from(secrets.GW_MASTER_KEY, 'base64').length, 32)
  assert.equal(statSync(target).mode & 0o077, 0)
  assert.throws(() => saveWorkerSecrets(null, 'test-hash', target), { code: 'EEXIST' })
})

import { adminCredentials, saveAdmin } from './setup-admin.mjs'

test('admin credentials require private matching passwords and are only written once', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'og-admin-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const file = join(dir, 'admin.env')
  const password = '  test password  '
  const read = (...answers) => adminCredentials(async (_, secret) => {
    if (!secret) return 'OWNER@example.org'
    return answers.shift()
  })
  await assert.rejects(read('too short'), /10–200/)
  await assert.rejects(read(password, password.trim()), /did not match/)
  const first = await read(password, password)
  const second = await read(password, password)
  assert.notEqual(first.GW_OWNER_PASSWORD_HASH, second.GW_OWNER_PASSWORD_HASH)
  assert.equal(first.GW_OWNER_EMAIL, 'owner@example.org')
  saveAdmin(first, file)
  assert.equal(statSync(file).mode & 0o077, 0)
  assert.equal(readFileSync(file, 'utf8').includes(password), false)
  assert.throws(() => saveAdmin(second, file), { code: 'EEXIST' })
})

test('skipping email needs no provider or DNS and keeps the password hash out of the config', async () => {
  const answers = ['owner@example.org', '3', 'y', 'n']
  const calls = []
  await setup(async (_, secret) => secret ? 'test admin password' : answers.shift(), (...args) => {
    calls.push(args[0])
    return 'database_id = "12345678-1234-1234-1234-123456789012"'
  }, (config, mail, hash) => {
    assert.equal(mail, null)
    assert.equal(config.vars.GW_OWNER_EMAIL, 'owner@example.org')
    assert.equal(config.send_email, undefined)
    assert.ok(hash)
    assert.equal(JSON.stringify(config).includes(hash), false)
  }, () => assert.fail('unexpected provider call'))
  assert.deepEqual(calls, ['d1'])
})

import { existingSetup } from './setup-cloudflare.mjs'

for (const [state, results, expected] of [
  ['deferred first deploy', [0], 'deferred first deployment'],
  ['no account', [1, 0], 'pnpm setup:admin'],
  ['account exists', [1, 1], 'Installer settings cannot reset passwords'],
]) {
  test('existing setup is read only for ' + state, async () => {
    const out = []
    const pending = [...results]
    const run = (...args) => {
      assert.deepEqual(args.slice(0, 6), ['d1', 'execute', 'DB', '--config', '.wrangler/opengateway.json', '--remote'])
      assert.match(args[7], /^SELECT EXISTS/)
      return JSON.stringify([{ success: true, results: [{ present: pending.shift() }] }])
    }
    assert.equal(await existingSetup(async () => 'y', run, file => !file.endsWith('-admin'), s => out.push(s)), true)
    assert.ok(out.join(' ').includes(expected))
    assert.equal(pending.length, 0)
    if (state === 'account exists') assert.doesNotMatch(out.join(' '), /secret bulk|--secrets-file/)
  })
}

test('declining checks or losing configuration never falls through to new provisioning', async () => {
  const skip = async () => 'n'
  assert.equal(await existingSetup(skip, assert.fail, () => true, () => {}), true)
  assert.equal(await existingSetup(skip, assert.fail, () => false), false)
  await assert.rejects(existingSetup(skip, assert.fail, file => file.startsWith('.env.')), /Restore/)
  await assert.rejects(existingSetup(async () => 'yes', () => '[{}]', () => true, () => {}), /Cannot verify/)
})
