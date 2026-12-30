import assert from 'node:assert/strict'
import { request, fixture, hasSession } from './client.mjs'

const u = fixture()
const auth = '/api/auth/'
const signup = '/internal/signup'
const login = auth + 'sign-in/username'
const session = auth + 'get-session'
const credentials = { username: u.username, password: u.password }
async function expect(status, path, body, headers) {
  const result = await request(path, body, headers)
  console.log(path, result.status, result.data?.code ?? '')
  assert.equal(result.status, status)
  return result
}
const count = async () => (await expect(200, '/internal/count', {})).data
await expect(404, '/measure/noop', {}, { 'x-spike-key': undefined })
await expect(404, '/measure/noop', {}, { 'x-spike-key': crypto.randomUUID() })
const before = await count()
assert(Number.isInteger(before.count))
assert.equal(typeof before.limited, "boolean")
await expect(404, auth + 'sign-up/email', u)
assert.equal((await count()).count, before.count)
const created = await expect(201, signup, u)
const { id, rows, mailCalls } = created.data
assert(typeof id === 'string' && id && hasSession(created.cookie))
assert.equal(rows, 1)
assert.equal(mailCalls, 1)
assert.equal((await count()).count, before.count + 1)
const signed = await expect(200, login, credentials)
assert(hasSession(signed.cookie) && signed.cookie !== created.cookie)
const headers = { cookie: signed.cookie }
assert.equal((await expect(200, session, undefined, headers)).data.user.id, id)
const wrong = await expect(401, login, { ...credentials, password: crypto.randomUUID() })
const absent = await expect(401, login, { ...credentials, username: fixture().username })
assert.equal(wrong.data.code, 'INVALID_USERNAME_OR_PASSWORD')
assert.deepEqual(wrong.data, absent.data)
if (before.limited) await expect(429, login, credentials)
else console.log('rate limit skipped')
await expect(404, auth + 'sign-in/email', { email: u.email, password: u.password })
await expect(404, auth + 'is-username-available', { username: u.username })
await expect(404, auth + 'update-user', { name: 'test' }, headers)
assert.equal((await expect(400, signup, { ...fixture(), username: u.username.toUpperCase() })).data.code,
  'USERNAME_IS_ALREADY_TAKEN')
assert.equal((await expect(422, signup, { ...fixture(), email: u.email })).data.code,
  'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL')
assert.equal((await count()).count, before.count + 1)
assert.equal((await expect(200, '/internal/storage', { id, password: u.password })).data.protected, true)
await expect(200, auth + 'sign-out', {}, headers)
assert.equal((await expect(200, session, undefined, headers)).data, null)
console.log('PASS')
