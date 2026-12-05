const cds = require('@sap/cds')
const { randomUUID } = require('node:crypto')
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
    const model = await cds.load('srv/commerce.cds')
    const statements = cds.compile.to.sql(model, { dialect: 'sqlite' })
    const connection = new Database(filename)
    try {
      connection.transaction(() => {
        for (const statement of statements) {
          connection.exec(statement.replace(/^CREATE (TABLE|VIEW) /i, 'CREATE $1 IF NOT EXISTS '))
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
