const cds = require('@sap/cds')
const { createHash, randomUUID } = require('node:crypto')
const DEPOSIT_PERCENT = 50

module.exports = class ShopService extends cds.ApplicationService {
  init() {
    const { Wallets, Purchases, PurchaseItems, WalletEntries, Variants, Looks } = cds.entities('cmna.ruway')

    async function priceCart(req) {
      const items = req.data.items
      if (!Array.isArray(items) || !items.length || items.length > 50 ||
        items.some(i => !i?.id || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 20) ||
        new Set(items.map(i => i.id)).size !== items.length) req.reject(400, 'Invalid cart quantities.')
      const variants = await SELECT.from(Variants).columns('ID', 'size', 'stock', 'product_ID',
        'product.name as name', 'product.price as price').where({ ID: { in: items.map(i => i.id) } })
      const remaining = new Map()
      let total = 0
      const lines = items.map(({ id, quantity }) => {
        const v = variants.find(v => v.ID === id)
        if (!v || v.stock < quantity) req.reject(409, 'A selected size has insufficient stock.')
        const unitCents = Math.round(Number(v.price) * 100)
        total += unitCents * quantity
        remaining.set(v.product_ID, (remaining.get(v.product_ID) || 0) + quantity)
        return { variantID: id, name: v.name, size: v.size, quantity, unitCents }
      })
      const looks = await SELECT.from(Looks, l => {
        l.discountPercent; l.items(i => { i.product_ID; i.product(p => { p.price }) })
      }).orderBy('position', 'ID')
      for (const look of looks) {
        const needs = new Map()
        let bundle = 0
        for (const item of look.items) {
          needs.set(item.product_ID, (needs.get(item.product_ID) || 0) + 1)
          bundle += Math.round(Number(item.product.price) * 100)
        }
        if (!needs.size) continue
        const count = Math.min(...Array.from(needs, ([id, n]) => Math.floor((remaining.get(id) || 0) / n)))
        if (!count) continue
        total -= count * (bundle - Math.round(bundle * (100 - look.discountPercent) / 100))
        for (const [id, n] of needs) remaining.set(id, remaining.get(id) - n * count)
      }
      return { total, lines }
    }

    const now = () => new Date().toISOString()
    const closed = row => ['cancelled', 'rejected', 'refunded'].includes(row.status)
    const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
    const stamp = req => ({ processedBy: req.user.id, processedAt: now() })

    async function replay(req, kind, fingerprint) {
      if (!req.data.ID) req.reject(400, 'Missing request ID.')
      const existing = await SELECT.one.from(Purchases).where({ ID: req.data.ID })
      if (!existing) return false
      if ((existing.requestedBy || existing.owner) !== req.user.id || existing.kind !== kind ||
          existing.requestHash !== fingerprint) req.reject(409, 'Request ID already used for different details.')
      return true
    }

    async function orderFor(req, ID, allowAdmin = false) {
      const row = ID && await SELECT.one.from(Purchases).where({ ID, kind: 'order' }).forUpdate()
      if (!row || (row.owner !== req.user.id && !(allowAdmin && req.user.is('Admin')))) req.reject(404, 'Order not found.')
      return row
    }

    async function pendingRequest(orderID) {
      return SELECT.one.from(Purchases).where({ orderID, status: 'pending', kind: { in: ['payment', 'refund'] } })
    }

    async function restoreStock(ID) {
      const lines = await SELECT.from(PurchaseItems).where({ purchase_ID: ID }).orderBy('variantID')
      for (const line of lines) await UPDATE(Variants).set({ stock: { '+=': line.quantity } }).where({ ID: line.variantID })
    }

    async function changeWallet(req, row, signedAmount) {
      const owner = row.owner
      if (signedAmount < 0) {
        const debited = await UPDATE(Wallets).set({ balance: { '-=': -signedAmount } }).where({ owner, balance: { '>=': -signedAmount } })
        if (!debited) req.reject(409, 'Insufficient wallet balance. Top up the wallet before approval.')
      } else {
        const credited = await UPDATE(Wallets).set({ balance: { '+=': signedAmount } }).where({ owner })
        if (!credited) await INSERT.into(Wallets).entries({ owner, balance: signedAmount })
      }
      const wallet = await SELECT.one.from(Wallets).where({ owner })
      await INSERT.into(WalletEntries).entries({ ID: randomUUID(), owner, activityID: row.ID,
        kind: row.kind, amount: signedAmount, balanceAfter: wallet.balance, createdAt: now() })
    }

    async function cancel(req, row, status = 'cancelled') {
      if (row.status === status) return row.ID
      if (closed(row) || Number(row.paidAmount) > 0) req.reject(409, 'A paid order must be refunded before it can be closed.')
      const updated = await UPDATE(Purchases).set({ status, ...stamp(req) }).where({ ID: row.ID, status: row.status, paidAmount: 0 })
      if (!updated) req.reject(409, 'Order changed. Refresh and try again.')
      await UPDATE(Purchases).set({ status: 'cancelled', ...stamp(req) }).where({ orderID: row.ID, status: 'pending' })
      await restoreStock(row.ID)
      return row.ID
    }

    async function processRequest(req, request, decision) {
      if (!['approve', 'reject'].includes(decision)) req.reject(400, 'Unknown decision.')
      const target = decision === 'reject' ? 'rejected' : ({ deposit: 'credited', payment: 'paid', refund: 'refunded' })[request.kind]
      if (!target) req.reject(400, 'This activity cannot be processed.')
      // Lock the parent first for every order operation to serialize payment, cancellation and refund.
      const order = request.orderID ? await orderFor(req, request.orderID, true) : null
      const current = await SELECT.one.from(Purchases).where({ ID: request.ID }).forUpdate()
      if (current.status === target) return request.ID
      if (current.status !== 'pending') req.reject(409, 'This request has already been processed.')
      const amount = Number(current.amount)
      if (order && closed(order)) req.reject(409, 'This order is closed.')
      const updated = await UPDATE(Purchases).set({ status: target, ...stamp(req) }).where({ ID: current.ID, status: 'pending' })
      if (!updated) req.reject(409, 'This request has already been processed.')
      if (decision === 'reject') return request.ID
      if (current.kind === 'deposit') await changeWallet(req, current, amount)
      else if (current.kind === 'payment') {
        if (!order || amount <= 0 || Number(order.paidAmount) + amount > Number(order.amount)) req.reject(409, 'Payment exceeds the remaining order balance.')
        const paidAmount = Number(order.paidAmount) + amount
        const changed = await UPDATE(Purchases).set({ paidAmount, status: paidAmount === Number(order.amount) ? 'paid' : 'partially_paid', ...stamp(req) })
          .where({ ID: order.ID, status: order.status, paidAmount: order.paidAmount })
        if (!changed) req.reject(409, 'Order changed. Refresh and try again.')
        await changeWallet(req, current, -amount)
      } else {
        if (!order || amount <= 0 || amount !== Number(order.paidAmount) - Number(order.refundedAmount)) req.reject(409, 'The refundable amount changed.')
        const changed = await UPDATE(Purchases).set({ refundedAmount: Number(order.refundedAmount) + amount, status: 'refunded', ...stamp(req) })
          .where({ ID: order.ID, status: order.status, refundedAmount: order.refundedAmount })
        if (!changed) req.reject(409, 'Order changed. Refresh and try again.')
        await changeWallet(req, current, amount)
        await restoreStock(order.ID)
      }
      return request.ID
    }

    this.on('balance', async req => (await SELECT.one.from(Wallets).where({ owner: req.user.id }))?.balance || 0)
    this.on('quote', async req => (await priceCart(req)).total)
    this.on('checkoutQuote', async req => {
      const { total } = await priceCart(req)
      return { totalCents: total, depositCents: Math.ceil(total * DEPOSIT_PERCENT / 100), depositPercent: DEPOSIT_PERCENT }
    })

    this.on('checkout', async req => {
      const { ID, items, expectedCents } = req.data
      const paymentPlan = req.data.paymentPlan || 'full'
      if (!['deposit', 'full'].includes(paymentPlan)) req.reject(400, 'Choose a deposit or full payment.')
      if (!Array.isArray(items) || items.some(i => !i?.id || !Number.isInteger(i.quantity))) req.reject(400, 'Invalid cart quantities.')
      const requestHash = hash({ items: [...items].map(i => ({ id: i.id, quantity: i.quantity })).sort((a, b) => a.id.localeCompare(b.id)), expectedCents: Number(expectedCents), paymentPlan })
      if (await replay(req, 'order', requestHash)) return ID
      const { total: amount, lines } = await priceCart(req)
      if (expectedCents == null || Number(expectedCents) !== amount) req.reject(409, 'Cart price changed. Refresh the total.')
      if (!Number.isSafeInteger(amount) || amount < 1) req.reject(400, 'Order total must be positive.')
      const depositAmount = Math.ceil(amount * DEPOSIT_PERCENT / 100)
      const owner = req.user.id
      await INSERT.into(Purchases).entries({ ID, owner, kind: 'order', amount, paymentPlan, depositAmount,
        status: 'pending', requestHash, requestedBy: owner, createdAt: now() })
      for (const line of lines.sort((a, b) => a.variantID.localeCompare(b.variantID))) {
        const changed = await UPDATE(Variants).set({ stock: { '-=': line.quantity } }).where({ ID: line.variantID, stock: { '>=': line.quantity } })
        if (!changed) req.reject(409, 'A selected size has insufficient stock.')
      }
      await INSERT.into(PurchaseItems).entries(lines.map(line => ({ ...line, purchase_ID: ID })))
      await INSERT.into(Purchases).entries({ ID: randomUUID(), owner, kind: 'payment', orderID: ID,
        amount: paymentPlan === 'deposit' ? depositAmount : amount, status: 'pending', requestedBy: owner, createdAt: now() })
      return ID
    })

    this.on('deposit', async req => {
      const { ID } = req.data
      const amount = Number(req.data.cents)
      if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100000000) req.reject(400, 'Enter a top-up between $0.01 and $1,000,000.')
      const requestHash = hash({ amount })
      if (await replay(req, 'deposit', requestHash)) return ID
      await INSERT.into(Purchases).entries({ ID, owner: req.user.id, kind: 'deposit', amount, status: 'pending',
        requestHash, requestedBy: req.user.id, createdAt: now() })
      return ID
    })

    this.on('requestPayment', async req => {
      const { ID, orderID, mode } = req.data
      const requestHash = hash({ orderID, mode })
      if (await replay(req, 'payment', requestHash)) return ID
      const order = await orderFor(req, orderID)
      if (closed(order) || order.status === 'paid') req.reject(409, 'This order cannot accept another payment.')
      if (await pendingRequest(orderID)) req.reject(409, 'This order already has a pending payment or refund request.')
      const paid = Number(order.paidAmount)
      if (!['deposit', 'full', 'balance'].includes(mode) || (mode === 'balance' ? paid === 0 : paid !== 0)) req.reject(400, 'Choose a valid payment stage.')
      const amount = mode === 'deposit' ? Number(order.depositAmount) : Number(order.amount) - paid
      if (amount < 1) req.reject(409, 'There is no remaining payment.')
      await INSERT.into(Purchases).entries({ ID, owner: order.owner, orderID, kind: 'payment', status: 'pending',
        amount, requestHash, requestedBy: req.user.id, createdAt: now() })
      return ID
    })

    this.on('requestRefund', async req => {
      const { ID, orderID } = req.data
      const reason = req.data.reason?.trim()
      if (!reason || reason.length > 500) req.reject(400, 'Enter a refund reason of up to 500 characters.')
      const requestHash = hash({ orderID, reason })
      if (await replay(req, 'refund', requestHash)) return ID
      const order = await orderFor(req, orderID, true)
      if (closed(order) || Number(order.paidAmount) <= Number(order.refundedAmount)) req.reject(409, 'This order has no refundable payment.')
      if (await pendingRequest(orderID)) req.reject(409, 'Wait for the pending payment or refund request to be processed.')
      await INSERT.into(Purchases).entries({ ID, owner: order.owner, orderID, kind: 'refund', status: 'pending',
        amount: Number(order.paidAmount) - Number(order.refundedAmount), reason, requestHash, requestedBy: req.user.id, createdAt: now() })
      return ID
    })

    this.on('cancelOrder', async req => cancel(req, await orderFor(req, req.data.ID)))

    this.on('processActivity', async req => {
      const { ID, decision } = req.data
      const row = ID && await SELECT.one.from(Purchases).where({ ID })
      if (!row) req.reject(404, 'Request not found.')
      if (row.kind !== 'order') return processRequest(req, row, decision)
      // Keep the original admin API compatible for already-created orders.
      const order = await orderFor(req, ID, true)
      if (decision === 'reject') return cancel(req, order, 'rejected')
      if (decision === 'approve') {
        const request = await pendingRequest(ID)
        if (request?.kind === 'payment') await processRequest(req, request, 'approve')
        else if (!['paid', 'partially_paid'].includes(order.status)) req.reject(409, 'No payment is awaiting approval.')
      } else if (decision === 'refund') {
        if (order.status === 'refunded') return ID
        if (closed(order) || Number(order.paidAmount) <= Number(order.refundedAmount)) req.reject(409, 'This order has no refundable payment.')
        if (await pendingRequest(ID)) req.reject(409, 'Process the pending request first.')
        const refund = { ID: randomUUID(), owner: order.owner, kind: 'refund', orderID: ID, status: 'pending',
          amount: Number(order.paidAmount) - Number(order.refundedAmount), reason: 'Refund initiated by administrator.', requestedBy: req.user.id, createdAt: now() }
        await INSERT.into(Purchases).entries(refund)
        await processRequest(req, refund, 'approve')
      } else req.reject(400, 'Unknown decision.')
      return ID
    })
    return super.init()
  }
}
