const cds = require('@sap/cds')
const { SELECT, INSERT, UPDATE } = cds.ql
const { ACTIVITY_KIND, ORDER_STATUS, REQUEST_STATUS } = require('../constants/shop')
const { processingStamp } = require('../utils/processing-stamp')

const CLOSED_STATUSES = Object.freeze([ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED, ORDER_STATUS.REFUNDED, ORDER_STATUS.COMPLETED])

function isClosed(order) {
  return CLOSED_STATUSES.includes(order.status)
}

function createOrders({ Purchases, inventory, wallet }) {
  async function findOrderFor(req, orderID, allowAdmin = false) {
    const order = orderID && await SELECT.one.from(Purchases)
      .where({ ID: orderID, kind: ACTIVITY_KIND.ORDER })
      .forUpdate()

    if (!order || (order.owner !== req.user.id && !(allowAdmin && req.user.is('Admin')))) {
      req.reject(404, 'Order not found.')
    }

    return order
  }

  async function findPendingRequest(orderID) {
    return SELECT.one.from(Purchases).where({
      orderID,
      status: REQUEST_STATUS.PENDING,
      kind: { in: [ACTIVITY_KIND.PAYMENT, ACTIVITY_KIND.REFUND] },
    })
  }

  async function cancelOrder(req, order, status = ORDER_STATUS.CANCELLED) {
    if (order.status === status) {
      return order.ID
    }
    if (isClosed(order) || Number(order.paidAmount) > 0) {
      req.reject(409, 'A paid order must be refunded before it can be closed.')
    }

    const updated = await UPDATE(Purchases)
      .set({ status, ...processingStamp(req) })
      .where({ ID: order.ID, status: order.status, paidAmount: 0 })

    if (!updated) {
      req.reject(409, 'Order changed. Refresh and try again.')
    }

    const pending = await findPendingRequest(order.ID)
    if (pending?.kind === ACTIVITY_KIND.PAYMENT) {
      const { WalletEntries } = require('@sap/cds').entities('cmna.ruway')
      const reserved = await SELECT.one.from(WalletEntries).where({ activityID: pending.ID, kind: ACTIVITY_KIND.PAYMENT })
      if (reserved) {
        const refund = {
          ID: cds.utils.uuid(), owner: pending.owner, kind: ACTIVITY_KIND.REFUND,
          orderID: order.ID, amount: pending.amount, status: REQUEST_STATUS.REFUNDED, requestedBy: req.user.id
        }
        await INSERT.into(Purchases).entries(refund)
        await wallet.applyMovement(req, refund, Number(pending.amount))
      }
    }

    await UPDATE(Purchases)
      .set({ status: REQUEST_STATUS.CANCELLED, ...processingStamp(req) })
      .where({ orderID: order.ID, status: REQUEST_STATUS.PENDING })
    await inventory.restoreStock(order.ID)

    return order.ID
  }

  return { findOrderFor, findPendingRequest, cancelOrder }
}

module.exports = { createOrders, isClosed }
