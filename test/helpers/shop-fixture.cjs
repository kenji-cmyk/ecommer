const assert = require('node:assert/strict')
const { spawn, spawnSync } = require('node:child_process')
const { randomBytes, scryptSync } = require('node:crypto')
const { mkdtempSync, realpathSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, dirname, basename } = require('node:path')

module.exports = async function shopFixture(t) {
  const root = realpathSync(tmpdir())
  const directory = mkdtempSync(join(root, 'runway-shop-test-'))
  const filename = join(directory, 'db.sqlite')
  const password = randomBytes(16).toString('hex'), salt = randomBytes(16).toString('hex')
  const passwordHash = `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`
  const env = {
    ...process.env, NODE_ENV: 'production', CDS_ENV: 'production',
    CDS_REQUIRES_DB_KIND: 'sqlite', CDS_REQUIRES_DB_CREDENTIALS_URL: filename,
    RUNWAY_AUTH_USERS: JSON.stringify(['buyer', 'other', 'admin'].map(id => ({ id, role: id === 'admin' ? 'Admin' : 'User', passwordHash })))
  }
  const init = spawnSync(process.execPath, ['scripts/docker-init.cjs'], { cwd: join(__dirname, '../..'), env, encoding: 'utf8', timeout: 10000 })
  assert.equal(init.status, 0, init.stderr + init.stdout)
  const child = spawn(process.execPath, ['-e', "require('./server')({port:0}).then(s=>process.send(s.address().port)).catch(e=>{console.error(e);process.exit(1)})"],
    { cwd: join(__dirname, '../..'), env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] })
  let logs = ''
  child.stdout.on('data', d => { logs += d }); child.stderr.on('data', d => { logs += d })
  t.after(async () => {
    if (child.exitCode === null) await new Promise(resolve => { child.once('exit', resolve); child.kill() })
    assert.equal(dirname(realpathSync(directory)), root)
    assert.ok(basename(directory).startsWith('runway-shop-test-'))
    rmSync(directory, { recursive: true, force: true })
  })
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Startup timeout: ' + logs)), 10000)
    child.once('message', value => { clearTimeout(timer); resolve(value) })
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`Startup failed (${code}): ${logs}`)) })
  })
  const base = `http://127.0.0.1:${port}`
  const cookies = {}
  for (const username of ['buyer', 'other', 'admin']) {
    const response = await fetch(base + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Runway-Client': 'web' }, body: JSON.stringify({ username, password })
    })
    assert.equal(response.status, 200)
    cookies[username] = response.headers.get('set-cookie').split(';')[0]
  }
  async function shop(account, path, body, expected = 200) {
    const response = await fetch(base + '/odata/v4/shop/' + path, {
      method: body ? 'POST' : 'GET', headers: { Cookie: cookies[account] || '', 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000),
    })
    const data = await response.json()
    assert.equal(response.status, expected, `${path}: ${JSON.stringify(data)}`)
    return Object.hasOwn(data, 'value') ? data.value : data
  }
  const looks = (await (await fetch(base + '/odata/v4/catalog/Looks?$expand=items($expand=product($expand=variants))')).json()).value
  const items = looks[0].items.map(({ product }) => ({ id: product.variants.find(v => v.available).ID, quantity: 1 }))
  const stock = async () => {
    const response = await fetch(base + '/odata/v4/inventory/VariantStock', { headers: { Cookie: cookies.admin } })
    return (await response.json()).value.find(row => row.ID === items[0].id).stock
  }
  return { shop, items, stock, filename, base, cookies, password, env }
}
