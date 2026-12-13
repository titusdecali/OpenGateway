import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { inviteEmail } from '../src/admin/routes-access'
import { signinCodeEmail } from '../src/admin/signin'
import { testEmail } from '../src/admin/routes-site'
import { alertEmail, summaryEmail, type AlertFacts } from '../src/alerts/message'
import { renderEmail } from '../src/email/layout'

// Writes every email the gateway sends, with realistic sample data, as HTML to this folder, then
// screenshots each at a desktop and a phone width so a person can look at the actual rendering
// instead of reading markup. Run with: pnpm exec tsx scripts/email-preview.ts

const OUT_DIR = '/Users/lotus/Documents/github/WORKING_DOCS/flow-audit-2026-12-13/email-preview'
const HOST = 'gateway.example.com'
const PUBLIC_URL = `https://${HOST}`

const baseFacts: AlertFacts = {
  kind: 'breach', ruleKind: 'alert', ruleName: 'Daily spend', ruleId: 'rule_daily',
  metric: 'spend', window: 'day', value: 128.42, threshold: 100,
  scopeType: 'all', scopeValue: null,
  windowStart: Date.UTC(2026, 11, 13, 0, 0, 0), now: Date.UTC(2026, 11, 13, 14, 0, 0),
  topNamespaces: [
    { key: 'billing.invoices', spend: 42.10, calls: 820 },
    { key: 'sales.outreach', spend: 31.55, calls: 410 },
    { key: 'support.chat', spend: 18.20, calls: 290 },
  ],
  topActors: [
    { key: 'bot-outreach', spend: 38.90, calls: 310 },
    { key: 'bot-support', spend: 22.40, calls: 180 },
  ],
}
const recipients = ['ada@example.com', 'bea@example.com']

const unusualSpendPreview = () => {
  // Mirrors alerts/unusual.ts's buildEmail: that one reads its top lists from the database, so the
  // preview fills in the same shape with sample numbers instead of running a real query.
  const host = HOST
  const base = PUBLIC_URL
  return {
    subject: '[AI Gateway] Unusual spend: namespace billing.invoices',
    ...renderEmail({
      kicker: 'UNUSUAL SPEND', title: 'Unusual spend: namespace billing.invoices',
      blocks: [
        { kind: 'paragraph', text: 'Spend for namespace billing.invoices was $84.20 in the hour 2026-12-13T13:00:00.000Z to 2026-12-13T14:00:00.000Z (UTC). The usual for this hour of the week is $12.40. The limit used is $38.00.' },
        { kind: 'facts', rows: [{ label: 'Spend', value: '$84.20' }, { label: 'Usual', value: '$12.40' }, { label: 'Limit', value: '$38.00' }] },
        { kind: 'rows', title: 'Top namespaces', rows: [{ label: 'billing.invoices', value: '$84.20, 640 calls' }] },
        { kind: 'rows', title: 'Top actors', rows: [{ label: 'bot-invoices', value: '$71.10, 520 calls' }, { label: 'bot-reminders', value: '$13.10, 120 calls' }] },
        { kind: 'button', label: 'Open in the dashboard', href: `${base}/admin/logs?from=1765630800000&to=1765634400000&namespace=billing.invoices` },
        { kind: 'link', label: 'Change this alert', href: `${base}/admin/alerts?tab=unusual` },
      ],
      footer: { host, recipient: recipients[0]!, reason: 'You are receiving this because an app or caller spent much more than its usual amount.' },
    }),
  }
}

const emails: Record<string, { subject: string; html: string; text: string }> = {
  'signin': signinCodeEmail('K7QX-9N2H', 10, 'ada@example.com', HOST),
  'invite': inviteEmail('Ada Lovelace', 'engineer', 'bea@example.com', `${PUBLIC_URL}/admin`),
  'test-email': testEmail('ada@example.com', HOST),
  'alert-breach': alertEmail(baseFacts, PUBLIC_URL, recipients),
  'alert-cap-breach': alertEmail({ ...baseFacts, ruleKind: 'cap', ruleName: 'Monthly cap', window: 'month', threshold: 500, value: 512.30, ruleId: 'rule_cap' }, PUBLIC_URL, recipients),
  'alert-cleared': alertEmail({ ...baseFacts, kind: 'recovery', windowEnded: true, value: 64.10 }, PUBLIC_URL, recipients),
  'alert-summary': summaryEmail({
    kind: 'breach', ruleName: 'Per-caller cap', metric: 'spend', window: 'day', threshold: 20,
    items: Array.from({ length: 12 }, (_, i) => ({ scope: `actor bot-${String(i).padStart(2, '0')}`, value: 20 + i })),
  }, PUBLIC_URL, ['ada@example.com']),
  'unusual-spend': unusualSpendPreview(),
}

mkdirSync(OUT_DIR, { recursive: true })
for (const [name, msg] of Object.entries(emails)) {
  writeFileSync(`${OUT_DIR}/${name}.html`, msg.html)
  console.log(`wrote ${name}.html (subject: ${msg.subject})`)
}

const browser = await chromium.launch()
try {
  for (const name of Object.keys(emails)) {
    for (const width of [600, 360]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } })
      await page.goto(`file://${OUT_DIR}/${name}.html`)
      await page.screenshot({ path: `${OUT_DIR}/${name}-${width}.png`, fullPage: true })
      await page.close()
      console.log(`wrote ${name}-${width}.png`)
    }
  }
} finally {
  await browser.close()
}
