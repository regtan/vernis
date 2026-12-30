import { APIError } from 'better-auth/api'
import { Hono } from 'hono'
import { hashPassword } from 'better-auth/crypto'
import { createAuth, type Env } from './auth'

const app = new Hono<{ Bindings: Env }>()
const digest = (s: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
app.use('*', async (c, next) => {
  const key = c.env.SPIKE_KEY
  const supplied = c.req.header('x-spike-key')
  if (!key?.trim() || !supplied ||
      !crypto.subtle.timingSafeEqual(await digest(key), await digest(supplied))) {
    return c.notFound()
  }
  await next()
})

app.all('/api/auth/*', c =>
  createAuth(c.env, new URL(c.req.url).origin, c.executionCtx).auth.handler(c.req.raw))

app.post('/internal/count', async c => {
  const row = await c.env.DB.prepare('SELECT count(*) AS n FROM user').first()
  return c.json({ count: row?.n, limited: c.env.DISABLE_RATE_LIMIT !== 'true' })
})

app.post('/internal/signup', async c => {
  const { username, password, email, name } = await c.req.json<{ username: string, password: string, email: string, name: string }>()
  const { auth, mailCalls } = createAuth(c.env, new URL(c.req.url).origin, c.executionCtx)
  const res = await auth.api.signUpEmail({
    body: { username, name, email, password }, asResponse: true,
  }).catch(error => {
    if (error instanceof APIError) return Response.json(error.body, { status: error.statusCode })
    throw error
  })

  if (!res.ok) return res
  const { user } = await res.json<{ user: { id: string } }>()
  const rows = await c.env.DB.prepare(
    'SELECT id FROM user WHERE username = lower(?) AND email = lower(?)'
  ).bind(username, email).all()
  if (rows.results.length !== 1 || rows.results[0].id !== user.id) return c.text('D1 mismatch', 500)
  for (const cookie of res.headers.getSetCookie()) c.header('Set-Cookie', cookie, { append: true })
  return c.json({ id: user.id, rows: rows.results.length, mailCalls: mailCalls() }, 201)
})

app.post('/internal/storage', async c => {
  const { id, password } = await c.req.json<{ id: string, password: string }>()
  const { results } = await c.env.DB.prepare(
    "SELECT password FROM account WHERE userId = ? AND providerId = 'credential'"
  ).bind(id).all<{ password: string }>()
  const stored = results[0]?.password
  return c.json({ protected: results.length === 1 && !!stored &&
    stored !== password && /^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored) })
})

app.post('/measure/noop', c => c.body(null, 204))
app.post('/measure/scrypt', async c => {
  await hashPassword(crypto.randomUUID())
  return c.body(null, 204)
})
export default app
