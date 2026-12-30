const { BASE_URL, SPIKE_KEY } = process.env
if (!BASE_URL || !SPIKE_KEY?.trim()) throw Error('Set BASE_URL and SPIKE_KEY')
export function fixture() {
  const username = 'id-_' + crypto.randomUUID().slice(0, 18)
  return { username, name: username, email: username + '@example.com', password: crypto.randomUUID() }
}
export async function request(path, body, headers = {}) {
  const r = await fetch(new URL(path, BASE_URL), {
    method: body ? 'POST' : 'GET', redirect: 'error',
    headers: Object.fromEntries(Object.entries({ origin: new URL(BASE_URL).origin, 'content-type': 'application/json', 'x-spike-key': SPIKE_KEY, ...headers }).filter(([, v]) => v !== undefined)),
    body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
  })
  const cookie = r.headers.getSetCookie().map(x => x.split(';')[0]).join('; ')
  const data = r.headers.get('content-type')?.includes('application/json') ? await r.json() : await r.text()
  return { status: r.status, data, cookie }
}
export const hasSession = cookie => /(?:^|; )(?:__Secure-)?better-auth\.session_token=[^;]+/.test(cookie)
