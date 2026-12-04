const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { randomBytes, scryptSync } = require('node:crypto')
const { existsSync, mkdtempSync, rmSync, writeFileSync, statSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const Database = require('better-sqlite3')

const salt = randomBytes(16).toString('hex')
const users = JSON.stringify([{
  id: 'docker-test', role: 'Admin',
  passwordHash: `scrypt:${salt}:${scryptSync('DockerTest123!', salt, 64).toString('hex')}`,
}])

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'runway-docker-test-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const filename = join(directory, 'db.sqlite')
  const initialize = (overrides = {}) => spawnSync(process.execPath, ['scripts/docker-init.cjs'], {
    cwd: join(__dirname, '..'), encoding: 'utf8', timeout: 20_000,
    env: {
      ...process.env, NODE_ENV: 'production', CDS_ENV: 'production',
      CDS_REQUIRES_DB_KIND: 'sqlite', CDS_REQUIRES_DB_CREDENTIALS_URL: filename,
      RUNWAY_AUTH_USERS: users, ...overrides,
    },
  })
  return { filename, initialize }
}

test('Docker initialization seeds a new SQLite file and preserves changes on restart', t => {
  const { filename, initialize } = fixture(t)
  const first = initialize()
  assert.equal(first.status, 0, first.stderr + first.stdout)
  const db = new Database(filename)
  try {
    for (const [name, count] of [['Looks', 6], ['Products', 9], ['Variants', 45]]) {
      assert.equal(db.prepare(`SELECT count(*) AS count FROM cmna_ruway_${name}`).get().count, count)
    }
    db.prepare('UPDATE cmna_ruway_Products SET price = ? WHERE ID = ?').run(123.45, 'relaxed-jeans')
  } finally { db.close() }

  const second = initialize()
  assert.equal(second.status, 0, second.stderr + second.stdout)
  assert.match(second.stdout, /initialization skipped/)
  const reopened = new Database(filename, { readonly: true })
  try {
    assert.equal(reopened.prepare('SELECT price FROM cmna_ruway_Products WHERE ID = ?').get('relaxed-jeans').price, 123.45)
  } finally { reopened.close() }
})

test('Docker initialization rejects missing production accounts before creating a database', t => {
  const { filename, initialize } = fixture(t)
  const result = initialize({ RUNWAY_AUTH_USERS: '' })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Configure RUNWAY_AUTH_USERS/)
  assert.equal(existsSync(filename), false)
})

test('Docker initialization refuses to overwrite an existing empty database file', t => {
  const { filename, initialize } = fixture(t)
  writeFileSync(filename, '')
  const result = initialize()
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /existing SQLite path/)
  assert.equal(statSync(filename).size, 0)
})
