const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync, readdirSync } = require('node:fs')
const cds = require('@sap/cds')

const loaded = cds.load(['db', 'srv'])

test('schema and reporting views use cmna.ruway', async () => {
  const model = await loaded
  for (const name of ['Looks', 'Products', 'LookItems', 'Variants', 'VariantStock', 'ProductStock', 'InventorySummary']) {
    assert.ok(model.definitions[`cmna.ruway.${name}`], name)
  }
  assert.ok(!Object.keys(model.definitions).some(name => name.startsWith('runway.')))
})

test('domain entities reuse managed and transaction entities reuse cuid', async () => {
  const { definitions } = await loaded
  for (const name of ['Looks', 'Products', 'LookItems', 'Variants', 'Wallets', 'Purchases', 'PurchaseItems', 'WalletEntries']) {
    const entity = definitions[`cmna.ruway.${name}`]
    for (const field of ['createdAt', 'createdBy', 'modifiedAt', 'modifiedBy']) assert.ok(entity.elements[field], `${name}.${field}`)
    assert.deepEqual(entity.elements.createdBy['@cds.on.insert'], { '=': '$user' })
    assert.deepEqual(entity.elements.modifiedAt['@cds.on.update'], { '=': '$now' })
  }
  for (const name of ['Purchases', 'WalletEntries']) {
    assert.equal(definitions[`cmna.ruway.${name}`].elements.ID.type, 'cds.UUID')
    assert.ok(definitions[`cmna.ruway.${name}`].includes.includes('cuid'))
  }
})

test('catalog navigation targets catalog projections and keeps stock private', async () => {
  const { definitions } = await loaded
  assert.equal(definitions.CatalogService['@requires'], 'any')
  assert.equal(definitions.InventoryService['@requires'], 'Admin')
  for (const [entity, association, target] of [
    ['Looks', 'items', 'LookItems'],
    ['LookItems', 'look', 'Looks'],
    ['LookItems', 'product', 'Products'],
    ['Products', 'variants', 'Variants'],
    ['Variants', 'product', 'Products'],
  ]) {
    const projection = definitions[`CatalogService.${entity}`]
    assert.equal(projection['@cds.redirection.target'], true)
    assert.equal(projection.elements[association].target, `CatalogService.${target}`)
  }
  assert.ok(!definitions['CatalogService.Variants'].elements.stock)
  for (const name of ['ProductStock', 'VariantStock', 'Summary']) {
    assert.equal(definitions[`InventoryService.${name}`]['@cds.redirection.target'], false)
  }
  for (const name of ['ProductStock', 'VariantStock', 'InventorySummary']) {
    assert.equal(definitions[`cmna.ruway.${name}`]['@cds.redirection.target'], false)
  }
})

test('CSV filenames resolve to the new entities and retain the catalog data', async () => {
  const { definitions } = await loaded
  const expectedCounts = { Looks: 6, LookItems: 18, Products: 9, Variants: 45 }
  for (const [name, count] of Object.entries(expectedCounts)) {
    const file = `cmna.ruway-${name}.csv`
    assert.ok(definitions[file.replace('.csv', '').replaceAll('-', '.')])
    const [, ...rows] = cds.parse.csv(readFileSync(`db/data/${file}`, 'utf8'))
    assert.equal(rows.length, count, name)
  }
  assert.ok(!readdirSync('db/data').some(name => name.startsWith('runway-')))
})
