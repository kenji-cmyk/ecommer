const cds = require('@sap/cds')
const assert = require('node:assert/strict')
const { existsSync, mkdirSync } = require('node:fs')
const { resolve, join } = require('node:path')
const { tmpdir } = require('node:os')
const { DatabaseSync, backup: backupDatabase } = require('node:sqlite')

async function migrate() {
  const config = cds.env.requires.db
  if (config.kind !== 'sqlite' || !config.credentials?.url || config.credentials.url === ':memory:') {
    throw new Error('This migration requires an existing local SQLite database.')
  }
  const file = resolve(cds.root, config.credentials.url)
  if (!existsSync(file)) throw new Error('No local database found. Run npm run db:init for a new database.')
  const model = await cds.load(['db', 'srv'])
  cds.model = cds.compile.for.nodejs(model)
  const db = await cds.connect.to('db')
  try {
    const names = ['Looks', 'Products', 'LookItems', 'Variants']
    const tables = new Set((await db.run("SELECT name FROM sqlite_master WHERE type = 'table'")).map(row => row.name))
    const oldNames = names.filter(name => tables.has(`runway_${name}`))
    if (!oldNames.length && names.every(name => tables.has(`cmna_ruway_${name}`))) {
      console.log('Database already uses cmna.ruway; no migration needed.')
      return
    }
    for (const name of names) {
      assert.ok(tables.has(`runway_${name}`), `Missing legacy table runway_${name}`)
      assert.ok(!tables.has(`cmna_ruway_${name}`), `Target table cmna_ruway_${name} already exists; refusing to overwrite it.`)
    }
    const backupDir = join(tmpdir(), 'ecommer-migrations')
    mkdirSync(backupDir, { recursive: true })
    const backup = join(backupDir, `before-cmna-ruway-${Date.now()}.sqlite`)
    // SQLite's backup API includes committed WAL contents.
    const source = new DatabaseSync(file, { readOnly: true })
    try { await backupDatabase(source, backup) }
    finally { source.close() }
    const viewSql = cds.compile.to.sql(model, { dialect: 'sqlite' }).filter(sql => /^CREATE VIEW /i.test(sql))
    const views = new Set([
      'runway_VariantStock', 'runway_ProductStock', 'runway_InventorySummary',
      ...viewSql.map(sql => sql.match(/^CREATE VIEW (\w+)/i)[1]),
    ])
    const sortRows = rows => rows.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))
    await db.tx(async tx => {
      const before = new Map()
      for (const name of names) before.set(name, sortRows(await tx.run(`SELECT * FROM "runway_${name}"`)))
      for (const name of views) await tx.run(`DROP VIEW IF EXISTS "${name}"`)
      for (const name of names) await tx.run(`ALTER TABLE "runway_${name}" RENAME TO "cmna_ruway_${name}"`)
      for (const sql of viewSql) await tx.run(sql)
      for (const name of names) {
        const after = sortRows(await tx.run(`SELECT * FROM "cmna_ruway_${name}"`))
        assert.deepEqual(after, before.get(name), `Data changed while migrating ${name}`)
        console.log(`${name}: preserved ${after.length} rows`)
      }
    })
    console.log(`Namespace migrated to cmna.ruway. Backup: ${backup}`)
  } finally {
    await db.disconnect()
  }
}

migrate().catch(error => { console.error(error); process.exitCode = 1 })
