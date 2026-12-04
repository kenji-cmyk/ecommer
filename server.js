const cds = require('@sap/cds')

module.exports = options => cds.server({ ...options, static: false })
