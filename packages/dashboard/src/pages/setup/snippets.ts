// Shared keys must identify the app in the header or the native request body.
export type SnippetLang = 'openai' | 'ts' | 'py' | 'curl'

export interface SnippetInput { origin: string; needsNamespace?: boolean; namespace: string; tier: string }

const PROMPT = 'Say hello in five words.'

export function snippets(lang: SnippetLang, s: SnippetInput): string {
  if (lang === 'openai') {
    return [
      `printf 'Authorization: Bearer %s\\n' "$GW_TOKEN" | \\`,
      `curl ${s.origin}/v1/chat/completions \\`,
      `  -H @- \\`,
      ...(s.needsNamespace ? [`  -H "X-GW-Namespace: ${s.namespace}" \\`] : []),
      `  -H "Content-Type: application/json" \\`,
      `  -d '{`,
      `    "model": "${s.tier}",`,
      `    "messages": [{ "role": "user", "content": "${PROMPT}" }]`,
      `  }'`,
    ].join('\n')
  }
  if (lang === 'curl') {
    return [
      `printf 'Authorization: Bearer %s\\n' "$GW_TOKEN" | \\`,
      `curl ${s.origin}/v1/run \\`,
      `  -H @- \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -d '{`,
      `    "envelope_version": "1",`,
      `    "namespace": "${s.namespace}",`,
      `    "tier": "${s.tier}",`,
      `    "request_id": "'"$(uuidgen)"'",`,
      `    "input": { "messages": [{ "role": "user", "content": "${PROMPT}" }] }`,
      `  }'`,
    ].join('\n')
  }
  if (lang === 'ts') {
    return [
      `import OpenAI from 'openai'`,
      ``,
      `const gateway = new OpenAI({`,
      `  apiKey: process.env.GW_TOKEN,`,
      `  maxRetries: 0,`,
      ...(s.needsNamespace ? [`  defaultHeaders: { 'X-GW-Namespace': '${s.namespace}' },`] : []),
      `  baseURL: '${s.origin}/v1',`,
      `})`,
      ``,
      `const answer = await gateway.chat.completions.create({`,
      `  model: '${s.tier}',`,
      `  messages: [{ role: 'user', content: '${PROMPT}' }],`,
      `})`,
      `console.log(answer.choices[0].message.content)`,
    ].join('\n')
  }
  return [
    `import os`,
    `from openai import OpenAI`,
    ``,
    `gateway = OpenAI(`,
    `    api_key=os.environ["GW_TOKEN"],`,
    `    max_retries=0,`,
    ...(s.needsNamespace ? [`    default_headers={"X-GW-Namespace": "${s.namespace}"},`] : []),
    `    base_url="${s.origin}/v1",`,
    `)`,
    `answer = gateway.chat.completions.create(`,
    `    model="${s.tier}",`,
    `    messages=[{"role": "user", "content": "${PROMPT}"}],`,
    `)`,
    `print(answer.choices[0].message.content)`,
  ].join('\n')
}
