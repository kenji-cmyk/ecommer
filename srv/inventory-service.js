const cds = require('@sap/cds')
const { registerDatabaseErrors } = require('./lib/service-errors')

module.exports = class InventoryService extends cds.ApplicationService {
  init() {
    registerDatabaseErrors(this)
    return super.init()
  }
}
