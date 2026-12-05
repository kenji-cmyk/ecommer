const { SELECT } = require('@sap/cds').ql
const { PRICING } = require('../constants/shop')
const { validateCartContents } = require('../utils/validation')

function toCents(price) {
  return Math.round(Number(price) * PRICING.CENTS_PER_UNIT)
}

function depositFor(total) {
  return Math.ceil(total * PRICING.DEPOSIT_PERCENT / PRICING.PERCENT_BASE)
}

function priceLines(req, items, variants) {
  const remainingQuantities = new Map()
  let total = 0

  const lines = items.map(({ id, quantity }) => {
    const variant = variants.find(variant => variant.ID === id)
    if (!variant || variant.stock < quantity) {
      req.reject(409, 'A selected size has insufficient stock.')
    }

    const unitCents = toCents(variant.price)
    total += unitCents * quantity
    remainingQuantities.set(variant.product_ID, (remainingQuantities.get(variant.product_ID) || 0) + quantity)

    return { variantID: id, name: variant.name, size: variant.size, quantity, unitCents }
  })

  return { total, lines, remainingQuantities }
}

function applyBundleDiscounts(total, remainingQuantities, looks) {
  // Consume complete looks in catalog order; changing that order changes overlapping bundle discounts.
  for (const look of looks) {
    const requiredQuantities = new Map()
    let bundleCents = 0

    for (const item of look.items) {
      requiredQuantities.set(item.product_ID, (requiredQuantities.get(item.product_ID) || 0) + 1)
      bundleCents += toCents(item.product.price)
    }

    if (!requiredQuantities.size) {
      continue
    }

    const bundleCount = Math.min(...Array.from(requiredQuantities, ([productID, quantity]) =>
      Math.floor((remainingQuantities.get(productID) || 0) / quantity)))
    if (!bundleCount) {
      continue
    }

    const discountedCents = Math.round(bundleCents * (PRICING.PERCENT_BASE - look.discountPercent) / PRICING.PERCENT_BASE)
    total -= bundleCount * (bundleCents - discountedCents)

    for (const [productID, quantity] of requiredQuantities) {
      remainingQuantities.set(productID, remainingQuantities.get(productID) - quantity * bundleCount)
    }
  }

  return total
}

function createPricing({ Variants, Looks }) {
  async function priceCart(req) {
    validateCartContents(req)
    const { items } = req.data
    const variants = await SELECT.from(Variants)
      .columns('ID', 'size', 'stock', 'product_ID', 'product.name as name', 'product.price as price')
      .where({ ID: { in: items.map(item => item.id) } })

    const { total, lines, remainingQuantities } = priceLines(req, items, variants)
    const looks = await SELECT.from(Looks, look => {
      look.discountPercent
      look.items(item => {
        item.product_ID
        item.product(product => { product.price })
      })
    }).orderBy('position', 'ID')

    return { total: applyBundleDiscounts(total, remainingQuantities, looks), lines }
  }

  return { priceCart }
}

module.exports = { createPricing, depositFor }
