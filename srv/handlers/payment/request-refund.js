const { INSERT } = require('@sap/cds').ql
const { ACTIVITY_KIND, REQUEST_STATUS } = require('../../constants/shop')
const { isClosed } = require('../../domain/order')
const { fingerprint } = require('../../utils/idempotency')

function createRefundRequestHandler({ Purchases, orders, isReplay }) {
  return async function requestRefund(req) {
    const { ID, orderID } = req.data
    const reason = req.data.reason?.trim()
    const requestHash = fingerprint({ orderID, reason })

    if (await isReplay(req, ACTIVITY_KIND.REFUND, requestHash)) {
      return ID
    }

    const order = await orders.findOrderFor(req, orderID, true)
    if (isClosed(order) || Number(order.paidAmount) <= Number(order.refundedAmount)) {
      req.reject(409, 'This order has no refundable payment.')
    }
    if (await orders.findPendingRequest(orderID)) {
      req.reject(409, 'Wait for the pending payment or refund request to be processed.')
    }

    await INSERT.into(Purchases).entries({
      ID, owner: order.owner, orderID, kind: ACTIVITY_KIND.REFUND, status: REQUEST_STATUS.PENDING,
      amount: Number(order.paidAmount) - Number(order.refundedAmount), reason, requestHash, requestedBy: req.user.id,
    })

    return ID
  }
}

module.exports = { createRefundRequestHandler }
