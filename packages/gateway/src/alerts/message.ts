import { escapeHtml, renderEmail, type EmailBlock, type FactRow } from '../email/layout'
import type { Metric, ScopeType, TimeWindow } from '../spend'

export { escapeHtml }

export interface AlertFacts {
  kind: 'breach' | 'recovery'
  /** A cap blocks new calls; a plain alert only tells. */
  ruleKind?: 'alert' | 'cap'
  ruleName: string
  /** The rule's id, for the link that opens the rule. */
  ruleId?: string
  metric: Metric
  window: TimeWindow
  value: number
  threshold: number
  scopeType: ScopeType
  /** Null only for scope type 'all'. */
  scopeValue: string | null
  /** Start of the window, and the time of the check. Both are in the link. */
  windowStart: number
  now: number
  /** Recovery after a window change: value, tops, and times are those of the window that ended, and `now` is its end. */
  windowEnded?: boolean
  topNamespaces: { key: string; spend: number; calls: number }[]
  topActors: { key: string; spend: number; calls: number }[]
}

/**
 * Money for an email. Two decimals, except an amount under one cent, which is shown with enough
 * decimals to see it. One AI call often costs a fraction of a cent, and "$0.00" would read as nothing.
 */
export function money(n: number): string {
  if (n === 0 || Math.abs(n) >= 0.01) return `$${n.toFixed(2)}`
  // Two significant digits, at most 8 decimals, no trailing zeros.
  return `$${Number(n.toPrecision(2)).toFixed(8).replace(/0+$/, '')}`
}
const amount = (metric: Metric, n: number) => (metric === 'spend' ? money(n) : `${Math.round(n)} ${Math.round(n) === 1 ? 'call' : 'calls'}`)

export const scopeText = (type: ScopeType, value: string | null) => (type === 'all' || value === null ? 'all usage' : `${type} ${value}`)

/**
 * scopeText's words, as a person reads them: "app" for a namespace, "caller" for an actor. Other
 * scope types, and "all usage", read the same. The stored event scope keeps scopeText's own words,
 * since the dashboard parses it back into a type and a value.
 */
const SCOPE_WORD: Record<string, string> = { namespace: 'app', actor: 'caller' }
export function forReading(scope: string): string {
  const i = scope.indexOf(' ')
  if (i <= 0) return scope
  const word = scope.slice(0, i)
  return `${SCOPE_WORD[word] ?? word} ${scope.slice(i + 1)}`
}

/** The Logs link for one scope and window. No scope filter when `scopeValue` is null (every scope, a digest). */
function logsLink(publicUrl: string | null, p: { scopeType: ScopeType; scopeValue: string | null; windowStart: number; now: number; kind: 'breach' | 'recovery' }): string | null {
  if (!publicUrl) return null
  let base = publicUrl
  while (base.endsWith('/')) base = base.slice(0, -1)
  const scope = p.scopeType === 'all' || p.scopeValue === null ? '' : `&${p.scopeType}=${encodeURIComponent(p.scopeValue)}`
  // A breach link has no end, so it also lists the calls that were blocked after the check.
  const to = p.kind === 'recovery' ? `&to=${p.now}` : ''
  return `${base}/admin/logs?from=${p.windowStart}${to}${scope}`
}

function link(a: AlertFacts, publicUrl: string | null): string | null {
  return logsLink(publicUrl, { scopeType: a.scopeType, scopeValue: a.scopeValue, windowStart: a.windowStart, now: a.now, kind: a.kind })
}

/** The "Change this alert" / "Change this spending limit" link every alert-type email ends on. */
function changeLink(publicUrl: string | null, ruleId: string | undefined, ruleKind: 'alert' | 'cap' | undefined): { text: string; url: string } | null {
  if (!publicUrl || !ruleId) return null
  let base = publicUrl
  while (base.endsWith('/')) base = base.slice(0, -1)
  return { text: `Change this ${ruleKind === 'cap' ? 'spending limit' : 'alert'}`, url: `${base}/admin/alerts?rule=${encodeURIComponent(ruleId)}` }
}

function capNote(scope: string, window: TimeWindow): string {
  if (scope === 'all usage') return `New calls through the gateway are blocked until this ${window} ends (UTC), or until an admin raises the spending limit.`
  return `New calls from ${scope} are blocked until this ${window} ends (UTC), or until an admin raises the spending limit.`
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** "Tue 2026-12-13 14:00 UTC": the day name first, so a reader does not have to work out their own offset to place it. */
export function utc(ms: number): string {
  const d = new Date(ms)
  return `${DAY_NAMES[d.getUTCDay()]!} ${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

/** A short line for the footer: the one address, or the first plus a count, when a rule lists several. */
function recipientLabel(to: string[]): string {
  if (to.length === 0) return 'the recipients of this alert rule'
  if (to.length === 1) return to[0]!
  return `${to[0]} and ${to.length - 1} more`
}

export function alertEmail(a: AlertFacts, publicUrl: string | null, to: string[] = []): { subject: string; text: string; html: string } {
  const scope = forReading(scopeText(a.scopeType, a.scopeValue))
  const subject = a.kind === 'breach'
    ? `[OpenGateway] ${a.ruleName}: ${scope} passed ${amount(a.metric, a.threshold)} per ${a.window}`
    : `[OpenGateway] Cleared: ${a.ruleName} (${scope})`
  // The exact figures live in the facts box below, once. The headline says only what happened, so the
  // two never print the same number twice.
  const headline = a.windowEnded
    ? `Rule "${a.ruleName}" has cleared: the ${a.window} for ${scope} ended.`
    : a.kind === 'breach'
      ? `Rule "${a.ruleName}" passed its limit for ${scope} this ${a.window}.`
      : `Rule "${a.ruleName}" has cleared for ${scope}.`
  const callsText = (n: number) => `${n} ${n === 1 ? 'call' : 'calls'}`
  // A calls rule shows no money, so its text has no '$'.
  const rowValue = (r: { spend: number; calls: number }) => (a.metric === 'spend' ? `${money(r.spend)}, ${callsText(r.calls)}` : callsText(r.calls))
  const sections = [
    { title: 'Top apps', rows: a.topNamespaces },
    { title: 'Top callers', rows: a.topActors },
  ]
  const url = link(a, publicUrl)
  const blockedNote = a.kind === 'breach' && a.ruleKind === 'cap' ? capNote(scope, a.window) : null
  const since = a.windowEnded ? utc(a.windowStart) + ' to ' + utc(a.now) : utc(a.windowStart)
  const windowText = a.windowEnded
    ? `Counted from ${since}.`
    : `Counted since ${since}.`

  const toChange = changeLink(publicUrl, a.ruleId, a.ruleKind)

  const blocks: EmailBlock[] = [{ kind: 'paragraph', text: headline }]
  if (blockedNote) blocks.push({ kind: 'warning', text: blockedNote })
  blocks.push({ kind: 'paragraph', text: windowText })
  blocks.push({ kind: 'facts', rows: [
    { label: a.metric === 'spend' ? 'Spend' : 'Calls', value: amount(a.metric, a.value) },
    { label: 'Limit', value: amount(a.metric, a.threshold) },
  ] })
  for (const s of sections) blocks.push({ kind: 'rows', title: s.title, rows: s.rows.map((r) => ({ label: r.key, value: rowValue(r) })) })
  if (url) blocks.push({ kind: 'button', label: 'Open in the dashboard', href: url })
  if (toChange) blocks.push({ kind: 'link', label: toChange.text, href: toChange.url })

  const { html, text } = renderEmail({
    kicker: a.kind === 'breach' ? 'ALERT' : 'CLEARED',
    title: a.kind === 'breach' ? `${a.ruleName} passed its limit` : `${a.ruleName} cleared`,
    blocks,
    footer: {
      host: publicUrl ? new URL(publicUrl).host : null, recipient: recipientLabel(to),
      reason: 'You are receiving this because you are a listed recipient for this OpenGateway alert rule.',
    },
  })
  return { subject, text, html }
}

/** The most scope values one summary email lists. A longer list is cut and ends with "and <M> more". */
export const SUMMARY_MAX_LINES = 50

export interface SummaryFacts {
  kind: 'breach' | 'recovery'
  ruleName: string
  ruleId?: string
  ruleKind?: 'alert' | 'cap'
  scopeType: ScopeType
  metric: Metric
  window: TimeWindow
  threshold: number
  /** The window one of the listed items was checked in, for the "Open in the dashboard" link. */
  windowStart: number
  now: number
  /** One entry per scope value: its text (like "actor bot-a") and its number. */
  items: { scope: string; value: number }[]
}

/** One email for the scope values of a '*' rule that were over the per-run email limit. */
export function summaryEmail(f: SummaryFacts, publicUrl: string | null = null, to: string[] = []): { subject: string; text: string; html: string } {
  const n = f.items.length
  const subject = f.kind === 'breach'
    ? `[OpenGateway] ${f.ruleName}: ${n} more passed the limit`
    : `[OpenGateway] Cleared: ${f.ruleName}: ${n} more cleared`
  // The limit and each value are the rows table below, so the headline does not repeat them.
  const headline = f.kind === 'breach'
    ? `Rule "${f.ruleName}": ${n} more ${n === 1 ? 'app or caller' : 'apps or callers'} passed the limit. They are listed here instead of one email each.`
    : `Rule "${f.ruleName}": ${n} more ${n === 1 ? 'app or caller' : 'apps or callers'} cleared. They are listed here instead of one email each.`
  const items = f.items.slice(0, SUMMARY_MAX_LINES).map((i) => ({ label: forReading(i.scope), value: amount(f.metric, i.value) }))
  const more = n > SUMMARY_MAX_LINES ? `and ${n - SUMMARY_MAX_LINES} more` : null
  // No single scope value covers a digest of many, so the dashboard link has no scope filter.
  const url = logsLink(publicUrl, { scopeType: f.scopeType, scopeValue: null, windowStart: f.windowStart, now: f.now, kind: f.kind })
  const toChange = changeLink(publicUrl, f.ruleId, f.ruleKind)

  const blocks: EmailBlock[] = [
    { kind: 'paragraph', text: headline },
    { kind: 'facts', rows: [{ label: 'Limit', value: amount(f.metric, f.threshold) }] },
    { kind: 'rows', title: 'Values', rows: items },
  ]
  if (more) blocks.push({ kind: 'note', text: more })
  if (url) blocks.push({ kind: 'button', label: 'Open in the dashboard', href: url })
  if (toChange) blocks.push({ kind: 'link', label: toChange.text, href: toChange.url })

  const { html, text } = renderEmail({
    kicker: f.kind === 'breach' ? 'ALERT' : 'CLEARED',
    title: f.kind === 'breach' ? `${n} more passed the limit` : `${n} more cleared`,
    blocks,
    footer: {
      host: publicUrl ? new URL(publicUrl).host : null, recipient: recipientLabel(to),
      reason: 'You are receiving this because you are a listed recipient for this OpenGateway alert rule.',
    },
  })
  return { subject, text, html }
}
