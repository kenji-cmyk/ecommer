const { createHash } = require('node:crypto')
const { SELECT } = require('@sap/cds').ql

function fingerprint(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function createIdempotencyCheck(Purchases) {
  return async function isReplay(req, kind, requestHash) {
    const existing = await SELECT.one.from(Purchases).where({ ID: req.data.ID })
    if (!existing) {
      return false
    }

    const requestedBy = existing.requestedBy || existing.owner
    if (requestedBy !== req.user.id || existing.kind !== kind || existing.requestHash !== requestHash) {
      req.reject(409, 'Request ID already used for different details.')
    }

    return true
  }
}

module.exports = { fingerprint, createIdempotencyCheck }
