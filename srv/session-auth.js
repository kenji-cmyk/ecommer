const cds = require('@sap/cds')
const { getAccount } = require('./auth')

module.exports = function sessionAuth(req, res, next) {
  const account = getAccount(req)
  cds.context.user = account
    ? new cds.User({ id: account.id, roles: account.role === 'Admin' ? ['User', 'Admin'] : ['User'] })
    : new cds.User.Anonymous()
  next()
}
