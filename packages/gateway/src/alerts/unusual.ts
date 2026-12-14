import type { Db } from '../db/types'
import type { EmailBlock } from '../email/layout'
import { renderEmail } from '../email/layout'
import { EmailError } from '../email/types'
import type { Deps } from '../pipeline'
import { getSetting } from '../settings'
import { firstTimes, measureEach, topBy, windowStart, type Scope } from '../spend'
import { claim, type NewState } from './evaluate'
import { forReading, money, scopeText, utc } from './message'

type UnusualDeps = Pick<Deps, 'db' | 'now' | 'email' | 'publicUrl'>
type Kind = 'namespace' | 'actor'

const HOUR_MS = 3_600_000
const WEEK_MS = 7 * 24 * HOUR_MS
/** This compares one hour with the same hour of the week over the last 4 weeks. */
const HISTORY_WEEKS = 4
/** A mean and a spread from one value mean nothing, so at least two weeks are needed. */
const MIN_HISTORY_VALUES = 2
// The email names the biggest namespaces and actors behind the number. Five fit in a phone screen.
const TOP_COUNT = 5

function stats(history: number[]): { mean: number; sd: number } {
  const mean = history.reduce((a, b) => a + b, 0) / history.length
  const variance = history.reduce((a, b) => a + (b - mean) ** 2, 0) / history.length
  return { mean, sd: Math.sqrt(variance) }
}

/** The spend above which an hour is unusual, before the floor is applied. */
const limitOf = (history: number[], multiplier: number) => {
  const { mean, sd } = stats(history)
  return mean + multiplier * sd
}

/** True when `current` is above mean + multiplier * population sd of `history`, and above the floor. */
export function isUnusual(current: number, history: number[], multiplier: number, floorUsd: number): boolean {
  if (history.length === 0) return false
  return current > limitOf(history, multiplier) && current > floorUsd
}

/**
 * Checks the last complete UTC hour for each namespace and each actor against the same hour of the week
 * over the earlier weeks. Safe to run twice at the same time: the state row is a conditional write, and
 * only the run that wins it sends the email.
 */
export async function evaluateUnusual(deps: UnusualDeps, from: string | null): Promise<{ alerts: number; emails: number }> {
  const result = { alerts: 0, emails: 0 }
  const { db } = deps
  const cfg = await getSetting(db, 'alerts.unusual')
  if (!cfg.enabled) return result
  const now = deps.now()
  const hourEnd = windowStart(now, 'hour')
  const hourStart = hourEnd - HOUR_MS

  for (const kind of ['namespace', 'actor'] as const) {
    const current = await measureEach(db, kind, 'spend', hourStart, hourEnd)
    const candidates = [...current].filter(([, v]) => v > cfg.floorUsd).sort((a, b) => (a[0] < b[0] ? -1 : 1))
    if (candidates.length === 0) continue
    // History is judged per key. A history hour counts for a key when it starts at or after the hour of the
    // key's first row. A new key has no weeks of its own yet, so it is skipped until it has MIN_HISTORY_VALUES.
    const first = await firstTimes(db, kind, candidates.map(([k]) => k))
    const weeksOf = new Map<string, number[]>()
    const needed = new Set<number>()
    for (const [key] of candidates) {
      const t = first.get(key)
      if (t === undefined) continue
      const covered = Math.floor(t / HOUR_MS) * HOUR_MS
      const weeks: number[] = []
      for (let k = 1; k <= HISTORY_WEEKS; k++) if (hourStart - k * WEEK_MS >= covered) weeks.push(k)
      if (weeks.length < MIN_HISTORY_VALUES) continue
      weeksOf.set(key, weeks)
      for (const k of weeks) needed.add(k)
    }
    // One grouped query per history hour that some key needs, not one per key.
    const past = new Map<number, Map<string, number>>()
    for (const k of [...needed].sort((a, b) => a - b)) past.set(k, await measureEach(db, kind, 'spend', hourStart - k * WEEK_MS, hourEnd - k * WEEK_MS))
    for (const [key, value] of candidates) {
      const weeks = weeksOf.get(key)
      if (!weeks) continue
      // A week with no rows for this key counts as $0, because the key's history covers that week.
      const history = weeks.map((k) => past.get(k)!.get(key) ?? 0)
      if (!isUnusual(value, history, cfg.multiplier, cfg.floorUsd)) continue
      await raise(deps, from, { kind, key, value, history, multiplier: cfg.multiplier, hourStart, hourEnd }, result)
    }
  }
  return result
}

interface Found { kind: Kind; key: string; value: number; history: number[]; multiplier: number; hourStart: number; hourEnd: number }

async function raise(deps: UnusualDeps, from: string | null, f: Found, result: { alerts: number; emails: number }): Promise<void> {
  const { db } = deps
  const now = deps.now()
  const stateKey = `unusual|${f.kind}|${f.key}`
  const old = await db.selectFrom('alert_state').selectAll().where('state_key', '=', stateKey).executeTakeFirst()
  if (old && old.window_start === f.hourStart) return
  const next: NewState = { breached: 1, window_start: f.hourStart, last_email_at: now, last_value: f.value }
  if (!(await claim(db, stateKey, old, next))) return
  result.alerts++

  const limit = limitOf(f.history, f.multiplier)
  const to = await recipientsOf(db, f)
  let error: string | null = to.length === 0 ? 'no recipients' : !deps.email || !from ? 'email is not set up' : null
  let emailed = false
  if (!error && deps.email && from) {
    const msg = await buildEmail(deps, f, limit, to)
    try {
      await deps.email.send({ from, to, ...msg })
      emailed = true
      result.emails++
    } catch (e) {
      // Only the EmailError text is stored. Other errors may carry a URL or credential.
      error = e instanceof EmailError ? e.message : 'send failed'
    }
  }
  await db.insertInto('alert_events').values({
    id: crypto.randomUUID(), time: now, state_key: stateKey, rule_id: null, kind: 'unusual', scope: scopeText(f.kind, f.key),
    value: f.value, threshold: limit, emailed: emailed ? 1 : 0, email_error: emailed ? null : error,
  }).execute()
}

/** Every admin, plus the owner when the key is an agent actor. */
async function recipientsOf(db: Db, f: Found): Promise<string[]> {
  const admins = await db.selectFrom('users').select('email').where('role', '=', 'admin').where('disabled_at', 'is', null).orderBy('email').execute()
  const out = admins.map((a) => a.email)
  if (f.kind === 'actor') {
    const row = await db.selectFrom('call_logs').select(['actor_type', 'owner_id'])
      .where('actor_id', '=', f.key).where('time', '>=', f.hourStart).where('time', '<', f.hourEnd).limit(1).executeTakeFirst()
    if (row?.actor_type === 'agent' && row.owner_id) {
      const owner = await db.selectFrom('users').select('email').where('id', '=', row.owner_id).where('disabled_at', 'is', null).executeTakeFirst()
      if (owner) out.push(owner.email)
    }
  }
  const seen = new Set<string>()
  return out.filter((a) => { const k = a.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true })
}

async function buildEmail(deps: UnusualDeps, f: Found, limit: number, to: string[]): Promise<{ subject: string; text: string; html: string }> {
  const scope: Scope = f.kind === 'namespace' ? { type: 'namespace', value: f.key, exact: true } : { type: 'actor', value: f.key }
  const [namespaces, actors] = await Promise.all([
    topBy(deps.db, scope, 'namespace', f.hourStart, f.hourEnd, TOP_COUNT),
    topBy(deps.db, scope, 'actor_id', f.hourStart, f.hourEnd, TOP_COUNT),
  ])
  // "app"/"caller", the same words every other alert email uses, not the raw "namespace"/"actor".
  const label = forReading(scopeText(f.kind, f.key))
  const hour = `${utc(f.hourStart)} to ${utc(f.hourEnd)}`
  const mean = stats(f.history).mean
  // The figures live in the facts box below, once, so the headline only says what happened.
  const headline = `Spend for ${label} was unusual in the hour ${hour}.`
  const rowValue = (r: { spend: number; calls: number }) => `${money(r.spend)}, ${r.calls} ${r.calls === 1 ? 'call' : 'calls'}`
  const sections = [{ title: 'Top apps', rows: namespaces }, { title: 'Top callers', rows: actors }]
  let base: string | null = deps.publicUrl
  while (base && base.endsWith('/')) base = base.slice(0, -1)
  const url = base ? `${base}/admin/logs?from=${f.hourStart}&to=${f.hourEnd}&${f.kind}=${encodeURIComponent(f.key)}` : null

  const blocks: EmailBlock[] = [
    { kind: 'paragraph', text: headline },
    { kind: 'facts', rows: [
      { label: 'Spend', value: money(f.value) },
      { label: 'Usual', value: money(mean) },
      { label: 'Limit', value: money(limit) },
    ] },
  ]
  for (const s of sections) blocks.push({ kind: 'rows', title: s.title, rows: s.rows.map((r) => ({ label: r.key, value: rowValue(r) })) })
  if (url) blocks.push({ kind: 'button', label: 'Open in the dashboard', href: url })
  if (base) blocks.push({ kind: 'link', label: 'Change this alert', href: `${base}/admin/alerts?tab=unusual` })

  const { html, text } = renderEmail({
    kicker: 'UNUSUAL SPEND', title: `Unusual spend: ${label}`,
    blocks,
    footer: {
      host: base ? new URL(base).host : null,
      recipient: to.length === 1 ? to[0]! : to.length > 1 ? `${to[0]} and ${to.length - 1} more` : 'the admins of this OpenGateway',
      reason: 'You are receiving this because an app or caller spent much more than its usual amount.',
    },
  })
  return { subject: `[OpenGateway] Unusual spend: ${label}`, text, html }
}
