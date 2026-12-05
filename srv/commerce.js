const cds = require('@sap/cds')

module.exports = class ShopService extends cds.ApplicationService {
  init() {
    const { Wallets, Purchases, PurchaseItems, Variants, Looks } = cds.entities('cmna.ruway')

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

    this.on('balance', async req => (await SELECT.one.from(Wallets).where({ owner: req.user.id }))?.balance || 0)
    this.on('quote', async req => (await priceCart(req)).total)
    this.on(['checkout', 'deposit'], async req => {
      const ID = req.data.ID
      if (!ID) req.reject(400, 'Missing request ID.')
      const owner = req.user.id
      const kind = req.event === 'checkout' ? 'order' : 'deposit'
      const existing = await SELECT.one.from(Purchases).where({ ID })
      if (existing) {
        if (existing.owner !== owner || existing.kind !== kind) req.reject(409, 'Request ID already used.')
        return ID
      }
      let amount = Number(req.data.cents)
      let lines = []
      if (kind === 'deposit') {
        if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100000000) req.reject(400, 'Enter a deposit between $0.01 and $1,000,000.')
      } else {
        const cart = await priceCart(req)
        amount = cart.total
        lines = cart.lines
        if (req.data.expectedCents == null || Number(req.data.expectedCents) !== amount) req.reject(409, 'Cart price changed. Refresh the total.')
      }
      await INSERT.into(Purchases).entries({ ID, owner, kind, amount, status: 'pending', createdAt: new Date().toISOString() })
      for (const line of lines.sort((a, b) => a.variantID.localeCompare(b.variantID))) {
        const changed = await UPDATE(Variants).set({ stock: { '-=': line.quantity } }).where({ ID: line.variantID, stock: { '>=': line.quantity } })
        if (!changed) req.reject(409, 'A selected size has insufficient stock.')
      }
      if (lines.length) await INSERT.into(PurchaseItems).entries(lines.map(line => ({ ...line, purchase_ID: ID })))
      return ID
    })

    this.on('processActivity', async req => {
      const { ID, decision } = req.data
      const row = ID && await SELECT.one.from(Purchases).where({ ID })
      if (!row) req.reject(404, 'Request not found.')
      const target = decision === 'approve' ? (row.kind === 'order' ? 'paid' : 'credited')
        : decision === 'reject' ? 'rejected' : decision === 'refund' && row.kind === 'order' ? 'refunded' : null
      if (!target) req.reject(400, 'Unknown decision.')
      if (row.status === target) return ID
      const previous = target === 'refunded' ? 'paid' : 'pending'
      const updated = await UPDATE(Purchases).set({ status: target, processedBy: req.user.id }).where({ ID, status: previous })
      if (!updated) req.reject(409, 'This request has already been processed.')
      const { owner, amount } = row
      if (target === 'paid') {
        const debited = await UPDATE(Wallets).set({ balance: { '-=': amount } }).where({ owner, balance: { '>=': amount } })
        if (!debited) req.reject(409, 'Insufficient wallet balance.')
      }
      if (target === 'credited' || target === 'refunded') {
        const credited = await UPDATE(Wallets).set({ balance: { '+=': amount } }).where({ owner })
        if (!credited) await INSERT.into(Wallets).entries({ owner, balance: amount })
      }
      if (row.kind === 'order' && ['rejected', 'refunded'].includes(target)) {
        const lines = await SELECT.from(PurchaseItems).where({ purchase_ID: ID }).orderBy('variantID')
        for (const line of lines) await UPDATE(Variants).set({ stock: { '+=': line.quantity } }).where({ ID: line.variantID })
      }
      return ID
    })
    return super.init()
  }
}
