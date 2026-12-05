function processingStamp(req) {
  return { processedBy: req.user.id, processedAt: req.timestamp.toISOString() }
}

module.exports = { processingStamp }
