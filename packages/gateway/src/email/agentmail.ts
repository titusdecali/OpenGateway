import { postForEmail } from './http'
import type { EmailSender } from './types'

export function agentmailSender(key: string, fetchFn: typeof fetch): EmailSender {
  return {
    name: 'agentmail',
    async send({ from, to, subject, text, html }) {
      const inbox = /<([^<>]+)>$/.exec(from)?.[1] ?? from
      await postForEmail(fetchFn, `https://api.agentmail.to/v0/inboxes/${encodeURIComponent(inbox)}/messages/send`,
        { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        JSON.stringify({ to, subject, text, html }))
    },
  }
}
