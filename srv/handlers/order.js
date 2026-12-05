const cds = require('@sap/cds')
const { INSERT } = cds.ql
const { ACTIVITY_KIND, ORDER_STATUS, REQUEST_STATUS, PAYMENT_PLAN } = require('../constants/shop')
const { depositFor } = require('../domain/pricing')
const { fingerprint } = require('../utils/idempotency')
const { validateCartShape } = require('../utils/validation')

function createOrderHandlers({ Purchases, PurchaseItems, pricing, inventory, orders, wallet, isReplay }) {
  async function checkout(req) {
    const { ID, items, expectedCents } = req.data
    const paymentPlan = req.data.paymentPlan || PAYMENT_PLAN.FULL
    validateCartShape(req)

    const requestHash = fingerprint({
      items: [...items].map(item => ({ id: item.id, quantity: item.quantity }))
        .sort((left, right) => left.id.localeCompare(right.id)),
      expectedCents: Number(expectedCents),
      paymentPlan,
    })

    // Replay before repricing: the original checkout has already reserved its stock.
    if (await isReplay(req, ACTIVITY_KIND.ORDER, requestHash)) {
      return ID
    }

    const { total: amount, lines } = await pricing.priceCart(req)
    if (Number(expectedCents) !== amount) {
      req.reject(409, 'Cart price changed. Refresh the total.')
    }
    if (!Number.isSafeInteger(amount) || amount < 1) {
      req.reject(400, 'Order total must be positive.')
    }

    const depositAmount = depositFor(amount)
    const owner = req.user.id
    await INSERT.into(Purchases).entries({
      ID, owner, kind: ACTIVITY_KIND.ORDER, amount, paymentPlan, depositAmount,
      status: ORDER_STATUS.PENDING, requestHash, requestedBy: owner,
    })

    await inventory.reserveStock(req, lines)
    await INSERT.into(PurchaseItems).entries(lines.map(line => ({ ...line, purchase_ID: ID })))
    const payment = {
      ID: cds.utils.uuid(), owner, kind: ACTIVITY_KIND.PAYMENT, orderID: ID,
      amount: paymentPlan === PAYMENT_PLAN.DEPOSIT ? depositAmount : amount,
      status: REQUEST_STATUS.PENDING, requestedBy: owner,
    }
    await INSERT.into(Purchases).entries(payment)
    await wallet.applyMovement(req, payment, -payment.amount)

    return ID
  }

  async function cancelOrder(req) {
    const order = await orders.findOrderFor(req, req.data.ID)
    return orders.cancelOrder(req, order)
  }

  return { checkout, cancelOrder }
}

module.exports = { createOrderHandlers }
