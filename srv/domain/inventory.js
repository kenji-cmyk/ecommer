const { SELECT, UPDATE } = require('@sap/cds').ql

function createInventory({ Variants, PurchaseItems }) {
  async function reserveStock(req, lines) {
    for (const line of lines.sort((left, right) => left.variantID.localeCompare(right.variantID))) {
      const changed = await UPDATE(Variants)
        .set({ stock: { '-=': line.quantity } })
        .where({ ID: line.variantID, stock: { '>=': line.quantity } })

      if (!changed) {
        req.reject(409, 'A selected size has insufficient stock.')
      }
    }
  }

  async function restoreStock(orderID) {
    const lines = await SELECT.from(PurchaseItems)
      .where({ purchase_ID: orderID })
      .orderBy('variantID')

    for (const line of lines) {
      await UPDATE(Variants)
        .set({ stock: { '+=': line.quantity } })
        .where({ ID: line.variantID })
    }
  }

  return { reserveStock, restoreStock }
}

module.exports = { createInventory }
