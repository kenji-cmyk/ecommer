const ACTIVITY_KIND = Object.freeze({
  ORDER: 'order',
  DEPOSIT: 'deposit',
  PAYMENT: 'payment',
  REFUND: 'refund',
})

const ORDER_STATUS = Object.freeze({
  PENDING: 'pending',
  PARTIALLY_PAID: 'partially_paid',
  PAID: 'paid',
  COMPLETED: 'completed',
  REJECTED: 'rejected',
  REFUNDED: 'refunded',
  CANCELLED: 'cancelled',
})

const REQUEST_STATUS = Object.freeze({
  PENDING: 'pending',
  PAID: 'paid',
  CREDITED: 'credited',
  REJECTED: 'rejected',
  REFUNDED: 'refunded',
  CANCELLED: 'cancelled',
})

const PAYMENT_PLAN = Object.freeze({ DEPOSIT: 'deposit', FULL: 'full' })
const PAYMENT_MODE = Object.freeze({ DEPOSIT: 'deposit', FULL: 'full', BALANCE: 'balance' })
const DECISION = Object.freeze({ APPROVE: 'approve', REJECT: 'reject', REFUND: 'refund', COMPLETE: 'complete' })
const PRICING = Object.freeze({ CENTS_PER_UNIT: 100, PERCENT_BASE: 100, DEPOSIT_PERCENT: 50 })
const MAX_CART_LINES = 50

module.exports = { ACTIVITY_KIND, ORDER_STATUS, REQUEST_STATUS, PAYMENT_PLAN, PAYMENT_MODE, DECISION, PRICING, MAX_CART_LINES }
