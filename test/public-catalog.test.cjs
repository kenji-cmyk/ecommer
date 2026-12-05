const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawn, spawnSync } = require('node:child_process')
const { randomBytes, scryptSync } = require('node:crypto')
const { mkdtempSync, realpathSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, dirname, basename } = require('node:path')

test('production serves the public catalog while enforcing inventory authorization', { timeout: 20000 }, async () => {
  const temporaryRoot = realpathSync(tmpdir())
  const directory = mkdtempSync(join(temporaryRoot, 'runway-public-catalog-'))
  const password = randomBytes(16).toString('hex')
  const salt = randomBytes(16).toString('hex')
  const passwordHash = `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`
  const env = {
    ...process.env, NODE_ENV: 'production', CDS_ENV: 'production',
    CDS_REQUIRES_DB_KIND: 'sqlite', CDS_REQUIRES_DB_CREDENTIALS_URL: join(directory, 'db.sqlite'),
    RUNWAY_FRONTEND_ORIGINS: 'https://configured.example',
    RUNWAY_AUTH_USERS: JSON.stringify([
      { id: 'reader', role: 'User', passwordHash },
      { id: 'administrator', role: 'Admin', passwordHash },
    ]),
  }
  let child
  try {
    const initialized = spawnSync(process.execPath, ['scripts/docker-init.cjs'], {
      cwd: join(__dirname, '..'), env, encoding: 'utf8', timeout: 10000,
    })
    assert.equal(initialized.status, 0, initialized.stderr)
    child = spawn(process.execPath, ['-e', "require('./server')({port:0}).then(server=>process.send(server.address().port)).catch(error=>{console.error(error);process.exit(1)})"], {
      cwd: join(__dirname, '..'), env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    })
    let logs = ''
    child.stdout.on('data', data => { logs += data })
    child.stderr.on('data', data => { logs += data })
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Production startup timed out: ' + logs)), 8000)
      child.once('message', value => { clearTimeout(timer); resolve(value) })
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Production startup failed: ' + code + '\n' + logs)) })
    })
    const base = `http://127.0.0.1:${port}`
    const request = (path, options = {}) => fetch(base + path, { ...options, signal: AbortSignal.timeout(5000) })
    for (const path of ['/checkout', '/orders/12345678-1234-1234-1234-123456789abc', '/admin/orders/12345678-1234-1234-1234-123456789abc', '/wallet/topups/12345678-1234-1234-1234-123456789abc', '/wallet/transactions/12345678-1234-1234-1234-123456789abc']) {
      const page = await request(path)
      assert.equal(page.status, 200)
      assert.match(page.headers.get('content-type'), /text\/html/)
    }
    const response = await request('/odata/v4/catalog/Looks?$expand=items($expand=product($expand=variants))')
    assert.equal(response.status, 200)
    const looks = (await response.json()).value
    assert.equal(looks.length, 6)
    for (const look of looks) for (const item of look.items) for (const variant of item.product.variants) {
      assert.equal('stock' in variant, false)
    }
    assert.equal((await request('/odata/v4/catalog/$metadata')).status, 200)
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173', 'https://untrusted.example']) {
      const blocked = await request('/odata/v4/catalog/Looks', { headers: { Origin: origin } })
      assert.equal(blocked.status, 403, origin)
      assert.equal(blocked.headers.get('access-control-allow-origin'), null)
    }
    const configured = await request('/odata/v4/catalog/Looks', { headers: { Origin: 'https://configured.example' } })
    assert.equal(configured.status, 200)
    assert.equal(configured.headers.get('access-control-allow-origin'), 'https://configured.example')
    for (const path of ['Summary', 'ProductStock', 'VariantStock', '$metadata']) {
      assert.equal((await request('/odata/v4/inventory/' + path)).status, 401, path)
    }
    const cookies = {}
    for (const [username, expected] of [['reader', 403], ['administrator', 200]]) {
      const login = await request('/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Runway-Client': 'web' },
        body: JSON.stringify({ username, password }),
      })
      assert.equal(login.status, 200)
      const cookie = login.headers.get('set-cookie').split(';')[0]
      cookies[username] = cookie
      assert.equal((await request('/odata/v4/inventory/Summary', { headers: { Cookie: cookie } })).status, expected)
    }

    async function shop(account, path, body, status = 200) {
      const result = await request('/odata/v4/shop/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { Cookie: cookies[account], 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      })
      const data = await result.json()
      assert.equal(result.status, status, JSON.stringify(data))
      return data.value
    }
    const items = looks[0].items.map(({ product }) => ({
      id: product.variants.find(v => v.available).ID, quantity: 1,
    }))
    const stock = async () => {
      const result = await request('/odata/v4/inventory/VariantStock', { headers: { Cookie: cookies.administrator } })
      return (await result.json()).value.find(v => v.ID === items[0].id).stock
    }
    const initialStock = await stock()
    const total = Number(await shop('reader', 'quote', { items }))
    assert.equal(total, Math.round(looks[0].items.reduce((sum, i) => sum + Number(i.product.price) * 100, 0) * (100 - looks[0].discountPercent) / 100))
    const ID = crypto.randomUUID()
    const order = { ID, items, expectedCents: total }
    await shop('reader', 'checkout', order, 409)
    const decide = (ID, decision, status) => shop('administrator', 'processActivity', { ID, decision }, status)
    assert.equal(await stock(), initialStock)
    const deposit = crypto.randomUUID()
    await shop('reader', 'deposit', { ID: deposit, cents: total })
    await decide(deposit, 'approve')
    await decide(deposit, 'approve')
    const balance = async () => Number(await shop('reader', 'balance()'))
    assert.equal(await balance(), total)
    await shop('reader', 'checkout', order)
    await shop('reader', 'checkout', order)
    assert.equal(await balance(), 0)
    assert.equal(await stock(), initialStock - 1)
    await shop('reader', 'processActivity', { ID, decision: 'approve' }, 403)
    await decide(ID, 'approve')
    await decide(ID, 'approve')
    assert.equal(await balance(), 0)
    await decide(ID, 'refund')
    await decide(ID, 'refund')
    assert.equal(await balance(), total)
    const adminDeposit = crypto.randomUUID()
    await shop('administrator', 'deposit', { ID: adminDeposit, cents: total })
    await decide(adminDeposit, 'approve')
    const { activityPath } = await import('../app/web-ui/src/api/activityPath.ts')
    assert.equal((await shop('administrator', activityPath())).filter(row => !row.orderID).length, 3)
    const history = await shop('reader', activityPath('reader'))
    assert.deepEqual(history.filter(row => !row.orderID).map(row => row.ID).sort(), [deposit, ID].sort())
    assert.equal(history.filter(row => !row.orderID).length, 2)
    assert.equal(history.find(row => row.ID === ID).items.length, items.length)
    assert.equal(await stock(), initialStock)
    const otherOrder = crypto.randomUUID()
    await shop('administrator', 'checkout', { ...order, ID: otherOrder })
    assert.ok((await shop('reader', 'Items')).every(i => i.purchase_ID === ID))
    await decide(otherOrder, 'reject')
    assert.equal(await stock(), initialStock)
  } finally {
    if (child && child.exitCode === null) await new Promise(resolve => { child.once('exit', resolve); child.kill() })
    assert.equal(dirname(realpathSync(directory)), temporaryRoot)
    assert.ok(basename(directory).startsWith('runway-public-catalog-'))
    rmSync(directory, { recursive: true, force: true })
  }
})
