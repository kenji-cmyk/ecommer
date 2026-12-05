const { INSERT } = require('@sap/cds').ql
const { ACTIVITY_KIND, ORDER_STATUS, REQUEST_STATUS, PAYMENT_MODE } = require('../../constants/shop')
const { isClosed } = require('../../domain/order')
const { fingerprint } = require('../../utils/idempotency')

function createPaymentRequestHandler({ Purchases, orders, isReplay }) {
  return async function requestPayment(req) {
    const { ID, orderID, mode } = req.data
    const requestHash = fingerprint({ orderID, mode })

    if (await isReplay(req, ACTIVITY_KIND.PAYMENT, requestHash)) {
      return ID
    }

    const order = await orders.findOrderFor(req, orderID)
    if (isClosed(order) || order.status === ORDER_STATUS.PAID) {
      req.reject(409, 'This order cannot accept another payment.')
    }
    if (await orders.findPendingRequest(orderID)) {
      req.reject(409, 'This order already has a pending payment or refund request.')
    }

    const paidAmount = Number(order.paidAmount)
    if (mode === PAYMENT_MODE.BALANCE ? paidAmount === 0 : paidAmount !== 0) {
      req.reject(400, 'Choose a valid payment stage.')
    }

    const amount = mode === PAYMENT_MODE.DEPOSIT ? Number(order.depositAmount) : Number(order.amount) - paidAmount
    if (amount < 1) {
      req.reject(409, 'There is no remaining payment.')
    }

    await INSERT.into(Purchases).entries({
      ID, owner: order.owner, orderID, kind: ACTIVITY_KIND.PAYMENT, status: REQUEST_STATUS.PENDING,
      amount, requestHash, requestedBy: req.user.id,
    })

    return ID
  }
}

module.exports = { createPaymentRequestHandler }
