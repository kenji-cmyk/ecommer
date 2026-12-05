const { SELECT, INSERT, UPDATE } = require('@sap/cds').ql

function createWallet({ Wallets, WalletEntries }) {
  async function getBalance(owner) {
    return (await SELECT.one.from(Wallets).where({ owner }))?.balance || 0
  }

  async function applyMovement(req, activity, signedAmount) {
    const { owner } = activity
    if (signedAmount < 0) {
      const debited = await UPDATE(Wallets)
        .set({ balance: { '-=': -signedAmount } })
        .where({ owner, balance: { '>=': -signedAmount } })

      if (!debited) {
        req.reject(409, 'Insufficient wallet balance. Top up your wallet before continuing.')
      }
    } else {
      const credited = await UPDATE(Wallets)
        .set({ balance: { '+=': signedAmount } })
        .where({ owner })

      if (!credited) {
        await INSERT.into(Wallets).entries({ owner, balance: signedAmount })
      }
    }

    const wallet = await SELECT.one.from(Wallets).where({ owner })
    await INSERT.into(WalletEntries).entries({
      owner,
      activityID: activity.ID,
      kind: activity.kind,
      amount: signedAmount,
      balanceAfter: wallet.balance,
    })
  }

  return { getBalance, applyMovement }
}

module.exports = { createWallet }
