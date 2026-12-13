// One place that turns an email's facts into styled, email-safe HTML and a matching plain-text
// twin, so every email the gateway sends looks like the dashboard (cream ground, black frame,
// mono kickers) without a template engine or a new dependency. Table layout and inline styles
// throughout: this has to render in Outlook, not just a browser.
//
// escapeHtml lives here, not in alerts/message.ts, because alertEmail/summaryEmail call
// renderEmail: keeping escapeHtml the other way round would make the two files import each other.
// alerts/message.ts re-exports it, so its other callers see no change.

/** Replaces every character that has a meaning in HTML text or in a quoted attribute. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

const GROUND = '#f2ebdc' // page background behind the card
const SURFACE = '#fbf8f1' // card background
const INK = '#16130d' // card frame and dashed boxes
const TEXT = '#15130d'
const MUTED = '#5c5546'
const RULE = '#ddd2b8' // data-row dividers
const NEGATIVE = '#ba3c0a' // warning line text only, never a box fill
const BUTTON_BG = '#111111'
const BUTTON_TEXT = '#f2ebdc'
// Single-quoted font names, not double: every style below sits inside a double-quoted HTML
// attribute, and a literal " here would close that attribute early and drop every style after it
// (the bug that first made the button link render as a plain blue underlined link).
const FONT_SANS = "Geist, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
const FONT_MONO = "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
const CARD_WIDTH = 560

export interface FactRow { label?: string; value: string }
export interface DataRow { label: string; value: string }

export type EmailBlock =
  | { kind: 'paragraph'; text: string }
  /** The dashed box with one big mono value, for a sign-in code. */
  | { kind: 'code'; value: string }
  /** The one allowed primary button: solid black, cream mono label. */
  | { kind: 'button'; label: string; href: string }
  /** An underlined ink text link, for a secondary action like "Change this alert". */
  | { kind: 'link'; label: string; href: string }
  /** A dashed box of label/value mono lines, for an amount, a limit, or a key name. */
  | { kind: 'facts'; rows: FactRow[] }
  /** A titled two-column table (label left, mono figure right), for top apps or top callers. */
  | { kind: 'rows'; title: string; rows: DataRow[] }
  /** Plain text in the warning colour. Never a red box: only the one line that needs it. */
  | { kind: 'warning'; text: string }
  | { kind: 'note'; text: string }

export interface EmailParts {
  /** Names the email after "AI GATEWAY · ", e.g. "INVITE", "SIGN-IN CODE", "ALERT". */
  kicker: string
  title: string
  blocks: EmailBlock[]
  /** The hidden line most mail apps show next to the subject in the inbox list. Falls back to the title. */
  preheader?: string
  footer: {
    /** The dashboard's host with no protocol (from publicUrl), or null while it is not known yet. */
    host: string | null
    recipient: string
    /** One plain sentence: why this address got the email. */
    reason: string
  }
}

// Geist is not web-loaded, so most inboxes fall back to a system sans font there. In that fallback,
// a capital "AI" in running sans text reads as a lowercase "l" ("Al Gateway"). Wrapping just the "AI"
// in the mono font (whose capital I has a clear form) fixes it without touching the rest of the words.
const AI_GATEWAY_HTML = (mono: string) => `<span style="font-family:${mono}">AI</span> Gateway`
const esc = (s: string) => escapeHtml(s).replace(/\n/g, '<br>').replace(/AI Gateway/g, AI_GATEWAY_HTML(FONT_MONO))
const tr = (html: string) => `<tr><td>${html}</td></tr>`

function blockHtml(b: EmailBlock): string {
  switch (b.kind) {
    case 'paragraph':
      return tr(`<p style="margin:0 0 16px;font:15px/22px ${FONT_SANS};color:${TEXT};">${esc(b.text)}</p>`)
    case 'warning':
      return tr(`<p style="margin:0 0 16px;font:15px/22px ${FONT_SANS};color:${NEGATIVE};">${esc(b.text)}</p>`)
    case 'note':
      return tr(`<p style="margin:0 0 16px;font:13px/20px ${FONT_SANS};color:${MUTED};">${esc(b.text)}</p>`)
    case 'code':
      return tr(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border:1px dashed ${INK};"><tr><td align="center" style="padding:20px;font:28px/1 ${FONT_MONO};letter-spacing:0.1em;color:${TEXT};">${esc(b.value)}</td></tr></table>`)
    case 'facts':
      return tr(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border:1px dashed ${INK};"><tr><td style="padding:14px 16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${b.rows.map((r) => `<tr>${r.label ? `<td style="padding:3px 0;font:14px/22px ${FONT_MONO};color:${MUTED};">${esc(r.label)}</td>` : ''}<td align="${r.label ? 'right' : 'left'}" style="padding:3px 0;font:14px/22px ${FONT_MONO};color:${TEXT};">${esc(r.value)}</td></tr>`).join('')}</table></td></tr></table>`)
    case 'rows': {
      const last = b.rows.length - 1
      const body = b.rows.length
        ? b.rows.map((r, i) => `<tr><td style="padding:8px 0;font:14px/20px ${FONT_SANS};color:${TEXT};word-break:break-word;${i < last ? `border-bottom:1px solid ${RULE};` : ''}">${esc(r.label)}</td><td align="right" style="padding:8px 0 8px 12px;font:14px/20px ${FONT_MONO};color:${TEXT};white-space:nowrap;${i < last ? `border-bottom:1px solid ${RULE};` : ''}">${esc(r.value)}</td></tr>`).join('')
        : `<tr><td colspan="2" style="padding:8px 0;font:14px/20px ${FONT_SANS};color:${MUTED};">none</td></tr>`
      return tr(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;"><tr><td colspan="2" style="padding:0 0 6px;font:11px/16px ${FONT_MONO};letter-spacing:0.06em;color:${MUTED};text-transform:uppercase;">${esc(b.title)}</td></tr>${body}</table>`)
    }
    case 'button':
      return tr(`<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;"><tr><td bgcolor="${BUTTON_BG}" style="border-radius:2px;"><a href="${escapeHtml(b.href)}" target="_blank" style="display:inline-block;padding:13px 26px;font:13px/1 ${FONT_MONO};letter-spacing:0.08em;color:${BUTTON_TEXT};text-decoration:none;border-radius:2px;text-transform:uppercase;">${esc(b.label)}</a></td></tr></table>`)
    case 'link':
      return tr(`<p style="margin:0 0 20px;font:13px/20px ${FONT_SANS};"><a href="${escapeHtml(b.href)}" style="color:${TEXT};text-decoration:underline;">${esc(b.label)}</a></p>`)
  }
}

function blockText(b: EmailBlock): string {
  switch (b.kind) {
    case 'paragraph': case 'warning': case 'note': return b.text
    case 'code': return b.value
    case 'button': case 'link': return `${b.label}: ${b.href}`
    case 'facts': return b.rows.map((r) => (r.label ? `${r.label}: ${r.value}` : r.value)).join('\n')
    case 'rows': return [`${b.title}:`, ...(b.rows.length ? b.rows.map((r) => `- ${r.label}: ${r.value}`) : ['- none'])].join('\n')
  }
}

/** Renders one email to its styled HTML and a plain-text twin that carries every fact and link on its own. */
export function renderEmail(parts: EmailParts): { html: string; text: string } {
  const preheader = parts.preheader ?? parts.title
  const statusLine = parts.footer.host
    ? `AI Gateway · ${parts.footer.host} · sent to ${parts.footer.recipient}`
    : `AI Gateway · sent to ${parts.footer.recipient}`

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${escapeHtml(parts.title)}</title>
<style>
body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;}
table,td{mso-table-lspace:0pt;mso-table-rspace:0pt;}
body{margin:0;padding:0;width:100%!important;background:${GROUND};}
@media screen and (max-width:600px){
.pl-full{width:100%!important;}
.pl-pad{padding-left:20px!important;padding-right:20px!important;}
}
</style>
</head>
<body style="margin:0;padding:0;background:${GROUND};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${GROUND};"><tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="${CARD_WIDTH}" cellpadding="0" cellspacing="0" class="pl-full" style="width:${CARD_WIDTH}px;max-width:${CARD_WIDTH}px;background:${SURFACE};border:1px solid ${INK};"><tr><td class="pl-pad" style="padding:28px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="padding:0 0 16px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="16" height="16" bgcolor="${BUTTON_BG}" style="font-size:0;line-height:0;">&nbsp;</td><td style="padding-left:10px;font:11px/16px ${FONT_MONO};letter-spacing:0.08em;color:${TEXT};">AI GATEWAY &middot; ${escapeHtml(parts.kicker)}</td></tr></table></td></tr>
<tr><td style="padding:0 0 20px;font:800 27px/32px ${FONT_SANS};letter-spacing:-0.01em;color:${TEXT};">${escapeHtml(parts.title)}</td></tr>
${parts.blocks.map(blockHtml).join('\n')}
</table>
</td></tr></table>
<table role="presentation" width="${CARD_WIDTH}" cellpadding="0" cellspacing="0" class="pl-full" style="width:${CARD_WIDTH}px;max-width:${CARD_WIDTH}px;">
<tr><td align="center" style="padding:20px 10px 0;font:12px/18px ${FONT_MONO};color:${MUTED};word-break:break-word;">${escapeHtml(statusLine)}</td></tr>
<tr><td align="center" style="padding:4px 10px 0;font:13px/18px ${FONT_SANS};color:${MUTED};">${esc(parts.footer.reason)}</td></tr>
</table>
</td></tr></table>
</body>
</html>`

  const text = [
    `AI GATEWAY · ${parts.kicker}`,
    parts.title,
    ...parts.blocks.map(blockText),
    statusLine,
    parts.footer.reason,
  ].join('\n\n')

  return { html, text }
}
