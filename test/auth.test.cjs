const { test } = require('node:test')
const assert = require('node:assert/strict')
const cds = require('@sap/cds')
const { randomBytes, scryptSync } = require('node:crypto')
const password = randomBytes(16).toString('hex')
const salt = randomBytes(16).toString('hex')
const passwordHash = `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`
process.env.RUNWAY_AUTH_USERS = JSON.stringify([
  { id: 'user', name: 'User', role: 'User', passwordHash },
  { id: 'admin', name: 'Admin', role: 'Admin', passwordHash },
])
// Development must keep its local origins even with a deployed site configured.
process.env.RUNWAY_FRONTEND_ORIGINS = 'https://configured.example'
const startServer = require('../server')
const { spawn, spawnSync } = require('node:child_process')

test('production requires explicitly configured accounts', () => {
  const result = spawnSync(process.execPath, ['-e', "require('./srv/auth')"], {
    cwd: require('node:path').join(__dirname, '..'),
    env: { ...process.env, NODE_ENV: 'production', CDS_ENV: 'production', RUNWAY_AUTH_USERS: '' },
    encoding: 'utf8',
  })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Configure RUNWAY_AUTH_USERS/)
})

test('authentication rejects missing accounts and invalid configuration at startup', () => {
  const cases = [
    [{ NODE_ENV: 'development', CDS_ENV: 'development', RUNWAY_AUTH_USERS: '' }, /Configure RUNWAY_AUTH_USERS/],
    [{ RUNWAY_AUTH_USERS: 'invalid-json' }, /must contain valid JSON/],
    [{ RUNWAY_AUTH_SESSION_TTL_SECONDS: '0' }, /RUNWAY_AUTH_SESSION_TTL_SECONDS/],
    [{ RUNWAY_AUTH_MAX_LOGIN_ATTEMPTS: '1.5' }, /RUNWAY_AUTH_MAX_LOGIN_ATTEMPTS/],
    [{ RUNWAY_AUTH_COOKIE_NAME: 'insecure-session' }, /production requires the __Host- prefix/],
  ]
  for (const [overrides, expected] of cases) {
    const result = spawnSync(process.execPath, ['-e', "require('./srv/auth')"], {
      cwd: require('node:path').join(__dirname, '..'), encoding: 'utf8',
      env: { ...process.env, NODE_ENV: 'production', CDS_ENV: 'production', ...overrides },
    })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, expected)
  }
})

test('authentication honors configured cookie, session lifetime and login limit', async t => {
  const child = spawn(process.execPath, ['-e', `
    const express = require('express')
    const app = express()
    require('./srv/auth').mountAuth(app)
    const server = app.listen(0, () => process.send(server.address().port))
  `], {
    cwd: require('node:path').join(__dirname, '..'), stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: {
      ...process.env, NODE_ENV: 'development', CDS_ENV: 'development',
      RUNWAY_AUTH_COOKIE_NAME: 'configured_session', RUNWAY_AUTH_SESSION_TTL_SECONDS: '120',
      RUNWAY_AUTH_MAX_LOGIN_ATTEMPTS: '2', RUNWAY_AUTH_LOGIN_WINDOW_SECONDS: '60',
    },
  })
  t.after(async () => {
    if (child.exitCode === null) {
      await new Promise(resolve => { child.once('exit', resolve); child.kill() })
    }
  })
  let logs = ''
  child.stderr.on('data', data => { logs += data })
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Auth startup timed out: ' + logs)), 5000)
    child.once('message', value => { clearTimeout(timer); resolve(value) })
    child.once('exit', () => { clearTimeout(timer); reject(new Error('Auth startup failed: ' + logs)) })
  })
  const login = value => fetch(`http://127.0.0.1:${port}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Runway-Client': 'web' },
    body: JSON.stringify({ username: 'user', password: value }),
  })
  const signedIn = await login(password)
  assert.equal(signedIn.status, 200)
  assert.match(signedIn.headers.get('set-cookie'), /^configured_session=/)
  assert.match(signedIn.headers.get('set-cookie'), /Max-Age=120;/)
  assert.equal((await login('incorrect')).status, 401)
  assert.equal((await login('incorrect')).status, 401)
  const limited = await login('incorrect')
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get('retry-after')) <= 60)
})

test('session authentication and User/Admin permissions', async t => {
  const server = await startServer({ port: 0 })
  const base = `http://127.0.0.1:${server.address().port}`
  const request = (path, options = {}) => fetch(base + path, { ...options, signal: AbortSignal.timeout(5000) })
  const post = (path, body, cookie, extraHeaders = {}) => request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Runway-Client': 'web', ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
    body: JSON.stringify(body),
  })
  const signIn = async (username, password, cookie) => {
    const response = await post('/auth/login', { username, password, role: 'Admin' }, cookie)
    assert.equal(response.status, 200)
    return { cookie: response.headers.get('set-cookie').split(';')[0], response, user: (await response.json()).user }
  }
  try {
    await t.test('guests can browse the public catalog without stock quantities', async () => {
      assert.deepEqual(await (await request('/auth/me')).json(), { user: null })
      const response = await request('/odata/v4/catalog/Looks?$expand=items($expand=product($expand=variants))')
      assert.equal(response.status, 200)
      const looks = (await response.json()).value
      assert.equal(looks.length, 6)
      for (const look of looks) for (const item of look.items) for (const variant of item.product.variants) {
        assert.equal(typeof variant.available, 'boolean')
        assert.equal('stock' in variant, false)
      }
      for (const path of ['/odata/v4/catalog/$metadata', '/odata/v4/catalog/Products', '/odata/v4/catalog/Variants']) {
        assert.equal((await request(path)).status, 200, path)
      }
      assert.equal((await post('/odata/v4/catalog/Looks', { ID: 'unauthorized-write', name: 'Invalid' })).status, 405)
    })
    await t.test('anonymous requests cannot access inventory, metadata or batches', async () => {
      for (const path of ['/odata/v4/inventory/Summary', '/odata/v4/inventory/ProductStock', '/odata/v4/inventory/VariantStock', '/odata/v4/inventory/$metadata']) {
        assert.equal((await request(path)).status, 401, path)
      }
      assert.equal((await post('/odata/v4/inventory/$batch', { requests: [] })).status, 401)
    })
    await t.test('invalid login and forged credentials do not authenticate', async () => {
      assert.equal((await post('/auth/login', { username: 'admin', password: 'wrong' })).status, 401)
      assert.equal((await request('/odata/v4/inventory/Summary', { headers: { Cookie: 'runway_session=' + 'a'.repeat(64), 'X-Role': 'Admin' } })).status, 401)
    })
    const user = await signIn('user', password)
    await t.test('cookie is HttpOnly and roles come from the server', async () => {
      assert.match(user.response.headers.get('set-cookie'), /HttpOnly/i)
      assert.match(user.response.headers.get('set-cookie'), /SameSite=Lax/i)
      assert.deepEqual(user.user, { id: 'user', name: 'User', role: 'User' })
      assert.equal((await request('/auth/me', { headers: { Cookie: user.cookie } })).headers.get('cache-control'), 'no-store')
    })
    await t.test('User can read every look with variants but cannot access any inventory view', async () => {
      const catalog = await request('/odata/v4/catalog/Looks?$expand=items($expand=product($expand=variants))', { headers: { Cookie: user.cookie } })
      assert.equal(catalog.status, 200)
      assert.equal((await catalog.json()).value.length, 6)
      for (const path of ['Summary', 'ProductStock', 'VariantStock', '$metadata']) {
        assert.equal((await request('/odata/v4/inventory/' + path, { headers: { Cookie: user.cookie } })).status, 403, path)
      }
      assert.equal((await post('/odata/v4/inventory/$batch', { requests: [] }, user.cookie)).status, 403)
    })
    const admin = await signIn('admin', password)
    await t.test('Admin can access both catalog and inventory', async () => {
      for (const path of ['/odata/v4/catalog/Looks', '/odata/v4/inventory/Summary', '/odata/v4/inventory/ProductStock', '/odata/v4/inventory/VariantStock']) {
        assert.equal((await request(path, { headers: { Cookie: admin.cookie } })).status, 200, path)
      }
    })
    await t.test('cross-origin and form login/logout requests are rejected', async () => {
      assert.equal((await post('/auth/logout', {}, admin.cookie, { Origin: 'https://untrusted.example' })).status, 403)
      assert.equal((await request('/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: admin.cookie }, body: '{}' })).status, 403)
      const preflight = await request('/auth/login', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' } })
      assert.equal(preflight.status, 204)
      assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true')
      for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173', 'https://configured.example']) {
        const allowed = await request('/auth/me', { headers: { Origin: origin } })
        assert.equal(allowed.status, 200, origin)
        assert.equal(allowed.headers.get('access-control-allow-origin'), origin)
      }
    })
    await t.test('login rotates the session and logout revokes it on the server', async () => {
      const replacement = await signIn('user', password, user.cookie)
      assert.notEqual(replacement.cookie, user.cookie)
      assert.deepEqual(await (await request('/auth/me', { headers: { Cookie: user.cookie } })).json(), { user: null })
      assert.equal((await post('/auth/logout', {}, replacement.cookie)).status, 200)
      assert.deepEqual(await (await request('/auth/me', { headers: { Cookie: replacement.cookie } })).json(), { user: null })
      assert.equal((await request('/odata/v4/catalog/Looks')).status, 200)
    })
    await t.test('sessions expire after eight hours', async () => {
      const originalNow = Date.now
      Date.now = () => originalNow() + 9 * 60 * 60 * 1000
      try {
        assert.equal((await request('/odata/v4/inventory/Summary', { headers: { Cookie: admin.cookie } })).status, 401)
      } finally { Date.now = originalNow }
    })
    await t.test('repeated failed logins are rate limited', async () => {
      for (let i = 0; i < 10; i++) assert.equal((await post('/auth/login', { username: 'user', password: 'wrong' })).status, 401)
      const response = await post('/auth/login', { username: 'user', password: 'wrong' })
      assert.equal(response.status, 429)
      assert.ok(Number(response.headers.get('retry-after')) > 0)
    })
  } finally {
    await new Promise(resolve => server.close(resolve))
    await cds.db.disconnect()
  }
})
