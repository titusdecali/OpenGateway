// Keep the provisioning credential local. Never print it, an OTP or a provider response.
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { pathToFileURL } from 'node:url'

export const mailFile = '.env.agentmail.json'

export function terminal() {
  let hidden = false
  const output = new Writable({ write(data, _, done) { if (!hidden) process.stdout.write(data); done() } })
  const ui = createInterface({ input: process.stdin, output, historySize: 0, terminal: Boolean(process.stdin.isTTY) })
  return {
    close: () => ui.close(),
    async ask(question, secret = false) {
      if (secret) process.stdout.write(question)
      hidden = secret
      try { const value = await ui.question(secret ? '' : question); return secret ? value : value.trim() }
      finally { hidden = false; if (secret) process.stdout.write('\n') }
    },
  }
}

export async function provision(owner, ask, send = fetch, file = mailFile) {
  if (!/^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(owner) || owner.length > 200) throw new Error('Enter one owner email.')
  const pending = file + '.pending'
  const read = path => {
    let data
    try { data = JSON.parse(readFileSync(path, 'utf8')) } catch { throw new Error('Cannot read private mail configuration.') }
    if (data.GW_OWNER_EMAIL !== owner || !data.AGENTMAIL_API_KEY || !data.EMAIL_FROM ||
      Object.keys(data).length !== 3) throw new Error('Check the existing private mail configuration and owner address.')
    return data
  }
  if (existsSync(file)) return read(file).EMAIL_FROM
  async function post(path, body, key) {
    const res = await send('https://api.agentmail.to/v0/agent/' + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
      headers: { 'content-type': 'application/json', ...(key && { authorization: 'Bearer ' + key }) },
      body: JSON.stringify(body),
    })
    if (!res.ok) throw new Error(`AgentMail ${path} failed (HTTP ${res.status}). Check your inbox or account. See docs/email.md.`)
    try { return await res.json() } catch { throw new Error('Unexpected AgentMail response. Check your account before retrying.') }
  }
  if (!existsSync(pending)) {
    const ok = await ask(`New AgentMail account only. Existing users should stop and use docs/email.md. Share ${owner} with AgentMail to create a free sender and email a verification code? [y/N] `)
    if (!/^y(es)?$/i.test(ok)) return
    const username = 'opengateway-' + randomBytes(6).toString('hex')
    const result = await post('sign-up', { human_email: owner, username, source: 'opengateway' })
    if (!result.api_key || !result.inbox_id) throw new Error('Missing AgentMail credentials. Check the AgentMail console.')
    writeFileSync(pending, JSON.stringify({ GW_OWNER_EMAIL: owner, EMAIL_FROM: result.inbox_id, AGENTMAIL_API_KEY: result.api_key }, null, 2),
      { flag: 'wx', mode: 0o600 })
  }
  const settings = read(pending)
  const otp_code = await ask('Enter the six-digit AgentMail code privately here (hidden). ', true)
  if (!/^\d{6}$/.test(otp_code)) throw new Error('Expected six digits. Rerun to resume.')
  const verified = await post('verify', { otp_code }, settings.AGENTMAIL_API_KEY)
  if (verified.verified !== true) throw new Error('Verification incomplete. Check the AgentMail console.')
  renameSync(pending, file)
  return settings.EMAIL_FROM
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ui = terminal()
  try {
    const owner = (await ui.ask('Your OpenGateway admin email (use an inbox you control)? ')).toLowerCase()
    if (await provision(owner, ui.ask)) console.log(`Verified. Add the three settings in ${mailFile} to your host privately. See docs/email.md.`)
  } catch (e) { console.error(e.message); process.exitCode = 1 }
  finally { ui.close() }
}
