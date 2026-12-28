// Takes screenshots of every dashboard screen, for design review and the README.
// Part 1 walks the first-run setup on an empty gateway, as a new owner would.
// Part 2 opens every page of a gateway that has 60 days of sample calls.
// Both use a local SQLite database and the dev fake provider. Nothing here touches a real provider.
//
//   pnpm --filter @ai-gateway/dashboard build
//   node scripts/screens.mjs [out-dir] [--only=setup|pages] [--light]      (default out-dir: ./screens)
//   Dark is the dashboard's default theme. --light takes the same screens in the light theme.

import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { webcrypto } from 'node:crypto'
import { checkReporting } from './check-reporting.mjs'
import { passwordHash } from './setup-admin.mjs'
import { chromium } from 'playwright'

const ROOT = resolve(import.meta.dirname, '..')
const GATEWAY = join(ROOT, 'packages/gateway')
const args = process.argv.slice(2)
const OUT = resolve(args.find((a) => !a.startsWith('--')) ?? join(ROOT, 'screens'))
const ONLY = args.find((a) => a.startsWith('--only='))?.slice(7) ?? 'all'
// 8787 is the default and is often taken on a dev machine. The fake provider gets its own port too,
// passed to both processes, because its default 8799 is also used by other local servers.
const PORT = 8794
const FAKE_PORT = '8793'
const BASE = `http://localhost:${PORT}`
const DESKTOP = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 844 }
const THEME = args.includes('--light') ? 'light' : 'dark'
const OWNER = { name: 'Mira Okafor', email: 'mira@example.com', password: 'kettle-window-harbor-42' }

const children = []
function start(args, env) {
  const child = spawn('pnpm', ['exec', 'tsx', ...args], { cwd: GATEWAY, env: { ...process.env, GW_FAKE_PROVIDER_PORT: FAKE_PORT, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  const out = { text: '' }
  child.stdout.on('data', (d) => { out.text += d })
  child.stderr.on('data', (d) => { out.text += d })
  children.push(child)
  return { child, out }
}
const run = (args, env) => new Promise((ok, fail) => {
  const { child, out } = start(args, env)
  child.on('exit', (code) => (code === 0 ? ok(out.text) : fail(new Error(out.text))))
})
async function waitFor(url, tries = 80) {
  for (let i = 0; i < tries; i++) {
    try { if ((await fetch(url)).ok) return } catch {}
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`Nothing answered at ${url}`)
}
const stop = (p) => new Promise((ok) => { p.child.on('exit', ok); p.child.kill() })
process.on('exit', () => { for (const c of children) c.kill() })

const masterKey = Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64')
const tmp = mkdtempSync(join(tmpdir(), 'gw-screens-'))
mkdirSync(OUT, { recursive: true })
const shots = []

await run(['-e', '0'], {}).catch(() => {})
start(['scripts/fake-provider.ts'], {})
await waitFor(`http://localhost:${FAKE_PORT}/v1/models`)
const browser = await chromium.launch()

/** Full-page screenshots at desktop and phone width, in the theme picked by --light. */
async function shoot(page, name, { phone = true } = {}) {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(OUT, `${name}-desktop.png`), fullPage: true })
  shots.push(`${name}-desktop.png`)
  if (phone) {
    await page.setViewportSize(PHONE)
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(OUT, `${name}-phone.png`), fullPage: true })
    shots.push(`${name}-phone.png`)
    await page.setViewportSize(DESKTOP)
  }
}
// Loopback-only SMTP sink for the local email configuration. Never forward mail.

const sink = createServer(socket => {
  socket.setEncoding('utf8')
  socket.write('220 localhost ready\r\n')
  let buffer = '', body = null
  socket.on('data', chunk => {
    buffer += chunk
    while (buffer.includes('\r\n')) {
      const line = buffer.slice(0, buffer.indexOf('\r\n'))
      buffer = buffer.slice(line.length + 2)
      if (body !== null) {
        if (line !== '.') { body += line; continue }
        body = null
      } else if (line === 'DATA') {
        body = ''
        socket.write('354 send message\r\n')
        continue
      } else if (line === 'QUIT') { socket.end('221 bye\r\n'); return }
      socket.write('250 OK\r\n')
    }
  })
})
await new Promise(resolve => sink.listen(0, '127.0.0.1', resolve))
sink.unref()
async function gateway(db) {
  const env = { GW_DEV_FAKE_PROVIDER: '1', DATABASE_URL: `sqlite:${join(tmp, db)}`, GW_MASTER_KEY: masterKey, PORT: String(PORT) }
  Object.assign(env, { PUBLIC_URL: BASE, AGENTMAIL_API_KEY: '', RESEND_API_KEY: '', POSTMARK_SERVER_TOKEN: '', SES_REGION: '',
    GW_OWNER_EMAIL: '', GW_OWNER_PASSWORD_HASH: '', GW_LOCAL_SETUP_KEY: '', SMTP_URL: '', EMAIL_FROM: '' }, db === 'setup.db'
    ? { GW_OWNER_EMAIL: OWNER.email, GW_OWNER_PASSWORD_HASH: passwordHash(OWNER.password), EMAIL_FROM: 'noreply@example.com', SMTP_URL: `smtp://127.0.0.1:${sink.address().port}` }
    : { GW_LOCAL_SETUP_KEY: webcrypto.randomUUID() })
  const gw = start(['src/server.ts'], env)
  await waitFor(`${BASE}/healthz`).catch((e) => { console.error(gw.out.text); throw e })
  return { gw, env }
}

// ---- Part 1: first-run setup, as a new owner sees it.
if (ONLY === 'all' || ONLY === 'setup') {
  const { gw } = await gateway('setup.db')
  const ctx = await browser.newContext({ viewport: DESKTOP, colorScheme: THEME })
  await ctx.addInitScript((t) => { localStorage.setItem('gw-theme', t) }, THEME)
  const page = await ctx.newPage()
  await page.goto(`${BASE}/`)
  await shoot(page, 'signin')
  await page.getByLabel('Email', { exact: true }).fill(OWNER.email)
  await page.getByLabel('Password', { exact: true }).fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('**/admin/overview')
  await shoot(page, 'empty')
  await page.getByRole('link', { name: 'Connect an app', exact: true }).click()
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'])
  const create = async app => {
    await page.getByLabel('App name').fill(app)
    const request = page.waitForResponse(r => r.url().endsWith('/report-keys') && r.request().method() === 'POST')
    await page.getByRole('button', { name: 'Create reporting key' }).click()
    const { key } = await (await request).json()
    if (!key || (await page.locator('body').innerText()).includes(key)) throw Error('Missing or exposed reporting key')
    await page.getByRole('button', { name: 'Copy setup prompt' }).click()
    const prompt = await page.evaluate(() => navigator.clipboard.readText())
    if (!prompt.includes(BASE) || !prompt.includes(app) || prompt.includes(key)) throw Error('Unsafe or incomplete prompt')
    await page.getByRole('button', { name: 'I saved the key' }).click()
    return key
  }
  const key = await create('support')
  const other = await create('editor')
  const rows = [
    ['chat.reply', 'openrouter', 'anthropic/claude-sonnet-4.5', 0.052],
    ['ticket.summary', 'zenmux', 'openai/gpt-4.1', 0.008],
    ['draft.review', 'google', 'gemini-2.5-pro', 0.024],
    ['chat.reply', 'openrouter', 'anthropic/claude-sonnet-4.5', 0.039],
    ['ticket.tags', 'openai', 'gpt-4.1-mini', 0.001],
  ]
  for (let i = 0; i < 150; i++) {
    const [feature, provider, model, cost] = rows[i % rows.length]
    const time = Date.now() - (i < 7 ? 1 + i * 3 : i * 270 + (i % 4) * 170) * 60000
    const send = () => fetch(BASE + '/v1/usage', {
      method: 'POST', headers: { authorization: 'Bearer ' + (provider === 'google' ? other : key), 'content-type': 'application/json' },
      body: JSON.stringify({ feature, provider, model, status: 'ok', input_tokens: 1840 + i * 13, cached_tokens: 420,
        output_tokens: 360 + i, latency_ms: 840 + i * 83, request_id: 'sample-call-' + i, time,
        ...(provider === 'google' ? { estimated_cost_usd: cost } : { cost_usd: cost }) }),
    })
    if ((await send()).status !== 201 || (!i && (await send()).status !== 200)) throw Error('Report failed')
  }
  await page.reload()
  await page.getByText('View calls').first().waitFor()
  // Capture all README images from this same run. These are synthetic reports,
  // never provider invoices. Fail if the sample data no longer matches the guide.
  const capture = async (name, fullPage = true) => {
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: join(OUT, name + '.jpg'), quality: 92, fullPage, animations: 'disabled' })
    shots.push(name + '.jpg')
  }
  const expectText = async (selector, values) => {
    const text = await page.locator(selector).innerText()
    for (const value of values) {
      if (!text.includes(value)) throw Error('README screenshot missing ' + value)
    }
  }
  await expectText('.apps', ['support.chat.reply', 'OpenRouter', 'editor.draft.review', 'Google', '$0.052', '$0.024'])
  await capture('apps')
  await shoot(page, 'apps')
  await page.goto(BASE + '/admin/logs')
  await page.locator('.provider .provider-icon:visible').first().waitFor()
  await page.locator('.provider:visible').filter({ hasText: 'ZenMux' }).first().waitFor()
  await expectText('.gw-table', ['support.chat.reply', 'OpenRouter', 'anthropic/claude-sonnet-4.5', 'support.ticket.summary', 'ZenMux', 'openai/gpt-4.1'])
  await capture('calls', false)
  await shoot(page, 'calls')
  await page.goto(BASE + '/admin/overview')
  await page.locator('.breakdown button.line').first().waitFor()
  await expectText('.headline', ['150', '$3.72', '$3.00', '$0.72'])
  await expectText('.breakdown', ['support.chat.reply', '$2.73', 'support.ticket.summary', '$0.24'])
  await capture('overview')
  await shoot(page, 'reporting')
  await page.locator('.breakdown button.line').first().click()
  const filtered = page.waitForResponse(r => r.url().includes('/api/logs?') && new URL(r.url()).searchParams.get('provider') === 'openrouter')
  await page.locator('.breakdown a').first().click()
  await page.waitForURL('**/admin/logs?**')
  const { rows: selected } = await (await filtered).json()
  if (!selected.length || selected.some(r => r.provider !== 'openrouter' || r.namespace !== 'support.chat.reply')) throw Error('Wrong report filters')
  const providers = page.locator('.gw-table .provider:visible')
  await providers.first().waitFor()
  if ((await providers.allTextContents()).some(label => !label.includes('OpenRouter'))) throw Error('Wrong provider in drill-down')
  await page.goto(BASE + '/admin/apps')
  await page.getByRole('button', { name: 'Revoke', exact: true }).first().click()
  await page.getByRole('button', { name: 'Confirm revoke' }).click()
  await page.getByText('View calls').nth(1).waitFor({ state: 'detached' })
  await checkReporting(page, BASE)
  await ctx.close()
  await stop(gw)
}

// ---- Part 2: every page, with 60 days of sample calls.
if (ONLY === 'all' || ONLY === 'pages') {
  const env = { GW_DEV_FAKE_PROVIDER: '1', DATABASE_URL: `sqlite:${join(tmp, 'demo.db')}`, GW_MASTER_KEY: masterKey }
  await run(['scripts/dev-seed.ts', '--demo'], env)
  const { gw } = await gateway('demo.db')
  const ctx = await browser.newContext({ viewport: DESKTOP, colorScheme: THEME })
  await ctx.addInitScript((t) => { localStorage.setItem('gw-theme', t) }, THEME)
  const page = await ctx.newPage()
  // Sign in with an email code. Email is not set up here, so the gateway prints the code to its log.
  await page.goto(`${BASE}/admin/signin`)
  await page.getByRole('button', { name: /Sign in with a server log code/ }).click()
  await page.getByLabel('Email').fill('dev@example.com')
  await page.getByRole('button', { name: 'Generate server log code' }).click()
  await page.waitForTimeout(800)
  const code = gw.out.text.match(/sign-in code for dev@example\.com: ([A-Z0-9-]+)/)?.[1]
  if (!code) throw new Error(`No sign-in code in the log:\n${gw.out.text}`)
  await page.getByLabel('Sign-in code').fill(code)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForTimeout(1500)

  const pages = [
    ['overview', '/admin/overview'], ['logs', '/admin/logs'],
    ['models-tiers', '/admin/models?tab=tiers'], ['models-catalog', '/admin/models?tab=catalog'],
    ['models-keys', '/admin/models?tab=keys'], ['access-tokens', '/admin/access?tab=tokens'],
    ['access-namespaces', '/admin/access?tab=namespaces'], ['access-people', '/admin/access?tab=people'],
    ['alerts', '/admin/alerts'], ['rules', '/admin/rules'], ['settings', '/admin/settings'],
  ]
  for (const [name, path] of pages) {
    await page.goto(`${BASE}${path}`)
    await shoot(page, `page-${name}`)
    if (name === 'overview') {
      const table = page.locator('.breakdown')
      await page.setViewportSize({ ...DESKTOP, height: 1030 })
      await page.screenshot({ path: join(OUT, 'demo-overview.jpg'), quality: 92 })
      await page.setViewportSize(DESKTOP)
      await table.locator('button.line').first().click()
      await table.locator('.detail').waitFor()
      await table.screenshot({ path: join(OUT, 'spend.jpg'), quality: 92 })
      await table.getByRole('link').first().click()
      await page.waitForURL('**/admin/logs?**')
      // Follow the expanded spend row so the guide shows the same feature in Calls.
      await page.locator('table tbody tr').first().click()
      await page.getByRole('dialog').waitFor()
      await page.waitForLoadState('networkidle')
      await page.screenshot({ path: join(OUT, 'call-detail.jpg'), quality: 92 })
    }
  }
  // "Your account": opened from the name at the foot of the sidebar.
  await page.goto(`${BASE}/admin/overview`)
  await page.waitForLoadState('networkidle')
  await page.locator('.account-trigger').click()
  await page.getByRole('heading', { name: 'Your account' }).waitFor()
  await page.waitForTimeout(300)
  await shoot(page, 'account-panel', { phone: false })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  // The New access key panel: the key map, an app or feature, and a new app made in place.
  await page.goto(`${BASE}/admin/access?tab=tokens`)
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'New access key' }).first().click()
  await page.getByRole('button', { name: 'An app or feature' }).click()
  await page.getByLabel('Name', { exact: true }).fill('support-chat')
  await page.getByRole('button', { name: '+ New app' }).click()
  await page.getByLabel('Short name for the new app').fill('support.voice')
  await page.getByRole('button', { name: 'Add app' }).click()
  await page.waitForTimeout(600)
  await shoot(page, 'page-access-new-key')
  // Settings: the email form filled in, and the Google sign-in steps open. Nothing is saved: that would call Resend.
  await page.goto(`${BASE}/admin/settings`)
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Key', { exact: true }).fill('re_example_key_0000')
  await page.getByLabel('From address').fill('alerts@example.com')
  await page.getByRole('button', { name: 'Set up' }).first().click()
  await page.waitForTimeout(300)
  await shoot(page, 'page-settings-forms')
  // One log row opened.
  await page.goto(`${BASE}/admin/logs`)
  await page.waitForLoadState('networkidle')
  await page.locator('table tbody tr').first().click()
  await page.waitForTimeout(800)
  await shoot(page, 'page-logs-detail', { phone: false })
  // The Ask drawer over the Overview, with an answer and its chart. Ask stays off, so the admin turns
  // it on with the question. Its model is the fake one (the demo's other provider keys are not real),
  // which answers with a plan, then a bar chart of the spend by app.
  await page.goto(`${BASE}/admin/overview`)
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => fetch('/admin/api/insights', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-gw-csrf': '1' }, body: JSON.stringify({ enabled: false, model: 'fake/echo' }) }))
  await page.keyboard.press('/')
  await page.getByRole('button', { name: 'What did we spend this week, by app?' }).click()
  await page.getByRole('button', { name: 'Turn on and ask' }).click()
  await page.locator('.ask-drawer figure').waitFor({ timeout: 15000 })
  await shoot(page, 'page-ask')
  // "Generate report" on the Overview writes its report into the same drawer, as the first answer.
  await page.getByRole('button', { name: 'New chat' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Generate report' }).click()
  await page.locator('.ask-drawer .turns .heading').first().waitFor({ timeout: 15000 })
  await shoot(page, 'page-ask-report')
  await ctx.close()
  await stop(gw)
}

await browser.close()
rmSync(tmp, { recursive: true, force: true })
console.log(`${shots.length} screenshots in ${OUT}`)
process.exit(0)
