const { MAX_CART_LINES } = require('../constants/shop')

// CDS validates individual fields; these checks cover the cart's structure and cross-line rules.
function validateCartShape(req) {
  const { items } = req.data
  if (!Array.isArray(items) || items.some(item => !item)) {
    req.reject(400, 'Invalid cart quantities.')
  }
}

function validateCartContents(req) {
  validateCartShape(req)
  const { items } = req.data
  const uniqueVariantCount = new Set(items.map(item => item.id)).size

  if (!items.length || items.length > MAX_CART_LINES || uniqueVariantCount !== items.length) {
    req.reject(400, 'Invalid cart quantities.')
  }
}

module.exports = { validateCartShape, validateCartContents }
