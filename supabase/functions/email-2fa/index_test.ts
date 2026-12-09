import { email2faResponse, mailBody, type Deps } from './index.ts'

function assert(condition: boolean, message = 'assertion failed'): void {
  if (!condition) throw new Error(message)
}
const origin = 'https://site.example.test'
const req = (h: Record<string, string> = {}, method = 'POST') =>
  new Request('https://edge.example.test', { method, headers: { origin, authorization: 'Bearer fixture-token', ...h }, body: method === 'POST' ? '{}' : undefined })
const deps = (over: Partial<Deps> = {}): Deps & { mails: [string, string][] } => {
  const mails: [string, string][] = []
  return {
    allowedOrigins: [origin],
    getUser: (t) => Promise.resolve(t === 'fixture-token' ? { id: 'u1' } : null),
    issueCode: () => Promise.resolve({ code: '123456', email: 'p@example.invalid' }),
    sendMail: (to, code) => { mails.push([to, code]); return Promise.resolve(true) },
    mails, ...over,
  }
}

Deno.test('sends the code by email and never returns it', async () => {
  const d = deps()
  const r = await email2faResponse(req(), d)
  const text = await r.text()
  assert(r.status === 200 && JSON.parse(text).ok === true)
  assert(!text.includes('123456'), 'code leaked to the client')
  assert(d.mails.length === 1 && d.mails[0][0] === 'p@example.invalid' && d.mails[0][1] === '123456')
  assert(r.headers.get('cache-control') === 'no-store')
})

Deno.test('auth, origin, method, throttle and missing mailer', async () => {
  assert((await email2faResponse(req({ authorization: 'Bearer bad' }), deps())).status === 401)
  assert((await email2faResponse(new Request('https://e.test', { method: 'POST', headers: { origin } }), deps())).status === 401)
  assert((await email2faResponse(req({ origin: 'https://evil.test' }), deps())).status === 403)
  assert((await email2faResponse(req({}, 'GET'), deps())).status === 405)
  const limited = await email2faResponse(req(), deps({ issueCode: () => Promise.resolve({ error: 'rate_limited', retry_after_seconds: 42 }) }))
  assert(limited.status === 429 && (await limited.json()).retry_after_seconds === 42)
  const nomail = await email2faResponse(req(), deps({ sendMail: () => Promise.resolve(false) }))
  assert(nomail.status === 503 && (await nomail.json()).error === 'not_configured')
})

Deno.test('mail body carries the code', () => {
  const m = mailBody('654321')
  assert(m.subject.includes('654321') && m.text.includes('654321') && m.html.includes('654321'))
})
