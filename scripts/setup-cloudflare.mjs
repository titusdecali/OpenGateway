// Fresh installations only. Wrangler owns authentication. Keep deployment state out of Git.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { provision, mailFile, terminal } from './setup-email.mjs'
import { stripVTControlCharacters } from 'node:util'
import { pathToFileURL } from 'node:url'

const file = '.wrangler/opengateway.json'
const secretFile = '.env.opengateway-worker.json'

// The initial secret bundle is private and never regenerated on updates.
export function saveWorkerSecrets(mail, target = secretFile) {
  const values = { GW_MASTER_KEY: randomBytes(32).toString('base64') }
  if (mail) {
    const { AGENTMAIL_API_KEY, EMAIL_FROM, GW_OWNER_EMAIL } = JSON.parse(readFileSync(mail, 'utf8'))
    if (!AGENTMAIL_API_KEY || !EMAIL_FROM || !GW_OWNER_EMAIL) throw new Error('Missing verified email settings.')
    Object.assign(values, { AGENTMAIL_API_KEY, EMAIL_FROM, GW_OWNER_EMAIL })
  }
  writeFileSync(target, JSON.stringify(values, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
}
const uuid = /\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/i
const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/
const rows = output => stripVTControlCharacters(output).split('\n')
  .map(line => line.split('│').slice(1, -1).map(cell => cell.trim().toLowerCase()))

export function configFor(name, id, owner, domain) {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''))
  config.name = name
  config.main = '../' + config.main
  config.assets.directory = '../' + config.assets.directory
  config.d1_databases = [{ binding: 'DB', database_name: name, database_id: id }]
  if (!domain) {
    delete config.send_email
    config.vars = { GW_REQUIRE_MASTER_KEY: '1' }
    return config
  }
  config.vars = { GW_REQUIRE_MASTER_KEY: '1', GW_OWNER_EMAIL: owner, EMAIL_FROM: `OpenGateway <noreply@${domain}>` }
  config.send_email = [{ name: 'EMAIL' }]
  return config
}

export async function setup(ask, run, save, createMail = provision) {
  const confirm = async question => /^y(es)?$/i.test(await ask(question + ' [y/N] '))
  const owner = (await ask('Which email can the first administrator open? Confirm it with them before entering it. ')).toLowerCase()
  if (!/^[a-z0-9_+][a-z0-9_.+-]*@/.test(owner) || !domainPattern.test(owner.slice(owner.indexOf('@') + 1)) || owner.length > 200)
    throw new Error('Enter one valid owner email.')
  const choice = (await ask('Email sender [1] Free AgentMail without DNS, [2] Cloudflare with your own domain (default 1)? ')) || '1'
  if (!['1', '2'].includes(choice)) throw new Error('Choose 1 or 2.')
  let domain
  if (choice === '1') {
    if (!await createMail(owner, ask)) return
  } else {
    const domains = rows(run('email', 'sending', 'list')).filter(r => r[2] === 'yes' && domainPattern.test(r[1])).map(r => r[1])
    if (domains.length) console.log('Enabled senders', domains.join(', '))
    domain = (await ask(`Sending domain [${domains[0] || 'enter a subdomain like notify.example.org'}]? `)).toLowerCase() || domains[0]
    if (!domain || !domainPattern.test(domain)) throw new Error('Use a domain on Cloudflare or see docs/email.md for alternatives.')
    if (!domains.includes(domain)) {
      if (!await confirm(`Enable outbound mail and let Cloudflare add DNS records for ${domain}?`)) return
      run('email', 'sending', 'enable', domain)
    }
    const destination = () => rows(run('email', 'routing', 'addresses', 'list')).find(r => r[1] === owner)?.[2]
    const status = destination()
    if (!status || status === 'pending') {
      if (await confirm('Workers Free requires a verified recipient. Verify this inbox now?')) {
        if (!status) run('email', 'routing', 'addresses', 'create', owner)
        await ask('Click the Cloudflare verification link in the owner inbox, then press Enter. ')
        const verified = destination()
        if (!verified || verified === 'pending') throw new Error('Verification is still pending. Check Cloudflare destination addresses and retry.')
      } else if (!await confirm('Continue on a plan that allows unverified destinations?')) return
    }
  }
  const name = 'opengateway-' + randomBytes(5).toString('hex')
  if (!await confirm(`Create a new D1 database named ${name} in this account? The master key will be a separate Worker secret.`)) return
  configFor(name, '', owner, domain) // Validate the template before creating resources.
  const output = run('d1', 'create', name, '--update-config=false')
  const id = output.match(uuid)?.[0]
  if (!id) throw new Error(`Find ${name} in D1 and finish manually using docs/hosts/cloudflare.md. Do not create a second database.`)
  save(configFor(name, id, owner, domain), domain ? null : mailFile)
  console.log(`Back up ${secretFile} in a password manager. Keep it separate from database backups. Never share it.`)
  console.log(`To finish a deferred first deploy run pnpm exec wrangler deploy --config ${file} --secrets-file ${secretFile}`)
  console.log(`Keep a private backup of ${file}. After first deployment, update with pnpm deploy:cloudflare.`)
  if (await confirm(`Deploy new Worker ${name} using ${domain ? 'noreply@' + domain : 'AgentMail with private mail settings'}?`)) {
    run('deploy', '--config', file, '--secrets-file', secretFile)
    console.log(`Hand off to the person installing OpenGateway. Tell them to open /admin and use ${owner}. Only they should request and enter the OpenGateway code and create their password. If a code was requested already, check that email first. Stop automation here.`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ui = terminal()
  try {
    if (existsSync(secretFile)) throw new Error(`${secretFile} already exists. Preserve it and use the existing deployment instructions.`)
    if (existsSync(file)) throw new Error(`${file} already exists. Use pnpm deploy:cloudflare for updates.`)
    const run = (...args) => execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], {
      encoding: 'utf8', stdio: ['inherit', args[0] === 'deploy' || args[0] === 'whoami' ? 'inherit' : 'pipe', 'inherit'],
    })
    run('whoami')
    await setup(ui.ask, run, (config, mail) => {
      mkdirSync('.wrangler', { recursive: true })
      saveWorkerSecrets(mail)
      writeFileSync(file, JSON.stringify(config, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
    })
  } catch (error) {
    console.error(error.message, '\nFor login, account selection or manual setup see docs/hosts/cloudflare.md.')
    process.exitCode = 1
  } finally { ui.close() }
}
