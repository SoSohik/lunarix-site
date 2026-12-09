/**
 * email-2fa: emails a 6-digit login code to the signed-in user (2FA by email).
 * The code is made and hashed in Postgres (public.issue_email_2fa_code, service_role
 * only); this function never returns it to the caller. Verification is the
 * authenticated RPC public.verify_email_2fa(p_code). Keep gateway JWT verification on.
 *
 * Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (provided by Supabase),
 * RESEND_API_KEY + MAIL_FROM (owner sets them), EMAIL_2FA_ALLOWED_ORIGINS (comma list).
 */
export interface Deps {
  /** Resolve the user of a bearer token (Auth /user), null when invalid. */
  getUser(token: string): Promise<{ id: string } | null>
  /** service_role RPC: {code, email} | {error:'rate_limited', retry_after_seconds}. */
  issueCode(userId: string): Promise<{ code?: string; email?: string; error?: string; retry_after_seconds?: number }>
  /** Send the email; false when the mailer is not configured or failed. */
  sendMail(to: string, code: string): Promise<boolean>
  allowedOrigins: string[]
}

const json = (status: number, body: unknown, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers })

export async function email2faResponse(request: Request, deps: Deps): Promise<Response> {
  const origin = request.headers.get('origin')
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Vary': 'Origin' }
  if (origin && !deps.allowedOrigins.includes(origin)) return json(403, { error: 'origin_not_allowed' }, headers)
  if (origin) headers['Access-Control-Allow-Origin'] = origin
  headers['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type, x-client-info'
  headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' }, { ...headers, Allow: 'POST, OPTIONS' })
  const m = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')
  if (!m) return json(401, { error: 'authentication_required' }, headers)
  const user = await deps.getUser(m[1])
  if (!user) return json(401, { error: 'authentication_required' }, headers)
  const issued = await deps.issueCode(user.id)
  if (issued.error === 'rate_limited') {
    return json(429, { error: 'rate_limited', retry_after_seconds: issued.retry_after_seconds ?? 60 }, headers)
  }
  if (!issued.code || !issued.email) return json(500, { error: 'server_error' }, headers)
  const sent = await deps.sendMail(issued.email, issued.code)
  if (!sent) return json(503, { error: 'not_configured' }, headers)
  return json(200, { ok: true }, headers)
}

export function mailBody(code: string): { subject: string; text: string; html: string } {
  const subject = `Lunarix: код входу ${code}`
  const text = `Твій код входу в Lunarix: ${code}\nДіє 10 хвилин. Якщо це не ти, зміни пароль.`
  const html = `<div style="font-family:sans-serif"><h2>Lunarix</h2><p>Твій код входу:</p>` +
    `<p style="font-size:32px;font-weight:800;letter-spacing:6px">${code}</p>` +
    `<p>Діє 10 хвилин. Якщо це не ти, зміни пароль.</p></div>`
  return { subject, text, html }
}

if (import.meta.main) {
  const env = (k: string) => Deno.env.get(k) ?? ''
  const url = env('SUPABASE_URL')
  const deps: Deps = {
    allowedOrigins: env('EMAIL_2FA_ALLOWED_ORIGINS').split(',').map((v) => v.trim()).filter(Boolean),
    async getUser(token) {
      const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: `Bearer ${token}` } })
      if (!r.ok) return null
      const u = await r.json() as { id?: unknown }
      return typeof u.id === 'string' ? { id: u.id } : null
    },
    async issueCode(userId) {
      const key = env('SUPABASE_SERVICE_ROLE_KEY')
      const r = await fetch(`${url}/rest/v1/rpc/issue_email_2fa_code`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_user_id: userId }),
      })
      return r.ok ? await r.json() : { error: 'server_error' }
    },
    async sendMail(to, code) {
      const key = env('RESEND_API_KEY'); const from = env('MAIL_FROM')
      if (!key || !from) return false
      const { subject, text, html } = mailBody(code)
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text, html }),
      })
      return r.ok
    },
  }
  Deno.serve((request) => email2faResponse(request, deps))
}
