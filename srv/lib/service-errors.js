// Keep database constraint details out of API responses and use consistent HTTP statuses.
function normalizeDatabaseError(error) {
  const code = error.cause?.code || error.code
  if (['ENTITY_ALREADY_EXISTS', 'SQLITE_CONSTRAINT_PRIMARYKEY', 'SQLITE_CONSTRAINT_UNIQUE', 301, '301'].includes(code)) {
    error.code = 'RESOURCE_CONFLICT'
    error.message = 'A record with these identifiers already exists. Refresh and retry.'
    error.status = error.statusCode = 409
  } else if (code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    error.code = 'REFERENCE_CONFLICT'
    error.message = 'A referenced record no longer exists or is still in use.'
    error.status = error.statusCode = 409
  } else if (['SQLITE_CONSTRAINT_NOTNULL', 'SQLITE_CONSTRAINT_CHECK'].includes(code)) {
    error.code = 'INVALID_RECORD'
    error.message = 'A required value is missing or invalid.'
    error.status = error.statusCode = 400
  }
}

function registerDatabaseErrors(service) {
  service.on('error', normalizeDatabaseError)
}

module.exports = { registerDatabaseErrors, normalizeDatabaseError }
