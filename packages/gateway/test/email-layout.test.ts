import { expect, test } from 'vitest'
import { escapeHtml, renderEmail, type EmailBlock } from '../src/email/layout'

const BAD = '<script>alert(1)</script> & "quotes" \'ticks\''

test('escapeHtml replaces every HTML-meaningful character', () => {
  expect(escapeHtml(BAD)).toBe('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot; &#39;ticks&#39;')
})

const full = () => renderEmail({
  kicker: BAD,
  title: BAD,
  blocks: [
    { kind: 'paragraph', text: BAD },
    { kind: 'code', value: '1234-5678' },
    { kind: 'facts', rows: [{ label: 'Spend', value: '$12.00' }, { value: 'no label' }] },
    { kind: 'rows', title: 'Top apps', rows: [{ label: BAD, value: '$1.00' }] },
    { kind: 'rows', title: 'Empty section', rows: [] },
    { kind: 'button', label: 'Open OpenGateway', href: 'https://gw.example.com/admin?x=<y>' },
    { kind: 'link', label: 'Change this alert', href: 'https://gw.example.com/admin/alerts?rule=1&x=<y>' },
    { kind: 'warning', text: 'New calls are blocked.' },
    { kind: 'note', text: 'A small note.' },
  ],
  footer: { host: 'gw.example.com', recipient: BAD, reason: 'You are receiving this because of a test.' },
})

test('escapes the title, the kicker, a paragraph, a link href, and the recipient in the HTML', () => {
  const { html } = full()
  // Every raw occurrence of the dangerous string is escaped: none of it appears unescaped anywhere.
  expect(html).not.toContain(BAD)
  expect(html).not.toContain('<script>')
  // The escaped form shows up at least once for the title, the kicker, the paragraph, and the recipient.
  const escaped = escapeHtml(BAD)
  expect(html.split(escaped).length - 1).toBeGreaterThanOrEqual(4)
  // A link href is escaped before it goes into the href="" attribute.
  expect(html).toContain(escapeHtml('https://gw.example.com/admin?x=<y>'))
  expect(html).not.toContain('href="https://gw.example.com/admin?x=<y>"')
})

test('has no <script and no var(, and keeps the email-safe meta tags', () => {
  const { html } = full()
  expect(html).not.toContain('<script')
  expect(html).not.toContain('var(')
  expect(html).toContain('content="light only"')
  expect(html).toContain('supported-color-schemes')
})

test('the text twin carries every fact and every link, unescaped', () => {
  const { text } = full()
  expect(text).toContain(BAD) // plain text is never escaped
  expect(text).toContain('1234-5678')
  expect(text).toContain('Spend: $12.00')
  expect(text).toContain('no label')
  expect(text).toContain(`Top apps:`)
  expect(text).toContain(`- ${BAD}: $1.00`)
  expect(text).toContain('Empty section:')
  expect(text).toContain('- none')
  expect(text).toContain('Open OpenGateway: https://gw.example.com/admin?x=<y>')
  expect(text).toContain('Change this alert: https://gw.example.com/admin/alerts?rule=1&x=<y>')
  expect(text).toContain('New calls are blocked.')
  expect(text).toContain('A small note.')
  expect(text).toContain('OpenGateway · gw.example.com · sent to ' + BAD)
  expect(text).toContain('You are receiving this because of a test.')
  expect(text).not.toContain('var(')
})

test('the kicker is prefixed with OPENGATEWAY in both html and text', () => {
  const { html, text } = renderEmail({ kicker: 'INVITE', title: 't', blocks: [], footer: { host: null, recipient: 'a@example.com', reason: 'r' } })
  expect(text.split('\n\n')[0]).toBe('OPENGATEWAY · INVITE')
  expect(html).toContain('OPENGATEWAY &middot; INVITE')
})

test('a null host drops the dashboard host from the footer, in both twins', () => {
  const { html, text } = renderEmail({ kicker: 'K', title: 't', blocks: [], footer: { host: null, recipient: 'a@example.com', reason: 'r' } })
  expect(text).toContain('OpenGateway · sent to a@example.com')
  expect(text).not.toContain('OpenGateway · null')
  expect(html).toContain('OpenGateway · sent to a@example.com')
  expect(html).not.toContain('OpenGateway · null')
})

test('falls back to the title for the hidden preheader when none is given', () => {
  const { html } = renderEmail({ kicker: 'K', title: 'A clear title', blocks: [], footer: { host: null, recipient: 'a@example.com', reason: 'r' } })
  expect(html).toContain('display:none')
  expect(html).toContain('A clear title')
})

test('every block kind renders in the HTML without throwing, and each keeps its own styling cue', () => {
  const blocks: EmailBlock[] = [
    { kind: 'paragraph', text: 'p' }, { kind: 'code', value: 'c' }, { kind: 'button', label: 'b', href: 'https://x' },
    { kind: 'link', label: 'l', href: 'https://y' }, { kind: 'facts', rows: [{ label: 'f', value: '1' }] },
    { kind: 'rows', title: 't', rows: [{ label: 'r', value: '2' }] }, { kind: 'warning', text: 'w' }, { kind: 'note', text: 'n' },
  ]
  const { html } = renderEmail({ kicker: 'K', title: 'T', blocks, footer: { host: 'h', recipient: 'a@example.com', reason: 'r' } })
  expect(html).toContain('border:1px dashed') // code and facts boxes
  expect(html).toContain('#ba3c0a') // warning colour
  expect(html).toContain('text-decoration:underline') // secondary link
})
