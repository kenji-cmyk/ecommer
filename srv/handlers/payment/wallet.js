const { INSERT } = require('@sap/cds').ql
const { ACTIVITY_KIND, REQUEST_STATUS } = require('../../constants/shop')
const { fingerprint } = require('../../utils/idempotency')

function createWalletHandlers({ Purchases, wallet, isReplay }) {
  function balance(req) {
    return wallet.getBalance(req.user.id)
  }

  async function deposit(req) {
    const { ID } = req.data
    const amount = Number(req.data.cents)
    const requestHash = fingerprint({ amount })

    if (await isReplay(req, ACTIVITY_KIND.DEPOSIT, requestHash)) {
      return ID
    }

    await INSERT.into(Purchases).entries({
      ID, owner: req.user.id, kind: ACTIVITY_KIND.DEPOSIT, amount,
      status: REQUEST_STATUS.PENDING, requestHash, requestedBy: req.user.id,
    })

    return ID
  }

  return { balance, deposit }
}

module.exports = { createWalletHandlers }
