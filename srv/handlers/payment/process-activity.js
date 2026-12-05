const cds = require('@sap/cds')
const { SELECT, INSERT, UPDATE } = cds.ql
const { ACTIVITY_KIND, DECISION, ORDER_STATUS, REQUEST_STATUS } = require('../../constants/shop')
const { isClosed } = require('../../domain/order')
const { processingStamp } = require('../../utils/processing-stamp')

function createActivityHandler({ Purchases, orders, payments }) {
  async function approveOrder(req, order) {
    const pending = await orders.findPendingRequest(order.ID)
    if (pending?.kind === ACTIVITY_KIND.PAYMENT) {
      await payments.processRequest(req, pending, DECISION.APPROVE)
      return
    }
    if (![ORDER_STATUS.PAID, ORDER_STATUS.PARTIALLY_PAID].includes(order.status)) {
      req.reject(409, 'No payment is awaiting approval.')
    }
  }

  async function refundOrder(req, order) {
    if (order.status === ORDER_STATUS.REFUNDED) {
      return
    }
    if (isClosed(order) || Number(order.paidAmount) <= Number(order.refundedAmount)) {
      req.reject(409, 'This order has no refundable payment.')
    }
    if (await orders.findPendingRequest(order.ID)) {
      req.reject(409, 'Process the pending request first.')
    }

    const refund = {
      ID: cds.utils.uuid(), owner: order.owner, kind: ACTIVITY_KIND.REFUND, orderID: order.ID,
      status: REQUEST_STATUS.PENDING, amount: Number(order.paidAmount) - Number(order.refundedAmount),
      reason: 'Refund initiated by administrator.', requestedBy: req.user.id,
    }
    await INSERT.into(Purchases).entries(refund)
    await payments.processRequest(req, refund, DECISION.APPROVE)
  }

  return async function processActivity(req) {
    const { ID, decision } = req.data
    const activity = ID && await SELECT.one.from(Purchases).where({ ID })

    if (!activity) {
      req.reject(404, 'Request not found.')
    }
    if (activity.kind !== ACTIVITY_KIND.ORDER) {
      return payments.processRequest(req, activity, decision)
    }

    // Existing clients can still process the order ID instead of a payment/refund request ID.
    const order = await orders.findOrderFor(req, ID, true)
    if (decision === DECISION.REJECT) {
      return orders.cancelOrder(req, order, ORDER_STATUS.REJECTED)
    }
    if (decision === DECISION.APPROVE) {
      await approveOrder(req, order)
    } else if (decision === DECISION.COMPLETE) {
      if (order.status === ORDER_STATUS.COMPLETED) return ID
      if (order.status !== ORDER_STATUS.PAID || Number(order.paidAmount) !== Number(order.amount)) {
        req.reject(409, 'Only fully paid orders can be completed.')
      }
      if (await orders.findPendingRequest(order.ID)) {
        req.reject(409, 'Process the pending request first.')
      }
      const updated = await UPDATE(Purchases).set({ status: ORDER_STATUS.COMPLETED, ...processingStamp(req) })
        .where({ ID: order.ID, status: ORDER_STATUS.PAID, paidAmount: order.paidAmount })
      if (!updated) req.reject(409, 'Order changed. Refresh and try again.')
    } else if (decision === DECISION.REFUND) {
      await refundOrder(req, order)
    } else {
      req.reject(400, 'Unknown decision.')
    }

    return ID
  }
}

module.exports = { createActivityHandler }
