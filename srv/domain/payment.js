const cds = require('@sap/cds')
const { SELECT, INSERT, UPDATE } = cds.ql
const { ACTIVITY_KIND, DECISION, ORDER_STATUS, REQUEST_STATUS } = require('../constants/shop')
const { isClosed } = require('./order')
const { processingStamp } = require('../utils/processing-stamp')

const APPROVED_STATUS = Object.freeze({
  [ACTIVITY_KIND.DEPOSIT]: REQUEST_STATUS.CREDITED,
  [ACTIVITY_KIND.PAYMENT]: REQUEST_STATUS.PAID,
  [ACTIVITY_KIND.REFUND]: REQUEST_STATUS.REFUNDED,
})

function createPayments({ Purchases, WalletEntries, orders, wallet, inventory }) {
  async function collectPayment(req, payment, order, amount) {
    if (!order || amount <= 0 || Number(order.paidAmount) + amount > Number(order.amount)) {
      req.reject(409, 'Payment exceeds the remaining order balance.')
    }

    const paidAmount = Number(order.paidAmount) + amount
    const status = paidAmount === Number(order.amount) ? ORDER_STATUS.PAID : ORDER_STATUS.PARTIALLY_PAID
    const changed = await UPDATE(Purchases)
      .set({ paidAmount, status, ...processingStamp(req) })
      .where({ ID: order.ID, status: order.status, paidAmount: order.paidAmount })

    if (!changed) {
      req.reject(409, 'Order changed. Refresh and try again.')
    }

    const reserved = await SELECT.one.from(WalletEntries).where({ activityID: payment.ID, kind: ACTIVITY_KIND.PAYMENT })
    if (!reserved) await wallet.applyMovement(req, payment, -amount)
  }

  async function refundPayment(req, refund, order, amount) {
    if (!order || amount <= 0 || amount !== Number(order.paidAmount) - Number(order.refundedAmount)) {
      req.reject(409, 'The refundable amount changed.')
    }

    const changed = await UPDATE(Purchases)
      .set({ refundedAmount: Number(order.refundedAmount) + amount, status: ORDER_STATUS.REFUNDED, ...processingStamp(req) })
      .where({ ID: order.ID, status: order.status, refundedAmount: order.refundedAmount })

    if (!changed) {
      req.reject(409, 'Order changed. Refresh and try again.')
    }

    await wallet.applyMovement(req, refund, amount)
    await inventory.restoreStock(order.ID)
  }

  async function processRequest(req, request, decision) {
    if (![DECISION.APPROVE, DECISION.REJECT].includes(decision)) {
      req.reject(400, 'Approve or reject this request.')
    }

    const targetStatus = decision === DECISION.REJECT ? REQUEST_STATUS.REJECTED : APPROVED_STATUS[request.kind]
    if (!targetStatus) {
      req.reject(400, 'This activity cannot be processed.')
    }

    // Preserve parent-first locking across payment, cancellation and refund to avoid conflicting approvals.
    const order = request.orderID ? await orders.findOrderFor(req, request.orderID, true) : null
    const current = await SELECT.one.from(Purchases)
      .where({ ID: request.ID })
      .forUpdate()

    if (current.status === targetStatus) {
      return request.ID
    }
    if (current.status !== REQUEST_STATUS.PENDING) {
      req.reject(409, 'This request has already been processed.')
    }

    const amount = Number(current.amount)
    if (order && isClosed(order)) {
      req.reject(409, 'This order is closed.')
    }

    const updated = await UPDATE(Purchases)
      .set({ status: targetStatus, ...processingStamp(req) })
      .where({ ID: current.ID, status: REQUEST_STATUS.PENDING })

    if (!updated) {
      req.reject(409, 'This request has already been processed.')
    }
    if (decision === DECISION.REJECT) {
      const reserved = current.kind === ACTIVITY_KIND.PAYMENT &&
        await SELECT.one.from(WalletEntries).where({ activityID: current.ID, kind: ACTIVITY_KIND.PAYMENT })
      if (reserved) {
        const refund = { ID: cds.utils.uuid(), owner: current.owner, kind: ACTIVITY_KIND.REFUND,
          orderID: current.orderID, amount, status: REQUEST_STATUS.REFUNDED, requestedBy: req.user.id }
        await INSERT.into(Purchases).entries(refund)
        await wallet.applyMovement(req, refund, amount)
      }
      return request.ID
    }

    if (current.kind === ACTIVITY_KIND.DEPOSIT) {
      await wallet.applyMovement(req, current, amount)
    } else if (current.kind === ACTIVITY_KIND.PAYMENT) {
      await collectPayment(req, current, order, amount)
    } else {
      await refundPayment(req, current, order, amount)
    }

    return request.ID
  }

  return { processRequest }
}

module.exports = { createPayments }
