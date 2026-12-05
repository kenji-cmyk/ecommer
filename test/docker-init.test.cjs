const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { randomBytes, scryptSync, randomUUID } = require('node:crypto')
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

test('commerce migration preserves legacy money, orders and stock and can run twice', t => {
  const { filename, initialize } = fixture(t)
  const ids = { paid: randomUUID(), pending: randomUUID(), refunded: randomUUID(), topup: randomUUID() }
  const db = new Database(filename)
  db.exec(`
    CREATE TABLE cmna_ruway_Wallets (owner TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE cmna_ruway_Purchases (ID TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL,
      amount INTEGER NOT NULL, createdAt TEXT NOT NULL, processedBy TEXT);
    CREATE TABLE cmna_ruway_PurchaseItems (purchase_ID TEXT, variantID TEXT, name TEXT, size TEXT, quantity INTEGER, unitCents INTEGER,
      PRIMARY KEY (purchase_ID, variantID));
    CREATE TABLE cmna_ruway_Variants (ID TEXT PRIMARY KEY, stock INTEGER);
    INSERT INTO cmna_ruway_Wallets VALUES ('legacy', 7500);
    INSERT INTO cmna_ruway_Variants VALUES ('legacy-size', 7);
  `)
  const insert = db.prepare('INSERT INTO cmna_ruway_Purchases (ID, owner, kind, status, amount, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
  for (const [key, status, amount] of [['paid', 'paid', 10001], ['pending', 'pending', 12001], ['refunded', 'refunded', 5000], ['topup', 'credited', 7500]]) {
    insert.run(ids[key], 'legacy', key === 'topup' ? 'deposit' : 'order', status, amount, '2026-12-01T00:00:00.000Z')
  }
  db.prepare('INSERT INTO cmna_ruway_PurchaseItems VALUES (?, ?, ?, ?, ?, ?)').run(ids.paid, 'legacy-size', 'Original item', 'L', 2, 5000)
  db.close()
  const first = initialize()
  assert.equal(first.status, 0, first.stderr + first.stdout)
  assert.match(first.stdout, /Commerce migration backup:/)
  const verify = () => {
    const connection = new Database(filename, { readonly: true })
    try {
      const orders = connection.prepare("SELECT * FROM ShopService_Activity WHERE kind = 'order'").all()
      assert.equal(orders.length, 3)
      assert.equal(orders.find(row => row.ID === ids.paid).paidAmount, 10001)
      assert.equal(orders.find(row => row.ID === ids.refunded).refundedAmount, 5000)
      const pending = orders.find(row => row.ID === ids.pending)
      assert.equal(pending.depositAmount, 6001)
      assert.equal(pending.paidAmount, 0)
      for (const order of orders) {
        assert.equal(order.createdAt, '2026-12-01T00:00:00.000Z')
        assert.equal(order.createdBy, 'legacy')
        assert.ok(order.modifiedAt && order.modifiedBy)
      }
      const payments = connection.prepare("SELECT * FROM cmna_ruway_Purchases WHERE kind = 'payment'").all()
      assert.equal(payments.length, 1); assert.equal(payments[0].amount, 12001); assert.equal(payments[0].orderID, ids.pending)
      const entries = connection.prepare('SELECT * FROM ShopService_Ledger').all()
      assert.equal(entries.length, 1); assert.equal(entries[0].kind, 'opening'); assert.equal(entries[0].amount, 7500)
      assert.equal(entries[0].createdBy, 'migration')
      assert.ok(entries[0].modifiedAt && entries[0].modifiedBy)
      assert.equal(connection.prepare('SELECT balance FROM cmna_ruway_Wallets').get().balance, 7500)
      assert.equal(connection.prepare('SELECT stock FROM cmna_ruway_Variants').get().stock, 7)
      assert.equal(connection.prepare('SELECT name FROM cmna_ruway_PurchaseItems').get().name, 'Original item')
    } finally { connection.close() }
  }
  verify()
  const second = initialize()
  assert.equal(second.status, 0, second.stderr + second.stdout)
  assert.doesNotMatch(second.stdout, /Commerce migration backup:/)
  verify()
})
