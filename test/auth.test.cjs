const { test } = require('node:test')
const assert = require('node:assert/strict')
const cds = require('@sap/cds')
const startServer = require('../server')
const { spawnSync } = require('node:child_process')

test('production refuses the development accounts', () => {
  const result = spawnSync(process.execPath, ['-e', "require('./srv/auth')"], {
    cwd: require('node:path').join(__dirname, '..'),
    env: { ...process.env, NODE_ENV: 'production', CDS_ENV: 'production', RUNWAY_AUTH_USERS: '' },
    encoding: 'utf8',
  })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Configure RUNWAY_AUTH_USERS/)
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
    await t.test('anonymous requests cannot read catalog, inventory, metadata or batches', async () => {
      assert.deepEqual(await (await request('/auth/me')).json(), { user: null })
      for (const path of ['/odata/v4/catalog/Looks', '/odata/v4/inventory/Summary', '/odata/v4/inventory/$metadata']) {
        assert.equal((await request(path)).status, 401, path)
      }
      assert.equal((await post('/odata/v4/inventory/$batch', { requests: [] })).status, 401)
    })
    await t.test('invalid login and forged credentials do not authenticate', async () => {
      assert.equal((await post('/auth/login', { username: 'admin', password: 'wrong' })).status, 401)
      assert.equal((await request('/odata/v4/inventory/Summary', { headers: { Cookie: 'runway_session=' + 'a'.repeat(64), 'X-Role': 'Admin' } })).status, 401)
    })
    const user = await signIn('user', 'User123!')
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
    const admin = await signIn('admin', 'Admin123!')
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
    })
    await t.test('login rotates the session and logout revokes it on the server', async () => {
      const replacement = await signIn('user', 'User123!', user.cookie)
      assert.notEqual(replacement.cookie, user.cookie)
      assert.equal((await request('/odata/v4/catalog/Looks', { headers: { Cookie: user.cookie } })).status, 401)
      assert.equal((await post('/auth/logout', {}, replacement.cookie)).status, 200)
      assert.equal((await request('/odata/v4/catalog/Looks', { headers: { Cookie: replacement.cookie } })).status, 401)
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
