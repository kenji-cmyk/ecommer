const { PRICING } = require('../constants/shop')
const { depositFor } = require('../domain/pricing')

function createCartHandlers({ pricing }) {
  async function quote(req) {
    return (await pricing.priceCart(req)).total
  }

  async function checkoutQuote(req) {
    const { total } = await pricing.priceCart(req)
    return { totalCents: total, depositCents: depositFor(total), depositPercent: PRICING.DEPOSIT_PERCENT }
  }

  return { quote, checkoutQuote }
}

module.exports = { createCartHandlers }
