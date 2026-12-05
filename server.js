const cds = require('@sap/cds')

const { mountAuth } = require('./srv/auth')
const express = require('express')
const { existsSync } = require('node:fs')
const { join } = require('node:path')

cds.on('bootstrap', app => {
  const webRoot = join(__dirname, 'app', 'web-ui', 'dist')
  const index = join(webRoot, 'index.html')
  if (cds.env.profiles.includes('production') && existsSync(index)) {
    app.use(express.static(webRoot, { index: false }))
    app.get(['/', '/login', '/admin', '/admin/'], (req, res) => {
      res.set('Cache-Control', 'no-store').sendFile(index)
    })
  }
  mountAuth(app)
})

module.exports = options => cds.server({ ...options, static: false })
