const cds = require('@sap/cds')

const { mountAuth } = require('./srv/auth')
cds.on('bootstrap', mountAuth)

module.exports = options => cds.server({ ...options, static: false })
