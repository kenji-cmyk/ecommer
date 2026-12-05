const cds = require('@sap/cds')
const { randomUUID, createHash } = require('node:crypto')
const { mkdir, rename, rm, stat } = require('node:fs/promises')
const { dirname, join, resolve } = require('node:path')

async function initialize() {
  // Reject invalid production accounts before creating or modifying a database.
  require('../srv/auth')

  const config = cds.env.requires.db
  if (config?.kind !== 'sqlite') throw new Error('The Docker startup script requires a SQLite database.')
  const url = config.credentials?.url
  if (!url || url === ':memory:') throw new Error('Configure a persistent SQLite database file.')
  const filename = resolve(url)
  try {
    const existing = await stat(filename)
    if (!existing.isFile() || !existing.size) throw new Error('The existing SQLite path is not a non-empty database file.')
    const Database = require('better-sqlite3')
    const model = await cds.load(['db', 'srv'])
    const statements = cds.compile.to.sql(model, { dialect: 'sqlite' })
    const connection = new Database(filename)
    try {
      const purchaseTable = connection.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cmna_ruway_Purchases'").get()
      const columns = new Set(purchaseTable ? connection.prepare('PRAGMA table_info(cmna_ruway_Purchases)').all().map(c => c.name) : [])
      const additions = {
        orderID: 'TEXT', paymentPlan: "TEXT NOT NULL DEFAULT 'full'", depositAmount: 'INTEGER NOT NULL DEFAULT 0',
        paidAmount: 'INTEGER NOT NULL DEFAULT 0', refundedAmount: 'INTEGER NOT NULL DEFAULT 0',
        reason: 'TEXT', requestHash: 'TEXT', requestedBy: 'TEXT', processedAt: 'TEXT',
      }
      const managedColumns = { createdAt: 'TEXT', createdBy: 'TEXT', modifiedAt: 'TEXT', modifiedBy: 'TEXT' }
      const managedTables = ['Looks', 'Products', 'LookItems', 'Variants', 'Wallets', 'Purchases', 'PurchaseItems', 'WalletEntries']
      const changes = managedTables.map(name => {
        const table = 'cmna_ruway_' + name
        const existingColumns = new Set(connection.prepare(`PRAGMA table_info("${table}")`).all().map(column => column.name))
        const wanted = name === 'Purchases' ? { ...additions, ...managedColumns } : managedColumns
        return { table, existingColumns, wanted }
      })
      if (changes.some(({ existingColumns, wanted }) => existingColumns.size && Object.keys(wanted).some(name => !existingColumns.has(name)))) {
        const backupDirectory = join(dirname(filename), '.commerce-backups')
        await mkdir(backupDirectory, { recursive: true })
        const backup = join(backupDirectory, `before-payment-flow-${randomUUID()}.sqlite`)
        await connection.backup(backup)
        console.log('Commerce migration backup: ' + backup)
      }
      connection.transaction(() => {
        for (const statement of statements.filter(sql => !/^CREATE VIEW /i.test(sql))) {
          connection.exec(statement.replace(/^CREATE (TABLE|UNIQUE INDEX|INDEX) /i, 'CREATE $1 IF NOT EXISTS '))
        }
        for (const { table, existingColumns, wanted } of changes) {
          if (existingColumns.size) for (const [name, definition] of Object.entries(wanted)) {
            if (!existingColumns.has(name)) connection.exec(`ALTER TABLE "${table}" ADD COLUMN "${name}" ${definition}`)
          }
        }
        if (purchaseTable && !columns.has('paidAmount')) connection.exec(`
          UPDATE cmna_ruway_Purchases SET
            depositAmount = CAST((amount + 1) / 2 AS INTEGER),
            paidAmount = CASE WHEN status IN ('paid', 'refunded') THEN amount ELSE 0 END,
            refundedAmount = CASE WHEN status = 'refunded' THEN amount ELSE 0 END
          WHERE kind = 'order'
        `)
        const legacyRequests = connection.prepare("SELECT * FROM cmna_ruway_Purchases WHERE requestHash IS NULL AND kind IN ('order', 'deposit')").all()
        const updateHash = connection.prepare('UPDATE cmna_ruway_Purchases SET requestHash = ?, requestedBy = COALESCE(requestedBy, owner) WHERE ID = ?')
        for (const row of legacyRequests) {
          const fingerprint = row.kind === 'deposit' ? { amount: row.amount } : {
            items: connection.prepare('SELECT variantID AS id, quantity FROM cmna_ruway_PurchaseItems WHERE purchase_ID = ?').all(row.ID).sort((a, b) => a.id.localeCompare(b.id)),
            expectedCents: row.amount, paymentPlan: row.paymentPlan,
          }
          updateHash.run(createHash('sha256').update(JSON.stringify(fingerprint)).digest('hex'), row.ID)
        }
        const pending = connection.prepare(`SELECT * FROM cmna_ruway_Purchases o WHERE kind = 'order' AND status = 'pending'
          AND NOT EXISTS (SELECT 1 FROM cmna_ruway_Purchases p WHERE p.orderID = o.ID AND p.kind = 'payment')`).all()
        const insertPayment = connection.prepare(`INSERT INTO cmna_ruway_Purchases
          (ID, owner, kind, status, amount, orderID, requestedBy, createdAt) VALUES (?, ?, 'payment', 'pending', ?, ?, ?, ?)`)
        for (const order of pending) insertPayment.run(randomUUID(), order.owner, order.amount, order.ID, order.owner, order.createdAt)
        const wallets = connection.prepare(`SELECT * FROM cmna_ruway_Wallets w WHERE balance > 0
          AND NOT EXISTS (SELECT 1 FROM cmna_ruway_WalletEntries e WHERE e.owner = w.owner)`).all()
        const insertOpening = connection.prepare(`INSERT INTO cmna_ruway_WalletEntries
          (ID, owner, kind, amount, balanceAfter, createdAt) VALUES (?, ?, 'opening', ?, ?, ?)`)
        for (const wallet of wallets) insertOpening.run(randomUUID(), wallet.owner, wallet.balance, wallet.balance, new Date().toISOString())
        const migratedAt = new Date().toISOString()
        for (const { table } of changes) {
          const creator = table === 'cmna_ruway_Purchases' ? "COALESCE(requestedBy, owner, 'migration')" : "'migration'"
          const modifier = table === 'cmna_ruway_Purchases' ? `COALESCE(processedBy, createdBy, ${creator})` : "COALESCE(createdBy, 'migration')"
          const processedAt = table === 'cmna_ruway_Purchases' ? 'processedAt, ' : ''
          connection.prepare(`UPDATE "${table}" SET
            createdAt = COALESCE(createdAt, ?), createdBy = COALESCE(createdBy, ${creator}),
            modifiedAt = COALESCE(modifiedAt, ${processedAt}createdAt, ?), modifiedBy = COALESCE(modifiedBy, ${modifier})
            WHERE createdAt IS NULL OR createdBy IS NULL OR modifiedAt IS NULL OR modifiedBy IS NULL`).run(migratedAt, migratedAt)
        }
        for (const statement of statements.filter(sql => /^CREATE VIEW /i.test(sql))) {
          const name = statement.match(/^CREATE VIEW (\w+)/i)[1]
          connection.exec(`DROP VIEW IF EXISTS "${name}"`)
          connection.exec(statement)
        }
      })()
    } finally { connection.close() }
    console.log('Commerce schema ready; catalog initialization skipped.')
    return
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  await mkdir(dirname(filename), { recursive: true })
  const temporary = join(dirname(filename), `.runway-init-${randomUUID()}.sqlite`)
  let db
  try {
    db = await cds.connect.to('db', { credentials: { ...config.credentials, url: temporary } })
    await cds.deploy(['db', 'srv']).to(db)
    await db.disconnect()
    db = null
    // Publish the file only after both schema and seed data have been written.
    await rename(temporary, filename)
    console.log('Initialized the SQLite database with the catalog seed data.')
  } finally {
    if (db) await db.disconnect()
    await Promise.all([temporary, temporary + '-wal', temporary + '-shm'].map(file => rm(file, { force: true })))
  }
}

initialize().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
