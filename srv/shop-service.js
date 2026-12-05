const cds = require('@sap/cds')
const { registerDatabaseErrors } = require('./lib/service-errors')
const { createPricing } = require('./domain/pricing')
const { createInventory } = require('./domain/inventory')
const { createOrders } = require('./domain/order')
const { createWallet } = require('./domain/wallet')
const { createPayments } = require('./domain/payment')
const { createIdempotencyCheck } = require('./utils/idempotency')
const { createCartHandlers } = require('./handlers/cart')
const { createOrderHandlers } = require('./handlers/order')
const { createWalletHandlers } = require('./handlers/payment/wallet')
const { createPaymentRequestHandler } = require('./handlers/payment/request-payment')
const { createRefundRequestHandler } = require('./handlers/payment/request-refund')
const { createActivityHandler } = require('./handlers/payment/process-activity')

module.exports = class ShopService extends cds.ApplicationService {
  init() {
    registerDatabaseErrors(this)

    const { Wallets, Purchases, PurchaseItems, WalletEntries, Variants, Looks } = cds.entities('cmna.ruway')
    const pricing = createPricing({ Variants, Looks })
    const inventory = createInventory({ Variants, PurchaseItems })
    const wallet = createWallet({ Wallets, WalletEntries })
    const orders = createOrders({ Purchases, inventory, wallet })
    const payments = createPayments({ Purchases, WalletEntries, orders, wallet, inventory })
    const isReplay = createIdempotencyCheck(Purchases)

    const cartHandlers = createCartHandlers({ pricing })
    const orderHandlers = createOrderHandlers({ Purchases, PurchaseItems, pricing, inventory, orders, wallet, isReplay })
    const walletHandlers = createWalletHandlers({ Purchases, wallet, isReplay })
    const requestPayment = createPaymentRequestHandler({ Purchases, orders, isReplay })
    const requestRefund = createRefundRequestHandler({ Purchases, orders, isReplay })
    const processActivity = createActivityHandler({ Purchases, orders, payments })

    this.on('quote', cartHandlers.quote)
    this.on('checkoutQuote', cartHandlers.checkoutQuote)
    this.on('checkout', orderHandlers.checkout)
    this.on('cancelOrder', orderHandlers.cancelOrder)
    this.on('balance', walletHandlers.balance)
    this.on('deposit', walletHandlers.deposit)
    this.on('requestPayment', requestPayment)
    this.on('requestRefund', requestRefund)
    this.on('processActivity', processActivity)

    return super.init()
  }
}
