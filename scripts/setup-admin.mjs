// Only for fresh databases. Never pass a password as a command-line argument or print the hash.
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { terminal } from './setup-email.mjs'

export const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

// Match admin/password.ts. Encode the record so shell and Compose interpolation cannot change it.
export function passwordHash(password) {
  if (password.length < 10 || password.length > 200 || !password.trim()) {
    throw new Error('Choose a password with 10–200 characters.')
  }
  const salt = randomBytes(16)
  const hash = pbkdf2Sync(password, salt, 100000, 32, 'sha256')
  return Buffer.from(['pbkdf2', 100000, salt.toString('base64'), hash.toString('base64')].join('$')).toString('base64url')
}

export async function adminCredentials(ask) {
  const email = (await ask('Your OpenGateway admin email (use an inbox you control)? ')).toLowerCase()
  if (!/^[a-z0-9_+][a-z0-9_.+-]*@/.test(email) || !domainPattern.test(email.slice(email.indexOf('@') + 1)) || email.length > 200) {
    throw new Error('Enter one valid administrator email.')
  }
  const password = await ask('Choose a unique OpenGateway password (10–200 characters, hidden). ', true)
  const hash = passwordHash(password)
  if (password !== await ask('Repeat your password (hidden). ', true)) throw new Error('Passwords did not match. Please try again.')
  return { GW_OWNER_EMAIL: email, GW_OWNER_PASSWORD_HASH: hash }
}

export function saveAdmin(settings, file = '.env.opengateway-admin') {
  const content = Object.entries(settings).map(([key, value]) => key + '=' + value).join('\n')
  writeFileSync(file, content + '\n', { flag: 'wx', mode: 0o600 })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ui = terminal()
  try {
    saveAdmin(await adminCredentials(ui.ask))
    console.log('Import both values from .env.opengateway-admin as private host settings before first start. Sign in at /admin. Existing accounts stay unchanged.')
  } catch (error) {
    console.error(error.code === 'EEXIST' ? '.env.opengateway-admin already exists. Keep it private. Use password recovery for an existing account.' : error.message)
    process.exitCode = 1
  } finally { ui.close() }
}
