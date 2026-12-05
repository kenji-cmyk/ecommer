const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const Database = require('better-sqlite3')
const fixture = require('./helpers/shop-fixture.cjs')
const { normalizeDatabaseError } = require('../srv/lib/service-errors')

test('database constraint errors have stable API codes without SQL details', () => {
  const db = new Database(':memory:')
  try {
    db.pragma('foreign_keys = ON')
    db.exec(`CREATE TABLE parents (ID TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, count INTEGER CHECK (count >= 0));
      CREATE TABLE children (parent TEXT REFERENCES parents(ID));
      INSERT INTO parents VALUES ('one', 'Original', 1)`)
    for (const [sql, status, code] of [
      ["INSERT INTO parents VALUES ('one', 'Another', 1)", 409, 'RESOURCE_CONFLICT'],
      ["INSERT INTO parents VALUES ('two', 'Original', 1)", 409, 'RESOURCE_CONFLICT'],
      ["INSERT INTO parents VALUES ('two', NULL, 1)", 400, 'INVALID_RECORD'],
      ["INSERT INTO parents VALUES ('two', 'Another', -1)", 400, 'INVALID_RECORD'],
      ["INSERT INTO children VALUES ('missing')", 409, 'REFERENCE_CONFLICT'],
    ]) {
      assert.throws(() => db.exec(sql), error => {
        normalizeDatabaseError(error)
        assert.equal(error.status, status); assert.equal(error.code, code)
        assert.doesNotMatch(error.message, /parents|children|INSERT|SQLITE/)
        return true
      })
    }
    const businessError = Object.assign(new Error('Insufficient wallet balance.'), { status: 409, code: '409' })
    normalizeDatabaseError(businessError)
    assert.equal(businessError.message, 'Insufficient wallet balance.')
  } finally { db.close() }
})

test('deposit, balance payment, refund and wallet accounting', { timeout: 30000 }, async t => {
  const { shop, items, stock, filename, base, cookies } = await fixture(t)
  const activity = () => shop('buyer', 'Activity?$expand=items')
  const balance = async () => Number(await shop('buyer', 'balance()'))
  const ledger = () => shop('buyer', 'Ledger')
  const decide = (ID, decision = 'approve', status = 200) => shop('admin', 'processActivity', { ID, decision }, status)
  const orderBy = async ID => (await activity()).find(row => row.ID === ID)
  const requests = async ID => (await activity()).filter(row => row.orderID === ID)
  const quote = await shop('buyer', 'checkoutQuote', { items })
  const total = Number(quote.totalCents), half = Number(quote.depositCents)
  assert.equal(Number(quote.depositPercent), 50)
  assert.equal(half, Math.ceil(total / 2))
  const initialStock = await stock()
  const create = async (paymentPlan = 'deposit') => {
    const ID = randomUUID()
    const payload = { ID, items, expectedCents: total, paymentPlan }
    await shop('buyer', 'checkout', payload)
    return { ID, payload, payment: (await requests(ID)).find(row => row.kind === 'payment') }
  }
  await t.test('top-up approvals and replay protection', async () => {
    const ID = randomUUID()
    await shop('buyer', 'deposit', { ID, cents: total * 10 })
    const original = (await activity()).find(row => row.ID === ID)
    assert.equal(original.createdBy, 'buyer')
    assert.equal(original.modifiedBy, 'buyer')
    assert.ok(original.createdAt && original.modifiedAt)
    assert.equal(Object.hasOwn(original, 'requestHash'), false)
    assert.equal(await balance(), 0)
    await shop('buyer', 'deposit', { ID, cents: total * 10 })
    await shop('buyer', 'deposit', { ID, cents: total * 10 + 1 }, 409)
    await shop('other', 'deposit', { ID, cents: total * 10 }, 409)
    await decide(ID); await decide(ID)
    const processed = (await activity()).find(row => row.ID === ID)
    assert.equal(processed.createdAt, original.createdAt)
    assert.equal(processed.createdBy, 'buyer')
    assert.equal(processed.modifiedBy, 'admin')
    const entry = (await ledger())[0]
    assert.match(entry.ID, /^[a-f0-9-]{36}$/i)
    assert.equal(entry.createdBy, 'admin')
    assert.ok(entry.createdAt && entry.modifiedAt)
    assert.equal(await balance(), total * 10)
    assert.equal((await ledger()).length, 1)
    const topupQuery = `Activity?$filter=ID%20eq%20${ID}%20and%20kind%20eq%20'deposit'`
    const entryQuery = `Ledger?$filter=ID%20eq%20${entry.ID}`
    assert.equal((await shop('buyer', topupQuery))[0].ID, ID)
    assert.equal((await shop('buyer', entryQuery))[0].ID, entry.ID)
    assert.equal((await shop('other', topupQuery)).length, 0)
    assert.equal((await shop('other', entryQuery)).length, 0)
    await decide(ID, 'reject', 409)
  })
  await t.test('CDS annotations validate required fields, amounts, quantities and enum values', async () => {
    const invalid = [
      ['deposit', { cents: 100 }], ['deposit', { ID: randomUUID() }],
      ['deposit', { ID: randomUUID(), cents: 0 }], ['deposit', { ID: randomUUID(), cents: 100000001 }],
      ['checkout', { ID: randomUUID(), items, expectedCents: total, paymentPlan: 'invalid' }],
      ['checkoutQuote', { items: [{ id: items[0].id, quantity: 21 }] }],
      ['checkoutQuote', { items: [{ id: items[0].id, quantity: 0 }] }],
      ['checkoutQuote', { items: [{ id: items[0].id }] }],
      ['checkoutQuote', { items: [{ quantity: 1 }] }],
      ['requestPayment', { ID: randomUUID(), orderID: randomUUID(), mode: 'invalid' }],
      ['requestRefund', { ID: randomUUID(), orderID: randomUUID(), reason: ' ' }],
    ]
    const before = await activity(), funds = await balance()
    for (const [path, body] of invalid) {
      const result = await shop('buyer', path, body, 400)
      assert.ok(result.error.target || result.error.details?.some(error => error.target), JSON.stringify(result))
    }
    const invalidDecision = await shop('admin', 'processActivity', { ID: randomUUID(), decision: 'invalid' }, 400)
    assert.equal(invalidDecision.error.target, 'decision')
    assert.equal((await activity()).length, before.length)
    assert.equal(await balance(), funds)
  })
  await t.test('50% deposit then remainder, followed by a full refund', async () => {
    const before = await balance(), { ID, payload, payment } = await create()
    assert.equal(Number(payment.amount), half)
    assert.equal(await stock(), initialStock - 1)
    assert.equal(await balance(), before - half)
    await shop('buyer', 'checkout', payload)
    assert.equal(await balance(), before - half)
    await shop('buyer', 'checkout', { ...payload, paymentPlan: 'full' }, 409)
    await shop('buyer', 'checkout', { ...payload, items: [{ ...items[0], quantity: 2 }] }, 409)
    assert.equal((await requests(ID)).length, 1)
    await shop('buyer', 'requestPayment', { ID: randomUUID(), orderID: ID, mode: 'full' }, 409)
    await shop('buyer', 'processActivity', { ID: payment.ID, decision: 'approve' }, 403)
    await decide(payment.ID); await decide(payment.ID)
    assert.equal(await balance(), before - half)
    let order = await orderBy(ID)
    assert.equal(order.status, 'partially_paid'); assert.equal(Number(order.paidAmount), half)
    await shop('buyer', 'cancelOrder', { ID }, 409)
    await shop('buyer', 'requestPayment', { ID: randomUUID(), orderID: ID, mode: 'deposit' }, 400)
    const paymentID = randomUUID(), body = { ID: paymentID, orderID: ID, mode: 'balance' }
    await shop('buyer', 'requestPayment', body); await shop('buyer', 'requestPayment', body)
    await shop('buyer', 'requestRefund', { ID: randomUUID(), orderID: ID, reason: 'Changed my mind' }, 409)
    await decide(paymentID); await decide(paymentID)
    order = await orderBy(ID)
    assert.equal(order.status, 'paid'); assert.equal(Number(order.paidAmount), total)
    assert.equal(await balance(), before - total)
    const refund = { ID: randomUUID(), orderID: ID, reason: 'Return the complete order' }
    await shop('buyer', 'requestRefund', refund); await shop('buyer', 'requestRefund', refund)
    await shop('buyer', 'requestRefund', { ...refund, reason: 'Different request' }, 409)
    await shop('buyer', 'requestRefund', { ...refund, ID: randomUUID() }, 409)
    assert.equal(await balance(), before - total)
    await Promise.all([decide(refund.ID), decide(refund.ID)])
    order = await orderBy(ID)
    assert.equal(order.status, 'refunded'); assert.equal(Number(order.refundedAmount), total)
    assert.equal(await balance(), before); assert.equal(await stock(), initialStock)
    await shop('buyer', 'requestPayment', { ID: randomUUID(), orderID: ID, mode: 'balance' }, 409)
    await shop('buyer', 'requestRefund', { ...refund, ID: randomUUID() }, 409)
    const entries = await ledger()
    assert.equal(entries.filter(e => e.activityID === payment.ID).length, 1)
    assert.equal(entries.filter(e => e.activityID === paymentID).length, 1)
    assert.equal(entries.filter(e => e.activityID === refund.ID).length, 1)
  })
  await t.test('refunding a deposit returns only money actually paid; rejected refunds can be requested again', async () => {
    const before = await balance(), { ID, payment } = await create()
    await decide(payment.ID)
    const first = { ID: randomUUID(), orderID: ID, reason: 'Please cancel my reservation' }
    await shop('buyer', 'requestRefund', first); await decide(first.ID, 'reject'); await decide(first.ID, 'reject')
    assert.equal((await orderBy(ID)).status, 'partially_paid')
    assert.equal(await balance(), before - half); assert.equal(await stock(), initialStock - 1)
    const second = { ...first, ID: randomUUID() }
    await shop('buyer', 'requestRefund', second)
    assert.equal(Number((await requests(ID)).find(row => row.ID === second.ID).amount), half)
    await decide(second.ID)
    assert.equal(Number((await orderBy(ID)).refundedAmount), half)
    assert.equal(await balance(), before); assert.equal(await stock(), initialStock)
  })
  await t.test('unpaid cancellation releases stock once and invalidates pending payments', async () => {
    const before = await balance(), { ID, payment } = await create()
    assert.equal(await balance(), before - half)
    await shop('other', 'cancelOrder', { ID }, 404)
    await shop('buyer', 'cancelOrder', { ID }); await shop('buyer', 'cancelOrder', { ID })
    assert.equal((await orderBy(ID)).status, 'cancelled')
    assert.equal(await stock(), initialStock); assert.equal(await balance(), before)
    await decide(payment.ID, 'approve', 409)
  })
  await t.test('full payment, rejected payment retry and concurrent approval do not double charge', async () => {
    const before = await balance(), { ID, payment } = await create('full')
    assert.equal(await balance(), before - total)
    await decide(payment.ID, 'reject'); await decide(payment.ID, 'reject')
    assert.equal(await balance(), before)
    const reversal = (await requests(ID)).find(row => row.kind === 'refund')
    assert.equal(Number((await ledger()).find(entry => entry.activityID === reversal.ID).amount), total)
    const request = { ID: randomUUID(), orderID: ID, mode: 'full' }
    await shop('buyer', 'requestPayment', request)
    await Promise.all([decide(request.ID), decide(request.ID)])
    assert.equal(await balance(), before - total)
    assert.equal((await orderBy(ID)).status, 'paid')
    await decide(ID, 'refund'); await decide(ID, 'refund')
    assert.equal(await balance(), before); assert.equal(await stock(), initialStock)
  })
  await t.test('insufficient funds roll back all accounting and allow a later retry', async () => {
    const otherID = randomUUID()
    const payload = { ID: otherID, items, expectedCents: total, paymentPlan: 'deposit' }
    await shop('other', 'checkout', payload, 409)
    assert.equal(await stock(), initialStock)
    assert.equal((await shop('admin', 'Activity')).filter(row => row.ID === otherID || row.orderID === otherID).length, 0)
    assert.equal((await shop('other', 'Ledger')).length, 0)
    const topup = randomUUID()
    await shop('other', 'deposit', { ID: topup, cents: half }); await decide(topup)
    await shop('other', 'checkout', payload)
    const payment = (await shop('admin', 'Activity')).find(row => row.orderID === otherID)
    assert.equal(Number(await shop('other', 'balance()')), 0)
    await decide(payment.ID)
    assert.equal(Number(await shop('other', 'balance()')), 0)
    const refund = randomUUID()
    await shop('other', 'requestRefund', { ID: refund, orderID: otherID, reason: 'Cancel after deposit' }); await decide(refund)
    assert.equal(Number(await shop('other', 'balance()')), half); assert.equal(await stock(), initialStock)
  })
  await t.test('ownership, immutable ledger and invalid state transitions are enforced', async () => {
    const { ID, payment } = await create()
    await shop('other', 'requestPayment', { ID: randomUUID(), orderID: ID, mode: 'full' }, 404)
    await shop('other', 'requestRefund', { ID: randomUUID(), orderID: ID, reason: 'Unauthorized' }, 404)
    await shop('buyer', 'requestRefund', { ID: randomUUID(), orderID: ID, reason: ' ' }, 400)
    await shop('buyer', 'requestRefund', { ID: randomUUID(), orderID: ID, reason: 'Unpaid' }, 409)
    await shop('buyer', 'Ledger', { ID: randomUUID(), amount: 100000 }, 405)
    assert.ok((await shop('other', 'Activity')).every(row => row.owner === 'other'))
    assert.ok((await shop('other', 'Items')).every(row => row.purchase_ID !== ID))
    assert.ok((await shop('other', 'Ledger')).every(row => row.owner === 'other'))
    const beforeReject = await balance()
    await decide(ID, 'reject'); await decide(ID, 'reject')
    assert.equal(await balance(), beforeReject + half)
    await decide(payment.ID, 'approve', 409); assert.equal(await stock(), initialStock)
  })
  await t.test('cent rounding and price changes are checked by the server', async () => {
    const db = new Database(filename)
    const variant = db.prepare('SELECT product_ID FROM cmna_ruway_Variants WHERE ID = ?').get(items[0].id)
    const original = db.prepare('SELECT price FROM cmna_ruway_Products WHERE ID = ?').get(variant.product_ID).price
    try {
      db.prepare('UPDATE cmna_ruway_Products SET price = 99.99 WHERE ID = ?').run(variant.product_ID)
      const quote = await shop('buyer', 'checkoutQuote', { items: [items[0]] })
      assert.equal(Number(quote.totalCents), 9999); assert.equal(Number(quote.depositCents), 5000)
      await shop('buyer', 'checkout', { ID: randomUUID(), items: [items[0]], expectedCents: 9998, paymentPlan: 'deposit' }, 409)
      assert.equal(await stock(), initialStock)
    } finally { db.prepare('UPDATE cmna_ruway_Products SET price = ? WHERE ID = ?').run(original, variant.product_ID); db.close() }
  })
  await t.test('variant identifiers retain their exact string value through checkout', async () => {
    const db = new Database(filename)
    const source = db.prepare('SELECT * FROM cmna_ruway_Variants WHERE ID = ?').get(items[0].id)
    const id = '90000000000001.0'
    try {
      db.prepare('INSERT INTO cmna_ruway_Variants (ID, product_ID, position, size, stock) VALUES (?, ?, ?, ?, ?)')
        .run(id, source.product_ID, 999, '30.0', 10)
      const lines = [{ id, quantity: 1 }]
      const quote = await shop('buyer', 'checkoutQuote', { items: lines })
      const orderID = randomUUID()
      await shop('buyer', 'checkout', { ID: orderID, items: lines, expectedCents: Number(quote.totalCents) })
      assert.equal(db.prepare('SELECT stock FROM cmna_ruway_Variants WHERE ID = ?').get(id).stock, 9)
      assert.equal((await orderBy(orderID)).items[0].variantID, id)
      await shop('buyer', 'cancelOrder', { ID: orderID })
      assert.equal(db.prepare('SELECT stock FROM cmna_ruway_Variants WHERE ID = ?').get(id).stock, 10)
    } finally {
      db.prepare('DELETE FROM cmna_ruway_Variants WHERE ID = ?').run(id)
      db.close()
    }
  })
  await t.test('order lines retain their price and catalog images can be matched by variant', async () => {
    const { ID } = await create('full')
    const order = await orderBy(ID)
    const response = await fetch(base + '/odata/v4/catalog/Products?$expand=variants($select=ID)&$select=image')
    assert.equal(response.status, 200)
    const products = (await response.json()).value
    for (const item of order.items) {
      assert.ok(Number(item.unitCents) > 0)
      assert.ok(products.find(product => product.variants.some(variant => variant.ID === item.variantID))?.image)
    }
    await shop('buyer', 'cancelOrder', { ID })
  })
  await t.test('order detail queries return the order and requests only to authorized accounts', async () => {
    const { ID, payment } = await create('full')
    const { activityPath } = await import('../app/web-ui/src/api/activityPath.ts')
    const path = activityPath('buyer', ID)
    const buyerRows = await shop('buyer', path)
    assert.ok(buyerRows.some(row => row.ID === ID && row.items.length > 0))
    assert.ok(buyerRows.some(row => row.ID === payment.ID))
    assert.equal((await shop('other', path)).length, 0)
    assert.ok((await shop('admin', activityPath(undefined, ID))).some(row => row.ID === ID))
    await shop('buyer', 'cancelOrder', { ID })
  })
  await t.test('simultaneous approval and cancellation cannot both succeed', async () => {
    const before = await balance(), { ID, payment } = await create()
    const post = (account, path, body) => fetch(base + '/odata/v4/shop/' + path, {
      method: 'POST',
      headers: { Cookie: cookies[account], 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    })
    const responses = await Promise.all([
      post('buyer', 'cancelOrder', { ID }), post('admin', 'processActivity', { ID: payment.ID, decision: 'approve' }),
    ])
    assert.deepEqual(responses.map(row => row.status).sort(), [200, 409])
    const order = await orderBy(ID)
    if (order.status === 'cancelled') {
      assert.equal(await balance(), before); assert.equal(await stock(), initialStock)
    } else {
      assert.equal(order.status, 'partially_paid'); assert.equal(await balance(), before - half)
      assert.equal(await stock(), initialStock - 1)
      await decide(ID, 'refund'); assert.equal(await balance(), before); assert.equal(await stock(), initialStock)
    }
  })
  await t.test('only fully paid orders without pending requests can be completed and cannot be refunded', async () => {
    const before = await balance(), { ID, payment } = await create()
    await decide(ID, 'complete', 409)
    await decide(payment.ID)
    await decide(ID, 'complete', 409)
    const remaining = { ID: randomUUID(), orderID: ID, mode: 'balance' }
    await shop('buyer', 'requestPayment', remaining)
    await decide(remaining.ID)
    const refund = { ID: randomUUID(), orderID: ID, reason: 'Review before completion' }
    await shop('buyer', 'requestRefund', refund)
    await decide(ID, 'complete', 409)
    await decide(refund.ID, 'complete', 400)
    await decide(refund.ID, 'reject')
    await shop('buyer', 'processActivity', { ID, decision: 'complete' }, 403)
    await decide(ID, 'complete'); await decide(ID, 'complete')
    assert.equal((await orderBy(ID)).status, 'completed')
    await shop('buyer', 'requestRefund', { ID: randomUUID(), orderID: ID, reason: 'Too late' }, 409)
    await decide(ID, 'refund', 409)
    await shop('buyer', 'cancelOrder', { ID }, 409)
    assert.equal(await balance(), before - total)
    assert.equal(await stock(), initialStock - 1)
  })
  await t.test('completion and a concurrent refund request cannot both succeed', async () => {
    const { ID, payment } = await create('full')
    await decide(payment.ID)
    const post = (account, path, body) => fetch(base + '/odata/v4/shop/' + path, {
      method: 'POST', headers: { Cookie: cookies[account], 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const refundID = randomUUID()
    const responses = await Promise.all([
      post('admin', 'processActivity', { ID, decision: 'complete' }),
      post('buyer', 'requestRefund', { ID: refundID, orderID: ID, reason: 'Return order' }),
    ])
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 409])
    if ((await orderBy(ID)).status === 'paid') await decide(refundID)
    else assert.equal((await requests(ID)).some(row => row.ID === refundID), false)
  })
  const entries = await ledger()
  assert.equal(entries.reduce((sum, entry) => sum + Number(entry.amount), 0), await balance())
})
