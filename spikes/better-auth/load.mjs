import { fixture, request, hasSession } from './client.mjs'

const n = Number(process.env.COUNT ?? 20)
const rounds = Number(process.env.ROUNDS ?? 5)
if (![n, rounds].every(x => Number.isSafeInteger(x) && x > 0)) throw Error('Invalid count')

async function run(kind, path, body, expected, valid = () => true) {
  const id = crypto.randomUUID()
  const start = performance.now()
  let status = null, error = null, result
  try {
    const r = await request(path, body, { 'x-spike-id': id, 'x-spike-kind': kind })
    status = r.status
    if (status !== expected) error = r.data?.code || 'HTTP_' + status
    else if (!valid(r)) error = 'invalid_response'
    else result = r.data
  } catch (e) {
    error = e.name
  }
  console.log(JSON.stringify({ id, kind, status, error, ms: performance.now() - start }))
  if (error) process.exitCode = 1
  return result
}

for (const kind of ['noop', 'scrypt']) {
  for (let i = 0; i < n; i++) await run(kind, '/measure/' + kind, {}, 204)
}
const users = []
for (let i = 0; i < n; i++) {
  const u = fixture()
  const data = await run('signup', '/internal/signup', u, 201,
    r => r.data?.id && r.data.rows === 1 && hasSession(r.cookie))
  if (data) users.push({ ...u, id: data.id })
}
if (!users.length) throw Error('No verified signup')
function login(kind, i) {
  const { username, password, id } = users[i % users.length]
  return run(kind, '/api/auth/sign-in/username', { username, password }, 200,
    r => r.data?.user?.id === id && hasSession(r.cookie))
}
for (let i = 0; i < n; i++) await login('login', i)
for (const width of [1, 3, 5, 10]) {
  for (let j = 0; j < rounds; j++) {
    await Promise.all(Array.from({ length: width }, (_, i) => login('login-' + width, i)))
  }
}
